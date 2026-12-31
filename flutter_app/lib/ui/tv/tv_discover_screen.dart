import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../data/services/music_api_service.dart';
import '../../domain/models/song.dart';
import '../core/widgets/song_artwork.dart';
import '../view_models/app_view_model.dart';
import '../view_models/player_view_model.dart';
import 'tv_components.dart';

/// Google TV Discover & Search Screen:
/// - D-pad friendly search bar (does not trap remote arrows)
/// - Recent searches pills
/// - Trending 1:1 row (live from home feed)
/// - Moods & Genres Wide Button grid
/// - Search Results: Top Match hero + 1:1 Songs grid + Circular Artists row
/// - Inline Artist detail view with clean Back handling.
class TvDiscoverScreen extends StatefulWidget {
  const TvDiscoverScreen({
    super.key,
    required this.primaryFocusNode,
    required this.onRequestNavFocus,
    this.initialQuery,
    this.onConsumedInitialQuery,
  });

  final FocusNode primaryFocusNode;
  final VoidCallback onRequestNavFocus;
  final String? initialQuery;
  final VoidCallback? onConsumedInitialQuery;

  @override
  State<TvDiscoverScreen> createState() => TvDiscoverScreenState();
}

class TvDiscoverScreenState extends State<TvDiscoverScreen> {
  final _ctrl = TextEditingController();
  final _textFocus = FocusNode();
  final _artistBackFocus = FocusNode();

  SearchResult? _results;
  String _committedQuery = '';
  bool _loading = false;
  String? _error;

  ArtistProfile? _artist;
  bool _artistLoading = false;

  static const _genreAccents = [
    Color(0xFFC084FC),
    Color(0xFFFB7185),
    Color(0xFF60A5FA),
    Color(0xFFFBBF24),
    Color(0xFF2DD4BF),
    Color(0xFFA3E635),
  ];

