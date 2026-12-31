import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:xml/xml.dart';

import '../../domain/models/lyrics.dart';
import '../../domain/models/song.dart';
import 'storage_service.dart';

/// Multi-provider word-by-word lyrics engine mirroring ValoTune's `/api/lyrics-fast`
/// race and `src/utils/lyricsParsers.ts`:
/// - Supports all 8 formats: `ttml`, `kpoe` (LrcMux), `lyricsdb`, `zarz`, `liriqo`,
///   `lrclib` (YAML `lyricsfile`, JSON `lines[].words`, Enhanced LRC), `lrc`, `plain`.
/// - Races ValoTune API, LRCLIB, SimpMusic (`richSyncLyrics`), and LiriQo direct.
/// - Strongly prefers true word-by-word synced lyrics and silently upgrades cached
///   line-synced / plain lyrics in the background via `onUpgrade`.
class LyricsService {
  LyricsService({required this._storage, http.Client? client})
      : _client = client ?? http.Client();

  final StorageService _storage;
  final http.Client _client;
  String apiBaseUrl = 'https://valotune.vercel.app';

  static String cleanTitle(String t) => t
      .replaceAll(
        RegExp(
          r'[(\[][^)\]]*(official|video|audio|lyric|remaster|visuali[sz]er|hd|4k|uhd|feat|ft\.?|prod\.?|from\s+"?|original\s+motion\s+picture)[^)\]]*[)\]]',
          caseSensitive: false,
        ),
        '',
      )
      .replaceAll(
        RegExp(r'\s+(?:-|\|)\s+(official|lyric|audio|video|remaster|music\s+video|visuali[sz]er).*$', caseSensitive: false),
        '',
      )
      .replaceAll(RegExp(r'\s+-\s+(single|ep)$', caseSensitive: false), '')
      .replaceAll(RegExp(r'\s{2,}'), ' ')
      .trim();

  static String firstArtist(String a) => a
      .replaceAll(RegExp(r'\s*-\s*Topic\s*$', caseSensitive: false), '')
      .split(RegExp(r'\s*(?:,|&|/|•|;|\bx\b|\bfeat\.?\b|\bft\.?\b|\bwith\b)\s*', caseSensitive: false))
      .first
      .replaceAll(RegExp(r'\s*-\s*Topic\s*$', caseSensitive: false), '')
      .trim();

  static String _norm(String v) => v.toLowerCase().replaceAll(RegExp(r'[^\p{L}\p{N}]+', unicode: true), '');

  static final _noLeadingSpaceRe = RegExp(r"^[,.;:!?%)\]}…’'”]");
  static final _noTrailingSpaceRe = RegExp(r'[([{“‘]$');

  static bool wordNeedsSpace(String previous, String next) {
    if (previous.isEmpty || next.isEmpty) return false;
    if (RegExp(r'\s$').hasMatch(previous) || RegExp(r'^\s').hasMatch(next)) return false;
    if (_noLeadingSpaceRe.hasMatch(next) || _noTrailingSpaceRe.hasMatch(previous)) return false;
    return true;
  }

  static String joinWords(List<LyricWord> words) {
    final buf = StringBuffer();
    for (var i = 0; i < words.length; i++) {
      final text = words[i].text;
      if (i > 0 && wordNeedsSpace(words[i - 1].text, text)) {
        buf.write(' ');
      }
      buf.write(text);
    }
    return buf.toString().trim();
  }

  static int _score(LyricsRecord? rec) {
    if (rec == null) return 0;
    if (rec.instrumental) return 50;
    if (rec.lines.isEmpty) return 0;
    final hasWordTiming = rec.hasWords || rec.lines.any((l) => l.words.isNotEmpty);
    if (hasWordTiming && rec.synced) {
      final wordCount = rec.lines.fold<int>(0, (acc, l) => acc + l.words.length);
      return 300 + (wordCount ~/ 4).clamp(0, 80);
    }
    if (rec.synced) return 200 + rec.lines.length.clamp(0, 50);
    return 100 + rec.lines.length.clamp(0, 50);
  }

  final Map<String, Future<LyricsRecord?>> _inFlight = {};

  /// Strips aggressive suffixes (remix/live/acoustic/slowed/colon/dash) for deep fallback search.
  static String aggressiveCleanTitle(String t) {
    var out = cleanTitle(t);
    out = out
        .replaceAll(RegExp(r'\s*[-:|/]\s*.*$'), '')
        .replaceAll(RegExp(r'[(\[][^)\]]*[)\]]'), '')
        .replaceAll(
          RegExp(r'\b(slowed|reverb|sped\s*up|acoustic|instrumental|karaoke|cover|live|remix|version|edit|extended|radio|clean|explicit|mono|stereo)\b', caseSensitive: false),
          '',
        )
        .replaceAll(RegExp(r'\s{2,}'), ' ')
        .trim();
    return out.isNotEmpty ? out : cleanTitle(t).trim().isNotEmpty ? cleanTitle(t).trim() : t.trim();
  }

  Future<void> _safeCacheWrite(String key, LyricsRecord rec) async {
    try {
      await _storage.setCachedLyrics(key, rec);
    } catch (_) {}
  }

  Future<LyricsRecord?> fetchLyrics(
    Song song, {
    String provider = 'auto',
    bool bypassCache = false,
    bool deepSearch = false,
    void Function(LyricsRecord upgraded)? onUpgrade,
    void Function(String status)? onStatus,
  }) async {
    final cacheKey =
        '$provider::${song.videoId.isNotEmpty ? song.videoId : '${_norm(song.name)}:${_norm(song.artist)}'}';
    LyricsRecord? cached;
    if (!bypassCache) {
      try {
        cached = _storage.getCachedLyrics(cacheKey);
      } catch (_) {
        cached = null;
      }
      if (cached != null && cached.lines.isNotEmpty) {
        final cachedHasWords = cached.hasWords || cached.lines.any((l) => l.words.isNotEmpty);
        if (cachedHasWords && cached.synced) {
          onStatus?.call('Loaded from cache (${cached.source}).');
          return cached;
        }
        onStatus?.call('Loaded ${cached.source} — checking for word sync…');
        if (provider == 'auto' && onUpgrade != null) {
          unawaited(_raceProviders(song, provider, onStatus: onStatus).then((fresh) async {
            if (fresh != null && _score(fresh) > _score(cached)) {
              await _safeCacheWrite(cacheKey, fresh);
              onUpgrade(fresh);
            }
          }).catchError((_) {}));
          return cached;
        }
      }
    }

    // Deduplicate simultaneous calls for the same track (e.g. background prefetch + opening Lyrics tab).
    if (!bypassCache && _inFlight.containsKey(cacheKey)) {
      onStatus?.call('Joining active lyrics search…');
      final joined = await _inFlight[cacheKey];
      if (joined != null && joined.lines.isNotEmpty) return joined;
    }

    final future = () async {
      var best = await _raceProviders(
        song,
        provider,
        onStatus: onStatus,
        onLaterUpgrade: (upgraded) async {
          if (_score(upgraded) > _score(cached)) {
            await _safeCacheWrite(cacheKey, upgraded);
            onUpgrade?.call(upgraded);
          }
        },
      );

      // Automatic stronger deep search if the normal race found nothing (or caller forced deepSearch).
      if (best == null || deepSearch && !_hasWordSync(best)) {
        onStatus?.call('Trying stronger deep search…');
        final deeper = await _deepSearch(song, onStatus: onStatus);
        if (deeper != null && _score(deeper) > _score(best)) {
          best = deeper;
        }
      }

      if (best != null) {
        onStatus?.call('Matched from ${best.source}.');
        await _safeCacheWrite(cacheKey, best);
        return best;
      }
      onStatus?.call('No lyrics found (LiriQo, LRCLIB, BetterLyrics, YT Music, Zarz).');
      return cached;
    }();

    _inFlight[cacheKey] = future;
    try {
      return await future;
    } finally {
      if (identical(_inFlight[cacheKey], future)) {
        _inFlight.remove(cacheKey);
      }
    }
  }

