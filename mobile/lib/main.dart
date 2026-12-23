import 'dart:convert';
import 'dart:io';

import 'package:audio_service/audio_service.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:just_audio_media_kit/just_audio_media_kit.dart';

import 'models/song.dart';
import 'services/audio_handler.dart';
import 'services/storage.dart';
import 'services/valo_api.dart';

late final ValoTuneAudioHandler audioHandler;

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Linux needs an explicit MediaKit backend for just_audio. Initialize it
  // before constructing the AudioPlayer inside ValoTuneAudioHandler.
  if (Platform.isLinux) {
    JustAudioMediaKit.ensureInitialized(linux: true, windows: false);
  }

  // Never let an Android media-service/plugin failure prevent Flutter from
  // displaying the app. Fall back to an in-process player if service setup
  // fails or the platform channel does not respond in time.
  try {
    audioHandler = await AudioService.init(
      builder: ValoTuneAudioHandler.new,
      config: AudioServiceConfig(
        androidNotificationChannelId: 'com.snapix.valotune.playback',
        androidNotificationChannelName: 'ValoTune playback',
        androidNotificationOngoing: true,
        androidStopForegroundOnPause: false,
      ),
    ).timeout(const Duration(seconds: 10)) as ValoTuneAudioHandler;
  } catch (error, stackTrace) {
    debugPrint('Audio service startup failed; using in-process playback: $error');
    debugPrintStack(stackTrace: stackTrace);
    audioHandler = ValoTuneAudioHandler();
  }

  runApp(const ValoTuneApp());
}

class ValoTuneApp extends StatefulWidget {
  const ValoTuneApp({super.key});

  @override
  State<ValoTuneApp> createState() => _ValoTuneAppState();
}

class _ValoTuneAppState extends State<ValoTuneApp> {
  ThemeMode _themeMode = ThemeMode.dark;

  void _setDark(bool value) {
    setState(() => _themeMode = value ? ThemeMode.dark : ThemeMode.light);
  }

  @override
  Widget build(BuildContext context) {
    const seed = Color(0xFFB9A2FF);
    return MaterialApp(
      title: 'ValoTune',
      debugShowCheckedModeBanner: false,
      themeMode: _themeMode,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: seed),
        useMaterial3: true,
        scaffoldBackgroundColor: const Color(0xFFF7F5FA),
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFFF7F5FA),
          surfaceTintColor: Colors.transparent,
        ),
      ),
      darkTheme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: seed,
          brightness: Brightness.dark,
        ),
        useMaterial3: true,
        scaffoldBackgroundColor: const Color(0xFF101014),
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFF101014),
          surfaceTintColor: Colors.transparent,
        ),
      ),
      home: MainShell(
        darkMode: _themeMode == ThemeMode.dark,
        onThemeChanged: _setDark,
      ),
    );
  }
}

class MainShell extends StatefulWidget {
  const MainShell({
    super.key,
    required this.darkMode,
    required this.onThemeChanged,
  });

  final bool darkMode;
  final ValueChanged<bool> onThemeChanged;

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _tab = 0;
  bool _loading = true;
  String? _homeError;
  List<Map<String, dynamic>> _shelves = [];
  late ValoStorage _storage;
  List<Song> _liked = [];
  List<Song> _recent = [];
  List<Song> _downloads = [];
  Map<String, List<Song>> _playlists = {};
  String _provider = 'zarz';
  String _quality = 'best';

  @override
  void initState() {
    super.initState();
    _initialize();
  }

  Future<void> _initialize() async {
    try {
      _storage = await ValoStorage.open().timeout(
        const Duration(seconds: 8),
      );
      _liked = _storage.liked;
      _recent = _storage.recent;
      _downloads = _storage.downloads;
      _playlists = _storage.playlists;
      _provider = _storage.lyricsProvider;
      _quality = _storage.audioQuality;
      widget.onThemeChanged(_storage.darkTheme);
      await audioHandler.restoreQueue(_storage.queue).timeout(
        const Duration(seconds: 5),
      );
      await _reloadHome(showLoading: false);
    } catch (error, stackTrace) {
      debugPrint('ValoTune startup data initialization failed: $error');
      debugPrintStack(stackTrace: stackTrace);
      if (!mounted) return;
      setState(() {
        _loading = false;
        _homeError =
            'ValoTune could not finish loading local data. Restart the app or clear its app storage if the problem continues.';
      });
    }
  }

