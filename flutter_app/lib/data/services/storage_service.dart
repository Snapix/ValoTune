import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../domain/models/app_settings.dart';
import '../../domain/models/lyrics.dart';
import '../../domain/models/song.dart';

class ResumeState {
  const ResumeState({
    required this.queue,
    required this.index,
    required this.positionSeconds,
  });

  final List<Song> queue;
  final int index;
  final double positionSeconds;
}

class StorageService {
  StorageService(this._prefs);

  final SharedPreferences _prefs;

  static const _kOnboarding = 'vt:onboarding-complete';
  static const _kUsername = 'vt:username';
  static const _kSettings = 'vt:settings';
  static const _kLiked = 'vt:liked';
  static const _kRecent = 'vt:recent';
  static const _kPlaylists = 'vt:playlists';
  static const _kSearchHistory = 'vt:search-history';
  static const _kResumeQueue = 'vt:resume-queue';
  static const _kResumePos = 'vt:resume-pos';
  static const _kSeenIds = 'vt:seenIds';
  static const _kLastSeeds = 'vt:lastSeeds';
  static const _kLyricsCache = 'vt:lyrics-cache:v3'; // legacy
  static const _kLyricsIndex = 'vt:lyrics-index:v4';
  static const _kLyricsPrefix = 'vt:lyr:v4:';

  static Future<StorageService> create() async {
    final prefs = await SharedPreferences.getInstance();
    return StorageService(prefs);
  }

  bool get onboardingComplete =>
      _prefs.getString(_kOnboarding) == 'true' || _prefs.getBool(_kOnboarding) == true;
  Future<void> setOnboardingComplete(bool value) =>
      _prefs.setString(_kOnboarding, value ? 'true' : 'false');

  String get username => _prefs.getString(_kUsername) ?? '';
  Future<void> setUsername(String value) => _prefs.setString(_kUsername, value.trim());

  AppSettings loadSettings() {
    final raw = _prefs.getString(_kSettings);
    if (raw == null || raw.isEmpty) return const AppSettings();
    try {
      final map = jsonDecode(raw);
      if (map is Map<String, dynamic>) return AppSettings.fromJson(map);
      if (map is Map) return AppSettings.fromJson(Map<String, dynamic>.from(map));
    } catch (_) {}
    return const AppSettings();
  }

  Future<void> saveSettings(AppSettings settings) =>
      _prefs.setString(_kSettings, jsonEncode(settings.toJson()));

  List<Song> loadSongs(String key) {
    final raw = _prefs.getString(key);
    if (raw == null || raw.isEmpty) return const [];
    try {
      final list = jsonDecode(raw);
      if (list is List) {
        return list
            .whereType<Map>()
            .map((e) => Song.fromJson(Map<String, dynamic>.from(e)))
            .where((s) => s.videoId.isNotEmpty)
            .toList();
      }
    } catch (_) {}
    return const [];
  }

  List<Song> loadLiked() => loadSongs(_kLiked);
  Future<void> saveLiked(List<Song> songs) =>
      _prefs.setString(_kLiked, jsonEncode(songs.map((s) => s.toJson()).toList()));

  List<Song> loadRecent() => loadSongs(_kRecent);
  Future<void> saveRecent(List<Song> songs) =>
      _prefs.setString(_kRecent, jsonEncode(songs.map((s) => s.toJson()).toList()));

  List<Playlist> loadPlaylists() {
    final raw = _prefs.getString(_kPlaylists);
    if (raw == null || raw.isEmpty) return const [];
    try {
      final list = jsonDecode(raw);
      if (list is List) {
        return list
            .whereType<Map>()
            .map((e) => Playlist.fromJson(Map<String, dynamic>.from(e)))
            .where((p) => p.id.isNotEmpty)
            .toList();
      }
    } catch (_) {}
    return const [];
  }

  Future<void> savePlaylists(List<Playlist> playlists) =>
      _prefs.setString(_kPlaylists, jsonEncode(playlists.map((p) => p.toJson()).toList()));

