import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:media_kit/media_kit.dart' as mk;

import '../../data/services/audio_stream_service.dart';
import '../../data/services/background_audio_handler.dart';
import '../../data/services/mpv_ipc_backend.dart';
import '../../data/services/storage_service.dart';
import '../../data/services/yt_iframe_backend.dart';
import '../../domain/models/lyrics.dart';
import '../../domain/models/song.dart';

class PlayerViewModel extends ChangeNotifier {
  PlayerViewModel({
    required this._storage,
    required this._streamService,
    this.audioHandler,
    required this.onSongPlayed,
    required this.onMessage,
  }) {
    _init();
  }

  final StorageService _storage;
  final AudioStreamService _streamService;
  final ValoTuneAudioHandler? audioHandler;
  final void Function(Song song) onSongPlayed;
  final void Function(String msg) onMessage;

  String? _lastSyncedSongId;
  bool? _lastSyncedPlaying;
  bool? _lastSyncedLoading;
  DateTime _lastSyncedPosAt = DateTime.fromMillisecondsSinceEpoch(0);

  mk.Player? _player;
  final MpvIpcBackend _mpvIpc = MpvIpcBackend();
  final YtIframeBackend _yt = YtIframeBackend();
  final List<StreamSubscription<dynamic>> _subs = [];
  bool _useYt = false;
  bool _ytLoadedOnce = false;
  Future<bool>? _ytInitFuture;
  bool _mpvFallbackActive = false;
  bool get _isLinux => !kIsWeb && Platform.isLinux;

  List<Song> _queue = [];
  List<Song> get queue => List.unmodifiable(_queue);

  int _index = 0;
  int get index => _index;

  Song? _current;
  Song? get current => _current;

  bool _playing = false;
  bool get playing => _playing;

  bool _loading = false;
  bool get loading => _loading;

  bool _shuffled = false;
  bool get shuffled => _shuffled;

  bool _repeatOne = false;
  bool get repeatOne => _repeatOne;

  Duration _position = Duration.zero;
  Duration get position => _position;

  Duration _duration = Duration.zero;
  Duration get duration => _duration;

  double _volume = 70;
  double get volume => _volume;

  bool autoplay = true;
  bool skipUnavailable = true;
  bool resumeQueue = true;

  bool _sleepAtEnd = false;
  void setSleepAtEnd(bool v) => _sleepAtEnd = v;

  int _loadEpoch = 0;
  int _handledEndEpoch = -1;
  int _streamRecoveryAttempts = 0;
  int _consecutiveFailures = 0;
  bool _recoveringStream = false;
  DateTime _lastPersist = DateTime.fromMillisecondsSinceEpoch(0);
  double _lastAudibleVolume = 70;
  bool _disposed = false;
  int _lastSyncedQueueHash = 0;