  Future<void> _reloadHome({bool showLoading = true}) async {
    if (showLoading && mounted) {
      setState(() {
        _loading = true;
        _homeError = null;
      });
    }
    try {
      final result = await ValoApi.home();
      if (mounted) {
        setState(() {
          _shelves = result;
          _homeError = null;
          _loading = false;
        });
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _homeError = error.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  Future<void> _playSong(Song song, [List<Song>? contextQueue]) async {
    final source = (contextQueue == null || contextQueue.isEmpty)
        ? <Song>[song]
        : contextQueue;
    final index = source.indexWhere((item) => item.id == song.id);
    try {
      await audioHandler.playSongs(
        source,
        index < 0 ? 0 : index,
        quality: _quality,
      );
      await _storage.saveQueue(source);
      final updated = [
        song,
        ..._recent.where((item) => item.id != song.id),
      ].take(100).toList();
      if (mounted) setState(() => _recent = updated);
      await _storage.saveRecent(updated);
    } catch (error) {
      _showMessage('Playback could not start: ' + error.toString());
    }
  }

  Future<void> _toggleLike(Song song) async {
    final exists = _liked.any((item) => item.id == song.id);
    final updated = exists
        ? _liked.where((item) => item.id != song.id).toList()
        : [song, ..._liked];
    if (mounted) setState(() => _liked = updated);
    await _storage.saveLiked(updated);
  }

  Future<void> _addToPlaylist(Song song) async {
    if (_playlists.isEmpty) {
      await _createPlaylist(initialSong: song);
      return;
    }
    if (!mounted) return;
    final chosen = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            const ListTile(
              title: Text('Add to playlist'),
              subtitle: Text('Choose where this song should be added.'),
            ),
            for (final name in _playlists.keys)
              ListTile(
                leading: const Icon(Icons.queue_music_rounded),
                title: Text(name),
                onTap: () => Navigator.pop(context, name),
              ),
            ListTile(
              leading: const Icon(Icons.add_rounded),
              title: const Text('Create a playlist'),
              onTap: () => Navigator.pop(context, '__create__'),
            ),
          ],
        ),
      ),
    );
    if (chosen == '__create__') {
      await _createPlaylist(initialSong: song);
    } else if (chosen != null) {
      final list = [...?_playlists[chosen]]
        ..removeWhere((item) => item.id == song.id)
        ..add(song);
      setState(() => _playlists[chosen] = list);
      await _storage.savePlaylists(_playlists);
      _showMessage('Added to ' + chosen);
    }
  }

  Future<void> _createPlaylist({Song? initialSong}) async {
    final controller = TextEditingController();
    final name = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('New playlist'),
        content: TextField(
          controller: controller,
          autofocus: true,
          maxLength: 40,
          decoration: const InputDecoration(hintText: 'Playlist name'),
          onSubmitted: (value) => Navigator.pop(context, value.trim()),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, controller.text.trim()),
            child: const Text('Create'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (name == null || name.trim().isEmpty) return;
    final normalized = name.trim();
    if (_playlists.containsKey(normalized)) {
      _showMessage('A playlist with that name already exists.');
      return;
    }
    setState(() {
      _playlists[normalized] = initialSong == null ? [] : [initialSong];
    });
    await _storage.savePlaylists(_playlists);
  }

  Future<void> _deletePlaylist(String name) async {
    setState(() => _playlists.remove(name));
    await _storage.savePlaylists(_playlists);
  }

  Future<void> _removeFromPlaylist(String name, Song song) async {
    final list = [...?_playlists[name]]
      ..removeWhere((item) => item.id == song.id);
    setState(() => _playlists[name] = list);
    await _storage.savePlaylists(_playlists);
  }

  Future<void> _importLocalFiles() async {
    final result = await FilePicker.pickFiles(
      type: FileType.custom,
      allowedExtensions: [
        'mp3',
        'm4a',
        'aac',
        'flac',
        'wav',
        'ogg',
        'opus',
      ],
    );
    if (result.isEmpty) return;
    final imported = result.where((file) => file.path != null).map((file) {
      final name = file.name.replaceAll(RegExp(r'\.[^.]+$'), '');
      return Song(
        videoId: 'local-' + file.path.hashCode.toString(),
        name: name,
        artist: 'On this device',
        thumb: '',
        duration: 0,
        localPath: file.path,
      );
    }).toList();
    if (imported.isEmpty) {
      _showMessage('No accessible audio files were selected.');
      return;
    }
    setState(() => _downloads = [...imported, ..._downloads]);
    await _storage.saveDownloads(_downloads);
    _showMessage('Imported ' + imported.length.toString() + ' audio file(s).');
  }

  Future<void> _downloadSong(Song song) async {
    HttpClient? client;
    try {
      final resolved = await ValoApi.resolveStream(song, quality: _quality);
      final url = Uri.parse(resolved['url'].toString());
      client = HttpClient();
      final request = await client.getUrl(url);
      final response = await request.close();
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception('Download returned HTTP ' + response.statusCode.toString());
      }
      final base = await getApplicationDocumentsDirectory();
      final directory = Directory(base.path + '/ValoTune/Downloads');
      await directory.create(recursive: true);
      final safeName = song.name
          .replaceAll(RegExp(r'[^\w\- ]'), '')
          .trim()
          .replaceAll(' ', '_');
      final mimeType = (resolved['mimeType'] ?? '').toString().toLowerCase();
      final extension = mimeType.contains('webm')
          ? 'webm'
          : mimeType.contains('mp4')
              ? 'm4a'
              : 'audio';
      final file = File(directory.path + '/' + safeName + '-' + song.videoId + '.' + extension);
      await response.pipe(file.openWrite());
      final downloaded = song.copyWith(localPath: file.path);
      final updated = [
        downloaded,
        ..._downloads.where((item) => item.videoId != downloaded.videoId),
      ];
      if (mounted) setState(() => _downloads = updated);
      await _storage.saveDownloads(updated);
      _showMessage('Saved for offline playback.');
    } catch (error) {
      _showMessage('Download failed: ' +
          error.toString().replaceFirst('Exception: ', ''));
    } finally {
      client?.close(force: true);
    }
  }

  void _showMessage(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  void _openPlayer(Song song) {
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => NowPlayingPage(
        song: song,
        provider: _provider,
        clientId: _storage.clientId,
        onAddToPlaylist: _addToPlaylist,
        onDownload: _downloadSong,
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      HomePage(
        shelves: _shelves,
        loading: _loading,
        error: _homeError,
        onRetry: () => _reloadHome(),
        onPlay: _playSong,
        onAdd: _addToPlaylist,
        onLike: _toggleLike,
      ),
      SearchPage(
        onPlay: _playSong,
        onAdd: _addToPlaylist,
        onLike: _toggleLike,
      ),
      LibraryPage(
        liked: _liked,
        recent: _recent,
        downloads: _downloads,
        playlists: _playlists,
        onPlay: _playSong,
        onAdd: _addToPlaylist,
        onLike: _toggleLike,
        onCreatePlaylist: _createPlaylist,
        onDeletePlaylist: _deletePlaylist,
        onRemoveFromPlaylist: _removeFromPlaylist,
        onImport: _importLocalFiles,
      ),
      SettingsPage(
        darkMode: widget.darkMode,
        provider: _provider,
        quality: _quality,
        onThemeChanged: (value) async {
          widget.onThemeChanged(value);
          await _storage.setDarkTheme(value);
        },
        onProviderChanged: (value) async {
          setState(() => _provider = value);
          await _storage.setLyricsProvider(value);
        },
        onQualityChanged: (value) async {
          setState(() => _quality = value);
          await _storage.setAudioQuality(value);
        },
        onClearRecent: () async {
          setState(() => _recent = []);
          await _storage.clearRecent();
          _showMessage('Listening history cleared.');
        },
      ),
    ];

    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'ValoTune',
          style: TextStyle(fontWeight: FontWeight.w900, letterSpacing: -0.6),
        ),
        actions: [
          IconButton(
            tooltip: 'Settings',
            onPressed: () => setState(() => _tab = 3),
            icon: const Icon(Icons.tune_rounded),
          ),
        ],
      ),
      body: IndexedStack(index: _tab, children: pages),
      bottomNavigationBar: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          MiniPlayer(onOpen: _openPlayer),
          NavigationBar(
            selectedIndex: _tab,
            onDestinationSelected: (index) => setState(() => _tab = index),
            destinations: const [
              NavigationDestination(
                icon: Icon(Icons.home_outlined),
                selectedIcon: Icon(Icons.home_rounded),
                label: 'Home',
              ),
              NavigationDestination(
                icon: Icon(Icons.search_rounded),
                label: 'Search',
              ),
              NavigationDestination(
                icon: Icon(Icons.library_music_outlined),
                selectedIcon: Icon(Icons.library_music_rounded),
                label: 'Library',
              ),
              NavigationDestination(
                icon: Icon(Icons.settings_outlined),
                selectedIcon: Icon(Icons.settings_rounded),
                label: 'Settings',
              ),
            ],
          ),
        ],
      ),
    );
  }
}

