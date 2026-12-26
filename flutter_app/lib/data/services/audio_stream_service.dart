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
  });

  final String url;
  final Map<String, String> headers;
  final String mimeType;
  final String ext;
  final int contentLength;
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
  });

  final String url;
  final Map<String, String> headers;
  final String mimeType;
  final String ext;
  final int contentLength;
  final bool directOk;
  final DateTime expiresAt;

  String get userAgent => headers['User-Agent'] ?? '';
  bool get isValid => expiresAt.isAfter(DateTime.now());
}

/// Resolves playable full-length YouTube audio streams:
/// - On Android & Android TV: delegates to the native stream resolver (NewPipeExtractor
///   + on-device Web Proof-of-Origin tokens) and verifies HTTP 200–206 at the last byte
///   past YouTube's 1 MB CDN gate, returning direct HTTPS URL + matching headers to libmpv.
/// - On desktop fallback (Windows / Linux mpv IPC): resolves via InnerTube clients and
///   streams through an 8 MiB chunked loopback proxy with strict 206 Range validation
///   (never appending a full 200 response mid-track or swapping containers mid-stream).
class AudioStreamService {
  AudioStreamService({http.Client? client})
      : _client = client ?? http.Client(),
        _yt = YoutubeExplode();

  static const _nativeChannel = MethodChannel('com.snapix.valotune/stream_resolver');
  static const _ios20Ua =
      'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';
  static const _androidVrUa =
      'com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';
  static const _androidUa =
      'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip';
  static const _chunkSize = 8 * 1024 * 1024; // 8 MiB chunks matching high-throughput streaming
  static const _maxChunkRetries = 3;
  static const _uncheckedPrefixBytes = 1000000;

  final http.Client _client;
  final YoutubeExplode _yt;
  final Map<String, _ResolvedStream> _cache = {};
  final Set<String> _truncatedVideos = {};

  HttpServer? _proxyServer;
  int? _proxyPort;
  Future<void>? _proxyStarting;

  bool consumeTruncatedFlag(String videoId) => _truncatedVideos.remove(videoId);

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

  /// Resolves a playable audio source with URL and required HTTP headers.
  Future<ResolvedAudioSource> resolveAudioSource(
    String videoId, {
    bool forceRefresh = false,
  }) async {
    _truncatedVideos.remove(videoId);
    _ResolvedStream? stream = forceRefresh ? null : _cache[videoId];
    if (stream == null || !stream.isValid) {
      stream = await _resolveStream(videoId, forceRefresh: forceRefresh);
      _cache[videoId] = stream;
      if (_cache.length > 48) {
        _cache.remove(_cache.keys.first);
      }
    }

    if (kIsWeb || stream.directOk) {
      return ResolvedAudioSource(
        url: stream.url,
        headers: stream.headers,
        mimeType: stream.mimeType,
        ext: stream.ext,
        contentLength: stream.contentLength,
      );
    }

    await _ensureProxy();
    final nonce = forceRefresh ? '?r=${DateTime.now().millisecondsSinceEpoch}' : '';
    return ResolvedAudioSource(
      url: 'http://127.0.0.1:$_proxyPort/stream/$videoId.${stream.ext}$nonce',
      headers: const {},
      mimeType: stream.mimeType,
      ext: stream.ext,
      contentLength: stream.contentLength,
    );
  }

  Future<String> resolveAudioUrl(String videoId, {bool forceRefresh = false}) async {
    final src = await resolveAudioSource(videoId, forceRefresh: forceRefresh);
    return src.url;
  }