  void _init() {
    final settings = _storage.loadSettings();
    _volume = settings.volume;
    autoplay = settings.autoplay;
    skipUnavailable = settings.skipUnavailable;
    resumeQueue = settings.resumeQueue;

    final handler = audioHandler;
    if (handler != null) {
      handler.isPlayingProvider = () => _playing;
      handler.isShuffledProvider = () => _shuffled;
      handler.onPlay = () {
        if (!_playing) unawaited(togglePlay());
      };
      handler.onPause = () {
        if (_playing) unawaited(pause());
      };
      handler.onStop = () => unawaited(pause());
      handler.onSkipNext = () => unawaited(next());
      handler.onSkipPrevious = () => unawaited(previous());
      handler.onSeekTo = (pos) => unawaited(seek(pos));
      handler.onToggleShuffle = toggleShuffle;
      handler.onPlaySong = (song, {list}) => play(song, list: list);
      handler.onPlayQueueIndex = playQueueIndex;
      handler.onRemoveQueueIndex = removeQueueIndex;
      handler.onEnqueueSong = (song) => enqueue([song]);
      handler.onGetQueue = () => _queue;
    }

    if (_isLinux) {
      // Avoid creating an in-process libmpv/libluajit-5.1 handle on Linux.
      // Use WebKitGTK YouTube IFrame API primarily and out-of-process mpv IPC as fallback.
      _subs.add(_yt.events.listen(_handleYtEvent));
      _subs.add(_mpvIpc.playingStream.listen((v) {
        if (_disposed || _useYt) return;
        _playing = v;
        notifyListeners();
      }));
      _subs.add(_mpvIpc.positionStream.listen((pos) {
        if (_disposed || _useYt) return;
        _position = pos;
        if (resumeQueue && DateTime.now().difference(_lastPersist).inSeconds >= 5) {
          _persistResume();
        }
        notifyListeners();
      }));
      _subs.add(_mpvIpc.durationStream.listen((dur) {
        if (_disposed || _useYt) return;
        if (dur > Duration.zero) {
          _duration = dur;
          notifyListeners();
        }
      }));
      _subs.add(_mpvIpc.completedStream.listen((done) {
        if (_disposed || _useYt || !done) return;
        _handlePotentialTrackEnd();
      }));
      _ytInitFuture = _yt.init();
      unawaited(_ytInitFuture!.then((ok) {
        if (ok) unawaited(_yt.setVolume(_volume));
      }));
    } else {
      try {
        final p = mk.Player(configuration: const mk.PlayerConfiguration(title: 'ValoTune'));
        _player = p;
        final platform = p.platform;
        if (platform is mk.NativePlayer) {
          unawaited(platform.setProperty('ytdl', 'no'));
          unawaited(platform.setProperty('network-timeout', '20'));
          unawaited(platform.setProperty('demuxer-lavf-o', 'reconnect=1,reconnect_streamed=1,reconnect_delay_max=5'));
          unawaited(platform.setProperty('cache', 'yes'));
          unawaited(platform.setProperty('demuxer-max-bytes', '33554432'));
        }
        p.setVolume(_volume);
        _subs.add(p.stream.playing.listen((v) {
          if (_disposed || _useYt) return;
          _playing = v;
          notifyListeners();
        }));
        _subs.add(p.stream.position.listen((pos) {
          if (_disposed || _useYt) return;
          _position = pos;
          if (resumeQueue && DateTime.now().difference(_lastPersist).inSeconds >= 5) {
            _persistResume();
          }
          notifyListeners();
        }));
        _subs.add(p.stream.duration.listen((dur) {
          if (_disposed || _useYt) return;
          if (dur > Duration.zero) {
            _duration = dur;
            notifyListeners();
          }
        }));
        _subs.add(p.stream.error.listen((err) {
          if (_disposed || _useYt) return;
          debugPrint('media_kit error: $err');
          // Attempt seamless recovery instead of letting mid-song playback silently end or skip.
          final msg = err.toLowerCase();
          if (!_loading &&
              !_recoveringStream &&
              _current != null &&
              (msg.contains('http') || msg.contains('open') || msg.contains('stream') || msg.contains('io') || msg.contains('eof') || msg.contains('network'))) {
            unawaited(_recoverStreamAtCurrentPosition());
          }
        }));
        _subs.add(p.stream.completed.listen((done) {
          if (_disposed || _useYt || !done) return;
          _handlePotentialTrackEnd();
        }));
      } catch (e) {
        debugPrint('Audio backend initialization warning: $e');
      }
    }

    if (resumeQueue) {
      final saved = _storage.loadResumeQueue();
      if (saved != null && saved.queue.isNotEmpty) {
        _queue = saved.queue;
        _index = saved.index;
        _current = _queue[_index];
        _position = Duration(milliseconds: (saved.positionSeconds * 1000).round());
        _duration = Duration(seconds: _current!.duration);
      }
    }
  }

