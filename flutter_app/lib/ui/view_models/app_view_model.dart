import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../data/services/lyrics_service.dart';
import '../../data/services/music_api_service.dart';
import '../../data/services/storage_service.dart';
import '../../domain/models/app_settings.dart';
import '../../domain/models/buddy_command.dart';
import '../../domain/models/lyrics.dart';
import '../../domain/models/song.dart';
import 'player_view_model.dart';

class AppViewModel extends ChangeNotifier {
  AppViewModel({
    required this.storage,
    required this.musicApi,
    required this.lyricsService,
  }) {
    _settings = storage.loadSettings();
    _onboardingDone = storage.onboardingComplete;
    _username = storage.username;
    _liked = storage.loadLiked();
    _recent = storage.loadRecent();
    _playlists = storage.loadPlaylists();
    _searchHistory = storage.loadSearchHistory();
    musicApi.apiBaseUrl = _settings.apiBaseUrl;
    lyricsService.apiBaseUrl = _settings.apiBaseUrl;
  }

  final StorageService storage;
  final MusicApiService musicApi;
  final LyricsService lyricsService;
  PlayerViewModel? _player;

  void attachPlayer(PlayerViewModel player) {
    _player = player;
    player.autoplay = _settings.autoplay;
    player.skipUnavailable = _settings.skipUnavailable;
    player.resumeQueue = _settings.resumeQueue;
    player.prefetchEnabled = _settings.prefetchNext;
    player.audioQuality = _settings.audioQuality;
    player.updateWakelockPreference(_settings.keepScreenAwake);
    player.setSleepAtEnd(_settings.sleepTimer == 'end');

    final handler = player.audioHandler;
    if (handler != null) {
      handler.stopOnTaskRemoved = _settings.stopOnTaskRemoved;
      handler.autoLyricsEnabled = _settings.androidAutoLyrics;
      handler.isLikedProvider = (vid) => likedIds.contains(vid);
      handler.sleepTimerProvider = () => _settings.sleepTimer;
      handler.onSetSleepTimer = (mode) => unawaited(updateSettings(_settings.copyWith(sleepTimer: mode)));
      handler.onToggleAutoplay = () => unawaited(updateSettings(_settings.copyWith(autoplay: !_settings.autoplay)));
      handler.onToggleLikeById = (vid) {
        final song = player.current?.videoId == vid
            ? player.current
            : (_liked.where((s) => s.videoId == vid).firstOrNull ??
                _recent.where((s) => s.videoId == vid).firstOrNull);
        if (song != null) unawaited(toggleLike(song));
      };
      handler.onAutoLyricsChanged = (enabled) {
        unawaited(updateSettings(_settings.copyWith(androidAutoLyrics: enabled)));
      };
      handler.onGetLikedSongs = () => _liked;
      handler.onGetRecentSongs = () => _recent;
      handler.onGetPlaylists = () => _playlists;
      handler.onGetSearchHistory = () => _searchHistory;
      handler.onSearchSongs = (query) async {
        final res = await musicApi.search(query);
        return res.songs;
      };
      handler.onGetHomeSections = ({bool force = false}) async {
        if (force || _homeSections == null || _homeSections!.isEmpty) {
          await loadHome(force: force);
        }
        return _homeSections ?? const <HomeSection>[];
      };
      handler.onGetHomeSongs = () async {
        if (_homeSections == null || _homeSections!.isEmpty) {
          await loadHome();
        }
        final flat = <Song>[];
        for (final sec in _homeSections ?? const <HomeSection>[]) {
          for (final s in sec.songs) {
            if (!flat.any((x) => x.videoId == s.videoId)) flat.add(s);
          }
        }
        return flat;
      };
    }
  }

  late AppSettings _settings;
  AppSettings get settings => _settings;

  bool _onboardingDone = false;
  bool get onboardingDone => _onboardingDone;

  String _username = '';
  String get username => _username;

  List<Song> _liked = [];
  List<Song> get liked => List.unmodifiable(_liked);
  Set<String> get likedIds => _liked.map((s) => s.videoId).toSet();

  List<Song> _recent = [];
  List<Song> get recent => List.unmodifiable(_recent);

  List<Playlist> _playlists = [];
  List<Playlist> get playlists => List.unmodifiable(_playlists);

  List<String> _searchHistory = [];
  List<String> get searchHistory => List.unmodifiable(_searchHistory);

