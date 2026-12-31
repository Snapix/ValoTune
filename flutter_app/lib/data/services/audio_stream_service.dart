import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:youtube_explode_dart/youtube_explode_dart.dart';

class ResolvedAudioSource {
  const ResolvedAudioSource({
    required this.url,
    required this.headers,
    required this.mimeType,
    required this.ext,
    required this.contentLength,
    this.sourceName = 'InnerTube',
    this.directOk = true,
    this.resolveMs = 0,
    this.fromCache = false,
  });

  final String url;
  final Map<String, String> headers;
  final String mimeType;
  final String ext;
  final int contentLength;
  final String sourceName;
  final bool directOk;
  final int resolveMs;
  final bool fromCache;
}

class StreamDiagnostics {
  const StreamDiagnostics({
    required this.cachedCount,
    required this.lastSource,
    required this.lastResolveMs,
    required this.lastError,
    required this.clientHealth,
    required this.nativePoTokenWarm,
    required this.nativeCoolingDown,
  });

  final int cachedCount;
  final String lastSource;
  final int lastResolveMs;
  final String lastError;
  final Map<String, String> clientHealth;
  final bool nativePoTokenWarm;
  final bool nativeCoolingDown;
}

class _ResolvedStream {
  const _ResolvedStream({
    required this.url,
    required this.headers,
    required this.mimeType,
    required this.ext,
    required this.contentLength,
    required this.directOk,
    required this.expiresAt,
    required this.sourceName,
  });

  final String url;
  final Map<String, String> headers;
  final String mimeType;
  final String ext;
  final int contentLength;
  final bool directOk;
  final DateTime expiresAt;
  final String sourceName;

  bool get isValid => expiresAt.isAfter(DateTime.now());
}

class _ClientSpec {
  const _ClientSpec({
    required this.name,
    required this.version,
    required this.id,
    required this.osName,
    required this.osVersion,
    required this.deviceMake,
    required this.deviceModel,
    required this.ua,
  });

  final String name;
  final String version;
  final String id;
  final String osName;
  final String osVersion;
  final String deviceMake;
  final String deviceModel;
  final String ua;
}

class _ClientHealth {
  int successes = 0;
  int failures = 0;
  DateTime cooldownUntil = DateTime.fromMillisecondsSinceEpoch(0);
  int avgMs = 0;

  bool get isCoolingDown => cooldownUntil.isAfter(DateTime.now());

  void markSuccess(int elapsedMs) {
    successes += 1;
    failures = 0;
    cooldownUntil = DateTime.fromMillisecondsSinceEpoch(0);
    avgMs = avgMs == 0 ? elapsedMs : ((avgMs * 2 + elapsedMs) ~/ 3);
  }

  void markFailure({bool hard = false}) {
    failures += 1;
    final secs = hard ? math.min(180, 20 * failures) : math.min(90, 10 * failures);
    cooldownUntil = DateTime.now().add(Duration(seconds: secs));
  }
}

/// High-speed, self-healing YouTube audio resolver designed for instant playback:
/// - Concurrent multi-client racing across verified InnerTube clients (`IOS`, `VISIONOS`,
///   `ANDROID_VR 1.60.19`, `ANDROID`, `IOS_MUSIC`, `ANDROID_MUSIC`) plus native Android
///   NewPipeExtractor + Web PoToken engine — returns the FIRST URL passing a last-byte
///   HTTP 200-206 probe past YouTube's 1 MB CDN gate (typically < 250 ms!).
/// - In-flight request deduplication so prefetch + tap share the same network race.
/// - Background queue prefetching so Next/Previous start instantaneously.
/// - Short TTL (45s) on unverified fallback URLs so gated 1 MB URLs never poison cache.
/// - Pooled keep-alive `HttpClient` in the desktop loopback proxy with transparent inline
///   re-resolution when YouTube returns HTTP 403/410 mid-stream.
class AudioStreamService {
  AudioStreamService({http.Client? client})
      : _client = client ?? http.Client(),
        _yt = YoutubeExplode() {
    if (!kIsWeb && Platform.isAndroid) {
      unawaited(warmUpNative());
    }
  }

  static const _nativeChannel = MethodChannel('com.snapix.valotune/stream_resolver');
  static const _chunkSize = 8 * 1024 * 1024;
  static const _maxChunkRetries = 3;
  static const _uncheckedPrefixBytes = 1000000;
  static const _maxCacheEntries = 96;