  Future<void> play(Song song, {List<Song>? list}) async {
    final valid = (list != null && list.isNotEmpty ? list : [song])
        .where((s) => s.videoId.isNotEmpty)
        .toList();
    if (valid.isEmpty) return;

    _consecutiveFailures = 0;
    _queue = valid;
    final found = valid.indexWhere((s) => s.videoId == song.videoId);
    _index = found >= 0 ? found : 0;
    await _loadCurrent(playNow: true);
  }

  void enqueue(List<Song> songs) {
    final additions = songs
        .where((s) => s.videoId.isNotEmpty && !_queue.any((q) => q.videoId == s.videoId))
        .toList();
    if (additions.isEmpty) return;
    if (_current == null) {
      unawaited(play(additions.first, list: additions));
      return;
    }
    _queue = [..._queue, ...additions];
    _persistResume();
    notifyListeners();
  }

  void _handleYtEvent(YtPlayerEvent evt) {
    if (_disposed || !_useYt) return;
    final activeId = _current?.videoId;
    if (evt.videoId != null && evt.videoId!.isNotEmpty && activeId != null && evt.videoId != activeId) {
      return;
    }

    if (evt.duration != null && evt.duration! > 0) {
      _duration = Duration(milliseconds: (evt.duration! * 1000).round());
    }
    if (evt.time != null && evt.time! >= 0) {
      _position = Duration(milliseconds: (evt.time! * 1000).round());
    }

    switch (evt.ev) {
      case 'tick':
        _loading = evt.state == 3;
        _playing = evt.state == 1;
        if (resumeQueue && DateTime.now().difference(_lastPersist).inSeconds >= 5) {
          _persistResume();
        }
        notifyListeners();
      case 'state':
        final st = evt.state ?? -1;
        if (st == 1) {
          _loading = false;
          _playing = true;
          _consecutiveFailures = 0;
          notifyListeners();
        } else if (st == 2 || st == 5) {
          _loading = false;
          _playing = false;
          notifyListeners();
        } else if (st == 3) {
          _loading = true;
          notifyListeners();
        } else if (st == 0) {
          _loading = false;
          _playing = false;
          _handlePotentialTrackEnd();
        }
      case 'error':
        debugPrint('YT IFrame error code=${evt.code} for ${evt.videoId}');
        final song = _current;
        if (song != null && !_mpvFallbackActive) {
          _mpvFallbackActive = true;
          _useYt = false;
          unawaited(_yt.stop());
          unawaited(_loadWithMpv(
            song,
            epoch: _loadEpoch,
            playNow: true,
            startAt: _position,
          ));
        }
    }
  }

  Future<void> _loadCurrent({required bool playNow, Duration? startAt}) async {
    final song = _queue.isNotEmpty ? _queue[_index.clamp(0, _queue.length - 1)] : null;
    if (song == null) return;
    final epoch = ++_loadEpoch;
    _handledEndEpoch = -1;
    _streamRecoveryAttempts = 0;
    _recoveringStream = false;
    _current = song;
    _loading = true;
    _mpvFallbackActive = false;
    _position = startAt ?? Duration.zero;
    _duration = Duration(seconds: song.duration > 0 ? song.duration : 0);
    onSongPlayed(song);
    _persistResume();
    notifyListeners();

    final ytOk = _ytInitFuture != null ? await _ytInitFuture! : false;
    if (_disposed || epoch != _loadEpoch) return;

    if (ytOk && !_yt.apiFailed) {
      _useYt = true;
      _ytLoadedOnce = true;
      if (_isLinux) {
        unawaited(_mpvIpc.stop());
      } else {
        unawaited(_player?.pause());
      }
      await _yt.setVolume(_volume);
      final sent = await _yt.load(
        song.videoId,
        startSeconds: (startAt?.inMilliseconds ?? 0) / 1000.0,
        play: playNow,
      );
      if (sent) return;
    }

    _useYt = false;
    await _loadWithMpv(song, epoch: epoch, playNow: playNow, startAt: startAt);
  }