  // Navigation
  int _tabIndex = 0; // 0 Home, 1 Library, 2 Discover, 3 Settings
  int get tabIndex => _tabIndex;

  String? _pendingDiscoverQuery;
  String? get pendingDiscoverQuery => _pendingDiscoverQuery;

  // Dynamic artwork palette for fullscreen/mini player (ArchiveTune-inspired)
  ColorScheme? _playerArtScheme;
  ColorScheme? get playerArtScheme => _playerArtScheme;
  String _lastArtUrl = '';

  // Home feed
  List<HomeSection>? _homeSections;
  List<HomeSection>? get homeSections => _homeSections;
  bool _homeLoading = false;
  bool get homeLoading => _homeLoading;
  String? _homeError;
  String? get homeError => _homeError;

  // Toast / message callback
  void Function(String msg)? onToast;

  Timer? _sleepTimer;

  void toast(String msg) => onToast?.call(msg);

  void setTab(int idx) {
    _tabIndex = idx.clamp(0, 3);
    notifyListeners();
  }

  void exploreMood(String query) {
    _pendingDiscoverQuery = query;
    _tabIndex = 2;
    notifyListeners();
  }

  String? consumePendingDiscoverQuery() {
    final q = _pendingDiscoverQuery;
    _pendingDiscoverQuery = null;
    return q;
  }

  Future<void> completeOnboarding({required String name, required bool enableBuddy}) async {
    _username = name.trim().isEmpty ? 'Listener' : name.trim();
    _onboardingDone = true;
    await storage.setUsername(_username);
    await storage.setOnboardingComplete(true);
    await updateSettings(_settings.copyWith(buddyEnabled: enableBuddy));
    notifyListeners();
  }

  Future<void> setUsername(String name) async {
    _username = name.trim().isEmpty ? 'Listener' : name.trim();
    await storage.setUsername(_username);
    notifyListeners();
  }

  Future<void> updateSettings(AppSettings next) async {
    final prevSleep = _settings.sleepTimer;
    _settings = next;
    musicApi.apiBaseUrl = next.apiBaseUrl;
    lyricsService.apiBaseUrl = next.apiBaseUrl;
    _player?.autoplay = next.autoplay;
    _player?.skipUnavailable = next.skipUnavailable;
    _player?.resumeQueue = next.resumeQueue;
    _player?.prefetchEnabled = next.prefetchNext;
    _player?.audioQuality = next.audioQuality;
    _player?.updateWakelockPreference(next.keepScreenAwake);
    _player?.audioHandler?.stopOnTaskRemoved = next.stopOnTaskRemoved;
    _player?.audioHandler?.autoLyricsEnabled = next.androidAutoLyrics;
    _player?.audioHandler?.notifyControlsChanged();
    if (!next.resumeQueue) {
      await storage.clearResumeQueue();
    }
    if (!next.dynamicPlayerColors && _playerArtScheme != null) {
      _playerArtScheme = null;
      _lastArtUrl = '';
    }
    if (next.sleepTimer != prevSleep) {
      _configureSleepTimer(next.sleepTimer);
    }
    await storage.saveSettings(next);
    notifyListeners();
  }

  void _configureSleepTimer(String mode) {
    _sleepTimer?.cancel();
    _sleepTimer = null;
    _player?.setSleepAtEnd(mode == 'end');
    final mins = int.tryParse(mode);
    if (mins != null && mins > 0) {
      _sleepTimer = Timer(Duration(minutes: mins), () {
        _player?.pause();
        updateSettings(_settings.copyWith(sleepTimer: 'off'));
        toast('Sleep timer finished.');
      });
    }
  }

  String _carLyricsSongId = '';

  void recordPlayed(Song song) {
    if (_settings.saveListeningHistory) {
      _recent = [song, ..._recent.where((s) => s.videoId != song.videoId)].take(50).toList();
      storage.saveRecent(_recent);
    }
    // Pre-fetch word/line-synced lyrics in the background so Android Auto gets live
    // synced lyrics even when the Flutter player UI is minimized or not open!
    if (_player?.audioHandler != null && song.videoId != _carLyricsSongId) {
      _carLyricsSongId = song.videoId;
      unawaited(
        lyricsService.fetchLyrics(
          song,
          provider: _settings.lyricsProvider,
          onUpgrade: (upgraded) {
            if (_player?.current?.videoId == song.videoId) {
              _player?.syncLyricsToCar(upgraded);
            }
          },
        ).then((rec) {
          if (_player?.current?.videoId == song.videoId) {
            _player?.syncLyricsToCar(rec);
          }
        }).catchError((_) {}),
      );
    }
    notifyListeners();
  }

