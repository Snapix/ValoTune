import 'dart:math' as math;
import 'dart:ui';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../../domain/models/lyrics.dart';
import '../../../domain/models/song.dart';
import '../../core/widgets/expressive_motion.dart';
import '../../core/widgets/song_artwork.dart';
import '../../core/widgets/song_tile.dart';
import '../../core/widgets/transport_controls.dart';
import '../../core/widgets/wavy_scrubber.dart';
import '../../view_models/app_view_model.dart';
import '../../view_models/player_view_model.dart';
import 'kinetic_lyrics_3d.dart';
import 'lyrics_panel.dart';
import 'whiteboard_lyrics_3d.dart';

/// ArchiveTune V11-inspired fullscreen player:
/// - Smoothly animated album-art tonal gradient background
/// - Rotating organic scalloped ambient halo behind artwork while playing
/// - Artwork scales + morphs corner radius on play/pause & supports horizontal swipe skip
/// - Wavy Expressive seek bar (`WavyScrubber`)
/// - Expanding morphing transport buttons (`AnimatedTransportGroup` — no Slingshot or cluttered sliders!)
/// - Accent-colored floating pill toolbar (Queue, Lyrics, Heart-pop Like, Playlist, Sleep Timer, Share, Mute)
/// - Wide Desktop split layout with synced lyrics on the right + dedicated 3D Kinetic Lyrics tab!
class FullscreenPlayerScreen extends StatefulWidget {
  const FullscreenPlayerScreen({
    super.key,
    this.initialView = 'player',
    this.onOpenArtist,
  });

  final String initialView;
  final void Function({required String name, String? artistId})? onOpenArtist;

  @override
  State<FullscreenPlayerScreen> createState() => _FullscreenPlayerScreenState();
}