  static bool _hasWordSync(LyricsRecord? rec) =>
      rec != null && rec.synced && (rec.hasWords || rec.lines.any((l) => l.words.isNotEmpty));

  /// Stronger second-pass search using aggressively stripped title and title-only queries.
  Future<LyricsRecord?> _deepSearch(
    Song song, {
    void Function(String status)? onStatus,
  }) async {
    final shortTitle = aggressiveCleanTitle(song.name);
    final rawTitle = cleanTitle(song.name);
    final artist = firstArtist(song.artist);
    final candidates = <Future<LyricsRecord?>>[];

    if (shortTitle.isNotEmpty) {
      onStatus?.call('Deep search: LRCLIB "$shortTitle"…');
      candidates.add(_fetchFromLrclib(shortTitle, '', 0));
      if (artist.isNotEmpty && shortTitle.toLowerCase() != rawTitle.toLowerCase()) {
        candidates.add(_fetchFromLrclib(shortTitle, artist, 0));
      }
      onStatus?.call('Deep search: BetterLyrics "$shortTitle"…');
      candidates.add(_fetchFromBetterLyrics(shortTitle, artist, 0));
      candidates.add(_fetchFromBetterLyrics(shortTitle, '', 0));
      onStatus?.call('Deep search: LiriQo "$shortTitle"…');
      candidates.add(_fetchFromLiriQoDirect(
        Song(videoId: '', name: shortTitle, artist: artist, thumb: ''),
        shortTitle,
        artist,
      ));
      candidates.add(_fetchFromLiriQoDirect(
        Song(videoId: '', name: shortTitle, artist: '', thumb: ''),
        shortTitle,
        '',
      ));
    }
    final cleanBase = apiBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    if (cleanBase.isNotEmpty && song.videoId.isNotEmpty) {
      onStatus?.call('Deep search: YouTube Music…');
      candidates.add(_fetchFromServerYtMusic(cleanBase, song.videoId));
    }
    if (candidates.isEmpty) return null;

    LyricsRecord? best;
    await Future.wait(
      candidates.map((f) => f.then((rec) {
            if (rec != null && (rec.lines.isNotEmpty || rec.instrumental)) {
              if (best == null || _score(rec) > _score(best)) {
                best = rec;
              }
            }
          }).catchError((_) {})),
    ).timeout(const Duration(seconds: 8), onTimeout: () => const []);
    return best;
  }

  Future<LyricsRecord?> _raceProviders(
    Song song,
    String provider, {
    Future<void> Function(LyricsRecord upgraded)? onLaterUpgrade,
    void Function(String status)? onStatus,
  }) async {
    final rawTitle = cleanTitle(song.name);
    final title = rawTitle.isNotEmpty ? rawTitle : song.name.trim();
    final artist = firstArtist(song.artist);
    final cleanBase = apiBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');

    const labels = <String, String>{
      'liriqo_server': 'LiriQo',
      'liriqo_direct': 'LiriQo Direct',
      'lrclib': 'LRCLIB',
      'betterlyrics': 'BetterLyrics',
      'ytmusic_server': 'YouTube Music',
      'zarz_server': 'Zarz-LRC',
      'simpmusic': 'SimpMusic',
    };

    final allProviders = <String>{
      'liriqo_server',
      'liriqo_direct',
      'lrclib',
      'betterlyrics',
      'ytmusic_server',
      'zarz_server',
    };

    Future<LyricsRecord?>? runNamed(String id) {
      switch (id) {
        case 'liriqo_server':
          return cleanBase.isNotEmpty ? _fetchFromServerLiriQo(cleanBase, song, title, artist) : null;
        case 'liriqo_direct':
          return _fetchFromLiriQoDirect(song, title, artist);
        case 'lrclib':
          return _fetchFromLrclib(title, artist, song.duration);
        case 'betterlyrics':
          return _fetchFromBetterLyrics(title, artist, song.duration);
        case 'ytmusic_server':
          return (cleanBase.isNotEmpty && song.videoId.isNotEmpty)
              ? _fetchFromServerYtMusic(cleanBase, song.videoId)
              : null;
        case 'zarz_server':
          return cleanBase.isNotEmpty ? _fetchFromServerZarz(cleanBase, title, artist, song.duration) : null;
        case 'simpmusic':
          return song.videoId.isNotEmpty ? _fetchFromSimpMusic(song.videoId) : null;
      }
      return null;
    }

    // Build parallel futures. If user selected a specific provider that is
    // legacy/unsupported OR fails to match, automatically fall back to the full race.
    final activeIds = <String>[];
    final normalized = provider.trim().toLowerCase();
    final preferred = <String>[
      if (normalized == 'zarz') 'zarz_server',
      if (normalized == 'liriqo') ...['liriqo_server', 'liriqo_direct'],
      if (normalized == 'lrclib') 'lrclib',
      if (normalized == 'betterlyrics') 'betterlyrics',
      if (normalized == 'ytmusic') 'ytmusic_server',
      if (normalized == 'simpmusic') 'simpmusic',
    ];

    if (preferred.isNotEmpty) {
      activeIds.addAll(preferred);
      activeIds.addAll(allProviders.where((p) => !preferred.contains(p)));
    } else {
      activeIds.addAll(allProviders);
    }

    final launched = <(String, Future<LyricsRecord?>)>[];
    for (final id in activeIds) {
      final f = runNamed(id);
      if (f != null) launched.add((id, f));
    }

    if (launched.isEmpty) return null;

    final firstName = labels[launched.first.$1] ?? launched.first.$1;
    onStatus?.call('Grabbing from $firstName…');

    // Show the first usable lyrics fast (do NOT block on slow providers).
    // Any slower source that arrives later with a higher score upgrades live via onLaterUpgrade!
    final completer = Completer<LyricsRecord?>();
    LyricsRecord? best;
    int deliveredScore = 0;
    Timer? graceTimer;
    var remaining = launched.length;

    void deliverFirst() {
      graceTimer?.cancel();
      if (!completer.isCompleted) {
        deliveredScore = _score(best);
        completer.complete(best);
      }
    }

    for (final entry in launched) {
      final id = entry.$1;
      final label = labels[id] ?? id;
      entry.$2.then((rec) {
        if (rec != null && (rec.lines.isNotEmpty || rec.instrumental)) {
          final sc = _score(rec);
          if (best == null || sc > _score(best)) {
            best = rec;
          }
          if (!completer.isCompleted) {
            if (sc >= 300) {
              onStatus?.call('Matched word sync from ${rec.source}.');
              deliverFirst();
            } else {
              onStatus?.call('Got ${rec.source} — waiting briefly for word sync…');
              graceTimer ??= Timer(const Duration(milliseconds: 650), deliverFirst);
            }
          } else if (sc > deliveredScore) {
            deliveredScore = sc;
            unawaited(onLaterUpgrade?.call(rec));
          }
        } else if (!completer.isCompleted && best == null) {
          onStatus?.call('No match on $label — checking others…');
        }
      }).catchError((_) {
        if (!completer.isCompleted && best == null) {
          onStatus?.call('Grabbing from $label failed — trying next…');
        }
      }).whenComplete(() {
        remaining -= 1;
        if (remaining <= 0) deliverFirst();
      });
    }

    return completer.future.timeout(const Duration(seconds: 10), onTimeout: () {
      graceTimer?.cancel();
      deliveredScore = _score(best);
      return best;
    });
  }

