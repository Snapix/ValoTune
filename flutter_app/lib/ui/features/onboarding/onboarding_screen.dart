import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../../domain/models/app_settings.dart';
import '../../view_models/app_view_model.dart';

/// Immersive, animated 6-step first-time setup with live accent-reactive ambient bloom,
/// directional spring transitions, interactive visual previews, audio tuning, and 3D lyrics preview.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> with SingleTickerProviderStateMixin {
  static const _totalSteps = 6;

  late final AnimationController _ambient;
  final _nameCtrl = TextEditingController();
  int _step = 0;
  bool _forward = true;
  bool _buddyChoice = true;
  bool _finishing = false;

  @override
  void initState() {
    super.initState();
    _ambient = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 9),
    )..repeat();
  }

  @override
  void dispose() {
    _ambient.dispose();
    _nameCtrl.dispose();
    super.dispose();
  }

  void _go(int next) {
    setState(() {
      _forward = next >= _step;
      _step = next.clamp(0, _totalSteps - 1);
    });
  }

  Color _accentColor(AppSettings settings) {
    return settings.accentColorOverride ?? const Color(0xFF7CA9FF);
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final settings = appVm.settings;
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final accent = _accentColor(settings);
    final secondary = HSLColor.fromColor(accent)
        .withHue((HSLColor.fromColor(accent).hue + 56) % 360)
        .withSaturation(0.8)
        .withLightness(0.66)
        .toColor();

    return Scaffold(
      backgroundColor: const Color(0xFF070A12),
      body: Stack(
        fit: StackFit.expand,
        children: [
          AnimatedBuilder(
            animation: _ambient,
            builder: (context, _) {
              final angle = _ambient.value * math.pi * 2;
              return CustomPaint(
                painter: _OnboardingBloomPainter(
                  angle: angle,
                  accent: accent,
                  secondary: secondary,
                  glowFactor: (settings.ambientGlowStrength / 100.0).clamp(0.2, 1.6),
                  stepRatio: _step / (_totalSteps - 1),
                ),
              );
            },
          ),
          SafeArea(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 620),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(22, 18, 22, 22),
                  child: Column(
                    children: [
                      // Header brand bar + glowing step pill
                      Row(
                        children: [
                          Container(
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(11),
                              boxShadow: [
                                BoxShadow(color: accent.withValues(alpha: 0.45), blurRadius: 16),
                              ],
                            ),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(11),
                              child: Image.asset('assets/valotune-icon.png', width: 34, height: 34),
                            ),
                          ),
                          const SizedBox(width: 10),
                          RichText(
                            text: TextSpan(
                              style: textTheme.titleLarge?.copyWith(
                                fontWeight: FontWeight.w800,
                                color: Colors.white,
                                letterSpacing: -0.6,
                              ),
                              children: [
                                const TextSpan(text: 'valo'),
                                TextSpan(
                                  text: 'tune',
                                  style: TextStyle(fontWeight: FontWeight.w300, color: accent),
                                ),
                              ],
                            ),
                          ),
                          const Spacer(),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.08),
                              borderRadius: BorderRadius.circular(99),
                              border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                            ),
                            child: Text(
                              '${_step + 1} / $_totalSteps',
                              style: textTheme.labelMedium?.copyWith(
                                color: Colors.white70,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      // Glowing segmented progress bar
                      Row(
                        children: List.generate(_totalSteps, (i) {
                          final active = i <= _step;
                          return Expanded(
                            child: AnimatedContainer(
                              duration: const Duration(milliseconds: 340),
                              curve: Curves.easeOutCubic,
                              height: 5,
                              margin: const EdgeInsets.symmetric(horizontal: 3),
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(99),
                                gradient: active
                                    ? LinearGradient(colors: [accent, secondary])
                                    : null,
                                color: active ? null : Colors.white.withValues(alpha: 0.12),
                                boxShadow: active
                                    ? [
                                        BoxShadow(
                                          color: accent.withValues(alpha: 0.55),
                                          blurRadius: 10,
                                        ),
                                      ]
                                    : null,
                              ),
                            ),
                          );
                        }),
                      ),
                      const SizedBox(height: 18),
                      // Animated immersive step canvas
                      Expanded(
                        child: Center(
                          child: SingleChildScrollView(
                            physics: const BouncingScrollPhysics(),
                            child: AnimatedSwitcher(
                              duration: const Duration(milliseconds: 420),
                              switchInCurve: Curves.easeOutCubic,
                              switchOutCurve: Curves.easeInCubic,
                              transitionBuilder: (child, anim) {
                                final dir = _forward ? 1.0 : -1.0;
                                return FadeTransition(
                                  opacity: anim,
                                  child: SlideTransition(
                                    position: Tween<Offset>(
                                      begin: Offset(dir * 0.14, 0),
                                      end: Offset.zero,
                                    ).animate(anim),
                                    child: ScaleTransition(
                                      scale: Tween<double>(begin: 0.94, end: 1.0).animate(anim),
                                      child: child,
                                    ),
                                  ),
                                );
                              },
                              child: Container(
                                key: ValueKey(_step),
                                width: double.infinity,
                                padding: const EdgeInsets.all(26),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.065),
                                  borderRadius: BorderRadius.circular(32),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.14),
                                    width: 1.1,
                                  ),
                                  boxShadow: [
                                    BoxShadow(
                                      color: accent.withValues(alpha: 0.18),
                                      blurRadius: 48,
                                      spreadRadius: -8,
                                    ),
                                    BoxShadow(
                                      color: Colors.black.withValues(alpha: 0.45),
                                      blurRadius: 32,
                                      offset: const Offset(0, 18),
                                    ),
                                  ],
                                ),
                                child: _buildStep(context, appVm, settings, scheme, textTheme, accent, secondary),
                              ),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 18),
                      // Navigation row
                      Row(
                        children: [
                          if (_step > 0)
                            OutlinedButton.icon(
                              style: OutlinedButton.styleFrom(
                                foregroundColor: Colors.white,
                                side: BorderSide(color: Colors.white.withValues(alpha: 0.22)),
                                padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(99)),
                              ),
                              onPressed: _finishing ? null : () => _go(_step - 1),
                              icon: const Icon(Icons.arrow_back_rounded, size: 18),
                              label: const Text('Back'),
                            )
                          else
                            TextButton(
                              style: TextButton.styleFrom(foregroundColor: Colors.white60),
                              onPressed: _finishing
                                  ? null
                                  : () async {
                                      setState(() => _finishing = true);
                                      await appVm.completeOnboarding(name: 'Listener', enableBuddy: true);
                                    },
                              child: const Text('Skip'),
                            ),
                          const Spacer(),
                          DecoratedBox(
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(99),
                              gradient: LinearGradient(colors: [accent, secondary]),
                              boxShadow: [
                                BoxShadow(
                                  color: accent.withValues(alpha: 0.5),
                                  blurRadius: 24,
                                  offset: const Offset(0, 6),
                                ),
                              ],
                            ),
                            child: FilledButton.icon(
                              style: FilledButton.styleFrom(
                                backgroundColor: Colors.transparent,
                                shadowColor: Colors.transparent,
                                foregroundColor: const Color(0xFF06080F),
                                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 15),
                                textStyle: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(99)),
                              ),
                              onPressed: _finishing
                                  ? null
                                  : () async {
                                      if (_step < _totalSteps - 1) {
                                        _go(_step + 1);
                                      } else {
                                        setState(() => _finishing = true);
                                        final name = _nameCtrl.text.trim().isEmpty
                                            ? 'Listener'
                                            : _nameCtrl.text.trim();
                                        await appVm.completeOnboarding(
                                          name: name,
                                          enableBuddy: _buddyChoice,
                                        );
                                      }
                                    },
                              icon: Icon(
                                _step == _totalSteps - 1 ? Icons.play_arrow_rounded : Icons.arrow_forward_rounded,
                              ),
                              label: Text(_step == _totalSteps - 1 ? 'Start listening' : 'Continue'),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep(
    BuildContext context,
    AppViewModel appVm,
    AppSettings settings,
    ColorScheme scheme,
    TextTheme textTheme,
    Color accent,
    Color secondary,
  ) {
    switch (_step) {
      case 0:
        return Column(
          children: [
            AnimatedBuilder(
              animation: _ambient,
              builder: (_, child) {
                final angle = _ambient.value * math.pi * 2;
                return Transform.translate(
                  offset: Offset(0, math.sin(angle * 2) * 5),
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      Container(
                        width: 128,
                        height: 128,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          boxShadow: [
                            BoxShadow(color: accent.withValues(alpha: 0.48), blurRadius: 52, spreadRadius: 6),
                            BoxShadow(color: secondary.withValues(alpha: 0.30), blurRadius: 72),
                          ],
                        ),
                      ),
                      child!,
                    ],
                  ),
                );
              },
              child: Container(
                width: 96,
                height: 96,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(color: Colors.white.withValues(alpha: 0.25), width: 1.5),
                ),
                clipBehavior: Clip.antiAlias,
                child: Image.asset('assets/valotune-icon.png', fit: BoxFit.cover),
              ),
            ),
            const SizedBox(height: 22),
            Text(
              'Welcome to ValoTune.',
              style: textTheme.headlineMedium?.copyWith(color: Colors.white, fontWeight: FontWeight.w800),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 10),
            Text(
              'Ad-free listening with ambient glow, 3D space lyrics, Android Auto, TV mode, and zero accounts required.',
              style: textTheme.bodyLarge?.copyWith(color: Colors.white70, height: 1.45),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 20),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              alignment: WrapAlignment.center,
              children: [
                _FeaturePill(icon: Icons.bolt_rounded, label: 'Instant playback', color: accent),
                _FeaturePill(icon: Icons.blur_on_rounded, label: 'Ambient bloom', color: secondary),
                _FeaturePill(icon: Icons.auto_awesome_rounded, label: '3D lyrics', color: accent),
                _FeaturePill(icon: Icons.block_rounded, label: 'No ads', color: secondary),
              ],
            ),
          ],
        );

      case 1:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Tune your vibe.',
              style: textTheme.headlineSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(
              'Pick a signature glow — the entire app shifts live around it.',
              style: textTheme.bodyMedium?.copyWith(color: Colors.white70),
            ),
            const SizedBox(height: 18),
            Wrap(
              spacing: 12,
              runSpacing: 12,
              children: AppSettings.accentSwatches.map((hex) {
                final selected = settings.accent == hex;
                final color = hex == 'theme'
                    ? const Color(0xFF415F91)
                    : Color(0xFF000000 | int.parse(hex.replaceFirst('#', ''), radix: 16));
                return GestureDetector(
                  onTap: () => appVm.updateSettings(settings.copyWith(accent: hex)),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 220),
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: color,
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: selected ? Colors.white : Colors.white.withValues(alpha: 0.16),
                        width: selected ? 3 : 1.2,
                      ),
                      boxShadow: selected
                          ? [BoxShadow(color: color.withValues(alpha: 0.8), blurRadius: 22, spreadRadius: 2)]
                          : null,
                    ),
                    child: selected ? const Icon(Icons.check_rounded, color: Colors.white) : null,
                  ),
                );
              }).toList(),
            ),
            const SizedBox(height: 22),
            Row(
              children: [
                Text(
                  'Ambient glow strength',
                  style: textTheme.labelLarge?.copyWith(color: Colors.white, fontWeight: FontWeight.w700),
                ),
                const Spacer(),
                Text('${settings.ambientGlowStrength.round()}%', style: TextStyle(color: accent, fontWeight: FontWeight.w700)),
              ],
            ),
            Slider(
              value: settings.ambientGlowStrength.toDouble(),
              min: 0,
              max: 160,
              divisions: 16,
              activeColor: accent,
              onChanged: (v) => appVm.updateSettings(settings.copyWith(ambientGlowStrength: v.roundToDouble())),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                _ModeChip(
                  label: 'Dark',
                  selected: settings.theme == 'dark' && !settings.amoledBlack,
                  accent: accent,
                  onTap: () => appVm.updateSettings(settings.copyWith(theme: 'dark', amoledBlack: false)),
                ),
                _ModeChip(
                  label: 'AMOLED Black',
                  selected: settings.theme == 'dark' && settings.amoledBlack,
                  accent: accent,
                  onTap: () => appVm.updateSettings(settings.copyWith(theme: 'dark', amoledBlack: true)),
                ),
                _ModeChip(
                  label: 'Light',
                  selected: settings.theme == 'light',
                  accent: accent,
                  onTap: () => appVm.updateSettings(settings.copyWith(theme: 'light')),
                ),
              ],
            ),
          ],
        );

      case 2:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Audio engine.',
              style: textTheme.headlineSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(
              'Choose how streams are resolved and cached for fast switching.',
              style: textTheme.bodyMedium?.copyWith(color: Colors.white70),
            ),
            const SizedBox(height: 18),
            for (final opt in const [
              ('high', 'Studio High', 'Highest bitrate Opus/M4A for crisp headphones & speakers.', Icons.graphic_eq_rounded),
              ('balanced', 'Balanced (128k)', 'Fastest start with great clarity on mobile data.', Icons.speed_rounded),
              ('saver', 'Data Saver', 'Lowest bandwidth for patchy connections & road trips.', Icons.data_saver_on_rounded),
            ])
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _ChoiceTile(
                  selected: settings.audioQuality == opt.$1,
                  accent: accent,
                  icon: opt.$4,
                  title: opt.$2,
                  subtitle: opt.$3,
                  onTap: () => appVm.updateSettings(settings.copyWith(audioQuality: opt.$1)),
                ),
              ),
            const SizedBox(height: 6),
            SwitchListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 6),
              activeThumbColor: accent,
              title: const Text('Prefetch next song', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
              subtitle: const Text(
                'Warms the next track quietly after playback begins for instant skips.',
                style: TextStyle(color: Colors.white60, fontSize: 12.5),
              ),
              value: settings.prefetchNext,
              onChanged: (v) => appVm.updateSettings(settings.copyWith(prefetchNext: v)),
            ),
          ],
        );

      case 3:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '3D space lyrics.',
              style: textTheme.headlineSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(
              'Float through synchronized words with parallax dust, glow rings, and dynamic art wash.',
              style: textTheme.bodyMedium?.copyWith(color: Colors.white70),
            ),
            const SizedBox(height: 16),
            // Mini animated 3D lyrics stage preview
            SizedBox(
              height: 112,
              width: double.infinity,
              child: AnimatedBuilder(
                animation: _ambient,
                builder: (_, _) {
                  final a = _ambient.value * math.pi * 2;
                  return Container(
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(20),
                      gradient: LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [
                          const Color(0xFF0A1020),
                          accent.withValues(alpha: 0.24),
                          secondary.withValues(alpha: 0.18),
                        ],
                      ),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                    ),
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        if (settings.kl3dParticles)
                          for (var i = 0; i < 12; i++)
                            Positioned(
                              left: ((i * 53 + math.sin(a + i) * 20) % 280).toDouble() + 18,
                              top: ((i * 29 + math.cos(a * 0.8 + i) * 14) % 86).toDouble() + 12,
                              child: Container(
                                width: i.isEven ? 3 : 4.5,
                                height: i.isEven ? 3 : 4.5,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: (i.isEven ? accent : secondary).withValues(alpha: 0.7),
                                  boxShadow: [BoxShadow(color: accent, blurRadius: 8)],
                                ),
                              ),
                            ),
                        Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'lost inside the sound',
                              style: TextStyle(color: Colors.white.withValues(alpha: 0.36), fontSize: 13),
                            ),
                            const SizedBox(height: 4),
                            Transform.scale(
                              scale: 1.0 + 0.04 * math.sin(a * 2),
                              child: Text(
                                'every beat glows brighter',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 18,
                                  fontWeight: FontWeight.w800,
                                  shadows: [
                                    Shadow(color: accent, blurRadius: 20),
                                    Shadow(color: secondary.withValues(alpha: 0.7), blurRadius: 32),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'drifting into midnight',
                              style: TextStyle(color: Colors.white.withValues(alpha: 0.34), fontSize: 13),
                            ),
                          ],
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 14),
            SwitchListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 6),
              activeThumbColor: accent,
              title: const Text('Starfield & bokeh particles', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
              value: settings.kl3dParticles,
              onChanged: (v) => appVm.updateSettings(settings.copyWith(kl3dParticles: v)),
            ),
            SwitchListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 6),
              activeThumbColor: accent,
              title: const Text('Keep screen awake during playback', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
              value: settings.keepScreenAwake,
              onChanged: (v) => appVm.updateSettings(settings.copyWith(keepScreenAwake: v)),
            ),
          ],
        );

      case 4:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Make it yours.',
              style: textTheme.headlineSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(
              'Your name stays strictly on this device. You can also turn on Valo, your built-in command helper.',
              style: textTheme.bodyMedium?.copyWith(color: Colors.white70),
            ),
            const SizedBox(height: 20),
            TextField(
              controller: _nameCtrl,
              maxLength: 24,
              style: const TextStyle(color: Colors.white),
              decoration: InputDecoration(
                filled: true,
                fillColor: Colors.white.withValues(alpha: 0.08),
                hintText: 'Your display name',
                hintStyle: const TextStyle(color: Colors.white38),
                prefixIcon: Icon(Icons.person_outline_rounded, color: accent),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(18),
                  borderSide: BorderSide(color: Colors.white.withValues(alpha: 0.16)),
                ),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(18),
                  borderSide: BorderSide(color: Colors.white.withValues(alpha: 0.16)),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(18),
                  borderSide: BorderSide(color: accent, width: 1.8),
                ),
                counterStyle: const TextStyle(color: Colors.white54),
              ),
            ),
            const SizedBox(height: 12),
            _ChoiceTile(
              selected: _buddyChoice,
              accent: accent,
              icon: Icons.auto_awesome_rounded,
              title: 'Enable Valo assistant',
              subtitle: 'Quick local commands for shuffle, sleep timer, playlists, and lyrics.',
              onTap: () => setState(() => _buddyChoice = !_buddyChoice),
            ),
          ],
        );

      default:
        final displayName = _nameCtrl.text.trim().isEmpty ? 'Listener' : _nameCtrl.text.trim();
        return Column(
          children: [
            AnimatedBuilder(
              animation: _ambient,
              builder: (_, child) {
                final pulse = 0.5 + 0.5 * math.sin(_ambient.value * math.pi * 4);
                return Container(
                  width: 96,
                  height: 96,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: LinearGradient(colors: [accent, secondary]),
                    boxShadow: [
                      BoxShadow(
                        color: accent.withValues(alpha: 0.45 + pulse * 0.25),
                        blurRadius: 34 + pulse * 18,
                        spreadRadius: 4,
                      ),
                    ],
                  ),
                  child: child,
                );
              },
              child: const Icon(Icons.music_note_rounded, size: 48, color: Color(0xFF06080F)),
            ),
            const SizedBox(height: 22),
            Text(
              'You’re all set, $displayName!',
              style: textTheme.headlineSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w800),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 10),
            Text(
              'Everything is tuned to your vibe and saved locally. Built independently by Snappy / Girish for ad-free cross-platform listening.',
              style: textTheme.bodyMedium?.copyWith(color: Colors.white70, height: 1.45),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 18),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              alignment: WrapAlignment.center,
              children: [
                _FeaturePill(icon: Icons.graphic_eq_rounded, label: settings.audioQuality.toUpperCase(), color: accent),
                _FeaturePill(icon: Icons.blur_on_rounded, label: 'Glow ${settings.ambientGlowStrength.round()}%', color: secondary),
                _FeaturePill(icon: Icons.auto_awesome_rounded, label: _buddyChoice ? 'Valo On' : 'Valo Off', color: accent),
              ],
            ),
          ],
        );
    }
  }
}

