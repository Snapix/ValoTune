import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

/// ArchiveTune-inspired Material 3 Expressive wavy progress scrubber.
/// Smooth sine wave while playing, flattens when paused or scrubbing,
/// vertical pill thumb with gap between active and inactive tracks.
class WavyScrubber extends StatefulWidget {
  const WavyScrubber({
    super.key,
    required this.value,
    required this.max,
    required this.isPlaying,
    required this.onSeek,
    this.activeColor,
    this.inactiveColor,
    this.compact = false,
  });

  final double value;
  final double max;
  final bool isPlaying;
  final ValueChanged<double> onSeek;
  final Color? activeColor;
  final Color? inactiveColor;
  final bool compact;

  @override
  State<WavyScrubber> createState() => _WavyScrubberState();
}

class _WavyScrubberState extends State<WavyScrubber> with SingleTickerProviderStateMixin {
  late final AnimationController _ticker;
  double? _dragRatio;
  double _phase = 0;
  double _amp = 0;
  Duration _lastElapsed = Duration.zero;

  @override
  void initState() {
    super.initState();
    _amp = widget.isPlaying ? 1.0 : 0.0;
    _ticker = AnimationController(vsync: this, duration: const Duration(days: 1))
      ..addListener(_onTick);
    if (widget.isPlaying) _ticker.repeat();
  }

  @override
  void didUpdateWidget(covariant WavyScrubber old) {
    super.didUpdateWidget(old);
    if (widget.isPlaying != old.isPlaying && !_ticker.isAnimating) {
      _lastElapsed = Duration.zero;
      _ticker.repeat();
    }
  }

  void _onTick() {
    final elapsed = _ticker.lastElapsedDuration ?? Duration.zero;
    final dt = ((elapsed - _lastElapsed).inMicroseconds / 1000000.0).clamp(0.0, 0.05);
    _lastElapsed = elapsed;

    final targetAmp = (widget.isPlaying && _dragRatio == null) ? 1.0 : 0.0;
    final nextAmp = _amp + (targetAmp - _amp) * math.min(1.0, dt * 8.0);
    if (widget.isPlaying && _dragRatio == null) {
      _phase = (_phase + dt * 4.8) % (math.pi * 2);
    }
    if ((nextAmp - _amp).abs() > 0.002 || (widget.isPlaying && _dragRatio == null)) {
      _amp = nextAmp;
      setState(() {});
    } else if (!widget.isPlaying && _ticker.isAnimating) {
      _amp = 0;
      _ticker.stop();
      setState(() {});
    }
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  double _ratioFromDx(double dx, double width) {
    if (width <= 0) return 0;
    return (dx / width).clamp(0.0, 1.0);
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final active = widget.activeColor ?? scheme.primary;
    final inactive = widget.inactiveColor ?? scheme.outlineVariant.withValues(alpha: 0.65);
    final ratio = _dragRatio ?? (widget.max > 0 ? (widget.value / widget.max).clamp(0.0, 1.0) : 0.0);
    final height = widget.compact ? 22.0 : 34.0;

    return LayoutBuilder(
      builder: (context, constraints) {
        final w = constraints.maxWidth;
        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onHorizontalDragStart: (d) => setState(() => _dragRatio = _ratioFromDx(d.localPosition.dx, w)),
          onHorizontalDragUpdate: (d) => setState(() => _dragRatio = _ratioFromDx(d.localPosition.dx, w)),
          onHorizontalDragEnd: (_) {
            final r = _dragRatio;
            setState(() => _dragRatio = null);
            if (r != null && widget.max > 0) widget.onSeek(r * widget.max);
          },
          onTapDown: (d) {
            final r = _ratioFromDx(d.localPosition.dx, w);
            if (widget.max > 0) widget.onSeek(r * widget.max);
          },
          child: SizedBox(
            height: height,
            width: double.infinity,
            child: CustomPaint(
              painter: _WavyScrubberPainter(
                ratio: ratio,
                phase: _phase,
                amplitude: _amp * (widget.compact ? 2.2 : 3.8),
                strokeWidth: widget.compact ? 3.2 : 4.6,
                dragging: _dragRatio != null,
                activeColor: active,
                inactiveColor: inactive,
              ),
            ),
          ),
        );
      },
    );
  }
}

class _WavyScrubberPainter extends CustomPainter {
  _WavyScrubberPainter({
    required this.ratio,
    required this.phase,
    required this.amplitude,
    required this.strokeWidth,
    required this.dragging,
    required this.activeColor,
    required this.inactiveColor,
  });

  final double ratio;
  final double phase;
  final double amplitude;
  final double strokeWidth;
  final bool dragging;
  final Color activeColor;
  final Color inactiveColor;

  @override
  void paint(Canvas canvas, Size size) {
    final cy = size.height / 2;
    final thumbX = (ratio * size.width).clamp(3.0, size.width - 3.0);
    final gap = dragging ? 10.0 : 8.0;

    // Inactive line
    if (thumbX + gap < size.width) {
      final inactivePaint = Paint()
        ..color = inactiveColor
        ..strokeWidth = strokeWidth
        ..strokeCap = StrokeCap.round
        ..style = PaintingStyle.stroke;
      canvas.drawLine(Offset(thumbX + gap, cy), Offset(size.width, cy), inactivePaint);

      // End stop dot (M3 Expressive detail)
      canvas.drawCircle(
        Offset(size.width - strokeWidth * 0.6, cy),
        strokeWidth * 0.45,
        Paint()..color = activeColor.withValues(alpha: 0.7),
      );
    }

    // Active wavy path
    final endX = math.max(0.0, thumbX - gap);
    if (endX > 1) {
      final path = Path();
      const step = 3.0;
      const freq = 0.14;
      path.moveTo(0, cy + math.sin(phase) * amplitude);
      for (double x = step; x <= endX; x += step) {
        final y = cy + math.sin(x * freq + phase) * amplitude;
        path.lineTo(x, y);
      }
      path.lineTo(endX, cy + math.sin(endX * freq + phase) * amplitude);

      if (amplitude > 0.2) {
        final glowPaint = Paint()
          ..color = activeColor.withValues(alpha: 0.34)
          ..strokeWidth = strokeWidth * 2.8
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round
          ..style = PaintingStyle.stroke
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5);
        canvas.drawPath(path, glowPaint);
      }

      final activePaint = Paint()
        ..color = activeColor
        ..strokeWidth = strokeWidth
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round
        ..style = PaintingStyle.stroke;
      canvas.drawPath(path, activePaint);
    }

    // Vertical pill thumb with subtle bloom
    final thumbW = dragging ? 6.5 : 4.5;
    final thumbH = dragging ? size.height * 0.85 : size.height * 0.66;
    final rect = RRect.fromRectAndRadius(
      Rect.fromCenter(center: Offset(thumbX, cy), width: thumbW, height: thumbH),
      Radius.circular(thumbW),
    );
    canvas.drawRRect(
      rect,
      Paint()
        ..color = activeColor.withValues(alpha: dragging ? 0.55 : 0.32)
        ..maskFilter = MaskFilter.blur(BlurStyle.normal, dragging ? 7 : 4),
    );
    canvas.drawRRect(rect, Paint()..color = activeColor);
  }

  @override
  bool shouldRepaint(covariant _WavyScrubberPainter old) =>
      old.ratio != ratio ||
      old.phase != phase ||
      old.amplitude != amplitude ||
      old.dragging != dragging ||
      old.activeColor != activeColor ||
      old.inactiveColor != inactiveColor;
}