  /// Fast Apple Music word-synced TTML provider (~200ms on cached tracks).
  Future<LyricsRecord?> _fetchFromBetterLyrics(String title, String artist, int duration) async {
    if (title.isEmpty) return null;
    final params = <String, String>{
      's': title,
      if (artist.isNotEmpty) 'a': artist,
      if (duration > 0) 'd': '$duration',
    };
    final uri = Uri.https('lyrics-api.boidu.dev', '/getLyrics', params);
    final res = await _client.get(
      uri,
      headers: const {'User-Agent': 'ValoTune/1.4.1', 'Accept': 'application/json'},
    ).timeout(const Duration(seconds: 5));
    if (res.statusCode != 200) return null;
    final decoded = jsonDecode(res.body);
    if (decoded is Map && decoded['ttml'] is String) {
      return parseTtml(decoded['ttml'] as String, source: 'BetterLyrics');
    }
    return null;
  }

  /// Calls ValoTune server's existing `/api/zarz-lyrics` route (word-synced Apple Music).
  Future<LyricsRecord?> _fetchFromServerZarz(
    String base,
    String title,
    String artist,
    int duration,
  ) async {
    if (title.isEmpty) return null;
    final qs = Uri(queryParameters: {
      'title': title,
      if (artist.isNotEmpty) 'artist': artist,
      if (duration > 0) 'duration': '$duration',
    }).query;
    final res = await _client.get(
      Uri.parse('$base/api/zarz-lyrics?$qs'),
      headers: {'X-Client-ID': 'valotune-flutter-app', 'Accept': 'application/json'},
    ).timeout(const Duration(seconds: 12));
    if (res.statusCode != 200) return null;
    final decoded = jsonDecode(res.body);
    if (decoded == null) return null;
    return parseZarz(decoded, source: 'Zarz');
  }

  /// Calls ValoTune server's existing `/api/liriqo-lyrics` route.
  Future<LyricsRecord?> _fetchFromServerLiriQo(
    String base,
    Song song,
    String title,
    String artist,
  ) async {
    final params = <String, String>{};
    if (song.videoId.isNotEmpty) params['videoId'] = song.videoId;
    if (title.isNotEmpty) params['title'] = title;
    if (artist.isNotEmpty) params['artist'] = artist;
    if (song.duration > 0) params['duration'] = '${song.duration}';
    if (params.isEmpty) return null;
    final qs = Uri(queryParameters: params).query;
    final res = await _client.get(
      Uri.parse('$base/api/liriqo-lyrics?$qs'),
      headers: {'X-Client-ID': 'valotune-flutter-app', 'Accept': 'application/json'},
    ).timeout(const Duration(seconds: 10));
    if (res.statusCode != 200) return null;
    final decoded = jsonDecode(res.body);
    if (decoded == null) return null;
    return parseLiriQo(decoded, source: 'LiriQo');
  }

  /// Calls ValoTune server's existing `/api/lyrics` route (YouTube Music fallback).
  Future<LyricsRecord?> _fetchFromServerYtMusic(String base, String videoId) async {
    final qs = Uri(queryParameters: {'videoId': videoId}).query;
    final res = await _client.get(
      Uri.parse('$base/api/lyrics?$qs'),
      headers: {'X-Client-ID': 'valotune-flutter-app', 'Accept': 'application/json'},
    ).timeout(const Duration(seconds: 8));
    if (res.statusCode != 200) return null;
    final decoded = jsonDecode(res.body);
    if (decoded is! Map) return null;
    final raw = decoded['lyrics'];
    if (raw is String && raw.trim().isNotEmpty) {
      return raw.contains('[') ? parseLrc(raw, source: 'YouTube Music') : parsePlain(raw, source: 'YouTube Music');
    }
    return null;
  }

  /// Parses all 8 ValoTune lyrics formats cleanly.
  static LyricsRecord? parseFastLyricsResponse(Map<String, dynamic> json) {
    final format = (json['format'] ?? '').toString().toLowerCase();
    final source = (json['source'] ?? 'Lyrics').toString();
    final sourceUrl = json['sourceUrl']?.toString();
    final data = json['data'];
    if (data == null) return null;

    if (format == 'ttml') {
      return parseTtml(data.toString(), source: source, sourceUrl: sourceUrl);
    }
    if (format == 'kpoe') {
      return parseKpoe(data, source: source, sourceUrl: sourceUrl);
    }
    if (format == 'lyricsdb') {
      return parseLyricsDb(data, source: source, sourceUrl: sourceUrl);
    }
    if (format == 'zarz') {
      return parseZarz(data, source: source, sourceUrl: sourceUrl);
    }
    if (format == 'liriqo') {
      return parseLiriQo(data, source: source, sourceUrl: sourceUrl);
    }
    if (format == 'lrc') {
      return parseLrc(data.toString(), source: source, sourceUrl: sourceUrl);
    }
    if (format == 'lrclib' && data is Map) {
      return parseLrclibRecord(Map<String, dynamic>.from(data), source: source, sourceUrl: sourceUrl);
    }
    if (format == 'plain') {
      if (data is String) return parsePlain(data, source: source, sourceUrl: sourceUrl);
      if (data is List) return parsePlain(data.join('\n'), source: source, sourceUrl: sourceUrl);
      if (data is Map && data['lyrics'] is String) {
        return parsePlain(data['lyrics'] as String, source: source, sourceUrl: sourceUrl);
      }
    }
    return null;
  }