typedef PlayCallback = Future<void> Function(Song song, [List<Song>? queue]);
typedef SongAction = Future<void> Function(Song song);

class Artwork extends StatelessWidget {
  const Artwork({
    super.key,
    required this.url,
    this.size = 54,
    this.radius = 12,
  });

  final String url;
  final double size;
  final double radius;

  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(radius),
        child: SizedBox(
          width: size,
          height: size,
          child: url.isEmpty
              ? _placeholder()
              : Image.network(
                  url,
                  fit: BoxFit.cover,
                  loadingBuilder: (context, child, progress) {
                    if (progress == null) return child;
                    return Container(
                      color: Theme.of(context).colorScheme.surfaceContainer,
                      alignment: Alignment.center,
                      child: const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                    );
                  },
                  errorBuilder: (_, __, ___) => _placeholder(),
                ),
        ),
      );

  Widget _placeholder() => ColoredBox(
        color: const Color(0x332B2540),
        child: Icon(
          Icons.music_note_rounded,
          size: size * 0.42,
          color: const Color(0xFFB9A2FF),
        ),
      );
}

class HomePage extends StatelessWidget {
  const HomePage({
    super.key,
    required this.shelves,
    required this.loading,
    required this.error,
    required this.onRetry,
    required this.onPlay,
    required this.onAdd,
    required this.onLike,
  });

  final List<Map<String, dynamic>> shelves;
  final bool loading;
  final String? error;
  final Future<void> Function() onRetry;
  final PlayCallback onPlay;
  final SongAction onAdd;
  final SongAction onLike;

