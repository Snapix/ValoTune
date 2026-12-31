import 'dart:convert';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../domain/models/app_settings.dart';
import '../../../domain/models/buddy_command.dart';
import '../../../domain/models/lyrics.dart';
import '../../core/widgets/expressive_motion.dart';
import '../../view_models/app_view_model.dart';
import '../../view_models/player_view_model.dart';

/// ArchiveTune-faithful Material 3 Expressive Settings hub:
/// - `maxWidth: 840`
/// - Decorative `SettingsProfileCard` with ambient organic shapes
/// - 2×2 `SettingsHighlightGrid` with rotating `CookieShape` badges & corner-morph press
/// - `SettingsHubListItem` segmented groups with morphing squircle->circle icons & chevron shift
/// - Staggered `RevealItem` entrance animations
/// - All ValoTune settings categories (Slingshot/slider controls removed per user request)
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key, required this.onOpenPlayerView});

  final ValueChanged<String> onOpenPlayerView;

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  final _searchCtrl = TextEditingController();
  final _apiCtrl = TextEditingController();
  String? _activeCategory;
  String _lyricsTab = 'normal';

  @override
  void dispose() {
    _searchCtrl.dispose();
    _apiCtrl.dispose();
    super.dispose();
  }

  static const _categories = [
    ('appearance', 'Appearance', 'Font, theme, contrast & colours', Icons.palette_outlined),
    ('playback', 'Playback', 'Background audio, queue & timer', Icons.tune_rounded),
    ('lyrics', 'Lyrics', 'Word sync, offset & 3D presets', Icons.lyrics_outlined),
    ('player', 'Player', 'Default view, palette & mini player', Icons.play_circle_outline_rounded),
    ('home', 'Home & Discover', 'Carousels, moods & history', Icons.home_outlined),
    ('accessibility', 'Accessibility', 'Motion, contrast & shortcuts', Icons.accessibility_new_rounded),
    ('privacy', 'Privacy & Data', 'History controls & reset', Icons.shield_outlined),
    ('assistant', 'Assistant', 'Valo preferences & tester', Icons.auto_awesome_outlined),
    ('backup', 'Backup & Sync', 'Export/import ValoTune JSON & API', Icons.sync_rounded),
    ('about', 'About', 'Made By Snappy · Girish & links', Icons.info_outline_rounded),
  ];

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final player = context.read<PlayerViewModel>();
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final animate = !appVm.settings.reduceMotion;
    final query = _searchCtrl.text.trim().toLowerCase();

    final visibleCats = _categories.where((c) {
      if (query.isEmpty) return true;
      return c.$2.toLowerCase().contains(query) || c.$3.toLowerCase().contains(query);
    }).toList();

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 840),
        child: AnimatedSwitcher(
          duration: Duration(milliseconds: animate ? 260 : 0),
          transitionBuilder: (child, anim) => FadeTransition(
            opacity: anim,
            child: SlideTransition(
              position: Tween(begin: const Offset(0.03, 0), end: Offset.zero).animate(anim),
              child: child,
            ),
          ),
          child: _activeCategory != null
              ? _buildCategoryDetail(context, appVm, player, _activeCategory!, scheme, textTheme)
              : ListView(
                  key: const ValueKey('settings-hub'),
                  padding: const EdgeInsets.fromLTRB(16, 20, 16, 128),
                  children: [
                    RevealItem(
                      index: 0,
                      enabled: animate,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 4),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('PREFERENCES', style: textTheme.labelSmall?.copyWith(color: scheme.primary, fontWeight: FontWeight.w800, letterSpacing: 1.4)),
                            Text('Settings', style: textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800)),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),

                    // ArchiveTune SettingsProfileCard with decorative ambient shapes
                    RevealItem(
                      index: 1,
                      enabled: animate,
                      child: _SettingsProfileCard(
                        username: appVm.username.isNotEmpty ? appVm.username : 'Listener',
                        stats: '${appVm.liked.length} liked · ${appVm.playlists.length} playlists · Local-first',
                        onRename: () => _editNameDialog(context, appVm),
                      ),
                    ),
                    const SizedBox(height: 16),

                    RevealItem(
                      index: 2,
                      enabled: animate,
                      child: TextField(
                        controller: _searchCtrl,
                        onChanged: (_) => setState(() {}),
                        decoration: const InputDecoration(
                          hintText: 'Search settings…',
                          prefixIcon: Icon(Icons.search_rounded),
                        ),
                      ),
                    ),
                    const SizedBox(height: 22),

                    // ArchiveTune Essentials 2×2 Highlight Grid
                    if (query.isEmpty) ...[
                      RevealItem(
                        index: 3,
                        enabled: animate,
                        child: Padding(
                          padding: const EdgeInsets.only(left: 6, bottom: 10),
                          child: Text(
                            'Essentials',
                            style: textTheme.titleSmall?.copyWith(
                              color: scheme.primary,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ),
                      RevealItem(
                        index: 4,
                        enabled: animate,
                        child: LayoutBuilder(
                          builder: (context, constraints) {
                            final cols = constraints.maxWidth >= 560 ? 4 : 2;
                            return GridView.count(
                              shrinkWrap: true,
                              physics: const NeverScrollableScrollPhysics(),
                              crossAxisCount: cols,
                              crossAxisSpacing: 10,
                              mainAxisSpacing: 10,
                              childAspectRatio: cols == 4 ? 1.05 : 1.35,
                              children: [
                                _HighlightTile(
                                  title: 'Appearance',
                                  subtitle: 'Theme & colors',
                                  icon: Icons.palette_outlined,
                                  bg: scheme.primaryContainer,
                                  fg: scheme.onPrimaryContainer,
                                  glyphBg: scheme.primary,
                                  glyphFg: scheme.onPrimary,
                                  lobes: 9,
                                  onTap: () => setState(() => _activeCategory = 'appearance'),
                                ),
                                _HighlightTile(
                                  title: 'Playback',
                                  subtitle: 'Queue & timer',
                                  icon: Icons.music_note_rounded,
                                  bg: scheme.tertiaryContainer,
                                  fg: scheme.onTertiaryContainer,
                                  glyphBg: scheme.tertiary,
                                  glyphFg: scheme.onTertiary,
                                  lobes: 4,
                                  onTap: () => setState(() => _activeCategory = 'playback'),
                                ),
                                _HighlightTile(
                                  title: 'Lyrics',
                                  subtitle: 'Sync & 3D stage',
                                  icon: Icons.lyrics_outlined,
                                  bg: scheme.secondaryContainer,
                                  fg: scheme.onSecondaryContainer,
                                  glyphBg: scheme.secondary,
                                  glyphFg: scheme.onSecondary,
                                  lobes: 12,
                                  onTap: () => setState(() => _activeCategory = 'lyrics'),
                                ),
                                _HighlightTile(
                                  title: 'Valo',
                                  subtitle: 'Assistant',
                                  icon: Icons.auto_awesome_rounded,
                                  bg: scheme.surfaceContainerHighest,
                                  fg: scheme.onSurface,
                                  glyphBg: scheme.inverseSurface,
                                  glyphFg: scheme.onInverseSurface,
                                  lobes: 6,
                                  onTap: () => setState(() => _activeCategory = 'assistant'),
                                ),
                              ],
                            );
                          },
                        ),
                      ),
                      const SizedBox(height: 24),
                    ],

                    _sectionLabel(textTheme, scheme, query.isEmpty ? 'Player & Content' : 'Matching categories'),
                    _buildSegmentedGroup(
                      visibleCats.where((c) => query.isNotEmpty || const {'player', 'home', 'accessibility'}.contains(c.$1)).toList(),
                      scheme,
                      animate,
                      5,
                    ),

                    if (query.isEmpty) ...[
                      const SizedBox(height: 22),
                      _sectionLabel(textTheme, scheme, 'Data & Storage'),
                      _buildSegmentedGroup(
                        visibleCats.where((c) => const {'privacy', 'backup', 'about'}.contains(c.$1)).toList(),
                        scheme,
                        animate,
                        8,
                      ),
                    ],
                  ],
                ),
        ),
      ),
    );
  }

  Widget _sectionLabel(TextTheme textTheme, ColorScheme scheme, String label) => Padding(
        padding: const EdgeInsets.only(left: 6, bottom: 10),
        child: Text(
          label,
          style: textTheme.titleSmall?.copyWith(
            color: scheme.primary,
            fontWeight: FontWeight.w800,
          ),
        ),
      );

  Widget _buildSegmentedGroup(
    List<(String, String, String, IconData)> items,
    ColorScheme scheme,
    bool animate,
    int revealBase,
  ) {
    if (items.isEmpty) return const SizedBox.shrink();
    return Column(
      children: List.generate(items.length, (i) {
        final item = items[i];
        return RevealItem(
          index: revealBase + i,
          enabled: animate,
          child: Padding(
            padding: EdgeInsets.only(bottom: i < items.length - 1 ? 3 : 0),
            child: _SegmentedHubRow(
              icon: item.$4,
              title: item.$2,
              subtitle: item.$3,
              isFirst: i == 0,
              isLast: i == items.length - 1,
              accent: scheme.primary,
              onTap: () => setState(() => _activeCategory = item.$1),
            ),
          ),
        );
      }),
    );
  }

  Widget _buildCategoryDetail(
    BuildContext context,
    AppViewModel appVm,
    PlayerViewModel player,
    String id,
    ColorScheme scheme,
    TextTheme textTheme,
  ) {
    final meta = _categories.firstWhere((c) => c.$1 == id);
    final s = appVm.settings;
    void set(AppSettings next) => appVm.updateSettings(next);

    return ListView(
      key: ValueKey('detail-$id'),
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 128),
      children: [
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            onPressed: () => setState(() => _activeCategory = null),
            icon: const Icon(Icons.arrow_back_rounded),
            label: const Text('All settings'),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
          child: Row(
            children: [
              CookieShape(
                size: 52,
                lobes: 9,
                color: scheme.primaryContainer,
                child: Icon(meta.$4, color: scheme.onPrimaryContainer),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(meta.$2, style: textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
                    Text(meta.$3, style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (id == 'appearance') ...[
          _tile(
            'App font',
            'Simple modern sans-serif or classic serif',
            DropdownButton<String>(
              value: AppSettings.fontOptions.contains(s.fontFamily) ? s.fontFamily : 'Inter',
              underline: const SizedBox.shrink(),
              items: AppSettings.fontOptions
                  .map((f) => DropdownMenuItem(value: f, child: Text(f)))
                  .toList(),
              onChanged: (v) { if (v != null) set(s.copyWith(fontFamily: v)); },
            ),
          ),
          _tile(
            'Theme mode',
            'Dark, Light, or follow system',
            DropdownButton<String>(
              value: s.theme,
              underline: const SizedBox.shrink(),
              items: const [
                DropdownMenuItem(value: 'dark', child: Text('Dark')),
                DropdownMenuItem(value: 'light', child: Text('Light')),
                DropdownMenuItem(value: 'system', child: Text('System')),
              ],
              onChanged: (v) { if (v != null) set(s.copyWith(theme: v)); },
            ),
          ),
          _tile(
            'Material contrast',
            'Standard, Medium, and High contrast schemes',
            DropdownButton<String>(
              value: s.contrast,
              underline: const SizedBox.shrink(),
              items: const [
                DropdownMenuItem(value: 'standard', child: Text('Standard')),
                DropdownMenuItem(value: 'medium', child: Text('Medium')),
                DropdownMenuItem(value: 'high', child: Text('High')),
              ],
              onChanged: (v) { if (v != null) set(s.copyWith(contrast: v)); },
            ),
          ),
          _card(
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Accent colour', style: TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                Text('First swatch uses your Material Theme blue (#415F91 / #AAC7FF).', style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: AppSettings.accentSwatches.map((hex) {
                    final selected = s.accent == hex;
                    final color = hex == 'theme'
                        ? const Color(0xff415f91)
                        : Color(0xFF000000 | int.parse(hex.replaceFirst('#', ''), radix: 16));
                    return GestureDetector(
                      onTap: () => set(s.copyWith(accent: hex)),
                      child: AnimatedScale(
                        scale: selected ? 1.12 : 1.0,
                        duration: const Duration(milliseconds: 180),
                        child: Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: color,
                            shape: BoxShape.circle,
                            border: Border.all(color: selected ? scheme.onSurface : Colors.transparent, width: 3),
                          ),
                          child: selected ? const Icon(Icons.check_rounded, color: Colors.white, size: 20) : null,
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ],
            ),
          ),
          _switch('Ambient background', 'Living 3-orb tonal bloom behind app shell', s.ambientBackground, (v) => set(s.copyWith(ambientBackground: v))),
          _tile(
            'Ambient glow strength',
            '${s.ambientGlowStrength.round()}% · controls orb & artwork backdrop intensity',
            SizedBox(
              width: 150,
              child: Slider(
                value: s.ambientGlowStrength.clamp(0, 160),
                min: 0,
                max: 160,
                divisions: 16,
                onChanged: (v) => set(s.copyWith(ambientGlowStrength: v.roundToDouble())),
              ),
            ),
          ),
          _switch('AMOLED true black', 'Pure black surfaces in dark mode', s.amoledBlack, (v) => set(s.copyWith(amoledBlack: v))),
        ] else if (id == 'player') ...[
          _tile(
            'Default player view',
            'Tab shown when expanding the mini player',
            DropdownButton<String>(
              value: s.defaultPlayerView,
              underline: const SizedBox.shrink(),
              items: const [
                DropdownMenuItem(value: 'player', child: Text('Player')),
                DropdownMenuItem(value: 'lyrics', child: Text('Lyrics')),
                DropdownMenuItem(value: 'lyrics3d', child: Text('3D Lyrics')),
              ],
              onChanged: (v) { if (v != null) set(s.copyWith(defaultPlayerView: v)); },
            ),
          ),
          _switch('Dynamic album colors', 'Adapt player colors & glow from album artwork', s.dynamicPlayerColors, (v) => set(s.copyWith(dynamicPlayerColors: v))),
          _switch('Android Auto live lyrics', 'Show synced lyric lines in Android Auto Now Playing', s.androidAutoLyrics, (v) => set(s.copyWith(androidAutoLyrics: v))),
          _switch('Compact mini player', 'Shorter bottom mini player bar', s.compactPlayer, (v) => set(s.copyWith(compactPlayer: v))),
          _switch('Keep screen awake', 'Prevent display sleep while music is playing', s.keepScreenAwake, (v) => set(s.copyWith(keepScreenAwake: v))),
        ] else if (id == 'playback') ...[
          _tile(
            'Audio quality',
            'Higher quality or faster start on slow networks',
            DropdownButton<String>(
              value: s.audioQuality,
              underline: const SizedBox.shrink(),
              items: AppSettings.audioQualityOptions
                  .map((q) => DropdownMenuItem(value: q.$1, child: Text(q.$2)))
                  .toList(),
              onChanged: (v) { if (v != null) set(s.copyWith(audioQuality: v)); },
            ),
          ),
          _switch('Instant next-track prefetch', 'Pre-resolve upcoming songs in the background', s.prefetchNext, (v) => set(s.copyWith(prefetchNext: v))),
          _tile(
            'Default volume',
            '${s.volume.round()}%',
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                IconButton.filledTonal(
                  icon: const Icon(Icons.remove_rounded, size: 18),
                  onPressed: () {
                    final next = (s.volume - 10).clamp(0.0, 100.0);
                    player.setVolume(next);
                    set(s.copyWith(volume: next));
                  },
                ),
                const SizedBox(width: 8),
                IconButton.filledTonal(
                  icon: const Icon(Icons.add_rounded, size: 18),
                  onPressed: () {
                    final next = (s.volume + 10).clamp(0.0, 100.0);
                    player.setVolume(next);
                    set(s.copyWith(volume: next));
                  },
                ),
              ],
            ),
          ),
          _switch('Background play on close', 'Keep playing when app is minimized or swiped away (Android)', !s.stopOnTaskRemoved, (v) => set(s.copyWith(stopOnTaskRemoved: !v))),
          _switch('Autoplay next', 'Continue to next song automatically', s.autoplay, (v) => set(s.copyWith(autoplay: v))),
          _switch('Remember queue & position', 'Restore playback state after restart', s.resumeQueue, (v) => set(s.copyWith(resumeQueue: v))),
          _switch('Skip unavailable tracks', 'Automatically move past blocked tracks', s.skipUnavailable, (v) => set(s.copyWith(skipUnavailable: v))),
          _tile(
            'Sleep timer',
            'Pause automatically after set time',
            DropdownButton<String>(
              value: s.sleepTimer,
              underline: const SizedBox.shrink(),
              items: const [
                DropdownMenuItem(value: 'off', child: Text('Off')),
                DropdownMenuItem(value: '15', child: Text('15 min')),
                DropdownMenuItem(value: '30', child: Text('30 min')),
                DropdownMenuItem(value: '60', child: Text('60 min')),
                DropdownMenuItem(value: 'end', child: Text('End of track')),
              ],
              onChanged: (v) { if (v != null) set(s.copyWith(sleepTimer: v)); },
            ),
          ),
          _card(
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Stream engine tools', style: textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(height: 4),
                Text(
                  'Test live audio resolution or reset cached stream URLs & Android PoTokens if playback stalls.',
                  style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    FilledButton.tonalIcon(
                      icon: const Icon(Icons.bolt_rounded, size: 18),
                      label: const Text('Test audio'),
                      onPressed: () => player.testCurrentOrSamplePlayback(),
                    ),
                    OutlinedButton.icon(
                      icon: const Icon(Icons.refresh_rounded, size: 18),
                      label: const Text('Reset audio cache'),
                      onPressed: player.clearStreamCache,
                    ),
                    OutlinedButton.icon(
                      icon: const Icon(Icons.monitor_heart_outlined, size: 18),
                      label: const Text('Engine status'),
                      onPressed: () async {
                        final d = await player.getDiagnostics();
                        appVm.toast('Last: ${d.lastSource} (${d.lastResolveMs}ms) · Cache: ${d.cachedCount} · PoToken: ${d.nativePoTokenWarm ? 'warm' : d.nativeCoolingDown ? 'cooldown' : 'standby'}');
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),
        ] else if (id == 'lyrics') ...[
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'normal', label: Text('Normal lyrics')),
              ButtonSegment(value: 'immersive', label: Text('Immersive 3D')),
            ],
            selected: {_lyricsTab},
            showSelectedIcon: false,
            onSelectionChanged: (v) => setState(() => _lyricsTab = v.first),
          ),
          const SizedBox(height: 12),
          if (_lyricsTab == 'normal') ...[
            _tile(
              'Lyrics provider',
              'Auto races ValoTune API, LRCLIB & SimpMusic',
              DropdownButton<String>(
                value: s.lyricsProvider,
                underline: const SizedBox.shrink(),
                items: AppSettings.lyricsProviders
                    .map((p) => DropdownMenuItem(value: p.$1, child: Text(p.$2)))
                    .toList(),
                onChanged: (v) { if (v != null) set(s.copyWith(lyricsProvider: v)); },
              ),
            ),
            _switch('Word-by-word highlight', 'Smooth karaoke fill sweep on active line', s.lyricsWordSync, (v) => set(s.copyWith(lyricsWordSync: v))),
            _switch('Blur distant lines', 'Soft Apple Music-style focus blur on inactive lines', s.lyricsBlurEnabled, (v) => set(s.copyWith(lyricsBlurEnabled: v))),
            _switch('Auto-scroll lyrics', 'Keep current line centered', s.lyricsAutoScroll, (v) => set(s.copyWith(lyricsAutoScroll: v))),
            _card(
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('Sync offset', style: TextStyle(fontWeight: FontWeight.w700)),
                            Text('${s.lyricsSyncOffset >= 0 ? '+' : ''}${s.lyricsSyncOffset} ms (positive = earlier)', style: textTheme.bodySmall),
                          ],
                        ),
                      ),
                      if (s.lyricsSyncOffset != 0)
                        TextButton(
                          onPressed: () => set(s.copyWith(lyricsSyncOffset: 0)),
                          child: const Text('Reset'),
                        ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ActionChip(label: const Text('-250ms'), onPressed: () => set(s.copyWith(lyricsSyncOffset: s.lyricsSyncOffset - 250))),
                      ActionChip(label: const Text('-50ms'), onPressed: () => set(s.copyWith(lyricsSyncOffset: s.lyricsSyncOffset - 50))),
                      ActionChip(label: const Text('+50ms'), onPressed: () => set(s.copyWith(lyricsSyncOffset: s.lyricsSyncOffset + 50))),
                      ActionChip(label: const Text('+250ms'), onPressed: () => set(s.copyWith(lyricsSyncOffset: s.lyricsSyncOffset + 250))),
                    ],
                  ),
                ],
              ),
            ),
            _tile(
              'Text size',
              'Lyric line display size',
              DropdownButton<String>(
                value: s.lyricsFontSize,
                underline: const SizedBox.shrink(),
                items: const [
                  DropdownMenuItem(value: 'small', child: Text('Small')),
                  DropdownMenuItem(value: 'medium', child: Text('Medium')),
                  DropdownMenuItem(value: 'large', child: Text('Large')),
                ],
                onChanged: (v) { if (v != null) set(s.copyWith(lyricsFontSize: v)); },
              ),
            ),
            _tile(
              'Alignment',
              'Left or center-aligned lyrics',
              DropdownButton<String>(
                value: s.lyricsAlignment,
                underline: const SizedBox.shrink(),
                items: const [
                  DropdownMenuItem(value: 'left', child: Text('Left')),
                  DropdownMenuItem(value: 'center', child: Text('Center')),
                ],
                onChanged: (v) { if (v != null) set(s.copyWith(lyricsAlignment: v)); },
              ),
            ),
            _tile(
              'Lyrics cache',
              'Clear cached lyrics to force fresh fetches',
              OutlinedButton(
                onPressed: () async {
                  await appVm.storage.clearLyricsCache();
                  appVm.toast('Lyrics cache cleared.');
                },
                child: const Text('Clear'),
              ),
            ),
          ] else ...[
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: kImmersivePresets.map((p) {
                return ActionChip(
                  label: Text('${p.label} · ${p.hint}'),
                  onPressed: () => appVm.applyImmersivePreset(p),
                );
              }).toList(),
            ),
            const SizedBox(height: 12),
            _stepperTile('Zoom level', '${s.kl3dZoom.round()}%', () => set(s.copyWith(kl3dZoom: s.kl3dZoom - 8)), () => set(s.copyWith(kl3dZoom: s.kl3dZoom + 8))),
            _stepperTile('Perspective depth', '${s.kl3dPerspective.round()} px', () => set(s.copyWith(kl3dPerspective: s.kl3dPerspective - 60)), () => set(s.copyWith(kl3dPerspective: s.kl3dPerspective + 60))),
            _stepperTile('Depth spacing', '${s.kl3dDepthSpacing.round()} px', () => set(s.copyWith(kl3dDepthSpacing: s.kl3dDepthSpacing - 100)), () => set(s.copyWith(kl3dDepthSpacing: s.kl3dDepthSpacing + 100))),
            _stepperTile('Word spread', '${s.kl3dSpread.round()}%', () => set(s.copyWith(kl3dSpread: s.kl3dSpread - 10)), () => set(s.copyWith(kl3dSpread: s.kl3dSpread + 10))),
            _stepperTile('Camera tilt', '${s.kl3dTilt.round()}%', () => set(s.copyWith(kl3dTilt: s.kl3dTilt - 15)), () => set(s.copyWith(kl3dTilt: s.kl3dTilt + 15))),
            _stepperTile('Camera speed', '${s.kl3dCameraSpeed.round()}%', () => set(s.copyWith(kl3dCameraSpeed: s.kl3dCameraSpeed - 15)), () => set(s.copyWith(kl3dCameraSpeed: s.kl3dCameraSpeed + 15))),
            _stepperTile('Glow intensity', '${s.kl3dGlowIntensity.round()}%', () => set(s.copyWith(kl3dGlowIntensity: s.kl3dGlowIntensity - 15)), () => set(s.copyWith(kl3dGlowIntensity: s.kl3dGlowIntensity + 15))),
            _stepperTile('Word scale', '${s.kl3dWordScale.round()}%', () => set(s.copyWith(kl3dWordScale: s.kl3dWordScale - 8)), () => set(s.copyWith(kl3dWordScale: s.kl3dWordScale + 8))),
            _tile(
              'Background style',
              'Pitch black by default for crisp immersive glow',
              DropdownButton<String>(
                value: s.kl3dBgStyle,
                underline: const SizedBox.shrink(),
                items: const [
                  DropdownMenuItem(value: 'oled', child: Text('Pitch black')),
                  DropdownMenuItem(value: 'studio', child: Text('Studio black')),
                  DropdownMenuItem(value: 'aurora', child: Text('Aurora wash')),
                  DropdownMenuItem(value: 'vignette', child: Text('Vignette black')),
                ],
                onChanged: (v) { if (v != null) set(s.copyWith(kl3dBgStyle: v)); },
              ),
            ),
            _switch('Album art nebula wash', 'Blurred cover glow behind Studio, Aurora & Vignette modes', s.kl3dArtWash, (v) => set(s.copyWith(kl3dArtWash: v))),
            _tile(
              'Color mode',
              'Dynamic accent, neon palette, or monochrome',
              DropdownButton<String>(
                value: s.kl3dColorMode,
                underline: const SizedBox.shrink(),
                items: const [
                  DropdownMenuItem(value: 'dynamic', child: Text('Dynamic')),
                  DropdownMenuItem(value: 'palette', child: Text('Neon palette')),
                  DropdownMenuItem(value: 'monochrome', child: Text('Monochrome')),
                ],
                onChanged: (v) { if (v != null) set(s.copyWith(kl3dColorMode: v)); },
              ),
            ),
            _switch('Starfield & bokeh particles', 'Floating 3D space dust synchronized to camera flight', s.kl3dParticles, (v) => set(s.copyWith(kl3dParticles: v))),
            _switch('Studio dot grid', 'Show subtle radially masked dot backdrop', s.kl3dBgDots, (v) => set(s.copyWith(kl3dBgDots: v))),
            _switch('Start in cinema mode', 'Auto-hide controls on open', s.kl3dDockAutoHide, (v) => set(s.copyWith(kl3dDockAutoHide: v))),
          ],
        ] else if (id == 'home') ...[
          _switch('Music shelves', 'Show DepthCarousel recommendation rows', s.showHomeShelves, (v) => set(s.copyWith(showHomeShelves: v))),
          _switch('Explore by mood', 'Show genre and mood shortcuts', s.showGenres, (v) => set(s.copyWith(showGenres: v))),
          _switch('Recently played shelf', 'Show recently played tracks on Home', s.showRecentlyPlayed, (v) => set(s.copyWith(showRecentlyPlayed: v))),
          _switch('Show artwork in lists', 'Display album covers inside Queue and song rows', s.showArtworkInLists, (v) => set(s.copyWith(showArtworkInLists: v))),
        ] else if (id == 'accessibility') ...[
          _switch('Reduce animations', 'Minimize transitions and carousel autoplay', s.reduceMotion, (v) => set(s.copyWith(reduceMotion: v))),
          _switch('High contrast', 'Force material-theme.zip high-contrast scheme', s.highContrast, (v) => set(s.copyWith(highContrast: v))),
          _switch('Keyboard shortcuts', 'Space: play/pause · ←/→: seek 5s · M: mute', s.keyboardShortcuts, (v) => set(s.copyWith(keyboardShortcuts: v))),
        ] else if (id == 'privacy') ...[
          _switch('Save listening history', 'Record recently played songs locally', s.saveListeningHistory, (v) => set(s.copyWith(saveListeningHistory: v))),
          _switch('Save search history', 'Keep recent search terms locally', s.saveSearchHistory, (v) => set(s.copyWith(saveSearchHistory: v))),
          _tile(
            'Clear search history',
            'Remove saved recent searches',
            OutlinedButton(onPressed: appVm.clearSearchHistory, child: const Text('Clear')),
          ),
          _tile(
            'Clear library',
            'Remove liked songs and recent plays',
            FilledButton.tonal(
              style: FilledButton.styleFrom(backgroundColor: scheme.errorContainer, foregroundColor: scheme.onErrorContainer),
              onPressed: appVm.clearLibrary,
              child: const Text('Clear data'),
            ),
          ),
          _tile(
            'Reset preferences',
            'Restore default settings',
            FilledButton.tonal(
              style: FilledButton.styleFrom(backgroundColor: scheme.errorContainer, foregroundColor: scheme.onErrorContainer),
              onPressed: appVm.resetPreferences,
              child: const Text('Reset'),
            ),
          ),
        ] else if (id == 'assistant') ...[
          _switch('Enable Valo assistant', 'Show Valo command palette across the app', s.buddyEnabled, (v) => set(s.copyWith(buddyEnabled: v))),
          _switch('Show floating orb', 'Display quick-access glowing Valo button', s.valoOrbVisible, (v) => set(s.copyWith(valoOrbVisible: v))),
          const SizedBox(height: 12),
          Text('Command tester', style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: kValoPresetCommands.map((cmd) {
              return ActionChip(
                label: Text(cmd.label),
                onPressed: () async {
                  try {
                    final reply = await appVm.runValoCommand(cmd.command, onOpenPlayer: widget.onOpenPlayerView);
                    appVm.toast(reply);
                  } catch (e) {
                    appVm.toast('Command error: $e');
                  }
                },
              );
            }).toList(),
          ),
        ] else if (id == 'backup') ...[
          _card(
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Compatible with ValoTune Web', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                const SizedBox(height: 6),
                Text('Export or restore your liked songs, playlists, settings, and listening history as JSON.', style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
                const SizedBox(height: 14),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: [
                    FilledButton.icon(
                      onPressed: () => _exportBackup(context, appVm),
                      icon: const Icon(Icons.download_rounded),
                      label: const Text('Export JSON backup'),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => _importBackup(context, appVm),
                      icon: const Icon(Icons.upload_file_rounded),
                      label: const Text('Restore JSON backup'),
                    ),
                  ],
                ),
              ],
            ),
          ),
          _card(
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Backend API URL', style: TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                Text('Used for YouTube Music search, artist pages, and 12-provider lyrics race.', style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
                const SizedBox(height: 10),
                TextField(
                  controller: _apiCtrl..text = _apiCtrl.text.isEmpty ? s.apiBaseUrl : _apiCtrl.text,
                  decoration: const InputDecoration(hintText: 'https://valotune.vercel.app'),
                  onSubmitted: (v) {
                    set(s.copyWith(apiBaseUrl: v.trim()));
                    appVm.toast('API URL saved.');
                  },
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    FilledButton.tonal(
                      onPressed: () {
                        final clean = _apiCtrl.text.trim();
                        if (clean.isEmpty) return;
                        set(s.copyWith(apiBaseUrl: clean));
                        appVm.toast('API URL saved.');
                      },
                      child: const Text('Save URL'),
                    ),
                    const SizedBox(width: 8),
                    TextButton(
                      onPressed: () {
                        const def = 'https://valotune.vercel.app';
                        _apiCtrl.text = def;
                        set(s.copyWith(apiBaseUrl: def));
                        appVm.toast('API URL reset to default.');
                      },
                      child: const Text('Reset default'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ] else if (id == 'about') ...[
          _card(
            Column(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: scheme.primaryContainer,
                  ),
                  child: ClipOval(
                    child: Image.asset('assets/valotune-icon.png', width: 72, height: 72),
                  ),
                ),
                const SizedBox(height: 14),
                Text('ValoTune', style: textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(height: 4),
                Text(
                  'Made By Snappy',
                  style: textTheme.titleMedium?.copyWith(
                    color: scheme.primary,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  'Girish',
                  style: textTheme.bodyMedium?.copyWith(
                    color: scheme.onSurfaceVariant,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 20),
                _linktreeTile(
                  context,
                  icon: Icons.camera_alt_outlined,
                  label: 'Instagram',
                  handle: '@snapix_yt',
                  url: 'https://www.instagram.com/snapix_yt/',
                  accent: const Color(0xFFE1306C),
                  appVm: appVm,
                ),
                const SizedBox(height: 10),
                _linktreeTile(
                  context,
                  icon: Icons.code_rounded,
                  label: 'GitHub',
                  handle: 'github.com/Snapix',
                  url: 'https://github.com/Snapix',
                  accent: scheme.primary,
                  appVm: appVm,
                ),
                const SizedBox(height: 10),
                _linktreeTile(
                  context,
                  icon: Icons.play_circle_outline_rounded,
                  label: 'YouTube',
                  handle: '@snappy4yt',
                  url: 'https://www.youtube.com/@snappy4yt',
                  accent: const Color(0xFFFF0033),
                  appVm: appVm,
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }

  Widget _linktreeTile(
    BuildContext context, {
    required IconData icon,
    required String label,
    required String handle,
    required String url,
    required Color accent,
    required AppViewModel appVm,
  }) {
    final scheme = Theme.of(context).colorScheme;
    return Material(
      color: scheme.surfaceContainerHigh,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: () async {
          final uri = Uri.parse(url);
          final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
          if (!ok) {
            await Clipboard.setData(ClipboardData(text: url));
            appVm.toast('Copied $label link to clipboard.');
          }
        },
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Icon(icon, color: accent, size: 22),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                    Text(handle, style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 12.5)),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Copy link',
                icon: Icon(Icons.copy_rounded, size: 18, color: scheme.onSurfaceVariant),
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: url));
                  appVm.toast('Copied $label link.');
                },
              ),
              Icon(Icons.open_in_new_rounded, size: 18, color: scheme.onSurfaceVariant),
            ],
          ),
        ),
      ),
    );
  }

  Widget _card(Widget child) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Card(child: Padding(padding: const EdgeInsets.all(16), child: child)),
      );

  Widget _tile(String title, String subtitle, Widget trailing) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Card(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
                      Text(subtitle, style: Theme.of(context).textTheme.bodySmall),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                trailing,
              ],
            ),
          ),
        ),
      );

  Widget _stepperTile(String title, String value, VoidCallback onMinus, VoidCallback onPlus) => _tile(
        title,
        value,
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            IconButton.filledTonal(icon: const Icon(Icons.remove_rounded, size: 18), onPressed: onMinus),
            const SizedBox(width: 8),
            IconButton.filledTonal(icon: const Icon(Icons.add_rounded, size: 18), onPressed: onPlus),
          ],
        ),
      );

  Widget _switch(String title, String subtitle, bool value, ValueChanged<bool> onChanged) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Card(
          child: SwitchListTile(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
            title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text(subtitle),
            value: value,
            onChanged: onChanged,
          ),
        ),
      );

  Future<void> _editNameDialog(BuildContext context, AppViewModel appVm) async {
    final ctrl = TextEditingController(text: appVm.username);
    final result = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Listener name'),
        content: TextField(controller: ctrl, maxLength: 24, autofocus: true),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, ctrl.text), child: const Text('Save')),
        ],
      ),
    );
    if (result != null) await appVm.setUsername(result);
  }

  Future<void> _exportBackup(BuildContext context, AppViewModel appVm) async {
    try {
      final jsonText = appVm.storage.exportBackupJson();
      final uri = await FilePicker.saveFile(
        dialogTitle: 'Save ValoTune Backup',
        fileName: 'valotune-backup.json',
        bytes: Uint8List.fromList(utf8.encode(jsonText)),
      );
      if (uri == null) return;
      appVm.toast('Backup saved.');
    } catch (_) {
      appVm.toast('Could not save backup.');
    }
  }

  Future<void> _importBackup(BuildContext context, AppViewModel appVm) async {
    try {
      final picked = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: ['json']);
      final file = picked.firstOrNull;
      if (file == null) return;
      final raw = utf8.decode(await file.readAsBytes());
      final name = await appVm.importBackup(raw);
      appVm.toast('Welcome back, $name! Backup restored.');
    } catch (_) {
      appVm.toast('Invalid ValoTune backup file.');
    }
  }
}

