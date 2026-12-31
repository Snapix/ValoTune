import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../domain/models/lyrics.dart';
import '../../domain/models/song.dart';
import '../core/widgets/song_artwork.dart';
import '../core/widgets/wavy_scrubber.dart';
import '../features/player/kinetic_lyrics_3d.dart';
import '../features/player/lyrics_panel.dart';
import '../features/player/whiteboard_lyrics_3d.dart';
import '../view_models/app_view_model.dart';
import '../view_models/player_view_model.dart';
import 'tv_components.dart';

/// Google TV 10-foot Now Playing Screen:
/// - Left column: glowing 1:1 album artwork, metadata, D-pad-seekable WavyScrubber (±10s),
///   TvIconButton transport controls, secondary action pills (Like, Queue, 3D lyrics, Refresh).
/// - Right column: live 60fps word-by-word LyricsPanel with source badge.
/// - Fullscreen pitch-black KineticLyrics3D mode with D-pad playback & seek support.
/// - Slide-over Queue overlay built with containerless TvListItem rows (no nested buttons).
class TvPlayerScreen extends StatefulWidget {
  const TvPlayerScreen({
    super.key,
    required this.primaryFocusNode,
    required this.onRequestNavFocus,
    required this.onBrowseHome,
    this.initialView = 'player',
  });

  final FocusNode primaryFocusNode;
  final VoidCallback onRequestNavFocus;
  final VoidCallback onBrowseHome;
  final String initialView;

  @override
  State<TvPlayerScreen> createState() => TvPlayerScreenState();
}

class TvPlayerScreenState extends State<TvPlayerScreen> {
  String _view = 'player'; // player | lyrics3d
  bool _queueOpen = false;
  LyricsRecord? _lyrics;
  bool _lyricsLoading = false;
  bool _lyricsError = false;
  String _lyricsStatus = 'Grabbing lyrics…';
  String _loadedSongKey = '';
  String _loadedVideoId = '';

  final _scrubberFocus = FocusNode();
  final _queueCloseFocus = FocusNode();
  final _lyrics3dFocus = FocusNode();

  void openMode(String mode) {
    setState(() {
      _view = mode == 'lyrics3d' ? 'lyrics3d' : 'player';
      _queueOpen = false;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (_view == 'lyrics3d') {
        _lyrics3dFocus.requestFocus();
      } else {
        widget.primaryFocusNode.requestFocus();
      }
    });
  }