  Future<void> _loadWithMpv(
    Song song, {
    required int epoch,
    required bool playNow,
    Duration? startAt,
    bool forceRefresh = false,
  }) async {
    try {
      final source = await _streamService.resolveAudioSource(
        song.videoId,
        forceRefresh: forceRefresh,
      );
      if (_disposed || epoch != _loadEpoch) return;
      if (_isLinux) {
        final ok = await _mpvIpc.open(
          source.url,
          play: playNow,
          volume: _volume,
          startAt: startAt,
        );
        if (!ok) throw Exception('Out-of-process mpv failed to start');
      } else {
        final p = _player;
        if (p != null) {
          await p.open(
            mk.Media(
              source.url,
              httpHeaders: source.headers.isNotEmpty ? source.headers : null,
            ),
            play: playNow,
          );
          if (startAt != null && startAt > Duration.zero) {
            await p.seek(startAt);
          }
          await p.setVolume(_volume);
        }
      }
      _consecutiveFailures = 0;
      _loading = false;
      _recoveringStream = false;
      notifyListeners();
    } catch (e) {
      if (_disposed || epoch != _loadEpoch) return;
      debugPrint('Playback load error for ${song.videoId}: $e');
      _loading = false;
      _playing = false;
      _recoveringStream = false;
      _consecutiveFailures += 1;
      notifyListeners();
      if (skipUnavailable && _queue.length > 1 && _consecutiveFailures < _queue.length) {
        onMessage('That track is unavailable — skipping.');
        await next();
      } else {
        onMessage('Unable to stream this track right now.');
      }
    }
  }

  /// Recovers seamlessly from a premature EOF or mid-song HTTP drop without auto-skipping.
  Future<void> _recoverStreamAtCurrentPosition() async {
    final song = _current;
    if (_disposed || song == null || _recoveringStream) return;
    if (_streamRecoveryAttempts >= 3) {
      debugPrint('Stream recovery exhausted for ${song.videoId}');
      _handleTrackEnded();
      return;
    }
    _recoveringStream = true;
    _streamRecoveryAttempts += 1;
    final resumeAt = _position;
    final epoch = ++_loadEpoch;
    _handledEndEpoch = -1;
    _loading = true;
    notifyListeners();

    final backoffMs = 350 * _streamRecoveryAttempts;
    debugPrint('Recovering premature stream end for ${song.videoId} at ${resumeAt.inSeconds}s (attempt $_streamRecoveryAttempts/3)');
    await Future<void>.delayed(Duration(milliseconds: backoffMs));
    if (_disposed || epoch != _loadEpoch) return;

    await _loadWithMpv(
      song,
      epoch: epoch,
      playNow: true,
      startAt: resumeAt,
      forceRefresh: true,
    );
  }

  Future<void> togglePlay() async {
    if (_current == null && _queue.isNotEmpty) {
      await _loadCurrent(playNow: true, startAt: _position);
      return;
    }
    if (_current == null) return;
    if (_useYt) {
      if (!_ytLoadedOnce) {
        await _loadCurrent(playNow: true, startAt: _position);
      } else if (_playing) {
        await _yt.pause();
      } else {
        await _yt.play();
      }
      return;
    }
    if (_isLinux) {
      if (!_mpvIpc.hasMedia) {
        await _loadCurrent(playNow: true, startAt: _position);
      } else if (_playing) {
        await _mpvIpc.pause();
      } else {
        await _mpvIpc.play();
      }
      return;
    }
    final p = _player;
    if (p == null) {
      onMessage('Audio engine is unavailable on this system.');
      return;
    }
    // If restored from resume queue without having opened a media URL yet:
    if (p.state.playlist.medias.isEmpty) {
      await _loadCurrent(playNow: true, startAt: _position);
      return;
    }
    await p.playOrPause();
  }

