import 'dart:async';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../../../domain/models/song.dart';
import 'song_artwork.dart';

/// Faithful animated Flutter port of ValoTune web's 3D `DepthCarousel.tsx`.
/// Features perspective Z-depth, X-spread, Y-tilt, opacity/scale falloff,
/// drag with flick velocity momentum + spring snap-back, autoplay (pauses on hover/drag),
/// tap side card to focus, tap center card to play!
class DepthCarousel extends StatefulWidget {
  const DepthCarousel({
    super.key,
    required this.songs,
    required this.onSelect,
    this.currentId,
    this.depth = 180,
    this.spread = 235,
    this.tiltDeg = 22,
    this.perspective = 2200,
    this.visibleCards = 6,
    this.falloff = 0.16,
    this.autoplay = true,
    this.autoplayDelay = const Duration(milliseconds: 3800),
    this.cardHeight = 310,
    this.radius = 26,
  });

  final List<Song> songs;
  final ValueChanged<Song> onSelect;
  final String? currentId;
  final double depth;
  final double spread;
  final double tiltDeg;
  final double perspective;
  final int visibleCards;
  final double falloff;
  final bool autoplay;
  final Duration autoplayDelay;
  final double cardHeight;
  final double radius;

  @override
  State<DepthCarousel> createState() => _DepthCarouselState();
}

class _DepthCarouselState extends State<DepthCarousel> with SingleTickerProviderStateMixin {
  late final AnimationController _anim;
  double _pos = 0;
  double _startPos = 0;
  double _targetPos = 0;
  bool _dragging = false;
  bool _hovering = false;
  DateTime _lastInteraction = DateTime.fromMillisecondsSinceEpoch(0);
  Timer? _autoTimer;

  double _mod(double a, double n) => ((a % n) + n) % n;

  @override
  void initState() {
    super.initState();
    _anim = AnimationController(vsync: this, duration: const Duration(milliseconds: 620))
      ..addListener(() {
        final t = Curves.easeOutBack.transform(_anim.value);
        setState(() => _pos = _startPos + (_targetPos - _startPos) * t);
      });
    _startAutoplay();
  }

  void _startAutoplay() {
    _autoTimer?.cancel();
    if (!widget.autoplay || widget.songs.length < 2) return;
    _autoTimer = Timer.periodic(widget.autoplayDelay, (_) {
      if (!mounted || _dragging || _hovering) return;
      if (DateTime.now().difference(_lastInteraction).inSeconds < 5) return;
      _animateTo(_pos.roundToDouble() + 1);
    });
  }

  @override
  void didUpdateWidget(covariant DepthCarousel old) {
    super.didUpdateWidget(old);
    if (old.autoplay != widget.autoplay || old.songs.length != widget.songs.length) {
      _startAutoplay();
    }
  }

  @override
  void dispose() {
    _autoTimer?.cancel();
    _anim.dispose();
    super.dispose();
  }

  void _animateTo(double target) {
    _anim.stop();
    _startPos = _pos;
    _targetPos = target;
    _anim.forward(from: 0);
  }

