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
/// matching ArchiveTune's multi-client strategy) and serves them to libmpv/media_kit
/// through an in-process loopback HTTP proxy that sends required chunked `Range:`
/// requests (fixing HTTP 403 errors from direct googlevideo URLs).
class AudioStreamService {
  AudioStreamService({http.Client? client})
      : _client = client ?? http.Client(),
        _yt = YoutubeExplode();

  final http.Client _client;
  final YoutubeExplode _yt;
  final Map<String, _ResolvedStream> _cache = {};

  HttpServer? _proxyServer;
  int? _proxyPort;
  Future<void>? _proxyStarting;

  static const _ios20Ua =
      'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';
  static const _ios19Ua =
      'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)';
  static const _chunkSize = 512 * 1024;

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
    return 'http://127.0.0.1:$_proxyPort/stream/$videoId.${stream.ext}';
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

    // 2. IOS 19.45.4 fallback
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
                'deviceMake': 'Apple',
                'deviceModel': 'iPhone16,2',
                'osName': 'iPhone',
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

    final hc = HttpClient()..connectionTimeout = const Duration(seconds: 10);
    try {
      int pos = start;
      while (end < 0 || pos <= end) {
        final chunkEnd = end >= 0 ? math.min(end, pos + _chunkSize - 1) : pos + _chunkSize - 1;
        final outReq = await hc.getUrl(Uri.parse(stream.url));
        outReq.headers.set(HttpHeaders.userAgentHeader, stream.userAgent);
        outReq.headers.set(HttpHeaders.rangeHeader, 'bytes=$pos-$chunkEnd');
        final outRes = await outReq.close();

        if (outRes.statusCode != 200 && outRes.statusCode != 206) {
          debugPrint('Stream proxy chunk $pos-$chunkEnd HTTP ${outRes.statusCode} for $videoId');
          break;
        }

        int received = 0;
        await for (final chunk in outRes) {
          req.response.add(chunk);
          received += chunk.length;
        }
        await req.response.flush();
        if (received == 0) break;
        pos += received;
        if (end < 0 && received < _chunkSize) break;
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
