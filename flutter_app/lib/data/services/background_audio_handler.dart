import 'dart:async';
import 'dart:collection';
import 'dart:io';

import 'package:audio_service/audio_service.dart';
import 'package:audio_session/audio_session.dart';
import 'package:flutter/foundation.dart';

import '../../data/services/music_api_service.dart';
import '../../domain/models/lyrics.dart';
import '../../domain/models/song.dart';

/// Complete platform media-session, foreground-service, and **Android Auto** experience:
/// - Proper `AudioSession` focus, ducking (lowers volume cleanly during nav prompts),
///   `becomingNoisy` pause, and `unknown`/phone call interruption auto-resume.
/// - Exposes the full ValoTune app inside Android Auto's browsable template hierarchy:
///   - `For You` (`vt_home`): personalized mix + every home shelf + Play All
///   - `Discover` (`vt_discover`): Moods & Genres, curated time mixes, recent searches
///   - `Library` (`vt_library`): Liked Songs, Recently Played, Playlists, Artists
///   - `Queue` (`vt_queue`): live Up Next queue, Shuffle Queue, Clear Upcoming
///   - `Lyrics` (`vt_lyrics`): live synced teleprompter with tap-to-seek lines
///   - `Controls` (`vt_controls`): Shuffle, Repeat One, Autoplay, Live Lyrics, Sleep Timer, Refresh
/// - Custom car transport buttons: Live Lyrics, Like, Shuffle, Repeat One.
/// - Voice search (`playFromSearch`) understanding "play liked songs", "shuffle music", and queries.
/// - Bounded LRU caches (`_knownSongs`, `_sectionContext`) so long sessions never leak RAM.
class ValoTuneAudioHandler extends BaseAudioHandler with SeekHandler, QueueHandler {
  VoidCallback? onPlay;
  VoidCallback? onPause;
  VoidCallback? onStop;
  VoidCallback? onSkipNext;
  VoidCallback? onSkipPrevious;
  ValueChanged<Duration>? onSeekTo;
  ValueChanged<double>? onDuckFactorChanged;
  bool Function()? isPlayingProvider;
  bool Function()? isLoadingProvider;
  bool Function()? isShuffledProvider;
  bool Function()? isRepeatOneProvider;
  bool Function()? isAutoplayProvider;
  String Function()? sleepTimerProvider;
  bool Function(String videoId)? isLikedProvider;
  VoidCallback? onToggleShuffle;
  VoidCallback? onToggleRepeat;
  VoidCallback? onToggleAutoplay;
  VoidCallback? onClearQueue;
  ValueChanged<String>? onSetSleepTimer;
  ValueChanged<String>? onToggleLikeById;
  Future<void> Function(Song song, {List<Song>? list})? onPlaySong;
  Future<void> Function(int index)? onPlayQueueIndex;
  ValueChanged<int>? onRemoveQueueIndex;
  ValueChanged<Song>? onEnqueueSong;
  Future<List<Song>> Function(String query)? onSearchSongs;
  Future<List<HomeSection>> Function({bool force})? onGetHomeSections;
  Future<List<Song>> Function()? onGetHomeSongs;
  List<Song> Function()? onGetLikedSongs;
  List<Song> Function()? onGetRecentSongs;
  List<Playlist> Function()? onGetPlaylists;
  List<String> Function()? onGetSearchHistory;
  List<Song> Function()? onGetQueue;
  ValueChanged<bool>? onAutoLyricsChanged;

  bool stopOnTaskRemoved = false;
  bool autoLyricsEnabled = true;

  static const _rootHome = 'vt_home';
  static const _rootDiscover = 'vt_discover';
  static const _rootLibrary = 'vt_library';
  static const _rootQueue = 'vt_queue';
  static const _rootLyrics = 'vt_lyrics';
  static const _rootControls = 'vt_controls';

  static const _libLiked = 'vt_liked';
  static const _libRecent = 'vt_recent';
  static const _libPlaylists = 'vt_playlists';
  static const _libArtists = 'vt_artists';

  static const _discMoods = 'vt_disc_moods';
  static const _discMixes = 'vt_disc_mixes';
  static const _discHistory = 'vt_disc_history';

  static const _shelfPrefix = 'vt_shelf:';
  static const _playlistPrefix = 'vt_pl:';
  static const _artistPrefix = 'vt_art:';
  static const _moodPrefix = 'vt_mood:';
  static const _seedPrefix = 'vt_seed:';
  static const _histPrefix = 'vt_hist:';
  static const _songPrefix = 'song:';
  static const _queuePrefix = 'q:';
  static const _lyricPrefix = 'lyric:';
  static const _actionPrefix = 'action:';

  static const _contentStyleBrowsable = 'android.media.browse.CONTENT_STYLE_BROWSABLE_HINT';
  static const _contentStylePlayable = 'android.media.browse.CONTENT_STYLE_PLAYABLE_HINT';
  static const _styleList = 1;
  static const _styleGrid = 2;

