import 'package:flutter/foundation.dart';

@immutable
class Song {
  const Song({
    required this.videoId,
    required this.name,
    required this.artist,
    this.artistId,
    required this.thumb,
    this.duration = 0,
  });

  final String videoId;
  final String name;
  final String artist;
  final String? artistId;
  final String thumb;
  final int duration;

  factory Song.fromJson(Map<String, dynamic> json) {
    final vid = (json['videoId'] ?? '').toString();
    final rawThumb = (json['thumb'] ?? '').toString();
    return Song(
      videoId: vid,
      name: (json['name'] ?? json['title'] ?? 'Untitled').toString(),
      artist: (json['artist'] ?? 'Unknown artist').toString(),
      artistId: json['artistId']?.toString().isNotEmpty == true
          ? json['artistId'].toString()
          : null,
      thumb: rawThumb.isNotEmpty
          ? rawThumb
          : (vid.isNotEmpty ? 'https://i.ytimg.com/vi/$vid/hqdefault.jpg' : ''),
      duration: (json['duration'] is num)
          ? (json['duration'] as num).round()
          : int.tryParse(json['duration']?.toString() ?? '') ?? 0,
    );
  }

  Map<String, dynamic> toJson() => {
        'videoId': videoId,
        'name': name,
        'artist': artist,
        if (artistId != null && artistId!.isNotEmpty) 'artistId': artistId,
        'thumb': thumb,
        'duration': duration,
      };

  @override
  bool operator ==(Object other) => other is Song && other.videoId == videoId;

  @override
  int get hashCode => videoId.hashCode;
}

@immutable
class ArtistSummary {
  const ArtistSummary({
    required this.name,
    required this.thumb,
    this.artistId,
  });

  final String name;
  final String thumb;
  final String? artistId;

  factory ArtistSummary.fromJson(Map<String, dynamic> json) => ArtistSummary(
        name: (json['name'] ?? 'Unknown artist').toString(),
        thumb: (json['thumb'] ?? '').toString(),
        artistId: json['artistId']?.toString().isNotEmpty == true
            ? json['artistId'].toString()
            : null,
      );
}

@immutable
class AlbumSummary {
  const AlbumSummary({
    required this.albumId,
    required this.name,
    required this.artist,
    this.artistId,
    this.year,
    required this.thumb,
  });

  final String albumId;
  final String name;
  final String artist;
  final String? artistId;
  final int? year;
  final String thumb;

  factory AlbumSummary.fromJson(Map<String, dynamic> json) => AlbumSummary(
        albumId: (json['albumId'] ?? '').toString(),
        name: (json['name'] ?? 'Untitled release').toString(),
        artist: (json['artist'] ?? 'Unknown artist').toString(),
        artistId: json['artistId']?.toString().isNotEmpty == true
            ? json['artistId'].toString()
            : null,
        year: json['year'] is num ? (json['year'] as num).toInt() : null,
        thumb: (json['thumb'] ?? '').toString(),
      );
}

@immutable
class ArtistProfile {
  const ArtistProfile({
    required this.artistId,
    required this.name,
    required this.thumb,
    required this.topSongs,
    required this.albums,
    required this.singles,
    required this.similarArtists,
  });

  final String artistId;
  final String name;
  final String thumb;
  final List<Song> topSongs;
  final List<AlbumSummary> albums;
  final List<AlbumSummary> singles;
  final List<ArtistSummary> similarArtists;

  factory ArtistProfile.fromJson(Map<String, dynamic> json) => ArtistProfile(
        artistId: (json['artistId'] ?? '').toString(),
        name: (json['name'] ?? 'Artist').toString(),
        thumb: (json['thumb'] ?? '').toString(),
        topSongs: _mapList(json['topSongs'], Song.fromJson),
        albums: _mapList(json['albums'], AlbumSummary.fromJson),
        singles: _mapList(json['singles'], AlbumSummary.fromJson),
        similarArtists: _mapList(json['similarArtists'], ArtistSummary.fromJson),
      );
}