  bool handleBack() {
    if (_artist != null || _artistLoading) {
      setState(() {
        _artist = null;
        _artistLoading = false;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) widget.primaryFocusNode.requestFocus();
      });
      return true;
    }
    if (_results != null || _committedQuery.isNotEmpty) {
      setState(() {
        _results = null;
        _committedQuery = '';
        _error = null;
        _ctrl.clear();
      });
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) widget.primaryFocusNode.requestFocus();
      });
      return true;
    }
    return false;
  }

  void runMoodQuery(String query) => _runSearch(query);

  @override
  void initState() {
    super.initState();
    final q = widget.initialQuery;
    if (q != null && q.trim().isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        widget.onConsumedInitialQuery?.call();
        if (mounted) _runSearch(q);
      });
    }
  }

  @override
  void didUpdateWidget(covariant TvDiscoverScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialQuery != null &&
        widget.initialQuery != oldWidget.initialQuery &&
        widget.initialQuery!.trim().isNotEmpty) {
      final q = widget.initialQuery!;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        widget.onConsumedInitialQuery?.call();
        if (mounted) _runSearch(q);
      });
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    _textFocus.dispose();
    _artistBackFocus.dispose();
    super.dispose();
  }

  bool _goNav() {
    widget.onRequestNavFocus();
    return true;
  }

  Future<void> _runSearch(String raw) async {
    final q = raw.trim();
    if (q.isEmpty) return;
    _ctrl.text = q;
    final appVm = context.read<AppViewModel>();
    appVm.addSearchTerm(q);
    setState(() {
      _loading = true;
      _error = null;
      _artist = null;
      _committedQuery = q;
    });
    try {
      final res = await appVm.musicApi.search(q);
      if (!mounted) return;
      setState(() {
        _results = res;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Search failed. Please try again.';
        _loading = false;
      });
    }
  }

  Future<void> _openArtist(ArtistSummary summary) async {
    final appVm = context.read<AppViewModel>();
    setState(() {
      _artistLoading = true;
      _artist = null;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _artistBackFocus.requestFocus();
    });
    try {
      final profile = await appVm.musicApi.fetchArtist(
        artistId: summary.artistId,
        name: summary.name,
      );
      if (!mounted) return;
      setState(() {
        _artist = profile;
        _artistLoading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _artistLoading = false);
      appVm.toast('Could not load artist.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final player = context.read<PlayerViewModel>();
    context.select<PlayerViewModel, (String?, bool)>((p) => (p.current?.videoId, p.playing));
    final scheme = Theme.of(context).colorScheme;

    if (_artist != null || _artistLoading) {
      return _buildArtistView(context, appVm, player, scheme);
    }

    final trending = <Song>[];
    final seen = <String>{};
    for (final sec in appVm.homeSections ?? const []) {
      for (final s in sec.songs) {
        if (s.thumb.isNotEmpty && seen.add(s.videoId) && trending.length < 12) {
          trending.add(s);
        }
      }
    }

    return FocusTraversalGroup(
      policy: ReadingOrderTraversalPolicy(),
      child: CustomScrollView(
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(32, 24, 32, 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'DISCOVER',
                    style: TextStyle(
                      color: scheme.primary,
                      fontSize: 11.5,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.5,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'Search songs, artists & moods',
                    style: TextStyle(
                      color: scheme.onSurface,
                      fontSize: 28,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.5,
                    ),
                  ),
                  const SizedBox(height: 18),

                  // TV search bar + action buttons
                  Row(
                    children: [
                      Expanded(
                        child: TvFocusable(
                          focusNode: widget.primaryFocusNode,
                          onLeft: _goNav,
                          onPressed: () => _textFocus.requestFocus(),
                          child: null,
                          builder: (ctx, focused, pressed) => AnimatedContainer(
                            duration: const Duration(milliseconds: 160),
                            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 4),
                            decoration: BoxDecoration(
                              color: scheme.surfaceContainerHigh,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(
                                color: focused || _textFocus.hasFocus
                                    ? Colors.white
                                    : scheme.outlineVariant.withValues(alpha: 0.4),
                                width: focused || _textFocus.hasFocus ? 2.4 : 1.2,
                              ),
                            ),
                            child: Row(
                              children: [
                                Icon(Icons.search_rounded, color: focused ? scheme.primary : scheme.onSurfaceVariant),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: TextField(
                                    controller: _ctrl,
                                    focusNode: _textFocus,
                                    textInputAction: TextInputAction.search,
                                    style: TextStyle(color: scheme.onSurface, fontSize: 16),
                                    decoration: InputDecoration(
                                      border: InputBorder.none,
                                      hintText: 'Press OK to type a song, artist, or mood…',
                                      hintStyle: TextStyle(color: scheme.onSurfaceVariant),
                                    ),
                                    onSubmitted: (val) {
                                      _runSearch(val);
                                      widget.primaryFocusNode.requestFocus();
                                    },
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 14),
                      TvFilledButton(
                        icon: Icons.search_rounded,
                        label: 'Search',
                        onPressed: () => _runSearch(_ctrl.text),
                      ),
                      if (_ctrl.text.isNotEmpty || _results != null) ...[
                        const SizedBox(width: 10),
                        TvIconButton(
                          icon: Icons.close_rounded,
                          outlined: true,
                          tooltip: 'Clear search',
                          onPressed: () {
                            _ctrl.clear();
                            setState(() {
                              _results = null;
                              _committedQuery = '';
                              _error = null;
                            });
                          },
                        ),
                      ],
                    ],
                  ),

                  // Recent searches
                  if (appVm.searchHistory.isNotEmpty && _results == null && !_loading) ...[
                    const SizedBox(height: 18),
                    SizedBox(
                      height: 48,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: appVm.searchHistory.take(8).length,
                        separatorBuilder: (_, _) => const SizedBox(width: 12),
                        itemBuilder: (context, i) {
                          final term = appVm.searchHistory[i];
                          return TvOutlinedButton(
                            icon: Icons.history_rounded,
                            label: term,
                            onLeft: i == 0 ? _goNav : null,
                            onPressed: () => _runSearch(term),
                          );
                        },
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),

          if (_loading)
            const SliverFillRemaining(
              hasScrollBody: false,
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_error != null)
            SliverFillRemaining(
              hasScrollBody: false,
              child: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(_error!, style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 16)),
                    const SizedBox(height: 14),
                    TvFilledButton(
                      icon: Icons.refresh_rounded,
                      label: 'Retry',
                      onLeft: _goNav,
                      onPressed: () => _runSearch(_committedQuery),
                    ),
                  ],
                ),
              ),
            )
          else if (_results != null)
            ..._buildResultsSlivers(context, player, _results!, scheme)
          else ...[
            if (trending.isNotEmpty)
              SliverToBoxAdapter(
                child: buildTvSongRow(
                  context: context,
                  title: 'Trending picks',
                  songs: trending,
                  currentVideoId: player.current?.videoId,
                  isPlaying: player.playing,
                  onPlay: (song, list) => player.play(song, list: list),
                  onLeftEdge: _goNav,
                ),
              ),
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(32, 24, 32, 14),
                child: Text(
                  'Browse moods & genres',
                  style: TextStyle(
                    color: scheme.onSurface,
                    fontWeight: FontWeight.w800,
                    fontSize: 20,
                  ),
                ),
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(32, 0, 32, 48),
              sliver: SliverGrid.builder(
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 3,
                  mainAxisExtent: 74,
                  crossAxisSpacing: 18,
                  mainAxisSpacing: 16,
                ),
                itemCount: kMoodGenres.length,
                itemBuilder: (context, i) {
                  final genre = kMoodGenres[i];
                  return TvWideButton(
                    title: genre,
                    subtitle: 'Top tracks & mixes',
                    icon: Icons.graphic_eq_rounded,
                    accent: _genreAccents[i % _genreAccents.length],
                    onLeft: (i % 3 == 0) ? _goNav : null,
                    onPressed: () => _runSearch(genre),
                  );
                },
              ),
            ),
          ],
        ],
      ),
    );
  }

  List<Widget> _buildResultsSlivers(
    BuildContext context,
    PlayerViewModel player,
    SearchResult res,
    ColorScheme scheme,
  ) {
    if (res.songs.isEmpty && res.artists.isEmpty) {
      return [
        SliverFillRemaining(
          hasScrollBody: false,
          child: Center(
            child: Text(
              'No results for "$_committedQuery"',
              style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 18),
            ),
          ),
        ),
      ];
    }

    final topSong = res.songs.isNotEmpty ? res.songs.first : null;
    final gridSongs = res.songs.length > 1 ? res.songs.sublist(1) : res.songs;

    return [
      if (topSong != null)
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(32, 6, 32, 18),
            child: Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerHigh.withValues(alpha: 0.72),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.25)),
              ),
              child: Row(
                children: [
                  SongArtwork(
                    url: topSong.thumb,
                    videoId: topSong.videoId,
                    fallbackText: topSong.name,
                    size: 132,
                    borderRadius: 16,
                  ),
                  const SizedBox(width: 24),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          'TOP MATCH',
                          style: TextStyle(
                            color: scheme.primary,
                            fontSize: 10.5,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 1.3,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          topSong.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: scheme.onSurface,
                            fontSize: 24,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          topSong.artist,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 15),
                        ),
                        const SizedBox(height: 16),
                        Wrap(
                          spacing: 14,
                          children: [
                            TvFilledButton(
                              icon: Icons.play_arrow_rounded,
                              label: 'Play now',
                              onLeft: _goNav,
                              onPressed: () => player.play(topSong, list: res.songs),
                            ),
                            TvOutlinedButton(
                              icon: Icons.queue_music_rounded,
                              label: 'Add to queue',
                              onPressed: () {
                                player.enqueue([topSong]);
                                context.read<AppViewModel>().toast('Queued "${topSong.name}".');
                              },
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),

      if (res.artists.isNotEmpty)
        SliverToBoxAdapter(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(32, 12, 32, 10),
                child: Text(
                  'Artists',
                  style: TextStyle(
                    color: scheme.onSurface,
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              SizedBox(
                height: 196,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 8),
                  itemCount: res.artists.length,
                  separatorBuilder: (_, _) => const SizedBox(width: 20),
                  itemBuilder: (context, i) {
                    final a = res.artists[i];
                    return TvSquareCard(
                      title: a.name,
                      subtitle: 'Artist',
                      imageUrl: a.thumb,
                      width: 130,
                      circular: true,
                      onLeft: i == 0 ? _goNav : null,
                      onPressed: () => _openArtist(a),
                    );
                  },
                ),
              ),
            ],
          ),
        ),

      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(32, 16, 32, 12),
          child: Text(
            'Songs',
            style: TextStyle(
              color: scheme.onSurface,
              fontSize: 20,
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
      ),
      SliverPadding(
        padding: const EdgeInsets.fromLTRB(32, 6, 32, 52),
        sliver: SliverGrid.builder(
          gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
            maxCrossAxisExtent: 210,
            mainAxisExtent: 248,
            crossAxisSpacing: 20,
            mainAxisSpacing: 20,
          ),
          itemCount: gridSongs.length,
          itemBuilder: (context, i) {
            final song = gridSongs[i];
            final active = player.current?.videoId == song.videoId;
            return LayoutBuilder(
              builder: (_, constraints) => TvSquareCard(
                title: song.name,
                subtitle: song.artist,
                imageUrl: song.thumb,
                videoId: song.videoId,
                width: constraints.maxWidth.clamp(140.0, 190.0),
                isActive: active,
                isPlaying: active && player.playing,
                onLeft: i == 0 ? _goNav : null,
                onPressed: () => player.play(song, list: res.songs),
              ),
            );
          },
        ),
      ),
    ];
  }

  Widget _buildArtistView(
    BuildContext context,
    AppViewModel appVm,
    PlayerViewModel player,
    ColorScheme scheme,
  ) {
    final artist = _artist;
    return FocusTraversalGroup(
      policy: ReadingOrderTraversalPolicy(),
      child: CustomScrollView(
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(32, 24, 32, 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  TvOutlinedButton(
                    focusNode: _artistBackFocus,
                    icon: Icons.arrow_back_rounded,
                    label: 'Back to search',
                    onLeft: _goNav,
                    onPressed: handleBack,
                  ),
                  const SizedBox(height: 20),
                  if (_artistLoading || artist == null)
                    const Center(
                      child: Padding(
                        padding: EdgeInsets.all(60),
                        child: CircularProgressIndicator(),
                      ),
                    )
                  else
                    Row(
                      children: [
                        SongArtwork(
                          url: artist.thumb,
                          fallbackText: artist.name,
                          size: 132,
                          borderRadius: 66,
                          fallbackIcon: Icons.person_rounded,
                        ),
                        const SizedBox(width: 24),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'ARTIST',
                                style: TextStyle(
                                  color: scheme.primary,
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: 1.4,
                                ),
                              ),
                              Text(
                                artist.name,
                                style: TextStyle(
                                  color: scheme.onSurface,
                                  fontSize: 32,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              const SizedBox(height: 14),
                              if (artist.topSongs.isNotEmpty)
                                TvFilledButton(
                                  icon: Icons.play_arrow_rounded,
                                  label: 'Play top songs',
                                  onLeft: _goNav,
                                  onPressed: () => player.play(artist.topSongs.first, list: artist.topSongs),
                                ),
                            ],
                          ),
                        ),
                      ],
                    ),
                ],
              ),
            ),
          ),
          if (artist != null && artist.topSongs.isNotEmpty)
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(32, 0, 32, 48),
              sliver: SliverList.separated(
                itemCount: artist.topSongs.length,
                separatorBuilder: (_, _) => const SizedBox(height: 4),
                itemBuilder: (context, i) {
                  final song = artist.topSongs[i];
                  final active = player.current?.videoId == song.videoId;
                  return TvListItem(
                    title: song.name,
                    subtitle: '${song.artist} · ${formatDuration(song.duration)}',
                    artworkUrl: song.thumb,
                    videoId: song.videoId,
                    selected: active,
                    onLeft: _goNav,
                    onPressed: () => player.play(song, list: artist.topSongs),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }
}
