import 'dart:async';
import 'dart:io';

import 'package:audio_service/audio_service.dart';
import 'package:audio_session/audio_session.dart';
import 'package:flutter/foundation.dart';

import '../../domain/models/lyrics.dart';
import '../../domain/models/song.dart';

/// Platform media-session, foreground-service, and **Android Auto** handler:
/// - Keeps foreground service alive while minimized or paused so OS doesn't kill audio
/// - Activates `AudioSession` with `music` usage for proper audio focus & ducking
/// - Handles `becomingNoisy` (headphone unplug) & phone call interruptions
/// - Full Android Auto `MediaBrowserServiceCompat` integration:
///   - Browsable root tabs: For You (`vt_home`), Library (`vt_library`), Queue (`vt_queue`), Lyrics (`vt_lyrics`)
///   - In-car search & voice commands (`search` + `playFromSearch`)
///   - Live queue sync, `addQueueItem`, `skipToQueueItem`, `removeQueueItemAt`
///   - Custom car-screen actions: Toggle Live Lyrics, Like/Unlike, Shuffle
///   - Glanceable real-time synced lyric teleprompter streamed straight into Android Auto
///     Now Playing (`displaySubtitle` / `displayDescription` / `artist`) and browsable `Lyrics` tab
///     with tap-to-seek on every timestamped line!
class ValoTuneAudioHandler extends BaseAudioHandler with SeekHandler, QueueHandler {
  VoidCallback? onPlay;
  VoidCallback? onPause;
  VoidCallback? onStop;
  VoidCallback? onSkipNext;
  VoidCallback? onSkipPrevious;
  ValueChanged<Duration>? onSeekTo;
  bool Function()? isPlayingProvider;
  bool Function()? isShuffledProvider;
  bool Function(String videoId)? isLikedProvider;
  VoidCallback? onToggleShuffle;
  ValueChanged<String>? onToggleLikeById;
  Future<void> Function(Song song, {List<Song>? list})? onPlaySong;
  Future<void> Function(int index)? onPlayQueueIndex;
  ValueChanged<int>? onRemoveQueueIndex;
  ValueChanged<Song>? onEnqueueSong;
  Future<List<Song>> Function(String query)? onSearchSongs;
  Future<List<Song>> Function()? onGetHomeSongs;
  List<Song> Function()? onGetLikedSongs;
  List<Song> Function()? onGetRecentSongs;
  List<Playlist> Function()? onGetPlaylists;
  List<Song> Function()? onGetQueue;
  ValueChanged<bool>? onAutoLyricsChanged;

  bool stopOnTaskRemoved = false;
  bool autoLyricsEnabled = true;

  static const _rootHome = 'vt_home';
  static const _rootLibrary = 'vt_library';
  static const _rootQueue = 'vt_queue';
  static const _rootLyrics = 'vt_lyrics';
  static const _libLiked = 'vt_liked';
  static const _libRecent = 'vt_recent';
  static const _playlistPrefix = 'vt_pl:';
  static const _songPrefix = 'song:';
  static const _queuePrefix = 'q:';
  static const _lyricPrefix = 'lyric:';

  static const _contentStyleBrowsable = 'android.media.browse.CONTENT_STYLE_BROWSABLE_HINT';
  static const _contentStylePlayable = 'android.media.browse.CONTENT_STYLE_PLAYABLE_HINT';
  static const _styleList = 1;
  static const _styleGrid = 2;

  AudioSession? _session;
  bool _sessionConfigured = false;
  StreamSubscription<void>? _noisySub;
  StreamSubscription<AudioInterruptionEvent>? _interruptSub;
  bool _resumeAfterInterrupt = false;