  Future<_ResolvedStream> _resolveStream(String videoId, {bool forceRefresh = false}) async {
    final errors = <String>[];

    // 1. On Android & Android TV, resolve via native NewPipeExtractor + Web PoToken engine.
    //    Returns a direct HTTPS URL verified past byte 1,000,000 with matching headers.
    if (!kIsWeb && Platform.isAndroid) {
      try {
        final raw = await _nativeChannel.invokeMethod<Map<dynamic, dynamic>>(
          'resolveStream',
          {'videoId': videoId, 'forceRefresh': forceRefresh},
        );
        if (raw != null && raw['url'] is String && (raw['url'] as String).isNotEmpty) {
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
          final clen = (raw['contentLength'] is num)
              ? (raw['contentLength'] as num).toInt()
              : 0;
          return _ResolvedStream(
            url: raw['url'] as String,
            headers: headers,
            mimeType: raw['mimeType']?.toString() ?? 'audio/webm',
            ext: raw['ext']?.toString() ?? 'webm',
            contentLength: clen,
            directOk: true,
            expiresAt: DateTime.now().add(Duration(seconds: math.max(300, ttlSec))),
          );
        }
      } catch (e) {
        errors.add('Native: $e');
        debugPrint('Native stream resolver warning for $videoId: $e');
      }
    }

    // 2. Fallback: ANDROID_VR 1.65.10 -> IOS 20.10.4 -> ANDROID 20.10.38 -> youtube_explode_dart
    final fallbackClients = [
      (
        name: 'ANDROID_VR',
        version: '1.65.10',
        id: '28',
        osName: 'Android',
        osVersion: '12L',
        deviceMake: 'Oculus',
        deviceModel: 'Quest 3',
        ua: _androidVrUa,
      ),
      (
        name: 'IOS',
        version: '20.10.4',
        id: '5',
        osName: 'iPhone',
        osVersion: '18.3.2.22D82',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        ua: _ios20Ua,
      ),
      (
        name: 'ANDROID',
        version: '20.10.38',
        id: '3',
        osName: 'Android',
        osVersion: '14',
        deviceMake: 'Google',
        deviceModel: 'Pixel 8',
        ua: _androidUa,
      ),
    ];

    _ResolvedStream? prefixOnlyCandidate;
    for (final c in fallbackClients) {
      try {
        final candidate = await _resolveInnerTube(
          videoId: videoId,
          clientName: c.name,
          clientVersion: c.version,
          clientId: c.id,
          osName: c.osName,
          osVersion: c.osVersion,
          deviceMake: c.deviceMake,
          deviceModel: c.deviceModel,
          userAgent: c.ua,
        );
        if (candidate.directOk) return candidate;
        prefixOnlyCandidate ??= candidate;
      } catch (e) {
        errors.add('${c.name}: $e');
      }
    }

    // 3. youtube_explode_dart fallback
    try {
      final manifest = await _yt.videos.streamsClient
          .getManifest(videoId)
          .timeout(const Duration(seconds: 12));
      if (manifest.audioOnly.isNotEmpty) {
        final best = manifest.audioOnly.withHighestBitrate();
        final ext = best.container.name.toLowerCase() == 'mp4' ? 'm4a' : 'webm';
        final url = best.url.toString();
        final clen = best.size.totalBytes;
        final fullOk = await _probePastGate(url, {'User-Agent': _ios20Ua}, clen);
        final s = _ResolvedStream(
          url: url,
          headers: const {'User-Agent': _ios20Ua},
          mimeType: ext == 'm4a' ? 'audio/mp4' : 'audio/webm',
          ext: ext,
          contentLength: clen,
          directOk: fullOk,
          expiresAt: DateTime.now().add(const Duration(hours: 2)),
        );
        if (fullOk) return s;
        prefixOnlyCandidate ??= s;
      }
    } catch (e) {
      errors.add('YTExplode: $e');
    }

    if (prefixOnlyCandidate != null) return prefixOnlyCandidate;
    throw Exception('Unable to resolve playable audio (${errors.join('; ')})');
  }

  Future<bool> _probePastGate(String url, Map<String, String> headers, int contentLength) async {
    final pos = contentLength > _uncheckedPrefixBytes ? contentLength - 1 : _uncheckedPrefixBytes;
    try {
      final probe = await _client.get(
        Uri.parse(url),
        headers: {...headers, 'Range': 'bytes=$pos-$pos'},
      ).timeout(const Duration(seconds: 6));
      return probe.statusCode >= 200 && probe.statusCode < 300;
    } catch (_) {
      return false;
    }
  }