  @override
  Widget build(BuildContext context) {
    if (loading) return const Center(child: CircularProgressIndicator());
    if (error != null) return _ErrorState(message: error!, onRetry: onRetry);
    if (shelves.isEmpty) {
      return const _EmptyState(
        icon: Icons.library_music_outlined,
        title: 'Nothing to show yet',
        message: 'No music collections are available right now.',
      );
    }
    return RefreshIndicator(
      onRefresh: onRetry,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(18, 8, 18, 24),
        children: [
          Text(
            'YOUR MUSIC,\nYOUR MOMENT.',
            style: Theme.of(context).textTheme.headlineLarge?.copyWith(
                  fontWeight: FontWeight.w900,
                  height: 1.0,
                  letterSpacing: -1.4,
                ),
          ),
          const SizedBox(height: 10),
          Text(
            'A listening space that moves with you.',
            style: TextStyle(
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 26),
          for (final shelf in shelves) ...[
            Row(
              children: [
                Expanded(
                  child: Text(
                    (shelf['title'] ?? 'Made for you').toString(),
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.w800,
                        ),
                  ),
                ),
                Text(
                  'EXPLORE',
                  style: Theme.of(context).textTheme.labelSmall?.copyWith(
                        letterSpacing: 1.2,
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            SizedBox(
              height: 214,
              child: Builder(builder: (context) {
                final songs = (shelf['songs'] as List? ?? [])
                    .whereType<Map<String, dynamic>>()
                    .map(Song.fromJson)
                    .toList();
                if (songs.isEmpty) {
                  return const Center(child: Text('No tracks in this collection'));
                }
                return ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: songs.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 14),
                  itemBuilder: (context, index) {
                    final song = songs[index];
                    return SizedBox(
                      width: 146,
                      child: InkWell(
                        borderRadius: BorderRadius.circular(16),
                        onTap: () => onPlay(song, songs),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Artwork(url: song.thumb, size: 146, radius: 16),
                            const SizedBox(height: 9),
                            Text(
                              song.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              song.artist,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 12,
                                color: Theme.of(context)
                                    .colorScheme
                                    .onSurfaceVariant,
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                );
              }),
            ),
            const SizedBox(height: 26),
          ],
        ],
      ),
    );
  }
}

class SearchPage extends StatefulWidget {
  const SearchPage({
    super.key,
    required this.onPlay,
    required this.onAdd,
    required this.onLike,
  });

  final PlayCallback onPlay;
  final SongAction onAdd;
  final SongAction onLike;

  @override
  State<SearchPage> createState() => _SearchPageState();
}

class _SearchPageState extends State<SearchPage> {
  final _controller = TextEditingController();
  List<Song> _songs = [];
  bool _busy = false;
  String? _error;

  Future<void> _search() async {
    final query = _controller.text.trim();
    if (query.isEmpty || _busy) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final result = await ValoApi.search(query);
      if (mounted) setState(() => _songs = result);
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(18, 12, 18, 18),
        child: Column(
          children: [
            TextField(
              controller: _controller,
              textInputAction: TextInputAction.search,
              onSubmitted: (_) => _search(),
              decoration: InputDecoration(
                hintText: 'Songs, artists, moods…',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: IconButton(
                  tooltip: 'Search',
                  onPressed: _search,
                  icon: const Icon(Icons.arrow_forward_rounded),
                ),
                filled: true,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(22),
                  borderSide: BorderSide.none,
                ),
              ),
            ),
            if (_busy) const LinearProgressIndicator(minHeight: 2),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.all(12),
                child: Text(
                  _error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ),
            Expanded(
              child: _busy && _songs.isEmpty
                  ? const Center(child: CircularProgressIndicator())
                  : _songs.isEmpty
                      ? const _EmptyState(
                          icon: Icons.search_rounded,
                          title: 'Find your next track',
                          message: 'Search by song, artist or mood.',
                        )
                      : ListView.builder(
                          itemCount: _songs.length,
                          itemBuilder: (context, index) => SongRow(
                            song: _songs[index],
                            onTap: () => widget.onPlay(_songs[index], _songs),
                            onAdd: () => widget.onAdd(_songs[index]),
                            onLike: () => widget.onLike(_songs[index]),
                          ),
                        ),
            ),
          ],
        ),
      );
}

enum _LibraryFilter { liked, recent, downloads, playlists }

class LibraryPage extends StatefulWidget {
  const LibraryPage({
    super.key,
    required this.liked,
    required this.recent,
    required this.downloads,
    required this.playlists,
    required this.onPlay,
    required this.onAdd,
    required this.onLike,
    required this.onCreatePlaylist,
    required this.onDeletePlaylist,
    required this.onRemoveFromPlaylist,
    required this.onImport,
  });

  final List<Song> liked;
  final List<Song> recent;
  final List<Song> downloads;
  final Map<String, List<Song>> playlists;
  final PlayCallback onPlay;
  final SongAction onAdd;
  final SongAction onLike;
  final VoidCallback onCreatePlaylist;
  final ValueChanged<String> onDeletePlaylist;
  final Future<void> Function(String, Song) onRemoveFromPlaylist;
  final VoidCallback onImport;

  @override
  State<LibraryPage> createState() => _LibraryPageState();
}

class _LibraryPageState extends State<LibraryPage> {
  _LibraryFilter _filter = _LibraryFilter.liked;
  String? _selectedPlaylist;

  @override
  Widget build(BuildContext context) {
    final selectedSongs = switch (_filter) {
      _LibraryFilter.liked => widget.liked,
      _LibraryFilter.recent => widget.recent,
      _LibraryFilter.downloads => widget.downloads,
      _LibraryFilter.playlists => _selectedPlaylist == null
          ? <Song>[]
          : widget.playlists[_selectedPlaylist] ?? <Song>[],
    };
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Your library',
                  style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                        fontWeight: FontWeight.w900,
                      )),
              const SizedBox(height: 14),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: SegmentedButton<_LibraryFilter>(
                  segments: const [
                    ButtonSegment(value: _LibraryFilter.liked, label: Text('Liked')),
                    ButtonSegment(value: _LibraryFilter.recent, label: Text('Recent')),
                    ButtonSegment(value: _LibraryFilter.downloads, label: Text('Offline')),
                    ButtonSegment(value: _LibraryFilter.playlists, label: Text('Playlists')),
                  ],
                  selected: {_filter},
                  showSelectedIcon: false,
                  onSelectionChanged: (value) {
                    setState(() {
                      _filter = value.first;
                      _selectedPlaylist = null;
                    });
                  },
                ),
              ),
              if (_filter == _LibraryFilter.playlists) ...[
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: _selectedPlaylist,
                        isExpanded: true,
                        decoration: const InputDecoration(
                          labelText: 'Choose playlist',
                          border: OutlineInputBorder(),
                        ),
                        items: widget.playlists.keys
                            .map((name) => DropdownMenuItem(
                                  value: name,
                                  child: Text(name),
                                ))
                            .toList(),
                        onChanged: (value) =>
                            setState(() => _selectedPlaylist = value),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Create playlist',
                      onPressed: widget.onCreatePlaylist,
                      icon: const Icon(Icons.add_circle_outline_rounded),
                    ),
                    if (_selectedPlaylist != null)
                      IconButton(
                        tooltip: 'Delete playlist',
                        onPressed: () {
                          widget.onDeletePlaylist(_selectedPlaylist!);
                          setState(() => _selectedPlaylist = null);
                        },
                        icon: const Icon(Icons.delete_outline_rounded),
                      ),
                  ],
                ),
              ],
              if (_filter == _LibraryFilter.downloads)
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: widget.onImport,
                    icon: const Icon(Icons.folder_open_rounded),
                    label: const Text('Import audio from device'),
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: _filter == _LibraryFilter.playlists &&
                  widget.playlists.isEmpty
              ? _EmptyState(
                  icon: Icons.queue_music_rounded,
                  title: 'No playlists yet',
                  message: 'Create a playlist and add songs from Search or Player.',
                  action: FilledButton.icon(
                    onPressed: widget.onCreatePlaylist,
                    icon: const Icon(Icons.add_rounded),
                    label: const Text('Create playlist'),
                  ),
                )
              : selectedSongs.isEmpty
                  ? const _EmptyState(
                      icon: Icons.music_off_rounded,
                      title: 'No songs here yet',
                      message: 'Songs you save or play will appear here.',
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.only(bottom: 18),
                      itemCount: selectedSongs.length,
                      itemBuilder: (context, index) {
                        final song = selectedSongs[index];
                        return SongRow(
                          song: song,
                          onTap: () => widget.onPlay(song, selectedSongs),
                          onAdd: () => widget.onAdd(song),
                          onLike: () => widget.onLike(song),
                          extraAction: _filter == _LibraryFilter.playlists
                              ? IconButton(
                                  tooltip: 'Remove from playlist',
                                  onPressed: () => widget.onRemoveFromPlaylist(
                                      _selectedPlaylist!, song),
                                  icon: const Icon(Icons.remove_circle_outline),
                                )
                              : null,
                        );
                      },
                    ),
        ),
      ],
    );
  }
}