  static const _maxKnownSongs = 400;
  static const _maxContexts = 40;

  AudioSession? _session;
  bool _sessionConfigured = false;
  bool _sessionActive = false;
  StreamSubscription<void>? _noisySub;
  StreamSubscription<AudioInterruptionEvent>? _interruptSub;
  bool _resumeAfterInterrupt = false;

  Song? _currentSong;
  Duration? _currentDuration;
  LyricsRecord? _currentLyrics;
  int _activeLyricIdx = -1;

  final LinkedHashMap<String, Song> _knownSongs = LinkedHashMap();
  final LinkedHashMap<String, List<Song>> _sectionContext = LinkedHashMap();
  DateTime _lastLyricsTreeNotify = DateTime.fromMillisecondsSinceEpoch(0);
  DateTime _lastLyricMetaPush = DateTime.fromMillisecondsSinceEpoch(0);
  bool _lastPlaying = false;
  bool _lastLoading = false;
  Duration _lastPos = Duration.zero;
  Duration _lastDur = Duration.zero;
  Duration _lastBuf = Duration.zero;

  static Future<ValoTuneAudioHandler?> maybeInit() async {
    if (kIsWeb || !(Platform.isAndroid || Platform.isIOS)) return null;
    try {
      final handler = await AudioService.init<ValoTuneAudioHandler>(
        builder: ValoTuneAudioHandler.new,
        config: const AudioServiceConfig(
          androidNotificationChannelId: 'com.snapix.valotune.playback',
          androidNotificationChannelName: 'ValoTune Playback',
          androidNotificationChannelDescription: 'Controls for background music & Android Auto playback',
          androidNotificationIcon: 'drawable/ic_stat_valotune',
          androidNotificationOngoing: false,
          androidStopForegroundOnPause: false,
          androidBrowsableRootExtras: {
            'android.media.browse.CONTENT_STYLE_SUPPORTED': true,
            'android.media.browse.SEARCH_SUPPORTED': true,
            _contentStyleBrowsable: _styleGrid,
            _contentStylePlayable: _styleList,
          },
        ),
      );
      await handler._configureSession();
      return handler;
    } catch (e) {
      debugPrint('Background audio service init warning: $e');
      return null;
    }
  }

  void _rememberSong(Song song) {
    if (song.videoId.isEmpty) return;
    _knownSongs.remove(song.videoId);
    _knownSongs[song.videoId] = song;
    while (_knownSongs.length > _maxKnownSongs) {
      _knownSongs.remove(_knownSongs.keys.first);
    }
  }

  void _rememberContext(String key, List<Song> songs) {
    _sectionContext.remove(key);
    _sectionContext[key] = List<Song>.from(songs.take(60));
    while (_sectionContext.length > _maxContexts) {
      _sectionContext.remove(_sectionContext.keys.first);
    }
  }

  Future<void> _configureSession() async {
    if (_sessionConfigured) return;
    _sessionConfigured = true;
    try {
      final session = await AudioSession.instance;
      _session = session;
      await session.configure(const AudioSessionConfiguration.music());
      _noisySub = session.becomingNoisyEventStream.listen((_) {
        onPause?.call();
      });
      _interruptSub = session.interruptionEventStream.listen((event) {
        if (event.begin) {
          switch (event.type) {
            case AudioInterruptionType.pause:
            case AudioInterruptionType.unknown:
              _resumeAfterInterrupt =
                  (isPlayingProvider?.call() ?? false) || (isLoadingProvider?.call() ?? false);
              onPause?.call();
            case AudioInterruptionType.duck:
              onDuckFactorChanged?.call(0.25);
          }
        } else {
          switch (event.type) {
            case AudioInterruptionType.duck:
              onDuckFactorChanged?.call(1.0);
            case AudioInterruptionType.pause:
            case AudioInterruptionType.unknown:
              if (_resumeAfterInterrupt) {
                _resumeAfterInterrupt = false;
                onPlay?.call();
              }
          }
        }
      });
    } catch (e) {
      debugPrint('AudioSession configure warning: $e');
    }
  }

  Future<void> _setSessionActive(bool active) async {
    if (_sessionActive == active) return;
    _sessionActive = active;
    try {
      await _session?.setActive(active);
    } catch (_) {}
  }

  MediaItem _songToMediaItem(
    Song song, {
    String? idOverride,
    Duration? duration,
    String? subtitleOverride,
    String? descriptionOverride,
  }) {
    _rememberSong(song);
    final art = song.thumb.isNotEmpty ? Uri.tryParse(hiResThumb(song.thumb, size: 512)) : null;
    return MediaItem(
      id: idOverride ?? '$_songPrefix${song.videoId}',
      title: song.name,
      artist: subtitleOverride ?? song.artist,
      album: song.artist,
      displayTitle: song.name,
      displaySubtitle: subtitleOverride ?? song.artist,
      displayDescription: descriptionOverride ?? song.artist,
      duration: duration ?? (song.duration > 0 ? Duration(seconds: song.duration) : null),
      artUri: art,
      playable: true,
      extras: {
        'videoId': song.videoId,
        'artist': song.artist,
      },
    );
  }