@immutable
class AlbumDetail {
  const AlbumDetail({
    required this.albumId,
    required this.name,
    required this.artist,
    this.year,
    required this.thumb,
    required this.songs,
  });

  final String albumId;
  final String name;
  final String artist;
  final int? year;
  final String thumb;
  final List<Song> songs;

  factory AlbumDetail.fromJson(Map<String, dynamic> json) => AlbumDetail(
        albumId: (json['albumId'] ?? '').toString(),
        name: (json['name'] ?? 'Album').toString(),
        artist: (json['artist'] ?? 'Unknown artist').toString(),
        year: json['year'] is num ? (json['year'] as num).toInt() : null,
        thumb: (json['thumb'] ?? '').toString(),
        songs: _mapList(json['songs'], Song.fromJson),
      );
}

@immutable
class HomeSection {
  const HomeSection({required this.title, required this.songs});

  final String title;
  final List<Song> songs;

  factory HomeSection.fromJson(Map<String, dynamic> json) => HomeSection(
        title: (json['title'] ?? 'Discover').toString(),
        songs: _mapList(json['songs'], Song.fromJson),
      );
}

@immutable
class Playlist {
  const Playlist({
    required this.id,
    required this.name,
    required this.songs,
    required this.createdAt,
    required this.updatedAt,
  });

  final String id;
  final String name;
  final List<Song> songs;
  final String createdAt;
  final String updatedAt;

  Playlist copyWith({
    String? name,
    List<Song>? songs,
    String? updatedAt,
  }) =>
      Playlist(
        id: id,
        name: name ?? this.name,
        songs: songs ?? this.songs,
        createdAt: createdAt,
        updatedAt: updatedAt ?? this.updatedAt,
      );

  factory Playlist.fromJson(Map<String, dynamic> json) => Playlist(
        id: (json['id'] ?? '').toString(),
        name: (json['name'] ?? 'Playlist').toString(),
        songs: _mapList(json['songs'], Song.fromJson),
        createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String()).toString(),
        updatedAt: (json['updatedAt'] ?? DateTime.now().toIso8601String()).toString(),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'songs': songs.map((s) => s.toJson()).toList(),
        'createdAt': createdAt,
        'updatedAt': updatedAt,
      };
}

class SearchResult {
  const SearchResult({required this.songs, required this.artists});
  final List<Song> songs;
  final List<ArtistSummary> artists;
}

List<T> _mapList<T>(dynamic raw, T Function(Map<String, dynamic>) fromJson) {
  if (raw is! List) return const [];
  return raw
      .whereType<Map>()
      .map((e) => fromJson(Map<String, dynamic>.from(e)))
      .toList();
}

String formatDuration(num seconds) {
  final safe = seconds.isFinite && seconds > 0 ? seconds.floor() : 0;
  final mins = safe ~/ 60;
  final secs = safe % 60;
  return '$mins:${secs.toString().padLeft(2, '0')}';
}

String hiResThumb(String url, {int size = 600}) {
  final clean = url.trim().replaceFirst(RegExp(r'^http://', caseSensitive: false), 'https://');
  if (clean.isEmpty) return '';
  if (clean.contains('mzstatic.com')) {
    return clean.replaceFirstMapped(
      RegExp(r'/\d+x\d+bb\.(jpg|png|webp)(\?.*)?$', caseSensitive: false),
      (m) => '/${size}x${size}bb.${m[1]}${m[2] ?? ''}',
    );
  }
  if (RegExp(r'(googleusercontent\.com|ggpht\.com)', caseSensitive: false).hasMatch(clean)) {
    return clean
        .replaceFirst(RegExp(r'=w\d+-h\d+[^/?#]*(?=$|[?#])', caseSensitive: false), '=w$size-h$size-l90-rj')
        .replaceFirst(RegExp(r'=s\d+[^/?#]*(?=$|[?#])', caseSensitive: false), '=s$size-l90-rj');
  }
  return clean;
}
