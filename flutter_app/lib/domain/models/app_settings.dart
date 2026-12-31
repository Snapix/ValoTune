import 'package:material_ui/material_ui.dart';

/// Complete settings model covering every ValoTune feature,
/// playback quality & prefetch controls, ambient bloom glow, and 3D lyrics stage options.
class AppSettings {
  const AppSettings({
    this.theme = 'dark',
    this.contrast = 'standard',
    this.accent = 'theme',
    this.fontFamily = 'Inter',
    this.volume = 70,
    this.audioQuality = 'high',
    this.prefetchNext = true,
    this.autoplay = true,
    this.compactPlayer = false,
    this.playerControls = 'material',
    this.defaultPlayerView = 'player',
    this.dynamicPlayerColors = true,
    this.reduceMotion = false,
    this.ambientBackground = true,
    this.ambientGlowStrength = 100,
    this.showHomeShelves = true,
    this.showGenres = true,
    this.showRecentlyPlayed = true,
    this.showArtworkInLists = true,
    this.stopOnTaskRemoved = false,
    this.androidAutoLyrics = true,
    this.lyricsProvider = 'auto',
    this.sleepTimer = 'off',
    this.skipUnavailable = true,
    this.keyboardShortcuts = true,
    this.lyricsAutoScroll = true,
    this.lyricsWordSync = true,
    this.lyricsBlurEnabled = true,
    this.lyricsSyncOffset = 0,
    this.lyricsFontSize = 'medium',
    this.lyricsAlignment = 'left',
    this.saveListeningHistory = true,
    this.saveSearchHistory = true,
    this.keepScreenAwake = false,
    this.amoledBlack = false,
    this.highContrast = false,
    this.resumeQueue = true,
    this.buddyEnabled = true,
    this.valoOrbVisible = true,
    this.valoWakeMode = 'both',
    this.valoWakeChime = true,
    this.valoVoiceReply = false,
    this.valoListenTimeout = 10,
    this.valoLanguage = 'en-US',
    this.apiBaseUrl = 'https://valotune.vercel.app',
    // Clean 3D lyrics defaults
    this.kl3dZoom = 100,
    this.kl3dPerspective = 780,
    this.kl3dDepthSpacing = 1150,
    this.kl3dSpread = 100,
    this.kl3dTilt = 100,
    this.kl3dCameraSpeed = 100,
    this.kl3dGlowIntensity = 65,
    this.kl3dWordScale = 100,
    this.kl3dColorMode = 'dynamic',
    this.kl3dBgStyle = 'oled',
    this.kl3dArtWash = false,
    this.kl3dBgDots = true,
    this.kl3dParticles = false,
    this.kl3dDockAutoHide = false,
    this.kl3dSpaceMode = 'hollow',
  });

  final String theme; // dark | light | system
  final String contrast; // standard | medium | high
  final String accent; // 'theme' (material-theme.zip blue) or '#RRGGBB'
  final String fontFamily; // Inter | DM Sans | Plus Jakarta Sans | Outfit | Lora
  final double volume; // 0..100
  final String audioQuality; // high | balanced | saver
  final bool prefetchNext;
  final bool autoplay;
  final bool compactPlayer;
  final String playerControls; // kept for legacy backup compatibility
  final String defaultPlayerView; // player | lyrics | lyrics3d
  final bool dynamicPlayerColors;
  final bool reduceMotion;
  final bool ambientBackground;
  final double ambientGlowStrength; // 0..160 (%)
  final bool showHomeShelves;
  final bool showGenres;
  final bool showRecentlyPlayed;
  final bool showArtworkInLists;
  final bool stopOnTaskRemoved;
  final bool androidAutoLyrics;
  final String lyricsProvider;
  final String sleepTimer; // off | 15 | 30 | 60 | end
  final bool skipUnavailable;
  final bool keyboardShortcuts;
  final bool lyricsAutoScroll;
  final bool lyricsWordSync;
  final bool lyricsBlurEnabled;
  final int lyricsSyncOffset; // -5000..5000 ms
  final String lyricsFontSize; // small | medium | large
  final String lyricsAlignment; // left | center
  final bool saveListeningHistory;
  final bool saveSearchHistory;
  final bool keepScreenAwake;
  final bool amoledBlack;
  final bool highContrast;
  final bool resumeQueue;
  final bool buddyEnabled;
  final bool valoOrbVisible;
  final String valoWakeMode; // legacy backup field
  final bool valoWakeChime; // legacy backup field
  final bool valoVoiceReply; // legacy backup field
  final int valoListenTimeout; // legacy backup field
  final String valoLanguage; // legacy backup field
  final String apiBaseUrl;