class SettingsPage extends StatelessWidget {
  const SettingsPage({
    super.key,
    required this.darkMode,
    required this.provider,
    required this.quality,
    required this.onThemeChanged,
    required this.onProviderChanged,
    required this.onQualityChanged,
    required this.onClearRecent,
  });

  final bool darkMode;
  final String provider;
  final String quality;
  final ValueChanged<bool> onThemeChanged;
  final ValueChanged<String> onProviderChanged;
  final ValueChanged<String> onQualityChanged;
  final VoidCallback onClearRecent;

  @override
  Widget build(BuildContext context) => ListView(
        padding: const EdgeInsets.fromLTRB(18, 10, 18, 30),
        children: [
          Text(
            'Settings',
            style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                  fontWeight: FontWeight.w900,
                ),
          ),
          const SizedBox(height: 8),
          Text(
            'Personalise how ValoTune looks and plays music.',
            style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
          ),
          const SizedBox(height: 20),
          _SettingsSection(
            title: 'Appearance',
            children: [
              SwitchListTile(
                secondary: const Icon(Icons.dark_mode_outlined),
                title: const Text('Dark theme'),
                subtitle: const Text('Use ValoTune dark surfaces'),
                value: darkMode,
                onChanged: onThemeChanged,
              ),
            ],
          ),
          _SettingsSection(
            title: 'Lyrics',
            children: [
              RadioListTile<String>(
                value: 'zarz',
                groupValue: provider,
                onChanged: (value) {
                  if (value != null) onProviderChanged(value);
                },
                title: const Text('Zarz'),
                subtitle: const Text('Default synced lyrics provider'),
              ),
              RadioListTile<String>(
                value: 'liriqo',
                groupValue: provider,
                onChanged: (value) {
                  if (value != null) onProviderChanged(value);
                },
                title: const Text('LiriQo'),
                subtitle: const Text('Alternative lyrics provider'),
              ),
            ],
          ),
          _SettingsSection(
            title: 'Audio',
            children: [
              RadioListTile<String>(
                value: 'best',
                groupValue: quality,
                onChanged: (value) {
                  if (value != null) onQualityChanged(value);
                },
                title: const Text('Best available quality'),
              ),
              RadioListTile<String>(
                value: 'data',
                groupValue: quality,
                onChanged: (value) {
                  if (value != null) onQualityChanged(value);
                },
                title: const Text('Data saver'),
              ),
              const ListTile(
                leading: Icon(Icons.headphones_rounded),
                title: Text('Playback engine'),
                subtitle: Text('Android audio via ExoPlayer (Media3)'),
              ),
            ],
          ),
          _SettingsSection(
            title: 'Library',
            children: [
              ListTile(
                leading: const Icon(Icons.history_rounded),
                title: const Text('Clear listening history'),
                subtitle: const Text('Removes recently played songs on this device'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: onClearRecent,
              ),
            ],
          ),
          const SizedBox(height: 18),
          Text(
            'ValoTune · Flutter edition',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.labelMedium,
          ),
          Text(
            'Audio playback uses just_audio on Android Media3 ExoPlayer.',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      );
}

class _SettingsSection extends StatelessWidget {
  const _SettingsSection({required this.title, required this.children});

  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Card(
        margin: const EdgeInsets.only(bottom: 14),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 4),
              child: Text(
                title.toUpperCase(),
                style: Theme.of(context).textTheme.labelMedium?.copyWith(
                      letterSpacing: 1.3,
                      fontWeight: FontWeight.w800,
                      color: Theme.of(context).colorScheme.primary,
                    ),
              ),
            ),
            ...children,
          ],
        ),
      );
}

