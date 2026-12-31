import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../domain/models/song.dart';
import '../view_models/app_view_model.dart';
import '../view_models/player_view_model.dart';
import 'tv_components.dart';

/// Google TV Library Screen:
/// - Filter pills (`Liked`, `Recent`, `Playlists`) + `Play all` button
/// - Strict 1:1 square card grids for songs and playlists (20dp spacing)
/// - Inline Playlist detail view using containerless `TvListItem` rows (no nested buttons)
/// - Clean Back handling to exit inline playlist detail.
class TvLibraryScreen extends StatefulWidget {
  const TvLibraryScreen({
    super.key,
    required this.primaryFocusNode,
    required this.onRequestNavFocus,
  });

  final FocusNode primaryFocusNode;
  final VoidCallback onRequestNavFocus;

  @override
  State<TvLibraryScreen> createState() => TvLibraryScreenState();
}

class TvLibraryScreenState extends State<TvLibraryScreen> {
  String _tab = 'liked'; // liked | recent | playlists
  String? _openPlaylistId;
  final _playlistBackFocus = FocusNode();

  bool handleBack() {
    if (_openPlaylistId != null) {
      setState(() => _openPlaylistId = null);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) widget.primaryFocusNode.requestFocus();
      });
      return true;
    }
    return false;
  }

  bool _goNav() {
    widget.onRequestNavFocus();
    return true;
  }

  @override
  void dispose() {
    _playlistBackFocus.dispose();
    super.dispose();
  }

  Future<void> _createPlaylistDialog(BuildContext context, AppViewModel appVm) async {
    final ctrl = TextEditingController();
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New playlist'),
        content: TextField(
          controller: ctrl,
          maxLength: 48,
          autofocus: true,
          decoration: const InputDecoration(hintText: 'Playlist name'),
        ),
        actions: [
          TvOutlinedButton(label: 'Cancel', onPressed: () => Navigator.pop(ctx)),
          TvFilledButton(label: 'Create', onPressed: () => Navigator.pop(ctx, ctrl.text)),
        ],
      ),
    );
    ctrl.dispose();
    if (name != null && name.trim().isNotEmpty) {
      await appVm.createPlaylist(name.trim());
    }
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final player = context.read<PlayerViewModel>();
    context.select<PlayerViewModel, (String?, bool)>((p) => (p.current?.videoId, p.playing));
    final scheme = Theme.of(context).colorScheme;

    if (_openPlaylistId != null) {
      final pl = appVm.playlists.where((p) => p.id == _openPlaylistId).firstOrNull;
      if (pl != null) {
        return _buildPlaylistDetail(context, appVm, player, pl, scheme);
      }
      _openPlaylistId = null;
    }

    final songs = _tab == 'liked' ? appVm.liked : appVm.recent;

    return FocusTraversalGroup(
      policy: ReadingOrderTraversalPolicy(),
      child: CustomScrollView(
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(32, 24, 32, 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'LIBRARY',
                    style: TextStyle(
                      color: scheme.primary,
                      fontSize: 11.5,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.5,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'Your collection',
                    style: TextStyle(
                      color: scheme.onSurface,
                      fontSize: 28,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.5,
                    ),
                  ),
                  const SizedBox(height: 18),
                  Wrap(
                    spacing: 14,
                    runSpacing: 12,
                    children: [
                      TvOutlinedButton(
                        focusNode: widget.primaryFocusNode,
                        label: 'Liked (${appVm.liked.length})',
                        icon: Icons.favorite_rounded,
                        selected: _tab == 'liked',
                        onLeft: _goNav,
                        onPressed: () => setState(() => _tab = 'liked'),
                      ),
                      TvOutlinedButton(
                        label: 'Recent (${appVm.recent.length})',
                        icon: Icons.history_rounded,
                        selected: _tab == 'recent',
                        onPressed: () => setState(() => _tab = 'recent'),
                      ),
                      TvOutlinedButton(
                        label: 'Playlists (${appVm.playlists.length})',
                        icon: Icons.queue_music_rounded,
                        selected: _tab == 'playlists',
                        onPressed: () => setState(() => _tab = 'playlists'),
                      ),
                      if (_tab != 'playlists' && songs.isNotEmpty)
                        TvFilledButton(
                          icon: Icons.play_arrow_rounded,
                          label: 'Play all',
                          onPressed: () => player.play(songs.first, list: songs),
                        )
                      else if (_tab == 'playlists')
                        TvFilledButton(
                          icon: Icons.add_rounded,
                          label: 'New playlist',
                          onPressed: () => _createPlaylistDialog(context, appVm),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),

          if (_tab == 'playlists') ...[
            if (appVm.playlists.isEmpty)
              SliverFillRemaining(
                hasScrollBody: false,
                child: Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.library_music_outlined, size: 52, color: scheme.onSurfaceVariant),
                      const SizedBox(height: 12),
                      Text(
                        'No playlists yet',
                        style: TextStyle(color: scheme.onSurface, fontSize: 20, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Create one above to group your favorite tracks.',
                        style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 14),
                      ),
                    ],
                  ),
                ),
              )
            else
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(32, 6, 32, 48),
                sliver: SliverGrid.builder(
                  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                    maxCrossAxisExtent: 220,
                    mainAxisExtent: 256,
                    crossAxisSpacing: 20,
                    mainAxisSpacing: 20,
                  ),
                  itemCount: appVm.playlists.length,
                  itemBuilder: (context, i) {
                    final pl = appVm.playlists[i];
                    final thumb = pl.songs.isNotEmpty ? pl.songs.first.thumb : '';
                    final vid = pl.songs.isNotEmpty ? pl.songs.first.videoId : null;
                    return LayoutBuilder(
                      builder: (_, constraints) => TvSquareCard(
                        title: pl.name,
                        subtitle: '${pl.songs.length} songs',
                        imageUrl: thumb,
                        videoId: vid,
                        width: constraints.maxWidth.clamp(144.0, 196.0),
                        onLeft: i == 0 ? _goNav : null,
                        onPressed: () {
                          setState(() => _openPlaylistId = pl.id);
                          WidgetsBinding.instance.addPostFrameCallback((_) {
                            if (mounted) _playlistBackFocus.requestFocus();
                          });
                        },
                      ),
                    );
                  },
                ),
              ),
          ] else ...[
            if (songs.isEmpty)
              SliverFillRemaining(
                hasScrollBody: false,
                child: Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        _tab == 'liked' ? Icons.favorite_border_rounded : Icons.history_rounded,
                        size: 52,
                        color: scheme.onSurfaceVariant,
                      ),
                      const SizedBox(height: 12),
                      Text(
                        _tab == 'liked' ? 'No liked songs yet' : 'No listening history yet',
                        style: TextStyle(color: scheme.onSurface, fontSize: 20, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Play tracks from Home or Discover to fill your library.',
                        style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 14),
                      ),
                    ],
                  ),
                ),
              )
            else
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(32, 6, 32, 48),
                sliver: SliverGrid.builder(
                  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                    maxCrossAxisExtent: 220,
                    mainAxisExtent: 256,
                    crossAxisSpacing: 20,
                    mainAxisSpacing: 20,
                  ),
                  itemCount: songs.length,
                  itemBuilder: (context, i) {
                    final song = songs[i];
                    final active = player.current?.videoId == song.videoId;
                    return LayoutBuilder(
                      builder: (_, constraints) => TvSquareCard(
                        title: song.name,
                        subtitle: song.artist,
                        imageUrl: song.thumb,
                        videoId: song.videoId,
                        width: constraints.maxWidth.clamp(144.0, 196.0),
                        isActive: active,
                        isPlaying: active && player.playing,
                        onLeft: i == 0 ? _goNav : null,
                        onPressed: () => player.play(song, list: songs),
                      ),
                    );
                  },
                ),
              ),
          ],
        ],
      ),
    );
  }

  Widget _buildPlaylistDetail(
    BuildContext context,
    AppViewModel appVm,
    PlayerViewModel player,
    Playlist pl,
    ColorScheme scheme,
  ) {
    return FocusTraversalGroup(
      policy: ReadingOrderTraversalPolicy(),
      child: CustomScrollView(
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(32, 24, 32, 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    spacing: 14,
                    children: [
                      TvOutlinedButton(
                        focusNode: _playlistBackFocus,
                        icon: Icons.arrow_back_rounded,
                        label: 'Back to playlists',
                        onLeft: _goNav,
                        onPressed: handleBack,
                      ),
                      if (pl.songs.isNotEmpty)
                        TvFilledButton(
                          icon: Icons.play_arrow_rounded,
                          label: 'Play all',
                          onPressed: () => player.play(pl.songs.first, list: pl.songs),
                        ),
                      TvOutlinedButton(
                        icon: Icons.delete_outline_rounded,
                        label: 'Delete playlist',
                        onPressed: () async {
                          await appVm.deletePlaylist(pl.id);
                          if (mounted) handleBack();
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  Text(
                    pl.name,
                    style: TextStyle(
                      color: scheme.onSurface,
                      fontSize: 30,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${pl.songs.length} tracks',
                    style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 15),
                  ),
                ],
              ),
            ),
          ),
          if (pl.songs.isEmpty)
            SliverFillRemaining(
              hasScrollBody: false,
              child: Center(
                child: Text(
                  'This playlist is empty.',
                  style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 16),
                ),
              ),
            )
          else
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(32, 4, 32, 48),
              sliver: SliverList.separated(
                itemCount: pl.songs.length,
                separatorBuilder: (_, _) => const SizedBox(height: 4),
                itemBuilder: (context, i) {
                  final song = pl.songs[i];
                  final active = player.current?.videoId == song.videoId;
                  return TvListItem(
                    title: song.name,
                    subtitle: '${song.artist} · ${formatDuration(song.duration)}',
                    artworkUrl: song.thumb,
                    videoId: song.videoId,
                    selected: active,
                    onLeft: _goNav,
                    onPressed: () => player.play(song, list: pl.songs),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }
}