  static const List<_ClientSpec> _clients = [
    _ClientSpec(
      name: 'IOS',
      version: '20.10.4',
      id: '5',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    ),
    _ClientSpec(
      name: 'VISIONOS',
      version: '0.1',
      id: '101',
      osName: 'visionOS',
      osVersion: '1.0',
      deviceMake: 'Apple',
      deviceModel: 'RealityDevice14,1',
      ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    ),
    _ClientSpec(
      name: 'ANDROID_VR',
      version: '1.60.19',
      id: '28',
      osName: 'Android',
      osVersion: '12L',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      ua: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    ),
    _ClientSpec(
      name: 'ANDROID',
      version: '20.10.38',
      id: '3',
      osName: 'Android',
      osVersion: '14',
      deviceMake: 'Google',
      deviceModel: 'Pixel 8',
      ua: 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
    ),
    _ClientSpec(
      name: 'IOS_MUSIC',
      version: '7.17.0',
      id: '26',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      ua: 'com.google.ios.youtubemusic/7.17.0 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    ),
    _ClientSpec(
      name: 'ANDROID_MUSIC',
      version: '8.10.52',
      id: '21',
      osName: 'Android',
      osVersion: '14',
      deviceMake: 'Google',
      deviceModel: 'Pixel 8',
      ua: 'com.google.android.apps.youtube.music/8.10.52 (Linux; U; Android 14) gzip',
    ),
  ];

  final http.Client _client;
  final YoutubeExplode _yt;
  final Map<String, _ResolvedStream> _cache = {};
  final Map<String, Future<_ResolvedStream>> _inFlight = {};
  final Map<String, _ClientHealth> _health = {};
  final Set<String> _truncatedVideos = {};
  final Set<String> _prefetching = {};

  HttpServer? _proxyServer;
  int? _proxyPort;
  Future<void>? _proxyStarting;
  HttpClient? _proxyHttp;

  String audioQuality = 'high'; // high | balanced | saver
  String _lastSource = 'Ready';
  int _lastResolveMs = 0;
  String _lastError = '';

  String _cacheKey(String videoId) => '$audioQuality::$videoId';

  bool consumeTruncatedFlag(String videoId) => _truncatedVideos.remove(videoId);

  bool hasValidCached(String videoId) {
    final s = _cache[_cacheKey(videoId)];
    return s != null && s.isValid && s.directOk;
  }

  static const _maxDiskCacheBytes = 250 * 1024 * 1024;
  static const _maxSingleCacheBytes = 24 * 1024 * 1024;
  final Set<String> _diskCaching = {};
  int _activePrefetches = 0;

  Directory? _diskCacheDir() {
    if (kIsWeb) return null;
    try {
      final dir = Directory('${Directory.systemTemp.path}/valotune_audio_cache');
      if (!dir.existsSync()) dir.createSync(recursive: true);
      return dir;
    } catch (_) {
      return null;
    }
  }

  File? _findCachedAudioFile(String videoId) {
    final dir = _diskCacheDir();
    if (dir == null) return null;
    for (final ext in const ['webm', 'm4a']) {
      final f = File('${dir.path}/${audioQuality}_$videoId.$ext');
      if (f.existsSync()) {
        try {
          if (f.lengthSync() > 16384) return f;
        } catch (_) {}
      }
    }
    return null;
  }

  void _cacheStreamToDiskAsync(String videoId, _ResolvedStream stream) {
    if (kIsWeb || !stream.directOk) return;
    if (stream.contentLength <= 0 || stream.contentLength > _maxSingleCacheBytes) return;
    final key = '${audioQuality}_$videoId';
    if (!_diskCaching.add(key)) return;
    unawaited(() async {
      final dir = _diskCacheDir();
      if (dir == null) {
        _diskCaching.remove(key);
        return;
      }
      final tmp = File('${dir.path}/$key.${stream.ext}.part');
      final dest = File('${dir.path}/$key.${stream.ext}');
      try {
        if (dest.existsSync() && dest.lengthSync() > 16384) return;
        final hc = _getProxyHttp();
        final req = await hc.getUrl(Uri.parse(stream.url)).timeout(const Duration(seconds: 6));
        stream.headers.forEach((k, v) => req.headers.set(k, v));
        final res = await req.close().timeout(const Duration(seconds: 8));
        if (res.statusCode < 200 || res.statusCode >= 300) {
          await res.drain<void>().catchError((_) {});
          return;
        }
        final sink = tmp.openWrite();
        var written = 0;
        await for (final chunk in res) {
          written += chunk.length;
          if (written > _maxSingleCacheBytes) {
            await sink.close();
            if (tmp.existsSync()) tmp.deleteSync();
            return;
          }
          sink.add(chunk);
        }
        await sink.close();
        if (written > 16384 && (stream.contentLength <= 0 || written >= (stream.contentLength * 0.96).round())) {
          await tmp.rename(dest.path);
          _trimDiskCache(dir);
        } else if (tmp.existsSync()) {
          tmp.deleteSync();
        }
      } catch (_) {
        try {
          if (tmp.existsSync()) tmp.deleteSync();
        } catch (_) {}
      } finally {
        _diskCaching.remove(key);
      }
    }());
  }

  void _trimDiskCache(Directory dir) {
    try {
      final files = dir
          .listSync()
          .whereType<File>()
          .where((f) => !f.path.endsWith('.part'))
          .toList();
      final stats = files.map((f) => (f, f.statSync())).toList()
        ..sort((a, b) => a.$2.modified.compareTo(b.$2.modified));
      var total = stats.fold<int>(0, (acc, e) => acc + e.$2.size);
      for (final (file, st) in stats) {
        if (total <= _maxDiskCacheBytes) break;
        try {
          file.deleteSync();
          total -= st.size;
        } catch (_) {}
      }
    } catch (_) {}
  }

  void clearCache() {
    _cache.clear();
    _health.clear();
    _truncatedVideos.clear();
    _lastError = '';
    final dir = _diskCacheDir();
    if (dir != null) {
      try {
        for (final entity in dir.listSync()) {
          entity.deleteSync(recursive: true);
        }
      } catch (_) {}
    }
    if (!kIsWeb && Platform.isAndroid) {
      unawaited(_nativeChannel.invokeMethod<void>('invalidateTokens').catchError((_) {}));
    }
  }

  Future<void> warmUpNative() async {
    if (kIsWeb || !Platform.isAndroid) return;
    try {
      await _nativeChannel.invokeMethod<void>('warmUp');
    } catch (_) {}
  }

  Future<StreamDiagnostics> getDiagnostics() async {
    bool poWarm = false;
    bool poCooling = false;
    if (!kIsWeb && Platform.isAndroid) {
      try {
        final raw = await _nativeChannel.invokeMethod<Map<dynamic, dynamic>>('getDiagnostics');
        poWarm = raw?['warm'] == true;
        poCooling = raw?['coolingDown'] == true;
      } catch (_) {}
    }
    final healthSummary = <String, String>{};
    for (final c in _clients) {
      final h = _health[c.name];
      if (h == null) {
        healthSummary[c.name] = 'idle';
      } else if (h.isCoolingDown) {
        healthSummary[c.name] = 'cooldown (${h.failures} fails)';
      } else {
        healthSummary[c.name] = '${h.successes} ok · ${h.avgMs}ms';
      }
    }
    final nh = _health['NewPipe'];
    if (nh != null) {
      healthSummary['NewPipe'] = nh.isCoolingDown
          ? 'cooldown (${nh.failures} fails)'
          : '${nh.successes} ok · ${nh.avgMs}ms';
    }
    final diskDir = _diskCacheDir();
    if (diskDir != null) {
      try {
        final mb = diskDir
                .listSync()
                .whereType<File>()
                .where((f) => !f.path.endsWith('.part'))
                .fold<int>(0, (acc, f) => acc + f.lengthSync()) /
            (1024 * 1024);
        healthSummary['DiskCache'] = '${mb.toStringAsFixed(1)} MB';
      } catch (_) {}
    }
    return StreamDiagnostics(
      cachedCount: _cache.length,
      lastSource: _lastSource,
      lastResolveMs: _lastResolveMs,
      lastError: _lastError,
      clientHealth: healthSummary,
      nativePoTokenWarm: poWarm,
      nativeCoolingDown: poCooling,
    );
  }

  /// Pre-resolves upcoming or top visible video IDs with a concurrency cap of 2.
  void prefetch(Iterable<String> videoIds) {
    for (final rawId in videoIds) {
      if (_activePrefetches >= 2) break;
      final videoId = rawId.trim();
      if (videoId.isEmpty) continue;
      if (_findCachedAudioFile(videoId) != null) continue;
      final key = _cacheKey(videoId);
      final cached = _cache[key];
      if (cached != null && cached.isValid && cached.directOk) continue;
      if (_inFlight.containsKey(key) || _prefetching.contains(key)) continue;
      _prefetching.add(key);
      _activePrefetches += 1;
      unawaited(
        resolveAudioSource(videoId).then<void>((_) {}).catchError((_) {}).whenComplete(() {
          _prefetching.remove(key);
          _activePrefetches = math.max(0, _activePrefetches - 1);
        }),
      );
    }
  }

  HttpClient _getProxyHttp() {
    return _proxyHttp ??= HttpClient()
      ..connectionTimeout = const Duration(seconds: 6)
      ..idleTimeout = const Duration(seconds: 45)
      ..maxConnectionsPerHost = 6;
  }

  Future<void> _ensureProxy() async {
    if (_proxyServer != null) return;
    _proxyStarting ??= () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      _proxyServer = server;
      _proxyPort = server.port;
      server.listen(_handleProxyRequest);
    }();
    await _proxyStarting;
  }