  Future<void> toggleLike(Song song) async {
    if (likedIds.contains(song.videoId)) {
      _liked = _liked.where((s) => s.videoId != song.videoId).toList();
      toast('Removed from Liked Songs');
    } else {
      _liked = [song, ..._liked.where((s) => s.videoId != song.videoId)];
      toast('Added to Liked Songs');
    }
    await storage.saveLiked(_liked);
    notifyListeners();
  }

  Future<void> createPlaylist(String name, {Song? initialSong}) async {
    final clean = name.trim();
    if (clean.isEmpty) return;
    final now = DateTime.now().toIso8601String();
    final pl = Playlist(
      id: DateTime.now().microsecondsSinceEpoch.toString(),
      name: clean.length > 48 ? clean.substring(0, 48) : clean,
      songs: initialSong != null ? [initialSong] : const [],
      createdAt: now,
      updatedAt: now,
    );
    _playlists = [..._playlists, pl];
    await storage.savePlaylists(_playlists);
    toast(initialSong != null ? 'Created "$clean" & added song' : 'Created "$clean"');
    notifyListeners();
  }

  Future<void> renamePlaylist(String id, String name) async {
    final clean = name.trim();
    if (clean.isEmpty) return;
    _playlists = _playlists
        .map((p) => p.id == id ? p.copyWith(name: clean, updatedAt: DateTime.now().toIso8601String()) : p)
        .toList();
    await storage.savePlaylists(_playlists);
    toast('Playlist renamed.');
    notifyListeners();
  }

  Future<void> deletePlaylist(String id) async {
    _playlists = _playlists.where((p) => p.id != id).toList();
    await storage.savePlaylists(_playlists);
    toast('Playlist deleted.');
    notifyListeners();
  }

  Future<void> addSongToPlaylist(String playlistId, Song song) async {
    _playlists = _playlists.map((p) {
      if (p.id != playlistId) return p;
      if (p.songs.any((s) => s.videoId == song.videoId)) return p;
      return p.copyWith(songs: [...p.songs, song], updatedAt: DateTime.now().toIso8601String());
    }).toList();
    await storage.savePlaylists(_playlists);
    toast('Added to playlist.');
    notifyListeners();
  }

  Future<void> removeSongFromPlaylist(String playlistId, String videoId) async {
    _playlists = _playlists.map((p) {
      if (p.id != playlistId) return p;
      return p.copyWith(
        songs: p.songs.where((s) => s.videoId != videoId).toList(),
        updatedAt: DateTime.now().toIso8601String(),
      );
    }).toList();
    await storage.savePlaylists(_playlists);
    toast('Removed from playlist.');
    notifyListeners();
  }

  Future<void> addSearchTerm(String term) async {
    if (!_settings.saveSearchHistory) return;
    final clean = term.trim();
    if (clean.isEmpty) return;
    _searchHistory = [clean, ..._searchHistory.where((t) => t.toLowerCase() != clean.toLowerCase())]
        .take(15)
        .toList();
    await storage.saveSearchHistory(_searchHistory);
    notifyListeners();
  }

  Future<void> removeSearchTerm(String term) async {
    _searchHistory = _searchHistory.where((t) => t != term).toList();
    await storage.saveSearchHistory(_searchHistory);
    notifyListeners();
  }

  Future<void> clearSearchHistory() async {
    _searchHistory = [];
    await storage.clearSearchHistory();
    toast('Search history cleared.');
    notifyListeners();
  }

  Future<void> clearLibrary() async {
    _liked = [];
    _recent = [];
    await storage.saveLiked(_liked);
    await storage.saveRecent(_recent);
    toast('Library cleared.');
    notifyListeners();
  }

  Future<void> resetPreferences() async {
    await updateSettings(const AppSettings());
    toast('Preferences reset to defaults.');
  }

  Future<void> applyImmersivePreset(ImmersivePreset preset) async {
    await updateSettings(_settings.copyWith(
      kl3dZoom: preset.zoom,
      kl3dPerspective: preset.perspective,
      kl3dDepthSpacing: preset.depthSpacing,
      kl3dSpread: preset.spread,
      kl3dTilt: preset.tilt,
      kl3dCameraSpeed: preset.cameraSpeed,
      kl3dGlowIntensity: preset.glowIntensity,
      kl3dWordScale: preset.wordScale,
      kl3dBgStyle: preset.bgStyle,
      kl3dColorMode: preset.colorMode,
    ));
  }