class SongRow extends StatelessWidget {
  const SongRow({
    super.key,
    required this.song,
    required this.onTap,
    required this.onAdd,
    required this.onLike,
    this.extraAction,
  });

  final Song song;
  final VoidCallback onTap;
  final VoidCallback onAdd;
  final VoidCallback onLike;
  final Widget? extraAction;

  @override
  Widget build(BuildContext context) => ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 3),
        onTap: onTap,
        leading: Artwork(url: song.thumb, size: 52),
        title: Text(
          song.name,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        subtitle: Text(song.artist,
            maxLines: 1, overflow: TextOverflow.ellipsis),
        trailing: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (extraAction != null) extraAction!,
            PopupMenuButton<String>(
              tooltip: 'Song actions',
              onSelected: (value) {
                if (value == 'playlist') onAdd();
                if (value == 'like') onLike();
              },
              itemBuilder: (_) => const [
                PopupMenuItem(
                  value: 'playlist',
                  child: ListTile(
                    leading: Icon(Icons.playlist_add_rounded),
                    title: Text('Add to playlist'),
                  ),
                ),
                PopupMenuItem(
                  value: 'like',
                  child: ListTile(
                    leading: Icon(Icons.favorite_border_rounded),
                    title: Text('Like / unlike'),
                  ),
                ),
              ],
            ),
          ],
        ),
      );
}

class MiniPlayer extends StatelessWidget {
  const MiniPlayer({super.key, required this.onOpen});

  final ValueChanged<Song> onOpen;

  @override
  Widget build(BuildContext context) => StreamBuilder<MediaItem?>(
        stream: audioHandler.mediaItem,
        initialData: audioHandler.mediaItem.value,
        builder: (context, itemSnapshot) {
          final item = itemSnapshot.data;
          if (item == null) return const SizedBox.shrink();
          final song = _songFromMediaItem(item);
          return Material(
            color: Theme.of(context).colorScheme.surfaceContainerHigh,
            child: InkWell(
              onTap: () => onOpen(song),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 8, 8),
                child: Row(
                  children: [
                    Artwork(url: song.thumb, size: 44, radius: 9),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(song.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontWeight: FontWeight.w700)),
                          Text(song.artist,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: Theme.of(context).textTheme.bodySmall),
                        ],
                      ),
                    ),
                    StreamBuilder<PlaybackState>(
                      stream: audioHandler.playbackState,
                      initialData: audioHandler.playbackState.value,
                      builder: (context, snapshot) {
                        final state = snapshot.data;
                        final loading = state?.processingState ==
                                AudioProcessingState.loading ||
                            state?.processingState ==
                                AudioProcessingState.buffering;
                        return IconButton(
                          tooltip: state?.playing == true ? 'Pause' : 'Play',
                          onPressed: loading
                              ? null
                              : () => state?.playing == true
                                  ? audioHandler.pause()
                                  : audioHandler.play(),
                          icon: loading
                              ? const SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                )
                              : Icon(state?.playing == true
                                  ? Icons.pause_rounded
                                  : Icons.play_arrow_rounded),
                        );
                      },
                    ),
                    IconButton(
                      tooltip: 'Next',
                      onPressed: audioHandler.skipToNext,
                      icon: const Icon(Icons.skip_next_rounded),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      );
}

class NowPlayingPage extends StatefulWidget {
  const NowPlayingPage({
    super.key,
    required this.song,
    required this.provider,
    required this.clientId,
    required this.onAddToPlaylist,
    required this.onDownload,
  });

  final Song song;
  final String provider;
  final String clientId;
  final SongAction onAddToPlaylist;
  final SongAction onDownload;

  @override
  State<NowPlayingPage> createState() => _NowPlayingPageState();
}

class _NowPlayingPageState extends State<NowPlayingPage> {
  String? _lyricsText;
  List<_LyricLine> _lyricLines = [];
  String? _lyricsError;
  String? _lyricsSongId;
  bool _lyricsBusy = false;
  bool _showQueue = false;

  Future<void> _loadLyrics(Song song) async {
    setState(() {
      _lyricsBusy = true;
      _lyricsError = null;
      _lyricsText = null;
      _lyricsSongId = song.id;
    });
    try {
      final data = await ValoApi.lyrics(
        song,
        provider: widget.provider,
        clientId: widget.clientId,
      );
      final raw = (data['syncedLyrics'] ??
              data['lyrics'] ??
              data['plainLyrics'] ??
              data['lrc'] ??
              '')
          .toString();
      if (raw.trim().isEmpty) throw Exception('No lyrics were returned.');
      _lyricTextToLines(raw);
      if (mounted) setState(() => _lyricsText = raw);
    } catch (error) {
      if (mounted) setState(() => _lyricsError = error.toString());
    } finally {
      if (mounted) setState(() => _lyricsBusy = false);
    }
  }

  void _lyricTextToLines(String text) {
    final pattern = RegExp(r'\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]');
    final lines = <_LyricLine>[];
    for (final line in text.split('\n')) {
      final match = pattern.firstMatch(line);
      if (match == null) continue;
      final minutes = int.tryParse(match.group(1) ?? '') ?? 0;
      final seconds = int.tryParse(match.group(2) ?? '') ?? 0;
      final fraction = (match.group(3) ?? '0').padRight(3, '0');
      final millis = int.tryParse(fraction) ?? 0;
      final content = line.substring(match.end).trim();
      if (content.isNotEmpty) {
        lines.add(_LyricLine(
          Duration(minutes: minutes, seconds: seconds, milliseconds: millis),
          content,
        ));
      }
    }
    _lyricLines = lines;
  }

