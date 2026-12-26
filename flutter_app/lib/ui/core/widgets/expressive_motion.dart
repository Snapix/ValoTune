import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

/// ArchiveTune-style staggered entrance reveal (fade + upward slide + slight scale).
class RevealItem extends StatefulWidget {
  const RevealItem({
    super.key,
    required this.child,
    this.index = 0,
    this.enabled = true,
    this.offsetY = 22,
  });

  final Widget child;
  final int index;
  final bool enabled;
  final double offsetY;

  @override
  State<RevealItem> createState() => _RevealItemState();
}

class _RevealItemState extends State<RevealItem> with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;
  late final Animation<double> _curve;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 480),
      value: widget.enabled ? 0 : 1,
    );
    _curve = CurvedAnimation(parent: _ctrl, curve: Curves.easeOutCubic);
    if (widget.enabled) {
      final delayMs = (widget.index.clamp(0, 10)) * 45;
      Future.delayed(Duration(milliseconds: delayMs), () {
        if (mounted) _ctrl.forward();
      });
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.enabled) return widget.child;
    return AnimatedBuilder(
      animation: _curve,
      builder: (context, child) {
        final v = _curve.value;
        final scale = 0.95 + 0.05 * v;
        return Opacity(
          opacity: v.clamp(0.0, 1.0),
          child: Transform.translate(
            offset: Offset(0, (1 - v) * widget.offsetY),
            child: Transform.scale(scale: scale, child: child),
          ),
        );
      },
      child: widget.child,
    );
  }
}

/// Interactive press-bounce and hover-lift surface wrapper matching M3 Expressive feel.
class ExpressiveBounce extends StatefulWidget {
  const ExpressiveBounce({
    super.key,
    required this.child,
    required this.onTap,
    this.borderRadius = 20,
    this.hoverScale = 1.025,
    this.pressScale = 0.96,
  });

  final Widget child;
  final VoidCallback onTap;
  final double borderRadius;
  final double hoverScale;
  final double pressScale;

  @override
  State<ExpressiveBounce> createState() => _ExpressiveBounceState();
}

class _ExpressiveBounceState extends State<ExpressiveBounce> {
  bool _hovered = false;
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final scale = _pressed
        ? widget.pressScale
        : _hovered
            ? widget.hoverScale
            : 1.0;

    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: GestureDetector(
        onTapDown: (_) => setState(() => _pressed = true),
        onTapUp: (_) {
          setState(() => _pressed = false);
          widget.onTap();
        },
        onTapCancel: () => setState(() => _pressed = false),
        child: AnimatedScale(
          scale: scale,
          duration: Duration(milliseconds: _pressed ? 110 : 240),
          curve: _pressed ? Curves.easeOut : Curves.easeOutBack,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(widget.borderRadius),
            child: widget.child,
          ),
        ),
      ),
    );
  }
}

/// Organic scalloped badge shape echoing ArchiveTune's `MaterialShapes.Cookie*` / `Flower`.
class CookieShape extends StatelessWidget {
  const CookieShape({
    super.key,
    required this.size,
    required this.color,
    this.lobes = 9,
    this.depth = 0.085,
    this.child,
  });

  final double size;
  final Color color;
  final int lobes;
  final double depth;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _CookiePainter(color: color, lobes: lobes, depth: depth),
        child: child != null ? Center(child: child) : null,
      ),
    );
  }
}

class _CookiePainter extends CustomPainter {
  _CookiePainter({required this.color, required this.lobes, required this.depth});
  final Color color;
  final int lobes;
  final double depth;

  @override
  void paint(Canvas canvas, Size size) {
    final cx = size.width / 2;
    final cy = size.height / 2;
    final baseR = math.min(cx, cy) * (1 - depth);
    final amp = math.min(cx, cy) * depth;
    final path = Path();
    const steps = 120;
    for (var i = 0; i <= steps; i++) {
      final a = (i / steps) * math.pi * 2;
      final r = baseR + math.sin(a * lobes) * amp;
      final x = cx + math.cos(a) * r;
      final y = cy + math.sin(a) * r;
      if (i == 0) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }
    path.close();
    canvas.drawPath(path, Paint()..color = color);
  }

  @override
  bool shouldRepaint(covariant _CookiePainter old) =>
      old.color != color || old.lobes != lobes || old.depth != depth;
}

/// Animated equalizer bars shown on the currently playing track.
class PlayingEqIndicator extends StatefulWidget {
  const PlayingEqIndicator({
    super.key,
    required this.playing,
    this.color = Colors.white,
    this.size = 18,
  });

  final bool playing;
  final Color color;
  final double size;

  @override
  State<PlayingEqIndicator> createState() => _PlayingEqIndicatorState();
}

class _PlayingEqIndicatorState extends State<PlayingEqIndicator>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 900));
    if (widget.playing) _ctrl.repeat();
  }

  @override
  void didUpdateWidget(covariant PlayingEqIndicator old) {
    super.didUpdateWidget(old);
    if (widget.playing && !_ctrl.isAnimating) {
      _ctrl.repeat();
    } else if (!widget.playing && _ctrl.isAnimating) {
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
    return SizedBox(
      width: widget.size,
      height: widget.size,
      child: AnimatedBuilder(
        animation: _ctrl,
        builder: (context, _) {
          return Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: List.generate(3, (i) {
              final phase = (_ctrl.value * math.pi * 2) + i * 1.4;
              final hFrac = widget.playing ? (0.3 + 0.65 * (0.5 + 0.5 * math.sin(phase))) : 0.28;
              return Container(
                width: widget.size * 0.2,
                height: widget.size * hFrac,
                decoration: BoxDecoration(
                  color: widget.color,
                  borderRadius: BorderRadius.circular(2),
                ),
              );
            }),
          );
        },
      ),
    );
  }
}
