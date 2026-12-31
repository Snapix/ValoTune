import 'dart:ui';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/widgets/expressive_motion.dart';
import '../../core/widgets/song_artwork.dart';
import '../../view_models/app_view_model.dart';
import '../../view_models/player_view_model.dart';

/// Frosted glass, swipeable MiniPlayer bar with album-art bloom glow.
/// Only the thin progress line rebuilds on playback ticks via `ValueListenableBuilder`.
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
    final player = context.read<PlayerViewModel>();
    final song = context.select<PlayerViewModel, dynamic>((p) => p.current);
    final playing = context.select<PlayerViewModel, bool>((p) => p.playing);
    final loading = context.select<PlayerViewModel, bool>((p) => p.loading);
    if (song == null) return const SizedBox.shrink();

    final appVm = context.watch<AppViewModel>();
    final baseScheme = Theme.of(context).colorScheme;
    final artScheme = appVm.playerArtScheme;
    final scheme = (artScheme != null && artScheme.brightness == baseScheme.brightness)
        ? artScheme
        : baseScheme;
    final glowFactor = appVm.settings.glowFactor;
    final isLiked = appVm.likedIds.contains(song.videoId);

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
            borderRadius: BorderRadius.circular(26),
            boxShadow: [
              BoxShadow(
                color: scheme.primary.withValues(alpha: ((playing ? 0.34 : 0.14) * glowFactor).clamp(0.0, 0.55)),
                blurRadius: playing ? 30 * mathMax(0.4, glowFactor) : 16,
                spreadRadius: -2,
                offset: const Offset(0, 8),
              ),
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.28),
                blurRadius: 18,
                offset: const Offset(0, 6),
              ),
            ],
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(26),
            child: BackdropFilter(
              filter: ImageFilter.blur(sigmaX: 20, sigmaY: 20),
              child: Material(
                color: Color.lerp(
                  scheme.surfaceContainerHigh,
                  scheme.primaryContainer,
                  0.28,
                )?.withValues(alpha: 0.86),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(26),
                  side: BorderSide(
                    color: scheme.primary.withValues(alpha: playing ? 0.32 : 0.14),
                  ),
                ),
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
                                if (playing)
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
                                borderRadius: BorderRadius.circular(playing ? 14 : 23),
                                boxShadow: [
                                  BoxShadow(
                                    color: scheme.primary.withValues(alpha: 0.45 * glowFactor.clamp(0.0, 1.3)),
                                    blurRadius: 16,
                                  ),
                                ],
                              ),
                              child: InkWell(
                                borderRadius: BorderRadius.circular(playing ? 14 : 23),
                                onTap: player.togglePlay,
                                child: Center(
                                  child: loading
                                      ? SizedBox(
                                          width: 18,
                                          height: 18,
                                          child: CircularProgressIndicator(
                                            strokeWidth: 2.2,
                                            color: scheme.onPrimary,
                                          ),
                                        )
                                      : Icon(
                                          playing ? Icons.pause_rounded : Icons.play_arrow_rounded,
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
                      ValueListenableBuilder<Duration>(
                        valueListenable: player.positionNotifier,
                        builder: (context, pos, _) {
                          final maxMs = player.duration.inMilliseconds;
                          final progress = maxMs > 0 ? (pos.inMilliseconds / maxMs).clamp(0.0, 1.0) : 0.0;
                          return LinearProgressIndicator(
                            value: progress,
                            minHeight: 3,
                            backgroundColor: scheme.outlineVariant.withValues(alpha: 0.22),
                            color: scheme.primary,
                          );
                        },
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

double mathMax(double a, double b) => a > b ? a : b;
