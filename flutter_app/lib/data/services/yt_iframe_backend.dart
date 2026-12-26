import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

class YtPlayerEvent {
  const YtPlayerEvent({
    required this.ev,
    this.state,
    this.time,
    this.duration,
    this.code,
    this.videoId,
  });

  final String ev; // ready | state | tick | error
  final int? state; // YT: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
  final double? time;
  final double? duration;
  final int? code;
  final String? videoId;

  factory YtPlayerEvent.fromJson(Map<String, dynamic> map) {
    return YtPlayerEvent(
      ev: map['ev']?.toString() ?? '',
      state: (map['state'] is num) ? (map['state'] as num).toInt() : null,
      time: (map['time'] is num) ? (map['time'] as num).toDouble() : null,
      duration: (map['duration'] is num) ? (map['duration'] as num).toDouble() : null,
      code: (map['code'] is num) ? (map['code'] as num).toInt() : null,
      videoId: map['videoId']?.toString(),
    );
  }
}

/// Bridges Flutter to the native Linux WebKitGTK official YouTube IFrame Player API,
/// matching ValoTune web's `src/player.ts` for full-length playback without HTTP 403
/// or 1 MiB adaptive-stream cutoffs.
class YtIframeBackend {
  YtIframeBackend() {
    _channel.setMethodCallHandler(_handleNativeCall);
  }

  static const _channel = MethodChannel('com.snapix.valotune/yt_player');
  final _events = StreamController<YtPlayerEvent>.broadcast();

  Stream<YtPlayerEvent> get events => _events.stream;

  bool _available = false;
  bool get available => _available;

  bool _apiFailed = false;
  bool get apiFailed => _apiFailed;

  Future<bool> init() async {
    if (kIsWeb || !Platform.isLinux) return false;
    if (_available) return true;
    try {
      final ok = await _channel.invokeMethod<bool>('init');
      _available = ok == true;
      return _available;
    } on MissingPluginException {
      _available = false;
      return false;
    } catch (e) {
      debugPrint('YtIframeBackend init warning: $e');
      _available = false;
      return false;
    }
  }

  Future<void> _handleNativeCall(MethodCall call) async {
    if (call.method != 'event') return;
    final raw = call.arguments;
    if (raw is! String || raw.isEmpty) return;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map) {
        final evt = YtPlayerEvent.fromJson(Map<String, dynamic>.from(decoded));
        if (evt.ev == 'error' && evt.code == -2) {
          _apiFailed = true;
        } else if (evt.ev == 'ready') {
          _apiFailed = false;
        }
        if (!_events.isClosed) _events.add(evt);
      }
    } catch (e) {
      debugPrint('YtIframeBackend event parse warning: $e');
    }
  }

  Future<bool> load(String videoId, {double startSeconds = 0, bool play = true}) async {
    if (!_available) return false;
    try {
      final ok = await _channel.invokeMethod<bool>('load', {
        'videoId': videoId,
        'startSeconds': startSeconds,
        'play': play,
      });
      return ok == true;
    } catch (e) {
      debugPrint('YtIframeBackend load warning: $e');
      return false;
    }
  }

  Future<void> play() async {
    if (!_available) return;
    try {
      await _channel.invokeMethod<void>('play');
    } catch (_) {}
  }

  Future<void> pause() async {
    if (!_available) return;
    try {
      await _channel.invokeMethod<void>('pause');
    } catch (_) {}
  }

  Future<void> stop() async {
    if (!_available) return;
    try {
      await _channel.invokeMethod<void>('stop');
    } catch (_) {}
  }

  Future<void> seek(Duration position) async {
    if (!_available) return;
    try {
      await _channel.invokeMethod<void>('seek', {
        'seconds': position.inMilliseconds / 1000.0,
      });
    } catch (_) {}
  }

  Future<void> setVolume(double volume) async {
    if (!_available) return;
    try {
      await _channel.invokeMethod<void>('setVolume', {
        'volume': volume.clamp(0.0, 100.0),
      });
    } catch (_) {}
  }

  void dispose() {
    _channel.setMethodCallHandler(null);
    _events.close();
  }
}
