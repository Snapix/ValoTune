import 'package:material_ui/material_ui.dart';

/// Clean, minimal launch splash screen showing only the transparent white
/// ValoTune mascot and wordmark — no effects, rings, glow, or particles.
class SplashScreen extends StatelessWidget {
  const SplashScreen({
    super.key,
    this.reduceMotion = false,
    this.accentColor = const Color(0xFF7CA9FF),
  });

  final bool reduceMotion;
  final Color accentColor;

  @override
  Widget build(BuildContext context) {
    return const ColoredBox(
      color: Color(0xFF0A0C10),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Image(
              image: AssetImage('assets/valotune-mascot.png'),
              width: 112,
              fit: BoxFit.contain,
            ),
            SizedBox(height: 18),
            Text.rich(
              TextSpan(
                style: TextStyle(
                  fontSize: 28,
                  letterSpacing: -0.6,
                  height: 1.1,
                ),
                children: [
                  TextSpan(
                    text: 'valo',
                    style: TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  TextSpan(
                    text: 'tune',
                    style: TextStyle(
                      color: Colors.white70,
                      fontWeight: FontWeight.w400,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
