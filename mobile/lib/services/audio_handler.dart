import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:audio_service/audio_service.dart';
import 'package:audio_session/audio_session.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:just_audio/just_audio.dart';

import '../models/song.dart';
import 'valo_api.dart';

class ValoTuneAudioHandler extends BaseAudioHandler with SeekHandler {
  final AudioPlayer _player = AudioPlayer();
  final List<Song> _songs = [];
  final List<int> _order = [];
  int _index = -1;
  int _orderCursor = 0;
  int _generation = 0;
  bool _shuffle = false;
  bool _advanceInProgress = false;
  bool _loaded = false;
  Timer? _sleepTimer;
  AudioServiceRepeatMode _repeat = AudioServiceRepeatMode.none;
  String _quality = 'best';

  ValoTuneAudioHandler() {
    _player.playbackEventStream.listen((_) => _broadcastState());
    _player.playerStateStream.listen((state) {
      _broadcastState();
      if (state.processingState == ProcessingState.completed) {
        unawaited(_advanceAfterCompletion());
      }
    });
    _player.positionStream.listen((_) => _broadcastState());
    _player.durationStream.listen((duration) {
      final current = mediaItem.value;
      if (current != null && duration != null && current.duration != duration) {
        mediaItem.add(current.copyWith(duration: duration));
      }
    });
    _configureAudioSession();
  }

  Future<void> _configureAudioSession() async {
    try {
      final session = await AudioSession.instance;
      await session.configure(const AudioSessionConfiguration.music());
    } catch (error) {
      debugPrint('Audio session configuration failed: $error');
    }
  }

  Future<void> restoreQueue(List<Song> songs) async {
    if (songs.isEmpty) return;
    _songs
      ..clear()
      ..addAll(songs);
    _index = 0;
    _loaded = false;
    _buildOrder();
    queue.add(_songs.map(_toMediaItem).toList(growable: false));
    mediaItem.add(_toMediaItem(_songs.first));
    _broadcastState();
  }

  Future<void> playSongs(
    List<Song> songs,
    int startIndex, {
    String quality = 'best',
  }) async {
    if (songs.isEmpty) return;
    _generation++;
    _quality = quality;
    _songs
      ..clear()
      ..addAll(songs);
    _index = startIndex.clamp(0, _songs.length - 1);
    _buildOrder();
    queue.add(_songs.map(_toMediaItem).toList(growable: false));
    await _loadCurrent(autoPlay: true);
  }

  MediaItem _toMediaItem(Song song) => MediaItem(
        id: song.id,
        title: song.name,
        artist: song.artist,
        album: 'ValoTune',
        duration: song.duration > 0 ? Duration(seconds: song.duration) : null,
        artUri: Uri.tryParse(song.thumb),
        extras: {'song': jsonEncode(song.toJson())},
      );

  void _buildOrder() {
    _order
      ..clear()
      ..addAll(List<int>.generate(_songs.length, (index) => index));
    if (_shuffle && _order.length > 1) {
      final current = _index;
      _order.remove(current);
      _order.shuffle(Random());
      _order.insert(0, current);
    }
    _orderCursor = _order.indexOf(_index);
    if (_orderCursor < 0) _orderCursor = 0;
  }

  Future<void> _loadCurrent({required bool autoPlay}) async {
    if (_index < 0 || _index >= _songs.length) return;
    final requestId = ++_generation;
    final song = _songs[_index];
    mediaItem.add(_toMediaItem(song));
    playbackState.add(playbackState.value.copyWith(
      processingState: AudioProcessingState.loading,
      playing: false,
      errorMessage: null,
      updatePosition: Duration.zero,
    ));
    try {
      Uri source;
      Map<String, String> headers = {};
      if (song.isLocal) {
        source = Uri.file(song.localPath!);
      } else {
        final resolved = await ValoApi.resolveStream(song, quality: _quality);
        if (requestId != _generation) return;
        source = Uri.parse(resolved['url'].toString());
        final rawHeaders = resolved['headers'];
        if (rawHeaders is Map) {
          headers = rawHeaders.map(
            (key, value) => MapEntry(key.toString(), value.toString()),
          );
        }
      }
      if (requestId != _generation) return;
      await _player.setAudioSource(
        AudioSource.uri(source, headers: headers, tag: _toMediaItem(song)),
      );
      _loaded = true;
      if (autoPlay) unawaited(_startPlayback());
      _broadcastState();
    } catch (error) {
      if (requestId != _generation) return;
      playbackState.add(playbackState.value.copyWith(
        processingState: AudioProcessingState.error,
        playing: false,
        errorMessage: error.toString().replaceFirst('Exception: ', ''),
      ));
    }
  }

