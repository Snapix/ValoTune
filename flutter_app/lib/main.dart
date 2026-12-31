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

    // Launch immediately into the cinematic obsidian splash screen so every cold open
    // displays a crisp, animated first frame across Android, TV, Windows, and Linux.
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
  bool _servicesReady = false;
  bool _showSplash = true;
  bool _reduceMotion = false;
  Color _accent = const Color(0xFF7CA9FF);

  @override
  void initState() {
    super.initState();
    unawaited(_boot());
  }

  Future<void> _boot() async {
    final startMs = DateTime.now().millisecondsSinceEpoch;
    try {
      // On Linux, libmpv 0.42+'s embedded libluajit-5.1 crashes inside Flutter's process.
      if (kIsWeb || !Platform.isLinux) {
        try {
          MediaKit.ensureInitialized();
        } catch (e, st) {
          _logStartupError(e, st);
        }
      }

      final storage = await StorageService.create();
      final savedSettings = storage.loadSettings();
      _reduceMotion = savedSettings.reduceMotion;
      if (savedSettings.accentColorOverride != null) {
        _accent = savedSettings.accentColorOverride!;
      }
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

      if (!mounted) {
        playerVm.dispose();
        appVm.dispose();
        return;
      }

      setState(() {
        _appVm = appVm;
        _playerVm = playerVm;
        _servicesReady = true;
      });

      // Brief, clean splash screen on every fresh cold launch.
      final targetMs = _reduceMotion ? 200 : 650;
      final elapsed = DateTime.now().millisecondsSinceEpoch - startMs;
      if (elapsed < targetMs) {
        await Future<void>.delayed(Duration(milliseconds: targetMs - elapsed));
      }
      if (!mounted) return;
      setState(() => _showSplash = false);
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
    if (!_servicesReady || _appVm == null || _playerVm == null) {
      return MaterialApp(
        title: 'ValoTune',
        debugShowCheckedModeBanner: false,
        theme: ThemeData.dark(useMaterial3: true),
        home: Scaffold(
          backgroundColor: const Color(0xFF0A0C10),
          body: SplashScreen(reduceMotion: _reduceMotion, accentColor: _accent),
        ),
      );
    }

    return MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: _appVm!),
        ChangeNotifierProvider.value(value: _playerVm!),
      ],
      child: ValoTuneApp(
        showSplash: _showSplash,
        splashAccent: _accent,
      ),
    );
  }
}

class ValoTuneApp extends StatelessWidget {
  const ValoTuneApp({
    super.key,
    this.showSplash = false,
    this.splashAccent = const Color(0xFF7CA9FF),
  });

  final bool showSplash;
  final Color splashAccent;

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final settings = appVm.settings;
    final textTheme = createTextTheme(context, settings.fontFamily, settings.fontFamily);
    final materialTheme = MaterialTheme(textTheme);

    final artScheme = settings.dynamicPlayerColors ? appVm.playerArtScheme : null;

    var lightTheme = materialTheme.resolve(
      brightness: Brightness.light,
      contrast: settings.effectiveContrast,
      accentOverride: settings.accentColorOverride,
    );
    var darkTheme = materialTheme.resolve(
      brightness: Brightness.dark,
      contrast: settings.effectiveContrast,
      amoled: settings.amoledBlack,
      accentOverride: settings.accentColorOverride,
    );

    if (artScheme != null) {
      if (artScheme.brightness == Brightness.light) {
        lightTheme = lightTheme.copyWith(colorScheme: artScheme);
      } else {
        darkTheme = darkTheme.copyWith(
          colorScheme: settings.amoledBlack
              ? artScheme.copyWith(
                  surface: Colors.black,
                  surfaceContainerLowest: Colors.black,
                )
              : artScheme,
        );
      }
    }

    return MaterialApp(
      title: 'ValoTune',
      debugShowCheckedModeBanner: false,
      themeMode: settings.themeMode,
      themeAnimationDuration: Duration(milliseconds: settings.reduceMotion ? 0 : 280),
      themeAnimationCurve: Curves.easeOutCubic,
      theme: lightTheme,
      darkTheme: darkTheme,
      home: Stack(
        fit: StackFit.expand,
        children: [
          TvMode.isTv ? const TvShell() : const AppShell(),
          IgnorePointer(
            ignoring: !showSplash,
            child: AnimatedSwitcher(
              duration: Duration(milliseconds: settings.reduceMotion ? 0 : 260),
              child: showSplash
                  ? SplashScreen(
                      key: const ValueKey('valotune-splash'),
                      reduceMotion: settings.reduceMotion,
                      accentColor: settings.accentColorOverride ?? splashAccent,
                    )
                  : const SizedBox.shrink(key: ValueKey('valotune-ready')),
            ),
          ),
        ],
      ),
    );
  }
}
