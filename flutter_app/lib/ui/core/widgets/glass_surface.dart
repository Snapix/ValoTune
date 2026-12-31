import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

/// Flutter port of React Bits `<GlassSurface />` + `<GlassLens />`.
///
/// Replicates the core visual & tactile physics in 60fps native Flutter:
/// - Real frosted backdrop blur (`BackdropFilter`) with saturation/brightness matrix
/// - Adaptive light/dark glass tint & `tintOpacity`
/// - Directional specular rim light + inner edge gleam (`lightAngle`, `shine`)
/// - Optional hover pointer light tracking (`followPointer`)
/// - Elastic spring press/stretch/drag response + radial touch glow hotspot
/// - Draggable liquid-glass pill lens (`GlassNavDock`) that lifts, expands,
///   catches chromatic edge glints, and settles onto tabs with spring physics.
class GlassSurface extends StatefulWidget {
  const GlassSurface({
    super.key,
    required this.child,
    this.width,
    this.height,
    this.borderRadius = 28,
    this.tint,
    this.tintOpacity = 0.22,
    this.frost = 10,
    this.refraction = 1.0,
    this.dispersion = 0.0,
    this.shine = 1.0,
    this.lightAngle = 0.0,
    this.shadow = 0.5,
    this.saturation = 1.15,
    this.brightness = 1.02,
    this.elasticity = 1.0,
    this.interactive = true,
    this.followPointer = false,
    this.glowColor,
    this.glowAlpha = 0.0,
    this.reduceMotion = false,
    this.padding = EdgeInsets.zero,
    this.onPointerDown,
    this.onPointerMove,
    this.onPointerUp,
  });

  final Widget child;
  final double? width;
  final double? height;
  final double borderRadius;

  /// Null acts like `'auto'` (picks light or dark glass from theme brightness).
  final Color? tint;
  final double tintOpacity;
  final double frost;
  final double refraction;
  final double dispersion;
  final double shine;
  final double lightAngle;
  final double shadow;
  final double saturation;
  final double brightness;
  final double elasticity;
  final bool interactive;
  final bool followPointer;
  final Color? glowColor;
  final double glowAlpha;
  final bool reduceMotion;
  final EdgeInsetsGeometry padding;
  final ValueChanged<PointerDownEvent>? onPointerDown;
  final ValueChanged<PointerMoveEvent>? onPointerMove;
  final ValueChanged<PointerEvent>? onPointerUp;

  @override
  State<GlassSurface> createState() => _GlassSurfaceState();
}

class _Spring1D {
  _Spring1D(this.value) : target = value;
  double value;
  double target;
  double speed = 0;

  void step(double response, double damping, double dt) {
    final rate = (2 * math.pi) / math.max(0.05, response);
    final away = value - target;
    final firm = math.exp(-rate * damping * dt);
    if (damping >= 1.0) {
      final push = speed + rate * away;
      final left = firm * (away + push * dt);
      value = target + left;
      speed = firm * push - rate * left;
    } else {
      final swing = rate * math.sqrt(1 - damping * damping);
      final push = (speed + damping * rate * away) / swing;
      final cos = math.cos(swing * dt);
      final sin = math.sin(swing * dt);
      final left = firm * (away * cos + push * sin);
      value = target + left;
      speed = firm * swing * (push * cos - away * sin) - damping * rate * left;
    }
    if ((value - target).abs() < 0.0005 && speed.abs() < 0.005) {
      value = target;
      speed = 0;
    }
  }

  bool get isSettled => value == target && speed == 0;
}

class _GlassSurfaceState extends State<GlassSurface> with SingleTickerProviderStateMixin {
  late final Ticker _ticker;
  Duration _lastTick = Duration.zero;
  Size _size = const Size(200, 64);

  final _sx = _Spring1D(1.0);
  final _sy = _Spring1D(1.0);
  final _tx = _Spring1D(0.0);
  final _ty = _Spring1D(0.0);
  final _wash = _Spring1D(0.0);
  final _spotLamp = _Spring1D(0.0);
  final _spotX = _Spring1D(0.0);
  final _spotY = _Spring1D(0.0);
  final _lightRad = _Spring1D(-math.pi / 2);

  bool _held = false;
  Offset _pressStart = Offset.zero;
  Offset _pressAt = Offset.zero;
  double _restLightRad = -math.pi / 2;

