import 'package:material_ui/material_ui.dart';

import '../../../domain/models/song.dart';
import '../../tv/tv_mode.dart';

/// Mirrors ValoTune web's `PosterImage.tsx` with:
/// - Full candidate fallback chain (`hiRes` -> raw -> YouTube `sddefault` -> `hqdefault` -> `mqdefault`)
/// - On-demand shimmer skeleton that stops once artwork loads (zero idle GPU burn on Android TV!)
/// - Memory-friendly `cacheWidth`/`cacheHeight` sizing + crisp fade-in once artwork arrives
class SongArtwork extends StatefulWidget {
  const SongArtwork({
    super.key,
    required this.url,
    required this.size,
    this.videoId,
    this.fallbackText,
    this.borderRadius = 14,
    this.fallbackIcon = Icons.music_note_rounded,
    this.expand = false,
  });

  final String url;
  final String? videoId;
  final String? fallbackText;
  final double size;
  final double borderRadius;
  final IconData fallbackIcon;
  final bool expand;

  @override
  State<SongArtwork> createState() => _SongArtworkState();
}

class _SongArtworkState extends State<SongArtwork> with SingleTickerProviderStateMixin {
  AnimationController? _shimmer;
  late List<String> _candidates;
  int _idx = 0;
  bool _loaded = false;

  @override
  void initState() {
    super.initState();
    _candidates = _buildCandidates();
    if (!TvMode.isTv && _candidates.isNotEmpty) {
      _shimmer = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200))
        ..repeat();
    }
  }

  void _stopShimmer() {
    if (_shimmer?.isAnimating ?? false) {
      _shimmer!.stop();
    }
  }

  @override
  void didUpdateWidget(covariant SongArtwork old) {
    super.didUpdateWidget(old);
    if (old.url != widget.url || old.videoId != widget.videoId) {
      _candidates = _buildCandidates();
      _idx = 0;
      _loaded = false;
      if (!TvMode.isTv && _candidates.isNotEmpty && _shimmer != null && !_shimmer!.isAnimating) {
        _shimmer!.repeat();
      }
    }
  }

  @override
  void dispose() {
    _shimmer?.dispose();
    super.dispose();
  }

  List<String> _buildCandidates() {
    final out = <String>[];
    void add(String raw) {
      final clean = raw.trim().replaceFirst(RegExp(r'^http://', caseSensitive: false), 'https://');
      if (clean.isNotEmpty && !out.contains(clean)) out.add(clean);
    }

    if (widget.url.trim().isNotEmpty) {
      add(hiResThumb(widget.url, size: widget.size >= 240 ? 700 : 500));
      add(widget.url);
    }
    final vid = widget.videoId?.trim() ?? '';
    if (vid.isNotEmpty) {
      add('https://i.ytimg.com/vi/$vid/sddefault.jpg');
      add('https://i.ytimg.com/vi/$vid/hqdefault.jpg');
      add('https://i.ytimg.com/vi/$vid/mqdefault.jpg');
    }
    return out;
  }

  Widget _buildShimmer(ColorScheme scheme) {
    final shimmer = _shimmer;
    if (shimmer == null || _loaded) {
      return ColoredBox(color: scheme.surfaceContainerHigh);
    }
    return AnimatedBuilder(
      animation: shimmer,
      builder: (context, _) {
        final t = shimmer.value;
        return DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment(-1.4 + t * 2.8, -0.3),
              end: Alignment(-0.2 + t * 2.8, 0.3),
              colors: [
                scheme.surfaceContainerHigh,
                scheme.surfaceContainerHighest,
                scheme.surfaceContainerHigh,
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildFallback(ColorScheme scheme) {
    final letter = (widget.fallbackText ?? '').trim();
    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            scheme.primaryContainer,
            scheme.surfaceContainerHighest,
          ],
        ),
      ),
      alignment: Alignment.center,
      child: letter.isNotEmpty
          ? Text(
              letter[0].toUpperCase(),
              style: TextStyle(
                fontSize: (widget.size * 0.34).clamp(16, 40),
                fontWeight: FontWeight.w800,
                color: scheme.onPrimaryContainer,
              ),
            )
          : Icon(
              widget.fallbackIcon,
              size: (widget.size * 0.36).clamp(16, 44),
              color: scheme.onPrimaryContainer.withValues(alpha: 0.75),
            ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final activeUrl = _idx < _candidates.length ? _candidates[_idx] : '';
    final dpr = MediaQuery.devicePixelRatioOf(context);
    final decodePx = (widget.size * dpr).round().clamp(96, TvMode.isTv ? 480 : 720);

    final content = activeUrl.isEmpty
        ? _buildFallback(scheme)
        : Image.network(
            activeUrl,
            fit: BoxFit.cover,
            gaplessPlayback: true,
            cacheWidth: decodePx,
            cacheHeight: decodePx,
            width: widget.expand ? double.infinity : widget.size,
            height: widget.expand ? double.infinity : widget.size,
            headers: const {'User-Agent': 'Mozilla/5.0 ValoTune/1.1'},
            frameBuilder: (context, child, frame, wasSync) {
              if (wasSync || frame != null) {
                if (!_loaded) {
                  _loaded = true;
                  WidgetsBinding.instance.addPostFrameCallback((_) {
                    if (mounted) _stopShimmer();
                  });
                }
                if (wasSync) return child;
              }
              return Stack(
                fit: StackFit.expand,
                children: [
                  if (frame == null) _buildShimmer(scheme),
                  AnimatedOpacity(
                    opacity: frame == null ? 0.0 : 1.0,
                    duration: Duration(milliseconds: TvMode.isTv ? 120 : 280),
                    curve: Curves.easeOut,
                    child: child,
                  ),
                ],
              );
            },
            errorBuilder: (context, error, stack) {
              if (_idx + 1 < _candidates.length) {
                WidgetsBinding.instance.addPostFrameCallback((_) {
                  if (mounted && _idx + 1 < _candidates.length) {
                    setState(() => _idx += 1);
                  }
                });
                return _buildShimmer(scheme);
              }
              _stopShimmer();
              return _buildFallback(scheme);
            },
          );

    return ClipRRect(
      borderRadius: BorderRadius.circular(widget.borderRadius),
      child: widget.expand
          ? SizedBox.expand(child: content)
          : SizedBox(width: widget.size, height: widget.size, child: content),
    );
  }
}
