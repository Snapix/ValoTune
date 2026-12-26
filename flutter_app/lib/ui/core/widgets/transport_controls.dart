import 'package:material_ui/material_ui.dart';

/// ArchiveTune `V9AnimatedPlaybackControls` / `V11TransportGroup` port:
/// Three expressive pill/squircle buttons side-by-side (`Prev`, `Play/Pause`, `Next`).
/// Pressing any button smoothly expands its pixel width while compressing siblings,
/// and the Play/Pause button morphs its corner radius between pill and squircle!
class AnimatedTransportGroup extends StatefulWidget {
  const AnimatedTransportGroup({
    super.key,
    required this.isPlaying,
    required this.isLoading,
    required this.onPrev,
    required this.onPlayPause,
    required this.onNext,
    required this.scheme,
    this.height = 78,
  });

  final bool isPlaying;
  final bool isLoading;
  final VoidCallback onPrev;
  final VoidCallback onPlayPause;
  final VoidCallback onNext;
  final ColorScheme scheme;
  final double height;

  @override
  State<AnimatedTransportGroup> createState() => _AnimatedTransportGroupState();
}

enum _TransportTarget { none, prev, play, next }

class _AnimatedTransportGroupState extends State<AnimatedTransportGroup> {
  _TransportTarget _pressed = _TransportTarget.none;

  double _weight(_TransportTarget id, double base) {
    if (_pressed == _TransportTarget.none) return base;
    if (_pressed == id) return base * 1.24;
    return base * 0.78;
  }

  @override
  Widget build(BuildContext context) {
    final scheme = widget.scheme;
    final tonalBg = scheme.primary.withValues(alpha: 0.18);
    const gap = 8.0;

    return LayoutBuilder(
      builder: (context, constraints) {
        final usableW = (constraints.maxWidth - gap * 2).clamp(180.0, 1000.0);
        final wPrev = _weight(_TransportTarget.prev, 1.0);
        final wPlay = _weight(_TransportTarget.play, 1.65);
        final wNext = _weight(_TransportTarget.next, 1.0);
        final total = wPrev + wPlay + wNext;

        return SizedBox(
          height: widget.height,
          width: constraints.maxWidth,
          child: Row(
            children: [
              _MorphTransportButton(
                width: usableW * (wPrev / total),
                color: tonalBg,
                foreground: scheme.onSurface,
                height: widget.height,
                restingRadius: widget.height / 2,
                pressed: _pressed == _TransportTarget.prev,
                onPressChanged: (p) =>
                    setState(() => _pressed = p ? _TransportTarget.prev : _TransportTarget.none),
                onTap: widget.onPrev,
                child: Icon(Icons.skip_previous_rounded, size: widget.height * 0.42),
              ),
              const SizedBox(width: gap),
              _MorphTransportButton(
                width: usableW * (wPlay / total),
                color: scheme.primary,
                foreground: scheme.onPrimary,
                height: widget.height,
                restingRadius: widget.isPlaying ? widget.height * 0.28 : widget.height / 2,
                pressed: _pressed == _TransportTarget.play,
                onPressChanged: (p) =>
                    setState(() => _pressed = p ? _TransportTarget.play : _TransportTarget.none),
                onTap: widget.onPlayPause,
                child: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 220),
                  transitionBuilder: (child, anim) => ScaleTransition(
                    scale: anim,
                    child: FadeTransition(opacity: anim, child: child),
                  ),
                  child: widget.isLoading
                      ? SizedBox(
                          key: const ValueKey('loading'),
                          width: widget.height * 0.38,
                          height: widget.height * 0.38,
                          child: CircularProgressIndicator(
                            strokeWidth: 3.2,
                            color: scheme.onPrimary,
                          ),
                        )
                      : Icon(
                          widget.isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                          key: ValueKey(widget.isPlaying),
                          size: widget.height * 0.48,
                        ),
                ),
              ),
              const SizedBox(width: gap),
              _MorphTransportButton(
                width: usableW * (wNext / total),
                color: tonalBg,
                foreground: scheme.onSurface,
                height: widget.height,
                restingRadius: widget.height / 2,
                pressed: _pressed == _TransportTarget.next,
                onPressChanged: (p) =>
                    setState(() => _pressed = p ? _TransportTarget.next : _TransportTarget.none),
                onTap: widget.onNext,
                child: Icon(Icons.skip_next_rounded, size: widget.height * 0.42),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _MorphTransportButton extends StatelessWidget {
  const _MorphTransportButton({
    required this.width,
    required this.color,
    required this.foreground,
    required this.height,
    required this.restingRadius,
    required this.pressed,
    required this.onPressChanged,
    required this.onTap,
    required this.child,
  });

  final double width;
  final Color color;
  final Color foreground;
  final double height;
  final double restingRadius;
  final bool pressed;
  final ValueChanged<bool> onPressChanged;
  final VoidCallback onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final radius = pressed ? height * 0.18 : restingRadius;
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      child: GestureDetector(
        onTapDown: (_) => onPressChanged(true),
        onTapUp: (_) {
          onPressChanged(false);
          onTap();
        },
        onTapCancel: () => onPressChanged(false),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 260),
          curve: Curves.easeOutBack,
          width: width,
          height: height,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(radius),
          ),
          alignment: Alignment.center,
          child: IconTheme(
            data: IconThemeData(color: foreground),
            child: child,
          ),
        ),
      ),
    );
  }
}