  @override
  void initState() {
    super.initState();
    _restLightRad = (widget.lightAngle - 90) * math.pi / 180.0;
    _lightRad.value = _restLightRad;
    _lightRad.target = _restLightRad;
    _ticker = createTicker(_onTick);
  }

  @override
  void didUpdateWidget(covariant GlassSurface old) {
    super.didUpdateWidget(old);
    _restLightRad = (widget.lightAngle - 90) * math.pi / 180.0;
    if (!widget.followPointer && (_lightRad.target - _restLightRad).abs() > 0.001) {
      _lightRad.target = _restLightRad;
      _wake();
    }
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  void _wake() {
    if (widget.reduceMotion) return;
    if (!_ticker.isActive) {
      _lastTick = Duration.zero;
      _ticker.start();
    }
  }

  double _pullAlong(double from, double to, double length, double give) {
    final inside = to.clamp(0.0, length) - from.clamp(0.0, length);
    final excess = math.max(0.0, (to - from).abs() - 0.75 * inside.abs());
    return (to - from).sign * math.min(32.0 / math.max(1.0, length), excess / give);
  }

  void _aim() {
    final soft = (widget.reduceMotion || !widget.interactive) ? 0.0 : widget.elasticity;
    final w = math.max(1.0, _size.width);
    final h = math.max(1.0, _size.height);
    final longSide = math.max(w, h);
    final shortSide = math.min(w, h);
    final large = longSide >= 120;
    final thick = large ? ((shortSide - 44.0) / 116.0).clamp(0.0, 1.0) : 0.0;
    final swell = (16.0 + (4.0 - 16.0) * thick) / longSide;
    final give = large ? 6000.0 + (24000.0 - 6000.0) * thick : 2000.0;

    final across = _held ? _pullAlong(_pressStart.dx, _pressAt.dx, w, give) : 0.0;
    final down = _held ? _pullAlong(_pressStart.dy, _pressAt.dy, h, give) : 0.0;
    final strain = across.abs() - down.abs();
    final base = _held ? swell : 0.0;

    _sx.target = 1.0 + soft * (base + strain);
    _sy.target = 1.0 + soft * (base - strain);
    _tx.target = soft * w * across;
    _ty.target = soft * h * down;
    _wash.target = (_held && widget.interactive) ? (1.0 - thick * 0.75) : 0.0;
    _spotLamp.target = (_held && widget.interactive) ? 1.0 : 0.0;
    _spotX.target = _pressAt.dx.clamp(0.0, w);
    _spotY.target = _pressAt.dy.clamp(0.0, h);
  }

  void _onTick(Duration elapsed) {
    final dt = _lastTick == Duration.zero
        ? (1.0 / 60.0)
        : ((elapsed - _lastTick).inMicroseconds / 1000000.0).clamp(0.001, 0.05);
    _lastTick = elapsed;

    _aim();
    final resp = _held ? 0.28 : 0.38;
    final damp = _held ? 0.625 : 0.56;

    _sx.step(resp, damp, dt);
    _sy.step(resp, damp, dt);
    _tx.step(resp, damp, dt);
    _ty.step(resp, damp, dt);
    _wash.step(_held ? 0.12 : 0.42, 1.0, dt);
    _spotLamp.step(_held ? 0.10 : 0.45, 1.0, dt);
    _spotX.step(0.08, 1.0, dt);
    _spotY.step(0.08, 1.0, dt);
    _lightRad.step(0.45, 0.9, dt);

    final settled = _sx.isSettled &&
        _sy.isSettled &&
        _tx.isSettled &&
        _ty.isSettled &&
        _wash.isSettled &&
        _spotLamp.isSettled &&
        _spotX.isSettled &&
        _spotY.isSettled &&
        _lightRad.isSettled;
    if (settled) _ticker.stop();
    setState(() {});
  }

  void _handleDown(PointerDownEvent e) {
    widget.onPointerDown?.call(e);
    if (!widget.interactive) return;
    _held = true;
    _pressStart = e.localPosition;
    _pressAt = e.localPosition;
    _spotX.value = e.localPosition.dx.clamp(0.0, _size.width);
    _spotY.value = e.localPosition.dy.clamp(0.0, _size.height);
    _aim();
    _wake();
  }

  void _handleMove(PointerMoveEvent e) {
    widget.onPointerMove?.call(e);
    if (!_held) return;
    _pressAt = e.localPosition;
    _aim();
    _wake();
  }

  void _handleUp(PointerEvent e) {
    widget.onPointerUp?.call(e);
    if (!_held) return;
    _held = false;
    _aim();
    _wake();
  }

  void _handleHover(PointerHoverEvent e) {
    if (!widget.followPointer || widget.reduceMotion) return;
    final dx = e.localPosition.dx - _size.width / 2;
    final dy = e.localPosition.dy - _size.height / 2;
    final turn = math.atan2(dy, dx) - _restLightRad;
    final wrapped = math.atan2(math.sin(turn), math.cos(turn)).clamp(-1.3, 1.3);
    _lightRad.target = _restLightRad + wrapped * 0.7;
    _wake();
  }

  ColorFilter? _buildToneFilter() {
    final s = widget.saturation;
    final b = widget.brightness;
    if ((s - 1.0).abs() < 0.01 && (b - 1.0).abs() < 0.01) return null;
    const lr = 0.2126;
    const lg = 0.7152;
    const lb = 0.0722;
    final sr = (1 - s) * lr;
    final sg = (1 - s) * lg;
    final sb = (1 - s) * lb;
    return ColorFilter.matrix([
      (sr + s) * b, sg * b, sb * b, 0, 0,
      sr * b, (sg + s) * b, sb * b, 0, 0,
      sr * b, sg * b, (sb + s) * b, 0, 0,
      0, 0, 0, 1, 0,
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final baseTint = widget.tint ?? (isDark ? const Color(0xFF1A1A1F) : const Color(0xFFFFFFFF));
    final sigma = (widget.frost * 1.8).clamp(0.0, 32.0);
    final toneFilter = _buildToneFilter();
    final radius = BorderRadius.circular(widget.borderRadius);
    final shadowStrength = widget.shadow.clamp(0.0, 1.0);

    Widget surface = DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: radius,
        boxShadow: [
          if (shadowStrength > 0.01)
            BoxShadow(
              color: Colors.black.withValues(alpha: (isDark ? 0.44 : 0.16) * shadowStrength),
              blurRadius: 28 * (0.6 + shadowStrength * 0.5),
              offset: const Offset(0, 10),
            ),
          if (widget.glowColor != null && widget.glowAlpha > 0.005)
            BoxShadow(
              color: widget.glowColor!.withValues(alpha: widget.glowAlpha.clamp(0.0, 0.55)),
              blurRadius: 26,
              offset: const Offset(0, 6),
            ),
        ],
      ),
      child: ClipRRect(
        borderRadius: radius,
        child: BackdropFilter(
          filter: toneFilter != null && sigma > 0.05
              ? ImageFilter.compose(
                  outer: toneFilter,
                  inner: ImageFilter.blur(sigmaX: sigma, sigmaY: sigma),
                )
              : ImageFilter.blur(sigmaX: math.max(0.01, sigma), sigmaY: math.max(0.01, sigma)),
          child: CustomPaint(
            foregroundPainter: _GlassRimPainter(
              radius: widget.borderRadius,
              isDark: isDark,
              shine: widget.shine,
              refraction: widget.refraction,
              dispersion: widget.dispersion,
              lightAngleRad: _lightRad.value,
              wash: _wash.value,
              spotLamp: _spotLamp.value,
              spotCenter: Offset(_spotX.value, _spotY.value),
            ),
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: radius,
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [
                    baseTint.withValues(alpha: (widget.tintOpacity + (isDark ? 0.06 : 0.08)).clamp(0.0, 0.96)),
                    baseTint.withValues(alpha: widget.tintOpacity.clamp(0.0, 0.96)),
                    baseTint.withValues(alpha: (widget.tintOpacity + (isDark ? 0.02 : -0.04)).clamp(0.0, 0.96)),
                  ],
                ),
              ),
              child: Padding(
                padding: widget.padding,
                child: widget.child,
              ),
            ),
          ),
        ),
      ),
    );

    if (!widget.reduceMotion) {
      final matrix = Matrix4.identity()
        ..translateByDouble(_tx.value, _ty.value, 0.0, 1.0)
        ..scaleByDouble(_sx.value, _sy.value, 1.0, 1.0);
      surface = Transform(
        alignment: Alignment.center,
        transform: matrix,
        child: surface,
      );
    }

    return LayoutBuilder(
      builder: (context, constraints) {
        final w = widget.width ?? (constraints.maxWidth.isFinite ? constraints.maxWidth : 200.0);
        final h = widget.height ?? (constraints.maxHeight.isFinite ? constraints.maxHeight : 64.0);
        _size = Size(w, h);
        Widget interactive = Listener(
          behavior: HitTestBehavior.translucent,
          onPointerDown: _handleDown,
          onPointerMove: _handleMove,
          onPointerUp: _handleUp,
          onPointerCancel: _handleUp,
          child: SizedBox(width: widget.width, height: widget.height, child: surface),
        );
        if (widget.followPointer) {
          interactive = MouseRegion(
            onHover: _handleHover,
            onExit: (_) {
              _lightRad.target = _restLightRad;
              _wake();
            },
            child: interactive,
          );
        }
        return interactive;
      },
    );
  }
}

