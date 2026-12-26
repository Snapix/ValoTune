import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import 'features/artist/artist_screen.dart';
import 'features/buddy/valo_assistant_sheet.dart';
import 'features/discover/discover_screen.dart';
import 'features/home/home_screen.dart';
import 'features/library/library_screen.dart';
import 'features/onboarding/onboarding_screen.dart';
import 'features/player/fullscreen_player.dart';
import 'features/player/mini_player.dart';
import 'features/settings/settings_screen.dart';
import 'view_models/app_view_model.dart';
import 'view_models/player_view_model.dart';

class AppShell extends StatefulWidget {
  const AppShell({super.key});

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> with SingleTickerProviderStateMixin {
  final _focusNode = FocusNode();
  late final AnimationController _ambient;

  @override
  void initState() {
    super.initState();
    _ambient = AnimationController(vsync: this, duration: const Duration(seconds: 18))..repeat();
    final appVm = context.read<AppViewModel>();
    appVm.onToast = (msg) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..clearSnackBars()
        ..showSnackBar(SnackBar(content: Text(msg), duration: const Duration(seconds: 2)));
    };
  }

  @override
  void dispose() {
    _ambient.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  void _openPlayer({String? initialView}) {
    final targetView = initialView ?? context.read<AppViewModel>().settings.defaultPlayerView;
    Navigator.of(context).push(
      PageRouteBuilder(
        transitionDuration: const Duration(milliseconds: 340),
        reverseTransitionDuration: const Duration(milliseconds: 260),
        pageBuilder: (_, _, _) => FullscreenPlayerScreen(
          initialView: targetView,
          onOpenArtist: _openArtist,
        ),
        transitionsBuilder: (_, anim, _, child) {
          final curved = CurvedAnimation(parent: anim, curve: Curves.easeOutCubic);
          return SlideTransition(
            position: Tween(begin: const Offset(0, 0.14), end: Offset.zero).animate(curved),
            child: FadeTransition(opacity: curved, child: child),
          );
        },
      ),
    );
  }

  void _openArtist({required String name, String? artistId}) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ArtistScreen(
          name: name,
          artistId: artistId,
          onOpenArtist: _openArtist,
        ),
      ),
    );
  }

  void _openValo() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (_) => ValoAssistantSheet(
        onOpenPlayerView: (view) => _openPlayer(initialView: view),
      ),
    );
  }

  KeyEventResult _handleKey(FocusNode node, KeyEvent event) {
    final appVm = context.read<AppViewModel>();
    if (!appVm.settings.keyboardShortcuts || event is! KeyDownEvent) {
      return KeyEventResult.ignored;
    }
    final primaryFocus = FocusManager.instance.primaryFocus;
    if (primaryFocus?.context?.widget is EditableText) {
      return KeyEventResult.ignored;
    }
    final player = context.read<PlayerViewModel>();
    if (event.logicalKey == LogicalKeyboardKey.space) {
      player.togglePlay();
      return KeyEventResult.handled;
    }
    if (event.logicalKey == LogicalKeyboardKey.arrowRight && player.current != null) {
      player.seek(player.position + const Duration(seconds: 5));
      return KeyEventResult.handled;
    }
    if (event.logicalKey == LogicalKeyboardKey.arrowLeft && player.current != null) {
      player.seek(player.position - const Duration(seconds: 5));
      return KeyEventResult.handled;
    }
    if (event.logicalKey == LogicalKeyboardKey.keyM) {
      player.toggleMute();
      return KeyEventResult.handled;
    }
    return KeyEventResult.ignored;
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    if (!appVm.onboardingDone) {
      return const OnboardingScreen();
    }

    final player = context.watch<PlayerViewModel>();
    final baseScheme = Theme.of(context).colorScheme;
    final artScheme = appVm.playerArtScheme;
    final activeScheme = (artScheme != null && artScheme.brightness == baseScheme.brightness)
        ? artScheme
        : baseScheme;
    final idx = appVm.tabIndex;

    if (appVm.settings.ambientBackground && !appVm.settings.reduceMotion) {
      if (!_ambient.isAnimating) _ambient.repeat();
    } else if (_ambient.isAnimating) {
      _ambient.stop();
    }

    final pages = [
      HomeScreen(key: const ValueKey('tab-home'), onOpenArtist: _openArtist),
      LibraryScreen(key: const ValueKey('tab-library'), onOpenArtist: _openArtist),
      DiscoverScreen(key: const ValueKey('tab-discover'), onOpenArtist: _openArtist),
      SettingsScreen(
        key: const ValueKey('tab-settings'),
        onOpenPlayerView: (view) => _openPlayer(initialView: view),
      ),
    ];

    const destinations = [
      (Icons.home_outlined, Icons.home_rounded, 'Home'),
      (Icons.library_music_outlined, Icons.library_music_rounded, 'Library'),
      (Icons.explore_outlined, Icons.explore_rounded, 'Discover'),
      (Icons.settings_outlined, Icons.settings_rounded, 'Settings'),
    ];

    return Focus(
      focusNode: _focusNode,
      autofocus: true,
      onKeyEvent: _handleKey,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final isWide = constraints.maxWidth >= 720;

          final content = Stack(
            children: [
              AnimatedSwitcher(
                duration: Duration(milliseconds: appVm.settings.reduceMotion ? 0 : 280),
                switchInCurve: Curves.easeOutCubic,
                switchOutCurve: Curves.easeInCubic,
                transitionBuilder: (child, anim) => FadeTransition(
                  opacity: anim,
                  child: SlideTransition(
                    position: Tween(begin: const Offset(0, 0.025), end: Offset.zero).animate(anim),
                    child: child,
                  ),
                ),
                child: pages[idx],
              ),
              // Animated slide-in floating MiniPlayer
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: AnimatedSlide(
                  offset: player.current != null ? Offset.zero : const Offset(0, 1.2),
                  duration: const Duration(milliseconds: 360),
                  curve: Curves.easeOutBack,
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 920),
                      child: MiniPlayerBar(
                        onExpand: () => _openPlayer(),
                        compact: appVm.settings.compactPlayer,
                      ),
                    ),
                  ),
                ),
              ),
            ],
          );

          final backdrop = _AliveAmbientBackdrop(
            animation: _ambient,
            enabled: appVm.settings.ambientBackground && !appVm.settings.amoledBlack,
            surface: baseScheme.surface,
            primaryGlow: activeScheme.primaryContainer.withValues(
              alpha: baseScheme.brightness == Brightness.dark ? 0.38 : 0.32,
            ),
            secondaryGlow: activeScheme.tertiaryContainer.withValues(
              alpha: baseScheme.brightness == Brightness.dark ? 0.28 : 0.24,
            ),
            playingPulse: player.playing ? 1.0 : 0.65,
          );

          final valoFab = (appVm.settings.buddyEnabled && appVm.settings.valoOrbVisible)
              ? Padding(
                  padding: EdgeInsets.only(bottom: player.current != null ? 92 : 6),
                  child: AnimatedBuilder(
                    animation: _ambient,
                    builder: (_, child) {
                      final pulse = 0.5 + 0.5 * math.sin(_ambient.value * math.pi * 6);
                      return DecoratedBox(
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(20),
                          boxShadow: [
                            BoxShadow(
                              color: activeScheme.primary.withValues(alpha: player.playing ? 0.28 + pulse * 0.2 : 0.16),
                              blurRadius: player.playing ? 22 + pulse * 8 : 14,
                              spreadRadius: -2,
                            ),
                          ],
                        ),
                        child: child,
                      );
                    },
                    child: FloatingActionButton(
                      tooltip: 'Valo assistant',
                      onPressed: _openValo,
                      backgroundColor: activeScheme.primaryContainer,
                      foregroundColor: activeScheme.onPrimaryContainer,
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: Image.asset('assets/valotune-icon.png', width: 32, height: 32),
                      ),
                    ),
                  ),
                )
              : null;

          if (isWide) {
            return Scaffold(
              floatingActionButton: valoFab,
              backgroundColor: baseScheme.surface,
              body: Stack(
                children: [
                  Positioned.fill(child: backdrop),
                  Row(
                    children: [
                      NavigationRail(
                        backgroundColor: Colors.transparent,
                        extended: constraints.maxWidth >= 1060,
                        selectedIndex: idx,
                        onDestinationSelected: appVm.setTab,
                        leading: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(12),
                                  boxShadow: [
                                    BoxShadow(
                                      color: activeScheme.primary.withValues(alpha: player.playing ? 0.35 : 0.12),
                                      blurRadius: 16,
                                    ),
                                  ],
                                ),
                                child: ClipRRect(
                                  borderRadius: BorderRadius.circular(10),
                                  child: Image.asset('assets/valotune-icon.png', width: 34, height: 34),
                                ),
                              ),
                              if (constraints.maxWidth >= 1060) ...[
                                const SizedBox(width: 10),
                                RichText(
                                  text: TextSpan(
                                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                                          fontWeight: FontWeight.w800,
                                          color: baseScheme.onSurface,
                                        ),
                                    children: [
                                      const TextSpan(text: 'valo'),
                                      TextSpan(
                                        text: 'tune',
                                        style: TextStyle(fontWeight: FontWeight.w400, color: activeScheme.primary),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                        destinations: destinations
                            .map((d) => NavigationRailDestination(
                                  icon: Icon(d.$1),
                                  selectedIcon: Icon(d.$2),
                                  label: Text(d.$3),
                                ))
                            .toList(),
                      ),
                      Container(
                        width: 1,
                        margin: const EdgeInsets.symmetric(vertical: 20),
                        color: baseScheme.onSurface.withValues(alpha: 0.06),
                      ),
                      Expanded(child: content),
                    ],
                  ),
                ],
              ),
            );
          }

          // ArchiveTune Floating Pill NavigationBar on narrow screens
          return Scaffold(
            floatingActionButton: valoFab,
            backgroundColor: baseScheme.surface,
            body: Stack(
              children: [
                Positioned.fill(child: backdrop),
                SafeArea(bottom: false, child: content),
              ],
            ),
            bottomNavigationBar: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 0, 14, 10),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(28),
                  child: NavigationBar(
                    selectedIndex: idx,
                    onDestinationSelected: appVm.setTab,
                    destinations: destinations
                        .map((d) => NavigationDestination(
                              icon: Icon(d.$1),
                              selectedIcon: Icon(d.$2),
                              label: d.$3,
                            ))
                        .toList(),
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

/// Living, breathing dual-orb ambient backdrop spanning the entire app shell
/// (eliminates harsh vertical rail seams and reacts softly to active album art).
class _AliveAmbientBackdrop extends StatelessWidget {
  const _AliveAmbientBackdrop({
    required this.animation,
    required this.enabled,
    required this.surface,
    required this.primaryGlow,
    required this.secondaryGlow,
    required this.playingPulse,
  });

  final Animation<double> animation;
  final bool enabled;
  final Color surface;
  final Color primaryGlow;
  final Color secondaryGlow;
  final double playingPulse;

  @override
  Widget build(BuildContext context) {
    if (!enabled) return ColoredBox(color: surface);
    return AnimatedBuilder(
      animation: animation,
      builder: (context, _) {
        return CustomPaint(
          painter: _AmbientOrbsPainter(
            t: animation.value * math.pi * 2,
            surface: surface,
            primaryGlow: primaryGlow,
            secondaryGlow: secondaryGlow,
            intensity: playingPulse,
          ),
        );
      },
    );
  }
}

class _AmbientOrbsPainter extends CustomPainter {
  _AmbientOrbsPainter({
    required this.t,
    required this.surface,
    required this.primaryGlow,
    required this.secondaryGlow,
    required this.intensity,
  });

  final double t;
  final Color surface;
  final Color primaryGlow;
  final Color secondaryGlow;
  final double intensity;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = surface);

    final c1 = Offset(
      size.width * (0.20 + math.sin(t) * 0.08),
      size.height * (0.14 + math.cos(t * 0.8) * 0.06),
    );
    final r1 = size.longestSide * (0.58 + math.sin(t * 1.4) * 0.04);
    final p1 = Paint()
      ..shader = RadialGradient(
        colors: [
          primaryGlow.withValues(alpha: primaryGlow.a * intensity),
          primaryGlow.withValues(alpha: 0),
        ],
      ).createShader(Rect.fromCircle(center: c1, radius: r1));
    canvas.drawCircle(c1, r1, p1);

    final c2 = Offset(
      size.width * (0.82 + math.cos(t * 0.7) * 0.08),
      size.height * (0.26 + math.sin(t * 1.1) * 0.08),
    );
    final r2 = size.longestSide * (0.52 + math.cos(t * 1.2) * 0.05);
    final p2 = Paint()
      ..shader = RadialGradient(
        colors: [
          secondaryGlow.withValues(alpha: secondaryGlow.a * intensity),
          secondaryGlow.withValues(alpha: 0),
        ],
      ).createShader(Rect.fromCircle(center: c2, radius: r2));
    canvas.drawCircle(c2, r2, p2);
  }

  @override
  bool shouldRepaint(covariant _AmbientOrbsPainter old) =>
      old.t != t ||
      old.surface != surface ||
      old.primaryGlow != primaryGlow ||
      old.secondaryGlow != secondaryGlow ||
      old.intensity != intensity;
}
