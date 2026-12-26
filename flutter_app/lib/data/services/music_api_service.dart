import 'dart:convert';
import 'dart:math';

import 'package:http/http.dart' as http;
import 'package:youtube_explode_dart/youtube_explode_dart.dart' hide SearchResult;

import '../../domain/models/song.dart';

class DiscoverySeed {
  const DiscoverySeed(this.title, this.query, {this.timeBucket});
  final String title;
  final String query;
  final String? timeBucket;
}

/// Same 32-seed discovery pool as ValoTune web (`src/utils/homeFeed.ts`).
const List<DiscoverySeed> kDiscoverySeeds = [
  DiscoverySeed('Morning boost', 'upbeat morning acoustic indie songs', timeBucket: 'morning'),
  DiscoverySeed('Coffee & calm', 'soft morning coffee jazz indie songs', timeBucket: 'morning'),
  DiscoverySeed('Afternoon flow', 'chill instrumental focus beats study music', timeBucket: 'afternoon'),
  DiscoverySeed('Daylight grooves', 'feel good pop funk grooves playlist', timeBucket: 'afternoon'),
  DiscoverySeed('Golden hour', 'sunset chill indie dream pop songs', timeBucket: 'evening'),
  DiscoverySeed('Evening R&B', 'smooth modern rnb soul evening tracks', timeBucket: 'evening'),
  DiscoverySeed('Late night drive', 'late night drive synthwave chill songs', timeBucket: 'lateNight'),
  DiscoverySeed('Midnight lofi', 'midnight lofi chillhop ambient beats', timeBucket: 'lateNight'),
  DiscoverySeed('Indie discoveries', 'best new indie pop alternative songs'),
  DiscoverySeed('Hip hop pulse', 'trending hip hop rap tracks 2025 2026'),
  DiscoverySeed('Alt rock energy', 'modern alternative indie rock anthems'),
  DiscoverySeed('Electronic waves', 'melodic house electronic chill dance songs'),
  DiscoverySeed('Modern jazz', 'smooth modern jazz neo soul instrumentals'),
  DiscoverySeed('Stripped acoustic', 'acoustic singer songwriter ballad gems'),
  DiscoverySeed('Retro synth', 'retrowave synthpop 80s inspired modern songs'),
  DiscoverySeed('Afrobeats heat', 'popular afrobeats amapiano hits'),
  DiscoverySeed('Velvet soul', 'warm neo soul contemporary rnb hits'),
  DiscoverySeed('Neo classical', 'modern piano cinematic neoclassical music'),
  DiscoverySeed('Liquid rhythms', 'liquid drum and bass chill electronic'),
  DiscoverySeed('Funk & disco', 'nu disco modern funk groove songs'),
  DiscoverySeed('Bollywood fresh', 'latest hit Bollywood Hindi songs'),
  DiscoverySeed('Tamil hits', 'trending Tamil melody vibe songs'),
  DiscoverySeed('K-pop spotlight', 'popular K-pop new releases hits'),
  DiscoverySeed('Latin rhythm', 'trending Latin pop reggaeton songs'),
  DiscoverySeed('City pop & J-pop', 'japanese city pop chill jpop hits'),
  DiscoverySeed('Punjabi beats', 'popular Punjabi chill upbeat songs'),
  DiscoverySeed('Malayalam melodies', 'soothing Malayalam indie melody songs'),
  DiscoverySeed('Telugu picks', 'latest popular Telugu melody mass songs'),
  DiscoverySeed('High energy', 'high energy workout gym motivation songs'),
  DiscoverySeed('Rainy day', 'cozy rainy day mellow indie songs'),
  DiscoverySeed('2000s throwbacks', 'classic 2000s 2010s pop rock throwbacks'),
  DiscoverySeed('Global rising', 'viral global emerging artists songs 2026'),
];

const List<String> kMoodGenres = [
  'Pop',
  'Hip hop',
  'Lofi',
  'Rock',
  'Bollywood',
  'Tamil hits',
  'Electronic',
  'Jazz',
  'Classical',
  'K-pop',
  'Indie',
  'Romance',
];

class MusicApiService {
  MusicApiService({http.Client? client})
      : _client = client ?? http.Client(),
        _yt = YoutubeExplode();

  final http.Client _client;
  final YoutubeExplode _yt;
  String apiBaseUrl = 'https://valotune.vercel.app';

  String get _cleanBase => apiBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');