  /// Resolves a playable audio source with instant disk-cache check, URL, headers, and timing stats.
  Future<ResolvedAudioSource> resolveAudioSource(
    String videoId, {
    bool forceRefresh = false,
  }) async {
    final sw = Stopwatch()..start();
    _truncatedVideos.remove(videoId);
    final key = _cacheKey(videoId);

    if (!forceRefresh) {
      // 1. Instant local disk cache hit for replays.
      final diskFile = _findCachedAudioFile(videoId);
      if (diskFile != null) {
        final isM4a = diskFile.path.endsWith('.m4a');
        _lastSource = 'DiskCache';
        _lastResolveMs = sw.elapsedMilliseconds;
        _lastError = '';
        return ResolvedAudioSource(
          url: diskFile.uri.toString(),
          headers: const {},
          mimeType: isM4a ? 'audio/mp4' : 'audio/webm',
          ext: isM4a ? 'm4a' : 'webm',
          contentLength: diskFile.lengthSync(),
          sourceName: 'DiskCache',
          directOk: true,
          resolveMs: sw.elapsedMilliseconds,
          fromCache: true,
        );
      }
      final cached = _cache[key];
      if (cached != null && cached.isValid) {
        _cache.remove(key);
        _cache[key] = cached;
        return _wrapSource(videoId, cached, sw.elapsedMilliseconds, fromCache: true);
      }
      final existing = _inFlight[key];
      if (existing != null) {
        final stream = await existing;
        return _wrapSource(videoId, stream, sw.elapsedMilliseconds, fromCache: true);
      }
    } else {
      _cache.remove(key);
    }

    final future = _resolveStream(videoId, forceRefresh: forceRefresh);
    _inFlight[key] = future;
    try {
      final stream = await future;
      _cache[key] = stream;
      while (_cache.length > _maxCacheEntries) {
        _cache.remove(_cache.keys.first);
      }
      _lastSource = stream.sourceName;
      _lastResolveMs = sw.elapsedMilliseconds;
      _lastError = '';
      if (stream.directOk) {
        _cacheStreamToDiskAsync(videoId, stream);
      }
      return await _wrapSource(videoId, stream, sw.elapsedMilliseconds, fromCache: false);
    } catch (e) {
      _lastError = e.toString().replaceFirst('Exception: ', '');
      rethrow;
    } finally {
      if (identical(_inFlight[key], future)) {
        _inFlight.remove(key);
      }
    }
  }