  Future<_ResolvedStream> _resolveInnerTube({
    required String videoId,
    required String clientName,
    required String clientVersion,
    required String clientId,
    required String osName,
    required String osVersion,
    required String deviceMake,
    required String deviceModel,
    required String userAgent,
  }) async {
    final res = await _client
        .post(
          Uri.parse('https://www.youtube.com/youtubei/v1/player?prettyPrint=false'),
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': userAgent,
            'X-YouTube-Client-Name': clientId,
            'X-YouTube-Client-Version': clientVersion,
          },
          body: jsonEncode({
            'videoId': videoId,
            'context': {
              'client': {
                'clientName': clientName,
                'clientVersion': clientVersion,
                'deviceMake': deviceMake,
                'deviceModel': deviceModel,
                'osName': osName,
                'osVersion': osVersion,
                'hl': 'en',
                'gl': 'US',
              },
            },
            'contentCheckOk': true,
            'racyCheckOk': true,
          }),
        )
        .timeout(const Duration(seconds: 10));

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
      throw Exception('No direct audio formats returned');
    }

    audioFormats.sort((a, b) {
      final brA = (a['bitrate'] is num) ? (a['bitrate'] as num).toInt() : 0;
      final brB = (b['bitrate'] is num) ? (b['bitrate'] as num).toInt() : 0;
      return brB.compareTo(brA);
    });

    final chosen = audioFormats.first;
    final rawMime = chosen['mimeType'].toString().split(';').first.trim();
    final url = chosen['url'].toString();
    final parsedLen = int.tryParse(chosen['contentLength']?.toString() ?? '') ?? 0;
    final uriLen = int.tryParse(Uri.tryParse(url)?.queryParameters['clen'] ?? '') ?? 0;
    final totalLen = parsedLen > 0 ? parsedLen : uriLen;
    final ext = rawMime.contains('mp4') ? 'm4a' : 'webm';
    final expireSec = int.tryParse(streaming is Map ? (streaming['expiresInSeconds']?.toString() ?? '') : '') ?? 3600;
    final headers = {'User-Agent': userAgent};

    // Probe past YouTube's 1 MB gate instead of byte 0-1023 so we catch 403-gated URLs accurately.
    final fullOk = await _probePastGate(url, headers, totalLen);

    return _ResolvedStream(
      url: url,
      headers: headers,
      mimeType: rawMime,
      ext: ext,
      contentLength: totalLen,
      directOk: fullOk,
      expiresAt: DateTime.now().add(Duration(seconds: math.max(300, expireSec - 120))),
    );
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

    _ResolvedStream? stream = _cache[videoId];
    if (stream == null || !stream.isValid) {
      try {
        stream = await _resolveStream(videoId);
        _cache[videoId] = stream;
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

    final hc = HttpClient()
      ..connectionTimeout = const Duration(seconds: 10)
      ..idleTimeout = const Duration(seconds: 20);
    bool clientAborted = false;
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
            final outReq = await hc.getUrl(Uri.parse(stream.url));
            stream.headers.forEach((k, v) => outReq.headers.set(k, v));
            outReq.headers.set(HttpHeaders.rangeHeader, 'bytes=$requestOffset-$chunkEnd');
            final outRes = await outReq.close().timeout(const Duration(seconds: 12));

            // Strict 206 validation: never append a 200 full-file response at a non-zero offset
            // (which corrupts the container or makes playback restart from 0:00).
            if (requestOffset > 0 && outRes.statusCode == HttpStatus.ok) {
              await outRes.drain<void>().catchError((_) {});
              _truncatedVideos.add(videoId);
              debugPrint('Stream proxy rejected HTTP 200 for non-zero offset $requestOffset on $videoId');
              clientAborted = false;
              break;
            }
            if (outRes.statusCode != HttpStatus.ok && outRes.statusCode != HttpStatus.partialContent) {
              await outRes.drain<void>().catchError((_) {});
              debugPrint('Stream proxy HTTP ${outRes.statusCode} at byte $requestOffset for $videoId');
              if (outRes.statusCode == HttpStatus.forbidden || outRes.statusCode == HttpStatus.gone) {
                _truncatedVideos.add(videoId);
                break;
              }
              await Future<void>.delayed(Duration(milliseconds: 220 * (attempt + 1)));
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
              await Future<void>.delayed(Duration(milliseconds: 220 * (attempt + 1)));
              continue;
            }

            chunkReceived += subReceived;
            if (clientAborted) break;
            if (chunkReceived >= expectedBytes || (end < 0 && subReceived > 0 && subReceived < expectedBytes)) {
              chunkSucceeded = true;
              break;
            }
            if (subReceived == 0) {
              await Future<void>.delayed(Duration(milliseconds: 220 * (attempt + 1)));
            }
          } catch (_) {
            if (clientAborted) break;
            await Future<void>.delayed(Duration(milliseconds: 250 * (attempt + 1)));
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
      hc.close(force: true);
      try {
        await req.response.close();
      } catch (_) {}
    }
  }

  void dispose() {
    _proxyServer?.close(force: true);
    _client.close();
    _yt.close();
  }
}