class _GlassRimPainter extends CustomPainter {
  const _GlassRimPainter({
    required this.radius,
    required this.isDark,
    required this.shine,
    required this.refraction,
    required this.dispersion,
    required this.lightAngleRad,
    required this.wash,
    required this.spotLamp,
    required this.spotCenter,
  });

  final double radius;
  final bool isDark;
  final double shine;
  final double refraction;
  final double dispersion;
  final double lightAngleRad;
  final double wash;
  final double spotLamp;
  final Offset spotCenter;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final rrect = RRect.fromRectAndRadius(rect.deflate(0.6), Radius.circular(radius));
    final dx = math.cos(lightAngleRad);
    final dy = math.sin(lightAngleRad);
    final lightBegin = Alignment(dx, dy);
    final lightEnd = Alignment(-dx, -dy);

    // 1. Subtle interactive surface wash + radial touch hotspot
    if (wash > 0.005 || spotLamp > 0.005) {
      canvas.save();
      canvas.clipRRect(rrect);
      if (wash > 0.005) {
        canvas.drawRect(
          rect,
          Paint()..color = Colors.white.withValues(alpha: (isDark ? 0.09 : 0.20) * wash),
        );
      }
      if (spotLamp > 0.005) {
        final spotR = math.min(size.height * 1.45, 130.0);
        canvas.drawCircle(
          spotCenter,
          spotR,
          Paint()
            ..shader = RadialGradient(
              colors: [
                Colors.white.withValues(alpha: (isDark ? 0.24 : 0.36) * spotLamp),
                Colors.white.withValues(alpha: (isDark ? 0.08 : 0.14) * spotLamp),
                Colors.transparent,
              ],
              stops: const [0.0, 0.45, 1.0],
            ).createShader(Rect.fromCircle(center: spotCenter, radius: spotR)),
        );
      }
      canvas.restore();
    }

