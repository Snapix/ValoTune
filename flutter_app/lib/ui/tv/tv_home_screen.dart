import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../data/services/music_api_service.dart';
import '../../domain/models/song.dart';
import '../core/widgets/song_artwork.dart';
import '../view_models/app_view_model.dart';
import '../view_models/player_view_model.dart';
import 'tv_components.dart';

/// Google TV Material 3 Home Screen:
/// - Featured Hero Banner (strict 1:1 artwork, Play now filled button, Lyrics/3D outlined buttons)
/// - Recently Played 1:1 row (20dp gap)
/// - Songs Picker mood chips + 1:1 row
/// - Curated Home Shelves (strict 1:1 cards, 20dp gap)
/// - Moods & Genres Wide Buttons row
/// - Every leftmost item hands D-pad Left cleanly to the TV Navigation Drawer.
class TvHomeScreen extends StatefulWidget {
  const TvHomeScreen({
    super.key,
    required this.primaryFocusNode,
    required this.onRequestNavFocus,
    required this.onOpenPlayer,
    required this.onExploreMood,
  });

  final FocusNode primaryFocusNode;
  final VoidCallback onRequestNavFocus;
  final ValueChanged<String> onOpenPlayer;
  final ValueChanged<String> onExploreMood;

  @override
  State<TvHomeScreen> createState() => _TvHomeScreenState();
}

class _TvHomeScreenState extends State<TvHomeScreen> {
  int _pickIdx = 0;

  static const _moodIcons = [
    Icons.auto_awesome_rounded,
    Icons.graphic_eq_rounded,
    Icons.nightlight_round,
    Icons.bolt_rounded,
    Icons.music_note_rounded,
    Icons.favorite_rounded,
  ];