  final double kl3dZoom;
  final double kl3dPerspective;
  final double kl3dDepthSpacing;
  final double kl3dSpread;
  final double kl3dTilt;
  final double kl3dCameraSpeed;
  final double kl3dGlowIntensity;
  final double kl3dWordScale;
  final String kl3dColorMode;
  final String kl3dBgStyle;
  final bool kl3dArtWash;
  final bool kl3dBgDots;
  final bool kl3dParticles;
  final bool kl3dDockAutoHide;
  final String kl3dSpaceMode; // hollow | board

  static const List<String> fontOptions = [
    'Inter',
    'DM Sans',
    'Plus Jakarta Sans',
    'Outfit',
    'Lora',
  ];

  static const List<String> accentSwatches = [
    'theme', // Material Theme zip primary (#415F91 / #AAC7FF)
    '#8b5cf6',
    '#ec4899',
    '#22d3ee',
    '#34d399',
    '#f59e0b',
    '#f43f5e',
  ];

  static const List<(String id, String label)> audioQualityOptions = [
    ('high', 'High quality (best Opus / M4A)'),
    ('balanced', 'Balanced (~128 kbps, fast start)'),
    ('saver', 'Data saver (instant on slow networks)'),
  ];

  static const List<(String id, String label)> lyricsProviders = [
    ('auto', 'Fastest word-by-word (All)'),
    ('lrclib', 'LRCLIB'),
    ('lrcmux', 'LrcMux (word sync)'),
    ('lrcred', 'lrc.red (TTML word sync)'),
    ('binimum', 'Binimum (TTML word sync)'),
    ('betterlyrics', 'BetterLyrics (TTML word sync)'),
    ('unison', 'Unison (community synced)'),
    ('simpmusic', 'SimpMusic (video ID)'),
    ('kugou', 'KuGou (LRC)'),
    ('lyricsdb', 'LyricsDB'),
    ('zarz', 'Zarz-LRC (word sync)'),
    ('liriqo', 'LiriQo (karaoke)'),
    ('ytmusic', 'YouTube Music'),
  ];

  Color? get accentColorOverride {
    if (accent == 'theme' || accent.toLowerCase() == '#a3a3a3') return null;
    final clean = accent.replaceFirst('#', '');
    if (clean.length != 6) return null;
    final val = int.tryParse(clean, radix: 16);
    if (val == null) return null;
    return Color(0xFF000000 | val);
  }

  String get effectiveContrast => highContrast ? 'high' : contrast;
  double get glowFactor => (ambientGlowStrength / 100.0).clamp(0.0, 1.6);

  ThemeMode get themeMode => switch (theme) {
        'light' => ThemeMode.light,
        'system' => ThemeMode.system,
        _ => ThemeMode.dark,
      };

