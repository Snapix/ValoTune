import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../models/song.dart';

class ValoStorage {
  ValoStorage._(this._prefs);

  final SharedPreferences _prefs;

  static Future<ValoStorage> open() async =>
      ValoStorage._(await SharedPreferences.getInstance());

  List<Song> _readSongs(String key) {
    final values = _prefs.getStringList(key) ?? const <String>[];
    return values.map((value) {
      try {
        return Song.fromJson(jsonDecode(value) as Map<String, dynamic>);
      } catch (_) {
        return null;
      }
    }).whereType<Song>().toList();
  }

  Future<void> _writeSongs(String key, List<Song> songs) =>
      _prefs.setStringList(
        key,
        songs.map((song) => jsonEncode(song.toJson())).toList(),
      );

  List<Song> get liked => _readSongs('valotune.liked');
  List<Song> get recent => _readSongs('valotune.recent');
  List<Song> get downloads => _readSongs('valotune.downloads');
  List<Song> get queue => _readSongs('valotune.queue');

  Future<void> saveLiked(List<Song> songs) =>
      _writeSongs('valotune.liked', songs);
  Future<void> saveRecent(List<Song> songs) =>
      _writeSongs('valotune.recent', songs);
  Future<void> saveDownloads(List<Song> songs) =>
      _writeSongs('valotune.downloads', songs);
  Future<void> saveQueue(List<Song> songs) =>
      _writeSongs('valotune.queue', songs);

  Map<String, List<Song>> get playlists {
    final raw = _prefs.getString('valotune.playlists');
    if (raw == null) return {};
    try {
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      return decoded.map((name, items) => MapEntry(
            name,
            (items as List)
                .map((item) =>
                    Song.fromJson(item as Map<String, dynamic>))
                .toList(),
          ));
    } catch (_) {
      return {};
    }
  }

  Future<void> savePlaylists(Map<String, List<Song>> value) =>
      _prefs.setString(
        'valotune.playlists',
        jsonEncode(value.map((name, songs) => MapEntry(
              name,
              songs.map((song) => song.toJson()).toList(),
            ))),
      );

  String get lyricsProvider =>
      _prefs.getString('valotune.lyricsProvider') ?? 'zarz';
  Future<void> setLyricsProvider(String value) =>
      _prefs.setString('valotune.lyricsProvider', value);

  String get audioQuality =>
      _prefs.getString('valotune.audioQuality') ?? 'best';
  Future<void> setAudioQuality(String value) =>
      _prefs.setString('valotune.audioQuality', value);

  bool get darkTheme => _prefs.getBool('valotune.darkTheme') ?? true;
  Future<void> setDarkTheme(bool value) =>
      _prefs.setBool('valotune.darkTheme', value);

  String get clientId {
    var value = _prefs.getString('valotune.clientId');
    if (value == null || value.isEmpty) {
      value = 'valotune-' + DateTime.now().microsecondsSinceEpoch.toString();
      _prefs.setString('valotune.clientId', value);
    }
    return value;
  }

  Future<void> clearRecent() => _prefs.remove('valotune.recent');
}