class _FeaturePill extends StatelessWidget {
  const _FeaturePill({required this.icon, required this.label, required this.color});

  final IconData icon;
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(99),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 15, color: color),
          const SizedBox(width: 6),
          Text(label, style: const TextStyle(color: Colors.white, fontSize: 12.5, fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}

class _ModeChip extends StatelessWidget {
  const _ModeChip({
    required this.label,
    required this.selected,
    required this.accent,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final Color accent;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return ChoiceChip(
      label: Text(label),
      selected: selected,
      selectedColor: accent.withValues(alpha: 0.28),
      backgroundColor: Colors.white.withValues(alpha: 0.08),
      labelStyle: TextStyle(color: selected ? Colors.white : Colors.white70, fontWeight: FontWeight.w600),
      side: BorderSide(color: selected ? accent : Colors.white.withValues(alpha: 0.16)),
      onSelected: (_) => onTap(),
    );
  }
}

class _ChoiceTile extends StatelessWidget {
  const _ChoiceTile({
    required this.selected,
    required this.accent,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final bool selected;
  final Color accent;
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(20),
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(20),
          color: selected ? accent.withValues(alpha: 0.16) : Colors.white.withValues(alpha: 0.05),
          border: Border.all(
            color: selected ? accent : Colors.white.withValues(alpha: 0.12),
            width: selected ? 1.5 : 1,
          ),
          boxShadow: selected
              ? [BoxShadow(color: accent.withValues(alpha: 0.22), blurRadius: 18)]
              : null,
        ),
        child: Row(
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                color: selected ? accent.withValues(alpha: 0.28) : Colors.white.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Icon(icon, color: selected ? accent : Colors.white70),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 15)),
                  const SizedBox(height: 2),
                  Text(subtitle, style: const TextStyle(color: Colors.white60, fontSize: 12.5)),
                ],
              ),
            ),
            Icon(
              selected ? Icons.check_circle_rounded : Icons.circle_outlined,
              color: selected ? accent : Colors.white30,
            ),
          ],
        ),
      ),
    );
  }
}