  Future<void> pause() async {
    if (_useYt) {
      await _yt.pause();
    } else if (_isLinux) {
      await _mpvIpc.pause();
    } else {
      await _player?.pause();
    }
    _persistResume();
  }

  Future<void> seek(Duration target) async {
    final maxDur = _duration > Duration.zero ? _duration : target;
    final clamped = Duration(
      milliseconds: target.inMilliseconds.clamp(0, maxDur.inMilliseconds),
    );
    _position = clamped;
    notifyListeners();
    if (_useYt) {
      await _yt.seek(clamped);
    } else if (_isLinux) {
      await _mpvIpc.seek(clamped);
    } else {
      final p = _player;
      if (p != null && p.state.playlist.medias.isNotEmpty) {
        await p.seek(clamped);
      }
    }
    _persistResume();
  }

  Future<void> next() async {
    if (_queue.isEmpty) return;
    if (_shuffled && _queue.length > 1) {
      var nextIdx = _index;
      final nowMs = DateTime.now().microsecondsSinceEpoch;
      nextIdx = (nowMs % (_queue.length - 1));
      if (nextIdx >= _index) nextIdx += 1;
      _index = nextIdx;
    } else {
      _index = (_index + 1) % _queue.length;
    }
    await _loadCurrent(playNow: true);
  }

  Future<void> previous() async {
    if (_queue.isEmpty) return;
    if (_position.inSeconds > 4) {
      await seek(Duration.zero);
      return;
    }
    _index = (_index - 1 + _queue.length) % _queue.length;
    await _loadCurrent(playNow: true);
  }

  Future<void> playQueueIndex(int idx) async {
    if (idx < 0 || idx >= _queue.length) return;
    _index = idx;
    await _loadCurrent(playNow: true);
  }

  void removeQueueIndex(int idx) {
    if (idx < 0 || idx >= _queue.length) return;
    final nextQueue = [..._queue]..removeAt(idx);
    if (nextQueue.isEmpty) {
      _queue = [];
      _index = 0;
      _current = null;
      _playing = false;
      _position = Duration.zero;
      _duration = Duration.zero;
      if (_isLinux) {
        unawaited(_mpvIpc.stop());
      } else {
        _player?.stop();
      }
      unawaited(_yt.stop());
      _storage.clearResumeQueue();
      notifyListeners();
      return;
    }
    _queue = nextQueue;
    if (idx < _index) {
      _index -= 1;
    } else if (idx == _index) {
      _index = _index.clamp(0, _queue.length - 1);
      unawaited(_loadCurrent(playNow: _playing));
    }
    _persistResume();
    notifyListeners();
  }

  /// Reorders the queue using an already-adjusted target index (matching `onReorderItem`).
  void moveQueueItem(int oldIndex, int newIndex) {
    if (oldIndex < 0 || oldIndex >= _queue.length) return;
    final target = newIndex.clamp(0, _queue.length - 1);
    if (target == oldIndex) return;

    final nextQueue = [..._queue];
    final moved = nextQueue.removeAt(oldIndex);
    nextQueue.insert(target, moved);

    if (_index == oldIndex) {
      _index = target;
    } else if (oldIndex < _index && target >= _index) {
      _index -= 1;
    } else if (oldIndex > _index && target <= _index) {
      _index += 1;
    }
    _queue = nextQueue;
    _persistResume();
    notifyListeners();
  }

  void clearQueue() {
    if (_current == null) {
      _queue = [];
      _index = 0;
      _storage.clearResumeQueue();
    } else {
      _queue = [_current!];
      _index = 0;
      _persistResume();
    }
    notifyListeners();
  }

  void toggleShuffle() {
    _shuffled = !_shuffled;
    notifyListeners();
  }

  void setShuffle(bool value) {
    if (_shuffled == value) return;
    _shuffled = value;
    notifyListeners();
  }

  void toggleRepeat() {
    _repeatOne = !_repeatOne;
    notifyListeners();
  }

