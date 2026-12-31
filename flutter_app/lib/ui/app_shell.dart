import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'features/artist/artist_screen.dart';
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
    _ambient = AnimationController(vsync: this, duration: const Duration(seconds: 22));
    final appVm = context.read<AppViewModel>();
    if (appVm.settings.ambientBackground && !appVm.settings.reduceMotion) {
      _ambient.repeat();
    }
    appVm.onToast = (msg) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..clearSnackBars()
        ..showSnackBar(
          SnackBar(
            behavior: SnackBarBehavior.floating,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            content: Text(msg),
            duration: const Duration(seconds: 2),
          ),
        );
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

    // Only rebuild shell when hasSong or playing changes — never on 4Hz position ticks!
    final hasSong = context.select<PlayerViewModel, bool>((p) => p.current != null);

    final baseScheme = Theme.of(context).colorScheme;
    final artScheme = appVm.playerArtScheme;
    final activeScheme = (artScheme != null && artScheme.brightness == baseScheme.brightness)
        ? artScheme
        : baseScheme;
    final idx = appVm.tabIndex;
    final glowFactor = appVm.settings.glowFactor;
    final ambientOn = appVm.settings.ambientBackground && !appVm.settings.amoledBlack && glowFactor > 0.02;

    if (ambientOn && !appVm.settings.reduceMotion) {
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
                duration: Duration(milliseconds: appVm.settings.reduceMotion ? 0 : 300),
                switchInCurve: Curves.easeOutCubic,
                switchOutCurve: Curves.easeInCubic,
                transitionBuilder: (child, anim) => FadeTransition(
                  opacity: anim,
                  child: SlideTransition(
                    position: Tween(begin: const Offset(0.02, 0.015), end: Offset.zero).animate(anim),
                    child: ScaleTransition(
                      scale: Tween<double>(begin: 0.985, end: 1.0).animate(anim),
                      child: child,
                    ),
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
                  offset: hasSong ? Offset.zero : const Offset(0, 1.25),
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

          final isDark = baseScheme.brightness == Brightness.dark;
          final backdrop = RepaintBoundary(
            child: _AliveAmbientBackdrop(
              animation: _ambient,
              enabled: ambientOn,
              surface: appVm.settings.amoledBlack && isDark ? Colors.black : baseScheme.surface,
              primaryGlow: activeScheme.primary.withValues(alpha: ((isDark ? 0.28 : 0.16) * glowFactor).clamp(0.0, 0.48)),
              secondaryGlow: activeScheme.tertiary.withValues(alpha: ((isDark ? 0.22 : 0.14) * glowFactor).clamp(0.0, 0.38)),
              accentGlow: activeScheme.primaryContainer.withValues(alpha: ((isDark ? 0.28 : 0.16) * glowFactor).clamp(0.0, 0.48)),
              // Always keep full ambient glow whether playing or paused.
              playingPulse: 1.0,
            ),
          );

          if (isWide) {
            return Scaffold(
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
                        indicatorColor: activeScheme.primaryContainer.withValues(alpha: 0.82),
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
                                      color: activeScheme.primary.withValues(
                                        alpha: (0.30 * glowFactor).clamp(0.0, 0.50),
                                      ),
                                      blurRadius: 20,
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

          // Icon-only floating frosted glass pill bottom bar with animated pill & icon transition
          return Scaffold(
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
                padding: const EdgeInsets.fromLTRB(22, 0, 22, 12),
                child: Container(
                  height: 64,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(32),
                    boxShadow: [
                      BoxShadow(
                        color: activeScheme.primary.withValues(
                          alpha: (0.20 * glowFactor).clamp(0.0, 0.36),
                        ),
                        blurRadius: 24,
                        offset: const Offset(0, 8),
                      ),
                    ],
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(32),
                    child: BackdropFilter(
                      filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: baseScheme.surfaceContainerHigh.withValues(alpha: 0.80),
                          borderRadius: BorderRadius.circular(32),
                          border: Border.all(
                            color: activeScheme.outlineVariant.withValues(alpha: 0.28),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                          children: List.generate(destinations.length, (i) {
                            final d = destinations[i];
                            final selected = i == idx;
                            return Expanded(
                              child: GestureDetector(
                                behavior: HitTestBehavior.opaque,
                                onTap: () => appVm.setTab(i),
                                child: Center(
                                  child: AnimatedContainer(
                                    duration: Duration(milliseconds: appVm.settings.reduceMotion ? 0 : 280),
                                    curve: Curves.easeOutBack,
                                    width: selected ? 60 : 46,
                                    height: 44,
                                    decoration: BoxDecoration(
                                      color: selected
                                          ? activeScheme.primaryContainer.withValues(alpha: 0.92)
                                          : Colors.transparent,
                                      borderRadius: BorderRadius.circular(999),
                                      boxShadow: selected
                                          ? [
                                              BoxShadow(
                                                color: activeScheme.primary.withValues(
                                                  alpha: (0.28 * glowFactor).clamp(0.0, 0.45),
                                                ),
                                                blurRadius: 14,
                                              ),
                                            ]
                                          : null,
                                    ),
                                    child: AnimatedScale(
                                      scale: selected ? 1.12 : 0.96,
                                      duration: Duration(milliseconds: appVm.settings.reduceMotion ? 0 : 220),
                                      curve: Curves.easeOutBack,
                                      child: Icon(
                                        selected ? d.$2 : d.$1,
                                        size: 24,
                                        color: selected
                                            ? activeScheme.onPrimaryContainer
                                            : baseScheme.onSurfaceVariant,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            );
                          }),
                        ),
                      ),
                    ),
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

/// Living 3-orb ambient bloom backdrop spanning the entire app shell,
/// reacting softly to the active album art palette & user glow intensity slider.
class _AliveAmbientBackdrop extends StatelessWidget {
  const _AliveAmbientBackdrop({
    required this.animation,
    required this.enabled,
    required this.surface,
    required this.primaryGlow,
    required this.secondaryGlow,
    required this.accentGlow,
    required this.playingPulse,
  });

  final Animation<double> animation;
  final bool enabled;
  final Color surface;
  final Color primaryGlow;
  final Color secondaryGlow;
  final Color accentGlow;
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
            accentGlow: accentGlow,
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
    required this.accentGlow,
    required this.intensity,
  });

  final double t;
  final Color surface;
  final Color primaryGlow;
  final Color secondaryGlow;
  final Color accentGlow;
  final double intensity;

  void _orb(Canvas canvas, Offset center, double radius, Color color) {
    final alpha = (color.a * intensity).clamp(0.0, 0.55);
    if (alpha <= 0.005) return;
    canvas.drawCircle(
      center,
      radius,
      Paint()
        ..shader = RadialGradient(
          colors: [
            color.withValues(alpha: alpha),
            color.withValues(alpha: alpha * 0.35),
            color.withValues(alpha: 0),
          ],
          stops: const [0.0, 0.45, 1.0],
        ).createShader(Rect.fromCircle(center: center, radius: radius)),
    );
  }

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = surface);

    _orb(
      canvas,
      Offset(
        size.width * (0.18 + math.sin(t) * 0.09),
        size.height * (0.12 + math.cos(t * 0.8) * 0.06),
      ),
      size.longestSide * (0.56 + math.sin(t * 1.4) * 0.05),
      primaryGlow,
    );
    _orb(
      canvas,
      Offset(
        size.width * (0.84 + math.cos(t * 0.7) * 0.08),
        size.height * (0.28 + math.sin(t * 1.1) * 0.08),
      ),
      size.longestSide * (0.50 + math.cos(t * 1.2) * 0.05),
      secondaryGlow,
    );
    _orb(
      canvas,
      Offset(
        size.width * (0.48 + math.sin(t * 0.5) * 0.14),
        size.height * (0.88 + math.cos(t * 0.9) * 0.05),
      ),
      size.longestSide * (0.46 + math.sin(t * 1.1) * 0.04),
      accentGlow,
    );
  }

  @override
  bool shouldRepaint(covariant _AmbientOrbsPainter old) =>
      old.t != t ||
      old.surface != surface ||
      old.primaryGlow != primaryGlow ||
      old.secondaryGlow != secondaryGlow ||
      old.accentGlow != accentGlow ||
      old.intensity != intensity;
}