  static const _moodAccents = [
    Color(0xFFC084FC),
    Color(0xFFFB7185),
    Color(0xFF60A5FA),
    Color(0xFFFBBF24),
    Color(0xFF2DD4BF),
    Color(0xFFA3E635),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<AppViewModel>().loadHome();
    });
  }

  bool _goNav() {
    widget.onRequestNavFocus();
    return true;
  }

  void _play(PlayerViewModel player, Song song, List<Song> list) {
    if (player.current?.videoId == song.videoId) {
      player.togglePlay();
    } else {
      player.play(song, list: list);
    }
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final player = context.read<PlayerViewModel>();
    final currentSong = context.select<PlayerViewModel, Song?>((p) => p.current);
    final isPlaying = context.select<PlayerViewModel, bool>((p) => p.playing);
    final scheme = Theme.of(context).colorScheme;
    final sections = appVm.homeSections;
    final settings = appVm.settings;

    if (appVm.homeLoading && (sections == null || sections.isEmpty)) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            CircularProgressIndicator(color: scheme.primary),
            const SizedBox(height: 16),
            Text(
              'Loading your ValoTune home…',
              style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 16),
            ),
          ],
        ),
      );
    }

    if ((sections == null || sections.isEmpty) && appVm.homeError != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(40),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.cloud_off_rounded, size: 48, color: scheme.onSurfaceVariant),
              const SizedBox(height: 14),
              Text(
                'Could not load recommendations',
                style: TextStyle(color: scheme.onSurface, fontSize: 22, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 8),
              Text(
                appVm.homeError!,
                textAlign: TextAlign.center,
                style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 14),
              ),
              const SizedBox(height: 22),
              TvFilledButton(
                focusNode: widget.primaryFocusNode,
                autofocus: true,
                icon: Icons.refresh_rounded,
                label: 'Retry',
                onLeft: _goNav,
                onPressed: () => appVm.loadHome(force: true),
              ),
            ],
          ),
        ),
      );
    }

    final heroList = (sections != null && sections.isNotEmpty)
        ? sections.first.songs.where((s) => s.thumb.isNotEmpty).toList()
        : <Song>[];
    final heroSong = currentSong ?? (heroList.isNotEmpty ? heroList.first : null);
    final pickIdx = (sections != null && sections.isNotEmpty)
        ? _pickIdx.clamp(0, sections.length - 1)
        : 0;
    final pickSongs = (sections != null && sections.isNotEmpty)
        ? sections[pickIdx].songs.where((s) => s.thumb.isNotEmpty).take(12).toList()
        : const <Song>[];

    return FocusTraversalGroup(
      policy: ReadingOrderTraversalPolicy(),
      child: CustomScrollView(
        slivers: [
          // Top greeting + hero banner
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(32, 24, 32, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              appVm.username.isNotEmpty
                                  ? 'VALOTUNE · ${appVm.username.toUpperCase()}'
                                  : 'VALOTUNE',
                              style: TextStyle(
                                color: scheme.primary,
                                fontSize: 11.5,
                                fontWeight: FontWeight.w800,
                                letterSpacing: 1.5,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              'Your music, your flow',
                              style: TextStyle(
                                color: scheme.onSurface,
                                fontSize: 28,
                                fontWeight: FontWeight.w800,
                                letterSpacing: -0.5,
                              ),
                            ),
                          ],
                        ),
                      ),
                      TvOutlinedButton(
                        icon: Icons.refresh_rounded,
                        label: 'Refresh',
                        onPressed: () => appVm.loadHome(force: true),
                      ),
                    ],
                  ),
                  const SizedBox(height: 22),

                  // Featured Hero Banner with strict 1:1 artwork
                  if (heroSong != null)
                    _TvHeroBanner(
                      song: heroSong,
                      isCurrent: currentSong?.videoId == heroSong.videoId,
                      isPlaying: currentSong?.videoId == heroSong.videoId && isPlaying,
                      primaryFocusNode: widget.primaryFocusNode,
                      onLeftEdge: _goNav,
                      onPlay: () => _play(player, heroSong, heroList.isNotEmpty ? heroList : [heroSong]),
                      onOpenLyrics: () {
                        if (currentSong == null) {
                          player.play(heroSong, list: heroList.isNotEmpty ? heroList : [heroSong]);
                        }
                        widget.onOpenPlayer('player');
                      },
                      onOpen3d: () {
                        if (currentSong == null) {
                          player.play(heroSong, list: heroList.isNotEmpty ? heroList : [heroSong]);
                        }
                        widget.onOpenPlayer('lyrics3d');
                      },
                    ),
                ],
              ),
            ),
          ),

          // Recently played 1:1 row
          if (settings.showRecentlyPlayed && appVm.recent.isNotEmpty)
            SliverToBoxAdapter(
              child: buildTvSongRow(
                context: context,
                title: 'Recently played',
                songs: appVm.recent.take(14).toList(),
                currentVideoId: currentSong?.videoId,
                isPlaying: isPlaying,
                onPlay: (song, list) => _play(player, song, list),
                onLeftEdge: _goNav,
              ),
            ),

          // Songs picker pills + 1:1 row
          if (sections != null && sections.isNotEmpty)
            SliverToBoxAdapter(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(32, 26, 32, 12),
                    child: Text(
                      'Songs picker',
                      style: TextStyle(
                        color: scheme.onSurface,
                        fontWeight: FontWeight.w800,
                        fontSize: 20,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                  SizedBox(
                    height: 54,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 4),
                      itemCount: sections.length,
                      separatorBuilder: (_, _) => const SizedBox(width: 14),
                      itemBuilder: (context, i) => TvOutlinedButton(
                        label: sections[i].title,
                        icon: i == pickIdx ? Icons.check_rounded : null,
                        selected: i == pickIdx,
                        onLeft: i == 0 ? _goNav : null,
                        onPressed: () => setState(() => _pickIdx = i),
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  SizedBox(
                    height: 176 + 68,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 10),
                      itemCount: pickSongs.length,
                      separatorBuilder: (_, _) => const SizedBox(width: 20),
                      itemBuilder: (context, i) {
                        final song = pickSongs[i];
                        final active = player.current?.videoId == song.videoId;
                        return TvSquareCard(
                          title: song.name,
                          subtitle: song.artist,
                          imageUrl: song.thumb,
                          videoId: song.videoId,
                          width: 176,
                          isActive: active,
                          isPlaying: active && player.playing,
                          onLeft: i == 0 ? _goNav : null,
                          onPressed: () => _play(player, song, pickSongs),
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),

          // Curated Home Shelves (strict 1:1 cards, 20dp gap)
          if (settings.showHomeShelves && sections != null)
            SliverList.builder(
              itemCount: sections.length,
              itemBuilder: (context, idx) {
                final sec = sections[idx];
                return buildTvSongRow(
                  context: context,
                  title: sec.title,
                  songs: sec.songs.take(14).toList(),
                  currentVideoId: player.current?.videoId,
                  isPlaying: player.playing,
                  onPlay: (song, list) => _play(player, song, list),
                  onLeftEdge: _goNav,
                );
              },
            ),

          // Moods & Genres Wide Buttons row
          if (settings.showGenres)
            SliverToBoxAdapter(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(32, 26, 32, 12),
                    child: Text(
                      'Moods & genres',
                      style: TextStyle(
                        color: scheme.onSurface,
                        fontWeight: FontWeight.w800,
                        fontSize: 20,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                  SizedBox(
                    height: 82,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 6),
                      itemCount: kMoodGenres.length,
                      separatorBuilder: (_, _) => const SizedBox(width: 16),
                      itemBuilder: (context, i) {
                        final genre = kMoodGenres[i];
                        return TvWideButton(
                          width: 224,
                          title: genre,
                          subtitle: 'Explore mixes',
                          icon: _moodIcons[i % _moodIcons.length],
                          accent: _moodAccents[i % _moodAccents.length],
                          onLeft: i == 0 ? _goNav : null,
                          onPressed: () => widget.onExploreMood(genre),
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),

          const SliverToBoxAdapter(child: SizedBox(height: 52)),
        ],
      ),
    );
  }
}

class _TvHeroBanner extends StatelessWidget {
  const _TvHeroBanner({
    required this.song,
    required this.isCurrent,
    required this.isPlaying,
    required this.primaryFocusNode,
    required this.onLeftEdge,
    required this.onPlay,
    required this.onOpenLyrics,
    required this.onOpen3d,
  });

  final Song song;
  final bool isCurrent;
  final bool isPlaying;
  final FocusNode primaryFocusNode;
  final bool Function() onLeftEdge;
  final VoidCallback onPlay;
  final VoidCallback onOpenLyrics;
  final VoidCallback onOpen3d;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(24),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            scheme.primaryContainer.withValues(alpha: 0.42),
            scheme.surfaceContainerHigh.withValues(alpha: 0.72),
            scheme.surfaceContainerLow.withValues(alpha: 0.85),
          ],
        ),
        border: Border.all(
          color: scheme.outlineVariant.withValues(alpha: 0.25),
        ),
      ),
      child: Row(
        children: [
          // Strict 1:1 album cover
          Container(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(18),
              boxShadow: [
                BoxShadow(
                  color: scheme.primary.withValues(alpha: 0.26),
                  blurRadius: 28,
                  offset: const Offset(0, 10),
                ),
              ],
            ),
            child: SongArtwork(
              url: song.thumb,
              videoId: song.videoId,
              fallbackText: song.name,
              size: 196,
              borderRadius: 18,
            ),
          ),
          const SizedBox(width: 28),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 4),
                  decoration: BoxDecoration(
                    color: scheme.primary.withValues(alpha: 0.20),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    isCurrent ? (isPlaying ? 'NOW PLAYING' : 'PAUSED') : 'FEATURED PICK',
                    style: TextStyle(
                      color: scheme.primary,
                      fontSize: 10.5,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.2,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  song.name,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: scheme.onSurface,
                    fontSize: 30,
                    fontWeight: FontWeight.w800,
                    height: 1.12,
                    letterSpacing: -0.6,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  song.artist,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: scheme.onSurfaceVariant,
                    fontSize: 17,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 22),
                Wrap(
                  spacing: 16,
                  runSpacing: 12,
                  children: [
                    TvFilledButton(
                      focusNode: primaryFocusNode,
                      autofocus: true,
                      icon: isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                      label: isPlaying ? 'Pause' : (isCurrent ? 'Resume' : 'Play now'),
                      onLeft: onLeftEdge,
                      onPressed: onPlay,
                    ),
                    TvOutlinedButton(
                      icon: Icons.lyrics_outlined,
                      label: 'Lyrics',
                      onPressed: onOpenLyrics,
                    ),
                    TvOutlinedButton(
                      icon: Icons.view_in_ar_rounded,
                      label: '3D lyrics',
                      onPressed: onOpen3d,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