  Future<void> loadHome({bool force = false}) async {
    if (_homeLoading) return;
    if (!force && _homeSections != null) return;
    _homeLoading = true;
    _homeError = null;
    notifyListeners();

    try {
      final (sections, nextSeen, nextSeeds) = await musicApi.fetchHome(
        liked: _liked,
        recent: _recent,
        seenIds: storage.loadSeenIds(),
        lastSeeds: storage.loadLastSeeds(),
      );
      _homeSections = sections;
      await storage.saveSeenIds(nextSeen);
      await storage.saveLastSeeds(nextSeeds);
    } catch (e) {
      _homeError = e.toString().replaceFirst('Exception: ', '');
    } finally {
      _homeLoading = false;
      notifyListeners();
    }
  }

  int _paletteEpoch = 0;

  Future<void> extractPlayerPalette(String thumbUrl, Brightness brightness) async {
    if (!_settings.dynamicPlayerColors || thumbUrl.isEmpty) {
      _paletteEpoch += 1;
      if (_playerArtScheme != null) {
        _playerArtScheme = null;
        _lastArtUrl = '';
        notifyListeners();
      }
      return;
    }
    if (thumbUrl == _lastArtUrl && _playerArtScheme?.brightness == brightness) return;
    _lastArtUrl = thumbUrl;
    final epoch = ++_paletteEpoch;
    try {
      final scheme = await ColorScheme.fromImageProvider(
        provider: ResizeImage(NetworkImage(thumbUrl), width: 64, height: 64),
        brightness: brightness,
      );
      if (epoch != _paletteEpoch) return;
      _playerArtScheme = scheme;
      notifyListeners();
    } catch (_) {
      // Keep previous / default material theme scheme.
    }
  }

