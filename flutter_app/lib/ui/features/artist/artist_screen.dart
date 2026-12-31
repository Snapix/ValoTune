import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../../domain/models/song.dart';
import '../../core/widgets/expressive_motion.dart';
import '../../core/widgets/song_artwork.dart';
import '../../core/widgets/song_tile.dart';
import '../../view_models/app_view_model.dart';
import '../../view_models/player_view_model.dart';

class ArtistScreen extends StatefulWidget {
  const ArtistScreen({
    super.key,
    required this.name,
    this.artistId,
    required this.onOpenArtist,
  });

  final String name;
  final String? artistId;
  final void Function({required String name, String? artistId}) onOpenArtist;

  @override
  State<ArtistScreen> createState() => _ArtistScreenState();
}

class _ArtistScreenState extends State<ArtistScreen> {
  ArtistProfile? _profile;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final profile = await context.read<AppViewModel>().musicApi.fetchArtist(
            artistId: widget.artistId,
            name: widget.name,
          );
      if (!mounted) return;
      setState(() {
        _profile = profile;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load artist profile.';
        _loading = false;
      });
    }
  }

  Future<void> _openAlbum(AlbumSummary album) async {
    final appVm = context.read<AppViewModel>();
    final player = context.read<PlayerViewModel>();
    final detail = await appVm.musicApi.fetchAlbum(album.albumId);
    if (!mounted) return;
    if (detail == null) {
      appVm.toast('Album tracks could not be loaded.');
      return;
    }
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.7,
        maxChildSize: 0.92,
        builder: (_, ctrl) => Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
              child: Row(
                children: [
                  SongArtwork(
                    url: detail.thumb,
                    fallbackText: detail.name,
                    size: 64,
                    borderRadius: 14,
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(detail.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(ctx).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                        Text('${detail.artist}${detail.year != null ? ' · ${detail.year}' : ''} · ${detail.songs.length} tracks', style: Theme.of(ctx).textTheme.bodySmall),
                      ],
                    ),
                  ),
                  FilledButton.icon(
                    onPressed: () => player.play(detail.songs.first, list: detail.songs),
                    icon: const Icon(Icons.play_arrow_rounded),
                    label: const Text('Play'),
                  ),
                ],
              ),
            ),
            Expanded(
              child: ListView.builder(
                controller: ctrl,
                itemCount: detail.songs.length,
                itemBuilder: (_, i) {
                  final s = detail.songs[i];
                  return SongTile(
                    showArtwork: appVm.settings.showArtworkInLists,
                    song: s,
                    isActive: player.current?.videoId == s.videoId,
                    isPlaying: player.playing && player.current?.videoId == s.videoId,
                    onTap: () => player.play(s, list: detail.songs),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final player = context.read<PlayerViewModel>();
    context.select<PlayerViewModel, (String?, bool)>((p) => (p.current?.videoId, p.playing));
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final animate = !appVm.settings.reduceMotion;

    return Scaffold(
      appBar: AppBar(title: Text(widget.name)),
      body: _loading
          ? Center(child: CircularProgressIndicator(color: scheme.primary))
          : _error != null || _profile == null
              ? Center(child: Text(_error ?? 'Artist not found.'))
              : Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 960),
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(20, 12, 20, 120),
                      children: [
                        RevealItem(
                          index: 0,
                          enabled: animate,
                          child: Row(
                            children: [
                              SongArtwork(
                                url: _profile!.thumb,
                                fallbackText: _profile!.name,
                                size: 112,
                                borderRadius: 56,
                                fallbackIcon: Icons.person_rounded,
                              ),
                              const SizedBox(width: 20),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('ARTIST', style: textTheme.labelSmall?.copyWith(color: scheme.primary, letterSpacing: 1.2)),
                                    Text(_profile!.name, style: textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800)),
                                    const SizedBox(height: 10),
                                    if (_profile!.topSongs.isNotEmpty)
                                      FilledButton.icon(
                                        onPressed: () => player.play(_profile!.topSongs.first, list: _profile!.topSongs),
                                        icon: const Icon(Icons.play_arrow_rounded),
                                        label: const Text('Play top songs'),
                                      ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 24),
                        if (_profile!.topSongs.isNotEmpty) ...[
                          Text('Top songs', style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                          const SizedBox(height: 8),
                          ..._profile!.topSongs.asMap().entries.map(
                            (e) => RevealItem(
                              index: e.key + 1,
                              enabled: animate,
                              child: SongTile(
                    showArtwork: appVm.settings.showArtworkInLists,
                                song: e.value,
                                isActive: player.current?.videoId == e.value.videoId,
                                isPlaying: player.playing && player.current?.videoId == e.value.videoId,
                                isLiked: appVm.likedIds.contains(e.value.videoId),
                                onToggleLike: () => appVm.toggleLike(e.value),
                                onTap: () => player.play(e.value, list: _profile!.topSongs),
                              ),
                            ),
                          ),
                        ],
                        if (_profile!.albums.isNotEmpty) ...[
                          const SizedBox(height: 22),
                          Text('Albums', style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                          const SizedBox(height: 10),
                          _albumRow(_profile!.albums),
                        ],
                        if (_profile!.singles.isNotEmpty) ...[
                          const SizedBox(height: 22),
                          Text('Singles & EPs', style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                          const SizedBox(height: 10),
                          _albumRow(_profile!.singles),
                        ],
                        if (_profile!.similarArtists.isNotEmpty) ...[
                          const SizedBox(height: 22),
                          Text('Similar artists', style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                          const SizedBox(height: 10),
                          SizedBox(
                            height: 120,
                            child: ListView.separated(
                              scrollDirection: Axis.horizontal,
                              itemCount: _profile!.similarArtists.length,
                              separatorBuilder: (_, _) => const SizedBox(width: 14),
                              itemBuilder: (_, i) {
                                final a = _profile!.similarArtists[i];
                                return ExpressiveBounce(
                                  borderRadius: 18,
                                  onTap: () => widget.onOpenArtist(name: a.name, artistId: a.artistId),
                                  child: SizedBox(
                                    width: 92,
                                    child: Column(
                                      children: [
                                        SongArtwork(
                                          url: a.thumb,
                                          fallbackText: a.name,
                                          size: 74,
                                          borderRadius: 37,
                                          fallbackIcon: Icons.person_rounded,
                                        ),
                                        const SizedBox(height: 6),
                                        Text(a.name, maxLines: 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: textTheme.labelMedium),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
    );
  }

  Widget _albumRow(List<AlbumSummary> albums) {
    return SizedBox(
      height: 196,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: albums.length,
        separatorBuilder: (_, _) => const SizedBox(width: 14),
        itemBuilder: (_, i) {
          final album = albums[i];
          return ExpressiveBounce(
            borderRadius: 18,
            onTap: () => _openAlbum(album),
            child: SizedBox(
              width: 144,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SongArtwork(
                    url: album.thumb,
                    fallbackText: album.name,
                    size: 144,
                    borderRadius: 18,
                    fallbackIcon: Icons.album_rounded,
                  ),
                  const SizedBox(height: 6),
                  Text(album.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
                  if (album.year != null)
                    Text('${album.year}', style: Theme.of(context).textTheme.bodySmall),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