  Future<LyricsRecord?> _fetchFromLiriQoDirect(Song song, String title, String artist) async {
    Future<LyricsRecord?> query(Map<String, String> params) async {
      final uri = Uri.https('api.liriqo-alfarrizi.my.id', '/v1/lyrics', params);
      final res = await _client.get(
        uri,
        headers: const {
          'User-Agent': 'ValoTune/1.4.1 (LiriQo lyrics integration)',
          'X-Client-ID': 'valotune-flutter-app',
          'Accept': 'application/json',
        },
      ).timeout(const Duration(seconds: 8));
      if (res.statusCode != 200) return null;
      final decoded = jsonDecode(res.body);
      if (decoded is! Map) return null;
      return parseLiriQo(Map<String, dynamic>.from(decoded), source: 'LiriQo');
    }

    if (song.videoId.isNotEmpty) {
      final withVid = <String, String>{
        'v': song.videoId,
        if (title.isNotEmpty) 'title': title,
        if (artist.isNotEmpty) 'artist': artist,
        if (song.duration > 0) 'duration': '${song.duration}',
      };
      try {
        final hit = await query(withVid);
        if (hit != null) return hit;
      } catch (_) {}
    }
    if (title.isNotEmpty) {
      return query({
        'title': title,
        if (artist.isNotEmpty) 'artist': artist,
        if (song.duration > 0) 'duration': '${song.duration}',
      });
    }
    return null;
  }

