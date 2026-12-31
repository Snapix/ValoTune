import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

/// Cinematic cold-launch splash screen with multi-stage choreography:
/// aurora bloom backdrop, drifting bokeh starfield, rotating luminous aperture arcs,
/// elastic emblem entrance with diagonal shimmer, staggered wordmark settle,
/// and pulsing neon equalizer bars.
class SplashScreen extends StatefulWidget {
  const SplashScreen({
    super.key,
    this.reduceMotion = false,
    this.accentColor = const Color(0xFF7CA9FF),
  });

  final bool reduceMotion;
  final Color accentColor;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with TickerProviderStateMixin {
  late final AnimationController _intro;
  late final AnimationController _ambient;
  late final List<_StarSeed> _stars;

  @override
  void initState() {
    super.initState();
    final rng = math.Random(42);
    _stars = List.generate(
      44,
      (_) => _StarSeed(
        x: rng.nextDouble(),
        y: rng.nextDouble(),
        r: 0.7 + rng.nextDouble() * 2.1,
        speed: 0.4 + rng.nextDouble() * 1.1,
        phase: rng.nextDouble() * math.pi * 2,
      ),
    );
    _intro = AnimationController(
      vsync: this,
      duration: Duration(milliseconds: widget.reduceMotion ? 320 : 1950),
    )..forward();
    _ambient = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 3600),
    )..repeat();
  }

  @override
  void dispose() {
    _intro.dispose();
    _ambient.dispose();
    super.dispose();
  }

  double _seg(double t, double a, double b, [Curve curve = Curves.easeOutCubic]) {
    if (b <= a) return t >= b ? 1.0 : 0.0;
    return curve.transform(((t - a) / (b - a)).clamp(0.0, 1.0));
  }

  @override
  Widget build(BuildContext context) {
    final accent = widget.accentColor;
    final secondary = HSLColor.fromColor(accent)
        .withHue((HSLColor.fromColor(accent).hue + 58) % 360)
        .withSaturation(0.82)
        .withLightness(0.68)
        .toColor();

    return ColoredBox(
      color: const Color(0xFF06080F),
      child: AnimatedBuilder(
        animation: Listenable.merge([_intro, _ambient]),
        builder: (context, _) {
          final p = widget.reduceMotion ? 1.0 : _intro.value;
          final amb = _ambient.value;
          final angle = amb * math.pi * 2;
          final pulse = 0.5 + 0.5 * math.sin(angle * 2);

          final bgIn = _seg(p, 0.0, 0.35);
          final logoScale = widget.reduceMotion
              ? 1.0
              : Tween<double>(begin: 0.45, end: 1.0).transform(_seg(p, 0.14, 0.54, Curves.elasticOut));
          final logoFade = _seg(p, 0.10, 0.34);
          final shimmerPos = ((p - 0.30) / 0.36).clamp(-0.2, 1.4);
          final wordIn = _seg(p, 0.38, 0.72, Curves.easeOutQuart);
          final tagIn = _seg(p, 0.56, 0.86, Curves.easeOutCubic);
          final eqIn = _seg(p, 0.62, 0.90, Curves.easeOutBack);
          final shock = _seg(p, 0.18, 0.78, Curves.easeOutQuart);

          return Stack(
            fit: StackFit.expand,
            children: [
              CustomPaint(
                painter: _CinematicSplashPainter(
                  angle: angle,
                  pulse: pulse,
                  bgIn: bgIn,
                  shock: shock,
                  accent: accent,
                  secondary: secondary,
                  stars: _stars,
                ),
              ),
              Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    SizedBox(
                      width: 230,
                      height: 230,
                      child: Stack(
                        alignment: Alignment.center,
                        children: [
                          // Rotating outer orbital arc rings
                          Transform.rotate(
                            angle: angle * (widget.reduceMotion ? 0 : 1),
                            child: Opacity(
                              opacity: logoFade * 0.9,
                              child: CustomPaint(
                                size: const Size(188, 188),
                                painter: _OrbitArcPainter(accent: accent, secondary: secondary),
                              ),
                            ),
                          ),
                          Transform.rotate(
                            angle: -angle * (widget.reduceMotion ? 0 : 1.4),
                            child: Opacity(
                              opacity: logoFade * 0.55,
                              child: CustomPaint(
                                size: const Size(148, 148),
                                painter: _OrbitArcPainter(
                                  accent: secondary,
                                  secondary: accent,
                                  strokeWidth: 1.5,
                                  sweepFactor: 0.32,
                                ),
                              ),
                            ),
                          ),
                          // Expanding bloom shockwaves
                          for (var i = 0; i < 3; i++)
                            Builder(builder: (_) {
                              final wave = ((amb * 1.4 + i / 3) % 1.0);
                              final d = 96 + wave * 124;
                              return Opacity(
                                opacity: logoFade * (1 - wave) * 0.38,
                                child: Container(
                                  width: d,
                                  height: d,
                                  decoration: BoxDecoration(
                                    shape: BoxShape.circle,
                                    border: Border.all(
                                      color: i.isEven ? accent : secondary,
                                      width: 1.4,
                                    ),
                                  ),
                                ),
                              );
                            }),
                          // Dual volumetric bloom glow behind icon
                          Opacity(
                            opacity: logoFade,
                            child: Container(
                              width: 118 + pulse * 18,
                              height: 118 + pulse * 18,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                boxShadow: [
                                  BoxShadow(
                                    color: accent.withValues(alpha: 0.50 + pulse * 0.16),
                                    blurRadius: 58 + pulse * 16,
                                    spreadRadius: 6,
                                  ),
                                  BoxShadow(
                                    color: secondary.withValues(alpha: 0.34 + pulse * 0.12),
                                    blurRadius: 78,
                                    spreadRadius: 4,
                                  ),
                                ],
                              ),
                            ),
                          ),
                          // Elastic emblem with specular shimmer sweep
                          Opacity(
                            opacity: logoFade,
                            child: Transform.scale(
                              scale: logoScale,
                              child: Container(
                                width: 102,
                                height: 102,
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(30),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.28),
                                    width: 1.5,
                                  ),
                                  boxShadow: [
                                    BoxShadow(
                                      color: Colors.black.withValues(alpha: 0.65),
                                      blurRadius: 28,
                                      offset: const Offset(0, 14),
                                    ),
                                  ],
                                ),
                                clipBehavior: Clip.antiAlias,
                                child: Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    Image.asset('assets/valotune-icon.png', fit: BoxFit.cover),
                                    if (!widget.reduceMotion && shimmerPos > -0.15 && shimmerPos < 1.3)
                                      Transform.translate(
                                        offset: Offset((shimmerPos - 0.5) * 180, 0),
                                        child: Transform.rotate(
                                          angle: -0.45,
                                          child: Container(
                                            width: 44,
                                            decoration: BoxDecoration(
                                              gradient: LinearGradient(
                                                colors: [
                                                  Colors.transparent,
                                                  Colors.white.withValues(alpha: 0.52),
                                                  Colors.transparent,
                                                ],
                                              ),
                                            ),
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 6),
                    // Staggered letter-spacing settle wordmark
                    Transform.translate(
                      offset: Offset(0, (1 - wordIn) * 18),
                      child: Opacity(
                        opacity: wordIn,
                        child: RichText(
                          text: TextSpan(
                            style: TextStyle(
                              fontSize: 40,
                              letterSpacing: -1.4 + (1 - wordIn) * 8.0,
                              height: 1.08,
                            ),
                            children: [
                              const TextSpan(
                                text: 'valo',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              TextSpan(
                                text: 'tune',
                                style: TextStyle(
                                  color: accent.withValues(alpha: 0.96),
                                  fontWeight: FontWeight.w300,
                                  shadows: [
                                    Shadow(color: accent.withValues(alpha: 0.8), blurRadius: 24),
                                    Shadow(color: secondary.withValues(alpha: 0.45), blurRadius: 42),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    Transform.translate(
                      offset: Offset(0, (1 - tagIn) * 10),
                      child: Opacity(
                        opacity: tagIn * 0.78,
                        child: Text(
                          'IMMEDIATE AUDIO · IMMERSIVE SPACE',
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.82),
                            fontSize: 10.5,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 3.1,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 28),
                    Transform.scale(
                      scale: eqIn,
                      child: Opacity(
                        opacity: eqIn.clamp(0.0, 1.0),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: List.generate(7, (i) {
                            final wave = 0.5 + 0.5 * math.sin(angle * 3 + i * 0.85);
                            final h = 6.0 + (i == 3 ? 24.0 : 18.0) * wave;
                            return Container(
                              width: 4,
                              height: h,
                              margin: const EdgeInsets.symmetric(horizontal: 3),
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(99),
                                gradient: LinearGradient(
                                  begin: Alignment.bottomCenter,
                                  end: Alignment.topCenter,
                                  colors: [accent, secondary],
                                ),
                                boxShadow: [
                                  BoxShadow(
                                    color: (i.isEven ? accent : secondary).withValues(alpha: 0.6),
                                    blurRadius: 10,
                                  ),
                                ],
                              ),
                            );
                          }),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _StarSeed {
  const _StarSeed({
    required this.x,
    required this.y,
    required this.r,
    required this.speed,
    required this.phase,
  });

  final double x;
  final double y;
  final double r;
  final double speed;
  final double phase;
}

class _OrbitArcPainter extends CustomPainter {
  _OrbitArcPainter({
    required this.accent,
    required this.secondary,
    this.strokeWidth = 2.4,
    this.sweepFactor = 0.24,
  });

  final Color accent;
  final Color secondary;
  final double strokeWidth;
  final double sweepFactor;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round
      ..shader = SweepGradient(
        colors: [
          Colors.transparent,
          accent.withValues(alpha: 0.92),
          secondary.withValues(alpha: 0.72),
          Colors.transparent,
        ],
        stops: const [0.0, 0.35, 0.65, 1.0],
      ).createShader(rect);

    canvas.drawArc(rect.deflate(strokeWidth), 0, math.pi * 2 * sweepFactor, false, paint);
    canvas.drawArc(rect.deflate(strokeWidth), math.pi, math.pi * 2 * sweepFactor, false, paint);
  }

  @override
  bool shouldRepaint(covariant _OrbitArcPainter old) =>
      old.accent != accent || old.secondary != secondary || old.strokeWidth != strokeWidth;
}

class _CinematicSplashPainter extends CustomPainter {
  _CinematicSplashPainter({
    required this.angle,
    required this.pulse,
    required this.bgIn,
    required this.shock,
    required this.accent,
    required this.secondary,
    required this.stars,
  });

  final double angle;
  final double pulse;
  final double bgIn;
  final double shock;
  final Color accent;
  final Color secondary;
  final List<_StarSeed> stars;

  @override
  void paint(Canvas canvas, Size size) {
    // Sweeping nebula orbs
    final c1 = Offset(
      size.width * (0.24 + math.sin(angle) * 0.12),
      size.height * (0.26 + math.cos(angle) * 0.08),
    );
    final r1 = size.longestSide * (0.58 + pulse * 0.06);
    canvas.drawCircle(
      c1,
      r1,
      Paint()
        ..shader = RadialGradient(
          colors: [
            accent.withValues(alpha: 0.30 * bgIn),
            Colors.transparent,
          ],
        ).createShader(Rect.fromCircle(center: c1, radius: r1)),
    );

    final c2 = Offset(
      size.width * (0.78 + math.cos(angle) * 0.10),
      size.height * (0.72 + math.sin(angle) * 0.09),
    );
    final r2 = size.longestSide * (0.54 + (1 - pulse) * 0.06);
    canvas.drawCircle(
      c2,
      r2,
      Paint()
        ..shader = RadialGradient(
          colors: [
            secondary.withValues(alpha: 0.25 * bgIn),
            Colors.transparent,
          ],
        ).createShader(Rect.fromCircle(center: c2, radius: r2)),
    );

    // Expanding entrance halo burst from center
    if (shock > 0 && shock < 1) {
      final center = size.center(Offset.zero);
      final sr = size.longestSide * 0.65 * shock;
      canvas.drawCircle(
        center,
        sr,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = (1 - shock) * 3.0
          ..color = accent.withValues(alpha: (1 - shock) * 0.28),
      );
    }

    // Parallax bokeh star dust
    final starPaint = Paint();
    for (var i = 0; i < stars.length; i++) {
      final s = stars[i];
      final twinkle = 0.25 + 0.75 * (0.5 + 0.5 * math.sin(angle * s.speed + s.phase));
      final dx = (s.x + math.sin(angle * 0.5 + s.phase) * 0.015) * size.width;
      final dy = ((s.y - angle * 0.02 * s.speed) % 1.0) * size.height;
      starPaint.color = (i.isEven ? Colors.white : accent).withValues(alpha: twinkle * 0.52 * bgIn);
      canvas.drawCircle(Offset(dx, dy), s.r, starPaint);
    }
  }

  @override
  bool shouldRepaint(covariant _CinematicSplashPainter old) =>
      old.angle != angle || old.bgIn != bgIn || old.shock != shock || old.accent != accent;
}