  void _emitCurrentMediaItem() {
    final song = _currentSong;
    if (song == null) {
      mediaItem.add(null);
      return;
    }

    String? liveLine;
    String? nextLine;
    final rec = _currentLyrics;
    if (autoLyricsEnabled && rec != null && rec.lines.isNotEmpty) {
      if (rec.instrumental) {
        liveLine = '♪ Instrumental';
      } else if (_activeLyricIdx >= 0 && _activeLyricIdx < rec.lines.length) {
        liveLine = '♪ ${rec.lines[_activeLyricIdx].text}';
        if (_activeLyricIdx + 1 < rec.lines.length) {
          nextLine = rec.lines[_activeLyricIdx + 1].text;
        }
      }
    }

    mediaItem.add(_songToMediaItem(
      song,
      idOverride: song.videoId,
      duration: _currentDuration ?? (song.duration > 0 ? Duration(seconds: song.duration) : null),
      subtitleOverride: liveLine ?? song.artist,
      descriptionOverride: nextLine ?? song.artist,
    ));
  }

  void syncSong(Song? song, {Duration? duration}) {
    final changed = song?.videoId != _currentSong?.videoId;
    _currentSong = song;
    _currentDuration = duration;
    if (changed) {
      _currentLyrics = null;
      _activeLyricIdx = -1;
      _notifyChildren(_rootLyrics);
      _notifyChildren(_rootQueue);
    }
    _emitCurrentMediaItem();
  }

  void syncLyricsRecord(LyricsRecord? record) {
    _currentLyrics = record;
    _activeLyricIdx = -1;
    _emitCurrentMediaItem();
    _notifyChildren(_rootLyrics);
  }

