import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

/// Immersive obsidian splash screen with blooming ambient orbs, luminous soundwave
/// rings, radiant logo entrance, and seamless crossfade into the app shell.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key, this.reduceMotion = false});

  final bool reduceMotion;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(
      vsync: this,
      duration: Duration(milliseconds: widget.reduceMotion ? 320 : 1900),
    )..repeat();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: const Color(0xFF07090F),
      child: AnimatedBuilder(
        animation: _ctrl,
        builder: (context, _) {
          final t = _ctrl.value;
          final angle = t * math.pi * 2;
          final pulse = 0.5 + 0.5 * math.sin(angle);
          final entry = widget.reduceMotion ? 1.0 : Curves.easeOutCubic.transform((t * 2.2).clamp(0.0, 1.0));

          return Stack(
            fit: StackFit.expand,
            children: [
              CustomPaint(
                painter: _SplashBloomPainter(angle: angle, pulse: pulse),
              ),
              Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    SizedBox(
                      width: 196,
                      height: 196,
                      child: Stack(
                        alignment: Alignment.center,
                        children: [
                          // Expanding concentric glow rings
                          for (var i = 0; i < 2; i++)
                            Builder(builder: (_) {
                              final p = ((t + i * 0.5) % 1.0);
                              final r = 74 + p * 116;
                              return Container(
                                width: r,
                                height: r,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  border: Border.all(
                                    color: const Color(0xFF8BB8FF).withValues(alpha: (1 - p) * 0.34),
                                    width: 1.5,
                                  ),
                                ),
                              );
                            }),
                          // Soft radiant bloom orb behind logo
                          Container(
                            width: 120 + pulse * 14,
                            height: 120 + pulse * 14,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              boxShadow: [
                                BoxShadow(
                                  color: const Color(0xFF6B9BFF).withValues(alpha: 0.42 + pulse * 0.16),
                                  blurRadius: 56 + pulse * 14,
                                  spreadRadius: 4,
                                ),
                                BoxShadow(
                                  color: const Color(0xFFC084FC).withValues(alpha: 0.28 + pulse * 0.12),
                                  blurRadius: 72,
                                  spreadRadius: 2,
                                ),
                              ],
                            ),
                          ),
                          // App mark
                          Transform.scale(
                            scale: 0.88 + 0.12 * entry,
                            child: Container(
                              width: 96,
                              height: 96,
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(28),
                                border: Border.all(
                                  color: Colors.white.withValues(alpha: 0.22),
                                  width: 1.4,
                                ),
                                boxShadow: [
                                  BoxShadow(
                                    color: Colors.black.withValues(alpha: 0.55),
                                    blurRadius: 26,
                                    offset: const Offset(0, 12),
                                  ),
                                ],
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: Image.asset('assets/valotune-icon.png', fit: BoxFit.cover),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                    Opacity(
                      opacity: entry,
                      child: RichText(
                        text: const TextSpan(
                          style: TextStyle(
                            fontSize: 34,
                            letterSpacing: -1.1,
                            height: 1.1,
                          ),
                          children: [
                            TextSpan(
                              text: 'valo',
                              style: TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            TextSpan(
                              text: 'tune',
                              style: TextStyle(
                                color: Color(0xFFAAC7FF),
                                fontWeight: FontWeight.w400,
                                shadows: [
                                  Shadow(color: Color(0xAA6B9BFF), blurRadius: 18),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Opacity(
                      opacity: entry * 0.72,
                      child: const Text(
                        'YOUR MUSIC, IN MOTION',
                        style: TextStyle(
                          color: Colors.white70,
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 3.2,
                        ),
                      ),
                    ),
                    const SizedBox(height: 28),
                    // Subtle blooming equalizer pulse bars
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: List.generate(5, (i) {
                        final h = 6.0 + 18.0 * (0.5 + 0.5 * math.sin(angle * 2 + i * 0.9));
                        return Container(
                          width: 4,
                          height: h,
                          margin: const EdgeInsets.symmetric(horizontal: 3),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(99),
                            gradient: const LinearGradient(
                              begin: Alignment.bottomCenter,
                              end: Alignment.topCenter,
                              colors: [Color(0xFF7CA9FF), Color(0xFFC084FC)],
                            ),
                            boxShadow: const [
                              BoxShadow(color: Color(0x807CA9FF), blurRadius: 8),
                            ],
                          ),
                        );
                      }),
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

class _SplashBloomPainter extends CustomPainter {
  _SplashBloomPainter({required this.angle, required this.pulse});

  final double angle;
  final double pulse;

  @override
  void paint(Canvas canvas, Size size) {
    final c1 = Offset(
      size.width * (0.26 + math.sin(angle) * 0.08),
      size.height * (0.28 + math.cos(angle) * 0.06),
    );
    final r1 = size.longestSide * (0.52 + pulse * 0.05);
    canvas.drawCircle(
      c1,
      r1,
      Paint()
        ..shader = RadialGradient(
          colors: [
            const Color(0xFF3B6FD8).withValues(alpha: 0.28),
            Colors.transparent,
          ],
        ).createShader(Rect.fromCircle(center: c1, radius: r1)),
    );

    final c2 = Offset(
      size.width * (0.76 + math.cos(angle) * 0.08),
      size.height * (0.70 + math.sin(angle) * 0.06),
    );
    final r2 = size.longestSide * (0.48 + (1 - pulse) * 0.05);
    canvas.drawCircle(
      c2,
      r2,
      Paint()
        ..shader = RadialGradient(
          colors: [
            const Color(0xFFA855F7).withValues(alpha: 0.22),
            Colors.transparent,
          ],
        ).createShader(Rect.fromCircle(center: c2, radius: r2)),
    );
  }

  @override
  bool shouldRepaint(covariant _SplashBloomPainter old) =>
      old.angle != angle || old.pulse != pulse;
}