class _OnboardingBloomPainter extends CustomPainter {
  _OnboardingBloomPainter({
    required this.angle,
    required this.accent,
    required this.secondary,
    required this.glowFactor,
    required this.stepRatio,
  });

  final double angle;
  final Color accent;
  final Color secondary;
  final double glowFactor;
  final double stepRatio;

  @override
  void paint(Canvas canvas, Size size) {
    final c1 = Offset(
      size.width * (0.20 + stepRatio * 0.16 + math.sin(angle) * 0.07),
      size.height * (0.24 + math.cos(angle) * 0.07),
    );
    final r1 = size.longestSide * 0.56;
    canvas.drawCircle(
      c1,
      r1,
      Paint()
        ..shader = RadialGradient(
          colors: [
            accent.withValues(alpha: (0.24 * glowFactor).clamp(0.0, 0.48)),
            Colors.transparent,
          ],
        ).createShader(Rect.fromCircle(center: c1, radius: r1)),
    );

    final c2 = Offset(
      size.width * (0.82 - stepRatio * 0.12 + math.cos(angle) * 0.08),
      size.height * (0.76 + math.sin(angle) * 0.06),
    );
    final r2 = size.longestSide * 0.52;
    canvas.drawCircle(
      c2,
      r2,
      Paint()
        ..shader = RadialGradient(
          colors: [
            secondary.withValues(alpha: (0.22 * glowFactor).clamp(0.0, 0.44)),
            Colors.transparent,
          ],
        ).createShader(Rect.fromCircle(center: c2, radius: r2)),
    );
  }

  @override
  bool shouldRepaint(covariant _OnboardingBloomPainter old) =>
      old.angle != angle || old.accent != accent || old.glowFactor != glowFactor || old.stepRatio != stepRatio;
}
