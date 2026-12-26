import 'dart:async';
import 'dart:io';

import 'package:audio_service/audio_service.dart';
import 'package:audio_session/audio_session.dart';
import 'package:flutter/foundation.dart';

import '../../domain/models/song.dart';

/// Platform media-session / foreground-service handler for background audio playback
/// on Android & iOS, mirroring ArchiveTune's `MusicService.kt`:
/// - Keeps foreground service alive while minimized or paused so OS doesn't kill audio
/// - Activates `AudioSession` with `music` usage for proper audio focus & ducking
/// - Handles `becomingNoisy` (headphone unplug) & phone call interruptions
/// - Respects `stopOnTaskRemoved` when user swipes app away from Recents
class ValoTuneAudioHandler extends BaseAudioHandler with SeekHandler, QueueHandler {
  VoidCallback? onPlay;
  VoidCallback? onPause;
  VoidCallback? onStop;
  VoidCallback? onSkipNext;
  VoidCallback? onSkipPrevious;
  ValueChanged<Duration>? onSeekTo;
  bool Function()? isPlayingProvider;
  bool stopOnTaskRemoved = false;

  AudioSession? _session;
  bool _sessionConfigured = false;
  StreamSubscription<void>? _noisySub;
  StreamSubscription<AudioInterruptionEvent>? _interruptSub;
  bool _resumeAfterInterrupt = false;

  static Future<ValoTuneAudioHandler?> maybeInit() async {
    if (kIsWeb || !(Platform.isAndroid || Platform.isIOS)) return null;
    try {
      final handler = await AudioService.init<ValoTuneAudioHandler>(
        builder: ValoTuneAudioHandler.new,
        config: const AudioServiceConfig(
          androidNotificationChannelId: 'com.snapix.valotune.playback',
          androidNotificationChannelName: 'ValoTune Playback',
          androidNotificationChannelDescription: 'Controls for background music playback',
          androidNotificationOngoing: false,
          androidStopForegroundOnPause: false,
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
      await session.configure(
        const AudioSessionConfiguration.music(),
      );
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
        } else if (_resumeAfterInterrupt &&
            event.type == AudioInterruptionType.pause) {
          _resumeAfterInterrupt = false;
          onPlay?.call();
        }
      });
    } catch (e) {
      debugPrint('AudioSession configure warning: $e');
    }
  }

  void syncSong(Song? song, {Duration? duration}) {
    if (song == null) {
      mediaItem.add(null);
      return;
    }
    mediaItem.add(MediaItem(
      id: song.videoId,
      title: song.name,
      artist: song.artist,
      duration: duration ?? (song.duration > 0 ? Duration(seconds: song.duration) : null),
      artUri: song.thumb.isNotEmpty ? Uri.tryParse(hiResThumb(song.thumb, size: 512)) : null,
    ));
  }

  void syncState({
    required bool playing,
    required bool loading,
    required Duration position,
    required Duration duration,
  }) {
    if (playing) {
      unawaited(_session?.setActive(true));
    }
    playbackState.add(
      PlaybackState(
        controls: [
          MediaControl.skipToPrevious,
          playing ? MediaControl.pause : MediaControl.play,
          MediaControl.skipToNext,
          MediaControl.stop,
        ],
        systemActions: const {
          MediaAction.seek,
          MediaAction.seekForward,
          MediaAction.seekBackward,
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
      ),
    );
  }

  @override
  Future<void> onTaskRemoved() async {
    final isPlaying = isPlayingProvider?.call() ?? false;
    if (stopOnTaskRemoved || !isPlaying) {
      await stop();
    }
    // Otherwise keep foreground service alive so music continues playing
    // when app is swiped away or minimized (ArchiveTune MusicService pattern).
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