  void setRepeatOne(bool value) {
    if (_repeatOne == value) return;
    _repeatOne = value;
    notifyListeners();
  }

  Future<void> setVolume(double v) async {
    final safe = v.clamp(0.0, 100.0);
    if (safe > 0) _lastAudibleVolume = safe;
    _volume = safe;
    if (_useYt) {
      await _yt.setVolume(safe);
    } else if (_isLinux) {
      await _mpvIpc.setVolume(safe);
    } else {
      await _player?.setVolume(safe);
    }
    notifyListeners();
  }

  Future<void> toggleMute() async {
    if (_volume > 0) {
      _lastAudibleVolume = _volume;
      await setVolume(0);
    } else {
      await setVolume(_lastAudibleVolume > 0 ? _lastAudibleVolume : 70);
    }
  }

  void _handlePotentialTrackEnd() {
    if (_disposed || _loading || _recoveringStream) return;
    if (_handledEndEpoch == _loadEpoch) return;

    final song = _current;
    final wasTruncated = song != null && _streamService.consumeTruncatedFlag(song.videoId);
    final isPrematureEof = _duration.inSeconds > 15 &&
        _position < _duration - const Duration(seconds: 6);

    if ((wasTruncated || isPrematureEof) && song != null && !_useYt) {
      unawaited(_recoverStreamAtCurrentPosition());
      return;
    }

    _handledEndEpoch = _loadEpoch;
    _handleTrackEnded();
  }

  void _handleTrackEnded() {
    if (_sleepAtEnd) {
      _sleepAtEnd = false;
      pause();
      onMessage('Sleep timer finished at the end of the song.');
      return;
    }
    if (_repeatOne) {
      unawaited(seek(Duration.zero).then((_) {
        if (_useYt) {
          _yt.play();
        } else if (_isLinux) {
          _mpvIpc.play();
        } else {
          _player?.play();
        }
      }));
    } else if (autoplay) {
      unawaited(next());
    } else {
      _playing = false;
      notifyListeners();
    }
  }

  void _persistResume() {
    if (!resumeQueue || _queue.isEmpty) return;
    _lastPersist = DateTime.now();
    _storage.saveResumeQueue(_queue, _index, _position.inMilliseconds / 1000.0);
  }

  @override
  void notifyListeners() {
    _syncBackgroundHandler();
    super.notifyListeners();
  }

  void syncLyricsToCar(LyricsRecord? record) {
    audioHandler?.syncLyricsRecord(record);
  }

  void _syncBackgroundHandler() {
    final handler = audioHandler;
    if (handler == null || _disposed) return;
    final song = _current;
    final songId = song?.videoId;
    if (songId != _lastSyncedSongId) {
      _lastSyncedSongId = songId;
      handler.syncSong(song, duration: _duration > Duration.zero ? _duration : null);
    }
    final qHash = Object.hash(_index, Object.hashAll(_queue.map((s) => s.videoId)));
    if (qHash != _lastSyncedQueueHash) {
      _lastSyncedQueueHash = qHash;
      handler.syncQueue(_queue, currentIndex: _index);
    }
    final now = DateTime.now();
    if (_playing != _lastSyncedPlaying ||
        _loading != _lastSyncedLoading ||
        now.difference(_lastSyncedPosAt).inMilliseconds >= 750) {
      _lastSyncedPlaying = _playing;
      _lastSyncedLoading = _loading;
      _lastSyncedPosAt = now;
      handler.syncState(
        playing: _playing,
        loading: _loading,
        position: _position,
        duration: _duration,
      );
    }
  }

  @override
  void dispose() {
    _disposed = true;
    audioHandler?.disposeSubscriptions();
    for (final s in _subs) {
      s.cancel();
    }
    _player?.dispose();
    _mpvIpc.dispose();
    _yt.dispose();
    super.dispose();
  }
}