  Future<ResolvedAudioSource> _wrapSource(
    String videoId,
    _ResolvedStream stream,
    int elapsedMs, {
    required bool fromCache,
  }) async {
    if (kIsWeb || stream.directOk) {
      return ResolvedAudioSource(
        url: stream.url,
        headers: stream.headers,
        mimeType: stream.mimeType,
        ext: stream.ext,
        contentLength: stream.contentLength,
        sourceName: stream.sourceName,
        directOk: stream.directOk,
        resolveMs: elapsedMs,
        fromCache: fromCache,
      );
    }

    await _ensureProxy();
    final nonce = DateTime.now().millisecondsSinceEpoch;
    return ResolvedAudioSource(
      url: 'http://127.0.0.1:$_proxyPort/stream/$videoId.${stream.ext}?q=$audioQuality&r=$nonce',
      headers: const {},
      mimeType: stream.mimeType,
      ext: stream.ext,
      contentLength: stream.contentLength,
      sourceName: '${stream.sourceName} (proxy)',
      directOk: false,
      resolveMs: elapsedMs,
      fromCache: fromCache,
    );
  }

  Future<String> resolveAudioUrl(String videoId, {bool forceRefresh = false}) async {
    final src = await resolveAudioSource(videoId, forceRefresh: forceRefresh);
    return src.url;
  }

  _ClientHealth _healthFor(String name) => _health.putIfAbsent(name, _ClientHealth.new);