  @override
  Widget build(BuildContext context) {
    final songs = widget.songs;
    final n = songs.length;
    if (n == 0) return const SizedBox.shrink();
    final scheme = Theme.of(context).colorScheme;

    return LayoutBuilder(
      builder: (context, constraints) {
        final w = constraints.maxWidth;
        final s = (w / 1050.0).clamp(0.45, 1.0);
        final rawH = math.min(widget.cardHeight, w * 0.72);
        final ch = rawH.clamp(210.0, widget.cardHeight);
        final cw = ch * 0.88;
        final edge = math.min(widget.visibleCards / 2.0, n / 2.0);
        final unit = math.max(60.0, widget.spread * s * 0.82);

        // Build sorted draw order so farthest cards render underneath center card.
        final indices = List<int>.generate(n, (i) => i);
        final offsets = <int, double>{};
        for (final i in indices) {
          double o = i - _pos;
          if (n > 2) o = _mod(o + n / 2.0, n.toDouble()) - n / 2.0;
          offsets[i] = o;
        }
        indices.sort((a, b) => offsets[b]!.abs().compareTo(offsets[a]!.abs()));

        return MouseRegion(
          onEnter: (_) => _hovering = true,
          onExit: (_) => _hovering = false,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onHorizontalDragStart: (_) {
              _anim.stop();
              _dragging = true;
              _lastInteraction = DateTime.now();
            },
            onHorizontalDragUpdate: (d) {
              setState(() => _pos -= d.delta.dx / unit);
            },
            onHorizontalDragEnd: (d) {
              _dragging = false;
              _lastInteraction = DateTime.now();
              final vel = -(d.velocity.pixelsPerSecond.dx / unit) * 0.22;
              _animateTo((_pos + vel.clamp(-4.0, 4.0)).roundToDouble());
            },
            child: SizedBox(
              height: ch + 28,
              width: double.infinity,
              child: Stack(
                alignment: Alignment.center,
                clipBehavior: Clip.none,
                children: [
                  for (final i in indices)
                    _buildCard(
                      song: songs[i],
                      index: i,
                      o: offsets[i]!,
                      edge: edge,
                      s: s,
                      cw: cw,
                      ch: ch,
                      scheme: scheme,
                    ),
                  // Subtle prev/next arrow buttons on desktop hover
                  if (w > 640 && n > 1) ...[
                    Positioned(
                      left: 12,
                      child: IconButton.filledTonal(
                        tooltip: 'Previous',
                        style: IconButton.styleFrom(
                          backgroundColor: scheme.surfaceContainerHigh.withValues(alpha: 0.72),
                        ),
                        icon: const Icon(Icons.chevron_left_rounded),
                        onPressed: () {
                          _lastInteraction = DateTime.now();
                          _animateTo(_pos.roundToDouble() - 1);
                        },
                      ),
                    ),
                    Positioned(
                      right: 12,
                      child: IconButton.filledTonal(
                        tooltip: 'Next',
                        style: IconButton.styleFrom(
                          backgroundColor: scheme.surfaceContainerHigh.withValues(alpha: 0.72),
                        ),
                        icon: const Icon(Icons.chevron_right_rounded),
                        onPressed: () {
                          _lastInteraction = DateTime.now();
                          _animateTo(_pos.roundToDouble() + 1);
                        },
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildCard({
    required Song song,
    required int index,
    required double o,
    required double edge,
    required double s,
    required double cw,
    required double ch,
    required ColorScheme scheme,
  }) {
    final a = o.abs();
    final fade = ((edge - a) * 2.0).clamp(0.0, 1.0);
    if (fade <= 0.02) return const SizedBox.shrink();

    final scale = math.max(0.38, 1.0 - widget.falloff * a);
    final rotRad = (widget.tiltDeg * math.pi / 180.0) * math.min(a, 1.0);
    final isActive = a < 0.48;
    final isPlayingTrack = widget.currentId == song.videoId;

    final matrix = Matrix4.identity()
      ..setEntry(3, 2, 1.0 / widget.perspective)
      ..translateByDouble(o * widget.spread * s, 0.0, -a * widget.depth * s, 1.0)
      ..rotateY(rotRad)
      ..scaleByDouble(scale, scale, 1.0, 1.0);

    return Transform(
      alignment: Alignment.center,
      transform: matrix,
      child: Opacity(
        opacity: fade,
        child: GestureDetector(
          onTap: () {
            _lastInteraction = DateTime.now();
            if (isActive) {
              widget.onSelect(song);
            } else {
              _animateTo(_pos + o);
            }
          },
          child: Container(
            width: cw,
            height: ch,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(widget.radius),
              border: Border.all(
                color: isPlayingTrack && isActive
                    ? scheme.primary
                    : Colors.white.withValues(alpha: isActive ? 0.14 : 0.06),
                width: isPlayingTrack && isActive ? 2.5 : 1,
              ),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: isActive ? 0.42 : 0.24),
                  blurRadius: isActive ? 28 : 14,
                  offset: const Offset(0, 14),
                ),
              ],
            ),
            clipBehavior: Clip.antiAlias,
            child: Stack(
              fit: StackFit.expand,
              children: [
                SongArtwork(
                  url: song.thumb,
                  videoId: song.videoId,
                  fallbackText: song.name,
                  size: ch,
                  borderRadius: widget.radius,
                  expand: true,
                ),
                // Dim side cards slightly for depth clarity
                if (a > 0.08)
                  Container(
                    color: Colors.black.withValues(alpha: (a * 0.14).clamp(0.0, 0.45)),
                  ),
                // Active card caption
                AnimatedOpacity(
                  opacity: isActive ? 1.0 : 0.0,
                  duration: const Duration(milliseconds: 220),
                  child: Align(
                    alignment: Alignment.bottomCenter,
                    child: Container(
                      width: double.infinity,
                      padding: const EdgeInsets.fromLTRB(16, 48, 16, 15),
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          colors: [
                            Colors.transparent,
                            Colors.black.withValues(alpha: 0.84),
                          ],
                        ),
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            song.name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: Colors.white,
                              fontWeight: FontWeight.w800,
                              fontSize: 15,
                              height: 1.2,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            song.artist,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: Colors.white.withValues(alpha: 0.78),
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                // Active play button badge
                Positioned(
                  top: 12,
                  right: 12,
                  child: AnimatedScale(
                    scale: isActive ? 1.0 : 0.72,
                    duration: const Duration(milliseconds: 240),
                    curve: Curves.easeOutBack,
                    child: AnimatedOpacity(
                      opacity: isActive ? 1.0 : 0.0,
                      duration: const Duration(milliseconds: 200),
                      child: Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: isPlayingTrack
                              ? scheme.primary
                              : Colors.black.withValues(alpha: 0.56),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(
                          isPlayingTrack ? Icons.graphic_eq_rounded : Icons.play_arrow_rounded,
                          color: isPlayingTrack ? scheme.onPrimary : Colors.white,
                          size: 22,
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
    );
  }
}