    // 2. Soft inner refraction gleam along the top/bottom bevel
    if (refraction > 0.01 && shine > 0.01) {
      final gleamPaint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3.2
        ..shader = LinearGradient(
          begin: lightBegin,
          end: lightEnd,
          colors: [
            Colors.white.withValues(alpha: (isDark ? 0.14 : 0.38) * shine * refraction.clamp(0.0, 1.4)),
            Colors.transparent,
            Colors.transparent,
            Colors.white.withValues(alpha: (isDark ? 0.09 : 0.24) * shine * refraction.clamp(0.0, 1.4)),
          ],
          stops: const [0.0, 0.28, 0.72, 1.0],
        ).createShader(rect);
      canvas.drawRRect(rrect.deflate(1.2), gleamPaint);
    }

    // 3. Optional chromatic edge dispersion when lifted / dispersion > 0
    if (dispersion > 0.01) {
      final dispPaint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.4
        ..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            const Color(0xFF60A5FA).withValues(alpha: 0.45 * dispersion),
            Colors.transparent,
            const Color(0xFFF472B6).withValues(alpha: 0.40 * dispersion),
          ],
        ).createShader(rect);
      canvas.drawRRect(rrect.deflate(0.8), dispPaint);
    }

    // 4. Crisp dual-sided specular glass rim
    final rimPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.05
      ..shader = LinearGradient(
        begin: lightBegin,
        end: lightEnd,
        colors: [
          Colors.white.withValues(alpha: (isDark ? 0.42 : 0.78) * shine.clamp(0.0, 1.4)),
          Colors.white.withValues(alpha: (isDark ? 0.10 : 0.20) * shine.clamp(0.0, 1.4)),
          Colors.white.withValues(alpha: (isDark ? 0.24 : 0.48) * shine.clamp(0.0, 1.4)),
        ],
        stops: const [0.0, 0.5, 1.0],
      ).createShader(rect);
    canvas.drawRRect(rrect, rimPaint);
  }

  @override
  bool shouldRepaint(covariant _GlassRimPainter old) =>
      old.radius != radius ||
      old.isDark != isDark ||
      old.shine != shine ||
      old.refraction != refraction ||
      old.dispersion != dispersion ||
      (old.lightAngleRad - lightAngleRad).abs() > 0.002 ||
      (old.wash - wash).abs() > 0.004 ||
      (old.spotLamp - spotLamp).abs() > 0.004 ||
      old.spotCenter != spotCenter;
}