  AppSettings copyWith({
    String? theme,
    String? contrast,
    String? accent,
    String? fontFamily,
    double? volume,
    String? audioQuality,
    bool? prefetchNext,
    bool? autoplay,
    bool? compactPlayer,
    String? playerControls,
    String? defaultPlayerView,
    bool? dynamicPlayerColors,
    bool? reduceMotion,
    bool? ambientBackground,
    double? ambientGlowStrength,
    bool? showHomeShelves,
    bool? showGenres,
    bool? showRecentlyPlayed,
    bool? showArtworkInLists,
    bool? stopOnTaskRemoved,
    bool? androidAutoLyrics,
    String? lyricsProvider,
    String? sleepTimer,
    bool? skipUnavailable,
    bool? keyboardShortcuts,
    bool? lyricsAutoScroll,
    bool? lyricsWordSync,
    bool? lyricsBlurEnabled,
    int? lyricsSyncOffset,
    String? lyricsFontSize,
    String? lyricsAlignment,
    bool? saveListeningHistory,
    bool? saveSearchHistory,
    bool? keepScreenAwake,
    bool? amoledBlack,
    bool? highContrast,
    bool? resumeQueue,
    bool? buddyEnabled,
    bool? valoOrbVisible,
    String? valoWakeMode,
    bool? valoWakeChime,
    bool? valoVoiceReply,
    int? valoListenTimeout,
    String? valoLanguage,
    String? apiBaseUrl,
    double? kl3dZoom,
    double? kl3dPerspective,
    double? kl3dDepthSpacing,
    double? kl3dSpread,
    double? kl3dTilt,
    double? kl3dCameraSpeed,
    double? kl3dGlowIntensity,
    double? kl3dWordScale,
    String? kl3dColorMode,
    String? kl3dBgStyle,
    bool? kl3dArtWash,
    bool? kl3dBgDots,
    bool? kl3dParticles,
    bool? kl3dDockAutoHide,
    String? kl3dSpaceMode,
  }) =>
      AppSettings(
        theme: theme ?? this.theme,
        contrast: contrast ?? this.contrast,
        accent: accent ?? this.accent,
        fontFamily: fontFamily ?? this.fontFamily,
        volume: (volume ?? this.volume).clamp(0, 100),
        audioQuality: audioQuality ?? this.audioQuality,
        prefetchNext: prefetchNext ?? this.prefetchNext,
        autoplay: autoplay ?? this.autoplay,
        compactPlayer: compactPlayer ?? this.compactPlayer,
        playerControls: playerControls ?? this.playerControls,
        defaultPlayerView: defaultPlayerView ?? this.defaultPlayerView,
        dynamicPlayerColors: dynamicPlayerColors ?? this.dynamicPlayerColors,
        reduceMotion: reduceMotion ?? this.reduceMotion,
        ambientBackground: ambientBackground ?? this.ambientBackground,
        ambientGlowStrength: (ambientGlowStrength ?? this.ambientGlowStrength).clamp(0, 160),
        showHomeShelves: showHomeShelves ?? this.showHomeShelves,
        showGenres: showGenres ?? this.showGenres,
        showRecentlyPlayed: showRecentlyPlayed ?? this.showRecentlyPlayed,
        showArtworkInLists: showArtworkInLists ?? this.showArtworkInLists,
        stopOnTaskRemoved: stopOnTaskRemoved ?? this.stopOnTaskRemoved,
        androidAutoLyrics: androidAutoLyrics ?? this.androidAutoLyrics,
        lyricsProvider: lyricsProvider ?? this.lyricsProvider,
        sleepTimer: sleepTimer ?? this.sleepTimer,
        skipUnavailable: skipUnavailable ?? this.skipUnavailable,
        keyboardShortcuts: keyboardShortcuts ?? this.keyboardShortcuts,
        lyricsAutoScroll: lyricsAutoScroll ?? this.lyricsAutoScroll,
        lyricsWordSync: lyricsWordSync ?? this.lyricsWordSync,
        lyricsBlurEnabled: lyricsBlurEnabled ?? this.lyricsBlurEnabled,
        lyricsSyncOffset: (lyricsSyncOffset ?? this.lyricsSyncOffset).clamp(-5000, 5000),
        lyricsFontSize: lyricsFontSize ?? this.lyricsFontSize,
        lyricsAlignment: lyricsAlignment ?? this.lyricsAlignment,
        saveListeningHistory: saveListeningHistory ?? this.saveListeningHistory,
        saveSearchHistory: saveSearchHistory ?? this.saveSearchHistory,
        keepScreenAwake: keepScreenAwake ?? this.keepScreenAwake,
        amoledBlack: amoledBlack ?? this.amoledBlack,
        highContrast: highContrast ?? this.highContrast,
        resumeQueue: resumeQueue ?? this.resumeQueue,
        buddyEnabled: buddyEnabled ?? this.buddyEnabled,
        valoOrbVisible: valoOrbVisible ?? this.valoOrbVisible,
        valoWakeMode: valoWakeMode ?? this.valoWakeMode,
        valoWakeChime: valoWakeChime ?? this.valoWakeChime,
        valoVoiceReply: valoVoiceReply ?? this.valoVoiceReply,
        valoListenTimeout: (valoListenTimeout ?? this.valoListenTimeout).clamp(4, 30),
        valoLanguage: valoLanguage ?? this.valoLanguage,
        apiBaseUrl: (apiBaseUrl ?? this.apiBaseUrl).trim(),
        kl3dZoom: (kl3dZoom ?? this.kl3dZoom).clamp(60, 160),
        kl3dPerspective: (kl3dPerspective ?? this.kl3dPerspective).clamp(420, 1400),
        kl3dDepthSpacing: (kl3dDepthSpacing ?? this.kl3dDepthSpacing).clamp(650, 1800),
        kl3dSpread: (kl3dSpread ?? this.kl3dSpread).clamp(50, 160),
        kl3dTilt: (kl3dTilt ?? this.kl3dTilt).clamp(0, 180),
        kl3dCameraSpeed: (kl3dCameraSpeed ?? this.kl3dCameraSpeed).clamp(50, 180),
        kl3dGlowIntensity: (kl3dGlowIntensity ?? this.kl3dGlowIntensity).clamp(0, 180),
        kl3dWordScale: (kl3dWordScale ?? this.kl3dWordScale).clamp(65, 145),
        kl3dColorMode: kl3dColorMode ?? this.kl3dColorMode,
        kl3dBgStyle: kl3dBgStyle ?? this.kl3dBgStyle,
        kl3dArtWash: kl3dArtWash ?? this.kl3dArtWash,
        kl3dBgDots: kl3dBgDots ?? this.kl3dBgDots,
        kl3dParticles: kl3dParticles ?? this.kl3dParticles,
        kl3dDockAutoHide: kl3dDockAutoHide ?? this.kl3dDockAutoHide,
        kl3dSpaceMode: kl3dSpaceMode ?? this.kl3dSpaceMode,
      );