  int _activeLyric(Duration position) {
    var active = -1;
    for (var i = 0; i < _lyricLines.length; i++) {
      if (_lyricLines[i].time <= position) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('Now playing'),
          actions: [
            PopupMenuButton<int>(
              tooltip: 'Sleep timer',
              icon: const Icon(Icons.bedtime_outlined),
              onSelected: (minutes) => audioHandler.setSleepTimer(
                minutes == 0 ? null : Duration(minutes: minutes),
              ),
              itemBuilder: (_) => const [
                PopupMenuItem(value: 0, child: Text('Turn off timer')),
                PopupMenuItem(value: 15, child: Text('15 minutes')),
                PopupMenuItem(value: 30, child: Text('30 minutes')),
                PopupMenuItem(value: 45, child: Text('45 minutes')),
                PopupMenuItem(value: 60, child: Text('60 minutes')),
              ],
            ),
            IconButton(
              tooltip: 'Show queue',
              onPressed: () => setState(() => _showQueue = !_showQueue),
              icon: const Icon(Icons.queue_music_rounded),
            ),
          ],
        ),
        body: StreamBuilder<MediaItem?>(
          stream: audioHandler.mediaItem,
          initialData: audioHandler.mediaItem.value,
          builder: (context, itemSnapshot) {
            final item = itemSnapshot.data;
            final song = item == null ? widget.song : _songFromMediaItem(item);
            final title = item?.title ?? song.name;
            final artist = item?.artist ?? song.artist;
            final artwork = item?.artUri?.toString() ?? song.thumb;
            final lyricsMatchCurrent = _lyricsSongId == song.id;
            return ListView(
              padding: const EdgeInsets.fromLTRB(22, 8, 22, 32),
              children: [
                const SizedBox(height: 10),
                Center(child: Artwork(url: artwork, size: 300, radius: 26)),
                const SizedBox(height: 24),
                Text(
                  title,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                        fontWeight: FontWeight.w900,
                        letterSpacing: -0.5,
                      ),
                ),
                const SizedBox(height: 5),
                Text(
                  artist,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 18),
                StreamBuilder<PlaybackState>(
                  stream: audioHandler.playbackState,
                  initialData: audioHandler.playbackState.value,
                  builder: (context, stateSnapshot) {
                    final state = stateSnapshot.data;
                    final duration = item?.duration ?? Duration.zero;
                    final position = state?.updatePosition ?? Duration.zero;
                    final max = duration.inMilliseconds > 0
                        ? duration.inMilliseconds.toDouble()
                        : 1.0;
                    final current = position.inMilliseconds
                        .clamp(0, max.toInt())
                        .toDouble();
                    final loading = state?.processingState ==
                            AudioProcessingState.loading ||
                        state?.processingState == AudioProcessingState.buffering;
                    return Column(
                      children: [
                        Slider(
                          value: current,
                          max: max,
                          onChanged: duration == Duration.zero
                              ? null
                              : (value) => audioHandler.seek(
                                    Duration(milliseconds: value.round()),
                                  ),
                        ),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(_formatDuration(position)),
                            Text(_formatDuration(duration)),
                          ],
                        ),
                        const SizedBox(height: 8),
                        if (state?.errorMessage != null)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 10),
                            child: Text(
                              state!.errorMessage!,
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                  color: Theme.of(context).colorScheme.error),
                            ),
                          ),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            IconButton(
                              tooltip: 'Previous',
                              iconSize: 34,
                              onPressed: audioHandler.skipToPrevious,
                              icon: const Icon(Icons.skip_previous_rounded),
                            ),
                            const SizedBox(width: 20),
                            FilledButton(
                              style: FilledButton.styleFrom(
                                minimumSize: const Size(68, 68),
                                shape: const CircleBorder(),
                              ),
                              onPressed: loading
                                  ? null
                                  : () => state?.playing == true
                                      ? audioHandler.pause()
                                      : audioHandler.play(),
                              child: loading
                                  ? const SizedBox(
                                      width: 24,
                                      height: 24,
                                      child: CircularProgressIndicator(
                                          strokeWidth: 2),
                                    )
                                  : Icon(
                                      state?.playing == true
                                          ? Icons.pause_rounded
                                          : Icons.play_arrow_rounded,
                                      size: 36,
                                    ),
                            ),
                            const SizedBox(width: 20),
                            IconButton(
                              tooltip: 'Next',
                              iconSize: 34,
                              onPressed: audioHandler.skipToNext,
                              icon: const Icon(Icons.skip_next_rounded),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            IconButton(
                              tooltip: 'Shuffle',
                              onPressed: () => audioHandler.setShuffleEnabled(
                                state?.shuffleMode != AudioServiceShuffleMode.all,
                              ),
                              color: state?.shuffleMode == AudioServiceShuffleMode.all
                                  ? Theme.of(context).colorScheme.primary
                                  : null,
                              icon: const Icon(Icons.shuffle_rounded),
                            ),
                            IconButton(
                              tooltip: 'Repeat mode',
                              onPressed: audioHandler.cycleRepeatMode,
                              color: state?.repeatMode != AudioServiceRepeatMode.none
                                  ? Theme.of(context).colorScheme.primary
                                  : null,
                              icon: Icon(
                                state?.repeatMode == AudioServiceRepeatMode.one
                                    ? Icons.repeat_one_rounded
                                    : Icons.repeat_rounded,
                              ),
                            ),
                          ],
                        ),
                      ],
                    );
                  },
                ),
                const SizedBox(height: 14),
                Wrap(
                  alignment: WrapAlignment.center,
                  spacing: 8,
                  children: [
                    OutlinedButton.icon(
                      onPressed: () => widget.onAddToPlaylist(song),
                      icon: const Icon(Icons.playlist_add_rounded),
                      label: const Text('Add to playlist'),
                    ),
                    OutlinedButton.icon(
                      onPressed: song.isLocal ? null : () => widget.onDownload(song),
                      icon: const Icon(Icons.download_rounded),
                      label: const Text('Download'),
                    ),
                  ],
                ),
                if (_showQueue) ...[
                  const SizedBox(height: 22),
                  Text('Up next', style: Theme.of(context).textTheme.titleLarge),
                  StreamBuilder<List<MediaItem>>(
                    stream: audioHandler.queue,
                    initialData: audioHandler.queue.value,
                    builder: (context, snapshot) {
                      final items = snapshot.data ?? const <MediaItem>[];
                      return Column(
                        children: [
                          for (var i = 0; i < items.length; i++)
                            ListTile(
                              leading: Text((i + 1).toString()),
                              title: Text(items[i].title),
                              subtitle: Text(items[i].artist ?? ''),
                              onTap: () => audioHandler.skipToQueueIndex(i),
                            ),
                        ],
                      );
                    },
                  ),
                ],
                const SizedBox(height: 28),
                Row(
                  children: [
                    Expanded(
                      child: Text('Lyrics',
                          style: Theme.of(context).textTheme.titleLarge),
                    ),
                    TextButton.icon(
                      onPressed: _lyricsBusy ? null : () => _loadLyrics(song),
                      icon: const Icon(Icons.sync_rounded),
                      label: const Text('Load lyrics'),
                    ),
                  ],
                ),
                if (!lyricsMatchCurrent)
                  Text(
                    'Load lyrics for the currently playing track.',
                    style: TextStyle(
                        color: Theme.of(context).colorScheme.onSurfaceVariant),
                  )
                else if (_lyricsBusy)
                  const Center(child: CircularProgressIndicator())
                else if (_lyricsError != null)
                  Text(_lyricsError!,
                      style: TextStyle(color: Theme.of(context).colorScheme.error))
                else if (_lyricsText == null)
                  Text(
                    'Load lyrics from ' +
                        (widget.provider == 'liriqo' ? 'LiriQo' : 'Zarz') +
                        '.',
                    style: TextStyle(
                        color: Theme.of(context).colorScheme.onSurfaceVariant),
                  )
                else if (_lyricLines.isEmpty)
                  SelectableText(_lyricsText!,
                      style: const TextStyle(height: 1.7, fontSize: 16))
                else
                  StreamBuilder<PlaybackState>(
                    stream: audioHandler.playbackState,
                    initialData: audioHandler.playbackState.value,
                    builder: (context, snapshot) {
                      final active =
                          _activeLyric(snapshot.data?.updatePosition ?? Duration.zero);
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          for (var i = 0; i < _lyricLines.length; i++)
                            AnimatedDefaultTextStyle(
                              duration: const Duration(milliseconds: 180),
                              style: TextStyle(
                                height: 1.6,
                                fontSize: i == active ? 19 : 16,
                                fontWeight: i == active
                                    ? FontWeight.w800
                                    : FontWeight.w500,
                                color: i == active
                                    ? Theme.of(context).colorScheme.primary
                                    : Theme.of(context).colorScheme.onSurfaceVariant,
                              ),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(vertical: 5),
                                child: Text(_lyricLines[i].text),
                              ),
                            ),
                        ],
                      );
                    },
                  ),
              ],
            );
          },
        ),
      );
}

