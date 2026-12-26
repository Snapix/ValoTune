import 'package:material_ui/material_ui.dart';

import '../../../domain/models/song.dart';
import 'expressive_motion.dart';
import 'song_artwork.dart';

/// Faithful animated Flutter port of ValoTune web's `AccordionGallery.tsx`.
/// - Smooth spring flex expansion (`Curves.easeOutBack`) on hover/tap
/// - Ken-Burns gentle zoom on active artwork
/// - Seamless 2-stop bottom scrim (avoids any hard horizontal gradient band)
/// - Animated `PlayingEqIndicator` pill badge on the currently playing track
/// - Soft primary glow shadow beneath the active card
class AccordionGallery extends StatefulWidget {
  const AccordionGallery({
    super.key,
    required this.songs,
    required this.onSelect,
    this.currentId,
    this.isPlaying = false,
    this.height = 320,
    this.gap = 10,
    this.radius = 30,
    this.expandRatio = 0.50,
    this.defaultIndex = 2,
  });

  final List<Song> songs;
  final ValueChanged<Song> onSelect;
  final String? currentId;
  final bool isPlaying;
  final double height;
  final double gap;
  final double radius;
  final double expandRatio;
  final int defaultIndex;

  @override
  State<AccordionGallery> createState() => _AccordionGalleryState();
}

class _AccordionGalleryState extends State<AccordionGallery> {
  late int _active;

  @override
  void initState() {
    super.initState();
    _active = widget.defaultIndex.clamp(0, widget.songs.isEmpty ? 0 : widget.songs.length - 1);
  }

  @override
  void didUpdateWidget(covariant AccordionGallery old) {
    super.didUpdateWidget(old);
    if (_active >= widget.songs.length && widget.songs.isNotEmpty) {
      _active = widget.songs.length - 1;
    }
  }

