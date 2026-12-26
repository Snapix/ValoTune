import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/widgets/expressive_motion.dart';
import '../../core/widgets/song_artwork.dart';
import '../../view_models/app_view_model.dart';
import '../../view_models/player_view_model.dart';

/// ArchiveTune-inspired floating, swipeable MiniPlayer bar.
/// Drag horizontally left/right to skip next/previous track!
class MiniPlayerBar extends StatefulWidget {
  const MiniPlayerBar({
    super.key,
    required this.onExpand,
    this.compact = false,
  });

  final VoidCallback onExpand;
  final bool compact;

  @override
  State<MiniPlayerBar> createState() => _MiniPlayerBarState();
}

class _MiniPlayerBarState extends State<MiniPlayerBar> {
  double _dragX = 0;

  @override
  Widget build(BuildContext context) {
    final player = context.watch<PlayerViewModel>();
    final appVm = context.watch<AppViewModel>();
    final song = player.current;
    if (song == null) return const SizedBox.shrink();

    final baseScheme = Theme.of(context).colorScheme;
    final artScheme = appVm.playerArtScheme;
    final scheme = (artScheme != null && artScheme.brightness == baseScheme.brightness)
        ? artScheme
        : baseScheme;
    final isLiked = appVm.likedIds.contains(song.videoId);
    final maxMs = player.duration.inMilliseconds;
    final posMs = player.position.inMilliseconds;
    final progress = maxMs > 0 ? (posMs / maxMs).clamp(0.0, 1.0) : 0.0;

    return Padding(
      padding: EdgeInsets.symmetric(
        horizontal: widget.compact ? 10 : 14,
        vertical: widget.compact ? 6 : 10,
      ),
      child: GestureDetector(
        onHorizontalDragUpdate: (d) {
          setState(() => _dragX = (_dragX + d.delta.dx).clamp(-120.0, 120.0));
        },
        onHorizontalDragEnd: (_) {
          if (_dragX < -64) {
            player.next();
          } else if (_dragX > 64) {
            player.previous();
          }
          setState(() => _dragX = 0);
        },
        onHorizontalDragCancel: () => setState(() => _dragX = 0),
        child: AnimatedContainer(
          duration: _dragX == 0 ? const Duration(milliseconds: 280) : Duration.zero,
          curve: Curves.easeOutBack,
          transform: Matrix4.translationValues(_dragX, 0, 0),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(24),
            boxShadow: [
              BoxShadow(
                color: scheme.primary.withValues(alpha: player.playing ? 0.26 : 0.10),
                blurRadius: player.playing ? 26 : 14,
                offset: const Offset(0, 8),
              ),
            ],
          ),
          child: Material(
            color: Color.lerp(scheme.surfaceContainerHigh, scheme.primaryContainer, 0.24),
            elevation: 4,
            shadowColor: Colors.black.withValues(alpha: 0.3),
            borderRadius: BorderRadius.circular(24),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: widget.onExpand,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Padding(
                    padding: EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: widget.compact ? 8 : 10,
                    ),
                    child: Row(
                      children: [
                        Stack(
                          alignment: Alignment.center,
                          children: [
                            SongArtwork(
                              url: song.thumb,
                              videoId: song.videoId,
                              fallbackText: song.name,
                              size: widget.compact ? 42 : 48,
                              borderRadius: 14,
                            ),
                            if (player.playing)
                              Container(
                                width: widget.compact ? 42 : 48,
                                height: widget.compact ? 42 : 48,
                                decoration: BoxDecoration(
                                  color: Colors.black.withValues(alpha: 0.35),
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: const Center(
                                  child: PlayingEqIndicator(playing: true, color: Colors.white, size: 18),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: AnimatedSwitcher(
                            duration: const Duration(milliseconds: 260),
                            transitionBuilder: (child, anim) => FadeTransition(
                              opacity: anim,
                              child: SlideTransition(
                                position: Tween(begin: const Offset(0, 0.18), end: Offset.zero).animate(anim),
                                child: child,
                              ),
                            ),
                            child: Column(
                              key: ValueKey(song.videoId),
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  song.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                                        fontWeight: FontWeight.w800,
                                        color: scheme.onSurface,
                                      ),
                                ),
                                Text(
                                  song.artist,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                                        color: scheme.onSurfaceVariant,
                                      ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: isLiked ? 'Unlike' : 'Like',
                          icon: AnimatedSwitcher(
                            duration: const Duration(milliseconds: 200),
                            transitionBuilder: (child, anim) => ScaleTransition(scale: anim, child: child),
                            child: Icon(
                              isLiked ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                              key: ValueKey(isLiked),
                              color: isLiked ? scheme.primary : scheme.onSurfaceVariant,
                              size: 21,
                            ),
                          ),
                          onPressed: () => appVm.toggleLike(song),
                        ),
                        IconButton(
                          tooltip: 'Previous',
                          icon: Icon(Icons.skip_previous_rounded, color: scheme.onSurface),
                          onPressed: player.previous,
                        ),
                        AnimatedContainer(
                          duration: const Duration(milliseconds: 220),
                          curve: Curves.easeOutBack,
                          width: widget.compact ? 42 : 46,
                          height: widget.compact ? 42 : 46,
                          decoration: BoxDecoration(
                            color: scheme.primary,
                            borderRadius: BorderRadius.circular(player.playing ? 14 : 23),
                          ),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(player.playing ? 14 : 23),
                            onTap: player.togglePlay,
                            child: Center(
                              child: player.loading
                                  ? SizedBox(
                                      width: 18,
                                      height: 18,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2.2,
                                        color: scheme.onPrimary,
                                      ),
                                    )
                                  : Icon(
                                      player.playing ? Icons.pause_rounded : Icons.play_arrow_rounded,
                                      color: scheme.onPrimary,
                                      size: 24,
                                    ),
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: 'Next',
                          icon: Icon(Icons.skip_next_rounded, color: scheme.onSurface),
                          onPressed: player.next,
                        ),
                      ],
                    ),
                  ),
                  LinearProgressIndicator(
                    value: progress,
                    minHeight: 3,
                    backgroundColor: scheme.outlineVariant.withValues(alpha: 0.25),
                    color: scheme.primary,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