  List<String> loadStringList(String key, {int? maxItems}) {
    final raw = _prefs.getString(key);
    if (raw == null || raw.isEmpty) return const [];
    try {
      final list = jsonDecode(raw);
      if (list is List) {
        final clean = list.whereType<String>().where((s) => s.trim().isNotEmpty).toList();
        if (maxItems != null && clean.length > maxItems) {
          return clean.sublist(clean.length - maxItems);
        }
        return clean;
      }
    } catch (_) {}
    return const [];
  }

  Future<void> saveStringList(String key, List<String> items, {int? maxItems}) {
    final deduped = <String>[];
    for (final raw in items) {
      final val = raw.trim();
      if (val.isEmpty) continue;
      deduped.remove(val);
      deduped.add(val);
    }
    final trimmed = maxItems != null && deduped.length > maxItems
        ? deduped.sublist(deduped.length - maxItems)
        : deduped;
    return _prefs.setString(key, jsonEncode(trimmed));
  }

  List<String> loadSearchHistory() => loadStringList(_kSearchHistory, maxItems: 20);
  Future<void> saveSearchHistory(List<String> items) =>
      saveStringList(_kSearchHistory, items, maxItems: 20);
  Future<void> clearSearchHistory() => _prefs.remove(_kSearchHistory);

  List<String> loadSeenIds() => loadStringList(_kSeenIds, maxItems: 100);
  Future<void> saveSeenIds(List<String> ids) => saveStringList(_kSeenIds, ids, maxItems: 100);

  List<String> loadLastSeeds() => loadStringList(_kLastSeeds);
  Future<void> saveLastSeeds(List<String> seeds) => saveStringList(_kLastSeeds, seeds);

  ResumeState? loadResumeQueue() {
    final raw = _prefs.getString(_kResumeQueue);
    if (raw == null || raw.isEmpty) return null;
    try {
      final map = jsonDecode(raw);
      if (map is! Map) return null;
      final qRaw = map['queue'];
      if (qRaw is! List || qRaw.isEmpty) return null;
      final queue = qRaw
          .whereType<Map>()
          .map((e) => Song.fromJson(Map<String, dynamic>.from(e)))
          .where((s) => s.videoId.isNotEmpty)
          .toList();
      if (queue.isEmpty) return null;
      final idx = (map['index'] is num ? (map['index'] as num).toInt() : 0)
          .clamp(0, queue.length - 1);
      final fastPos = _prefs.getDouble(_kResumePos);
      final fallbackTime = (map['time'] is num ? (map['time'] as num).toDouble() : 0.0);
      final time = (fastPos ?? fallbackTime).clamp(0.0, 86400.0);
      return ResumeState(queue: queue, index: idx, positionSeconds: time);
    } catch (_) {
      return null;
    }
  }

  Future<void> saveResumeQueue(List<Song> queue, int index, double timeSec) async {
    if (queue.isEmpty) {
      await clearResumeQueue();
      return;
    }
    final safeTime = timeSec.isFinite ? timeSec.clamp(0.0, 86400.0) : 0.0;
    await _prefs.setDouble(_kResumePos, safeTime);
    await _prefs.setString(
      _kResumeQueue,
      jsonEncode({
        'queue': queue.take(120).map((s) => s.toJson()).toList(),
        'index': index.clamp(0, (queue.length > 120 ? 120 : queue.length) - 1),
        'time': safeTime,
      }),
    );
  }

  /// Lightweight position-only update so periodic playback ticks never re-serialize the entire queue.
  Future<void> saveResumePosition(double timeSec) {
    final safeTime = timeSec.isFinite ? timeSec.clamp(0.0, 86400.0) : 0.0;
    return _prefs.setDouble(_kResumePos, safeTime);
  }

  Future<void> clearResumeQueue() async {
    await _prefs.remove(_kResumeQueue);
    await _prefs.remove(_kResumePos);
  }

