import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../domain/models/app_settings.dart';
import '../../domain/models/lyrics.dart';
import '../view_models/app_view_model.dart';
import 'tv_components.dart';

/// Google TV Two-Pane Settings Screen:
/// - Left pane: containerless TvListItem categories (← enters TV Nav Drawer)
/// - Right pane: TvWideButton / TvListItem rows with non-focusable trailing widgets
///   so zero nested-button D-pad traps occur.
/// - Includes full About Linktree for ValoTune · Made By Snappy / Girish.
class TvSettingsScreen extends StatefulWidget {
  const TvSettingsScreen({
    super.key,
    required this.primaryFocusNode,
    required this.onRequestNavFocus,
  });

  final FocusNode primaryFocusNode;
  final VoidCallback onRequestNavFocus;

  @override
  State<TvSettingsScreen> createState() => _TvSettingsScreenState();
}

class _TvSettingsScreenState extends State<TvSettingsScreen> {
  String _category = 'appearance';

  static const _categories = [
    ('appearance', 'Appearance', 'Font, theme & contrast', Icons.palette_outlined),
    ('playback', 'Playback', 'Background audio & timer', Icons.tune_rounded),
    ('lyrics', 'Lyrics', 'Word sync, offset & 3D', Icons.lyrics_outlined),
    ('player', 'Player', 'Palette & default view', Icons.play_circle_outline_rounded),
    ('home', 'Home & Data', 'Shelves, motion & history', Icons.home_outlined),
    ('assistant', 'Valo Assistant', 'Orb & voice preferences', Icons.auto_awesome_outlined),
    ('about', 'About', 'Made By Snappy · Girish', Icons.info_outline_rounded),
  ];

