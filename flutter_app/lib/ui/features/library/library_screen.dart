import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../../domain/models/song.dart';
import '../../core/widgets/expressive_motion.dart';
import '../../core/widgets/song_tile.dart';
import '../../view_models/app_view_model.dart';
import '../../view_models/player_view_model.dart';

class LibraryScreen extends StatefulWidget {
  const LibraryScreen({super.key, required this.onOpenArtist});

  final void Function({required String name, String? artistId}) onOpenArtist;

  @override
  State<LibraryScreen> createState() => _LibraryScreenState();
}

class _LibraryScreenState extends State<LibraryScreen> {
  String _mode = 'playlists'; // playlists | liked | recent
  String? _selectedPlaylistId;
  final _newNameCtrl = TextEditingController();

  @override
  void dispose() {
    _newNameCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final player = context.read<PlayerViewModel>();
    context.select<PlayerViewModel, (String?, bool)>((p) => (p.current?.videoId, p.playing));
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    final selectedPlaylist = _selectedPlaylistId == null
        ? null
        : appVm.playlists.where((p) => p.id == _selectedPlaylistId).firstOrNull;
    final animate = !appVm.settings.reduceMotion;

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 960),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('YOUR COLLECTION', style: textTheme.labelSmall?.copyWith(color: scheme.primary, letterSpacing: 1.2)),
                  Text('Library', style: textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 14),
                  SegmentedButton<String>(
                    segments: [
                      ButtonSegment(value: 'playlists', label: Text('Playlists (${appVm.playlists.length})')),
                      ButtonSegment(value: 'liked', label: Text('Liked (${appVm.liked.length})')),
                      ButtonSegment(value: 'recent', label: Text('Recent (${appVm.recent.length})')),
                    ],
                    selected: {_mode},
                    showSelectedIcon: false,
                    onSelectionChanged: (s) => setState(() {
                      _mode = s.first;
                      _selectedPlaylistId = null;
                    }),
                  ),
                ],
              ),
            ),
            Expanded(
              child: AnimatedSwitcher(
                duration: Duration(milliseconds: animate ? 260 : 0),
                switchInCurve: Curves.easeOutCubic,
                child: KeyedSubtree(
                  key: ValueKey('$_mode:${_selectedPlaylistId ?? ''}'),
                  child: _mode == 'playlists'
                      ? (selectedPlaylist != null
                          ? _buildPlaylistDetail(context, appVm, player, selectedPlaylist, scheme, animate)
                          : _buildPlaylistsOverview(context, appVm, player, scheme, animate))
                      : _buildSongList(
                          context,
                          appVm,
                          player,
                          _mode == 'liked' ? appVm.liked : appVm.recent,
                          emptyTitle: _mode == 'liked' ? 'Your liked songs live here' : 'Nothing played yet',
                          emptyHint: _mode == 'liked'
                              ? 'Save tracks with the heart button and they will appear here.'
                              : 'Play a song and it will show up in your listening history.',
                          isLikedTab: _mode == 'liked',
                          animate: animate,
                        ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPlaylistsOverview(
    BuildContext context,
    AppViewModel appVm,
    PlayerViewModel player,
    ColorScheme scheme,
    bool animate,
  ) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 120),
      children: [
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _newNameCtrl,
                decoration: const InputDecoration(hintText: 'Name your new playlist'),
                onSubmitted: (v) {
                  if (v.trim().isEmpty) return;
                  appVm.createPlaylist(v);
                  _newNameCtrl.clear();
                },
              ),
            ),
            const SizedBox(width: 10),
            FilledButton.icon(
              onPressed: () {
                if (_newNameCtrl.text.trim().isEmpty) return;
                appVm.createPlaylist(_newNameCtrl.text);
                _newNameCtrl.clear();
              },
              icon: const Icon(Icons.add_rounded),
              label: const Text('Create'),
            ),
          ],
        ),
        const SizedBox(height: 18),
        if (appVm.playlists.isEmpty)
          const _EmptyState(
            icon: Icons.queue_music_rounded,
            title: 'Create your first playlist',
            hint: 'Make collections for every mood, moment, or journey.',
          )
        else
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: 260,
              mainAxisExtent: 156,
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
            ),
            itemCount: appVm.playlists.length,
            itemBuilder: (_, i) {
              final pl = appVm.playlists[i];
              return RevealItem(
                index: i,
                enabled: animate,
                child: ExpressiveBounce(
                  borderRadius: 20,
                  onTap: () => setState(() => _selectedPlaylistId = pl.id),
                  child: Card(
                    margin: EdgeInsets.zero,
                    clipBehavior: Clip.antiAlias,
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              CircleAvatar(
                                backgroundColor: scheme.primaryContainer,
                                foregroundColor: scheme.onPrimaryContainer,
                                child: const Icon(Icons.music_note_rounded),
                              ),
                              const Spacer(),
                              IconButton(
                                tooltip: 'Delete playlist',
                                icon: const Icon(Icons.delete_outline_rounded, size: 20),
                                onPressed: () => appVm.deletePlaylist(pl.id),
                              ),
                            ],
                          ),
                          const Spacer(),
                          Text(pl.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                          Row(
                            children: [
                              Expanded(child: Text('${pl.songs.length} songs', style: Theme.of(context).textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant))),
                              if (pl.songs.isNotEmpty)
                                FilledButton.tonal(
                                  style: FilledButton.styleFrom(minimumSize: const Size(0, 32), padding: const EdgeInsets.symmetric(horizontal: 12)),
                                  onPressed: () => player.play(pl.songs.first, list: pl.songs),
                                  child: const Text('Play'),
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              );
            },
          ),
      ],
    );
  }

  Widget _buildPlaylistDetail(
    BuildContext context,
    AppViewModel appVm,
    PlayerViewModel player,
    Playlist pl,
    ColorScheme scheme,
    bool animate,
  ) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 120),
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            OutlinedButton.icon(
              onPressed: () => setState(() => _selectedPlaylistId = null),
              icon: const Icon(Icons.arrow_back_rounded, size: 18),
              label: const Text('All playlists'),
            ),
            Text(pl.name, style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
            const SizedBox(width: 4),
            Text('${pl.songs.length} songs', style: Theme.of(context).textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
            if (pl.songs.isNotEmpty)
              FilledButton.icon(
                onPressed: () => player.play(pl.songs.first, list: pl.songs),
                icon: const Icon(Icons.play_arrow_rounded),
                label: const Text('Play all'),
              ),
          ],
        ),
        const SizedBox(height: 14),
        if (pl.songs.isEmpty)
          const _EmptyState(
            icon: Icons.playlist_add_rounded,
            title: 'This playlist is empty',
            hint: 'Play a song and tap "Add to playlist" in the fullscreen player.',
          )
        else
          ...pl.songs.asMap().entries.map(
            (e) => RevealItem(
              index: e.key,
              enabled: animate,
              child: SongTile(
                    showArtwork: appVm.settings.showArtworkInLists,
                song: e.value,
                isActive: player.current?.videoId == e.value.videoId,
                isPlaying: player.playing && player.current?.videoId == e.value.videoId,
                onTap: () => player.current?.videoId == e.value.videoId ? player.togglePlay() : player.play(e.value, list: pl.songs),
                onArtistTap: () => widget.onOpenArtist(name: e.value.artist, artistId: e.value.artistId),
                trailing: IconButton(
                  tooltip: 'Remove from playlist',
                  icon: const Icon(Icons.remove_circle_outline_rounded, size: 20),
                  onPressed: () => appVm.removeSongFromPlaylist(pl.id, e.value.videoId),
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildSongList(
    BuildContext context,
    AppViewModel appVm,
    PlayerViewModel player,
    List<Song> songs, {
    required String emptyTitle,
    required String emptyHint,
    required bool isLikedTab,
    required bool animate,
  }) {
    if (songs.isEmpty) {
      return _EmptyState(icon: isLikedTab ? Icons.favorite_border_rounded : Icons.history_rounded, title: emptyTitle, hint: emptyHint);
    }
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 120),
      itemCount: songs.length + 1,
      itemBuilder: (_, i) {
        if (i == 0) {
          return Padding(
            padding: const EdgeInsets.fromLTRB(4, 0, 4, 10),
            child: Align(
              alignment: Alignment.centerLeft,
              child: FilledButton.icon(
                onPressed: () => player.play(songs.first, list: songs),
                icon: const Icon(Icons.play_arrow_rounded),
                label: const Text('Play all'),
              ),
            ),
          );
        }
        final song = songs[i - 1];
        return RevealItem(
          index: i - 1,
          enabled: animate,
          child: SongTile(
                    showArtwork: appVm.settings.showArtworkInLists,
            song: song,
            isActive: player.current?.videoId == song.videoId,
            isPlaying: player.playing && player.current?.videoId == song.videoId,
            isLiked: appVm.likedIds.contains(song.videoId),
            onToggleLike: () => appVm.toggleLike(song),
            onArtistTap: () => widget.onOpenArtist(name: song.artist, artistId: song.artistId),
            onTap: () => player.current?.videoId == song.videoId ? player.togglePlay() : player.play(song, list: songs),
          ),
        );
      },
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({required this.icon, required this.title, required this.hint});
  final IconData icon;
  final String title;
  final String hint;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 46, color: scheme.onSurfaceVariant.withValues(alpha: 0.6)),
            const SizedBox(height: 12),
            Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 6),
            Text(hint, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
          ],
        ),
      ),
    );
  }
}
