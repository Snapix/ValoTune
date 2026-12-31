import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../../data/services/music_api_service.dart';
import '../../../domain/models/song.dart';
import '../../core/widgets/expressive_motion.dart';
import '../../core/widgets/song_artwork.dart';
import '../../core/widgets/song_tile.dart';
import '../../view_models/app_view_model.dart';
import '../../view_models/player_view_model.dart';

/// Mirrors ValoTune web's Discover screen:
/// - Pill search bar + non-layout-shifting suggestions dropdown
/// - Removable recent search chips
/// - Live Trending Picks horizontal grid + dense Genres & Moods tiles
/// - Results Spotlight: Top Match hero card + Paired Songs + Artists strip + segmented filter tabs
class DiscoverScreen extends StatefulWidget {
  const DiscoverScreen({super.key, required this.onOpenArtist});

  final void Function({required String name, String? artistId}) onOpenArtist;

  @override
  State<DiscoverScreen> createState() => _DiscoverScreenState();
}

class _DiscoverScreenState extends State<DiscoverScreen> {
  final _ctrl = TextEditingController();
  Timer? _suggestDebounce;
  List<String> _suggestions = [];
  SearchResult? _results;
  String _committedQuery = '';
  String _filter = 'all'; // all | songs | artists
  bool _loading = false;
  String? _error;

  static const _genreAccents = [
    Color(0xFFC084FC),
    Color(0xFFFB7185),
    Color(0xFF60A5FA),
    Color(0xFFFBBF24),
    Color(0xFF2DD4BF),
    Color(0xFFA3E635),
  ];

  @override
  void dispose() {
    _suggestDebounce?.cancel();
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _runSearch(String raw) async {
    final q = raw.trim();
    if (q.isEmpty) return;
    _suggestDebounce?.cancel();
    _ctrl.text = q;
    final appVm = context.read<AppViewModel>();
    unawaited(appVm.addSearchTerm(q));
    setState(() {
      _loading = true;
      _error = null;
      _suggestions = [];
      _committedQuery = q;
      _filter = 'all';
    });
    try {
      final res = await appVm.musicApi.search(q);
      if (!mounted) return;
      setState(() {
        _results = res;
        _loading = false;
      });
      if (res.songs.isNotEmpty) {
        context.read<PlayerViewModel>().prefetchHints(res.songs.take(3).map((s) => s.videoId));
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Search failed. Please try again.';
        _loading = false;
      });
    }
  }