  Future<void> _startPlayback() async {
    try {
      await _player.play();
    } catch (error) {
      playbackState.add(playbackState.value.copyWith(
        processingState: AudioProcessingState.error,
        playing: false,
        errorMessage: error.toString(),
      ));
    }
  }

  Future<void> _advanceAfterCompletion() async {
    if (_advanceInProgress) return;
    _advanceInProgress = true;
    try {
      if (_repeat == AudioServiceRepeatMode.one) {
        await _player.seek(Duration.zero);
        unawaited(_player.play());
      } else {
        await skipToNext();
      }
    } finally {
      _advanceInProgress = false;
    }
  }

  @override
  Future<void> play() async {
    if (_index < 0 && _songs.isNotEmpty || !_loaded && _songs.isNotEmpty) {
      await _loadCurrent(autoPlay: true);
      return;
    }
    if (_player.processingState == ProcessingState.completed) {
      await _player.seek(Duration.zero);
    }
    unawaited(_startPlayback());
  }

  @override
  Future<void> pause() => _player.pause();

  @override
  Future<void> seek(Duration position) => _player.seek(position);

  @override
  Future<void> stop() async {
    _generation++;
    _loaded = false;
    _sleepTimer?.cancel();
    await _player.stop();
    await super.stop();
    _broadcastState();
  }

  @override
  Future<void> skipToNext() async {
    if (_songs.isEmpty) return;
    if (_orderCursor + 1 < _order.length) {
      _orderCursor++;
      _index = _order[_orderCursor];
    } else if (_repeat == AudioServiceRepeatMode.all) {
      _orderCursor = 0;
      _index = _order[_orderCursor];
    } else {
      return;
    }
    await _loadCurrent(autoPlay: true);
  }

  @override
  Future<void> skipToPrevious() async {
    if (_songs.isEmpty) return;
    if (_player.position > const Duration(seconds: 3)) {
      await seek(Duration.zero);
      return;
    }
    if (_orderCursor > 0) {
      _orderCursor--;
      _index = _order[_orderCursor];
      await _loadCurrent(autoPlay: true);
    } else {
      await seek(Duration.zero);
    }
  }

  Future<void> skipToQueueIndex(int index) async {
    if (index < 0 || index >= _songs.length) return;
    _index = index;
    _buildOrder();
    await _loadCurrent(autoPlay: true);
  }

  Future<void> setShuffleEnabled(bool enabled) async {
    _shuffle = enabled;
    _buildOrder();
    _broadcastState();
  }

  void setSleepTimer(Duration? duration) {
    _sleepTimer?.cancel();
    _sleepTimer = null;
    if (duration != null) {
      _sleepTimer = Timer(duration, () {
        unawaited(stop());
      });
    }
  }

  Future<void> cycleRepeatMode() async {
    _repeat = switch (_repeat) {
      AudioServiceRepeatMode.none => AudioServiceRepeatMode.all,
      AudioServiceRepeatMode.all => AudioServiceRepeatMode.one,
      _ => AudioServiceRepeatMode.none,
    };
    _broadcastState();
  }

  void _broadcastState() {
    final state = _player.processingState;
    final processing = switch (state) {
      ProcessingState.idle => AudioProcessingState.idle,
      ProcessingState.loading => AudioProcessingState.loading,
      ProcessingState.buffering => AudioProcessingState.buffering,
      ProcessingState.ready => AudioProcessingState.ready,
      ProcessingState.completed => AudioProcessingState.completed,
    };
    playbackState.add(PlaybackState(
      controls: [
        MediaControl.skipToPrevious,
        _player.playing ? MediaControl.pause : MediaControl.play,
        MediaControl.skipToNext,
      ],
      systemActions: const {MediaAction.seek},
      androidCompactActionIndices: const [0, 1, 2],
      processingState: processing,
      playing: _player.playing,
      updatePosition: _player.position,
      bufferedPosition: _player.bufferedPosition,
      speed: _player.speed,
      queueIndex: _index < 0 ? null : _index,
      repeatMode: _repeat,
      shuffleMode: _shuffle
          ? AudioServiceShuffleMode.all
          : AudioServiceShuffleMode.none,
    ));
  }

  @override
  Future<void> onTaskRemoved() async {
    // Keep playback alive when the app task is dismissed.
  }
}