/// Icon-only liquid-glass bottom dock built with `<GlassSurface />` + `<GlassLens />`.
/// Supports tapping any icon AND pressing & dragging the liquid-glass lens across tabs.
class GlassNavDock extends StatefulWidget {
  const GlassNavDock({
    super.key,
    required this.items,
    required this.selectedIndex,
    required this.onChanged,
    required this.scheme,
    required this.glowFactor,
    this.reduceMotion = false,
  });

  /// `(outlinedIcon, selectedIcon, tooltip)` tuples.
  final List<(IconData, IconData, String)> items;
  final int selectedIndex;
  final ValueChanged<int> onChanged;
  final ColorScheme scheme;
  final double glowFactor;
  final bool reduceMotion;

  @override
  State<GlassNavDock> createState() => _GlassNavDockState();
}

class _GlassNavDockState extends State<GlassNavDock> with SingleTickerProviderStateMixin {
  late final Ticker _ticker;
  Duration _lastTick = Duration.zero;

  final _x = _Spring1D(0.0); // normalized center in [0..count-1]
  final _lift = _Spring1D(0.0); // 0 = resting pill, 1 = lifted clear-glass lens
  final _sx = _Spring1D(1.0); // elastic horizontal stretch
  final _sy = _Spring1D(1.0); // elastic vertical squash

  bool _dragging = false;
  bool _initialized = false;
  double _width = 300.0;
  int _hoverIndex = 0;
  double _lastX = 0.0;
  double _smoothVel = 0.0;

  static const double _barHeight = 64.0;
  static const double _innerPad = 5.0;

  @override
  void initState() {
    super.initState();
    _hoverIndex = widget.selectedIndex;
    _x.value = widget.selectedIndex.toDouble();
    _x.target = widget.selectedIndex.toDouble();
    _lastX = _x.value;
    _ticker = createTicker(_onTick);
  }