class _FullscreenPlayerScreenState extends State<FullscreenPlayerScreen>
    with SingleTickerProviderStateMixin {
  late String _view;
  late final AnimationController _haloSpin;
  LyricsRecord? _lyrics;
  bool _lyricsLoading = false;
  bool _lyricsError = false;
  String _lyricsStatus = 'Grabbing lyrics…';
  String _loadedSongKey = '';
  String _loadedVideoId = '';
  double _artDragX = 0;

  @override
  void initState() {
    super.initState();
    _view = widget.initialView;
    _haloSpin = AnimationController(vsync: this, duration: const Duration(seconds: 28));
  }

  @override
  void dispose() {
    _haloSpin.dispose();
    super.dispose();
  }

  Future<void> _loadLyrics(
    Song song,
    AppViewModel appVm, {
    bool bypassCache = false,
    bool deepSearch = false,
  }) async {
    final key = '${song.videoId}:${appVm.settings.lyricsProvider}';
    if (!bypassCache && key == _loadedSongKey && (_lyrics != null || _lyricsLoading)) return;
    final videoChanged = song.videoId != _loadedVideoId;
    _loadedSongKey = key;
    _loadedVideoId = song.videoId;
    setState(() {
      if (videoChanged) _lyrics = null;
      _lyricsLoading = true;
      _lyricsError = false;
      _lyricsStatus = deepSearch ? 'Running deeper lyrics search…' : 'Grabbing lyrics…';
    });
    try {
      final rec = await appVm.lyricsService.fetchLyrics(
        song,
        provider: appVm.settings.lyricsProvider,
        bypassCache: bypassCache,
        deepSearch: deepSearch,
        onStatus: (status) {
          if (!mounted || _loadedSongKey != key) return;
          setState(() => _lyricsStatus = status);
        },
        onUpgrade: (upgraded) {
          if (!mounted || _loadedSongKey != key) return;
          setState(() {
            _lyrics = upgraded;
            _lyricsError = false;
            _lyricsStatus = 'Matched from ${upgraded.source}.';
          });
        },
      );
      if (!mounted || _loadedSongKey != key) return;
      setState(() {
        _lyrics = rec ?? _lyrics;
        _lyricsLoading = false;
        _lyricsError = false;
        if (_lyrics == null && _lyricsStatus.isEmpty) {
          _lyricsStatus = 'No lyrics found for this track.';
        }
      });
    } catch (_) {
      if (!mounted || _loadedSongKey != key) return;
      setState(() {
        _lyricsLoading = false;
        _lyricsError = _lyrics == null;
        if (_lyrics == null) {
          _lyricsStatus = 'Could not reach lyrics providers.';
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final player = context.read<PlayerViewModel>();
    final song = context.select<PlayerViewModel, Song?>((p) => p.current);
    final isPlaying = context.select<PlayerViewModel, bool>((p) => p.playing);
    final isLoading = context.select<PlayerViewModel, bool>((p) => p.loading);
    final queueCount = context.select<PlayerViewModel, int>((p) => p.queue.length);
    final appVm = context.watch<AppViewModel>();

    if (isPlaying && !appVm.settings.reduceMotion) {
      if (!_haloSpin.isAnimating) _haloSpin.repeat();
    } else if (_haloSpin.isAnimating) {
      _haloSpin.stop();
    }

    if (song == null) {
      return Scaffold(
        appBar: AppBar(),
        body: const Center(child: Text('No track playing.')),
      );
    }

    final baseScheme = Theme.of(context).colorScheme;
    final artScheme = appVm.playerArtScheme;
    final scheme = (artScheme != null && artScheme.brightness == baseScheme.brightness)
        ? artScheme
        : baseScheme;

    final wantKey = '${song.videoId}:${appVm.settings.lyricsProvider}';
    if (wantKey != _loadedSongKey) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        _loadLyrics(song, appVm);
        appVm.extractPlayerPalette(song.thumb, baseScheme.brightness);
      });
    }

    if (_view == 'lyrics3d') {
      final isBoard = appVm.settings.kl3dSpaceMode == 'board';
      return Scaffold(
        body: ValueListenableBuilder<Duration>(
          valueListenable: player.positionNotifier,
          builder: (context, pos, _) {
            void switchMode(String mode) {
              appVm.updateSettings(appVm.settings.copyWith(kl3dSpaceMode: mode));
            }
            return AnimatedSwitcher(
              duration: Duration(milliseconds: appVm.settings.reduceMotion ? 0 : 320),
              child: isBoard
                  ? WhiteboardLyrics3D(
                      key: const ValueKey('mode-board'),
                      song: song,
                      record: _lyrics,
                      currentSeconds: pos.inMilliseconds / 1000.0,
                      durationSeconds: player.duration.inMilliseconds / 1000.0,
                      isPlaying: isPlaying,
                      settings: appVm.settings,
                      onTogglePlay: player.togglePlay,
                      onPrev: player.previous,
                      onNext: player.next,
                      onSeek: (sec) => player.seek(Duration(milliseconds: (sec * 1000).round())),
                      onBack: () => setState(() => _view = 'player'),
                      onSwitchMode: switchMode,
                      scheme: scheme,
                    )
                  : KineticLyrics3D(
                      key: const ValueKey('mode-hollow'),
                      song: song,
                      record: _lyrics,
                      currentSeconds: pos.inMilliseconds / 1000.0,
                      durationSeconds: player.duration.inMilliseconds / 1000.0,
                      isPlaying: isPlaying,
                      settings: appVm.settings,
                      onTogglePlay: player.togglePlay,
                      onPrev: player.previous,
                      onNext: player.next,
                      onSeek: (sec) => player.seek(Duration(milliseconds: (sec * 1000).round())),
                      onBack: () => setState(() => _view = 'player'),
                      onSwitchMode: switchMode,
                      scheme: scheme,
                    ),
            );
          },
        ),
      );
    }

    final isWide = MediaQuery.sizeOf(context).width >= 900;
    final isLiked = appVm.likedIds.contains(song.videoId);
    final isInPlaylist = appVm.playlists.any((p) => p.songs.any((s) => s.videoId == song.videoId));
    final glowFactor = appVm.settings.glowFactor;

    return Scaffold(
      backgroundColor: scheme.surfaceContainerLowest,
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Single-layer blurred album art backdrop (always visible, gently breathes when playing).
          if (song.thumb.isNotEmpty && !appVm.settings.amoledBlack)
            RepaintBoundary(
              child: AnimatedBuilder(
                animation: _haloSpin,
                builder: (context, child) {
                  final angle = _haloSpin.value * math.pi * 2;
                  final scale = 1.20 + (isPlaying ? 0.04 * math.sin(angle) : 0.0);
                  final dx = isPlaying ? math.sin(angle * 0.7) * 14.0 : 0.0;
                  final dy = isPlaying ? math.cos(angle * 0.5) * 12.0 : 0.0;
                  return Transform.translate(
                    offset: Offset(dx, dy),
                    child: Transform.scale(scale: scale, child: child),
                  );
                },
                child: ImageFiltered(
                  imageFilter: ImageFilter.blur(sigmaX: 44, sigmaY: 44),
                  child: Opacity(
                    opacity: (0.44 * glowFactor).clamp(0.18, 0.60),
                    child: AnimatedSwitcher(
                      duration: const Duration(milliseconds: 450),
                      child: Image.network(
                        song.thumb,
                        key: ValueKey(song.thumb),
                        fit: BoxFit.cover,
                        errorBuilder: (_, _, _) => const SizedBox.shrink(),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          AnimatedContainer(
            duration: const Duration(milliseconds: 520),
            curve: Curves.easeOutCubic,
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  Color.lerp(scheme.surfaceContainerLowest, scheme.primaryContainer, (0.36 * glowFactor).clamp(0.10, 0.52))!
                      .withValues(alpha: song.thumb.isNotEmpty && !appVm.settings.amoledBlack ? 0.58 : 1.0),
                  Color.lerp(scheme.surfaceContainerLowest, scheme.secondaryContainer, (0.22 * glowFactor).clamp(0.06, 0.34))!
                      .withValues(alpha: song.thumb.isNotEmpty && !appVm.settings.amoledBlack ? 0.70 : 1.0),
                  scheme.surfaceContainerLowest.withValues(alpha: song.thumb.isNotEmpty && !appVm.settings.amoledBlack ? 0.90 : 1.0),
                ],
              ),
            ),
            child: SafeArea(
              child: Column(
                children: [
              // Header with 4-tab view switcher: Player | Lyrics | 3D | Queue
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                child: Row(
                  children: [
                    IconButton.filledTonal(
                      tooltip: 'Minimize player',
                      style: IconButton.styleFrom(
                        backgroundColor: scheme.surfaceContainerHigh.withValues(alpha: 0.65),
                        foregroundColor: scheme.onSurface,
                      ),
                      icon: const Icon(Icons.keyboard_arrow_down_rounded, size: 26),
                      onPressed: () => Navigator.of(context).pop(),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Center(
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          child: _PlayerTabBar(
                            selected: _view,
                            queueCount: queueCount,
                            scheme: scheme,
                            onChanged: (v) {
                              setState(() => _view = v);
                              if ((v == 'lyrics' || v == 'lyrics3d') && _lyrics == null && !_lyricsLoading) {
                                _loadLyrics(song, appVm);
                              }
                            },
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton.filledTonal(
                      tooltip: 'Share track',
                      style: IconButton.styleFrom(
                        backgroundColor: scheme.surfaceContainerHigh.withValues(alpha: 0.65),
                        foregroundColor: scheme.onSurface,
                      ),
                      icon: const Icon(Icons.share_outlined, size: 20),
                      onPressed: () => SharePlus.instance.share(
                        ShareParams(
                          text: '${song.name} — ${song.artist}\nhttps://music.youtube.com/watch?v=${song.videoId}',
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              Expanded(
                child: isWide
                    ? Row(
                        children: [
                          Expanded(
                            flex: 5,
                            child: _buildPlayerColumn(context, player, appVm, song, scheme, isLiked, isInPlaylist, isPlaying, isLoading),
                          ),
                          Expanded(
                            flex: 5,
                            child: Padding(
                              padding: const EdgeInsets.fromLTRB(4, 4, 24, 16),
                              child: AnimatedSwitcher(
                                duration: Duration(milliseconds: appVm.settings.reduceMotion ? 0 : 260),
                                transitionBuilder: (child, anim) => FadeTransition(
                                  opacity: anim,
                                  child: SlideTransition(
                                    position: Tween(begin: const Offset(0.03, 0), end: Offset.zero).animate(anim),
                                    child: child,
                                  ),
                                ),
                                child: _view == 'queue'
                                    ? _buildQueueTab(context, player, appVm, scheme, isPlaying)
                                    : ValueListenableBuilder<Duration>(
                                        valueListenable: player.positionNotifier,
                                        builder: (context, pos, _) => LyricsPanel(
                                          key: const ValueKey('wide-lyrics'),
                                          record: _lyrics,
                                          loading: _lyricsLoading,
                                          error: _lyricsError,
                                          statusText: _lyricsStatus,
                                          currentSeconds: pos.inMilliseconds / 1000.0,
                                          isPlaying: isPlaying,
                                          syncOffsetMs: appVm.settings.lyricsSyncOffset,
                                          autoScroll: appVm.settings.lyricsAutoScroll,
                                          fontSize: appVm.settings.lyricsFontSize,
                                          alignment: appVm.settings.lyricsAlignment,
                                          reduceMotion: appVm.settings.reduceMotion,
                                          wordSyncEnabled: appVm.settings.lyricsWordSync,
                                          blurEnabled: appVm.settings.lyricsBlurEnabled,
                                          onSeek: (sec) => player.seek(Duration(milliseconds: (sec * 1000).round())),
                                          onRetry: () => _loadLyrics(song, appVm, bypassCache: true, deepSearch: true),
                                          scheme: scheme,
                                        ),
                                      ),
                              ),
                            ),
                          ),
                        ],
                      )
                    : AnimatedSwitcher(
                        duration: Duration(milliseconds: appVm.settings.reduceMotion ? 0 : 280),
                        switchInCurve: Curves.easeOutCubic,
                        switchOutCurve: Curves.easeInCubic,
                        transitionBuilder: (child, anim) => FadeTransition(
                          opacity: anim,
                          child: SlideTransition(
                            position: Tween(begin: const Offset(0, 0.035), end: Offset.zero).animate(anim),
                            child: child,
                          ),
                        ),
                        child: _view == 'lyrics'
                            ? ValueListenableBuilder<Duration>(
                                valueListenable: player.positionNotifier,
                                builder: (context, pos, _) => LyricsPanel(
                                  key: const ValueKey('lyrics'),
                                  record: _lyrics,
                                  loading: _lyricsLoading,
                                  error: _lyricsError,
                                  statusText: _lyricsStatus,
                                  currentSeconds: pos.inMilliseconds / 1000.0,
                                  isPlaying: isPlaying,
                                  syncOffsetMs: appVm.settings.lyricsSyncOffset,
                                  autoScroll: appVm.settings.lyricsAutoScroll,
                                  fontSize: appVm.settings.lyricsFontSize,
                                  alignment: appVm.settings.lyricsAlignment,
                                  reduceMotion: appVm.settings.reduceMotion,
                                  wordSyncEnabled: appVm.settings.lyricsWordSync,
                                  blurEnabled: appVm.settings.lyricsBlurEnabled,
                                  onSeek: (sec) => player.seek(Duration(milliseconds: (sec * 1000).round())),
                                  onRetry: () => _loadLyrics(song, appVm, bypassCache: true, deepSearch: true),
                                  scheme: scheme,
                                ),
                              )
                            : _view == 'queue'
                                ? _buildQueueTab(context, player, appVm, scheme, isPlaying)
                                : _buildPlayerColumn(context, player, appVm, song, scheme, isLiked, isInPlaylist, isPlaying, isLoading),
                      ),
              ),
            ],
          ),
        ),
      ),
        ],
      ),
    );
  }

  Widget _buildPlayerColumn(
    BuildContext context,
    PlayerViewModel player,
    AppViewModel appVm,
    Song song,
    ColorScheme scheme,
    bool isLiked,
    bool isInPlaylist,
    bool isPlaying,
    bool isLoading,
  ) {
    final textTheme = Theme.of(context).textTheme;
    final glowFactor = appVm.settings.glowFactor;

    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 10),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Column(
            children: [
              // Ambient glowing aura + rotating Cookie12 halo + swipeable morphing art card
              SizedBox(
                width: 340,
                height: 340,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    AnimatedContainer(
                      duration: const Duration(milliseconds: 600),
                      curve: Curves.easeOutCubic,
                      width: isPlaying ? 326 : 302,
                      height: isPlaying ? 326 : 302,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        boxShadow: [
                          BoxShadow(
                            color: scheme.primary.withValues(
                              alpha: ((isPlaying ? 0.24 : 0.19) * glowFactor).clamp(0.0, 0.34),
                            ),
                            blurRadius: isPlaying ? 34 : 28,
                            spreadRadius: isPlaying ? 10 : 6,
                          ),
                          BoxShadow(
                            color: scheme.tertiary.withValues(
                              alpha: ((isPlaying ? 0.12 : 0.08) * glowFactor).clamp(0.0, 0.18),
                            ),
                            blurRadius: 28,
                          ),
                        ],
                      ),
                    ),
                    AnimatedBuilder(
                      animation: _haloSpin,
                      builder: (context, _) {
                        return AnimatedScale(
                          scale: isPlaying ? 1.0 : 0.84,
                          duration: const Duration(milliseconds: 520),
                          curve: Curves.easeOutCubic,
                          child: Transform.rotate(
                            angle: _haloSpin.value * math.pi * 2,
                            child: CookieShape(
                              size: 332,
                              lobes: 12,
                              depth: 0.055,
                              color: scheme.secondaryContainer.withValues(alpha: 0.55),
                            ),
                          ),
                        );
                      },
                    ),
                    GestureDetector(
                      onTap: player.togglePlay,
                      onHorizontalDragUpdate: (d) {
                        setState(() => _artDragX = (_artDragX + d.delta.dx).clamp(-120.0, 120.0));
                      },
                      onHorizontalDragEnd: (_) {
                        if (_artDragX < -58) {
                          player.next();
                        } else if (_artDragX > 58) {
                          player.previous();
                        }
                        setState(() => _artDragX = 0);
                      },
                      onHorizontalDragCancel: () => setState(() => _artDragX = 0),
                      child: AnimatedScale(
                        scale: isPlaying ? 1.0 : 0.90,
                        duration: const Duration(milliseconds: 380),
                        curve: Curves.easeOutBack,
                        child: AnimatedContainer(
                          duration: _artDragX == 0 ? const Duration(milliseconds: 320) : Duration.zero,
                          curve: Curves.easeOutBack,
                          transform: Matrix4.identity()
                            ..translateByDouble(_artDragX, 0, 0, 1)
                            ..rotateZ(_artDragX * 0.0008),
                          transformAlignment: Alignment.center,
                          width: 280,
                          height: 280,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(isPlaying ? 32 : 58),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.4),
                                blurRadius: 34,
                                offset: const Offset(0, 18),
                              ),
                            ],
                          ),
                          child: AnimatedSwitcher(
                            duration: const Duration(milliseconds: 340),
                            transitionBuilder: (child, anim) => FadeTransition(
                              opacity: anim,
                              child: ScaleTransition(
                                scale: Tween(begin: 0.94, end: 1.0).animate(anim),
                                child: child,
                              ),
                            ),
                            child: SongArtwork(
                              key: ValueKey(song.videoId),
                              url: hiResThumb(song.thumb, size: 800),
                              videoId: song.videoId,
                              fallbackText: song.name,
                              size: 280,
                              borderRadius: isPlaying ? 32 : 58,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              AnimatedSwitcher(
                duration: const Duration(milliseconds: 300),
                child: Column(
                  key: ValueKey('meta-${song.videoId}'),
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Align(
                      alignment: Alignment.centerLeft,
                      child: Text(
                        song.name,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: textTheme.headlineSmall?.copyWith(
                          fontWeight: FontWeight.w800,
                          color: scheme.onSurface,
                        ),
                      ),
                    ),
                    const SizedBox(height: 4),
                    InkWell(
                      onTap: widget.onOpenArtist == null
                          ? null
                          : () {
                              Navigator.of(context).pop();
                              widget.onOpenArtist!(name: song.artist, artistId: song.artistId);
                            },
                      child: Text(
                        song.artist,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: textTheme.titleMedium?.copyWith(
                          color: scheme.primary,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 18),

              ValueListenableBuilder<Duration>(
                valueListenable: player.positionNotifier,
                builder: (context, pos, _) {
                  final posSec = pos.inMilliseconds / 1000.0;
                  final durSec = player.duration.inMilliseconds / 1000.0;
                  return Column(
                    children: [
                      WavyScrubber(
                        value: posSec,
                        max: durSec > 0 ? durSec : 1,
                        isPlaying: isPlaying,
                        activeColor: scheme.primary,
                        inactiveColor: scheme.onSurface.withValues(alpha: 0.18),
                        onSeek: (sec) => player.seek(Duration(milliseconds: (sec * 1000).round())),
                      ),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            formatDuration(posSec),
                            style: textTheme.labelMedium?.copyWith(
                              color: scheme.onSurface.withValues(alpha: 0.8),
                              fontWeight: FontWeight.w700,
                              fontFeatures: const [FontFeature.tabularFigures()],
                            ),
                          ),
                          Text(
                            durSec > 0 ? formatDuration(durSec) : '--:--',
                            style: textTheme.labelMedium?.copyWith(
                              color: scheme.onSurface.withValues(alpha: 0.8),
                              fontWeight: FontWeight.w700,
                              fontFeatures: const [FontFeature.tabularFigures()],
                            ),
                          ),
                        ],
                      ),
                    ],
                  );
                },
              ),
              const SizedBox(height: 20),

              AnimatedTransportGroup(
                isPlaying: isPlaying,
                isLoading: isLoading,
                onPrev: player.previous,
                onPlayPause: player.togglePlay,
                onNext: player.next,
                scheme: scheme,
                height: 78,
              ),
              const SizedBox(height: 22),

              // ArchiveTune HorizontalFloatingToolbar accent pill
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: scheme.primary,
                  borderRadius: BorderRadius.circular(99),
                  boxShadow: [
                    BoxShadow(
                      color: scheme.primary.withValues(alpha: 0.28),
                      blurRadius: 18,
                      offset: const Offset(0, 8),
                    ),
                  ],
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      tooltip: 'Shuffle',
                      icon: Icon(
                        Icons.shuffle_rounded,
                        color: player.shuffled
                            ? scheme.onPrimary
                            : scheme.onPrimary.withValues(alpha: 0.58),
                      ),
                      onPressed: player.toggleShuffle,
                    ),
                    IconButton(
                      tooltip: 'Repeat one',
                      icon: Icon(
                        player.repeatOne ? Icons.repeat_one_rounded : Icons.repeat_rounded,
                        color: player.repeatOne
                            ? scheme.onPrimary
                            : scheme.onPrimary.withValues(alpha: 0.58),
                      ),
                      onPressed: player.toggleRepeat,
                    ),
                    IconButton(
                      tooltip: isLiked ? 'Unlike' : 'Like',
                      style: isLiked
                          ? IconButton.styleFrom(
                              backgroundColor: scheme.onPrimary,
                              foregroundColor: scheme.primary,
                            )
                          : null,
                      icon: AnimatedSwitcher(
                        duration: const Duration(milliseconds: 220),
                        transitionBuilder: (child, anim) => ScaleTransition(scale: anim, child: child),
                        child: Icon(
                          isLiked ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                          key: ValueKey(isLiked),
                          color: isLiked ? scheme.primary : scheme.onPrimary,
                        ),
                      ),
                      onPressed: () => appVm.toggleLike(song),
                    ),
                    IconButton(
                      tooltip: 'Add to playlist',
                      icon: Icon(
                        isInPlaylist ? Icons.playlist_add_check_rounded : Icons.playlist_add_rounded,
                        color: scheme.onPrimary,
                      ),
                      onPressed: () => _showPlaylistPicker(context, appVm, song),
                    ),
                    IconButton(
                      tooltip: 'Sleep timer',
                      style: appVm.settings.sleepTimer != 'off'
                          ? IconButton.styleFrom(
                              backgroundColor: scheme.onPrimary,
                              foregroundColor: scheme.primary,
                            )
                          : null,
                      icon: Icon(
                        Icons.bedtime_outlined,
                        color: appVm.settings.sleepTimer != 'off'
                            ? scheme.primary
                            : scheme.onPrimary,
                      ),
                      onPressed: () => _showSleepTimerSheet(context, appVm),
                    ),
                    IconButton(
                      tooltip: player.volume == 0 ? 'Unmute' : 'Mute',
                      icon: Icon(
                        player.volume == 0 ? Icons.volume_off_rounded : Icons.volume_up_rounded,
                        color: scheme.onPrimary,
                      ),
                      onPressed: player.toggleMute,
                    ),
                    IconButton(
                      tooltip: 'Share',
                      icon: Icon(Icons.share_outlined, color: scheme.onPrimary),
                      onPressed: () => SharePlus.instance.share(
                        ShareParams(
                          text: '${song.name} — ${song.artist}\nhttps://music.youtube.com/watch?v=${song.videoId}',
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildQueueTab(
    BuildContext context,
    PlayerViewModel player,
    AppViewModel appVm,
    ColorScheme scheme,
    bool isPlaying,
  ) {
    final textTheme = Theme.of(context).textTheme;
    final queue = player.queue;
    return Column(
      key: const ValueKey('queue-tab'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 6, 16, 10),
          child: Row(
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Up next',
                    style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
                  ),
                  Text(
                    '${queue.length} track${queue.length == 1 ? '' : 's'} · drag handle to reorder',
                    style: textTheme.labelMedium?.copyWith(color: scheme.onSurfaceVariant),
                  ),
                ],
              ),
              const Spacer(),
              IconButton.filledTonal(
                tooltip: 'Shuffle queue',
                style: player.shuffled
                    ? IconButton.styleFrom(
                        backgroundColor: scheme.primary,
                        foregroundColor: scheme.onPrimary,
                      )
                    : null,
                icon: const Icon(Icons.shuffle_rounded, size: 20),
                onPressed: player.toggleShuffle,
              ),
              const SizedBox(width: 6),
              TextButton.icon(
                onPressed: queue.length <= 1 ? null : player.clearQueue,
                icon: const Icon(Icons.clear_all_rounded, size: 18),
                label: const Text('Clear'),
              ),
            ],
          ),
        ),
        Expanded(
          child: queue.isEmpty
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.queue_music_rounded, size: 48, color: scheme.onSurfaceVariant.withValues(alpha: 0.5)),
                      const SizedBox(height: 10),
                      Text('Your queue is empty.', style: textTheme.titleMedium?.copyWith(color: scheme.onSurfaceVariant)),
                    ],
                  ),
                )
              : ReorderableListView.builder(
                  buildDefaultDragHandles: false,
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 24),
                  itemCount: queue.length,
                  onReorderItem: (oldIndex, newIndex) => player.moveQueueItem(oldIndex, newIndex),
                  proxyDecorator: (child, index, animation) => Material(
                    color: scheme.surfaceContainerHigh,
                    elevation: 8,
                    borderRadius: BorderRadius.circular(16),
                    child: child,
                  ),
                  itemBuilder: (_, i) {
                    final s = queue[i];
                    final isActive = i == player.index;
                    return Container(
                      key: ValueKey('qitem-${s.videoId}-$i'),
                      margin: const EdgeInsets.symmetric(vertical: 2),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(16),
                        border: isActive
                            ? Border.all(color: scheme.primary.withValues(alpha: 0.45), width: 1.2)
                            : null,
                        boxShadow: isActive
                            ? [
                                BoxShadow(
                                  color: scheme.primary.withValues(alpha: 0.14),
                                  blurRadius: 16,
                                ),
                              ]
                            : null,
                      ),
                      child: SongTile(
                        song: s,
                        isActive: isActive,
                        isPlaying: isPlaying && isActive,
                        showArtwork: appVm.settings.showArtworkInLists,
                        onTap: () => player.playQueueIndex(i),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            IconButton(
                              tooltip: 'Remove from queue',
                              icon: Icon(Icons.close_rounded, size: 18, color: scheme.onSurfaceVariant),
                              onPressed: () => player.removeQueueIndex(i),
                            ),
                            ReorderableDragStartListener(
                              index: i,
                              child: Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
                                child: Icon(Icons.drag_handle_rounded, color: scheme.onSurfaceVariant),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  void _showPlaylistPicker(BuildContext context, AppViewModel appVm, Song song) {
    final nameCtrl = TextEditingController();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(20, 8, 20, MediaQuery.viewInsetsOf(ctx).bottom + 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Add to playlist', style: Theme.of(ctx).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            Text(song.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(ctx).textTheme.bodySmall),
            const SizedBox(height: 12),
            if (appVm.playlists.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Text('No playlists yet. Create one below.'),
              )
            else
              ...appVm.playlists.map((pl) {
                final exists = pl.songs.any((t) => t.videoId == song.videoId);
                return ListTile(
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  leading: const Icon(Icons.playlist_play_rounded),
                  title: Text(pl.name),
                  subtitle: Text('${pl.songs.length} songs'),
                  trailing: exists ? const Text('Added') : const Icon(Icons.add_rounded),
                  enabled: !exists,
                  onTap: () {
                    appVm.addSongToPlaylist(pl.id, song);
                    Navigator.pop(ctx);
                  },
                );
              }),
            const Divider(),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: nameCtrl,
                    decoration: const InputDecoration(hintText: 'New playlist name'),
                  ),
                ),
                const SizedBox(width: 10),
                FilledButton(
                  onPressed: () {
                    if (nameCtrl.text.trim().isEmpty) return;
                    appVm.createPlaylist(nameCtrl.text, initialSong: song);
                    Navigator.pop(ctx);
                  },
                  child: const Text('Create'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  void _showSleepTimerSheet(BuildContext context, AppViewModel appVm) {
    const options = [
      ('off', 'Off'),
      ('15', '15 minutes'),
      ('30', '30 minutes'),
      ('60', '60 minutes'),
      ('end', 'End of current song'),
    ];
    showModalBottomSheet(
      context: context,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Sleep timer', style: Theme.of(ctx).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 10),
            ...options.map((opt) {
              final selected = appVm.settings.sleepTimer == opt.$1;
              return ListTile(
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                leading: Icon(selected ? Icons.radio_button_checked : Icons.radio_button_off),
                title: Text(opt.$2),
                onTap: () {
                  appVm.updateSettings(appVm.settings.copyWith(sleepTimer: opt.$1));
                  Navigator.pop(ctx);
                },
              );
            }),
          ],
        ),
      ),
    );
  }
}

/// Animated 4-tab pill bar (`Player | Lyrics | 3D | Queue`) with subtle active glow.
class _PlayerTabBar extends StatelessWidget {
  const _PlayerTabBar({
    required this.selected,
    required this.queueCount,
    required this.scheme,
    required this.onChanged,
  });

  final String selected;
  final int queueCount;
  final ColorScheme scheme;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    final tabs = [
      ('player', 'Player'),
      ('lyrics', 'Lyrics'),
      ('lyrics3d', '3D'),
      ('queue', queueCount > 0 ? 'Queue ($queueCount)' : 'Queue'),
    ];
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHigh.withValues(alpha: 0.62),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.25)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: tabs.map((tab) {
          final active = selected == tab.$1;
          return GestureDetector(
            onTap: () => onChanged(tab.$1),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 220),
              curve: Curves.easeOutCubic,
              padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 7),
              decoration: BoxDecoration(
                color: active ? scheme.primary : Colors.transparent,
                borderRadius: BorderRadius.circular(999),
                boxShadow: active
                    ? [
                        BoxShadow(
                          color: scheme.primary.withValues(alpha: 0.36),
                          blurRadius: 12,
                          offset: const Offset(0, 3),
                        ),
                      ]
                    : null,
              ),
              child: Text(
                tab.$2,
                style: TextStyle(
                  color: active ? scheme.onPrimary : scheme.onSurfaceVariant,
                  fontWeight: active ? FontWeight.w800 : FontWeight.w600,
                  fontSize: 12.5,
                ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }
}