  Future<Map<String, dynamic>?> _getJson(String path, {Duration timeout = const Duration(seconds: 9)}) async {
    if (_cleanBase.isEmpty) return null;
    try {
      final res = await _client
          .get(Uri.parse('$_cleanBase$path'), headers: {'Accept': 'application/json'})
          .timeout(timeout);
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body);
        if (decoded is Map<String, dynamic>) return decoded;
        if (decoded is Map) return Map<String, dynamic>.from(decoded);
      }
    } catch (_) {
      // Fall back to direct YouTube Explode below.
    }
    return null;
  }

  List<DiscoverySeed> pickDiscoverySeeds(List<String> lastSeeds, {int count = 4}) {
    final hour = DateTime.now().hour;
    final bucket = hour >= 5 && hour < 12
        ? 'morning'
        : hour >= 12 && hour < 17
            ? 'afternoon'
            : hour >= 17 && hour < 22
                ? 'evening'
                : 'lateNight';
    final rng = Random();
    final lastSet = lastSeeds.toSet();
    final timeSeeds = kDiscoverySeeds
        .where((s) => s.timeBucket == bucket && !lastSet.contains(s.query))
        .toList()
      ..shuffle(rng);
    final otherSeeds = kDiscoverySeeds
        .where((s) => s.timeBucket == null && !lastSet.contains(s.query))
        .toList()
      ..shuffle(rng);
    final picked = <DiscoverySeed>[];
    if (timeSeeds.isNotEmpty) picked.add(timeSeeds.first);
    for (final s in otherSeeds) {
      if (picked.length >= count) break;
      picked.add(s);
    }
    if (picked.length < count) {
      final fallback = [...kDiscoverySeeds]..shuffle(rng);
      for (final s in fallback) {
        if (picked.length >= count) break;
        if (!picked.any((p) => p.query == s.query)) picked.add(s);
      }
    }
    return picked;
  }

  Future<(List<HomeSection>, List<String>, List<String>)> fetchHome({
    required List<Song> liked,
    required List<Song> recent,
    required List<String> seenIds,
    required List<String> lastSeeds,
  }) async {
    final seeds = pickDiscoverySeeds(lastSeeds, count: 4);
    final personalSeeds = <String>[];
    final pool = [...recent.take(5), ...liked.take(5)]..shuffle();
    for (final s in pool) {
      final label = '${s.name} ${s.artist}'.trim();
      if (label.isNotEmpty && !personalSeeds.contains(label)) {
        personalSeeds.add(label);
        if (personalSeeds.length >= 2) break;
      }
    }

    final qs = Uri(queryParameters: {
      'format': 'pool',
      'discovery': seeds.map((s) => s.query).join('|'),
      'discoveryTitles': seeds.map((s) => s.title).join('|'),
      if (personalSeeds.isNotEmpty) 'seeds': personalSeeds.join('|'),
      'nonce': '${DateTime.now().millisecondsSinceEpoch}',
    }).query;

    final seenSet = seenIds.toSet();
    final apiData = await _getJson('/api/home?$qs', timeout: const Duration(seconds: 12));
    if (apiData != null && apiData['sections'] is List) {
      final rawSections = (apiData['sections'] as List)
          .whereType<Map>()
          .map((e) => HomeSection.fromJson(Map<String, dynamic>.from(e)))
          .where((s) => s.songs.isNotEmpty)
          .toList();
      final personalizedRaw = (apiData['personalizedPool'] is List)
          ? (apiData['personalizedPool'] as List)
              .whereType<Map>()
              .map((e) => Song.fromJson(Map<String, dynamic>.from(e)))
              .toList()
          : const <Song>[];

      final nextSeen = [...seenIds];
      final outSections = <HomeSection>[];

      if (personalizedRaw.length >= 4) {
        final chosen = _dedupeSongs(personalizedRaw, seenSet, limit: 12);
        nextSeen.addAll(chosen.map((s) => s.videoId));
        outSections.add(HomeSection(title: 'Made for you', songs: chosen));
      }

      for (final sec in rawSections) {
        final chosen = _dedupeSongs(sec.songs, seenSet, limit: 12);
        if (chosen.isEmpty) continue;
        nextSeen.addAll(chosen.map((s) => s.videoId));
        outSections.add(HomeSection(title: sec.title, songs: chosen));
      }

      if (outSections.isNotEmpty) {
        return (
          outSections,
          nextSeen.length > 100 ? nextSeen.sublist(nextSeen.length - 100) : nextSeen,
          seeds.map((s) => s.query).toList(),
        );
      }
    }

    // Fallback: direct YouTube search via youtube_explode_dart
    final sections = <HomeSection>[];
    final nextSeen = [...seenIds];
    await Future.wait(seeds.map((seed) async {
      final songs = await _searchYoutubeDirect(seed.query, limit: 12);
      if (songs.isNotEmpty) {
        sections.add(HomeSection(title: seed.title, songs: songs));
        nextSeen.addAll(songs.map((s) => s.videoId));
      }
    }));
    if (sections.isEmpty) {
      throw Exception('Unable to load music recommendations. Check your internet connection.');
    }
    return (
      sections,
      nextSeen.length > 100 ? nextSeen.sublist(nextSeen.length - 100) : nextSeen,
      seeds.map((s) => s.query).toList(),
    );
  }

  List<Song> _dedupeSongs(List<Song> input, Set<String> seenSet, {int limit = 12}) {
    final fresh = <Song>[];
    final used = <String>{};
    for (final s in input) {
      if (s.videoId.isEmpty || used.contains(s.videoId)) continue;
      if (!seenSet.contains(s.videoId)) {
        fresh.add(s);
        used.add(s.videoId);
        if (fresh.length >= limit) return fresh;
      }
    }
    for (final s in input) {
      if (s.videoId.isEmpty || used.contains(s.videoId)) continue;
      fresh.add(s);
      used.add(s.videoId);
      if (fresh.length >= limit) break;
    }
    return fresh;
  }

  Future<SearchResult> search(String query) async {
    final clean = query.trim();
    if (clean.isEmpty) return const SearchResult(songs: [], artists: []);

    final apiData = await _getJson('/api/search?q=${Uri.encodeQueryComponent(clean)}');
    if (apiData != null) {
      final songs = (apiData['songs'] is List)
          ? (apiData['songs'] as List)
              .whereType<Map>()
              .map((e) => Song.fromJson(Map<String, dynamic>.from(e)))
              .where((s) => s.videoId.isNotEmpty)
              .toList()
          : <Song>[];
      final artists = (apiData['artists'] is List)
          ? (apiData['artists'] as List)
              .whereType<Map>()
              .map((e) => ArtistSummary.fromJson(Map<String, dynamic>.from(e)))
              .toList()
          : <ArtistSummary>[];
      if (songs.isNotEmpty || artists.isNotEmpty) {
        return SearchResult(songs: songs, artists: artists);
      }
    }

    final songs = await _searchYoutubeDirect(clean, limit: 24);
    final seenArtists = <String>{};
    final artists = <ArtistSummary>[];
    for (final s in songs) {
      if (seenArtists.add(s.artist.toLowerCase()) && artists.length < 6) {
        artists.add(ArtistSummary(name: s.artist, thumb: s.thumb));
      }
    }
    return SearchResult(songs: songs, artists: artists);
  }

  Future<List<String>> suggest(String query) async {
    final clean = query.trim();
    if (clean.isEmpty || _cleanBase.isEmpty) return const [];
    try {
      final res = await _client
          .get(Uri.parse('$_cleanBase/api/suggest?q=${Uri.encodeQueryComponent(clean)}'))
          .timeout(const Duration(seconds: 4));
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body);
        if (decoded is List) {
          return decoded.whereType<String>().take(8).toList();
        }
      }
    } catch (_) {}
    return const [];
  }

  Future<ArtistProfile> fetchArtist({String? artistId, required String name}) async {
    final qs = Uri(queryParameters: {
      if (artistId != null && artistId.isNotEmpty) 'id': artistId,
      if (name.trim().isNotEmpty) 'name': name.trim(),
    }).query;
    final apiData = await _getJson('/api/artist?$qs', timeout: const Duration(seconds: 10));
    if (apiData != null) {
      final profile = ArtistProfile.fromJson(apiData);
      if (profile.topSongs.isNotEmpty || profile.albums.isNotEmpty) return profile;
    }
    final songs = await _searchYoutubeDirect(name, limit: 20);
    return ArtistProfile(
      artistId: artistId ?? '',
      name: name,
      thumb: songs.isNotEmpty ? songs.first.thumb : '',
      topSongs: songs,
      albums: const [],
      singles: const [],
      similarArtists: const [],
    );
  }

  Future<AlbumDetail?> fetchAlbum(String albumId) async {
    final apiData = await _getJson('/api/album?id=${Uri.encodeQueryComponent(albumId)}');
    if (apiData == null) return null;
    final detail = AlbumDetail.fromJson(apiData);
    return detail.songs.isNotEmpty ? detail : null;
  }

  Future<List<Song>> _searchYoutubeDirect(String query, {int limit = 20}) async {
    try {
      final results = await _yt.search.search(query).timeout(const Duration(seconds: 10));
      return results.take(limit).map((video) {
        final vid = video.id.value;
        return Song(
          videoId: vid,
          name: video.title,
          artist: video.author.replaceAll(RegExp(r'\s*-\s*Topic\s*$', caseSensitive: false), '').trim(),
          thumb: video.thumbnails.highResUrl.isNotEmpty
              ? video.thumbnails.highResUrl
              : 'https://i.ytimg.com/vi/$vid/hqdefault.jpg',
          duration: video.duration?.inSeconds ?? 0,
        );
      }).toList();
    } catch (_) {
      return const [];
    }
  }

  void dispose() {
    _client.close();
    _yt.close();
  }
}