  @override
  void didUpdateWidget(covariant GlassNavDock old) {
    super.didUpdateWidget(old);
    if (!_dragging && widget.selectedIndex != _hoverIndex) {
      _hoverIndex = widget.selectedIndex;
      _x.target = widget.selectedIndex.toDouble();
      if (widget.reduceMotion) {
        _x.value = _x.target;
        _x.speed = 0;
        _lift.value = 0;
        _lift.target = 0;
        _sx.value = 1;
        _sy.value = 1;
      } else {
        _wake();
      }
    }
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  void _wake() {
    if (widget.reduceMotion) return;
    if (!_ticker.isActive) {
      _lastTick = Duration.zero;
      _ticker.start();
    }
  }

  void _onTick(Duration elapsed) {
    final dt = _lastTick == Duration.zero
        ? (1.0 / 60.0)
        : ((elapsed - _lastTick).inMicroseconds / 1000000.0).clamp(0.001, 0.05);
    _lastTick = elapsed;

    final prevX = _x.value;
    _x.step(_dragging ? 0.16 : 0.34, _dragging ? 0.85 : 0.78, dt);
    _lift.step(_dragging ? 0.22 : 0.26, 0.86, dt);

    // Velocity-driven elastic lens stretch (matches React beatLens)
    final vel = ((_x.value - prevX) / dt).abs();
    _smoothVel = _smoothVel * 0.75 + vel * 0.25;
    final stretch = (_smoothVel * 0.026).clamp(0.0, 0.16);
    _sx.target = 1.0 + stretch;
    _sy.target = 1.0 - stretch * 0.55;
    _sx.step(0.28, 0.65, dt);
    _sy.step(0.28, 0.65, dt);
    _lastX = _x.value;

    final settled = _x.isSettled && _lift.isSettled && _sx.isSettled && _sy.isSettled;
    if (settled) {
      _smoothVel = 0;
      _ticker.stop();
    }
    setState(() {});
  }

  int _indexAt(double dx) {
    final usable = math.max(1.0, _width - _innerPad * 2);
    final slotW = usable / widget.items.length;
    return ((dx - _innerPad) / slotW).floor().clamp(0, widget.items.length - 1);
  }

  double _posAt(double dx) {
    final usable = math.max(1.0, _width - _innerPad * 2);
    final slotW = usable / widget.items.length;
    return ((dx - _innerPad) / slotW - 0.5).clamp(0.0, (widget.items.length - 1).toDouble());
  }

  void _onDown(PointerDownEvent e) {
    final idx = _indexAt(e.localPosition.dx);
    _dragging = true;
    _hoverIndex = idx;
    _x.target = idx.toDouble();
    _lift.target = 1.0;
    if (idx != widget.selectedIndex) {
      HapticFeedback.selectionClick();
    }
    _wake();
    setState(() {});
  }

  void _onMove(PointerMoveEvent e) {
    if (!_dragging) return;
    final pos = _posAt(e.localPosition.dx);
    final idx = pos.round().clamp(0, widget.items.length - 1);
    _x.target = pos;
    if (idx != _hoverIndex) {
      _hoverIndex = idx;
      HapticFeedback.selectionClick();
    }
    _wake();
  }

  void _onUp(PointerEvent e) {
    if (!_dragging) return;
    _dragging = false;
    final idx = _hoverIndex;
    _x.target = idx.toDouble();
    _lift.target = 0.0;
    if (idx != widget.selectedIndex) {
      widget.onChanged(idx);
    }
    if (widget.reduceMotion) {
      _x.value = _x.target;
      _lift.value = 0;
    } else {
      _wake();
    }
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final scheme = widget.scheme;
    final count = widget.items.length;

    return LayoutBuilder(
      builder: (context, constraints) {
        final barW = constraints.maxWidth.isFinite ? constraints.maxWidth : 340.0;
        _width = barW;
        if (!_initialized) {
          _initialized = true;
          _x.value = widget.selectedIndex.toDouble();
          _x.target = _x.value;
          _lastX = _x.value;
        }
        final usableW = math.max(1.0, barW - _innerPad * 2);
        final slotW = usableW / count;
        final lift = _lift.value.clamp(0.0, 1.0);

        // Lens geometry expands noticeably beyond the dock bar when touched/dragged (iOS Liquid Glass pop)
        final baseLensW = math.max(48.0, slotW - 4.0);
        const baseLensH = _barHeight - _innerPad * 2;
        final lensW = (baseLensW + 26.0 * lift) * _sx.value;
        final lensH = (baseLensH + 22.0 * lift) * _sy.value;
        final lensCenterX = _innerPad + (_x.value + 0.5) * slotW;
        final lensLeft = (lensCenterX - lensW / 2).clamp(-14.0, barW - lensW + 14.0);
        final lensTop = (_barHeight - lensH) / 2;

        final unselectedColor = isDark
            ? Colors.white.withValues(alpha: 0.68)
            : Colors.black.withValues(alpha: 0.60);
        final selectedColor = isDark ? scheme.onPrimaryContainer : scheme.onPrimaryContainer;

        final lensRect = Rect.fromLTWH(lensLeft, lensTop, lensW, lensH);
        final lensRRect = RRect.fromRectAndRadius(lensRect, Radius.circular(lensH / 2));

        // Base row of icons (unselected look)
        Widget buildIcons({required bool activeLayer}) {
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: _innerPad),
            child: SizedBox(
              height: _barHeight,
              child: Row(
                children: List.generate(count, (i) {
                  final d = widget.items[i];
                  final dist = (_x.value - i).abs();
                  final magnify = activeLayer ? (1.0 + 0.14 * lift * (1.0 - dist).clamp(0.0, 1.0)) : 1.0;
                  final scale = activeLayer ? 1.08 * magnify : 0.96;
                  return Expanded(
                    child: Semantics(
                      button: !activeLayer,
                      selected: !activeLayer && i == widget.selectedIndex,
                      label: d.$3,
                      child: Center(
                        child: Transform.scale(
                          scale: scale,
                          child: Icon(
                            activeLayer ? d.$2 : d.$1,
                            size: 24,
                            color: activeLayer ? selectedColor : unselectedColor,
                          ),
                        ),
                      ),
                    ),
                  );
                }),
              ),
            ),
          );
        }

        // Lifted GlassLens visual layer
        final restPillColor = scheme.primaryContainer.withValues(alpha: isDark ? 0.58 : 0.68);
        final liftedTint = isDark
            ? Colors.white.withValues(alpha: 0.10)
            : Colors.white.withValues(alpha: 0.34);
        final lensColor = Color.lerp(restPillColor, liftedTint, lift)!;

        return Listener(
          behavior: HitTestBehavior.opaque,
          onPointerDown: _onDown,
          onPointerMove: _onMove,
          onPointerUp: _onUp,
          onPointerCancel: _onUp,
          child: SizedBox(
            height: _barHeight,
            width: barW,
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                // Outer GlassSurface track
                GlassSurface(
                  width: barW,
                  height: _barHeight,
                  borderRadius: _barHeight / 2,
                  tint: isDark ? const Color(0xFF14141A) : const Color(0xFFF6F7FB),
                  tintOpacity: isDark ? 0.52 : 0.62,
                  frost: 11,
                  refraction: 1.0,
                  shine: 1.05,
                  shadow: 0.55,
                  saturation: 1.25,
                  brightness: isDark ? 1.04 : 1.0,
                  elasticity: 0.65,
                  interactive: false,
                  followPointer: true,
                  glowColor: scheme.primary,
                  glowAlpha: (0.20 * widget.glowFactor).clamp(0.0, 0.36),
                  reduceMotion: widget.reduceMotion,
                  child: const SizedBox.expand(),
                ),

                // Unselected icon row
                IgnorePointer(child: buildIcons(activeLayer: false)),

                // Sliding / draggable GlassLens capsule (shadow + frosted tint + specular rim + dispersion)
                Positioned(
                  left: lensLeft,
                  top: lensTop,
                  width: lensW,
                  height: lensH,
                  child: IgnorePointer(
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(lensH / 2),
                        color: lensColor,
                        boxShadow: [
                          BoxShadow(
                            color: scheme.primary.withValues(
                              alpha: ((0.24 + 0.14 * lift) * widget.glowFactor).clamp(0.0, 0.44),
                            ),
                            blurRadius: 14 + 10 * lift,
                            offset: Offset(0, 2 + 4 * lift),
                          ),
                          if (lift > 0.05)
                            BoxShadow(
                              color: Colors.black.withValues(alpha: (isDark ? 0.36 : 0.16) * lift),
                              blurRadius: 18 * lift,
                              offset: Offset(0, 6 * lift),
                            ),
                        ],
                      ),
                      child: CustomPaint(
                        foregroundPainter: _GlassRimPainter(
                          radius: lensH / 2,
                          isDark: isDark,
                          shine: 1.0 + 0.45 * lift,
                          refraction: 1.0 + 0.35 * lift,
                          dispersion: 0.55 * lift,
                          lightAngleRad: -math.pi / 2 + (_lastX - (count - 1) / 2.0) * 0.12,
                          wash: 0.25 * lift,
                          spotLamp: 0.0,
                          spotCenter: Offset.zero,
                        ),
                        child: const SizedBox.expand(),
                      ),
                    ),
                  ),
                ),

                // Selected-look icons clipped crisply inside the moving GlassLens
                IgnorePointer(
                  child: ClipPath(
                    clipper: _RRectClipper(lensRRect),
                    child: buildIcons(activeLayer: true),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _RRectClipper extends CustomClipper<Path> {
  const _RRectClipper(this.rrect);
  final RRect rrect;

  @override
  Path getClip(Size size) => Path()..addRRect(rrect);

  @override
  bool shouldReclip(covariant _RRectClipper old) => old.rrect != rrect;
}