class _SettingsProfileCard extends StatelessWidget {
  const _SettingsProfileCard({
    required this.username,
    required this.stats,
    required this.onRename,
  });

  final String username;
  final String stats;
  final VoidCallback onRename;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return ClipRRect(
      borderRadius: BorderRadius.circular(30),
      child: Container(
        color: scheme.primaryContainer,
        child: Stack(
          children: [
            // Decorative ambient organic shapes (ArchiveTune SettingsProfileCover)
            Positioned(
              top: -40,
              right: -24,
              child: CookieShape(
                size: 150,
                lobes: 7,
                color: scheme.primary.withValues(alpha: 0.14),
              ),
            ),
            Positioned(
              bottom: -24,
              left: 110,
              child: CookieShape(
                size: 86,
                lobes: 10,
                color: scheme.tertiary.withValues(alpha: 0.16),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(22),
              child: Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(4),
                    decoration: BoxDecoration(
                      color: scheme.surface,
                      shape: BoxShape.circle,
                    ),
                    child: ClipOval(
                      child: Image.asset('assets/valotune-icon.png', width: 58, height: 58),
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          username,
                          style: textTheme.headlineSmall?.copyWith(
                            fontWeight: FontWeight.w800,
                            color: scheme.onPrimaryContainer,
                          ),
                        ),
                        Text(
                          stats,
                          style: textTheme.bodySmall?.copyWith(
                            color: scheme.onPrimaryContainer.withValues(alpha: 0.8),
                          ),
                        ),
                      ],
                    ),
                  ),
                  FilledButton.tonal(
                    onPressed: onRename,
                    child: const Text('Rename'),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _HighlightTile extends StatefulWidget {
  const _HighlightTile({
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.bg,
    required this.fg,
    required this.glyphBg,
    required this.glyphFg,
    required this.lobes,
    required this.onTap,
  });

  final String title;
  final String subtitle;
  final IconData icon;
  final Color bg;
  final Color fg;
  final Color glyphBg;
  final Color glyphFg;
  final int lobes;
  final VoidCallback onTap;

  @override
  State<_HighlightTile> createState() => _HighlightTileState();
}

class _HighlightTileState extends State<_HighlightTile> {
  bool _pressed = false;
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    final radius = _pressed ? 40.0 : 28.0;
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: GestureDetector(
        onTapDown: (_) => setState(() => _pressed = true),
        onTapUp: (_) {
          setState(() => _pressed = false);
          widget.onTap();
        },
        onTapCancel: () => setState(() => _pressed = false),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOutBack,
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: widget.bg,
            borderRadius: BorderRadius.circular(radius),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              AnimatedRotation(
                turns: (_pressed || _hovered) ? 0.125 : 0.0,
                duration: const Duration(milliseconds: 280),
                curve: Curves.easeOutBack,
                child: AnimatedScale(
                  scale: _pressed ? 1.12 : 1.0,
                  duration: const Duration(milliseconds: 180),
                  child: CookieShape(
                    size: 48,
                    lobes: widget.lobes,
                    color: widget.glyphBg,
                    child: Icon(widget.icon, color: widget.glyphFg, size: 22),
                  ),
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(widget.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: widget.fg, fontWeight: FontWeight.w800, fontSize: 15.5)),
                  Text(widget.subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: widget.fg.withValues(alpha: 0.78), fontSize: 12)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SegmentedHubRow extends StatefulWidget {
  const _SegmentedHubRow({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.isFirst,
    required this.isLast,
    required this.accent,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final bool isFirst;
  final bool isLast;
  final Color accent;
  final VoidCallback onTap;

  @override
  State<_SegmentedHubRow> createState() => _SegmentedHubRowState();
}

class _SegmentedHubRowState extends State<_SegmentedHubRow> {
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final radius = BorderRadius.vertical(
      top: Radius.circular(widget.isFirst ? 24 : 6),
      bottom: Radius.circular(widget.isLast ? 24 : 6),
    );

    return GestureDetector(
      onTapDown: (_) => setState(() => _pressed = true),
      onTapUp: (_) {
        setState(() => _pressed = false);
        widget.onTap();
      },
      onTapCancel: () => setState(() => _pressed = false),
      child: Material(
        color: _pressed ? scheme.surfaceContainerHigh : scheme.surfaceContainer,
        borderRadius: radius,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
          child: Row(
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOutBack,
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: widget.accent.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(_pressed ? 22 : 14),
                ),
                child: Icon(widget.icon, size: 22, color: widget.accent),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(widget.title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15.5)),
                    Text(widget.subtitle, style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 12.5)),
                  ],
                ),
              ),
              AnimatedContainer(
                duration: const Duration(milliseconds: 200),
                transform: Matrix4.translationValues(_pressed ? 4 : 0, 0, 0),
                child: Icon(Icons.chevron_right_rounded, color: scheme.onSurfaceVariant),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
