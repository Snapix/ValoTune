import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:media_kit/media_kit.dart';
import 'package:provider/provider.dart';

import 'data/services/audio_stream_service.dart';
import 'data/services/background_audio_handler.dart';
import 'data/services/lyrics_service.dart';
import 'data/services/music_api_service.dart';
import 'data/services/storage_service.dart';
import 'ui/app_shell.dart';
import 'ui/core/theme/theme.dart';
import 'ui/core/theme/util.dart';
import 'ui/features/splash/splash_screen.dart';
import 'ui/tv/tv_mode.dart';
import 'ui/tv/tv_shell.dart';
import 'ui/view_models/app_view_model.dart';
import 'ui/view_models/player_view_model.dart';

void _logStartupError(Object error, StackTrace stack) {
  debugPrint('ValoTune startup/runtime error: $error\n$stack');
  if (kIsWeb) return;
  try {
    final file = File('${Directory.systemTemp.path}/valotune-error.log');
    file.writeAsStringSync(
      '[${DateTime.now().toIso8601String()}] $error\n$stack\n\n',
      mode: FileMode.append,
      flush: true,
    );
  } catch (_) {}
}

Future<void> main() async {
  runZonedGuarded(() {
    WidgetsFlutterBinding.ensureInitialized();
    FlutterError.onError = (details) {
      FlutterError.presentError(details);
      _logStartupError(details.exception, details.stack ?? StackTrace.current);
    };
    PlatformDispatcher.instance.onError = (error, stack) {
      _logStartupError(error, stack);
      return true;
    };

    // Launch immediately into the animated obsidian splash screen so Windows/Linux/Android
    // render a crisp first frame right away (never stuck invisible on startup!).
    runApp(const _ValoTuneBootstrap());
  }, _logStartupError);
}

class _ValoTuneBootstrap extends StatefulWidget {
  const _ValoTuneBootstrap();

  @override
  State<_ValoTuneBootstrap> createState() => _ValoTuneBootstrapState();
}

class _ValoTuneBootstrapState extends State<_ValoTuneBootstrap> {
  AppViewModel? _appVm;
  PlayerViewModel? _playerVm;
  bool _ready = false;
  bool _reduceMotion = false;

  @override
  void initState() {
    super.initState();
    unawaited(_boot());
  }

  Future<void> _boot() async {
    final minSplash = Future<void>.delayed(const Duration(milliseconds: 950));
    try {
      // On Linux, libmpv 0.42+'s embedded libluajit-5.1 crashes inside Flutter's process.
      // Linux uses WebKitGTK YouTube IFrame API + out-of-process mpv IPC fallback.
      if (kIsWeb || !Platform.isLinux) {
        try {
          MediaKit.ensureInitialized();
        } catch (e, st) {
          _logStartupError(e, st);
        }
      }

      final storage = await StorageService.create();
      _reduceMotion = storage.loadSettings().reduceMotion;
      await TvMode.detect();
      final musicApi = MusicApiService();
      final lyricsService = LyricsService(storage: storage);
      final streamService = AudioStreamService();
      final audioHandler = await ValoTuneAudioHandler.maybeInit();

      final appVm = AppViewModel(
        storage: storage,
        musicApi: musicApi,
        lyricsService: lyricsService,
      );
      final playerVm = PlayerViewModel(
        storage: storage,
        streamService: streamService,
        audioHandler: audioHandler,
        onSongPlayed: appVm.recordPlayed,
        onMessage: appVm.toast,
      );
      appVm.attachPlayer(playerVm);

      if (!_reduceMotion) {
        await minSplash;
      }

      if (!mounted) {
        playerVm.dispose();
        appVm.dispose();
        return;
      }

      setState(() {
        _appVm = appVm;
        _playerVm = playerVm;
        _ready = true;
      });
    } catch (e, st) {
      _logStartupError(e, st);
    }
  }

  @override
  void dispose() {
    _playerVm?.dispose();
    _appVm?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_ready || _appVm == null || _playerVm == null) {
      return MaterialApp(
        title: 'ValoTune',
        debugShowCheckedModeBanner: false,
        theme: ThemeData.dark(useMaterial3: true),
        home: Scaffold(
          backgroundColor: const Color(0xFF07090F),
          body: SplashScreen(reduceMotion: _reduceMotion),
        ),
      );
    }

    return MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: _appVm!),
        ChangeNotifierProvider.value(value: _playerVm!),
      ],
      child: const ValoTuneApp(),
    );
  }
}

class ValoTuneApp extends StatelessWidget {
  const ValoTuneApp({super.key});

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final settings = appVm.settings;
    final textTheme = createTextTheme(context, settings.fontFamily, settings.fontFamily);
    final materialTheme = MaterialTheme(textTheme);

    final lightTheme = materialTheme.resolve(
      brightness: Brightness.light,
      contrast: settings.effectiveContrast,
      accentOverride: settings.accentColorOverride,
    );
    final darkTheme = materialTheme.resolve(
      brightness: Brightness.dark,
      contrast: settings.effectiveContrast,
      amoled: settings.amoledBlack,
      accentOverride: settings.accentColorOverride,
    );

    return MaterialApp(
      title: 'ValoTune',
      debugShowCheckedModeBanner: false,
      themeMode: settings.themeMode,
      themeAnimationDuration: Duration(milliseconds: settings.reduceMotion ? 0 : 340),
      themeAnimationCurve: Curves.easeOutCubic,
      theme: lightTheme,
      darkTheme: darkTheme,
      home: AnimatedSwitcher(
        duration: Duration(milliseconds: settings.reduceMotion ? 0 : 480),
        child: TvMode.isTv ? const TvShell() : const AppShell(),
      ),
    );
  }
}