  bool _goNav() {
    widget.onRequestNavFocus();
    return true;
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final settings = appVm.settings;
    final scheme = Theme.of(context).colorScheme;

    return Padding(
      padding: const EdgeInsets.fromLTRB(32, 24, 32, 24),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Left pane: categories
          SizedBox(
            width: 280,
            child: FocusTraversalGroup(
              policy: ReadingOrderTraversalPolicy(),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'PREFERENCES',
                    style: TextStyle(
                      color: scheme.primary,
                      fontSize: 11.5,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.5,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'Settings',
                    style: TextStyle(
                      color: scheme.onSurface,
                      fontSize: 28,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 20),
                  Expanded(
                    child: ListView.separated(
                      itemCount: _categories.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 4),
                      itemBuilder: (context, i) {
                        final cat = _categories[i];
                        return TvListItem(
                          focusNode: i == 0 ? widget.primaryFocusNode : null,
                          title: cat.$2,
                          subtitle: cat.$3,
                          leadingIcon: cat.$4,
                          selected: _category == cat.$1,
                          onLeft: _goNav,
                          onPressed: () => setState(() => _category = cat.$1),
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
          ),

          const SizedBox(width: 28),
          Container(width: 1, color: scheme.outlineVariant.withValues(alpha: 0.2)),
          const SizedBox(width: 28),

          // Right pane: details
          Expanded(
            child: FocusTraversalGroup(
              policy: ReadingOrderTraversalPolicy(),
              child: ListView(
                padding: const EdgeInsets.only(bottom: 48),
                children: _buildCategoryContent(context, appVm, settings, scheme),
              ),
            ),
          ),
        ],
      ),
    );
  }

  List<Widget> _buildCategoryContent(
    BuildContext context,
    AppViewModel appVm,
    AppSettings settings,
    ColorScheme scheme,
  ) {
    Widget header(String title, String subtitle) => Padding(
          padding: const EdgeInsets.only(bottom: 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: TextStyle(color: scheme.onSurface, fontSize: 24, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 4),
              Text(
                subtitle,
                style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 14),
              ),
            ],
          ),
        );

    Widget toggleRow(String title, String subtitle, bool value, ValueChanged<bool> onChanged) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: TvListItem(
            title: title,
            subtitle: subtitle,
            trailing: IgnorePointer(
              child: Switch(value: value, onChanged: (_) {}),
            ),
            onPressed: () => onChanged(!value),
          ),
        );

    Widget chipRow(String label, List<(String, String)> options, String current, ValueChanged<String> onSelect) =>
        Padding(
          padding: const EdgeInsets.only(bottom: 18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(bottom: 10, left: 4),
                child: Text(
                  label,
                  style: TextStyle(color: scheme.onSurface, fontSize: 15, fontWeight: FontWeight.w700),
                ),
              ),
              Wrap(
                spacing: 12,
                runSpacing: 10,
                children: options
                    .map(
                      (o) => TvOutlinedButton(
                        label: o.$2,
                        icon: current == o.$1 ? Icons.check_rounded : null,
                        selected: current == o.$1,
                        onPressed: () => onSelect(o.$1),
                      ),
                    )
                    .toList(),
              ),
            ],
          ),
        );

    switch (_category) {
      case 'appearance':
        return [
          header('Appearance', 'Personalize ValoTune for your TV screen.'),
          chipRow(
            'Theme mode',
            const [('dark', 'Dark'), ('light', 'Light'), ('system', 'System')],
            settings.theme,
            (v) => appVm.updateSettings(settings.copyWith(theme: v)),
          ),
          chipRow(
            'Contrast level',
            const [('standard', 'Standard'), ('medium', 'Medium'), ('high', 'High')],
            settings.contrast,
            (v) => appVm.updateSettings(settings.copyWith(contrast: v)),
          ),
          chipRow(
            'App font',
            AppSettings.fontOptions.map((f) => (f, f)).toList(),
            settings.fontFamily,
            (v) => appVm.updateSettings(settings.copyWith(fontFamily: v)),
          ),
          chipRow(
            'Accent color',
            const [
              ('theme', 'Material blue'),
              ('#8b5cf6', 'Violet'),
              ('#ec4899', 'Pink'),
              ('#22d3ee', 'Cyan'),
              ('#34d399', 'Emerald'),
              ('#f59e0b', 'Amber'),
              ('#f43f5e', 'Rose'),
            ],
            settings.accent,
            (v) => appVm.updateSettings(settings.copyWith(accent: v)),
          ),
          toggleRow(
            'AMOLED pitch black',
            'Use pure black surfaces for OLED TVs.',
            settings.amoledBlack,
            (v) => appVm.updateSettings(settings.copyWith(amoledBlack: v)),
          ),
          toggleRow(
            'Ambient backdrop glow',
            'Subtle breathing glow behind the TV interface.',
            settings.ambientBackground,
            (v) => appVm.updateSettings(settings.copyWith(ambientBackground: v)),
          ),
        ];

      case 'playback':
        return [
          header('Playback', 'Control continuous listening, timers, and background audio.'),
          toggleRow(
            'Autoplay next track',
            'Automatically keep music playing from the queue.',
            settings.autoplay,
            (v) => appVm.updateSettings(settings.copyWith(autoplay: v)),
          ),
          toggleRow(
            'Resume queue on launch',
            'Remember your last song and playback position.',
            settings.resumeQueue,
            (v) => appVm.updateSettings(settings.copyWith(resumeQueue: v)),
          ),
          toggleRow(
            'Skip unavailable tracks',
            'Move straight to the next song when a stream fails.',
            settings.skipUnavailable,
            (v) => appVm.updateSettings(settings.copyWith(skipUnavailable: v)),
          ),
          toggleRow(
            'Stop audio when app is closed',
            'When off, audio continues playing in the background.',
            settings.stopOnTaskRemoved,
            (v) => appVm.updateSettings(settings.copyWith(stopOnTaskRemoved: v)),
          ),
          chipRow(
            'Sleep timer',
            const [
              ('off', 'Off'),
              ('15', '15 min'),
              ('30', '30 min'),
              ('60', '60 min'),
              ('end', 'End of track'),
            ],
            settings.sleepTimer,
            (v) => appVm.updateSettings(settings.copyWith(sleepTimer: v)),
          ),
        ];

      case 'lyrics':
        return [
          header('Lyrics & 3D stage', 'Tune word-by-word karaoke timing and 3D presets.'),
          chipRow(
            'Lyrics provider',
            AppSettings.lyricsProviders.take(7).toList(),
            settings.lyricsProvider,
            (v) => appVm.updateSettings(settings.copyWith(lyricsProvider: v)),
          ),
          toggleRow(
            'Word-by-word sync',
            'Highlight and sweep each word in real time.',
            settings.lyricsWordSync,
            (v) => appVm.updateSettings(settings.copyWith(lyricsWordSync: v)),
          ),
          toggleRow(
            'Distant-line blur',
            'Keep focus sharp on the active lyric line.',
            settings.lyricsBlurEnabled,
            (v) => appVm.updateSettings(settings.copyWith(lyricsBlurEnabled: v)),
          ),
          toggleRow(
            'Auto-scroll lyrics',
            'Keep the current lyric centered automatically.',
            settings.lyricsAutoScroll,
            (v) => appVm.updateSettings(settings.copyWith(lyricsAutoScroll: v)),
          ),
          chipRow(
            'Lyrics size',
            const [('small', 'Small'), ('medium', 'Medium'), ('large', 'Large')],
            settings.lyricsFontSize,
            (v) => appVm.updateSettings(settings.copyWith(lyricsFontSize: v)),
          ),
          chipRow(
            'Lyrics alignment',
            const [('left', 'Left'), ('center', 'Center')],
            settings.lyricsAlignment,
            (v) => appVm.updateSettings(settings.copyWith(lyricsAlignment: v)),
          ),
          Padding(
            padding: const EdgeInsets.only(bottom: 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Sync offset: ${settings.lyricsSyncOffset >= 0 ? '+' : ''}${settings.lyricsSyncOffset} ms',
                  style: TextStyle(color: scheme.onSurface, fontSize: 15, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: [
                    TvOutlinedButton(
                      label: '-250 ms',
                      onPressed: () => appVm.updateSettings(
                        settings.copyWith(lyricsSyncOffset: settings.lyricsSyncOffset - 250),
                      ),
                    ),
                    TvOutlinedButton(
                      label: '-50 ms',
                      onPressed: () => appVm.updateSettings(
                        settings.copyWith(lyricsSyncOffset: settings.lyricsSyncOffset - 50),
                      ),
                    ),
                    TvOutlinedButton(
                      label: 'Reset',
                      onPressed: () => appVm.updateSettings(settings.copyWith(lyricsSyncOffset: 0)),
                    ),
                    TvOutlinedButton(
                      label: '+50 ms',
                      onPressed: () => appVm.updateSettings(
                        settings.copyWith(lyricsSyncOffset: settings.lyricsSyncOffset + 50),
                      ),
                    ),
                    TvOutlinedButton(
                      label: '+250 ms',
                      onPressed: () => appVm.updateSettings(
                        settings.copyWith(lyricsSyncOffset: settings.lyricsSyncOffset + 250),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Text(
              'Immersive 3D presets',
              style: TextStyle(color: scheme.onSurface, fontSize: 15, fontWeight: FontWeight.w700),
            ),
          ),
          Wrap(
            spacing: 12,
            runSpacing: 10,
            children: kImmersivePresets
                .map(
                  (preset) => TvOutlinedButton(
                    label: preset.label,
                    onPressed: () {
                      appVm.applyImmersivePreset(preset);
                      appVm.toast('Applied "${preset.label}" 3D preset.');
                    },
                  ),
                )
                .toList(),
          ),
          const SizedBox(height: 14),
          toggleRow(
            '3D background dot grid',
            'Show subtle radial dot texture on pitch-black stage.',
            settings.kl3dBgDots,
            (v) => appVm.updateSettings(settings.copyWith(kl3dBgDots: v)),
          ),
          toggleRow(
            '3D starfield & bokeh dust',
            'Floating space particles reacting to 3D camera flight.',
            settings.kl3dParticles,
            (v) => appVm.updateSettings(settings.copyWith(kl3dParticles: v)),
          ),
          const SizedBox(height: 8),
          TvWideButton(
            title: 'Clear lyrics cache',
            subtitle: 'Re-fetch fresh word-by-word lyrics on next play',
            icon: Icons.cleaning_services_rounded,
            onPressed: () async {
              await appVm.storage.clearLyricsCache();
              appVm.toast('Lyrics cache cleared.');
            },
          ),
        ];

      case 'player':
        return [
          header('Player', 'Customize your Now Playing experience.'),
          chipRow(
            'Default view',
            const [('player', 'Now Playing'), ('lyrics', 'Lyrics'), ('lyrics3d', '3D stage')],
            settings.defaultPlayerView,
            (v) => appVm.updateSettings(settings.copyWith(defaultPlayerView: v)),
          ),
          chipRow(
            'Audio quality',
            const [('high', 'High'), ('balanced', 'Balanced'), ('saver', 'Data saver')],
            settings.audioQuality,
            (v) => appVm.updateSettings(settings.copyWith(audioQuality: v)),
          ),
          toggleRow(
            'Instant next-track prefetch',
            'Pre-resolve upcoming songs in the background.',
            settings.prefetchNext,
            (v) => appVm.updateSettings(settings.copyWith(prefetchNext: v)),
          ),
          toggleRow(
            'Dynamic album colors',
            'Match player accents to the active album cover.',
            settings.dynamicPlayerColors,
            (v) => appVm.updateSettings(settings.copyWith(dynamicPlayerColors: v)),
          ),
          toggleRow(
            'Compact player layout',
            'Use tighter spacing on smaller screens.',
            settings.compactPlayer,
            (v) => appVm.updateSettings(settings.copyWith(compactPlayer: v)),
          ),
          toggleRow(
            'Keep screen awake',
            'Prevent TV dimming during lyric sessions.',
            settings.keepScreenAwake,
            (v) => appVm.updateSettings(settings.copyWith(keepScreenAwake: v)),
          ),
        ];

      case 'home':
        return [
          header('Home & Data', 'Manage recommendations, motion, and history.'),
          toggleRow(
            'Show curated home shelves',
            'Display personalized 1:1 song rows on Home.',
            settings.showHomeShelves,
            (v) => appVm.updateSettings(settings.copyWith(showHomeShelves: v)),
          ),
          toggleRow(
            'Show moods & genres',
            'Display genre quick-explore cards on Home.',
            settings.showGenres,
            (v) => appVm.updateSettings(settings.copyWith(showGenres: v)),
          ),
          toggleRow(
            'Show recently played',
            'Pin your latest songs near the top of Home.',
            settings.showRecentlyPlayed,
            (v) => appVm.updateSettings(settings.copyWith(showRecentlyPlayed: v)),
          ),
          toggleRow(
            'Reduce motion',
            'Minimize background movement and transitions.',
            settings.reduceMotion,
            (v) => appVm.updateSettings(settings.copyWith(reduceMotion: v)),
          ),
          toggleRow(
            'Save listening history',
            'Record played songs in Recently played.',
            settings.saveListeningHistory,
            (v) => appVm.updateSettings(settings.copyWith(saveListeningHistory: v)),
          ),
          toggleRow(
            'Save search history',
            'Keep recent search pills in Discover.',
            settings.saveSearchHistory,
            (v) => appVm.updateSettings(settings.copyWith(saveSearchHistory: v)),
          ),
          const SizedBox(height: 10),
          TvWideButton(
            title: 'Clear search history',
            subtitle: 'Remove all saved recent queries',
            icon: Icons.history_toggle_off_rounded,
            onPressed: appVm.clearSearchHistory,
          ),
          const SizedBox(height: 10),
          TvWideButton(
            title: 'Reset preferences',
            subtitle: 'Restore default ValoTune settings',
            icon: Icons.restart_alt_rounded,
            onPressed: appVm.resetPreferences,
          ),
        ];

      case 'assistant':
        return [
          header('Valo Assistant', 'Quick remote commands powered locally.'),
          toggleRow(
            'Enable Valo Assistant',
            'Allow launching Valo from the navigation drawer.',
            settings.buddyEnabled,
            (v) => appVm.updateSettings(settings.copyWith(buddyEnabled: v)),
          ),
        ];

      case 'about':
      default:
        return [
          header('About', 'ValoTune for Android TV'),
          Container(
            padding: const EdgeInsets.all(22),
            margin: const EdgeInsets.only(bottom: 18),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerHigh.withValues(alpha: 0.72),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.25)),
            ),
            child: Row(
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(16),
                  child: Image.asset('assets/valotune-icon.png', width: 64, height: 64),
                ),
                const SizedBox(width: 18),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'ValoTune',
                      style: TextStyle(color: scheme.onSurface, fontSize: 24, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Made By Snappy · Girish',
                      style: TextStyle(color: scheme.primary, fontSize: 15, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Connect on socials below',
                      style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 13),
                    ),
                  ],
                ),
              ],
            ),
          ),
          _tvSocialLink(
            appVm,
            title: 'Instagram',
            subtitle: '@snapix_yt',
            url: 'https://www.instagram.com/snapix_yt/',
            icon: Icons.camera_alt_outlined,
            accent: const Color(0xFFE1306C),
          ),
          const SizedBox(height: 12),
          _tvSocialLink(
            appVm,
            title: 'GitHub',
            subtitle: 'github.com/Snapix',
            url: 'https://github.com/Snapix',
            icon: Icons.code_rounded,
            accent: scheme.primary,
          ),
          const SizedBox(height: 12),
          _tvSocialLink(
            appVm,
            title: 'YouTube',
            subtitle: '@snappy4yt',
            url: 'https://www.youtube.com/@snappy4yt',
            icon: Icons.play_circle_outline_rounded,
            accent: const Color(0xFFFF0033),
          ),
        ];
    }
  }

  Widget _tvSocialLink(
    AppViewModel appVm, {
    required String title,
    required String subtitle,
    required String url,
    required IconData icon,
    required Color accent,
  }) =>
      TvWideButton(
        title: title,
        subtitle: subtitle,
        icon: icon,
        accent: accent,
        trailing: const Icon(Icons.open_in_new_rounded, size: 18),
        onPressed: () async {
          try {
            final ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
            if (!ok) throw Exception('no browser');
          } catch (_) {
            await Clipboard.setData(ClipboardData(text: url));
            appVm.toast('Copied $title link.');
          }
        },
      );
}
