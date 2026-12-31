import 'package:material_ui/material_ui.dart';

import '../../../domain/models/song.dart';
import 'expressive_motion.dart';
import 'song_artwork.dart';

class SongTile extends StatelessWidget {
  const SongTile({
    super.key,
    required this.song,
    required this.onTap,
    this.isActive = false,
    this.isPlaying = false,
    this.isLiked = false,
    this.showArtwork = true,
    this.onToggleLike,
    this.onArtistTap,
    this.trailing,
  });

  final Song song;
  final VoidCallback onTap;
  final bool isActive;
  final bool isPlaying;
  final bool isLiked;
  final bool showArtwork;
  final VoidCallback? onToggleLike;
  final VoidCallback? onArtistTap;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        boxShadow: isActive
            ? [
                BoxShadow(
                  color: scheme.primary.withValues(alpha: isPlaying ? 0.18 : 0.08),
                  blurRadius: 18,
                  spreadRadius: -4,
                ),
              ]
            : null,
      ),
      child: Material(
        color: isActive ? scheme.secondaryContainer.withValues(alpha: 0.62) : Colors.transparent,
        borderRadius: BorderRadius.circular(18),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(18),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            child: Row(
              children: [
                if (showArtwork) ...[
                  Stack(
                    alignment: Alignment.center,
                    children: [
                      SongArtwork(
                        url: song.thumb,
                        videoId: song.videoId,
                        fallbackText: song.name,
                        size: 52,
                        borderRadius: 12,
                      ),
                      if (isActive)
                        Container(
                          width: 52,
                          height: 52,
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.48),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Center(
                            child: PlayingEqIndicator(playing: isPlaying, color: Colors.white, size: 20),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(width: 14),
                ] else if (isActive) ...[
                  PlayingEqIndicator(playing: isPlaying, color: scheme.primary, size: 18),
                  const SizedBox(width: 12),
                ],
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      song.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.bodyLarge?.copyWith(
                        fontWeight: isActive ? FontWeight.w800 : FontWeight.w600,
                        color: isActive ? scheme.primary : scheme.onSurface,
                      ),
                    ),
                    const SizedBox(height: 2),
                    GestureDetector(
                      onTap: onArtistTap,
                      child: Text(
                        song.artist,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: textTheme.bodySmall?.copyWith(
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              if (song.duration > 0) ...[
                const SizedBox(width: 8),
                Text(
                  formatDuration(song.duration),
                  style: textTheme.labelSmall?.copyWith(
                    color: scheme.onSurfaceVariant,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ],
              if (onToggleLike != null) ...[
                const SizedBox(width: 4),
                IconButton(
                  tooltip: isLiked ? 'Remove from liked songs' : 'Like song',
                  icon: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 220),
                    transitionBuilder: (child, anim) => ScaleTransition(scale: anim, child: child),
                    child: Icon(
                      isLiked ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                      key: ValueKey(isLiked),
                      color: isLiked ? scheme.primary : scheme.onSurfaceVariant,
                      size: 20,
                    ),
                  ),
                  onPressed: onToggleLike,
                ),
              ],
              ?trailing,
            ],
          ),
        ),
      ),
    ),
    );
  }
}