  void syncLyricsPosition(Duration position) {
    final rec = _currentLyrics;
    if (rec == null || !rec.synced || rec.lines.isEmpty) return;
    final sec = position.inMilliseconds / 1000.0 + 0.15;
    int lo = 0, hi = rec.lines.length - 1, idx = -1;
    while (lo <= hi) {
      final mid = (lo + hi) >> 1;
      if ((rec.lines[mid].time ?? 0) <= sec) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (idx != _activeLyricIdx) {
      _activeLyricIdx = idx;
      final now = DateTime.now();
      if (autoLyricsEnabled && now.difference(_lastLyricMetaPush).inMilliseconds >= 900) {
        _lastLyricMetaPush = now;
        _emitCurrentMediaItem();
      }
      if (now.difference(_lastLyricsTreeNotify).inMilliseconds >= 1200) {
        _lastLyricsTreeNotify = now;
        _notifyChildren(_rootLyrics);
      }
    }
  }

  void syncQueue(List<Song> songs, {int currentIndex = 0}) {
    final items = songs.asMap().entries.map((entry) {
      final s = entry.value;
      final isNow = entry.key == currentIndex;
      return _songToMediaItem(
        s,
        idOverride: '$_queuePrefix${entry.key}:${s.videoId}',
        subtitleOverride: isNow ? 'Now playing · ${s.artist}' : s.artist,
      );
    }).toList();
    queue.add(items);
    queueTitle.add('Up Next (${songs.length})');
    _notifyChildren(_rootQueue);
  }

  void _notifyChildren(String parentId) {
    if (kIsWeb || !(Platform.isAndroid || Platform.isIOS)) return;
    // ignore: deprecated_member_use
    unawaited(AudioServiceBackground.notifyChildrenChanged(parentId).catchError((_) {}));
  }

  void notifyControlsChanged() {
    _notifyChildren(_rootControls);
    _notifyChildren(AudioService.browsableRootId);
  }

  void syncState({
    required bool playing,
    required bool loading,
    required Duration position,
    required Duration duration,
    Duration? bufferedPosition,
  }) {
    _lastPlaying = playing;
    _lastLoading = loading;
    _lastPos = position;
    _lastDur = duration;
    _lastBuf = bufferedPosition ?? position;
    if (playing && !_sessionActive) {
      unawaited(_setSessionActive(true));
    }
    syncLyricsPosition(position);

    final liked = _currentSong != null && (isLikedProvider?.call(_currentSong!.videoId) ?? false);
    final shuffled = isShuffledProvider?.call() ?? false;
    final repeating = isRepeatOneProvider?.call() ?? false;
    final activeIdx = onGetQueue?.call().indexWhere((s) => s.videoId == _currentSong?.videoId) ?? -1;

    playbackState.add(
      PlaybackState(
        controls: [
          MediaControl.skipToPrevious,
          playing ? MediaControl.pause : MediaControl.play,
          MediaControl.skipToNext,
          MediaControl.custom(
            androidIcon: 'drawable/ic_auto_like',
            label: liked ? 'Liked' : 'Like',
            name: 'toggle_like',
          ),
          MediaControl.custom(
            androidIcon: 'drawable/ic_auto_lyrics',
            label: autoLyricsEnabled ? 'Lyrics On' : 'Lyrics Off',
            name: 'toggle_lyrics',
          ),
          MediaControl.custom(
            androidIcon: 'drawable/ic_auto_shuffle',
            label: shuffled ? 'Shuffle On' : 'Shuffle Off',
            name: 'toggle_shuffle',
          ),
          MediaControl.custom(
            androidIcon: 'drawable/ic_stat_valotune',
            label: repeating ? 'Repeat One' : 'Repeat Off',
            name: 'toggle_repeat',
          ),
        ],
        systemActions: const {
          MediaAction.seek,
          MediaAction.seekForward,
          MediaAction.seekBackward,
          MediaAction.playFromSearch,
          MediaAction.playFromMediaId,
          MediaAction.skipToQueueItem,
        },
        androidCompactActionIndices: const [0, 1, 2],
        processingState: loading
            ? AudioProcessingState.buffering
            : (duration > Duration.zero || playing)
                ? AudioProcessingState.ready
                : AudioProcessingState.idle,
        playing: playing,
        updatePosition: position,
        bufferedPosition: _lastBuf >= position ? _lastBuf : position,
        speed: playing ? 1.0 : 0.0,
        queueIndex: activeIdx >= 0 ? activeIdx : null,
      ),
    );
  }

  List<Song> _collectAllLocalSongs() {
    final map = <String, Song>{};
    for (final s in onGetLikedSongs?.call() ?? const <Song>[]) {
      map[s.videoId] = s;
    }
    for (final s in onGetRecentSongs?.call() ?? const <Song>[]) {
      map.putIfAbsent(s.videoId, () => s);
    }
    for (final p in onGetPlaylists?.call() ?? const <Playlist>[]) {
      for (final s in p.songs) {
        map.putIfAbsent(s.videoId, () => s);
      }
    }
    for (final s in onGetQueue?.call() ?? const <Song>[]) {
      map.putIfAbsent(s.videoId, () => s);
    }
    return map.values.toList();
  }

  @override
  Future<List<MediaItem>> getChildren(String parentMediaId, [Map<String, dynamic>? options]) async {
    switch (parentMediaId) {
      case AudioService.browsableRootId:
        return [
          const MediaItem(
            id: _rootHome,
            title: 'For You',
            displaySubtitle: 'ValoTune mixes & shelves',
            playable: false,
            extras: {_contentStyleBrowsable: _styleList, _contentStylePlayable: _styleList},
          ),
          const MediaItem(
            id: _rootDiscover,
            title: 'Discover',
            displaySubtitle: 'Moods, genres & daily mixes',
            playable: false,
            extras: {_contentStyleBrowsable: _styleGrid, _contentStylePlayable: _styleList},
          ),
          const MediaItem(
            id: _rootLibrary,
            title: 'Library',
            displaySubtitle: 'Liked, recent, playlists & artists',
            playable: false,
            extras: {_contentStyleBrowsable: _styleList},
          ),
          MediaItem(
            id: _rootQueue,
            title: 'Queue',
            displaySubtitle: '${onGetQueue?.call().length ?? 0} songs up next',
            playable: false,
            extras: const {_contentStylePlayable: _styleList},
          ),
          MediaItem(
            id: _rootLyrics,
            title: 'Lyrics',
            displaySubtitle: autoLyricsEnabled ? 'Live sync active' : 'Tap to view lyrics',
            playable: false,
            extras: const {_contentStylePlayable: _styleList},
          ),
          const MediaItem(
            id: _rootControls,
            title: 'Settings',
            displaySubtitle: 'Shuffle, repeat, timer & app controls',
            playable: false,
            extras: {_contentStylePlayable: _styleList},
          ),
        ];

      case _rootHome:
        final sections = await (onGetHomeSections?.call() ?? Future.value(const <HomeSection>[]));
        if (sections.isEmpty) {
          final flat = await (onGetHomeSongs?.call() ?? Future.value(const <Song>[]));
          _rememberContext(_rootHome, flat);
          return flat.take(30).map((s) => _songToMediaItem(s, idOverride: '$_songPrefix$_rootHome:${s.videoId}')).toList();
        }
        final allFlat = <Song>[];
        for (final sec in sections) {
          for (final s in sec.songs) {
            if (!allFlat.any((x) => x.videoId == s.videoId)) allFlat.add(s);
          }
        }
        _rememberContext('home:all', allFlat);
        return [
          MediaItem(
            id: '${_actionPrefix}play_home_all',
            title: '▶ Play All For You',
            displaySubtitle: '${allFlat.length} curated tracks',
            playable: true,
          ),
          ...sections.asMap().entries.map((entry) {
            final idx = entry.key;
            final sec = entry.value;
            _rememberContext('$_shelfPrefix$idx', sec.songs);
            final art = sec.songs.firstOrNull?.thumb ?? '';
            return MediaItem(
              id: '$_shelfPrefix$idx',
              title: sec.title,
              displaySubtitle: '${sec.songs.length} tracks',
              artUri: art.isNotEmpty ? Uri.tryParse(hiResThumb(art, size: 512)) : null,
              playable: false,
              extras: const {_contentStylePlayable: _styleList},
            );
          }),
        ];

      case _rootDiscover:
        final hist = onGetSearchHistory?.call() ?? const <String>[];
        return [
          const MediaItem(
            id: _discMoods,
            title: 'Moods & Genres',
            displaySubtitle: 'Pop, Hip hop, Lofi, Bollywood, Tamil & more',
            playable: false,
            extras: {_contentStyleBrowsable: _styleGrid},
          ),
          const MediaItem(
            id: _discMixes,
            title: 'Curated Mixes',
            displaySubtitle: '32 time-of-day & vibe mixes',
            playable: false,
            extras: {_contentStyleBrowsable: _styleGrid},
          ),
          if (hist.isNotEmpty)
            MediaItem(
              id: _discHistory,
              title: 'Recent Searches',
              displaySubtitle: '${hist.length} saved queries',
              playable: false,
            ),
        ];

      case _discMoods:
        return kMoodGenres
            .map((m) => MediaItem(
                  id: '$_moodPrefix$m',
                  title: m,
                  displaySubtitle: 'Browse $m tracks',
                  playable: false,
                ))
            .toList();

      case _discMixes:
        return kDiscoverySeeds
            .map((seed) => MediaItem(
                  id: '$_seedPrefix${seed.query}',
                  title: seed.title,
                  displaySubtitle: seed.query,
                  playable: false,
                ))
            .toList();

      case _discHistory:
        final hist = onGetSearchHistory?.call() ?? const <String>[];
        return hist
            .map((q) => MediaItem(
                  id: '$_histPrefix$q',
                  title: q,
                  displaySubtitle: 'Search & browse',
                  playable: false,
                ))
            .toList();

      case _rootLibrary:
        final liked = onGetLikedSongs?.call() ?? const <Song>[];
        final recent = onGetRecentSongs?.call() ?? const <Song>[];
        final pls = onGetPlaylists?.call() ?? const <Playlist>[];
        final artistNames = _collectAllLocalSongs().map((s) => s.artist.trim()).where((a) => a.isNotEmpty).toSet();
        return [
          MediaItem(
            id: _libLiked,
            title: 'Liked Songs',
            displaySubtitle: '${liked.length} tracks',
            playable: false,
          ),
          MediaItem(
            id: _libRecent,
            title: 'Recently Played',
            displaySubtitle: '${recent.length} tracks',
            playable: false,
          ),
          MediaItem(
            id: _libPlaylists,
            title: 'Playlists',
            displaySubtitle: '${pls.length} playlists',
            playable: false,
          ),
          MediaItem(
            id: _libArtists,
            title: 'Artists',
            displaySubtitle: '${artistNames.length} artists in library',
            playable: false,
          ),
        ];

      case _libPlaylists:
        final pls = onGetPlaylists?.call() ?? const <Playlist>[];
        if (pls.isEmpty) {
          return const [
            MediaItem(
              id: 'info:no_playlists',
              title: 'No playlists yet',
              displaySubtitle: 'Create playlists inside ValoTune app',
              playable: false,
            ),
          ];
        }
        return pls
            .map((p) => MediaItem(
                  id: '$_playlistPrefix${p.id}',
                  title: p.name,
                  displaySubtitle: '${p.songs.length} songs',
                  artUri: p.songs.firstOrNull?.thumb.isNotEmpty == true
                      ? Uri.tryParse(hiResThumb(p.songs.first.thumb, size: 512))
                      : null,
                  playable: false,
                ))
            .toList();

      case _libArtists:
        final all = _collectAllLocalSongs();
        final grouped = <String, List<Song>>{};
        for (final s in all) {
          final name = s.artist.trim();
          if (name.isEmpty) continue;
          grouped.putIfAbsent(name, () => []).add(s);
        }
        final names = grouped.keys.toList()..sort();
        return names.take(60).map((name) {
          final songs = grouped[name]!;
          _rememberContext('$_artistPrefix$name', songs);
          return MediaItem(
            id: '$_artistPrefix$name',
            title: name,
            displaySubtitle: '${songs.length} tracks',
            artUri: songs.first.thumb.isNotEmpty ? Uri.tryParse(hiResThumb(songs.first.thumb, size: 512)) : null,
            playable: false,
          );
        }).toList();

      case _libLiked:
        final liked = onGetLikedSongs?.call() ?? const <Song>[];
        _rememberContext(_libLiked, liked);
        return [
          if (liked.isNotEmpty)
            const MediaItem(
              id: '${_actionPrefix}shuffle_liked',
              title: '⇄ Shuffle Liked Songs',
              displaySubtitle: 'Start shuffled playback',
              playable: true,
            ),
          ...liked.map((s) => _songToMediaItem(s, idOverride: '$_songPrefix$_libLiked:${s.videoId}')),
        ];

      case _libRecent:
        final recent = onGetRecentSongs?.call() ?? const <Song>[];
        _rememberContext(_libRecent, recent);
        return recent.map((s) => _songToMediaItem(s, idOverride: '$_songPrefix$_libRecent:${s.videoId}')).toList();

      case _rootQueue:
        final q = onGetQueue?.call() ?? const <Song>[];
        final curId = _currentSong?.videoId;
        return [
          if (q.length > 1)
            const MediaItem(
              id: '${_actionPrefix}toggle_shuffle',
              title: '⇄ Toggle Shuffle',
              displaySubtitle: 'Randomize playback order',
              playable: true,
            ),
          if (q.length > 1)
            const MediaItem(
              id: '${_actionPrefix}clear_queue',
              title: '✕ Clear Upcoming Queue',
              displaySubtitle: 'Keep only current track',
              playable: true,
            ),
          ...q.asMap().entries.map((entry) {
            final s = entry.value;
            final isNow = s.videoId == curId;
            return _songToMediaItem(
              s,
              idOverride: '$_queuePrefix${entry.key}:${s.videoId}',
              subtitleOverride: isNow ? '▶ Now playing · ${s.artist}' : s.artist,
            );
          }),
        ];

      case _rootLyrics:
        final rec = _currentLyrics;
        final song = _currentSong;
        if (song == null) {
          return const [
            MediaItem(
              id: 'lyric:none',
              title: 'Nothing playing yet',
              displaySubtitle: 'Start a track to see synced lyrics',
              playable: false,
            ),
          ];
        }
        final header = MediaItem(
          id: '${_actionPrefix}toggle_lyrics',
          title: autoLyricsEnabled ? 'Immersive Lyrics: ON' : 'Immersive Lyrics: OFF',
          displaySubtitle: 'Tap to toggle live lyrics in Now Playing',
          playable: true,
        );
        if (rec == null || rec.lines.isEmpty) {
          return [
            header,
            const MediaItem(
              id: 'lyric:empty',
              title: 'Lyrics not available',
              displaySubtitle: 'Playing without synced lyrics',
              playable: false,
            ),
          ];
        }
        final startIdx = (_activeLyricIdx >= 6) ? _activeLyricIdx - 4 : 0;
        final endIdx = (startIdx + 24).clamp(0, rec.lines.length);
        return [
          header,
          ...rec.lines.sublist(startIdx, endIdx).asMap().entries.map((e) {
            final realIdx = startIdx + e.key;
            final line = e.value;
            final isNow = realIdx == _activeLyricIdx;
            final ms = ((line.time ?? 0) * 1000).round();
            return MediaItem(
              id: '$_lyricPrefix$ms',
              title: isNow ? '▶ ${line.text}' : line.text,
              displaySubtitle: isNow ? 'Current line · tap to replay' : song.name,
              playable: line.time != null,
              artUri: song.thumb.isNotEmpty ? Uri.tryParse(hiResThumb(song.thumb, size: 256)) : null,
            );
          }),
        ];

      case _rootControls:
        final shuffled = isShuffledProvider?.call() ?? false;
        final repeat = isRepeatOneProvider?.call() ?? false;
        final autoplay = isAutoplayProvider?.call() ?? true;
        final sleep = sleepTimerProvider?.call() ?? 'off';
        return [
          MediaItem(
            id: '${_actionPrefix}toggle_shuffle',
            title: 'Shuffle: ${shuffled ? 'ON' : 'OFF'}',
            displaySubtitle: 'Tap to toggle shuffle mode',
            playable: true,
          ),
          MediaItem(
            id: '${_actionPrefix}toggle_repeat',
            title: 'Repeat One: ${repeat ? 'ON' : 'OFF'}',
            displaySubtitle: 'Tap to loop current song',
            playable: true,
          ),
          MediaItem(
            id: '${_actionPrefix}toggle_autoplay',
            title: 'Autoplay: ${autoplay ? 'ON' : 'OFF'}',
            displaySubtitle: 'Automatically play next song',
            playable: true,
          ),
          MediaItem(
            id: '${_actionPrefix}toggle_lyrics',
            title: 'Live Lyrics in Car: ${autoLyricsEnabled ? 'ON' : 'OFF'}',
            displaySubtitle: 'Stream synced lyrics in Now Playing',
            playable: true,
          ),
          MediaItem(
            id: '${_actionPrefix}sleep_cycle',
            title: 'Sleep Timer: ${sleep == 'off' ? 'OFF' : (sleep == 'end' ? 'End of track' : '$sleep min')}',
            displaySubtitle: 'Tap to cycle Off → 15m → 30m → End',
            playable: true,
          ),
          const MediaItem(
            id: '${_actionPrefix}refresh_home',
            title: 'Refresh For You Feed',
            displaySubtitle: 'Load fresh mixes & recommendations',
            playable: true,
          ),
        ];

      default:
        if (parentMediaId.startsWith(_shelfPrefix)) {
          final songs = _sectionContext[parentMediaId] ?? const <Song>[];
          return songs.map((s) => _songToMediaItem(s, idOverride: '$_songPrefix$parentMediaId:${s.videoId}')).toList();
        }
        if (parentMediaId.startsWith(_playlistPrefix)) {
          final id = parentMediaId.substring(_playlistPrefix.length);
          final pls = onGetPlaylists?.call() ?? const <Playlist>[];
          final pl = pls.where((p) => p.id == id).firstOrNull;
          final songs = pl?.songs ?? const <Song>[];
          _rememberContext(parentMediaId, songs);
          return songs.map((s) => _songToMediaItem(s, idOverride: '$_songPrefix$parentMediaId:${s.videoId}')).toList();
        }
        if (parentMediaId.startsWith(_artistPrefix)) {
          final songs = _sectionContext[parentMediaId] ?? const <Song>[];
          return songs.map((s) => _songToMediaItem(s, idOverride: '$_songPrefix$parentMediaId:${s.videoId}')).toList();
        }
        if (parentMediaId.startsWith(_moodPrefix) ||
            parentMediaId.startsWith(_seedPrefix) ||
            parentMediaId.startsWith(_histPrefix)) {
          final query = parentMediaId.split(':').sublist(1).join(':');
          final results = await (onSearchSongs?.call(query) ?? Future.value(const <Song>[]));
          final key = 'qbrowse:$query';
          _rememberContext(key, results);
          return results.take(25).map((s) => _songToMediaItem(s, idOverride: '$_songPrefix$key:${s.videoId}')).toList();
        }
        return const [];
    }
  }

  @override
  Future<MediaItem?> getMediaItem(String mediaId) async {
    final vid = mediaId.split(':').last;
    final s = _knownSongs[vid];
    if (s == null) return null;
    return _songToMediaItem(s, idOverride: mediaId);
  }

  @override
  Future<List<MediaItem>> search(String query, [Map<String, dynamic>? extras]) async {
    final clean = query.trim();
    if (clean.isEmpty) return const [];
    try {
      final results = await (onSearchSongs?.call(clean) ?? Future.value(const <Song>[]));
      _rememberContext('search:$clean', results);
      return results
          .take(25)
          .map((s) => _songToMediaItem(s, idOverride: '${_songPrefix}search:$clean:${s.videoId}'))
          .toList();
    } catch (e) {
      debugPrint('Android Auto search error: $e');
      return const [];
    }
  }

  @override
  Future<void> playFromSearch(String query, [Map<String, dynamic>? extras]) async {
    final clean = query.trim();
    final low = clean.toLowerCase();
    if (clean.isEmpty) {
      await play();
      return;
    }
    if (low.contains('liked') || low.contains('favorite') || low.contains('favourite')) {
      final liked = onGetLikedSongs?.call() ?? const <Song>[];
      if (liked.isNotEmpty) {
        await onPlaySong?.call(liked.first, list: liked);
        return;
      }
    }
    if (low.contains('recent')) {
      final recent = onGetRecentSongs?.call() ?? const <Song>[];
      if (recent.isNotEmpty) {
        await onPlaySong?.call(recent.first, list: recent);
        return;
      }
    }
    try {
      final results = await (onSearchSongs?.call(clean) ?? Future.value(const <Song>[]));
      if (results.isNotEmpty) {
        await onPlaySong?.call(results.first, list: results);
      }
    } catch (e) {
      debugPrint('Android Auto playFromSearch error: $e');
    }
  }

  @override
  Future<void> playFromMediaId(String mediaId, [Map<String, dynamic>? extras]) async {
    if (mediaId.startsWith(_actionPrefix)) {
      final act = mediaId.substring(_actionPrefix.length);
      switch (act) {
        case 'toggle_lyrics':
          await customAction('toggle_lyrics');
        case 'toggle_shuffle':
          await customAction('toggle_shuffle');
        case 'toggle_repeat':
          await customAction('toggle_repeat');
        case 'toggle_autoplay':
          onToggleAutoplay?.call();
          notifyControlsChanged();
        case 'clear_queue':
          onClearQueue?.call();
          _notifyChildren(_rootQueue);
        case 'sleep_cycle':
          final cur = sleepTimerProvider?.call() ?? 'off';
          final next = switch (cur) {
            'off' => '15',
            '15' => '30',
            '30' => 'end',
            _ => 'off',
          };
          onSetSleepTimer?.call(next);
          notifyControlsChanged();
        case 'refresh_home':
          await onGetHomeSections?.call(force: true);
          _notifyChildren(_rootHome);
        case 'play_home_all':
          final list = _sectionContext['home:all'];
          if (list != null && list.isNotEmpty) {
            await onPlaySong?.call(list.first, list: list);
          }
        case 'shuffle_liked':
          final liked = onGetLikedSongs?.call() ?? const <Song>[];
          if (liked.isNotEmpty) {
            final copy = [...liked]..shuffle();
            if (!(isShuffledProvider?.call() ?? false)) onToggleShuffle?.call();
            await onPlaySong?.call(copy.first, list: copy);
          }
      }
      return;
    }
    if (mediaId.startsWith(_lyricPrefix)) {
      final ms = int.tryParse(mediaId.substring(_lyricPrefix.length));
      if (ms != null) await seek(Duration(milliseconds: ms));
      return;
    }
    if (mediaId.startsWith(_queuePrefix)) {
      final rest = mediaId.substring(_queuePrefix.length);
      final idx = int.tryParse(rest.split(':').first);
      if (idx != null) await onPlayQueueIndex?.call(idx);
      return;
    }
    if (mediaId.startsWith(_songPrefix)) {
      final rest = mediaId.substring(_songPrefix.length);
      final lastColon = rest.lastIndexOf(':');
      final contextKey = lastColon > 0 ? rest.substring(0, lastColon) : '';
      final videoId = lastColon > 0 ? rest.substring(lastColon + 1) : rest;
      final song = _knownSongs[videoId];
      if (song != null) {
        final ctxList = _sectionContext[contextKey];
        await onPlaySong?.call(song, list: ctxList);
      }
    }
  }

  @override
  Future<void> addQueueItem(MediaItem mediaItem) async {
    final vid = mediaItem.extras?['videoId']?.toString() ?? mediaItem.id.split(':').last;
    final song = _knownSongs[vid];
    if (song != null) onEnqueueSong?.call(song);
  }

  @override
  Future<void> skipToQueueItem(int index) async {
    await onPlayQueueIndex?.call(index);
  }

  @override
  Future<void> removeQueueItemAt(int index) async {
    onRemoveQueueIndex?.call(index);
  }

  @override
  Future<dynamic> customAction(String name, [Map<String, dynamic>? extras]) async {
    switch (name) {
      case 'toggle_lyrics':
        autoLyricsEnabled = !autoLyricsEnabled;
        onAutoLyricsChanged?.call(autoLyricsEnabled);
        _emitCurrentMediaItem();
        _notifyChildren(_rootLyrics);
        notifyControlsChanged();
        syncState(playing: _lastPlaying, loading: _lastLoading, position: _lastPos, duration: _lastDur, bufferedPosition: _lastBuf);
      case 'toggle_like':
        if (_currentSong != null) {
          onToggleLikeById?.call(_currentSong!.videoId);
          syncState(playing: _lastPlaying, loading: _lastLoading, position: _lastPos, duration: _lastDur, bufferedPosition: _lastBuf);
        }
      case 'toggle_shuffle':
        onToggleShuffle?.call();
        notifyControlsChanged();
        syncState(playing: _lastPlaying, loading: _lastLoading, position: _lastPos, duration: _lastDur, bufferedPosition: _lastBuf);
      case 'toggle_repeat':
        onToggleRepeat?.call();
        notifyControlsChanged();
        syncState(playing: _lastPlaying, loading: _lastLoading, position: _lastPos, duration: _lastDur, bufferedPosition: _lastBuf);
    }
    return null;
  }

  @override
  Future<void> onTaskRemoved() async {
    final active = (isPlayingProvider?.call() ?? false) || (isLoadingProvider?.call() ?? false);
    if (stopOnTaskRemoved || !active) {
      await stop();
    }
  }

  @override
  Future<void> play() async {
    await _setSessionActive(true);
    onPlay?.call();
  }

  @override
  Future<void> pause() async => onPause?.call();

  @override
  Future<void> stop() async {
    onStop?.call();
    await _setSessionActive(false);
    await super.stop();
  }

  @override
  Future<void> seek(Duration position) async => onSeekTo?.call(position);

  @override
  Future<void> skipToNext() async => onSkipNext?.call();

  @override
  Future<void> skipToPrevious() async => onSkipPrevious?.call();

  void disposeSubscriptions() {
    _noisySub?.cancel();
    _interruptSub?.cancel();
  }
}