  Map<String, dynamic> toJson() => {
        'theme': theme,
        'contrast': contrast,
        'accent': accent,
        'fontFamily': fontFamily,
        'volume': volume,
        'audioQuality': audioQuality,
        'prefetchNext': prefetchNext,
        'autoplay': autoplay,
        'compactPlayer': compactPlayer,
        'playerControls': playerControls,
        'defaultPlayerView': defaultPlayerView,
        'dynamicPlayerColors': dynamicPlayerColors,
        'reduceMotion': reduceMotion,
        'ambientBackground': ambientBackground,
        'ambientGlowStrength': ambientGlowStrength,
        'showHomeShelves': showHomeShelves,
        'showGenres': showGenres,
        'showRecentlyPlayed': showRecentlyPlayed,
        'showArtworkInLists': showArtworkInLists,
        'stopOnTaskRemoved': stopOnTaskRemoved,
        'androidAutoLyrics': androidAutoLyrics,
        'lyricsProvider': lyricsProvider,
        'sleepTimer': sleepTimer,
        'skipUnavailable': skipUnavailable,
        'keyboardShortcuts': keyboardShortcuts,
        'lyricsAutoScroll': lyricsAutoScroll,
        'lyricsWordSync': lyricsWordSync,
        'lyricsBlurEnabled': lyricsBlurEnabled,
        'lyricsSyncOffset': lyricsSyncOffset,
        'lyricsFontSize': lyricsFontSize,
        'lyricsAlignment': lyricsAlignment,
        'saveListeningHistory': saveListeningHistory,
        'saveSearchHistory': saveSearchHistory,
        'keepScreenAwake': keepScreenAwake,
        'amoledBlack': amoledBlack,
        'highContrast': highContrast,
        'resumeQueue': resumeQueue,
        'buddyEnabled': buddyEnabled,
        'valoOrbVisible': valoOrbVisible,
        'valoWakeMode': valoWakeMode,
        'valoWakeChime': valoWakeChime,
        'valoVoiceReply': valoVoiceReply,
        'valoListenTimeout': valoListenTimeout,
        'valoLanguage': valoLanguage,
        'apiBaseUrl': apiBaseUrl,
        'kl3dZoom': kl3dZoom,
        'kl3dPerspective': kl3dPerspective,
        'kl3dDepthSpacing': kl3dDepthSpacing,
        'kl3dSpread': kl3dSpread,
        'kl3dTilt': kl3dTilt,
        'kl3dCameraSpeed': kl3dCameraSpeed,
        'kl3dGlowIntensity': kl3dGlowIntensity,
        'kl3dWordScale': kl3dWordScale,
        'kl3dColorMode': kl3dColorMode,
        'kl3dBgStyle': kl3dBgStyle,
        'kl3dArtWash': kl3dArtWash,
        'kl3dBgDots': kl3dBgDots,
        'kl3dParticles': kl3dParticles,
        'kl3dDockAutoHide': kl3dDockAutoHide,
        'kl3dSpaceMode': kl3dSpaceMode,
      };

