import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../view_models/app_view_model.dart';
import '../view_models/player_view_model.dart';
import 'tv_components.dart';
import 'tv_discover_screen.dart';
import 'tv_home_screen.dart';
import 'tv_library_screen.dart';
import 'tv_nav_drawer.dart';
import 'tv_player_screen.dart';
import 'tv_settings_screen.dart';

/// Root Android TV Shell:
/// - Global TV remote media-key shortcuts (Play/Pause/Next/Prev)
/// - Collapsible left TvNavDrawer overlaid cleanly so expanding never reflows content
/// - Deterministic Left/Right focus handoff between drawer and every screen
/// - PopScope Back navigation: screen detail/3D/queue → Home → Exit confirm
class TvShell extends StatefulWidget {
  const TvShell({super.key});

  @override
  State<TvShell> createState() => _TvShellState();
}

class _TvShellState extends State<TvShell> {
  int _selectedIndex = 0; // 0 Home, 1 Discover, 2 Library, 3 Now Playing, 4 Settings
  String? _pendingMoodQuery;
  String _playerInitialView = 'player';

  String? _toastText;
  Timer? _toastTimer;

  // Deterministic focus graph nodes
  final List<FocusNode> _navNodes = List.generate(5, (_) => FocusNode());
  final List<FocusNode> _pagePrimaryNodes = List.generate(5, (_) => FocusNode());

  final _discoverKey = GlobalKey<TvDiscoverScreenState>();
  final _libraryKey = GlobalKey<TvLibraryScreenState>();
  final _playerKey = GlobalKey<TvPlayerScreenState>();

