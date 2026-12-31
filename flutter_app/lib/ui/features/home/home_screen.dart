import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../../data/services/music_api_service.dart';
import '../../../domain/models/song.dart';
import '../../core/widgets/accordion_gallery.dart';
import '../../core/widgets/depth_carousel.dart';
import '../../core/widgets/expressive_motion.dart';
import '../../core/widgets/song_artwork.dart';
import '../../view_models/app_view_model.dart';
import '../../view_models/player_view_model.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.onOpenArtist});

  final void Function({required String name, String? artistId}) onOpenArtist;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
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
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      final appVm = context.read<AppViewModel>();
      final player = context.read<PlayerViewModel>();
      await appVm.loadHome();
      if (!mounted) return;
      final first = appVm.homeSections?.firstOrNull?.songs;
      if (first != null && first.isNotEmpty) {
        player.prefetchHints(first.take(3).map((s) => s.videoId));
      }
    });
  }

  void _act(PlayerViewModel player, Song song, List<Song> list) {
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
    final currentId = context.select<PlayerViewModel, String?>((p) => p.current?.videoId);
    final isPlaying = context.select<PlayerViewModel, bool>((p) => p.playing);
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final sections = appVm.homeSections;
    final animate = !appVm.settings.reduceMotion;

    // Featured 5 songs for AccordionGallery (exact logic from ValoTune web Home.tsx).
    final featured = <Song>[];
    final seen = <String>{};
    void addFeat(Song s) {
      if (s.thumb.isNotEmpty && seen.add(s.videoId) && featured.length < 5) {
        featured.add(s);
      }
    }

    if (sections != null && sections.isNotEmpty) {
      for (final s in sections[0].songs.take(3)) {
        addFeat(s);
      }
      if (sections.length > 1) {
        for (final s in sections[1].songs) {
          addFeat(s);
        }
      }
      for (final s in sections[0].songs) {
        addFeat(s);
      }
    }

    final pickIdx = (sections != null && sections.isNotEmpty)
        ? _pickIdx.clamp(0, sections.length - 1)
        : 0;
    final pickSongs = (sections != null && sections.isNotEmpty)
        ? sections[pickIdx].songs.where((s) => s.thumb.isNotEmpty).take(10).toList()
        : const <Song>[];

    return RefreshIndicator(
          onRefresh: () => appVm.loadHome(force: true),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 1240),
              child: CustomScrollView(
                slivers: [
                  // Header
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(20, 18, 20, 12),
                    sliver: SliverToBoxAdapter(
                      child: RevealItem(
                        index: 0,
                        enabled: animate,
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    appVm.username.isNotEmpty
                                        ? 'VALOTUNE · ${appVm.username.toUpperCase()}'
                                        : 'VALOTUNE · DISCOVER',
                                    style: textTheme.labelSmall?.copyWith(
                                      color: scheme.primary,
                                      fontWeight: FontWeight.w800,
                                      letterSpacing: 1.5,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    'Your music, your flow',
                                    style: textTheme.headlineMedium?.copyWith(
                                      fontWeight: FontWeight.w800,
                                      letterSpacing: -0.6,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            if (currentId != null) ...[
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                                margin: const EdgeInsets.only(right: 10),
                                decoration: BoxDecoration(
                                  color: scheme.primaryContainer.withValues(alpha: 0.65),
                                  borderRadius: BorderRadius.circular(99),
                                  border: Border.all(
                                    color: scheme.primary.withValues(alpha: 0.3),
                                  ),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    PlayingEqIndicator(
                                      playing: isPlaying,
                                      color: scheme.primary,
                                      size: 14,
                                    ),
                                    const SizedBox(width: 7),
                                    Text(
                                      isPlaying ? 'LIVE' : 'PAUSED',
                                      style: textTheme.labelSmall?.copyWith(
                                        color: scheme.onPrimaryContainer,
                                        fontWeight: FontWeight.w800,
                                        letterSpacing: 1.0,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                            FilledButton.tonalIcon(
                              onPressed: () => appVm.loadHome(force: true),
                              icon: const Icon(Icons.refresh_rounded, size: 18),
                              label: const Text('Refresh'),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),

                  if (appVm.homeError != null && (sections == null || sections.isEmpty))
                    SliverFillRemaining(
                      hasScrollBody: false,
                      child: Center(
                        child: Padding(
                          padding: const EdgeInsets.all(28),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              CookieShape(
                                size: 96,
                                color: scheme.secondaryContainer,
                                child: Icon(
                                  Icons.cloud_off_rounded,
                                  size: 42,
                                  color: scheme.onSecondaryContainer,
                                ),
                              ),
                              const SizedBox(height: 18),
                              Text(
                                'Music is taking a moment.',
                                style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                appVm.homeError!,
                                textAlign: TextAlign.center,
                                style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
                              ),
                              const SizedBox(height: 18),
                              FilledButton.icon(
                                onPressed: () => appVm.loadHome(force: true),
                                icon: const Icon(Icons.refresh_rounded),
                                label: const Text('Retry'),
                              ),
                            ],
                          ),
                        ),
                      ),
                    )
                  else if (appVm.homeLoading && sections == null)
                    SliverPadding(
                      padding: const EdgeInsets.fromLTRB(20, 4, 20, 20),
                      sliver: SliverToBoxAdapter(
                        child: Column(
                          children: [
                            // Shimmer hero skeleton (never a grey music-note mock poster)
                            _HeroSkeleton(height: 310, scheme: scheme),
                            const SizedBox(height: 28),
                            SizedBox(
                              height: 240,
                              child: Center(child: CircularProgressIndicator(color: scheme.primary)),
                            ),
                          ],
                        ),
                      ),
                    )
                  else ...[
                    // 0. Artwork-tinted featured Hero card with crisp background contrast
                    if (featured.isNotEmpty)
                      SliverPadding(
                        padding: const EdgeInsets.fromLTRB(20, 4, 20, 14),
                        sliver: SliverToBoxAdapter(
                          child: Builder(builder: (context) {
                            final lead = featured.first;
                            final isLeadActive = currentId == lead.videoId;
                            return RevealItem(
                              index: 1,
                              enabled: animate,
                              child: Material(
                                color: scheme.surfaceContainerHigh,
                                borderRadius: BorderRadius.circular(28),
                                clipBehavior: Clip.antiAlias,
                                elevation: 0,
                                child: InkWell(
                                  onTap: () => _act(player, lead, featured),
                                  child: Container(
                                    height: 186,
                                    decoration: BoxDecoration(
                                      borderRadius: BorderRadius.circular(28),
                                      border: Border.all(
                                        color: scheme.outlineVariant.withValues(alpha: 0.45),
                                      ),
                                    ),
                                    child: Stack(
                                      fit: StackFit.expand,
                                      children: [
                                        SongArtwork(
                                          url: lead.thumb,
                                          size: 480,
                                        ),
                                        DecoratedBox(
                                          decoration: BoxDecoration(
                                            gradient: LinearGradient(
                                              begin: Alignment.centerLeft,
                                              end: Alignment.centerRight,
                                              colors: [
                                                Color.lerp(Colors.black, scheme.primaryContainer, 0.28)!
                                                    .withValues(alpha: 0.92),
                                                Color.lerp(Colors.black, scheme.primaryContainer, 0.22)!
                                                    .withValues(alpha: 0.68),
                                                Colors.black.withValues(alpha: 0.24),
                                              ],
                                            ),
                                          ),
                                        ),
                                        Padding(
                                          padding: const EdgeInsets.all(20),
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            mainAxisAlignment: MainAxisAlignment.center,
                                            children: [
                                              Text(
                                                isLeadActive && isPlaying ? 'NOW PLAYING' : 'FEATURED PICK',
                                                style: textTheme.labelSmall?.copyWith(
                                                  color: Colors.white70,
                                                  fontWeight: FontWeight.w800,
                                                  letterSpacing: 1.4,
                                                ),
                                              ),
                                              const SizedBox(height: 6),
                                              Text(
                                                lead.name,
                                                maxLines: 2,
                                                overflow: TextOverflow.ellipsis,
                                                style: textTheme.headlineSmall?.copyWith(
                                                  color: Colors.white,
                                                  fontWeight: FontWeight.w800,
                                                  height: 1.12,
                                                ),
                                              ),
                                              const SizedBox(height: 4),
                                              Text(
                                                lead.artist,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: textTheme.bodyMedium?.copyWith(color: Colors.white70),
                                              ),
                                              const SizedBox(height: 12),
                                              FilledButton.icon(
                                                style: FilledButton.styleFrom(
                                                  backgroundColor: scheme.primary,
                                                  foregroundColor: scheme.onPrimary,
                                                  padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
                                                ),
                                                onPressed: () => _act(player, lead, featured),
                                                icon: Icon(
                                                  isLeadActive && isPlaying
                                                      ? Icons.pause_rounded
                                                      : Icons.play_arrow_rounded,
                                                  size: 20,
                                                ),
                                                label: Text(isLeadActive && isPlaying ? 'Pause' : 'Play now'),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            );
                          }),
                        ),
                      ),

                    // 1. ValoTune Web AccordionGallery hero carousel
                    if (featured.length >= 3)
                      SliverPadding(
                        padding: const EdgeInsets.fromLTRB(20, 2, 20, 12),
                        sliver: SliverToBoxAdapter(
                          child: RevealItem(
                            index: 2,
                            enabled: animate,
                            child: AccordionGallery(
                              songs: featured,
                              currentId: currentId,
                              isPlaying: isPlaying,
                              height: 300,
                              radius: 30,
                              onSelect: (song) => _act(player, song, featured),
                            ),
                          ),
                        ),
                      ),

                    // 2. ValoTune Web Songs Picker + DepthCarousel
                    if (sections != null && sections.isNotEmpty) ...[
                      SliverPadding(
                        padding: const EdgeInsets.fromLTRB(20, 18, 20, 8),
                        sliver: SliverToBoxAdapter(
                          child: RevealItem(
                            index: 2,
                            enabled: animate,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            'PICK A SOUND',
                                            style: textTheme.labelSmall?.copyWith(
                                              color: scheme.primary,
                                              fontWeight: FontWeight.w800,
                                              letterSpacing: 1.4,
                                            ),
                                          ),
                                          Text(
                                            'Songs picker',
                                            style: textTheme.titleLarge?.copyWith(
                                              fontWeight: FontWeight.w800,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    Text(
                                      'Drag to browse · tap center to play',
                                      style: textTheme.bodySmall?.copyWith(
                                        color: scheme.onSurfaceVariant,
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 10),
                                SingleChildScrollView(
                                  scrollDirection: Axis.horizontal,
                                  child: Row(
                                    children: List.generate(sections.length, (i) {
                                      final selected = i == pickIdx;
                                      return Padding(
                                        padding: const EdgeInsets.only(right: 8),
                                        child: AnimatedContainer(
                                          duration: const Duration(milliseconds: 220),
                                          curve: Curves.easeOutCubic,
                                          child: ChoiceChip(
                                            label: Text(sections[i].title),
                                            selected: selected,
                                            shape: RoundedRectangleBorder(
                                              borderRadius: BorderRadius.circular(selected ? 99 : 10),
                                            ),
                                            onSelected: (_) => setState(() => _pickIdx = i),
                                          ),
                                        ),
                                      );
                                    }),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                      if (pickSongs.length >= 3)
                        SliverToBoxAdapter(
                          child: RevealItem(
                            index: 3,
                            enabled: animate,
                            child: DepthCarousel(
                              key: ValueKey('picker-$pickIdx'),
                              songs: pickSongs,
                              currentId: currentId,
                              autoplay: animate,
                              cardHeight: 330,
                              onSelect: (s) => _act(player, s, pickSongs),
                            ),
                          ),
                        ),
                    ],

                    // 3. Recently played shelf (DepthCarousel)
                    if (appVm.settings.showRecentlyPlayed && appVm.recent.isNotEmpty) ...[
                      _sectionHeader(context, 'HISTORY', 'Recently played', '${appVm.recent.length} tracks'),
                      SliverToBoxAdapter(
                        child: appVm.recent.length >= 3
                            ? DepthCarousel(
                                songs: appVm.recent.take(12).toList(),
                                currentId: currentId,
                                autoplay: false,
                                cardHeight: 280,
                                onSelect: (s) => _act(player, s, appVm.recent),
                              )
                            : _CompactRowShelf(
                                songs: appVm.recent,
                                currentId: currentId,
                                onTap: (s) => _act(player, s, appVm.recent),
                                onArtistTap: (s) => widget.onOpenArtist(name: s.artist, artistId: s.artistId),
                              ),
                      ),
                    ],

                    // 4. Curated recommendation shelves (each uses DepthCarousel just like ValoTune web!)
                    if (appVm.settings.showHomeShelves && sections != null)
                      for (var idx = 0; idx < sections.length; idx++) ...[
                        _sectionHeader(
                          context,
                          'CURATED FOR YOU',
                          sections[idx].title,
                          '${sections[idx].songs.length} tracks · swipe to browse',
                        ),
                        SliverToBoxAdapter(
                          child: RevealItem(
                            index: 4 + idx,
                            enabled: animate,
                            child: sections[idx].songs.length >= 3
                                ? DepthCarousel(
                                    songs: sections[idx].songs,
                                    currentId: currentId,
                                    autoplay: animate,
                                    autoplayDelay: Duration(milliseconds: 4200 + idx * 500),
                                    cardHeight: 290,
                                    spread: 225,
                                    onSelect: (s) => _act(player, s, sections[idx].songs),
                                  )
                                : _CompactRowShelf(
                                    songs: sections[idx].songs,
                                    currentId: currentId,
                                    onTap: (s) => _act(player, s, sections[idx].songs),
                                    onArtistTap: (s) => widget.onOpenArtist(name: s.artist, artistId: s.artistId),
                                  ),
                          ),
                        ),
                      ],

                    // 5. Explore by mood grid
                    if (appVm.settings.showGenres) ...[
                      _sectionHeader(context, 'FOLLOW THE FEELING', 'Explore by mood', ''),
                      SliverPadding(
                        padding: const EdgeInsets.fromLTRB(20, 8, 20, 128),
                        sliver: SliverGrid(
                          delegate: SliverChildBuilderDelegate(
                            (context, i) {
                              final mood = kMoodGenres[i];
                              final accent = _moodAccents[i % _moodAccents.length];
                              return RevealItem(
                                index: i,
                                enabled: animate,
                                child: ExpressiveBounce(
                                  borderRadius: 18,
                                  onTap: () => appVm.exploreMood('$mood songs'),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 14),
                                    decoration: BoxDecoration(
                                      borderRadius: BorderRadius.circular(18),
                                      border: Border.all(
                                        color: scheme.outlineVariant.withValues(alpha: 0.45),
                                      ),
                                      gradient: LinearGradient(
                                        begin: Alignment.topLeft,
                                        end: Alignment.bottomRight,
                                        colors: [
                                          Color.lerp(scheme.surfaceContainer, accent, 0.22)!,
                                          scheme.surfaceContainer,
                                        ],
                                      ),
                                    ),
                                    child: Row(
                                      children: [
                                        Container(
                                          width: 36,
                                          height: 36,
                                          decoration: BoxDecoration(
                                            color: accent.withValues(alpha: 0.22),
                                            borderRadius: BorderRadius.circular(11),
                                          ),
                                          child: Icon(
                                            _moodIcons[i % _moodIcons.length],
                                            color: accent,
                                            size: 19,
                                          ),
                                        ),
                                        const SizedBox(width: 12),
                                        Expanded(
                                          child: Text(
                                            mood,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: textTheme.titleSmall?.copyWith(
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                        ),
                                        Icon(
                                          Icons.north_east_rounded,
                                          size: 16,
                                          color: scheme.onSurfaceVariant,
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              );
                            },
                            childCount: kMoodGenres.length,
                          ),
                          gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                            maxCrossAxisExtent: 250,
                            mainAxisExtent: 68,
                            crossAxisSpacing: 10,
                            mainAxisSpacing: 10,
                          ),
                        ),
                      ),
                    ] else
                      const SliverPadding(padding: EdgeInsets.only(bottom: 128)),
                  ],
                ],
              ),
            ),
          ),
        );
  }

  SliverPadding _sectionHeader(BuildContext context, String eyebrow, String title, String meta) {
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(20, 26, 20, 8),
      sliver: SliverToBoxAdapter(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    eyebrow,
                    style: textTheme.labelSmall?.copyWith(
                      color: scheme.primary,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.4,
                    ),
                  ),
                  Text(title, style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                ],
              ),
            ),
            if (meta.isNotEmpty)
              Text(meta, style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
          ],
        ),
      ),
    );
  }
}

class _HeroSkeleton extends StatefulWidget {
  const _HeroSkeleton({required this.height, required this.scheme});
  final double height;
  final ColorScheme scheme;

  @override
  State<_HeroSkeleton> createState() => _HeroSkeletonState();
}

class _HeroSkeletonState extends State<_HeroSkeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200))
      ..repeat();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.scheme;
    return AnimatedBuilder(
      animation: _ctrl,
      builder: (context, _) {
        final t = _ctrl.value;
        return Row(
          children: List.generate(5, (i) {
            final isCenter = i == 2;
            return Expanded(
              flex: isCenter ? 5 : 1,
              child: Container(
                height: widget.height,
                margin: EdgeInsets.only(right: i < 4 ? 9 : 0),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(34),
                  gradient: LinearGradient(
                    begin: Alignment(-1.4 + t * 2.8, 0),
                    end: Alignment(-0.2 + t * 2.8, 0),
                    colors: [
                      s.surfaceContainer,
                      s.surfaceContainerHigh,
                      s.surfaceContainer,
                    ],
                  ),
                ),
              ),
            );
          }),
        );
      },
    );
  }
}

class _CompactRowShelf extends StatelessWidget {
  const _CompactRowShelf({
    required this.songs,
    required this.currentId,
    required this.onTap,
    required this.onArtistTap,
  });

  final List<Song> songs;
  final String? currentId;
  final ValueChanged<Song> onTap;
  final ValueChanged<Song> onArtistTap;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 210,
      child: ListView.separated(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 6),
        scrollDirection: Axis.horizontal,
        itemCount: songs.length,
        separatorBuilder: (_, _) => const SizedBox(width: 14),
        itemBuilder: (context, i) {
          final song = songs[i];
          return ExpressiveBounce(
            borderRadius: 18,
            onTap: () => onTap(song),
            child: SizedBox(
              width: 152,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SongArtwork(
                    url: song.thumb,
                    videoId: song.videoId,
                    fallbackText: song.name,
                    size: 148,
                    borderRadius: 18,
                  ),
                  const SizedBox(height: 8),
                  Text(song.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
                  GestureDetector(
                    onTap: () => onArtistTap(song),
                    child: Text(song.artist, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.bodySmall),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}