  Song? _currentSong;
  Duration? _currentDuration;
  LyricsRecord? _currentLyrics;
  int _activeLyricIdx = -1;
  final Map<String, Song> _knownSongs = {};
  final Map<String, List<Song>> _sectionContext = {};
  DateTime _lastLyricsTreeNotify = DateTime.fromMillisecondsSinceEpoch(0);
  bool _lastPlaying = false;
  bool _lastLoading = false;
  Duration _lastPos = Duration.zero;
  Duration _lastDur = Duration.zero;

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
              _resumeAfterInterrupt = isPlayingProvider?.call() ?? false;
              onPause?.call();
            case AudioInterruptionType.duck:
              break;
          }
        } else if (_resumeAfterInterrupt && event.type == AudioInterruptionType.pause) {
          _resumeAfterInterrupt = false;
          onPlay?.call();
        }
      });
    } catch (e) {
      debugPrint('AudioSession configure warning: $e');
    }
  }

  MediaItem _songToMediaItem(Song song, {String? idOverride, Duration? duration, String? subtitleOverride, String? descriptionOverride}) {
    _knownSongs[song.videoId] = song;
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
      descriptionOverride: nextLine ?? (liveLine != null ? song.artist : song.artist),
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
      if (autoLyricsEnabled) {
        _emitCurrentMediaItem();
      }
      final now = DateTime.now();
      if (now.difference(_lastLyricsTreeNotify).inMilliseconds >= 700) {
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

  void syncState({
    required bool playing,
    required bool loading,
    required Duration position,
    required Duration duration,
  }) {
    _lastPlaying = playing;
    _lastLoading = loading;
    _lastPos = position;
    _lastDur = duration;
    if (playing) {
      unawaited(_session?.setActive(true));
    }
    syncLyricsPosition(position);

    final liked = _currentSong != null && (isLikedProvider?.call(_currentSong!.videoId) ?? false);
    final shuffled = isShuffledProvider?.call() ?? false;
    final activeIdx = onGetQueue?.call().indexWhere((s) => s.videoId == _currentSong?.videoId) ?? -1;

    playbackState.add(
      PlaybackState(
        controls: [
          MediaControl.skipToPrevious,
          playing ? MediaControl.pause : MediaControl.play,
          MediaControl.skipToNext,
          MediaControl.custom(
            androidIcon: 'drawable/ic_auto_lyrics',
            label: autoLyricsEnabled ? 'Lyrics On' : 'Lyrics Off',
            name: 'toggle_lyrics',
          ),
          MediaControl.custom(
            androidIcon: 'drawable/ic_auto_like',
            label: liked ? 'Liked' : 'Like',
            name: 'toggle_like',
          ),
          MediaControl.custom(
            androidIcon: 'drawable/ic_auto_shuffle',
            label: shuffled ? 'Shuffle On' : 'Shuffle Off',
            name: 'toggle_shuffle',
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
        bufferedPosition: position,
        speed: playing ? 1.0 : 0.0,
        queueIndex: activeIdx >= 0 ? activeIdx : null,
      ),
    );
  }

  @override
  Future<List<MediaItem>> getChildren(String parentMediaId, [Map<String, dynamic>? options]) async {
    switch (parentMediaId) {
      case AudioService.browsableRootId:
        return [
          const MediaItem(
            id: _rootHome,
            title: 'For You',
            displaySubtitle: 'ValoTune recommendations',
            playable: false,
            extras: {_contentStylePlayable: _styleList},
          ),
          const MediaItem(
            id: _rootLibrary,
            title: 'Library',
            displaySubtitle: 'Liked, recent & playlists',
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
            displaySubtitle: autoLyricsEnabled ? 'Live sync active' : 'Tap to view song lyrics',
            playable: false,
            extras: const {_contentStylePlayable: _styleList},
          ),
        ];

      case _rootHome:
        final home = await (onGetHomeSongs?.call() ?? Future.value(const <Song>[]));
        _sectionContext[_rootHome] = home;
        return home.take(25).map((s) => _songToMediaItem(s, idOverride: '$_songPrefix$_rootHome:${s.videoId}')).toList();

      case _rootLibrary:
        final liked = onGetLikedSongs?.call() ?? const <Song>[];
        final recent = onGetRecentSongs?.call() ?? const <Song>[];
        final pls = onGetPlaylists?.call() ?? const <Playlist>[];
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
          ...pls.map((p) => MediaItem(
                id: '$_playlistPrefix${p.id}',
                title: p.name,
                displaySubtitle: '${p.songs.length} songs',
                playable: false,
              )),
        ];

      case _libLiked:
        final liked = onGetLikedSongs?.call() ?? const <Song>[];
        _sectionContext[_libLiked] = liked;
        return liked.map((s) => _songToMediaItem(s, idOverride: '$_songPrefix$_libLiked:${s.videoId}')).toList();

      case _libRecent:
        final recent = onGetRecentSongs?.call() ?? const <Song>[];
        _sectionContext[_libRecent] = recent;
        return recent.map((s) => _songToMediaItem(s, idOverride: '$_songPrefix$_libRecent:${s.videoId}')).toList();

      case _rootQueue:
        final q = onGetQueue?.call() ?? const <Song>[];
        final curId = _currentSong?.videoId;
        return q.asMap().entries.map((entry) {
          final s = entry.value;
          final isNow = s.videoId == curId;
          return _songToMediaItem(
            s,
            idOverride: '$_queuePrefix${entry.key}:${s.videoId}',
            subtitleOverride: isNow ? '▶ Now playing · ${s.artist}' : s.artist,
          );
        }).toList();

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
          id: 'action:toggle_lyrics',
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

      default:
        if (parentMediaId.startsWith(_playlistPrefix)) {
          final id = parentMediaId.substring(_playlistPrefix.length);
          final pls = onGetPlaylists?.call() ?? const <Playlist>[];
          final pl = pls.where((p) => p.id == id).firstOrNull;
          final songs = pl?.songs ?? const <Song>[];
          _sectionContext[parentMediaId] = songs;
          return songs.map((s) => _songToMediaItem(s, idOverride: '$_songPrefix$parentMediaId:${s.videoId}')).toList();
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
      _sectionContext['search:$clean'] = results;
      return results.take(20).map((s) => _songToMediaItem(s, idOverride: '${_songPrefix}search:$clean:${s.videoId}')).toList();
    } catch (e) {
      debugPrint('Android Auto search error: $e');
      return const [];
    }
  }

  @override
  Future<void> playFromSearch(String query, [Map<String, dynamic>? extras]) async {
    final clean = query.trim();
    if (clean.isEmpty) {
      await play();
      return;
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
    if (mediaId == 'action:toggle_lyrics') {
      autoLyricsEnabled = !autoLyricsEnabled;
      onAutoLyricsChanged?.call(autoLyricsEnabled);
      _emitCurrentMediaItem();
      _notifyChildren(_rootLyrics);
      syncState(playing: _lastPlaying, loading: _lastLoading, position: _lastPos, duration: _lastDur);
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
        syncState(playing: _lastPlaying, loading: _lastLoading, position: _lastPos, duration: _lastDur);
      case 'toggle_like':
        if (_currentSong != null) {
          onToggleLikeById?.call(_currentSong!.videoId);
          syncState(playing: _lastPlaying, loading: _lastLoading, position: _lastPos, duration: _lastDur);
        }
      case 'toggle_shuffle':
        onToggleShuffle?.call();
        syncState(playing: _lastPlaying, loading: _lastLoading, position: _lastPos, duration: _lastDur);
    }
    return null;
  }

  @override
  Future<void> onTaskRemoved() async {
    final isPlaying = isPlayingProvider?.call() ?? false;
    if (stopOnTaskRemoved || !isPlaying) {
      await stop();
    }
    // Otherwise keep foreground service alive so music continues playing
    // when app is swiped away or minimized.
  }

  @override
  Future<void> play() async {
    await _session?.setActive(true);
    onPlay?.call();
  }

  @override
  Future<void> pause() async => onPause?.call();

  @override
  Future<void> stop() async {
    onStop?.call();
    await _session?.setActive(false);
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
