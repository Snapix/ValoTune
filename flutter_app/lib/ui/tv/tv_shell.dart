import 'dart:async';
import 'dart:math' as math;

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
/// - PopScope Back navigation: Valo overlay → screen detail/3D/queue → Home → Exit confirm
/// - Integrated TV Valo Assistant modal with quick command cards.
class TvShell extends StatefulWidget {
  const TvShell({super.key});

  @override
  State<TvShell> createState() => _TvShellState();
}

class _TvShellState extends State<TvShell> {
  int _selectedIndex = 0; // 0 Home, 1 Discover, 2 Library, 3 Now Playing, 4 Settings
  bool _valoOpen = false;
  String? _pendingMoodQuery;
  String _playerInitialView = 'player';

  String? _toastText;
  Timer? _toastTimer;

  // Deterministic focus graph nodes
  final List<FocusNode> _navNodes = List.generate(5, (_) => FocusNode());
  final _valoNavNode = FocusNode();
  final _valoFirstNode = FocusNode();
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
    _valoNavNode.dispose();
    _valoFirstNode.dispose();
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

  void _openValo() {
    setState(() => _valoOpen = true);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _valoFirstNode.requestFocus();
    });
  }

  void _closeValo() {
    setState(() => _valoOpen = false);
    _focusActivePage();
  }

  Future<void> _handleBack() async {
    if (_valoOpen) {
      _closeValo();
      return;
    }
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
    final player = context.watch<PlayerViewModel>();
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
              // Subtle ambient glow backdrop behind TV pages
              if (settings.ambientBackground && !settings.amoledBlack)
                Positioned.fill(
                  child: IgnorePointer(
                    child: _TvAmbientBackdrop(
                      colorA: (appVm.playerArtScheme ?? scheme).primary,
                      colorB: (appVm.playerArtScheme ?? scheme).tertiary,
                      animate: !settings.reduceMotion,
                    ),
                  ),
                ),

              // Active TV screen inset past collapsed 78dp rail
              Positioned.fill(
                left: 78,
                child: ExcludeFocus(
                  excluding: _valoOpen,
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
                child: ExcludeFocus(
                  excluding: _valoOpen,
                  child: TvNavDrawer(
                    selectedIndex: _selectedIndex,
                    itemFocusNodes: _navNodes,
                    valoFocusNode: _valoNavNode,
                    onSelect: (idx) => _selectTab(idx),
                    onOpenValo: _openValo,
                    onExitRight: _focusActivePage,
                  ),
                ),
              ),

              // TV Valo Assistant overlay
              if (_valoOpen)
                Positioned.fill(
                  child: _TvValoOverlay(
                    firstFocusNode: _valoFirstNode,
                    onClose: _closeValo,
                    onOpenPlayer: (mode) {
                      _closeValo();
                      _selectTab(3, playerMode: mode);
                    },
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

class _TvAmbientBackdrop extends StatefulWidget {
  const _TvAmbientBackdrop({
    required this.colorA,
    required this.colorB,
    required this.animate,
  });

  final Color colorA;
  final Color colorB;
  final bool animate;

  @override
  State<_TvAmbientBackdrop> createState() => _TvAmbientBackdropState();
}

class _TvAmbientBackdropState extends State<_TvAmbientBackdrop> with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(vsync: this, duration: const Duration(seconds: 18));
    if (widget.animate) _ctrl.repeat(reverse: true);
  }

  @override
  void didUpdateWidget(covariant _TvAmbientBackdrop old) {
    super.didUpdateWidget(old);
    if (widget.animate && !_ctrl.isAnimating) {
      _ctrl.repeat(reverse: true);
    } else if (!widget.animate && _ctrl.isAnimating) {
      _ctrl.stop();
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _ctrl,
      builder: (_, _) {
        final t = _ctrl.value;
        final dx = math.sin(t * math.pi * 2) * 0.14;
        return Stack(
          children: [
            Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: RadialGradient(
                    center: Alignment(-0.45 + dx, -0.55),
                    radius: 1.0,
                    colors: [
                      widget.colorA.withValues(alpha: 0.18),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),
            Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: RadialGradient(
                    center: Alignment(0.75 - dx, 0.72),
                    radius: 0.9,
                    colors: [
                      widget.colorB.withValues(alpha: 0.12),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

class _TvValoOverlay extends StatefulWidget {
  const _TvValoOverlay({
    required this.firstFocusNode,
    required this.onClose,
    required this.onOpenPlayer,
  });

  final FocusNode firstFocusNode;
  final VoidCallback onClose;
  final ValueChanged<String> onOpenPlayer;

  @override
  State<_TvValoOverlay> createState() => _TvValoOverlayState();
}

class _TvValoOverlayState extends State<_TvValoOverlay> {
  final _ctrl = TextEditingController();
  String _reply = 'Pick a quick command or type what you want ValoTune to play.';
  bool _running = false;

  static const _quickCommands = [
    ('Play lofi chill', 'Start mellow background beats', Icons.nightlight_round, 'play lofi chill'),
    ('Play upbeat pop', 'Boost energy with popular tracks', Icons.bolt_rounded, 'play upbeat pop'),
    ('Open 3D lyrics', 'Launch pitch-black word fly-through', Icons.view_in_ar_rounded, 'open 3d lyrics'),
    ('Shuffle on', 'Randomize upcoming queue', Icons.shuffle_rounded, 'shuffle on'),
    ('AMOLED black', 'Switch TV to pure black', Icons.contrast_rounded, 'amoled on'),
    ('Refresh home', 'Fetch fresh recommendations', Icons.refresh_rounded, 'refresh home'),
  ];

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _exec(String command) async {
    if (command.trim().isEmpty || _running) return;
    final appVm = context.read<AppViewModel>();
    setState(() => _running = true);
    try {
      final res = await appVm.runValoCommand(
        command,
        onOpenPlayer: (view) => widget.onOpenPlayer(view),
      );
      if (mounted) {
        setState(() {
          _reply = res;
          _running = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _reply = 'Something went wrong running that command.';
          _running = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Stack(
      children: [
        GestureDetector(
          onTap: widget.onClose,
          child: Container(color: Colors.black.withValues(alpha: 0.72)),
        ),
        Center(
          child: Container(
            width: 680,
            padding: const EdgeInsets.all(28),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.35)),
              boxShadow: [
                BoxShadow(
                  color: scheme.primary.withValues(alpha: 0.25),
                  blurRadius: 48,
                ),
              ],
            ),
            child: FocusTraversalGroup(
              policy: ReadingOrderTraversalPolicy(),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(Icons.auto_awesome_rounded, color: scheme.primary, size: 28),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          'Valo Assistant',
                          style: TextStyle(
                            color: scheme.onSurface,
                            fontSize: 24,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                      TvIconButton(
                        icon: Icons.close_rounded,
                        outlined: true,
                        tooltip: 'Close Valo',
                        size: 42,
                        onPressed: widget.onClose,
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(
                    _running ? 'Working on it…' : _reply,
                    style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 15),
                  ),
                  const SizedBox(height: 20),
                  GridView.builder(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 2,
                      mainAxisExtent: 70,
                      crossAxisSpacing: 14,
                      mainAxisSpacing: 12,
                    ),
                    itemCount: _quickCommands.length,
                    itemBuilder: (_, i) {
                      final cmd = _quickCommands[i];
                      return TvWideButton(
                        focusNode: i == 0 ? widget.firstFocusNode : null,
                        title: cmd.$1,
                        subtitle: cmd.$2,
                        icon: cmd.$3,
                        onPressed: () => _exec(cmd.$4),
                      );
                    },
                  ),
                  const SizedBox(height: 18),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _ctrl,
                          style: TextStyle(color: scheme.onSurface),
                          decoration: InputDecoration(
                            hintText: 'Type a command (e.g. play interstellar)…',
                            filled: true,
                            fillColor: scheme.surfaceContainerHigh,
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(999),
                              borderSide: BorderSide.none,
                            ),
                            contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
                          ),
                          onSubmitted: _exec,
                        ),
                      ),
                      const SizedBox(width: 12),
                      TvFilledButton(
                        icon: Icons.send_rounded,
                        label: 'Run',
                        onPressed: () => _exec(_ctrl.text),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}