class _LyricLine {
  const _LyricLine(this.time, this.text);
  final Duration time;
  final String text;
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({
    required this.icon,
    required this.title,
    required this.message,
    this.action,
  });

  final IconData icon;
  final String title;
  final String message;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon,
                  size: 44,
                  color: Theme.of(context).colorScheme.onSurfaceVariant),
              const SizedBox(height: 14),
              Text(title,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 8),
              Text(
                message,
                textAlign: TextAlign.center,
                style: TextStyle(
                    color: Theme.of(context).colorScheme.onSurfaceVariant),
              ),
              if (action != null) ...[
                const SizedBox(height: 16),
                action!,
              ],
            ],
          ),
        ),
      );
}

class _ErrorState extends StatelessWidget {
  const _ErrorState({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => _EmptyState(
        icon: Icons.cloud_off_rounded,
        title: 'Could not load music',
        message: message,
        action: FilledButton.icon(
          onPressed: () => onRetry(),
          icon: const Icon(Icons.refresh_rounded),
          label: const Text('Retry'),
        ),
      );
}

Song _songFromMediaItem(MediaItem item) {
  try {
    final raw = item.extras?['song'];
    if (raw is String) return Song.fromJson(jsonDecode(raw) as Map<String, dynamic>);
  } catch (_) {}
  return Song(
    videoId: item.id,
    name: item.title,
    artist: item.artist ?? 'Unknown artist',
    thumb: item.artUri?.toString() ?? '',
  );
}

String _formatDuration(Duration value) {
  final minutes = value.inMinutes;
  final seconds = value.inSeconds.remainder(60).toString().padLeft(2, '0');
  return minutes.toString() + ':' + seconds;
}