  Future<String> runValoCommand(
    String raw, {
    required void Function(String fsView) onOpenPlayer,
  }) async {
    final action = parseBuddyCommand(raw);
    final p = _player;
    switch (action.type) {
      case BuddyActionType.pause:
        await p?.pause();
        return 'Paused playback.';
      case BuddyActionType.resume:
        if (p != null && !p.playing) await p.togglePlay();
        return 'Resumed playback.';
      case BuddyActionType.next:
        await p?.next();
        return 'Skipped to next track.';
      case BuddyActionType.previous:
        await p?.previous();
        return 'Went back to previous track.';
      case BuddyActionType.restart:
        await p?.seek(Duration.zero);
        return 'Restarted current track.';
      case BuddyActionType.seekBy:
        if (p != null) {
          await p.seek(p.position + Duration(seconds: (action.number ?? 10).round()));
        }
        return 'Seeked ${(action.number ?? 10).round()} seconds.';
      case BuddyActionType.seekHalfway:
        if (p != null && p.duration > Duration.zero) {
          await p.seek(Duration(milliseconds: p.duration.inMilliseconds ~/ 2));
          return 'Jumped halfway through the track.';
        }
        return 'No active track duration available.';
      case BuddyActionType.shuffle:
        if (p != null) {
          action.flag == null ? p.toggleShuffle() : p.setShuffle(action.flag!);
          return 'Shuffle is now ${p.shuffled ? 'on' : 'off'}.';
        }
        return 'Player not ready.';
      case BuddyActionType.repeat:
        if (p != null) {
          action.flag == null ? p.toggleRepeat() : p.setRepeatOne(action.flag!);
          return 'Repeat one is now ${p.repeatOne ? 'on' : 'off'}.';
        }
        return 'Player not ready.';
      case BuddyActionType.volumeDelta:
        final nextVol = (_settings.volume + (action.number ?? 15)).clamp(0.0, 100.0);
        await updateSettings(_settings.copyWith(volume: nextVol));
        await p?.setVolume(nextVol);
        return 'Volume set to ${nextVol.round()}%.';
      case BuddyActionType.volumeSet:
        final nextVol = (action.number ?? 70).clamp(0.0, 100.0);
        await updateSettings(_settings.copyWith(volume: nextVol));
        await p?.setVolume(nextVol);
        return 'Volume set to ${nextVol.round()}%.';
      case BuddyActionType.mute:
        if (action.flag == true) {
          await p?.setVolume(0);
          return 'Audio muted.';
        }
        await p?.setVolume(_settings.volume > 0 ? _settings.volume : 70);
        return 'Audio unmuted.';
      case BuddyActionType.like:
        final cur = p?.current;
        if (cur == null) return 'Play a song first to like it.';
        final isNowLiked = likedIds.contains(cur.videoId);
        if (action.flag == null || action.flag != isNowLiked) {
          await toggleLike(cur);
        }
        return likedIds.contains(cur.videoId) ? 'Liked "${cur.name}".' : 'Removed like from "${cur.name}".';
      case BuddyActionType.playCollection:
        final list = action.text == 'liked' ? _liked : _recent;
        if (list.isEmpty) return 'No songs in ${action.text} yet.';
        await p?.play(list.first, list: list);
        return 'Playing ${list.length} ${action.text} songs.';
      case BuddyActionType.createPlaylist:
        await createPlaylist(action.text ?? 'Valo Mix', initialSong: p?.current);
        return 'Created playlist "${action.text ?? 'Valo Mix'}".';
      case BuddyActionType.addCurrentToPlaylist:
        final cur = p?.current;
        if (cur == null) return 'Play a song first.';
        final name = (action.text ?? '').toLowerCase();
        final match = _playlists.where((pl) => pl.name.toLowerCase().contains(name)).firstOrNull;
        if (match == null) return 'Playlist "$name" not found.';
        await addSongToPlaylist(match.id, cur);
        return 'Added "${cur.name}" to "${match.name}".';
      case BuddyActionType.sleepTimer:
        final val = action.text ?? 'off';
        await updateSettings(_settings.copyWith(sleepTimer: val));
        return val == 'off' ? 'Sleep timer turned off.' : 'Sleep timer set to $val.';
      case BuddyActionType.setTheme:
        await updateSettings(_settings.copyWith(theme: action.text ?? 'dark'));
        return 'Theme switched to ${action.text}.';
      case BuddyActionType.setAmoled:
        final next = action.flag ?? !_settings.amoledBlack;
        await updateSettings(_settings.copyWith(amoledBlack: next));
        return 'AMOLED black ${next ? 'enabled' : 'disabled'}.';
      case BuddyActionType.refreshHome:
        setTab(0);
        await loadHome(force: true);
        return 'Refreshed home recommendations.';
      case BuddyActionType.clearQueue:
        p?.clearQueue();
        return 'Cleared upcoming queue.';
      case BuddyActionType.navigate:
        switch (action.text) {
          case 'home':
            setTab(0);
          case 'library' || 'playlists' || 'liked' || 'recent':
            setTab(1);
          case 'discover':
            setTab(2);
          case 'settings':
            setTab(3);
          case 'player' || 'lyrics' || 'lyrics3d':
            onOpenPlayer(action.text!);
        }
        return 'Opened ${action.text}.';
      case BuddyActionType.playQuery:
      case BuddyActionType.queueQuery:
        final q = action.text ?? '';
        if (q.isEmpty) return 'Tell me what to play.';
        final res = await musicApi.search(q);
        if (res.songs.isEmpty) return 'No tracks found for "$q".';
        if (action.type == BuddyActionType.queueQuery) {
          p?.enqueue([res.songs.first]);
          return 'Queued "${res.songs.first.name}".';
        }
        await p?.play(res.songs.first, list: res.songs);
        return 'Playing "${res.songs.first.name}" by ${res.songs.first.artist}.';
      case BuddyActionType.inspect:
        return '${_liked.length} liked songs, ${_playlists.length} playlists, ${_recent.length} recent plays.';
      case BuddyActionType.unknown:
        return 'Try "play lofi chill", "pause", "open lyrics", "dark mode", or "volume 50".';
    }
  }

  Future<String> importBackup(String rawJson) async {
    final name = await storage.importBackupJson(rawJson);
    _settings = storage.loadSettings();
    _username = storage.username.isNotEmpty ? storage.username : name;
    _onboardingDone = true;
    _liked = storage.loadLiked();
    _recent = storage.loadRecent();
    _playlists = storage.loadPlaylists();
    _searchHistory = storage.loadSearchHistory();
    notifyListeners();
    return name;
  }

  @override
  void dispose() {
    _sleepTimer?.cancel();
    super.dispose();
  }
}