  bool handleBack() {
    if (_queueOpen) {
      setState(() => _queueOpen = false);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) widget.primaryFocusNode.requestFocus();
      });
      return true;
    }
    if (_view == 'lyrics3d') {
      setState(() => _view = 'player');
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) widget.primaryFocusNode.requestFocus();
      });
      return true;
    }
    return false;
  }

  @override
  void initState() {
    super.initState();
    _view = widget.initialView == 'lyrics3d' ? 'lyrics3d' : 'player';
  }

  @override
  void dispose() {
    _scrubberFocus.dispose();
    _queueCloseFocus.dispose();
    _lyrics3dFocus.dispose();
    super.dispose();
  }

  bool _goNav() {
    widget.onRequestNavFocus();
    return true;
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
    final isShuffled = context.select<PlayerViewModel, bool>((p) => p.shuffled);
    final isRepeatOne = context.select<PlayerViewModel, bool>((p) => p.repeatOne);
    final queueCount = context.select<PlayerViewModel, int>((p) => p.queue.length);
    final appVm = context.watch<AppViewModel>();
    final baseScheme = Theme.of(context).colorScheme;
    final artScheme = appVm.playerArtScheme;
    final scheme = (artScheme != null && artScheme.brightness == baseScheme.brightness)
        ? artScheme
        : baseScheme;

    if (song == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(40),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.music_note_rounded, size: 58, color: scheme.onSurfaceVariant),
              const SizedBox(height: 14),
              Text(
                'Nothing playing yet',
                style: TextStyle(color: scheme.onSurface, fontSize: 24, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 8),
              Text(
                'Pick a track from Home or Discover to launch Now Playing and live lyrics.',
                textAlign: TextAlign.center,
                style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 15),
              ),
              const SizedBox(height: 22),
              TvFilledButton(
                focusNode: widget.primaryFocusNode,
                icon: Icons.home_rounded,
                label: 'Browse Home',
                onLeft: _goNav,
                onPressed: widget.onBrowseHome,
              ),
            ],
          ),
        ),
      );
    }

    final wantKey = '${song.videoId}:${appVm.settings.lyricsProvider}';
    if (wantKey != _loadedSongKey) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        _loadLyrics(song, appVm);
        appVm.extractPlayerPalette(song.thumb, baseScheme.brightness);
      });
    }

    if (_view == 'lyrics3d') {
      return Focus(
        focusNode: _lyrics3dFocus,
        autofocus: true,
        onKeyEvent: (_, event) {
          if (event is KeyDownEvent || event is KeyRepeatEvent) {
            final key = event.logicalKey;
            if (key == LogicalKeyboardKey.arrowLeft) {
              player.seek(player.position - const Duration(seconds: 10));
              return KeyEventResult.handled;
            } else if (key == LogicalKeyboardKey.arrowRight) {
              player.seek(player.position + const Duration(seconds: 10));
              return KeyEventResult.handled;
            } else if (key == LogicalKeyboardKey.arrowUp) {
              player.previous();
              return KeyEventResult.handled;
            } else if (key == LogicalKeyboardKey.arrowDown) {
              player.next();
              return KeyEventResult.handled;
            }
          }
          if (event is KeyDownEvent) {
            final key = event.logicalKey;
            if (key == LogicalKeyboardKey.select ||
                key == LogicalKeyboardKey.enter ||
                key == LogicalKeyboardKey.numpadEnter ||
                key == LogicalKeyboardKey.space ||
                key == LogicalKeyboardKey.gameButtonA) {
              player.togglePlay();
              return KeyEventResult.handled;
            } else if (key == LogicalKeyboardKey.escape) {
              handleBack();
              return KeyEventResult.handled;
            }
          }
          return KeyEventResult.ignored;
        },
        child: Stack(
          children: [
            ValueListenableBuilder<Duration>(
              valueListenable: player.positionNotifier,
              builder: (context, pos, _) {
                final isBoard = appVm.settings.kl3dSpaceMode == 'board';
                void switchMode(String mode) {
                  appVm.updateSettings(appVm.settings.copyWith(kl3dSpaceMode: mode));
                }
                return isBoard
                    ? WhiteboardLyrics3D(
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
                        onBack: handleBack,
                        onSwitchMode: switchMode,
                        scheme: scheme,
                      )
                    : KineticLyrics3D(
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
                        onBack: handleBack,
                        onSwitchMode: switchMode,
                        scheme: scheme,
                      );
              },
            ),
            Positioned(
              left: 24,
              bottom: 18,
              child: IgnorePointer(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.65),
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                  ),
                  child: const Text(
                    'OK: Play/Pause  ·  ←/→: Seek 10s  ·  ↑/↓: Track  ·  Back: Exit',
                    style: TextStyle(color: Colors.white70, fontSize: 11.5, fontWeight: FontWeight.w600),
                  ),
                ),
              ),
            ),
          ],
        ),
      );
    }

    final isLiked = appVm.likedIds.contains(song.videoId);
    final rec = _lyrics;
    final badgeLabel = rec == null
        ? (_lyricsLoading ? 'Loading lyrics…' : 'No lyrics')
        : '${rec.hasWords && rec.synced ? 'WORD SYNC' : rec.synced ? 'SYNCED' : 'TEXT'} · ${rec.source.toUpperCase()}';

    return Stack(
      children: [
        // Ambient tinted background matching album art
        Positioned.fill(
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 520),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [
                  scheme.primaryContainer.withValues(alpha: 0.24),
                  scheme.surfaceContainerLowest,
                  Colors.black.withValues(alpha: appVm.settings.amoledBlack ? 0.96 : 0.72),
                ],
              ),
            ),
          ),
        ),

        // Responsive 2-column 10-foot layout tuned for 960×540dp (1080p xhdpi) & 720p TVs
        ExcludeFocus(
          excluding: _queueOpen,
          child: LayoutBuilder(
            builder: (context, constraints) {
              final h = constraints.maxHeight;
              final compactTv = h < 620;
              final artSize = (h * (compactTv ? 0.31 : 0.36)).clamp(124.0, 212.0);
              final playBtnSize = compactTv ? 54.0 : 62.0;
              final skipBtnSize = compactTv ? 44.0 : 50.0;
              final auxBtnSize = compactTv ? 38.0 : 42.0;
              final titleSize = compactTv ? 18.5 : 22.0;
              final artistSize = compactTv ? 13.0 : 14.5;
              final gap = compactTv ? 10.0 : 15.0;

              return Padding(
                padding: EdgeInsets.fromLTRB(
                  compactTv ? 20 : 28,
                  compactTv ? 14 : 20,
                  compactTv ? 20 : 28,
                  compactTv ? 14 : 20,
                ),
                child: Row(
                  children: [
                    // Left column: Artwork, metadata, D-pad scrubber & transport
                    Expanded(
                      flex: 5,
                      child: FocusTraversalGroup(
                        policy: ReadingOrderTraversalPolicy(),
                        child: Center(
                          child: SingleChildScrollView(
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.center,
                              children: [
                                // Strict 1:1 artwork with lightweight glow
                                RepaintBoundary(
                                  child: Container(
                                    decoration: BoxDecoration(
                                      borderRadius: BorderRadius.circular(18),
                                      boxShadow: [
                                        BoxShadow(
                                          color: scheme.primary.withValues(alpha: isPlaying ? 0.28 : 0.12),
                                          blurRadius: 16,
                                          offset: const Offset(0, 6),
                                        ),
                                      ],
                                    ),
                                    child: SongArtwork(
                                      url: song.thumb,
                                      videoId: song.videoId,
                                      fallbackText: song.name,
                                      size: artSize,
                                      borderRadius: 18,
                                    ),
                                  ),
                                ),
                                SizedBox(height: gap + 2),

                                Text(
                                  song.name,
                                  maxLines: compactTv ? 1 : 2,
                                  overflow: TextOverflow.ellipsis,
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    color: scheme.onSurface,
                                    fontSize: titleSize,
                                    fontWeight: FontWeight.w800,
                                    height: 1.15,
                                    letterSpacing: -0.3,
                                  ),
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  song.artist,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    color: scheme.onSurfaceVariant,
                                    fontSize: artistSize,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                                SizedBox(height: gap),

                                ConstrainedBox(
                                  constraints: const BoxConstraints(maxWidth: 380),
                                  child: ValueListenableBuilder<Duration>(
                                    valueListenable: player.positionNotifier,
                                    builder: (context, pos, _) => _TvSeekableScrubber(
                                      focusNode: _scrubberFocus,
                                      currentSeconds: pos.inMilliseconds / 1000.0,
                                      durationSeconds: player.duration.inMilliseconds / 1000.0,
                                      isPlaying: isPlaying,
                                      activeColor: scheme.primary,
                                      onSeek: (sec) => player.seek(Duration(milliseconds: (sec * 1000).round())),
                                    ),
                                  ),
                                ),
                                SizedBox(height: gap),

                                Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    TvIconButton(
                                      icon: Icons.shuffle_rounded,
                                      tooltip: 'Shuffle',
                                      active: isShuffled,
                                      size: auxBtnSize,
                                      iconSize: 18,
                                      scheme: scheme,
                                      onLeft: _goNav,
                                      onPressed: player.toggleShuffle,
                                    ),
                                    const SizedBox(width: 10),
                                    TvIconButton(
                                      icon: Icons.skip_previous_rounded,
                                      tooltip: 'Previous',
                                      outlined: true,
                                      size: skipBtnSize,
                                      iconSize: 22,
                                      scheme: scheme,
                                      onPressed: player.previous,
                                    ),
                                    const SizedBox(width: 12),
                                    TvIconButton(
                                      focusNode: widget.primaryFocusNode,
                                      icon: isLoading
                                          ? Icons.hourglass_top_rounded
                                          : isPlaying
                                              ? Icons.pause_rounded
                                              : Icons.play_arrow_rounded,
                                      tooltip: isPlaying ? 'Pause' : 'Play',
                                      filled: true,
                                      size: playBtnSize,
                                      iconSize: compactTv ? 26 : 30,
                                      scheme: scheme,
                                      onPressed: player.togglePlay,
                                    ),
                                    const SizedBox(width: 12),
                                    TvIconButton(
                                      icon: Icons.skip_next_rounded,
                                      tooltip: 'Next',
                                      outlined: true,
                                      size: skipBtnSize,
                                      iconSize: 22,
                                      scheme: scheme,
                                      onPressed: player.next,
                                    ),
                                    const SizedBox(width: 10),
                                    TvIconButton(
                                      icon: isRepeatOne ? Icons.repeat_one_rounded : Icons.repeat_rounded,
                                      tooltip: 'Repeat',
                                      active: isRepeatOne,
                                      size: auxBtnSize,
                                      iconSize: 18,
                                      scheme: scheme,
                                      onPressed: player.toggleRepeat,
                                    ),
                                  ],
                                ),
                                SizedBox(height: gap),

                                Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  alignment: WrapAlignment.center,
                                  children: [
                                    TvOutlinedButton(
                                      icon: isLiked ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                                      label: isLiked ? 'Liked' : 'Like',
                                      selected: isLiked,
                                      scheme: scheme,
                                      onLeft: _goNav,
                                      onPressed: () => appVm.toggleLike(song),
                                    ),
                                    TvOutlinedButton(
                                      icon: Icons.queue_music_rounded,
                                      label: 'Queue ($queueCount)',
                                      scheme: scheme,
                                      onPressed: () {
                                        setState(() => _queueOpen = true);
                                        WidgetsBinding.instance.addPostFrameCallback((_) {
                                          if (mounted) _queueCloseFocus.requestFocus();
                                        });
                                      },
                                    ),
                                    TvOutlinedButton(
                                      icon: Icons.view_in_ar_rounded,
                                      label: '3D',
                                      scheme: scheme,
                                      onPressed: () => openMode('lyrics3d'),
                                    ),
                                    TvIconButton(
                                      icon: Icons.refresh_rounded,
                                      tooltip: 'Reload lyrics',
                                      outlined: true,
                                      size: 38,
                                      iconSize: 18,
                                      scheme: scheme,
                                      onPressed: () => _loadLyrics(song, appVm, bypassCache: true),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),

                    SizedBox(width: compactTv ? 18 : 26),

                    // Right column: Live word-by-word lyrics (blur disabled on TV for silky 60fps!)
                    Expanded(
                      flex: 6,
                      child: RepaintBoundary(
                        child: Container(
                          padding: EdgeInsets.fromLTRB(16, compactTv ? 12 : 16, 16, 12),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: appVm.settings.amoledBlack ? 0.90 : 0.38),
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(
                                  color: scheme.primary.withValues(alpha: 0.16),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(Icons.auto_awesome_rounded, size: 12, color: scheme.primary),
                                    const SizedBox(width: 6),
                                    Text(
                                      badgeLabel,
                                      style: TextStyle(
                                        color: scheme.primary,
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w800,
                                        letterSpacing: 0.7,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 6),
                              Expanded(
                                child: ValueListenableBuilder<Duration>(
                                  valueListenable: player.positionNotifier,
                                  builder: (context, pos, _) => LyricsPanel(
                                    record: _lyrics,
                                    loading: _lyricsLoading,
                                    error: _lyricsError,
                                    statusText: _lyricsStatus,
                                    currentSeconds: pos.inMilliseconds / 1000.0,
                                    isPlaying: isPlaying,
                                    syncOffsetMs: appVm.settings.lyricsSyncOffset,
                                    autoScroll: appVm.settings.lyricsAutoScroll,
                                    fontSize: compactTv ? 'small' : appVm.settings.lyricsFontSize,
                                    alignment: appVm.settings.lyricsAlignment,
                                    onSeek: (sec) => player.seek(Duration(milliseconds: (sec * 1000).round())),
                                    onRetry: () => _loadLyrics(song, appVm, bypassCache: true, deepSearch: true),
                                    scheme: scheme,
                                    reduceMotion: appVm.settings.reduceMotion,
                                    wordSyncEnabled: appVm.settings.lyricsWordSync,
                                    blurEnabled: false,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ),

        // Slide-over Queue overlay (uses containerless TvListItem rows)
        if (_queueOpen)
          Positioned.fill(
            child: Stack(
              children: [
                GestureDetector(
                  onTap: handleBack,
                  child: Container(color: Colors.black.withValues(alpha: 0.65)),
                ),
                Align(
                  alignment: Alignment.centerRight,
                  child: Container(
                    width: 420,
                    padding: const EdgeInsets.fromLTRB(22, 26, 22, 22),
                    decoration: BoxDecoration(
                      color: scheme.surfaceContainerLow,
                      border: Border(
                        left: BorderSide(color: scheme.outlineVariant.withValues(alpha: 0.3)),
                      ),
                    ),
                    child: FocusTraversalGroup(
                      policy: ReadingOrderTraversalPolicy(),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  'Up next (${player.queue.length})',
                                  style: TextStyle(
                                    color: scheme.onSurface,
                                    fontSize: 22,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                              TvOutlinedButton(
                                label: 'Clear',
                                onPressed: player.clearQueue,
                              ),
                              const SizedBox(width: 8),
                              TvIconButton(
                                focusNode: _queueCloseFocus,
                                icon: Icons.close_rounded,
                                tooltip: 'Close queue',
                                outlined: true,
                                size: 42,
                                onPressed: handleBack,
                              ),
                            ],
                          ),
                          const SizedBox(height: 16),
                          Expanded(
                            child: ListView.separated(
                              itemCount: player.queue.length,
                              separatorBuilder: (_, _) => const SizedBox(height: 4),
                              itemBuilder: (context, i) {
                                final qSong = player.queue[i];
                                final isCurrent = i == player.index;
                                return TvListItem(
                                  title: qSong.name,
                                  subtitle: '${qSong.artist} · ${formatDuration(qSong.duration)}',
                                  overline: isCurrent ? 'Playing now' : null,
                                  artworkUrl: qSong.thumb,
                                  videoId: qSong.videoId,
                                  selected: isCurrent,
                                  onPressed: () => player.playQueueIndex(i),
                                );
                              },
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

class _TvSeekableScrubber extends StatefulWidget {
  const _TvSeekableScrubber({
    required this.focusNode,
    required this.currentSeconds,
    required this.durationSeconds,
    required this.isPlaying,
    required this.activeColor,
    required this.onSeek,
  });

  final FocusNode focusNode;
  final double currentSeconds;
  final double durationSeconds;
  final bool isPlaying;
  final Color activeColor;
  final ValueChanged<double> onSeek;

  @override
  State<_TvSeekableScrubber> createState() => _TvSeekableScrubberState();
}

class _TvSeekableScrubberState extends State<_TvSeekableScrubber> {
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    final max = widget.durationSeconds > 0 ? widget.durationSeconds : 1.0;

    return Focus(
      focusNode: widget.focusNode,
      onFocusChange: (f) => setState(() => _focused = f),
      onKeyEvent: (_, event) {
        if (event is KeyDownEvent || event is KeyRepeatEvent) {
          if (event.logicalKey == LogicalKeyboardKey.arrowLeft) {
            widget.onSeek((widget.currentSeconds - 10).clamp(0.0, max));
            return KeyEventResult.handled;
          } else if (event.logicalKey == LogicalKeyboardKey.arrowRight) {
            widget.onSeek((widget.currentSeconds + 10).clamp(0.0, max));
            return KeyEventResult.handled;
          }
        }
        return KeyEventResult.ignored;
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: _focused ? s.surfaceContainerHigh.withValues(alpha: 0.72) : Colors.transparent,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: _focused ? Colors.white.withValues(alpha: 0.9) : Colors.transparent,
            width: 2.0,
          ),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            WavyScrubber(
              value: widget.currentSeconds.clamp(0.0, max),
              max: max,
              isPlaying: widget.isPlaying,
              activeColor: widget.activeColor,
              onSeek: widget.onSeek,
            ),
            const SizedBox(height: 4),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  formatDuration(widget.currentSeconds),
                  style: TextStyle(color: s.onSurfaceVariant, fontSize: 12, fontWeight: FontWeight.w600),
                ),
                if (_focused)
                  Text(
                    '← / → Seek 10s',
                    style: TextStyle(color: s.primary, fontSize: 11, fontWeight: FontWeight.w700),
                  ),
                Text(
                  formatDuration(widget.durationSeconds),
                  style: TextStyle(color: s.onSurfaceVariant, fontSize: 12, fontWeight: FontWeight.w600),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