  @override
  void initState() {
    super.initState();
    final appVm = context.read<AppViewModel>();
    appVm.onToast = _showToast;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _pagePrimaryNodes[0].requestFocus();
    });
  }

  @override
  void dispose() {
    _toastTimer?.cancel();
    for (final n in _navNodes) {
      n.dispose();
    }
    for (final n in _pagePrimaryNodes) {
      n.dispose();
    }
    super.dispose();
  }

  void _showToast(String msg) {
    _toastTimer?.cancel();
    if (!mounted) return;
    setState(() => _toastText = msg);
    _toastTimer = Timer(const Duration(seconds: 3), () {
      if (mounted) setState(() => _toastText = null);
    });
  }

  void _focusNavDrawer() {
    final idx = _selectedIndex.clamp(0, _navNodes.length - 1);
    _navNodes[idx].requestFocus();
  }

  void _focusActivePage() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _pagePrimaryNodes[_selectedIndex].requestFocus();
    });
  }

  void _selectTab(int idx, {String? playerMode}) {
    setState(() {
      _selectedIndex = idx;
      if (playerMode != null) _playerInitialView = playerMode;
    });
    if (idx == 3 && playerMode != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _playerKey.currentState?.openMode(playerMode);
      });
    } else {
      _focusActivePage();
    }
  }

  void _exploreMood(String query) {
    setState(() {
      _pendingMoodQuery = query;
      _selectedIndex = 1;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _discoverKey.currentState?.runMoodQuery(query);
      _pagePrimaryNodes[1].requestFocus();
    });
  }

  Future<void> _handleBack() async {
    if (_selectedIndex == 1 && (_discoverKey.currentState?.handleBack() ?? false)) return;
    if (_selectedIndex == 2 && (_libraryKey.currentState?.handleBack() ?? false)) return;
    if (_selectedIndex == 3 && (_playerKey.currentState?.handleBack() ?? false)) return;

    if (_selectedIndex != 0) {
      _selectTab(0);
      return;
    }

    final shouldExit = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Exit ValoTune?'),
        content: const Text('Music stops only if "Stop audio when closed" is enabled in Settings.'),
        actions: [
          TvFilledButton(
            autofocus: true,
            label: 'Stay',
            onPressed: () => Navigator.pop(ctx, false),
          ),
          TvOutlinedButton(
            label: 'Exit',
            onPressed: () => Navigator.pop(ctx, true),
          ),
        ],
      ),
    );
    if (shouldExit == true) {
      await SystemNavigator.pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final player = context.read<PlayerViewModel>();
    final settings = appVm.settings;
    final scheme = Theme.of(context).colorScheme;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _handleBack();
      },
      child: CallbackShortcuts(
        bindings: {
          const SingleActivator(LogicalKeyboardKey.mediaPlayPause): () => player.togglePlay(),
          const SingleActivator(LogicalKeyboardKey.mediaPlay): () {
            if (!player.playing) player.togglePlay();
          },
          const SingleActivator(LogicalKeyboardKey.mediaPause): () {
            if (player.playing) player.pause();
          },
          const SingleActivator(LogicalKeyboardKey.mediaTrackNext): () => player.next(),
          const SingleActivator(LogicalKeyboardKey.mediaTrackPrevious): () => player.previous(),
        },
        child: Scaffold(
          backgroundColor: settings.amoledBlack ? Colors.black : scheme.surface,
          body: Stack(
            children: [
              // Lightweight static/crossfading ambient backdrop (zero continuous TV GPU burn)
              if (settings.ambientBackground && !settings.amoledBlack)
                Positioned.fill(
                  child: IgnorePointer(
                    child: _TvAmbientBackdrop(
                      colorA: (appVm.playerArtScheme ?? scheme).primary,
                      colorB: (appVm.playerArtScheme ?? scheme).tertiary,
                      animate: !settings.reduceMotion,
                      glowFactor: settings.glowFactor,
                    ),
                  ),
                ),

              // Active TV screen inset past collapsed 78dp rail
              Positioned.fill(
                left: 78,
                child: RepaintBoundary(
                  child: IndexedStack(
                    index: _selectedIndex,
                    children: [
                      ExcludeFocus(
                        excluding: _selectedIndex != 0,
                        child: TvHomeScreen(
                          primaryFocusNode: _pagePrimaryNodes[0],
                          onRequestNavFocus: _focusNavDrawer,
                          onOpenPlayer: (mode) => _selectTab(3, playerMode: mode),
                          onExploreMood: _exploreMood,
                        ),
                      ),
                      ExcludeFocus(
                        excluding: _selectedIndex != 1,
                        child: TvDiscoverScreen(
                          key: _discoverKey,
                          primaryFocusNode: _pagePrimaryNodes[1],
                          onRequestNavFocus: _focusNavDrawer,
                          initialQuery: _pendingMoodQuery,
                          onConsumedInitialQuery: () => _pendingMoodQuery = null,
                        ),
                      ),
                      ExcludeFocus(
                        excluding: _selectedIndex != 2,
                        child: TvLibraryScreen(
                          key: _libraryKey,
                          primaryFocusNode: _pagePrimaryNodes[2],
                          onRequestNavFocus: _focusNavDrawer,
                        ),
                      ),
                      ExcludeFocus(
                        excluding: _selectedIndex != 3,
                        child: TvPlayerScreen(
                          key: _playerKey,
                          primaryFocusNode: _pagePrimaryNodes[3],
                          onRequestNavFocus: _focusNavDrawer,
                          onBrowseHome: () => _selectTab(0),
                          initialView: _playerInitialView,
                        ),
                      ),
                      ExcludeFocus(
                        excluding: _selectedIndex != 4,
                        child: TvSettingsScreen(
                          primaryFocusNode: _pagePrimaryNodes[4],
                          onRequestNavFocus: _focusNavDrawer,
                        ),
                      ),
                    ],
                  ),
                ),
              ),

              // Collapsible Google TV Navigation Drawer overlaid cleanly
              Positioned.fill(
                child: RepaintBoundary(
                  child: TvNavDrawer(
                    selectedIndex: _selectedIndex,
                    itemFocusNodes: _navNodes,
                    onSelect: (idx) => _selectTab(idx),
                    onExitRight: _focusActivePage,
                  ),
                ),
              ),

              // Floating toast banner
              if (_toastText != null)
                Positioned(
                  right: 32,
                  bottom: 26,
                  child: IgnorePointer(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 11),
                      decoration: BoxDecoration(
                        color: scheme.inverseSurface,
                        borderRadius: BorderRadius.circular(999),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.4),
                            blurRadius: 16,
                            offset: const Offset(0, 6),
                          ),
                        ],
                      ),
                      child: Text(
                        _toastText!,
                        style: TextStyle(
                          color: scheme.onInverseSurface,
                          fontWeight: FontWeight.w700,
                          fontSize: 13.5,
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Lightweight static/crossfading ambient backdrop for Android TV.
/// Avoids continuous 60fps full-screen radial gradient repaints that lag TV GPUs.
class _TvAmbientBackdrop extends StatelessWidget {
  const _TvAmbientBackdrop({
    required this.colorA,
    required this.colorB,
    required this.animate,
    this.glowFactor = 1.0,
  });

  final Color colorA;
  final Color colorB;
  final bool animate;
  final double glowFactor;

  @override
  Widget build(BuildContext context) {
    return RepaintBoundary(
      child: AnimatedContainer(
        duration: Duration(milliseconds: animate ? 650 : 0),
        curve: Curves.easeOutCubic,
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [
              colorA.withValues(alpha: (0.22 * glowFactor).clamp(0.0, 0.36)),
              Colors.transparent,
              colorB.withValues(alpha: (0.16 * glowFactor).clamp(0.0, 0.28)),
            ],
          ),
        ),
      ),
    );
  }
}