  Future<LyricsRecord?> _fetchFromLrclib(String title, String artist, int duration) async {
    if (title.isEmpty) return null;
    const headers = {
      'User-Agent': 'ValoTune/1.4.1 (https://github.com/Snapix/ValoTune)',
      'Accept': 'application/json',
    };
    final qs = Uri(queryParameters: {
      'track_name': title,
      if (artist.isNotEmpty) 'artist_name': artist,
      if (duration > 0) 'duration': '$duration',
    }).query;
    LyricsRecord? exactUsable;
    try {
      final res = await _client
          .get(Uri.parse('https://lrclib.net/api/get?$qs'), headers: headers)
          .timeout(const Duration(seconds: 6));
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body);
        if (decoded is Map) {
          final rec = parseLrclibRecord(Map<String, dynamic>.from(decoded), source: 'LRCLIB');
          if (rec != null && (rec.lines.isNotEmpty || rec.instrumental)) {
            if (rec.hasWords && rec.synced) return rec;
            if (rec.synced) return rec;
            exactUsable = rec;
          }
        }
      }
    } catch (_) {}

    Future<List<dynamic>> search(String q) async {
      final searchRes = await _client
          .get(
            Uri.parse('https://lrclib.net/api/search?q=${Uri.encodeQueryComponent(q)}'),
            headers: headers,
          )
          .timeout(const Duration(seconds: 6));
      if (searchRes.statusCode != 200) return const [];
      final decoded = jsonDecode(searchRes.body);
      return decoded is List ? decoded : const [];
    }

    List<dynamic> list = const [];
    try {
      list = await search('$title $artist'.trim());
    } catch (_) {}
    if (list.isEmpty && artist.isNotEmpty) {
      try {
        list = await search(title);
      } catch (_) {}
    }
    if (list.isEmpty) return exactUsable;

    final targetTitle = _norm(title);
    final targetArtist = _norm(artist);
    Map<String, dynamic>? best;
    int bestScore = 0;
    for (final item in list.whereType<Map>()) {
      final m = Map<String, dynamic>.from(item);
      final t = _norm((m['trackName'] ?? m['name'] ?? '').toString());
      final a = _norm((m['artistName'] ?? '').toString());
      int score = 0;
      if (t == targetTitle) {
        score += 4;
      } else if (t.contains(targetTitle) || targetTitle.contains(t)) {
        score += 2;
      }
      if (targetArtist.isNotEmpty && (a.contains(targetArtist) || targetArtist.contains(a))) {
        score += 3;
      }
      if (duration > 0 && m['duration'] is num) {
        final diff = ((m['duration'] as num).toDouble() - duration).abs();
        if (diff <= 3) {
          score += 4;
        } else if (diff <= 8) {
          score += 2;
        } else if (diff > 18) {
          score -= 3;
        }
      }
      if (m['hasWordSync'] == true || (m['lyricsfile'] is String && (m['lyricsfile'] as String).contains('words:'))) {
        score += 6;
      }
      if ((m['syncedLyrics']?.toString().trim().isNotEmpty) == true) score += 3;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return (best != null ? parseLrclibRecord(best, source: 'LRCLIB') : null) ?? exactUsable;
  }

  Future<LyricsRecord?> _fetchFromSimpMusic(String videoId) async {
    final res = await _client
        .get(Uri.parse('https://api-lyrics.simpmusic.org/v1/$videoId'))
        .timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) return null;
    final decoded = jsonDecode(res.body);
    final raw = decoded is Map
        ? (decoded['data'] is List ? (decoded['data'] as List).firstOrNull : decoded['data'] ?? decoded)
        : null;
    if (raw is! Map) return null;
    final rich = raw['richSyncLyrics']?.toString() ?? '';
    if (rich.trim().isNotEmpty) {
      final parsed = parseLrc(rich, source: 'SimpMusic');
      if (parsed != null) return parsed;
    }
    final synced = raw['syncedLyrics']?.toString() ?? '';
    if (synced.trim().isNotEmpty) return parseLrc(synced, source: 'SimpMusic');
    final plain = raw['plainLyrics']?.toString() ?? '';
    if (plain.trim().isNotEmpty) return parsePlain(plain, source: 'SimpMusic');
    return null;
  }

  static double? _toSec(dynamic v) {
    if (v is! num || !v.isFinite || v < 0) return null;
    final d = v.toDouble();
    return d > 6000 ? d / 1000.0 : d;
  }

  static String _unquoteYaml(String val) {
    final s = val.trim();
    if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
      return s.substring(1, s.length - 1).replaceAll("''", "'");
    }
    if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
      return s.substring(1, s.length - 1).replaceAll('\\"', '"').replaceAll('\\n', '\n');
    }
    return s;
  }

  /// Parses LRCLIB's YAML `lyricsfile` word-by-word format.
  static List<LyricLine> parseLrclibLyricsfile(String yaml) {
    if (!yaml.contains('lines:') || !yaml.contains('words:')) return const [];
    final out = <LyricLine>[];
    bool inLines = false;
    bool inWords = false;
    String? lineText;
    double? lineStartMs;
    double? lineEndMs;
    final rawWords = <({String text, double? startMs, double? endMs, bool trailingSpace})>[];
    String? curWordText;
    double? curWordStart;
    double? curWordEnd;
    bool curWordTrailing = false;

    void flushWord() {
      if (curWordText != null && curWordText!.trim().isNotEmpty) {
        rawWords.add((
          text: curWordText!,
          startMs: curWordStart,
          endMs: curWordEnd,
          trailingSpace: curWordTrailing,
        ));
      }
      curWordText = null;
      curWordStart = null;
      curWordEnd = null;
      curWordTrailing = false;
    }

    void flushLine() {
      flushWord();
      if (lineText == null) return;
      final timedWords = rawWords.where((w) => w.startMs != null).toList();
      final words = <LyricWord>[];
      for (var i = 0; i < timedWords.length; i++) {
        final rw = timedWords[i];
        final start = (rw.startMs! / 1000.0).clamp(0.0, 86400.0);
        final nextStart = (i + 1 < timedWords.length) ? timedWords[i + 1].startMs : null;
        final fallbackEnd = lineEndMs ?? (rw.startMs! + 350.0);
        final endMs = rw.endMs ??
            ((nextStart != null && nextStart >= rw.startMs!) ? nextStart : fallbackEnd);
        final dur = ((endMs - rw.startMs!) / 1000.0).clamp(0.09, 10.0);
        final clean = rw.text.trim();
        final prev = i > 0 ? timedWords[i - 1] : null;
        if (words.isNotEmpty &&
            prev != null &&
            !prev.trailingSpace &&
            !RegExp(r'^\s').hasMatch(rw.text) &&
            !_noLeadingSpaceRe.hasMatch(clean)) {
          final last = words.removeLast();
          final mergedEnd = (start + dur > last.time! + last.duration) ? start + dur : last.time! + last.duration;
          words.add(LyricWord(
            text: '${last.text}$clean',
            time: last.time,
            duration: (mergedEnd - last.time!).clamp(0.09, 10.0),
          ));
        } else {
          words.add(LyricWord(text: clean, time: start, duration: dur));
        }
      }
      final t = lineStartMs != null
          ? lineStartMs! / 1000.0
          : (words.isNotEmpty ? words.first.time : null);
      final text = lineText!.trim().isNotEmpty ? lineText!.trim() : joinWords(words);
      if (text.isNotEmpty) {
        out.add(LyricLine(text: text, time: t, words: words));
      }
      rawWords.clear();
      lineText = null;
      lineStartMs = null;
      lineEndMs = null;
      inWords = false;
    }

    int? lineIndent;
    for (final raw in yaml.split(RegExp(r'\r?\n'))) {
      final trimmed = raw.trim();
      if (trimmed.isEmpty) continue;
      if (!inLines) {
        if (trimmed == 'lines:') inLines = true;
        continue;
      }
      final indent = raw.length - raw.trimLeft().length;
      if (RegExp(r'^-\s+text:\s*').hasMatch(trimmed)) {
        if (!inWords || lineIndent == null || indent <= lineIndent) {
          flushLine();
          lineIndent = indent;
          lineText = _unquoteYaml(trimmed.replaceFirst(RegExp(r'^-\s+text:\s*'), ''));
          continue;
        }
        flushWord();
        final v = _unquoteYaml(trimmed.replaceFirst(RegExp(r'^-\s+text:\s*'), ''));
        curWordText = v;
        curWordTrailing = RegExp(r'\s$').hasMatch(v);
        inWords = true;
        continue;
      }
      if (lineText == null) continue;
      if (inWords && curWordText != null) {
        final ms = RegExp(r'^start_ms:\s*(\d+(?:\.\d+)?)$').firstMatch(trimmed);
        if (ms != null) {
          curWordStart = double.tryParse(ms[1]!);
          continue;
        }
        final me = RegExp(r'^end_ms:\s*(\d+(?:\.\d+)?)$').firstMatch(trimmed);
        if (me != null) {
          curWordEnd = double.tryParse(me[1]!);
          continue;
        }
      }
      final mls = RegExp(r'^start_ms:\s*(\d+(?:\.\d+)?)$').firstMatch(trimmed);
      if (mls != null && !inWords) {
        lineStartMs = double.tryParse(mls[1]!);
        continue;
      }
      final mle = RegExp(r'^end_ms:\s*(\d+(?:\.\d+)?)$').firstMatch(trimmed);
      if (mle != null && !inWords) {
        lineEndMs = double.tryParse(mle[1]!);
        continue;
      }
      if (trimmed == 'words:') inWords = true;
    }
    flushLine();
    out.sort((a, b) => (a.time ?? 0).compareTo(b.time ?? 0));
    return out;
  }

  /// Parses an LRCLIB record (prefers YAML `lyricsfile` and `lines[].words`, then LRC, then plain).
  static LyricsRecord? parseLrclibRecord(
    Map<String, dynamic> map, {
    String source = 'LRCLIB',
    String? sourceUrl,
  }) {
    if (map['instrumental'] == true) {
      return LyricsRecord(lines: const [], source: source, sourceUrl: sourceUrl, instrumental: true, synced: true);
    }

    final lf = map['lyricsfile'];
    if (lf is String && lf.contains('words:')) {
      final lfLines = parseLrclibLyricsfile(lf);
      if (lfLines.any((l) => l.words.isNotEmpty)) {
        return LyricsRecord(
          lines: lfLines,
          source: source,
          sourceUrl: sourceUrl,
          synced: true,
          hasWords: true,
        );
      }
    }

    final rawLines = map['lines'];
    if (rawLines is List && rawLines.isNotEmpty) {
      final parsed = <LyricLine>[];
      bool anyWords = false;
      bool anyTimed = false;
      for (final raw in rawLines.whereType<Map>()) {
        final lt = _toSec(raw['startTime'] ?? raw['start'] ?? raw['time']);
        if (lt != null) anyTimed = true;
        final words = <LyricWord>[];
        if (raw['words'] is List) {
          for (final w in (raw['words'] as List).whereType<Map>()) {
            final wt = (w['text'] ?? w['word'] ?? '').toString().trim();
            final ws = _toSec(w['startTime'] ?? w['start']);
            final we = _toSec(w['endTime'] ?? w['end']);
            if (wt.isEmpty || ws == null) continue;
            final dur = (we != null && we >= ws) ? (we - ws).clamp(0.09, 10.0) : 0.35;
            words.add(LyricWord(text: wt, time: ws, duration: dur));
          }
        }
        if (words.isNotEmpty) anyWords = true;
        final text = (raw['text'] ?? '').toString().trim().isNotEmpty
            ? raw['text'].toString().trim()
            : joinWords(words);
        if (text.isNotEmpty) {
          parsed.add(LyricLine(
            text: text,
            time: lt ?? (words.isNotEmpty ? words.first.time : null),
            words: words,
          ));
        }
      }
      if (parsed.isNotEmpty && (anyWords || anyTimed)) {
        parsed.sort((a, b) => (a.time ?? 0).compareTo(b.time ?? 0));
        return LyricsRecord(
          lines: parsed,
          source: source,
          sourceUrl: sourceUrl,
          synced: true,
          hasWords: anyWords,
        );
      }
    }

    final synced = map['syncedLyrics']?.toString() ?? '';
    if (synced.trim().isNotEmpty) return parseLrc(synced, source: source, sourceUrl: sourceUrl);
    final plain = map['plainLyrics']?.toString() ?? '';
    if (plain.trim().isNotEmpty) return parsePlain(plain, source: source, sourceUrl: sourceUrl);
    return null;
  }

  /// Parses KPOE / LrcMux JSON (`{ type, lyrics: [{ time, syllabus: [{ text, time, duration }] }] }`).
  static LyricsRecord? parseKpoe(dynamic data, {String source = 'LrcMux', String? sourceUrl}) {
    if (data is! Map || data['lyrics'] is! List) return null;
    final isPlain = (data['type'] ?? '').toString().toLowerCase() == 'plain';
    final lines = <LyricLine>[];
    bool anyWords = false;
    bool anyTimed = false;

    for (final raw in (data['lyrics'] as List).whereType<Map>()) {
      final lineTime = raw['time'] is num ? (raw['time'] as num).toDouble() / 1000.0 : null;
      if (lineTime != null && !isPlain) anyTimed = true;
      final syllabus = raw['syllabus'] is List ? raw['syllabus'] as List : const [];
      final words = <LyricWord>[];
      bool prevTrailingSpace = true;

      for (final s in syllabus.whereType<Map>()) {
        final rawText = (s['text'] ?? '').toString();
        final clean = rawText.trim();
        if (clean.isEmpty) {
          if (RegExp(r'\s').hasMatch(rawText)) prevTrailingSpace = true;
          continue;
        }
        final start = s['time'] is num ? (s['time'] as num).toDouble() / 1000.0 : (lineTime ?? 0.0);
        final dur = (s['duration'] is num && (s['duration'] as num) > 0)
            ? (s['duration'] as num).toDouble() / 1000.0
            : 0.35;
        final startsWithSpace = RegExp(r'^\s').hasMatch(rawText);

        if (words.isNotEmpty &&
            !prevTrailingSpace &&
            !startsWithSpace &&
            !_noLeadingSpaceRe.hasMatch(clean)) {
          final prev = words.removeLast();
          final end = (start + dur > prev.time! + prev.duration) ? start + dur : prev.time! + prev.duration;
          words.add(LyricWord(
            text: '${prev.text}$clean',
            time: prev.time,
            duration: (end - prev.time!).clamp(0.09, 10.0),
          ));
        } else {
          words.add(LyricWord(text: clean, time: start, duration: dur.clamp(0.09, 10.0)));
        }
        prevTrailingSpace = RegExp(r'\s$').hasMatch(rawText);
      }

      if (words.isNotEmpty && !isPlain) anyWords = true;
      final text = (raw['text'] ?? '').toString().trim().isNotEmpty
          ? raw['text'].toString().trim()
          : joinWords(words);
      if (text.isEmpty) continue;
      lines.add(LyricLine(
        text: text,
        time: isPlain ? null : (lineTime ?? (words.isNotEmpty ? words.first.time : null)),
        words: isPlain ? const [] : words,
      ));
    }

    if (lines.isEmpty) return null;
    lines.sort((a, b) => (a.time ?? 0).compareTo(b.time ?? 0));
    return LyricsRecord(
      lines: lines,
      source: source,
      sourceUrl: sourceUrl,
      synced: !isPlain && (anyTimed || anyWords),
      hasWords: anyWords,
    );
  }

  /// Parses LyricsDB tuple arrays: `[[[voice, startMs, durMs, "word "], ...], ...]`.
  static LyricsRecord? parseLyricsDb(dynamic data, {String source = 'LyricsDB', String? sourceUrl}) {
    if (data is! List || data.isEmpty) return null;
    final lines = <LyricLine>[];
    bool anyWords = false;

    for (final entry in data.whereType<List>()) {
      final words = <LyricWord>[];
      bool prevTrailingSpace = true;
      for (final token in entry.whereType<List>()) {
        if (token.length < 4) continue;
        final startMs = token[1] is num ? (token[1] as num).toDouble() : double.tryParse(token[1].toString());
        final durMs = token[2] is num ? (token[2] as num).toDouble() : double.tryParse(token[2].toString());
        final rawText = (token[3] ?? '').toString();
        if (startMs == null || !startMs.isFinite || startMs < 0) continue;
        final clean = rawText.trim();
        if (clean.isEmpty) {
          if (RegExp(r'\s').hasMatch(rawText)) prevTrailingSpace = true;
          continue;
        }
        final start = startMs / 1000.0;
        final dur = (durMs != null && durMs > 0) ? (durMs / 1000.0).clamp(0.09, 10.0) : 0.35;
        final startsWithSpace = RegExp(r'^\s').hasMatch(rawText);

        if (words.isNotEmpty &&
            !prevTrailingSpace &&
            !startsWithSpace &&
            !_noLeadingSpaceRe.hasMatch(clean)) {
          final prev = words.removeLast();
          final end = (start + dur > prev.time! + prev.duration) ? start + dur : prev.time! + prev.duration;
          words.add(LyricWord(
            text: '${prev.text}$clean',
            time: prev.time,
            duration: (end - prev.time!).clamp(0.09, 10.0),
          ));
        } else {
          words.add(LyricWord(text: clean, time: start, duration: dur));
        }
        prevTrailingSpace = RegExp(r'\s$').hasMatch(rawText);
      }
      if (words.isEmpty) continue;
      anyWords = true;
      lines.add(LyricLine(text: joinWords(words), time: words.first.time, words: words));
    }

    if (lines.isEmpty) return null;
    lines.sort((a, b) => (a.time ?? 0).compareTo(b.time ?? 0));
    return LyricsRecord(lines: lines, source: source, sourceUrl: sourceUrl, synced: true, hasWords: anyWords);
  }

  /// Parses Zarz-LRC word-by-word payload (`{ type, content: [{ timestamp, text: [{ text, part, timestamp, endtime }] }] }`).
  static LyricsRecord? parseZarz(dynamic data, {String source = 'Zarz-LRC', String? sourceUrl}) {
    if (data is! Map) return null;
    final kind = (data['type'] ?? '').toString().toLowerCase();
    final plain = data['plain']?.toString() ?? '';
    if (kind == 'unsynced' && plain.trim().isNotEmpty) {
      return parsePlain(plain, source: source, sourceUrl: sourceUrl);
    }
    final content = data['content'];
    if (content is! List) {
      return plain.trim().isNotEmpty ? parsePlain(plain, source: source, sourceUrl: sourceUrl) : null;
    }

    final lines = <LyricLine>[];
    bool anyWords = false;
    for (final rawLine in content.whereType<Map>()) {
      final lineTs = (rawLine['timestamp'] is num) ? (rawLine['timestamp'] as num).toDouble() / 1000.0 : 0.0;
      final details = rawLine['text'] is List ? rawLine['text'] as List : const [];
      final words = <LyricWord>[];
      for (final d in details.whereType<Map>()) {
        final frag = (d['text'] ?? '').toString();
        if (frag.isEmpty) continue;
        final start = (d['timestamp'] is num) ? (d['timestamp'] as num).toDouble() / 1000.0 : lineTs;
        final end = (d['endtime'] is num) ? (d['endtime'] as num).toDouble() / 1000.0 : start + 0.32;
        if (d['part'] == true && words.isNotEmpty) {
          final prev = words.removeLast();
          final mergedEnd = (end > prev.time! + prev.duration) ? end : prev.time! + prev.duration;
          words.add(LyricWord(
            text: '${prev.text}$frag',
            time: prev.time,
            duration: (mergedEnd - prev.time!).clamp(0.09, 10.0),
          ));
        } else {
          final clean = frag.trim();
          if (clean.isNotEmpty) {
            words.add(LyricWord(
              text: clean,
              time: start,
              duration: (end - start).clamp(0.09, 10.0),
            ));
          }
        }
      }
      if (words.isNotEmpty) anyWords = true;
      final text = joinWords(words);
      if (text.isNotEmpty) {
        lines.add(LyricLine(text: text, time: lineTs, words: words));
      }
    }

    if (lines.isEmpty) {
      return plain.trim().isNotEmpty ? parsePlain(plain, source: source, sourceUrl: sourceUrl) : null;
    }
    lines.sort((a, b) => (a.time ?? 0).compareTo(b.time ?? 0));
    return LyricsRecord(
      lines: lines,
      source: source,
      sourceUrl: sourceUrl,
      synced: kind != 'unsynced',
      hasWords: anyWords,
    );
  }

  /// Parses LiriQo karaoke payload (`{ ttml?, lrc?, primary/tracks: { syncLevel, timed, words } }`).
  static LyricsRecord? parseLiriQo(dynamic data, {String source = 'LiriQo', String? sourceUrl}) {
    if (data is! Map) return null;
    if (data['ttml'] is String && (data['ttml'] as String).trim().isNotEmpty) {
      final t = parseTtml(data['ttml'] as String, source: source, sourceUrl: sourceUrl);
      if (t != null) return t;
    }
    if (data['lrc'] is String && (data['lrc'] as String).trim().isNotEmpty) {
      final l = parseLrc(data['lrc'] as String, source: source, sourceUrl: sourceUrl);
      if (l != null && l.hasWords) return l;
    }

    final track = data['primary'] is Map
        ? data['primary'] as Map
        : (data['tracks'] is List && (data['tracks'] as List).isNotEmpty && (data['tracks'] as List).first is Map)
            ? (data['tracks'] as List).first as Map
            : null;
    if (track == null) return null;
    final timed = track['timed'] is List ? track['timed'] as List : const [];
    final wordsMap = track['words'] is Map ? track['words'] as Map : const {};
    final wordsList = track['words'] is List ? track['words'] as List : const [];
    final isPlain = (track['syncLevel'] ?? '').toString().toLowerCase() == 'plain';

    final hasRealTimed = !isPlain &&
        timed.whereType<Map>().any((l) => l['start'] is num && (l['start'] as num) >= 0);

    if (hasRealTimed) {
      final lines = <LyricLine>[];
      bool anyWords = false;
      var lineIdx = 0;
      for (final line in timed.whereType<Map>()) {
        final lt = line['start'] is num ? (line['start'] as num).toDouble() / 1000.0 : null;
        if (lt == null) {
          lineIdx += 1;
          continue;
        }
        final rawWords = line['words'] is List
            ? line['words'] as List
            : (line['id'] != null && wordsMap[line['id'].toString()] is List)
                ? wordsMap[line['id'].toString()] as List
                : (lineIdx < wordsList.length && wordsList[lineIdx] is List)
                    ? wordsList[lineIdx] as List
                    : const [];
        lineIdx += 1;
        final words = <LyricWord>[];
        for (final w in rawWords.whereType<Map>()) {
          final wt = (w['text'] ?? '').toString().trim();
          final ws = w['start'] is num ? (w['start'] as num).toDouble() / 1000.0 : null;
          final we = w['end'] is num ? (w['end'] as num).toDouble() / 1000.0 : null;
          if (wt.isEmpty || ws == null) continue;
          final dur = (we != null && we > ws) ? (we - ws).clamp(0.09, 10.0) : 0.35;
          words.add(LyricWord(text: wt, time: ws, duration: dur));
        }
        if (words.isNotEmpty) anyWords = true;
        final text = (line['text'] ?? '').toString().trim().isNotEmpty
            ? line['text'].toString().trim()
            : joinWords(words);
        if (text.isNotEmpty) {
          lines.add(LyricLine(text: text, time: lt, words: words));
        }
      }
      if (lines.isNotEmpty) {
        lines.sort((a, b) => (a.time ?? 0).compareTo(b.time ?? 0));
        return LyricsRecord(
          lines: lines,
          source: source,
          sourceUrl: sourceUrl,
          synced: true,
          hasWords: anyWords,
        );
      }
    }

    final plainText = (track['plain']?.toString() ?? '').trim().isNotEmpty
        ? track['plain'].toString()
        : timed.whereType<Map>().map((l) => (l['text'] ?? '').toString()).join('\n');
    return plainText.trim().isNotEmpty ? parsePlain(plainText, source: source, sourceUrl: sourceUrl) : null;
  }

  static double? _parseTimestamp(String raw) {
    final s = raw.trim();
    if (s.isEmpty) return null;
    if (s.endsWith('ms')) {
      final v = double.tryParse(s.substring(0, s.length - 2));
      return v != null && v >= 0 ? v / 1000.0 : null;
    }
    if (s.endsWith('s') && !s.contains(':')) {
      final v = double.tryParse(s.substring(0, s.length - 1));
      return v != null && v >= 0 ? v : null;
    }
    final hm = RegExp(r'^(\d+):(\d{1,2}):(\d{1,2})(?:[.,:](\d{1,4}))?$').firstMatch(s);
    if (hm != null) {
      final hrs = double.parse(hm[1]!);
      final mins = double.parse(hm[2]!);
      final secs = double.parse(hm[3]!);
      final frac = hm[4] == null ? 0.0 : double.parse('0.${hm[4]!}');
      return hrs * 3600 + mins * 60 + secs + frac;
    }
    final m = RegExp(r'^(\d{1,3}):(\d{1,2})(?:[.,:](\d{1,4}))?$').firstMatch(s);
    if (m != null) {
      final mins = double.parse(m[1]!);
      final secs = double.parse(m[2]!);
      final frac = m[3] == null ? 0.0 : double.parse('0.${m[3]!}');
      return mins * 60 + secs + frac;
    }
    return double.tryParse(s);
  }

  static LyricsRecord? parseLrc(String text, {required String source, String? sourceUrl}) {
    final lines = <LyricLine>[];
    bool hasWords = false;
    final lineTag = RegExp(r'^((?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+)(.*)$');
    final stamp = RegExp(r'\[(\d{1,3}:\d{2}(?:[.:]\d{1,3})?)\]');
    final wordTag = RegExp(r'<(\d{1,3}:\d{2}(?:[.:]\d{1,3})?)>');

    for (final rawLine in text.split(RegExp(r'\r?\n'))) {
      final trimmed = rawLine.trim();
      if (trimmed.isEmpty) continue;
      if (RegExp(r'^\[(ar|ti|al|by|offset|length|re|ve|id):', caseSensitive: false).hasMatch(trimmed)) continue;
      final m = lineTag.firstMatch(trimmed);
      if (m == null) continue;
      final stamps = stamp.allMatches(m[1]!).map((s) => _parseTimestamp(s[1]!)).whereType<double>().toList();
      final body = m[2]!.trim();
      final wordMatches = wordTag.allMatches(body).toList();
      final words = <LyricWord>[];
      String cleanText;
      if (wordMatches.isNotEmpty) {
        hasWords = true;
        final segs = <({double start, String text})>[];
        for (var i = 0; i < wordMatches.length; i++) {
          final wt = _parseTimestamp(wordMatches[i][1]!);
          if (wt == null) continue;
          final startIdx = wordMatches[i].end;
          final endIdx = i + 1 < wordMatches.length ? wordMatches[i + 1].start : body.length;
          final segText = body.substring(startIdx, endIdx).trim();
          if (segText.isNotEmpty) segs.add((start: wt, text: segText));
        }
        for (var i = 0; i < segs.length; i++) {
          final cur = segs[i];
          final nextStart = (i + 1 < segs.length) ? segs[i + 1].start : null;
          final dur = (nextStart != null && nextStart >= cur.start)
              ? (nextStart - cur.start).clamp(0.09, 10.0)
              : 0.45;
          words.add(LyricWord(text: cur.text, time: cur.start, duration: dur));
        }
        cleanText = joinWords(words).isNotEmpty
            ? joinWords(words)
            : body.replaceAll(RegExp(r'<[^>]+>'), '').trim();
      } else {
        cleanText = body.replaceAll(RegExp(r'<[^>]+>'), '').trim();
      }
      if (cleanText.isEmpty) continue;
      for (final t in stamps) {
        lines.add(LyricLine(text: cleanText, time: t, words: words));
      }
    }
    if (lines.isEmpty) return parsePlain(text, source: source, sourceUrl: sourceUrl);
    lines.sort((a, b) => (a.time ?? 0).compareTo(b.time ?? 0));
    return LyricsRecord(lines: lines, source: source, sourceUrl: sourceUrl, synced: true, hasWords: hasWords);
  }

  /// Parses TTML XML (handles `tt:` namespace prefixes, ignores `x-translation`/`x-roman` spans,
  /// merges non-spaced syllable spans into crisp words).
  static LyricsRecord? parseTtml(String xmlText, {required String source, String? sourceUrl}) {
    try {
      final doc = XmlDocument.parse(xmlText);
      final lines = <LyricLine>[];
      bool hasWords = false;

      for (final p in doc.descendants.whereType<XmlElement>().where((e) => e.name.local == 'p')) {
        final begin = _parseTimestamp(p.getAttribute('begin') ?? '');
        final words = <LyricWord>[];
        bool prevTrailingSpace = true;

        void walk(XmlNode node, {bool ignored = false}) {
          if (node is XmlElement) {
            final local = node.name.local;
            if (local == 'span') {
              final role = (node.getAttribute('role', namespace: '*') ??
                      node.getAttribute('ttm:role') ??
                      '')
                  .toLowerCase();
              final skip = ignored || role == 'x-translation' || role == 'x-roman';
              if (skip) return;
              final wb = _parseTimestamp(node.getAttribute('begin') ?? '');
              final we = _parseTimestamp(node.getAttribute('end') ?? '');
              if (wb != null) {
                final rawText = node.innerText;
                final clean = rawText.trim();
                if (clean.isEmpty) {
                  if (RegExp(r'\s').hasMatch(rawText)) prevTrailingSpace = true;
                  return;
                }
                hasWords = true;
                final dur = (we != null && we >= wb) ? (we - wb).clamp(0.09, 10.0) : 0.35;
                final startsWithSpace = RegExp(r'^\s').hasMatch(rawText);
                if (words.isNotEmpty &&
                    !prevTrailingSpace &&
                    !startsWithSpace &&
                    !_noLeadingSpaceRe.hasMatch(clean)) {
                  final prev = words.removeLast();
                  final end = (wb + dur > prev.time! + prev.duration) ? wb + dur : prev.time! + prev.duration;
                  words.add(LyricWord(
                    text: '${prev.text}$clean',
                    time: prev.time,
                    duration: (end - prev.time!).clamp(0.09, 10.0),
                  ));
                } else {
                  words.add(LyricWord(text: clean, time: wb, duration: dur));
                }
                prevTrailingSpace = RegExp(r'\s$').hasMatch(rawText);
                return;
              }
            }
            for (final child in node.children) {
              walk(child, ignored: ignored);
            }
          } else if (node is XmlText && !ignored && RegExp(r'\s').hasMatch(node.value)) {
            prevTrailingSpace = true;
          }
        }

        for (final child in p.children) {
          walk(child);
        }

        words.sort((a, b) => (a.time ?? 0).compareTo(b.time ?? 0));
        final fullText = (words.isNotEmpty ? joinWords(words) : p.innerText)
            .replaceAll(RegExp(r'\s{2,}'), ' ')
            .trim();
        if (fullText.isEmpty) continue;
        lines.add(LyricLine(
          text: fullText,
          time: begin ?? (words.isNotEmpty ? words.first.time : null),
          words: words,
        ));
      }

      if (lines.isEmpty) return null;
      lines.sort((a, b) => (a.time ?? 0).compareTo(b.time ?? 0));
      return LyricsRecord(
        lines: lines,
        source: source,
        sourceUrl: sourceUrl,
        synced: lines.any((l) => l.time != null),
        hasWords: hasWords,
      );
    } catch (_) {
      return null;
    }
  }

  static LyricsRecord? parsePlain(String text, {required String source, String? sourceUrl}) {
    final lines = text
        .split(RegExp(r'\r?\n'))
        .map((l) => l.trim())
        .where((l) => l.isNotEmpty)
        .map((l) => LyricLine(text: l))
        .toList();
    if (lines.isEmpty) return null;
    return LyricsRecord(lines: lines, source: source, sourceUrl: sourceUrl, synced: false);
  }

  void dispose() => _client.close();
}