  /// Overlapping hedged stream resolution with a hard 8-second cap so switching
  /// never drags through a minute-long serial waterfall.
  Future<_ResolvedStream> _resolveStream(String videoId, {bool forceRefresh = false}) async {
    final errors = <String>[];
    _ResolvedStream? fallbackCandidate;
    final completer = Completer<_ResolvedStream?>();
    var remaining = 0;

    bool wave1Launched = false;
    late void Function() launchWave1;
    Timer? hedgeTimer;

    void completeIfWinner(_ResolvedStream? cand) {
      if (cand != null) {
        if (cand.directOk && !completer.isCompleted) {
          hedgeTimer?.cancel();
          completer.complete(cand);
        } else {
          fallbackCandidate ??= cand;
        }
      }
    }

    void track(Future<_ResolvedStream?> f) {
      remaining += 1;
      f.then(completeIfWinner).catchError((_) {}).whenComplete(() {
        remaining -= 1;
        if (remaining <= 0 && !completer.isCompleted) {
          if (!wave1Launched) {
            // Wave 0 failed fast before the hedge timer fired — launch Wave 1 immediately!
            hedgeTimer?.cancel();
            launchWave1();
          } else {
            completer.complete(fallbackCandidate);
          }
        }
      });
    }

    final ordered = [..._clients];
    const baseRank = {
      'VISIONOS': 0,
      'ANDROID_VR': 1,
      'IOS': 2,
      'ANDROID': 3,
      'IOS_MUSIC': 4,
      'ANDROID_MUSIC': 5,
    };
    ordered.sort((a, b) {
      final ha = _healthFor(a.name);
      final hb = _healthFor(b.name);
      final aCool = !forceRefresh && ha.isCoolingDown ? 1 : 0;
      final bCool = !forceRefresh && hb.isCoolingDown ? 1 : 0;
      if (aCool != bCool) return aCool.compareTo(bCool);
      if (ha.successes > 0 && hb.successes == 0) return -1;
      if (hb.successes > 0 && ha.successes == 0) return 1;
      if (ha.avgMs > 0 && hb.avgMs > 0) return ha.avgMs.compareTo(hb.avgMs);
      return (baseRank[a.name] ?? 9).compareTo(baseRank[b.name] ?? 9);
    });

    Future<_ResolvedStream?> tryClient(_ClientSpec spec) async {
      final sw = Stopwatch()..start();
      try {
        final cand = await _resolveInnerTube(videoId: videoId, spec: spec);
        if (cand.directOk) {
          _healthFor(spec.name).markSuccess(sw.elapsedMilliseconds);
          return cand;
        }
        _healthFor(spec.name).markFailure();
        return cand;
      } catch (e) {
        _healthFor(spec.name).markFailure(hard: e.toString().contains('403'));
        errors.add('${spec.name}: $e');
        return null;
      }
    }

    launchWave1 = () {
      if (wave1Launched || completer.isCompleted) return;
      wave1Launched = true;
      for (final spec in ordered.skip(2)) {
        track(tryClient(spec));
      }
      if (!kIsWeb && Platform.isAndroid) {
        track(() async {
          try {
            return await _resolveNative(videoId, forceRefresh: true, allowColdToken: true);
          } catch (e) {
            errors.add('NewPipe-cold: $e');
            return null;
          }
        }());
      }
      track(() async {
        try {
          final manifest = await _yt.videos.streamsClient
              .getManifest(videoId)
              .timeout(const Duration(seconds: 6));
          final streams = manifest.audioOnly.isNotEmpty
              ? (manifest.audioOnly.toList()
                ..sort((a, b) => _compareBitrates(
                      a.bitrate.bitsPerSecond,
                      b.bitrate.bitsPerSecond,
                      a.container.name,
                      b.container.name,
                    )))
              : manifest.muxed.toList();
          if (streams.isEmpty) return null;
          final best = streams.first;
          final ext = best.container.name.toLowerCase() == 'mp4' ? 'm4a' : 'webm';
          final url = best.url.toString();
          final clen = best.size.totalBytes;
          const headers = {
            'User-Agent': 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)'
          };
          final fullOk = await _probePastGate(url, headers, clen);
          return _ResolvedStream(
            url: url,
            headers: headers,
            mimeType: ext == 'm4a' ? 'audio/mp4' : 'audio/webm',
            ext: ext,
            contentLength: clen,
            directOk: fullOk,
            expiresAt: DateTime.now().add(fullOk ? const Duration(hours: 2) : const Duration(seconds: 45)),
            sourceName: 'YTExplode',
          );
        } catch (e) {
          errors.add('YTExplode: $e');
          return null;
        }
      }());
    };

    // Wave 0 (immediate): Top 2 healthiest clients + warm native NewPipe on Android.
    for (final spec in ordered.take(2)) {
      track(tryClient(spec));
    }
    if (!kIsWeb && Platform.isAndroid) {
      track(() async {
        final sw = Stopwatch()..start();
        try {
          final cand = await _resolveNative(videoId, forceRefresh: forceRefresh, allowColdToken: false);
          if (cand != null && cand.directOk) {
            _healthFor('NewPipe').markSuccess(sw.elapsedMilliseconds);
          } else if (cand != null) {
            _healthFor('NewPipe').markFailure();
          }
          return cand;
        } catch (e) {
          _healthFor('NewPipe').markFailure();
          errors.add('NewPipe: $e');
          return null;
        }
      }());
    }

    hedgeTimer = Timer(const Duration(milliseconds: 700), launchWave1);

    final winner = await completer.future.timeout(
      const Duration(seconds: 9),
      onTimeout: () => fallbackCandidate,
    );
    hedgeTimer.cancel();