  /// Per-entry lyrics cache avoids re-decoding & re-encoding a giant 60-song blob on every song.
  LyricsRecord? getCachedLyrics(String key) {
    final raw = _prefs.getString('$_kLyricsPrefix$key');
    if (raw != null && raw.isNotEmpty) {
      try {
        final entry = jsonDecode(raw);
        if (entry is Map) {
          final expiresAt = entry['expiresAt'];
          if (expiresAt is num && expiresAt.toInt() <= DateTime.now().millisecondsSinceEpoch) {
            return null;
          }
          final rec = entry['rec'];
          if (rec is Map) {
            return LyricsRecord.fromJson(Map<String, dynamic>.from(rec)).asCached();
          }
        }
      } catch (_) {}
      return null;
    }
    // One-time read fallback for legacy v3 entries.
    final legacyRaw = _prefs.getString(_kLyricsCache);
    if (legacyRaw == null || legacyRaw.isEmpty) return null;
    try {
      final map = jsonDecode(legacyRaw);
      if (map is! Map) return null;
      final entry = map[key];
      if (entry is! Map) return null;
      final expiresAt = entry['expiresAt'];
      if (expiresAt is num && expiresAt.toInt() <= DateTime.now().millisecondsSinceEpoch) {
        return null;
      }
      final rec = entry['rec'];
      if (rec is Map) {
        return LyricsRecord.fromJson(Map<String, dynamic>.from(rec)).asCached();
      }
    } catch (_) {}
    return null;
  }

  Future<void> setCachedLyrics(String key, LyricsRecord rec) async {
    final ttlMs = rec.synced
        ? const Duration(hours: 24).inMilliseconds
        : const Duration(hours: 6).inMilliseconds;
    await _prefs.setString(
      '$_kLyricsPrefix$key',
      jsonEncode({
        'rec': rec.toJson(),
        'expiresAt': DateTime.now().millisecondsSinceEpoch + ttlMs,
      }),
    );

    final index = loadStringList(_kLyricsIndex);
    index.remove(key);
    index.add(key);
    while (index.length > 60) {
      final evicted = index.removeAt(0);
      await _prefs.remove('$_kLyricsPrefix$evicted');
    }
    await _prefs.setString(_kLyricsIndex, jsonEncode(index));
  }

  Future<void> clearLyricsCache() async {
    final index = loadStringList(_kLyricsIndex);
    for (final key in index) {
      await _prefs.remove('$_kLyricsPrefix$key');
    }
    await _prefs.remove(_kLyricsIndex);
    await _prefs.remove(_kLyricsCache);
  }

  /// Exports a JSON backup fully compatible with ValoTune web's `valotune-backup.json`.
  String exportBackupJson() {
    final data = <String, String>{};
    for (final key in _prefs.getKeys()) {
      if (!key.startsWith('vt:') ||
          key == 'vt:sync-welcome' ||
          key.startsWith(_kLyricsPrefix) ||
          key == _kLyricsIndex ||
          key == _kLyricsCache ||
          key == _kResumePos) {
        continue;
      }
      final value = _prefs.get(key);
      if (value is String) data[key] = value;
    }
    final payload = {
      'app': 'ValoTune',
      'version': 1,
      'createdAt': DateTime.now().toIso8601String(),
      'username': username.isNotEmpty ? username : 'Listener',
      'data': data,
    };
    return const JsonEncoder.withIndent('  ').convert(payload);
  }

  /// Validates and imports a ValoTune web/app JSON backup.
  Future<String> importBackupJson(String rawJson) async {
    final decoded = jsonDecode(rawJson);
    if (decoded is! Map ||
        decoded['app'] != 'ValoTune' ||
        decoded['version'] != 1 ||
        decoded['data'] is! Map) {
      throw const FormatException('This is not a valid ValoTune backup file.');
    }
    final incoming = Map<String, dynamic>.from(decoded['data'] as Map);
    for (final key in _prefs.getKeys().toList()) {
      if (key.startsWith('vt:') &&
          !key.startsWith(_kLyricsPrefix) &&
          key != _kLyricsIndex &&
          !incoming.containsKey(key)) {
        await _prefs.remove(key);
      }
    }
    for (final entry in incoming.entries) {
      if (entry.key.startsWith('vt:') && entry.value is String) {
        await _prefs.setString(entry.key, entry.value as String);
      }
    }
    await setOnboardingComplete(true);
    final name = (decoded['username']?.toString().trim().isNotEmpty == true)
        ? decoded['username'].toString().trim()
        : 'Listener';
    return name;
  }
}
