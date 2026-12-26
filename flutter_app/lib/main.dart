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
import 'ui/tv/tv_mode.dart';
import 'ui/tv/tv_shell.dart';
import 'ui/view_models/app_view_model.dart';
import 'ui/view_models/player_view_model.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // On Linux, libmpv 0.42+'s embedded libluajit-5.1 crashes inside Flutter's
  // process (lua/stats & lua/console threads). Linux uses the native WebKitGTK
  // YouTube IFrame backend with an out-of-process mpv IPC fallback instead.
  if (kIsWeb || !Platform.isLinux) {
    MediaKit.ensureInitialized();
  }

  final storage = await StorageService.create();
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

  runApp(
    MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: appVm),
        ChangeNotifierProvider.value(value: playerVm),
      ],
      child: const ValoTuneApp(),
    ),
  );
}

class ValoTuneApp extends StatelessWidget {
  const ValoTuneApp({super.key});

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final settings = appVm.settings;
    // Simpler, crisp modern typography (Inter default, selectable in Settings)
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
      themeAnimationDuration: const Duration(milliseconds: 340),
      themeAnimationCurve: Curves.easeOutCubic,
      theme: lightTheme,
      darkTheme: darkTheme,
      home: TvMode.isTv ? const TvShell() : const AppShell(),
    );
  }
}