  factory AppSettings.fromJson(Map<String, dynamic> json) {
    bool b(String k, bool d) => json[k] is bool ? json[k] as bool : d;
    double n(String k, double d) => json[k] is num ? (json[k] as num).toDouble() : d;
    String s(String k, String d) => json[k] is String ? json[k] as String : d;
    return const AppSettings().copyWith(
      theme: const {'dark', 'light', 'system'}.contains(json['theme']) ? json['theme'] as String : 'dark',
      contrast: const {'standard', 'medium', 'high'}.contains(json['contrast']) ? json['contrast'] as String : 'standard',
      accent: s('accent', 'theme'),
      fontFamily: fontOptions.contains(json['fontFamily']) ? json['fontFamily'] as String : 'Inter',
      volume: n('volume', 70),
      audioQuality: const {'high', 'balanced', 'saver'}.contains(json['audioQuality']) ? json['audioQuality'] as String : 'high',
      prefetchNext: b('prefetchNext', true),
      autoplay: b('autoplay', true),
      compactPlayer: b('compactPlayer', false),
      playerControls: const {'sling', 'material'}.contains(json['playerControls']) ? 'material' : 'material',
      defaultPlayerView: const {'player', 'lyrics', 'lyrics3d'}.contains(json['defaultPlayerView']) ? json['defaultPlayerView'] as String : 'player',
      dynamicPlayerColors: b('dynamicPlayerColors', true),
      reduceMotion: b('reduceMotion', false),
      ambientBackground: b('ambientBackground', true),
      ambientGlowStrength: n('ambientGlowStrength', 100),
      showHomeShelves: b('showHomeShelves', true),
      showGenres: b('showGenres', true),
      showRecentlyPlayed: b('showRecentlyPlayed', true),
      showArtworkInLists: b('showArtworkInLists', true),
      stopOnTaskRemoved: b('stopOnTaskRemoved', false),
      androidAutoLyrics: b('androidAutoLyrics', true),
      lyricsProvider: s('lyricsProvider', 'auto'),
      sleepTimer: const {'off', '15', '30', '60', 'end'}.contains(json['sleepTimer']) ? json['sleepTimer'] as String : 'off',
      skipUnavailable: b('skipUnavailable', true),
      keyboardShortcuts: b('keyboardShortcuts', true),
      lyricsAutoScroll: b('lyricsAutoScroll', true),
      lyricsWordSync: b('lyricsWordSync', true),
      lyricsBlurEnabled: b('lyricsBlurEnabled', true),
      lyricsSyncOffset: n('lyricsSyncOffset', 0).round(),
      lyricsFontSize: const {'small', 'medium', 'large'}.contains(json['lyricsFontSize']) ? json['lyricsFontSize'] as String : 'medium',
      lyricsAlignment: const {'left', 'center'}.contains(json['lyricsAlignment']) ? json['lyricsAlignment'] as String : 'left',
      saveListeningHistory: b('saveListeningHistory', true),
      saveSearchHistory: b('saveSearchHistory', true),
      keepScreenAwake: b('keepScreenAwake', false),
      amoledBlack: b('amoledBlack', false),
      highContrast: b('highContrast', false),
      resumeQueue: b('resumeQueue', true),
      buddyEnabled: b('buddyEnabled', true),
      valoOrbVisible: b('valoOrbVisible', true),
      valoWakeMode: s('valoWakeMode', 'both'),
      valoWakeChime: b('valoWakeChime', true),
      valoVoiceReply: b('valoVoiceReply', false),
      valoListenTimeout: n('valoListenTimeout', 10).round(),
      valoLanguage: s('valoLanguage', 'en-US'),
      apiBaseUrl: s('apiBaseUrl', 'https://valotune.vercel.app'),
      kl3dZoom: n('kl3dZoom', 100),
      kl3dPerspective: n('kl3dPerspective', 780),
      kl3dDepthSpacing: n('kl3dDepthSpacing', 1150),
      kl3dSpread: n('kl3dSpread', 100),
      kl3dTilt: n('kl3dTilt', 100),
      kl3dCameraSpeed: n('kl3dCameraSpeed', 100),
      kl3dGlowIntensity: n('kl3dGlowIntensity', 65),
      kl3dWordScale: n('kl3dWordScale', 100),
      kl3dColorMode: s('kl3dColorMode', 'dynamic'),
      kl3dBgStyle: s('kl3dBgStyle', 'oled'),
      kl3dArtWash: b('kl3dArtWash', false),
      kl3dBgDots: b('kl3dBgDots', true),
      kl3dParticles: b('kl3dParticles', false),
      kl3dDockAutoHide: b('kl3dDockAutoHide', false),
      kl3dSpaceMode: s('kl3dSpaceMode', 'hollow'),
    );
  }
}
