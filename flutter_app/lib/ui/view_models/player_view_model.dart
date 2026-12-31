import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:media_kit/media_kit.dart' as mk;
import 'package:wakelock_plus/wakelock_plus.dart';

import '../../data/services/audio_stream_service.dart';
import '../../data/services/background_audio_handler.dart';
import '../../data/services/mpv_ipc_backend.dart';
import '../../data/services/storage_service.dart';
import '../../data/services/yt_iframe_backend.dart';
import '../../domain/models/lyrics.dart';
import '../../domain/models/song.dart';

/// High-performance audio controller designed for **instant track switching** and **zero UI lag**:
/// - Separates high-frequency ticks (`positionNotifier`, `durationNotifier`, `bufferedNotifier`)
///   from structural `ChangeNotifier` state so Android TV / Home / Settings NEVER rebuild 4×/sec.
/// - Prefetches upcoming queue tracks (+1, +2, and previous) in the background.
/// - Fisher-Yates shuffle history stack so Next never ping-pongs and Previous walks history.
/// - Hardened failure recovery: resets consecutive failure counter ONLY once playback actually
///   advances, handles HTTP 403/410/timeout/demuxer errors, and pauses even while buffering.
/// - Wires `keepScreenAwake` via `WakelockPlus` and audio ducking from `AudioSession`.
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

  /// High-frequency tick notifiers (listen with `ValueListenableBuilder` only where needed!).
  final ValueNotifier<Duration> positionNotifier = ValueNotifier(Duration.zero);
  final ValueNotifier<Duration> durationNotifier = ValueNotifier(Duration.zero);
  final ValueNotifier<Duration> bufferedNotifier = ValueNotifier(Duration.zero);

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

  final List<int> _shuffleHistory = [];
  final List<int> _shuffleBag = [];
  final math.Random _rng = math.Random();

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

  Duration get position => positionNotifier.value;
  Duration get duration => durationNotifier.value;
  Duration get buffered => bufferedNotifier.value;

  double _volume = 70;
  double get volume => _volume;
  double _duckFactor = 1.0;

  bool autoplay = true;
  bool skipUnavailable = true;
  bool resumeQueue = true;
  bool prefetchEnabled = true;
  bool keepScreenAwake = false;
  bool _wakelockActive = false;

  String get audioQuality => _streamService.audioQuality;
  set audioQuality(String q) {
    if (_streamService.audioQuality != q) {
      _streamService.audioQuality = q;
      _prefetchWindow();
    }
  }

  Future<StreamDiagnostics> getDiagnostics() => _streamService.getDiagnostics();

  void clearStreamCache() {
    _streamService.clearCache();
    onMessage('Audio cache & tokens refreshed.');
  }

  Future<void> testCurrentOrSamplePlayback() async {
    final target = _current?.videoId.isNotEmpty == true ? _current!.videoId : 'dQw4w9WgXcQ';
    try {
      final src = await _streamService.resolveAudioSource(target, forceRefresh: true);
      onMessage('Audio OK via ${src.sourceName} in ${src.resolveMs}ms');
    } catch (e) {
      onMessage('Audio test failed: ${e.toString().replaceFirst('Exception: ', '')}');
    }
  }

  bool _sleepAtEnd = false;
  void setSleepAtEnd(bool v) => _sleepAtEnd = v;

  int _loadEpoch = 0;
  int _handledEndEpoch = -1;
  int _streamRecoveryAttempts = 0;
  int _consecutiveFailures = 0;
  bool _recoveringStream = false;
  bool _pauseRequestedDuringLoad = false;
  bool _trackConfirmedHealthy = false;
  DateTime _lastPersist = DateTime.fromMillisecondsSinceEpoch(0);
  double _lastAudibleVolume = 70;
  bool _disposed = false;
  int _lastSyncedQueueHash = 0;

  double get _effectiveVolume => (_volume * _duckFactor).clamp(0.0, 100.0);

  void _init() {
    final settings = _storage.loadSettings();
    _volume = settings.volume;
    autoplay = settings.autoplay;
    skipUnavailable = settings.skipUnavailable;
    resumeQueue = settings.resumeQueue;
    prefetchEnabled = settings.prefetchNext;
    keepScreenAwake = settings.keepScreenAwake;
    _streamService.audioQuality = settings.audioQuality;

    final handler = audioHandler;
    if (handler != null) {
      handler.isPlayingProvider = () => _playing;
      handler.isLoadingProvider = () => _loading;
      handler.isShuffledProvider = () => _shuffled;
      handler.isRepeatOneProvider = () => _repeatOne;
      handler.isAutoplayProvider = () => autoplay;
      handler.onPlay = () {
        _pauseRequestedDuringLoad = false;
        if (!_playing) unawaited(togglePlay());
      };
      handler.onPause = () {
        // Pause even if still buffering (`_loading == true`) so headphone unplug / calls
        // never let audio blast out when buffering finishes.
        if (_loading) _pauseRequestedDuringLoad = true;
        unawaited(pause());
      };
      handler.onStop = () {
        _pauseRequestedDuringLoad = true;
        unawaited(pause());
      };
      handler.onSkipNext = () => unawaited(next());
      handler.onSkipPrevious = () => unawaited(previous());
      handler.onSeekTo = (pos) => unawaited(seek(pos));
      handler.onDuckFactorChanged = (factor) {
        _duckFactor = factor.clamp(0.1, 1.0);
        unawaited(_applyEffectiveVolume());
      };
      handler.onToggleShuffle = toggleShuffle;
      handler.onToggleRepeat = toggleRepeat;
      handler.onClearQueue = clearQueue;
      handler.onPlaySong = (song, {list}) => play(song, list: list);
      handler.onPlayQueueIndex = playQueueIndex;
      handler.onRemoveQueueIndex = removeQueueIndex;
      handler.onEnqueueSong = (song) => enqueue([song]);
      handler.onGetQueue = () => _queue;
    }

    if (_isLinux) {
      _subs.add(_yt.events.listen(_handleYtEvent));
      _subs.add(_mpvIpc.playingStream.listen((v) {
        if (_disposed || _useYt) return;
        if (_playing != v) {
          _playing = v;
          _syncWakelock();
          notifyListeners();
        }
      }));
      _subs.add(_mpvIpc.positionStream.listen((pos) {
        if (_disposed || _useYt) return;
        _updatePosition(pos);
      }));
      _subs.add(_mpvIpc.durationStream.listen((dur) {
        if (_disposed || _useYt) return;
        if (dur > Duration.zero && durationNotifier.value != dur) {
          durationNotifier.value = dur;
        }
      }));
      _subs.add(_mpvIpc.errorStream.listen((err) {
        if (_disposed || _useYt || _loading || _recoveringStream || _current == null) return;
        debugPrint('mpv IPC error: $err');
        unawaited(_recoverStreamAtCurrentPosition());
      }));
      _subs.add(_mpvIpc.completedStream.listen((done) {
        if (_disposed || _useYt || !done) return;
        _handlePotentialTrackEnd();
      }));
      _ytInitFuture = _yt.init();
      unawaited(_ytInitFuture!.then((ok) {
        if (ok) unawaited(_yt.setVolume(_effectiveVolume));
      }));
    } else {
      try {
        final p = mk.Player(configuration: const mk.PlayerConfiguration(title: 'ValoTune'));
        _player = p;
        final platform = p.platform;
        if (platform is mk.NativePlayer) {
          unawaited(platform.setProperty('ytdl', 'no'));
          unawaited(platform.setProperty('network-timeout', '15'));
          unawaited(platform.setProperty('demuxer-lavf-o', 'reconnect=1,reconnect_streamed=1,reconnect_delay_max=5'));
          unawaited(platform.setProperty('cache', 'yes'));
          unawaited(platform.setProperty('demuxer-max-bytes', '33554432'));
        }
        p.setVolume(_effectiveVolume);
        _subs.add(p.stream.playing.listen((v) {
          if (_disposed || _useYt) return;
          if (_playing != v) {
            _playing = v;
            _syncWakelock();
            notifyListeners();
          }
        }));
        _subs.add(p.stream.position.listen((pos) {
          if (_disposed || _useYt) return;
          _updatePosition(pos);
        }));
        _subs.add(p.stream.duration.listen((dur) {
          if (_disposed || _useYt) return;
          if (dur > Duration.zero && durationNotifier.value != dur) {
            durationNotifier.value = dur;
          }
        }));
        _subs.add(p.stream.buffer.listen((buf) {
          if (_disposed || _useYt) return;
          if (buf >= Duration.zero) bufferedNotifier.value = buf;
        }));
        _subs.add(p.stream.error.listen((err) {
          if (_disposed || _useYt) return;
          debugPrint('media_kit error: $err');
          final msg = err.toLowerCase();
          if (!_loading &&
              !_recoveringStream &&
              _current != null &&
              (msg.contains('403') ||
                  msg.contains('410') ||
                  msg.contains('404') ||
                  msg.contains('forbidden') ||
                  msg.contains('failed to open') ||
                  msg.contains('connection reset') ||
                  msg.contains('end of file') ||
                  msg.contains('timeout') ||
                  msg.contains('demuxer') ||
                  msg.contains('http error'))) {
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
        positionNotifier.value = Duration(milliseconds: (saved.positionSeconds * 1000).round());
        durationNotifier.value = Duration(seconds: _current!.duration);
      }
    }
  }

  void _updatePosition(Duration pos) {
    positionNotifier.value = pos;
    // Mark track healthy, reset failure counter, and only THEN quietly prefetch the next song.
    if (!_trackConfirmedHealthy && _playing && pos.inMilliseconds >= 1500) {
      _trackConfirmedHealthy = true;
      _consecutiveFailures = 0;
      _prefetchWindow();
    }
    final now = DateTime.now();
    if (resumeQueue && now.difference(_lastPersist).inSeconds >= 8) {
      _lastPersist = now;
      unawaited(_storage.saveResumePosition(pos.inMilliseconds / 1000.0));
    }
    // Sync Android Auto / OS notification state without triggering full Flutter UI rebuilds.
    if (now.difference(_lastSyncedPosAt).inMilliseconds >= 900) {
      _syncBackgroundHandler();
    }
  }

  void updateWakelockPreference(bool enabled) {
    keepScreenAwake = enabled;
    _syncWakelock();
  }

  void _syncWakelock() {
    if (kIsWeb) return;
    final want = keepScreenAwake && _playing;
    if (want == _wakelockActive) return;
    _wakelockActive = want;
    unawaited((want ? WakelockPlus.enable() : WakelockPlus.disable()).catchError((_) {}));
  }

  Future<void> _applyEffectiveVolume() async {
    final eff = _effectiveVolume;
    if (_useYt) {
      await _yt.setVolume(eff);
    } else if (_isLinux) {
      await _mpvIpc.setVolume(eff);
    } else {
      await _player?.setVolume(eff);
    }
  }

  void prefetchHints(Iterable<String> videoIds) {
    if (!prefetchEnabled) return;
    _streamService.prefetch(videoIds.take(3));
  }

  void _prefetchWindow() {
    if (!prefetchEnabled || _queue.length < 2) return;
    final ids = <String>[];
    final nextIdx = _shuffled && _shuffleBag.isNotEmpty
        ? _shuffleBag.last
        : (_index + 1) % _queue.length;
    if (nextIdx >= 0 && nextIdx < _queue.length && nextIdx != _index) {
      ids.add(_queue[nextIdx].videoId);
    }
    if (_queue.length > 2) {
      final secondIdx = (_index + 2) % _queue.length;
      if (secondIdx != _index && !ids.contains(_queue[secondIdx].videoId)) {
        ids.add(_queue[secondIdx].videoId);
      }
    }
    if (ids.isNotEmpty) _streamService.prefetch(ids);
  }

  void _rebuildShuffleBag() {
    _shuffleBag
      ..clear()
      ..addAll(List.generate(_queue.length, (i) => i).where((i) => i != _index));
    _shuffleBag.shuffle(_rng);
  }

  Future<void> play(Song song, {List<Song>? list}) async {
    final valid = (list != null && list.isNotEmpty ? list : [song])
        .where((s) => s.videoId.isNotEmpty)
        .toList();
    if (valid.isEmpty) return;

    _consecutiveFailures = 0;
    _pauseRequestedDuringLoad = false;
    _shuffleHistory.clear();
    _queue = valid;
    final found = valid.indexWhere((s) => s.videoId == song.videoId);
    _index = found >= 0 ? found : 0;
    if (_shuffled) _rebuildShuffleBag();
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
    final startLen = _queue.length;
    _queue = [..._queue, ...additions];
    if (_shuffled) {
      for (var i = startLen; i < _queue.length; i++) {
        _shuffleBag.add(i);
      }
      _shuffleBag.shuffle(_rng);
    }
    _persistResume(fullQueue: true);
    _prefetchWindow();
    notifyListeners();
  }

  void _handleYtEvent(YtPlayerEvent evt) {
    if (_disposed || !_useYt) return;
    final activeId = _current?.videoId;
    if (evt.videoId != null && evt.videoId!.isNotEmpty && activeId != null && evt.videoId != activeId) {
      return;
    }

    if (evt.duration != null && evt.duration! > 0) {
      durationNotifier.value = Duration(milliseconds: (evt.duration! * 1000).round());
    }
    if (evt.time != null && evt.time! >= 0) {
      _updatePosition(Duration(milliseconds: (evt.time! * 1000).round()));
    }

    switch (evt.ev) {
      case 'tick':
        final nextLoad = evt.state == 3;
        final nextPlay = evt.state == 1;
        if (nextLoad != _loading || nextPlay != _playing) {
          _loading = nextLoad;
          _playing = nextPlay;
          _syncWakelock();
          notifyListeners();
        }
      case 'state':
        final st = evt.state ?? -1;
        if (st == 1) {
          _loading = false;
          _playing = true;
          _syncWakelock();
          notifyListeners();
        } else if (st == 2 || st == 5) {
          _loading = false;
          _playing = false;
          _syncWakelock();
          notifyListeners();
        } else if (st == 3) {
          _loading = true;
          notifyListeners();
        } else if (st == 0) {
          _loading = false;
          _playing = false;
          _syncWakelock();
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
            playNow: !_pauseRequestedDuringLoad,
            startAt: positionNotifier.value,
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
    _trackConfirmedHealthy = false;
    _pauseRequestedDuringLoad = !playNow;
    _current = song;
    _loading = true;
    _playing = false;
    _mpvFallbackActive = false;
    positionNotifier.value = startAt ?? Duration.zero;
    durationNotifier.value = Duration(seconds: song.duration > 0 ? song.duration : 0);
    bufferedNotifier.value = Duration.zero;
    // Immediately silence the previous track so the user never hears the old song
    // while the new track resolves.
    if (_useYt) {
      unawaited(_yt.pause());
    } else if (_isLinux) {
      unawaited(_mpvIpc.pause());
    } else {
      unawaited(_player?.pause());
    }
    _syncWakelock();
    onSongPlayed(song);
    _persistResume(fullQueue: true);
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
      await _yt.setVolume(_effectiveVolume);
      final sent = await _yt.load(
        song.videoId,
        startSeconds: (startAt?.inMilliseconds ?? 0) / 1000.0,
        play: playNow && !_pauseRequestedDuringLoad,
      );
      if (sent) {
        _loading = false;
        notifyListeners();
        return;
      }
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
      final shouldPlay = playNow && !_pauseRequestedDuringLoad;
      if (_isLinux) {
        final ok = await _mpvIpc.open(
          source.url,
          headers: source.headers,
          play: shouldPlay,
          volume: _effectiveVolume,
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
            play: shouldPlay,
          );
          if (_disposed || epoch != _loadEpoch) return;
          if (startAt != null && startAt > Duration.zero) {
            await p.seek(startAt);
          }
          await p.setVolume(_effectiveVolume);
        }
      }
      _loading = false;
      _recoveringStream = false;
      _syncWakelock();
      notifyListeners();
    } catch (e) {
      if (_disposed || epoch != _loadEpoch) return;
      if (!forceRefresh) {
        debugPrint('Retrying stream resolution for ${song.videoId} after error: $e');
        await _loadWithMpv(
          song,
          epoch: epoch,
          playNow: playNow,
          startAt: startAt,
          forceRefresh: true,
        );
        return;
      }
      debugPrint('Playback load error for ${song.videoId}: $e');
      _loading = false;
      _playing = false;
      _recoveringStream = false;
      _consecutiveFailures += 1;
      _syncWakelock();
      notifyListeners();
      if (skipUnavailable && _queue.length > 1 && _consecutiveFailures < _queue.length) {
        onMessage('Track unavailable — skipping.');
        await next(fromAutoSkip: true);
      } else {
        onMessage('Unable to stream this track right now. Tap refresh in Settings to reset audio.');
      }
    }
  }

  /// Recovers seamlessly from a premature EOF or mid-song HTTP drop without auto-skipping.
  Future<void> _recoverStreamAtCurrentPosition() async {
    final song = _current;
    if (_disposed || song == null || _recoveringStream) return;
    if (_streamRecoveryAttempts >= 2) {
      debugPrint('Stream recovery exhausted for ${song.videoId}');
      _handledEndEpoch = _loadEpoch;
      _handleTrackEnded();
      return;
    }
    _recoveringStream = true;
    _streamRecoveryAttempts += 1;
    final resumeAt = positionNotifier.value;
    final epoch = ++_loadEpoch;
    _handledEndEpoch = -1;
    _loading = true;
    notifyListeners();

    final backoffMs = 250 * _streamRecoveryAttempts;
    await Future<void>.delayed(Duration(milliseconds: backoffMs));
    if (_disposed || epoch != _loadEpoch) return;

    await _loadWithMpv(
      song,
      epoch: epoch,
      playNow: !_pauseRequestedDuringLoad,
      startAt: resumeAt,
      forceRefresh: true,
    );
  }

  Future<void> togglePlay() async {
    if (_current == null && _queue.isNotEmpty) {
      await _loadCurrent(playNow: true, startAt: positionNotifier.value);
      return;
    }
    if (_current == null) return;
    _pauseRequestedDuringLoad = _playing;
    if (_useYt) {
      if (!_ytLoadedOnce) {
        await _loadCurrent(playNow: true, startAt: positionNotifier.value);
      } else if (_playing) {
        await _yt.pause();
      } else {
        await _yt.play();
      }
      return;
    }
    if (_isLinux) {
      if (!_mpvIpc.hasMedia) {
        await _loadCurrent(playNow: true, startAt: positionNotifier.value);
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
    if (p.state.playlist.medias.isEmpty) {
      await _loadCurrent(playNow: true, startAt: positionNotifier.value);
      return;
    }
    await p.playOrPause();
  }

  Future<void> pause() async {
    _pauseRequestedDuringLoad = true;
    if (_useYt) {
      await _yt.pause();
    } else if (_isLinux) {
      await _mpvIpc.pause();
    } else {
      await _player?.pause();
    }
    _playing = false;
    _syncWakelock();
    await _storage.saveResumePosition(positionNotifier.value.inMilliseconds / 1000.0);
    notifyListeners();
  }

  Future<void> seek(Duration target) async {
    final maxDur = durationNotifier.value > Duration.zero ? durationNotifier.value : target;
    final clamped = Duration(
      milliseconds: target.inMilliseconds.clamp(0, maxDur.inMilliseconds),
    );
    positionNotifier.value = clamped;
    _syncBackgroundHandler(forcePos: true);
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
    await _storage.saveResumePosition(clamped.inMilliseconds / 1000.0);
  }

  Future<void> next({bool fromAutoSkip = false}) async {
    if (_queue.isEmpty) return;
    if (!fromAutoSkip) _consecutiveFailures = 0;
    if (_queue.length > 1) {
      _shuffleHistory.add(_index);
      if (_shuffleHistory.length > 50) _shuffleHistory.removeAt(0);
    }
    if (_shuffled && _queue.length > 1) {
      _shuffleBag.removeWhere((i) => i < 0 || i >= _queue.length || i == _index);
      if (_shuffleBag.isEmpty) _rebuildShuffleBag();
      _index = _shuffleBag.isNotEmpty ? _shuffleBag.removeLast() : (_index + 1) % _queue.length;
    } else {
      _index = (_index + 1) % _queue.length;
    }
    await _loadCurrent(playNow: true);
  }

  Future<void> previous() async {
    if (_queue.isEmpty) return;
    if (positionNotifier.value.inSeconds > 4) {
      await seek(Duration.zero);
      return;
    }
    _consecutiveFailures = 0;
    if (_shuffled && _shuffleHistory.isNotEmpty) {
      final prev = _shuffleHistory.removeLast();
      _index = prev.clamp(0, _queue.length - 1);
    } else {
      _index = (_index - 1 + _queue.length) % _queue.length;
    }
    await _loadCurrent(playNow: true);
  }

  Future<void> playQueueIndex(int idx) async {
    if (idx < 0 || idx >= _queue.length) return;
    _consecutiveFailures = 0;
    _index = idx;
    if (_shuffled) _shuffleBag.remove(idx);
    await _loadCurrent(playNow: true);
  }

  void removeQueueIndex(int idx) {
    if (idx < 0 || idx >= _queue.length) return;
    final nextQueue = [..._queue]..removeAt(idx);
    if (nextQueue.isEmpty) {
      _queue = [];
      _index = 0;
      _shuffleHistory.clear();
      _shuffleBag.clear();
      _current = null;
      _playing = false;
      _loading = false;
      positionNotifier.value = Duration.zero;
      durationNotifier.value = Duration.zero;
      bufferedNotifier.value = Duration.zero;
      if (_isLinux) {
        unawaited(_mpvIpc.stop());
      } else {
        _player?.stop();
      }
      unawaited(_yt.stop());
      _storage.clearResumeQueue();
      _syncWakelock();
      notifyListeners();
      return;
    }
    _queue = nextQueue;
    _shuffleHistory.removeWhere((i) => i >= _queue.length);
    if (_shuffled) _rebuildShuffleBag();
    if (idx < _index) {
      _index -= 1;
    } else if (idx == _index) {
      _index = _index.clamp(0, _queue.length - 1);
      unawaited(_loadCurrent(playNow: _playing));
    }
    _persistResume(fullQueue: true);
    _prefetchWindow();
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
    if (_shuffled) _rebuildShuffleBag();
    _persistResume(fullQueue: true);
    _prefetchWindow();
    notifyListeners();
  }

  void clearQueue() {
    _shuffleHistory.clear();
    _shuffleBag.clear();
    if (_current == null) {
      _queue = [];
      _index = 0;
      _storage.clearResumeQueue();
    } else {
      _queue = [_current!];
      _index = 0;
      _persistResume(fullQueue: true);
    }
    notifyListeners();
  }

  void toggleShuffle() {
    _shuffled = !_shuffled;
    if (_shuffled) _rebuildShuffleBag();
    notifyListeners();
  }

  void setShuffle(bool value) {
    if (_shuffled == value) return;
    _shuffled = value;
    if (_shuffled) _rebuildShuffleBag();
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
    await _applyEffectiveVolume();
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
    final dur = durationNotifier.value;
    final pos = positionNotifier.value;
    final wasTruncated = song != null && _streamService.consumeTruncatedFlag(song.videoId);
    final isPrematureEof = dur.inSeconds > 20 && pos < dur - const Duration(seconds: 10);

    if ((wasTruncated || isPrematureEof) && song != null && !_useYt && _streamRecoveryAttempts < 2) {
      unawaited(_recoverStreamAtCurrentPosition());
      return;
    }

    _handledEndEpoch = _loadEpoch;
    _handleTrackEnded();
  }

  void _handleTrackEnded() {
    if (_sleepAtEnd) {
      _sleepAtEnd = false;
      unawaited(pause());
      onMessage('Sleep timer finished at the end of the song.');
      return;
    }
    if (_repeatOne) {
      positionNotifier.value = Duration.zero;
      if (_useYt) {
        unawaited(_yt.seek(Duration.zero).then((_) => _yt.play()));
      } else if (_isLinux) {
        unawaited(_mpvIpc.seek(Duration.zero).then((_) => _mpvIpc.play()));
      } else {
        final p = _player;
        if (p != null) {
          unawaited(p.seek(Duration.zero).then((_) => p.play()));
        }
      }
      return;
    }
    if (autoplay) {
      unawaited(next());
    } else {
      _playing = false;
      _syncWakelock();
      notifyListeners();
    }
  }

  void _persistResume({bool fullQueue = false}) {
    if (!resumeQueue || _queue.isEmpty) return;
    _lastPersist = DateTime.now();
    if (fullQueue) {
      unawaited(_storage.saveResumeQueue(_queue, _index, positionNotifier.value.inMilliseconds / 1000.0));
    } else {
      unawaited(_storage.saveResumePosition(positionNotifier.value.inMilliseconds / 1000.0));
    }
  }

  @override
  void notifyListeners() {
    _syncBackgroundHandler();
    super.notifyListeners();
  }

  void syncLyricsToCar(LyricsRecord? record) {
    audioHandler?.syncLyricsRecord(record);
  }

  void _syncBackgroundHandler({bool forcePos = false}) {
    final handler = audioHandler;
    if (handler == null || _disposed) return;
    final song = _current;
    final songId = song?.videoId;
    if (songId != _lastSyncedSongId) {
      _lastSyncedSongId = songId;
      handler.syncSong(song, duration: durationNotifier.value > Duration.zero ? durationNotifier.value : null);
    }
    final qHash = Object.hash(_index, Object.hashAll(_queue.map((s) => s.videoId)));
    if (qHash != _lastSyncedQueueHash) {
      _lastSyncedQueueHash = qHash;
      handler.syncQueue(_queue, currentIndex: _index);
    }
    final now = DateTime.now();
    if (forcePos ||
        _playing != _lastSyncedPlaying ||
        _loading != _lastSyncedLoading ||
        now.difference(_lastSyncedPosAt).inMilliseconds >= 850) {
      _lastSyncedPlaying = _playing;
      _lastSyncedLoading = _loading;
      _lastSyncedPosAt = now;
      handler.syncState(
        playing: _playing,
        loading: _loading,
        position: positionNotifier.value,
        duration: durationNotifier.value,
        bufferedPosition: bufferedNotifier.value,
      );
    }
  }

  @override
  void dispose() {
    _disposed = true;
    if (!kIsWeb && _wakelockActive) {
      unawaited(WakelockPlus.disable().catchError((_) {}));
    }
    audioHandler?.disposeSubscriptions();
    for (final s in _subs) {
      s.cancel();
    }
    positionNotifier.dispose();
    durationNotifier.dispose();
    bufferedNotifier.dispose();
    _player?.dispose();
    _mpvIpc.dispose();
    _yt.dispose();
    _streamService.dispose();
    super.dispose();
  }
}
