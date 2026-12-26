import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';

/// Out-of-process `mpv --no-config --load-scripts=no` JSON-IPC fallback for Linux.
/// Avoids loading libmpv/libluajit-5.1 inside the Flutter process (which triggers
/// a SIGSEGV in mpv's `lua/stats` and `lua/console` threads).
class MpvIpcBackend {
  Process? _proc;
  Socket? _socket;
  String? _socketPath;
  Timer? _pollTimer;
  bool _hasMedia = false;
  bool _disposed = false;
  int _reqId = 1;
  final Map<int, Completer<dynamic>> _pending = {};
  final _buf = StringBuffer();

  final _playingCtrl = StreamController<bool>.broadcast();
  final _posCtrl = StreamController<Duration>.broadcast();
  final _durCtrl = StreamController<Duration>.broadcast();
  final _doneCtrl = StreamController<bool>.broadcast();

  Stream<bool> get playingStream => _playingCtrl.stream;
  Stream<Duration> get positionStream => _posCtrl.stream;
  Stream<Duration> get durationStream => _durCtrl.stream;
  Stream<bool> get completedStream => _doneCtrl.stream;
  bool get hasMedia => _hasMedia;

  Future<bool> _ensureStarted() async {
    if (_proc != null && _socket != null) return true;
    try {
      final sockPath = '${Directory.systemTemp.path}/valotune-mpv-$pid.sock';
      _socketPath = sockPath;
      try {
        final f = File(sockPath);
        if (f.existsSync()) f.deleteSync();
      } catch (_) {}

      final proc = await Process.start('mpv', [
        '--no-config',
        '--load-scripts=no',
        '--no-video',
        '--ytdl=no',
        '--network-timeout=15',
        '--idle=yes',
        '--force-window=no',
        '--input-ipc-server=$sockPath',
      ]);
      _proc = proc;
      unawaited(proc.exitCode.then((_) {
        if (!_disposed) {
          _cleanupSocket();
          _proc = null;
        }
      }));

      Socket? sock;
      for (var i = 0; i < 30; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 50));
        if (File(sockPath).existsSync() ||
            FileSystemEntity.typeSync(sockPath) == FileSystemEntityType.unixDomainSock) {
          try {
            sock = await Socket.connect(
              InternetAddress(sockPath, type: InternetAddressType.unix),
              0,
            );
            break;
          } catch (_) {}
        }
      }
      if (sock == null) {
        proc.kill();
        _proc = null;
        return false;
      }

      _socket = sock;
      sock.cast<List<int>>().transform(utf8.decoder).listen(
        _onData,
        onError: (_) => _cleanupSocket(),
        onDone: _cleanupSocket,
      );

      _pollTimer?.cancel();
      _pollTimer = Timer.periodic(const Duration(milliseconds: 250), (_) {
        if (_hasMedia && _socket != null && !_disposed) {
          unawaited(_pollState());
        }
      });
      return true;
    } catch (e) {
      debugPrint('MpvIpcBackend start warning: $e');
      return false;
    }
  }

  void _onData(String chunk) {
    _buf.write(chunk);
    final text = _buf.toString();
    final lines = text.split('\n');
    _buf
      ..clear()
      ..write(lines.removeLast());
    for (final line in lines) {
      if (line.trim().isEmpty) continue;
      try {
        final json = jsonDecode(line);
        if (json is! Map) continue;
        final id = json['request_id'];
        if (id is int && _pending.containsKey(id)) {
          _pending.remove(id)!.complete(json['data']);
        }
        final ev = json['event']?.toString();
        if (ev == 'end-file' && json['reason'] == 'eof') {
          _playingCtrl.add(false);
          _doneCtrl.add(true);
        }
      } catch (_) {}
    }
  }

  Future<dynamic> _cmd(List<dynamic> command) async {
    final sock = _socket;
    if (sock == null || _disposed) return null;
    final id = _reqId++;
    final completer = Completer<dynamic>();
    _pending[id] = completer;
    sock.writeln(jsonEncode({'command': command, 'request_id': id}));
    return completer.future.timeout(
      const Duration(seconds: 3),
      onTimeout: () {
        _pending.remove(id);
        return null;
      },
    );
  }

  Future<void> _pollState() async {
    final results = await Future.wait([
      _cmd(['get_property', 'pause']),
      _cmd(['get_property', 'time-pos']),
      _cmd(['get_property', 'duration']),
    ]);
    if (_disposed) return;
    if (results[0] is bool) _playingCtrl.add(!(results[0] as bool));
    if (results[1] is num) {
      _posCtrl.add(Duration(milliseconds: ((results[1] as num) * 1000).round()));
    }
    if (results[2] is num && (results[2] as num) > 0) {
      _durCtrl.add(Duration(milliseconds: ((results[2] as num) * 1000).round()));
    }
  }

  Future<bool> open(String url, {bool play = true, double volume = 70, Duration? startAt}) async {
    if (!await _ensureStarted()) return false;
    _hasMedia = true;
    await _cmd(['set_property', 'volume', volume.clamp(0.0, 100.0)]);
    await _cmd(['loadfile', url, 'replace']);
    await _cmd(['set_property', 'pause', !play]);
    if (startAt != null && startAt > Duration.zero) {
      await seek(startAt);
    }
    _playingCtrl.add(play);
    return true;
  }

  Future<void> play() async {
    if (!_hasMedia) return;
    await _cmd(['set_property', 'pause', false]);
    _playingCtrl.add(true);
  }

  Future<void> pause() async {
    if (!_hasMedia) return;
    await _cmd(['set_property', 'pause', true]);
    _playingCtrl.add(false);
  }

  Future<void> stop() async {
    _hasMedia = false;
    await _cmd(['stop']);
    _playingCtrl.add(false);
  }

  Future<void> seek(Duration target) async {
    if (!_hasMedia) return;
    await _cmd(['seek', target.inMilliseconds / 1000.0, 'absolute']);
  }

  Future<void> setVolume(double volume) async {
    await _cmd(['set_property', 'volume', volume.clamp(0.0, 100.0)]);
  }

  void _cleanupSocket() {
    _socket?.destroy();
    _socket = null;
    for (final c in _pending.values) {
      if (!c.isCompleted) c.complete(null);
    }
    _pending.clear();
  }

  void dispose() {
    _disposed = true;
    _pollTimer?.cancel();
    _cleanupSocket();
    _proc?.kill();
    _proc = null;
    final sp = _socketPath;
    if (sp != null) {
      try {
        final f = File(sp);
        if (f.existsSync()) f.deleteSync();
      } catch (_) {}
    }
    _playingCtrl.close();
    _posCtrl.close();
    _durCtrl.close();
    _doneCtrl.close();
  }
}
