import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:youtube_explode_dart/youtube_explode_dart.dart';

class _ResolvedStream {
  const _ResolvedStream({
    required this.url,
    required this.userAgent,
    required this.mimeType,
    required this.ext,
    required this.contentLength,
    required this.requiresRangeProxy,
    required this.expiresAt,
  });

  final String url;
  final String userAgent;
  final String mimeType;
  final String ext;
  final int contentLength;
  final bool requiresRangeProxy;
  final DateTime expiresAt;

  bool get isValid => expiresAt.isAfter(DateTime.now());
}

/// Resolves playable YouTube audio streams via InnerTube (IOS 20.10.4 primary,
/// ANDROID_VR & IOS 19.45.4 fallbacks, plus youtube_explode_dart) and serves them
/// to libmpv/media_kit through a resilient loopback HTTP proxy that sends chunked
/// `Range:` requests and auto-retries/refreshes URLs mid-stream on 403/410/resets
/// so songs never truncate or auto-skip early.
class AudioStreamService {
  AudioStreamService({http.Client? client})
      : _client = client ?? http.Client(),
        _yt = YoutubeExplode();

  final http.Client _client;
  final YoutubeExplode _yt;
  final Map<String, _ResolvedStream> _cache = {};
  final Set<String> _truncatedVideos = {};

  HttpServer? _proxyServer;
  int? _proxyPort;
  Future<void>? _proxyStarting;

  static const _ios20Ua =
      'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';
  static const _ios19Ua =
      'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)';
  static const _androidVrUa =
      'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';
  static const _chunkSize = 256 * 1024;
  static const _maxChunkRetries = 4;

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

  Future<String> resolveAudioUrl(String videoId, {bool forceRefresh = false}) async {
    _truncatedVideos.remove(videoId);
    _ResolvedStream? stream = forceRefresh ? null : _cache[videoId];
    if (stream == null || !stream.isValid) {
      stream = await _resolveStream(videoId);
      _cache[videoId] = stream;
      if (_cache.length > 48) {
        _cache.remove(_cache.keys.first);
      }
    }

    if (kIsWeb || !stream.requiresRangeProxy) {
      return stream.url;
    }

    await _ensureProxy();
    final nonce = forceRefresh ? '?r=${DateTime.now().millisecondsSinceEpoch}' : '';
    return 'http://127.0.0.1:$_proxyPort/stream/$videoId.${stream.ext}$nonce';
  }

  Future<_ResolvedStream> _resolveStream(String videoId) async {
    final errors = <String>[];

    // 1. IOS 20.10.4 (verified returning HTTP 206 Opus itag 251 / AAC itag 140)
    try {
      return await _resolveInnerTube(
        videoId: videoId,
        clientName: 'IOS',
        clientVersion: '20.10.4',
        clientId: '5',
        osVersion: '18.3.2.22D82',
        userAgent: _ios20Ua,
      );
    } catch (e) {
      errors.add('IOS20: $e');
    }

    // 2. ANDROID_VR 1.60.19 fallback (high reliability for long sessions)
    try {
      return await _resolveInnerTube(
        videoId: videoId,
        clientName: 'ANDROID_VR',
        clientVersion: '1.60.19',
        clientId: '28',
        osVersion: '12L',
        userAgent: _androidVrUa,
        deviceMake: 'Oculus',
        deviceModel: 'Quest 3',
        osName: 'Android',
      );
    } catch (e) {
      errors.add('AVR: $e');
    }

    // 3. IOS 19.45.4 fallback
    try {
      return await _resolveInnerTube(
        videoId: videoId,
        clientName: 'IOS',
        clientVersion: '19.45.4',
        clientId: '5',
        osVersion: '18.1.0.22B83',
        userAgent: _ios19Ua,
      );
    } catch (e) {
      errors.add('IOS19: $e');
    }

    // 3. youtube_explode_dart fallback
    try {
      final manifest = await _yt.videos.streamsClient
          .getManifest(videoId)
          .timeout(const Duration(seconds: 12));
      if (manifest.audioOnly.isNotEmpty) {
        final best = manifest.audioOnly.withHighestBitrate();
        final ext = best.container.name.toLowerCase() == 'mp4' ? 'm4a' : 'webm';
        return _ResolvedStream(
          url: best.url.toString(),
          userAgent: _ios20Ua,
          mimeType: ext == 'm4a' ? 'audio/mp4' : 'audio/webm',
          ext: ext,
          contentLength: best.size.totalBytes,
          requiresRangeProxy: true,
          expiresAt: DateTime.now().add(const Duration(hours: 2)),
        );
      }
      if (manifest.muxed.isNotEmpty) {
        final best = manifest.muxed.withHighestBitrate();
        return _ResolvedStream(
          url: best.url.toString(),
          userAgent: _ios20Ua,
          mimeType: 'video/mp4',
          ext: 'mp4',
          contentLength: best.size.totalBytes,
          requiresRangeProxy: true,
          expiresAt: DateTime.now().add(const Duration(hours: 2)),
        );
      }
    } catch (e) {
      errors.add('YTExplode: $e');
    }

    throw Exception('Unable to resolve playable audio (${errors.join('; ')})');
  }