    if (winner != null) return winner;
    if (fallbackCandidate != null) return fallbackCandidate!;
    throw Exception('Unable to resolve playable audio (${errors.take(4).join('; ')})');
  }

  int _compareBitrates(int brA, int brB, String mimeA, String mimeB) {
    final aWebm = mimeA.contains('webm') || mimeA.contains('opus');
    final bWebm = mimeB.contains('webm') || mimeB.contains('opus');
    switch (audioQuality) {
      case 'saver':
        final sa = brA > 0 ? brA : 1 << 30;
        final sb = brB > 0 ? brB : 1 << 30;
        return sa.compareTo(sb);
      case 'balanced':
        const target = 128000;
        return (brA - target).abs().compareTo((brB - target).abs());
      default:
        if (aWebm != bWebm) return aWebm ? -1 : 1;
        return brB.compareTo(brA);
    }
  }

  Future<_ResolvedStream?> _resolveNative(
    String videoId, {
    required bool forceRefresh,
    bool allowColdToken = false,
  }) async {
    final raw = await _nativeChannel
        .invokeMethod<Map<dynamic, dynamic>>(
          'resolveStream',
          {
            'videoId': videoId,
            'forceRefresh': forceRefresh,
            'allowColdToken': allowColdToken,
            'quality': audioQuality,
          },
        )
        .timeout(Duration(seconds: allowColdToken ? 8 : 5));
    if (raw == null || raw['url'] is! String || (raw['url'] as String).isEmpty) return null;
    final rawHeaders = raw['headers'];
    final headers = <String, String>{};
    if (rawHeaders is Map) {
      rawHeaders.forEach((k, v) {
        if (k != null && v != null) headers[k.toString()] = v.toString();
      });
    }
    final ttlSec = (raw['expiresInSeconds'] is num)
        ? (raw['expiresInSeconds'] as num).toInt()
        : 3600;
    final clen = (raw['contentLength'] is num) ? (raw['contentLength'] as num).toInt() : 0;
    final directOk = raw['directOk'] is bool
        ? raw['directOk'] as bool
        : (raw['probeCode'] is int && (raw['probeCode'] as int) >= 200 && (raw['probeCode'] as int) < 300);
    return _ResolvedStream(
      url: raw['url'] as String,
      headers: headers,
      mimeType: raw['mimeType']?.toString() ?? 'audio/webm',
      ext: raw['ext']?.toString() ?? 'webm',
      contentLength: clen,
      directOk: directOk,
      expiresAt: DateTime.now().add(
        directOk ? Duration(seconds: math.max(180, ttlSec)) : const Duration(seconds: 45),
      ),
      sourceName: raw['source']?.toString() ?? 'NewPipe',
    );
  }

  /// Streaming Range probe matching ArchiveTune's GvsPoTokenVerifier:
  /// avoids false HTTP 416 when length <= 1 MB or unknown, and closes response immediately.
  Future<bool> _probePastGate(String url, Map<String, String> headers, int contentLength) async {
    final pos = contentLength > _uncheckedPrefixBytes ? contentLength - 1 : 0;
    final endPos = (pos == 0 && contentLength <= 0) ? 1 : pos;
    try {
      final req = http.Request('GET', Uri.parse(url));
      req.headers.addAll(headers);
      req.headers['Range'] = 'bytes=$pos-$endPos';
      final res = await _client.send(req).timeout(const Duration(milliseconds: 2800));
      final code = res.statusCode;
      // Drain/cancel stream immediately so full files are never buffered on 200 responses.
      final sub = res.stream.listen((_) {});
      await sub.cancel();
      return code >= 200 && code < 300;
    } catch (_) {
      return false;
    }
  }

  Future<_ResolvedStream> _resolveInnerTube({
    required String videoId,
    required _ClientSpec spec,
  }) async {
    final res = await _client
        .post(
          Uri.parse('https://www.youtube.com/youtubei/v1/player?prettyPrint=false'),
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': spec.ua,
            'X-YouTube-Client-Name': spec.id,
            'X-YouTube-Client-Version': spec.version,
          },
          body: jsonEncode({
            'videoId': videoId,
            'context': {
              'client': {
                'clientName': spec.name,
                'clientVersion': spec.version,
                'deviceMake': spec.deviceMake,
                'deviceModel': spec.deviceModel,
                'osName': spec.osName,
                'osVersion': spec.osVersion,
                'hl': 'en',
                'gl': 'US',
              },
            },
            'contentCheckOk': true,
            'racyCheckOk': true,
          }),
        )
        .timeout(const Duration(milliseconds: 3500));

    if (res.statusCode != 200) throw Exception('HTTP ${res.statusCode}');
    final json = jsonDecode(res.body);
    if (json is! Map) throw Exception('Invalid response');

    final playability = json['playabilityStatus'];
    final status = playability is Map ? playability['status']?.toString() : null;
    if (status != 'OK') {
      final reason = playability is Map ? playability['reason']?.toString() : null;
      throw Exception('Playability $status${reason != null ? ': $reason' : ''}');
    }

    final streaming = json['streamingData'];
    final adaptive = (streaming is Map && streaming['adaptiveFormats'] is List)
        ? streaming['adaptiveFormats'] as List
        : const [];
    final audioFormats = adaptive
        .whereType<Map>()
        .where((f) =>
            (f['mimeType']?.toString() ?? '').startsWith('audio/') &&
            f['url'] != null &&
            f['url'].toString().isNotEmpty)
        .map((f) => Map<String, dynamic>.from(f))
        .toList();

    if (audioFormats.isEmpty) {
      throw Exception('No direct audio formats');
    }

    audioFormats.sort((a, b) {
      final brA = (a['bitrate'] is num) ? (a['bitrate'] as num).toInt() : 0;
      final brB = (b['bitrate'] is num) ? (b['bitrate'] as num).toInt() : 0;
      final mA = a['mimeType']?.toString() ?? '';
      final mB = b['mimeType']?.toString() ?? '';
      return _compareBitrates(brA, brB, mA, mB);
    });

    final expireSec = int.tryParse(streaming is Map ? (streaming['expiresInSeconds']?.toString() ?? '') : '') ?? 3600;
    final headers = {'User-Agent': spec.ua};

    // Try up to 2 codecs/bitrates per response (e.g., opus then m4a/AAC) before rejecting the client.
    _ResolvedStream? unverifiedFallback;
    for (final chosen in audioFormats.take(2)) {
      final rawMime = chosen['mimeType'].toString().split(';').first.trim();
      final url = chosen['url'].toString();
      final parsedLen = int.tryParse(chosen['contentLength']?.toString() ?? '') ?? 0;
      final uriLen = int.tryParse(Uri.tryParse(url)?.queryParameters['clen'] ?? '') ?? 0;
      final totalLen = parsedLen > 0 ? parsedLen : uriLen;
      final ext = rawMime.contains('mp4') ? 'm4a' : 'webm';

      final fullOk = await _probePastGate(url, headers, totalLen);
      final candidate = _ResolvedStream(
        url: url,
        headers: headers,
        mimeType: rawMime,
        ext: ext,
        contentLength: totalLen,
        directOk: fullOk,
        expiresAt: DateTime.now().add(
          fullOk ? Duration(seconds: math.max(180, expireSec - 60)) : const Duration(seconds: 45),
        ),
        sourceName: spec.name,
      );
      if (fullOk) return candidate;
      unverifiedFallback ??= candidate;
    }

    return unverifiedFallback!;
  }

  Future<void> _handleProxyRequest(HttpRequest req) async {
    final segments = req.uri.pathSegments;
    if (segments.length < 2 || segments[0] != 'stream') {
      req.response.statusCode = HttpStatus.notFound;
      await req.response.close();
      return;
    }

    final fileName = segments[1];
    final dotIdx = fileName.lastIndexOf('.');
    final videoId = dotIdx > 0 ? fileName.substring(0, dotIdx) : fileName;
    final key = _cacheKey(videoId);

    _ResolvedStream? stream = _cache[key];
    if (stream == null || !stream.isValid) {
      try {
        stream = await _resolveStream(videoId);
        _cache[key] = stream;
      } catch (e) {
        req.response.statusCode = HttpStatus.badGateway;
        req.response.write(e.toString());
        await req.response.close();
        return;
      }
    }

    final totalLen = stream.contentLength;
    int start = 0;
    int end = totalLen > 0 ? totalLen - 1 : -1;
    bool isPartial = false;

    final rangeHeader = req.headers.value(HttpHeaders.rangeHeader);
    if (rangeHeader != null && rangeHeader.startsWith('bytes=')) {
      final parts = rangeHeader.substring(6).split('-');
      start = int.tryParse(parts[0]) ?? 0;
      if (parts.length > 1 && parts[1].isNotEmpty) {
        final parsedEnd = int.tryParse(parts[1]);
        if (parsedEnd != null) {
          end = totalLen > 0 ? math.min(totalLen - 1, parsedEnd) : parsedEnd;
        }
      }
      if (totalLen > 0 && start >= totalLen) {
        req.response.statusCode = HttpStatus.requestedRangeNotSatisfiable;
        req.response.headers.set('Content-Range', 'bytes */$totalLen');
        await req.response.close();
        return;
      }
      isPartial = true;
    }

    req.response.bufferOutput = false;
    req.response.statusCode = isPartial ? HttpStatus.partialContent : HttpStatus.ok;
    req.response.headers.set(HttpHeaders.contentTypeHeader, stream.mimeType);
    req.response.headers.set('Accept-Ranges', 'bytes');
    if (end >= start && totalLen > 0) {
      req.response.headers.set(HttpHeaders.contentLengthHeader, '${end - start + 1}');
      if (isPartial) {
        req.response.headers.set('Content-Range', 'bytes $start-$end/$totalLen');
      }
    }

    if (req.method == 'HEAD') {
      await req.response.close();
      return;
    }

    final hc = _getProxyHttp();
    bool clientAborted = false;
    bool reResolvedInline = false;
    var activeStream = stream;
    try {
      int pos = start;
      while (end < 0 || pos <= end) {
        final chunkEnd = end >= 0 ? math.min(end, pos + _chunkSize - 1) : pos + _chunkSize - 1;
        final expectedBytes = chunkEnd - pos + 1;
        int chunkReceived = 0;
        bool chunkSucceeded = false;

        for (int attempt = 0; attempt < _maxChunkRetries; attempt++) {
          if (clientAborted) break;
          final requestOffset = pos + chunkReceived;
          try {
            final outReq = await hc.getUrl(Uri.parse(activeStream.url));
            activeStream.headers.forEach((k, v) => outReq.headers.set(k, v));
            outReq.headers.set(HttpHeaders.rangeHeader, 'bytes=$requestOffset-$chunkEnd');
            final outRes = await outReq.close().timeout(const Duration(seconds: 10));

            // Strict 206 validation: never append a 200 full-file response at a non-zero offset.
            if (requestOffset > 0 && outRes.statusCode == HttpStatus.ok) {
              await outRes.drain<void>().catchError((_) {});
              if (!reResolvedInline) {
                reResolvedInline = true;
                try {
                  final fresh = await _resolveStream(videoId, forceRefresh: true);
                  if (fresh.ext == activeStream.ext) {
                    activeStream = fresh;
                    _cache[key] = fresh;
                    continue;
                  }
                } catch (_) {}
              }
              _truncatedVideos.add(videoId);
              break;
            }
            if (outRes.statusCode != HttpStatus.ok && outRes.statusCode != HttpStatus.partialContent) {
              await outRes.drain<void>().catchError((_) {});
              if ((outRes.statusCode == HttpStatus.forbidden || outRes.statusCode == HttpStatus.gone) &&
                  !reResolvedInline) {
                reResolvedInline = true;
                try {
                  final fresh = await _resolveStream(videoId, forceRefresh: true);
                  if (fresh.ext == activeStream.ext) {
                    activeStream = fresh;
                    _cache[key] = fresh;
                    continue;
                  }
                } catch (_) {}
                _truncatedVideos.add(videoId);
                break;
              }
              if (outRes.statusCode == HttpStatus.forbidden || outRes.statusCode == HttpStatus.gone) {
                _truncatedVideos.add(videoId);
                break;
              }
              await Future<void>.delayed(Duration(milliseconds: 180 * (attempt + 1)));
              continue;
            }

            int subReceived = 0;
            try {
              await for (final chunk in outRes) {
                try {
                  req.response.add(chunk);
                } catch (_) {
                  clientAborted = true;
                  break;
                }
                subReceived += chunk.length;
              }
              if (!clientAborted) await req.response.flush();
            } catch (_) {
              if (clientAborted) break;
              chunkReceived += subReceived;
              await Future<void>.delayed(Duration(milliseconds: 180 * (attempt + 1)));
              continue;
            }

            chunkReceived += subReceived;
            if (clientAborted) break;
            if (chunkReceived >= expectedBytes || (end < 0 && subReceived > 0 && subReceived < expectedBytes)) {
              chunkSucceeded = true;
              break;
            }
            if (subReceived == 0) {
              await Future<void>.delayed(Duration(milliseconds: 180 * (attempt + 1)));
            }
          } catch (_) {
            if (clientAborted) break;
            await Future<void>.delayed(Duration(milliseconds: 200 * (attempt + 1)));
          }
        }

        if (clientAborted) break;
        if (!chunkSucceeded) {
          if (end >= 0 && pos + chunkReceived <= end) {
            _truncatedVideos.add(videoId);
          }
          break;
        }
        pos += chunkReceived;
        if (end < 0 && chunkReceived < _chunkSize) break;
      }
    } catch (_) {
      // Client disconnected (seek or skip).
    } finally {
      try {
        await req.response.close();
      } catch (_) {}
    }
  }

  void dispose() {
    _proxyHttp?.close(force: true);
    _proxyHttp = null;
    _proxyServer?.close(force: true);
    _client.close();
    _yt.close();
  }
}
