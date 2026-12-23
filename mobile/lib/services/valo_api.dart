import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../models/song.dart';
import 'native_audio_resolver.dart';

const apiBase = String.fromEnvironment(
  'VALOTUNE_API',
  defaultValue: 'https://valotune.vercel.app',
);

class ValoApi {
  static final http.Client _client = http.Client();
  static const NativeAudioResolver _nativeResolver = NativeAudioResolver();

  static Future<List<Song>> search(String query) async {
    final uri = Uri.parse(apiBase + '/api/search')
        .replace(queryParameters: {'q': query});
    final response =
        await _client.get(uri).timeout(const Duration(seconds: 25));
    if (response.statusCode != 200) {
      throw Exception(_errorMessage(response, 'Music search is unavailable.'));
    }
    final json = jsonDecode(response.body) as Map<String, dynamic>;
    return (json['songs'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(Song.fromJson)
        .where((song) => song.videoId.isNotEmpty)
        .toList();
  }

  static Future<List<Map<String, dynamic>>> home() async {
    final response = await _client
        .get(Uri.parse(apiBase + '/api/home'))
        .timeout(const Duration(seconds: 30));
    if (response.statusCode != 200) {
      throw Exception(_errorMessage(response, 'Home collections are unavailable.'));
    }
    final decoded = jsonDecode(response.body);
    if (decoded is! List) return const [];
    return decoded.whereType<Map<String, dynamic>>().toList();
  }

  static Future<Map<String, dynamic>> resolveStream(
    Song song, {
    String quality = 'best',
  }) async {
    if (song.streamUrl != null && song.streamUrl!.startsWith('https://')) {
      return {'url': song.streamUrl, 'headers': <String, String>{}};
    }
    // Android prefers the ArchiveTune-derived native youtubei resolver.
    // Keep the API resolver as a fallback for other platforms and devices
    // where the native bridge is not installed or cannot resolve the track.
    if (Platform.isAndroid) {
      final native = await _nativeResolver.resolveStream(
        videoId: song.videoId,
        quality: quality,
      );
      if (native != null) return native;
    }

    final uri = Uri.parse(apiBase + '/api/stream').replace(
      queryParameters: {
        'videoId': song.videoId,
        'quality': quality,
      },
    );
    final response =
        await _client.get(uri).timeout(const Duration(seconds: 35));
    if (response.statusCode != 200) {
      throw Exception(_errorMessage(response, 'Could not resolve an audio stream.'));
    }
    final result = jsonDecode(response.body) as Map<String, dynamic>;
    final url = result['url']?.toString() ?? '';
    if (!url.startsWith('https://')) {
      throw Exception('The audio provider returned an invalid stream URL.');
    }
    return result;
  }

  static Future<Map<String, dynamic>> lyrics(
    Song song, {
    required String provider,
    required String clientId,
  }) async {
    final isLiriqo = provider == 'liriqo';
    final uri = Uri.parse(apiBase + (isLiriqo
            ? '/api/liriqo-lyrics'
            : '/api/zarz-lyrics'))
        .replace(queryParameters: isLiriqo
            ? {
                'videoId': song.videoId,
                'title': song.name,
                'artist': song.artist,
                'duration': song.duration.toString(),
              }
            : {
                'title': song.name,
                'artist': song.artist,
                'duration': song.duration.toString(),
              });
    final response = await _client.get(uri, headers: isLiriqo
        ? {'X-Client-ID': clientId}
        : const {}).timeout(const Duration(seconds: 30));
    if (response.statusCode != 200) {
      throw Exception(_errorMessage(response, 'Lyrics are unavailable.'));
    }
    return jsonDecode(response.body) as Map<String, dynamic>;
  }

  static String _errorMessage(http.Response response, String fallback) {
    try {
      final body = jsonDecode(response.body);
      if (body is Map && body['error'] != null) {
        return body['error'].toString();
      }
    } catch (_) {}
    return fallback + ' (HTTP ' + response.statusCode.toString() + ')';
  }
}