  @override
  Widget build(BuildContext context) {
    final songs = widget.songs;
    if (songs.isEmpty) return const SizedBox.shrink();
    final scheme = Theme.of(context).colorScheme;
    final n = songs.length;

    return LayoutBuilder(
      builder: (context, constraints) {
        final totalW = constraints.maxWidth;

        return SizedBox(
          height: widget.height,
          width: totalW,
          child: Row(
            children: List.generate(n, (i) {
              final song = songs[i];
              final isActive = i == _active;
              final isCurrentTrack = widget.currentId == song.videoId;
              final isPlayingHere = isCurrentTrack && widget.isPlaying;
              // Clamp target slightly below totalW so rounding/spring never overflows Row
              final targetFlex = ((isActive ? widget.expandRatio : (1.0 - widget.expandRatio) / (n > 1 ? n - 1 : 1)) * 1000).round();

              return TweenAnimationBuilder<double>(
                key: ValueKey('ag-flex-$i'),
                duration: const Duration(milliseconds: 500),
                curve: Curves.easeOutCubic,
                tween: Tween<double>(end: targetFlex.toDouble()),
                builder: (context, animatedFlex, child) {
                  return Expanded(
                    flex: animatedFlex.round().clamp(1, 2000),
                    child: Padding(
                      padding: EdgeInsets.only(right: i < n - 1 ? widget.gap : 0),
                      child: child,
                    ),
                  );
                },
                child: MouseRegion(
                  cursor: SystemMouseCursors.click,
                  onEnter: (_) => setState(() => _active = i),
                  child: GestureDetector(
                    onTap: () {
                      if (!isActive) {
                        setState(() => _active = i);
                      } else {
                        widget.onSelect(song);
                      }
                    },
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 420),
                      curve: Curves.easeOutCubic,
                      height: widget.height,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(widget.radius),
                        border: Border.all(
                          color: isCurrentTrack
                              ? scheme.primary.withValues(alpha: 0.9)
                              : Colors.white.withValues(alpha: isActive ? 0.16 : 0.06),
                          width: isCurrentTrack ? 2.2 : 1.0,
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: isActive
                                ? scheme.primary.withValues(alpha: 0.20)
                                : Colors.black.withValues(alpha: 0.22),
                            blurRadius: isActive ? 26 : 12,
                            spreadRadius: isActive ? -4 : -2,
                            offset: const Offset(0, 12),
                          ),
                        ],
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          // Gentle Ken-Burns zoom on the active panel
                          AnimatedScale(
                            scale: isActive ? 1.06 : 1.0,
                            duration: const Duration(milliseconds: 900),
                            curve: Curves.easeOutCubic,
                            child: SongArtwork(
                              url: song.thumb,
                              videoId: song.videoId,
                              fallbackText: song.name,
                              size: widget.height,
                              borderRadius: widget.radius,
                              expand: true,
                            ),
                          ),

                          // Soft seamless 2-stop bottom scrim (zero mid-card seam)
                          Align(
                            alignment: Alignment.bottomCenter,
                            child: FractionallySizedBox(
                              heightFactor: isActive ? 0.68 : 0.72,
                              widthFactor: 1.0,
                              child: IgnorePointer(
                                child: DecoratedBox(
                                  decoration: BoxDecoration(
                                    gradient: LinearGradient(
                                      begin: Alignment.topCenter,
                                      end: Alignment.bottomCenter,
                                      colors: [
                                        const Color(0x00000000),
                                        Color(isActive ? 0xD6000000 : 0xBA000000),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),

                          // Vertical rotated label for collapsed panels
                          AnimatedOpacity(
                            opacity: isActive ? 0.0 : 1.0,
                            duration: const Duration(milliseconds: 220),
                            child: Align(
                              alignment: Alignment.bottomCenter,
                              child: Padding(
                                padding: const EdgeInsets.only(bottom: 18),
                                child: RotatedBox(
                                  quarterTurns: 3,
                                  child: Text(
                                    song.name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 13,
                                      fontWeight: FontWeight.w700,
                                      letterSpacing: 0.3,
                                      shadows: [Shadow(color: Colors.black54, blurRadius: 8)],
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),

                          // Active expanded title + artist + optional Now Playing pill
                          AnimatedOpacity(
                            opacity: isActive ? 1.0 : 0.0,
                            duration: const Duration(milliseconds: 280),
                            curve: Curves.easeOut,
                            child: AnimatedSlide(
                              offset: isActive ? Offset.zero : const Offset(0, 0.14),
                              duration: const Duration(milliseconds: 300),
                              curve: Curves.easeOutCubic,
                              child: Align(
                                alignment: Alignment.bottomLeft,
                                child: Padding(
                                  padding: const EdgeInsets.fromLTRB(22, 0, 22, 20),
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      if (isCurrentTrack) ...[
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                          margin: const EdgeInsets.only(bottom: 8),
                                          decoration: BoxDecoration(
                                            color: scheme.primary,
                                            borderRadius: BorderRadius.circular(99),
                                          ),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              PlayingEqIndicator(
                                                playing: isPlayingHere,
                                                color: scheme.onPrimary,
                                                size: 13,
                                              ),
                                              const SizedBox(width: 6),
                                              Text(
                                                isPlayingHere ? 'NOW PLAYING' : 'PAUSED',
                                                style: TextStyle(
                                                  color: scheme.onPrimary,
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w800,
                                                  letterSpacing: 0.8,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                      Text(
                                        song.name,
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 22,
                                          fontWeight: FontWeight.w800,
                                          height: 1.15,
                                          letterSpacing: -0.4,
                                          shadows: [Shadow(color: Colors.black45, blurRadius: 12)],
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        song.artist,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          color: Colors.white.withValues(alpha: 0.84),
                                          fontSize: 13,
                                          fontWeight: FontWeight.w500,
                                          shadows: const [Shadow(color: Colors.black45, blurRadius: 10)],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ),

                          // Top-right frosted play button on active panel
                          Positioned(
                            top: 16,
                            right: 16,
                            child: AnimatedScale(
                              scale: isActive ? 1.0 : 0.6,
                              duration: const Duration(milliseconds: 260),
                              curve: Curves.easeOutBack,
                              child: AnimatedOpacity(
                                opacity: isActive ? 1.0 : 0.0,
                                duration: const Duration(milliseconds: 220),
                                child: Container(
                                  width: 46,
                                  height: 46,
                                  decoration: BoxDecoration(
                                    color: isCurrentTrack
                                        ? scheme.primary
                                        : const Color(0x88000000),
                                    shape: BoxShape.circle,
                                    border: Border.all(
                                      color: Colors.white.withValues(alpha: isCurrentTrack ? 0.35 : 0.24),
                                    ),
                                    boxShadow: [
                                      BoxShadow(
                                        color: isCurrentTrack
                                            ? scheme.primary.withValues(alpha: 0.45)
                                            : Colors.black.withValues(alpha: 0.35),
                                        blurRadius: 16,
                                      ),
                                    ],
                                  ),
                                  child: Icon(
                                    isPlayingHere ? Icons.pause_rounded : Icons.play_arrow_rounded,
                                    color: isCurrentTrack ? scheme.onPrimary : Colors.white,
                                    size: 25,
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
            }),
          ),
        );
      },
    );
  }
}