  Future<_ResolvedStream> _resolveInnerTube({
    required String videoId,
    required String clientName,
    required String clientVersion,
    required String clientId,
    required String osVersion,
    required String userAgent,
    String deviceMake = 'Apple',
    String deviceModel = 'iPhone16,2',
    String osName = 'iPhone',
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

    if (res.statusCode != 200) {
      throw Exception('HTTP ${res.statusCode}');
    }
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

    // Prefer highest-bitrate audio/mp4 (AAC) or opus webm — libmpv plays both crisply;
    // slightly prefer opus (itag 251) or high-bitrate m4a (itag 140).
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

    // Quick first-chunk sanity probe to ensure this URL actually serves 200/206 bytes.
    final probe = await _client.get(
      Uri.parse(url),
      headers: {'User-Agent': userAgent, 'Range': 'bytes=0-1023'},
    ).timeout(const Duration(seconds: 6));
    if (probe.statusCode != 200 && probe.statusCode != 206) {
      throw Exception('Stream probe returned HTTP ${probe.statusCode}');
    }

    return _ResolvedStream(
      url: url,
      userAgent: userAgent,
      mimeType: rawMime,
      ext: ext,
      contentLength: totalLen,
      requiresRangeProxy: true,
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
    bool hitUnrecoverableError = false;
    _ResolvedStream activeStream = stream;
    try {
      int pos = start;
      while (end < 0 || pos <= end) {
        final chunkEnd = end >= 0 ? math.min(end, pos + _chunkSize - 1) : pos + _chunkSize - 1;
        final expectedBytes = chunkEnd - pos + 1;
        int chunkReceived = 0;
        bool chunkSucceeded = false;

        for (int attempt = 0; attempt < _maxChunkRetries; attempt++) {
          if (clientAborted) break;
          try {
            final outReq = await hc.getUrl(Uri.parse(activeStream.url));
            outReq.headers.set(HttpHeaders.userAgentHeader, activeStream.userAgent);
            outReq.headers.set(HttpHeaders.rangeHeader, 'bytes=${pos + chunkReceived}-$chunkEnd');
            final outRes = await outReq.close().timeout(const Duration(seconds: 12));

            if (outRes.statusCode == 403 || outRes.statusCode == 410 || attempt >= 2) {
              if (outRes.statusCode != 200 && outRes.statusCode != 206) {
                debugPrint('Stream proxy HTTP ${outRes.statusCode} at byte ${pos + chunkReceived} for $videoId; refreshing URL (attempt ${attempt + 1})');
                await outRes.drain<void>().catchError((_) {});
                final refreshed = await _resolveStream(videoId);
                // Only swap seamlessly if byte length matches (or length unknown)
                if (activeStream.contentLength == 0 ||
                    refreshed.contentLength == 0 ||
                    refreshed.contentLength == activeStream.contentLength) {
                  activeStream = refreshed;
                  _cache[videoId] = refreshed;
                } else {
                  hitUnrecoverableError = true;
                  break;
                }
                await Future<void>.delayed(Duration(milliseconds: 180 * (attempt + 1)));
                continue;
              }
            } else if (outRes.statusCode != 200 && outRes.statusCode != 206) {
              debugPrint('Stream proxy chunk $pos-$chunkEnd HTTP ${outRes.statusCode} for $videoId (attempt ${attempt + 1})');
              await outRes.drain<void>().catchError((_) {});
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
              // Mid-chunk socket reset from googlevideo — retry from exact byte offset!
              if (clientAborted) break;
              chunkReceived += subReceived;
              debugPrint('Stream proxy socket drop at byte ${pos + chunkReceived} for $videoId; retrying (attempt ${attempt + 1})');
              await Future<void>.delayed(Duration(milliseconds: 200 * (attempt + 1)));
              continue;
            }

            chunkReceived += subReceived;
            if (clientAborted) break;
            if (chunkReceived >= expectedBytes || (end < 0 && subReceived < expectedBytes && subReceived > 0)) {
              chunkSucceeded = true;
              break;
            }
            if (subReceived == 0) {
              final refreshed = await _resolveStream(videoId);
              if (activeStream.contentLength == 0 ||
                  refreshed.contentLength == 0 ||
                  refreshed.contentLength == activeStream.contentLength) {
                activeStream = refreshed;
                _cache[videoId] = refreshed;
              }
              await Future<void>.delayed(Duration(milliseconds: 200 * (attempt + 1)));
            } else {
              // Partial chunk delivered — loop continues from pos + chunkReceived.
              if (end < 0) {
                chunkSucceeded = true;
                break;
              }
            }
          } catch (e) {
            if (clientAborted) break;
            debugPrint('Stream proxy chunk retry ${attempt + 1}/$_maxChunkRetries for $videoId: $e');
            if (attempt == 1) {
              try {
                final refreshed = await _resolveStream(videoId);
                if (activeStream.contentLength == 0 ||
                    refreshed.contentLength == 0 ||
                    refreshed.contentLength == activeStream.contentLength) {
                  activeStream = refreshed;
                  _cache[videoId] = refreshed;
                }
              } catch (_) {}
            }
            await Future<void>.delayed(Duration(milliseconds: 250 * (attempt + 1)));
          }
        }

        if (clientAborted) break;
        if (!chunkSucceeded || hitUnrecoverableError) {
          if (end >= 0 && pos + chunkReceived <= end) {
            _truncatedVideos.add(videoId);
            debugPrint('Stream proxy truncated at ${pos + chunkReceived}/$end for $videoId');
          }
          break;
        }
        pos += chunkReceived;
        if (end < 0 && chunkReceived < _chunkSize) break;
      }
    } catch (_) {
      // Client disconnected (e.g., user skipped or sought to a new position).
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