  void _onChanged(String value) {
    _suggestDebounce?.cancel();
    if (value.trim().isEmpty) {
      setState(() {
        _suggestions = [];
        _results = null;
        _committedQuery = '';
      });
      return;
    }
    _suggestDebounce = Timer(const Duration(milliseconds: 240), () async {
      final list = await context.read<AppViewModel>().musicApi.suggest(value);
      if (mounted) setState(() => _suggestions = list);
    });
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final player = context.read<PlayerViewModel>();
    context.select<PlayerViewModel, (String?, bool)>((p) => (p.current?.videoId, p.playing));
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final animate = !appVm.settings.reduceMotion;

    final pending = appVm.consumePendingDiscoverQuery();
    if (pending != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _runSearch(pending);
      });
    }

    // Pull live trending quick picks from loaded home sections.
    final trending = <Song>[];
    final seen = <String>{};
    for (final sec in appVm.homeSections ?? const []) {
      for (final s in sec.songs) {
        if (seen.add(s.videoId) && trending.length < 8) trending.add(s);
      }
    }

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1180),
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('SEARCH & EXPLORE', style: textTheme.labelSmall?.copyWith(color: scheme.primary, fontWeight: FontWeight.w800, letterSpacing: 1.4)),
                  Text('Discover', style: textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.fromLTRB(16, 4, 6, 4),
                    decoration: BoxDecoration(
                      color: scheme.surfaceContainer,
                      borderRadius: BorderRadius.circular(99),
                      border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.65)),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.search_rounded, color: scheme.onSurfaceVariant),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: _ctrl,
                            onChanged: _onChanged,
                            onSubmitted: _runSearch,
                            textInputAction: TextInputAction.search,
                            decoration: const InputDecoration(
                              hintText: 'Search songs, artists, or moods…',
                              border: InputBorder.none,
                              filled: false,
                              contentPadding: EdgeInsets.symmetric(vertical: 12),
                            ),
                          ),
                        ),
                        if (_ctrl.text.isNotEmpty)
                          IconButton(
                            icon: const Icon(Icons.close_rounded, size: 18),
                            onPressed: () {
                              _ctrl.clear();
                              setState(() {
                                _results = null;
                                _suggestions = [];
                                _committedQuery = '';
                              });
                            },
                          ),
                        FilledButton(
                          onPressed: _ctrl.text.trim().isEmpty ? null : () => _runSearch(_ctrl.text),
                          child: const Text('Search'),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            Expanded(
              child: Stack(
                children: [
                  if (_loading)
                    Center(child: CircularProgressIndicator(color: scheme.primary))
                  else if (_error != null)
                    Center(child: Text(_error!))
                  else if (_results != null)
                    _buildResults(context, appVm, player, _results!, scheme, textTheme, animate)
                  else
                    _buildIdle(context, appVm, player, trending, scheme, textTheme, animate),

                  // Non-layout-shifting floating suggestions dropdown
                  if (_suggestions.isNotEmpty && _results == null)
                    Positioned(
                      top: 0,
                      left: 20,
                      right: 20,
                      child: Material(
                        color: scheme.surfaceContainerHigh,
                        elevation: 6,
                        borderRadius: BorderRadius.circular(24),
                        clipBehavior: Clip.antiAlias,
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: _suggestions
                              .map((s) => ListTile(
                                    leading: Icon(Icons.search_rounded, size: 18, color: scheme.onSurfaceVariant),
                                    title: Text(s, maxLines: 1, overflow: TextOverflow.ellipsis),
                                    onTap: () => _runSearch(s),
                                  ))
                              .toList(),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildIdle(
    BuildContext context,
    AppViewModel appVm,
    PlayerViewModel player,
    List<Song> trending,
    ColorScheme scheme,
    TextTheme textTheme,
    bool animate,
  ) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 128),
      children: [
        if (appVm.searchHistory.isNotEmpty) ...[
          Row(
            children: [
              Text('RECENT SEARCHES', style: textTheme.labelSmall?.copyWith(color: scheme.onSurfaceVariant, fontWeight: FontWeight.w800, letterSpacing: 1.1)),
              const Spacer(),
              TextButton(onPressed: appVm.clearSearchHistory, child: const Text('Clear')),
            ],
          ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: appVm.searchHistory
                .map((term) => InputChip(
                      label: Text(term),
                      onPressed: () => _runSearch(term),
                      onDeleted: () => appVm.removeSearchTerm(term),
                    ))
                .toList(),
          ),
          const SizedBox(height: 22),
        ],

        if (trending.isNotEmpty) ...[
          Text('TRENDING NOW', style: textTheme.labelSmall?.copyWith(color: scheme.primary, fontWeight: FontWeight.w800, letterSpacing: 1.3)),
          Text('Quick picks', style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 12),
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: trending.length,
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: 300,
              mainAxisExtent: 74,
              crossAxisSpacing: 10,
              mainAxisSpacing: 10,
            ),
            itemBuilder: (_, i) {
              final song = trending[i];
              final active = player.current?.videoId == song.videoId;
              return RevealItem(
                index: i,
                enabled: animate,
                child: ExpressiveBounce(
                  borderRadius: 16,
                  onTap: () => active ? player.togglePlay() : player.play(song, list: trending),
                  child: Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: active
                          ? scheme.primaryContainer.withValues(alpha: 0.45)
                          : scheme.surfaceContainer,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(
                        color: active ? scheme.primary : scheme.outlineVariant.withValues(alpha: 0.35),
                      ),
                    ),
                    child: Row(
                      children: [
                        Stack(
                          alignment: Alignment.center,
                          children: [
                            SongArtwork(url: song.thumb, videoId: song.videoId, fallbackText: song.name, size: 56, borderRadius: 12),
                            if (active)
                              Container(
                                width: 56,
                                height: 56,
                                decoration: BoxDecoration(color: Colors.black45, borderRadius: BorderRadius.circular(12)),
                                child: Center(child: PlayingEqIndicator(playing: player.playing, color: Colors.white)),
                              ),
                          ],
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(song.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                              Text(song.artist, maxLines: 1, overflow: TextOverflow.ellipsis, style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
          const SizedBox(height: 24),
        ],

        Text('FOLLOW THE FEELING', style: textTheme.labelSmall?.copyWith(color: scheme.primary, fontWeight: FontWeight.w800, letterSpacing: 1.3)),
        Text('Genres & moods', style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 12),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
            maxCrossAxisExtent: 250,
            mainAxisExtent: 64,
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
          ),
          itemCount: kMoodGenres.length,
          itemBuilder: (_, i) {
            final g = kMoodGenres[i];
            final accent = _genreAccents[i % _genreAccents.length];
            return ExpressiveBounce(
              borderRadius: 16,
              onTap: () => _runSearch('$g songs'),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.4)),
                  gradient: LinearGradient(
                    colors: [Color.lerp(scheme.surfaceContainer, accent, 0.2)!, scheme.surfaceContainer],
                  ),
                ),
                child: Row(
                  children: [
                    Icon(Icons.music_note_rounded, color: accent, size: 19),
                    const SizedBox(width: 10),
                    Expanded(child: Text(g, style: const TextStyle(fontWeight: FontWeight.w700))),
                    Icon(Icons.north_east_rounded, size: 16, color: scheme.onSurfaceVariant),
                  ],
                ),
              ),
            );
          },
        ),
      ],
    );
  }

  Widget _buildResults(
    BuildContext context,
    AppViewModel appVm,
    PlayerViewModel player,
    SearchResult res,
    ColorScheme scheme,
    TextTheme textTheme,
    bool animate,
  ) {
    if (res.songs.isEmpty && res.artists.isEmpty) {
      return const Center(child: Text('No results found. Try another search.'));
    }

    final topSong = res.songs.isNotEmpty ? res.songs.first : null;
    final pairedSongs = res.songs.length > 1 ? res.songs.skip(1).take(4).toList() : const <Song>[];

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 6, 20, 128),
      children: [
        Wrap(
          spacing: 12,
          runSpacing: 10,
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Results for "$_committedQuery"', style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                Text('${res.songs.length} songs · ${res.artists.length} artists', style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
              ],
            ),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'all', label: Text('All')),
                ButtonSegment(value: 'songs', label: Text('Songs')),
                ButtonSegment(value: 'artists', label: Text('Artists')),
              ],
              selected: {_filter},
              showSelectedIcon: false,
              onSelectionChanged: (s) => setState(() => _filter = s.first),
            ),
          ],
        ),
        const SizedBox(height: 16),

        if (_filter == 'all' && topSong != null) ...[
          LayoutBuilder(builder: (context, constraints) {
            final wide = constraints.maxWidth >= 780;
            final topCard = Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(28),
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [
                    Color.lerp(scheme.surfaceContainer, scheme.primaryContainer, 0.4)!,
                    scheme.surfaceContainer,
                  ],
                ),
                border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.45)),
              ),
              child: Row(
                children: [
                  SongArtwork(url: topSong.thumb, videoId: topSong.videoId, fallbackText: topSong.name, size: 126, borderRadius: 20),
                  const SizedBox(width: 18),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('TOP MATCH', style: textTheme.labelSmall?.copyWith(color: scheme.primary, fontWeight: FontWeight.w800, letterSpacing: 1.2)),
                        const SizedBox(height: 4),
                        Text(topSong.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                        InkWell(
                          onTap: () => widget.onOpenArtist(name: topSong.artist, artistId: topSong.artistId),
                          child: Text(topSong.artist, style: textTheme.bodyMedium?.copyWith(color: scheme.primary)),
                        ),
                        const SizedBox(height: 12),
                        FilledButton.icon(
                          onPressed: () => player.play(topSong, list: res.songs),
                          icon: const Icon(Icons.play_arrow_rounded),
                          label: const Text('Play now'),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            );

            if (!wide || pairedSongs.isEmpty) return topCard;
            return Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(flex: 5, child: topCard),
                const SizedBox(width: 14),
                Expanded(
                  flex: 6,
                  child: Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: scheme.surfaceContainer,
                      borderRadius: BorderRadius.circular(28),
                      border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.4)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          child: Text('Top songs', style: textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800)),
                        ),
                        ...pairedSongs.map((s) => SongTile(
                    showArtwork: appVm.settings.showArtworkInLists,
                              song: s,
                              isActive: player.current?.videoId == s.videoId,
                              isPlaying: player.playing && player.current?.videoId == s.videoId,
                              isLiked: appVm.likedIds.contains(s.videoId),
                              onToggleLike: () => appVm.toggleLike(s),
                              onArtistTap: () => widget.onOpenArtist(name: s.artist, artistId: s.artistId),
                              onTap: () => player.play(s, list: res.songs),
                            )),
                      ],
                    ),
                  ),
                ),
              ],
            );
          }),
          const SizedBox(height: 20),
        ],

        if (_filter != 'songs' && res.artists.isNotEmpty) ...[
          Text('Artists', style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 10),
          SizedBox(
            height: 132,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: res.artists.length,
              separatorBuilder: (_, _) => const SizedBox(width: 12),
              itemBuilder: (_, i) {
                final artist = res.artists[i];
                return ExpressiveBounce(
                  borderRadius: 20,
                  onTap: () => widget.onOpenArtist(name: artist.name, artistId: artist.artistId),
                  child: Container(
                    width: 108,
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: scheme.surfaceContainer,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Column(
                      children: [
                        SongArtwork(url: artist.thumb, fallbackText: artist.name, size: 78, borderRadius: 39, fallbackIcon: Icons.person_rounded),
                        const SizedBox(height: 8),
                        Text(artist.name, maxLines: 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w700)),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: 18),
        ],

        if (_filter != 'artists') ...[
          Text('Songs', style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 6),
          ...List.generate(res.songs.length, (i) {
            final song = res.songs[i];
            return RevealItem(
              index: i.clamp(0, 8),
              enabled: animate,
              child: SongTile(
                    showArtwork: appVm.settings.showArtworkInLists,
                song: song,
                isActive: player.current?.videoId == song.videoId,
                isPlaying: player.playing && player.current?.videoId == song.videoId,
                isLiked: appVm.likedIds.contains(song.videoId),
                onToggleLike: () => appVm.toggleLike(song),
                onArtistTap: () => widget.onOpenArtist(name: song.artist, artistId: song.artistId),
                onTap: () => player.current?.videoId == song.videoId
                    ? player.togglePlay()
                    : player.play(song, list: res.songs),
              ),
            );
          }),
        ],
      ],
    );
  }
}
