import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../../domain/models/app_settings.dart';
import '../../view_models/app_view_model.dart';

/// Clean, authentic Material 3 first-time setup using the transparent white mascot
/// (zero box/corners/heavy glow) with two clear color modes:
/// Default/Device theme vs Dynamic Poster Colors per song.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  static const _totalSteps = 4;

  final _nameCtrl = TextEditingController();
  int _step = 0;
  bool _buddyChoice = true;
  bool _finishing = false;

  @override
  void dispose() {
    _nameCtrl.dispose();
    super.dispose();
  }

  void _go(int next) {
    setState(() => _step = next.clamp(0, _totalSteps - 1));
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final settings = appVm.settings;
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      backgroundColor: scheme.surface,
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(24, 20, 24, 24),
              child: Column(
                children: [
                  Row(
                    children: [
                      Image.asset(
                        'assets/valotune-mascot.png',
                        width: 30,
                        fit: BoxFit.contain,
                        color: scheme.onSurface,
                      ),
                      const SizedBox(width: 10),
                      Text.rich(
                        TextSpan(
                          style: textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: scheme.onSurface,
                            letterSpacing: -0.4,
                          ),
                          children: [
                            const TextSpan(text: 'valo'),
                            TextSpan(
                              text: 'tune',
                              style: TextStyle(fontWeight: FontWeight.w400, color: scheme.primary),
                            ),
                          ],
                        ),
                      ),
                      const Spacer(),
                      Text(
                        '${_step + 1} / $_totalSteps',
                        style: textTheme.labelMedium?.copyWith(color: scheme.onSurfaceVariant),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: List.generate(_totalSteps, (i) {
                      return Expanded(
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 220),
                          height: 4,
                          margin: const EdgeInsets.symmetric(horizontal: 3),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(99),
                            color: i <= _step ? scheme.primary : scheme.surfaceContainerHighest,
                          ),
                        ),
                      );
                    }),
                  ),
                  Expanded(
                    child: Center(
                      child: SingleChildScrollView(
                        child: AnimatedSwitcher(
                          duration: const Duration(milliseconds: 240),
                          child: Container(
                            key: ValueKey(_step),
                            width: double.infinity,
                            padding: const EdgeInsets.all(24),
                            decoration: BoxDecoration(
                              color: scheme.surfaceContainerLow,
                              borderRadius: BorderRadius.circular(24),
                              border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.4)),
                            ),
                            child: _buildStep(appVm, settings, scheme, textTheme),
                          ),
                        ),
                      ),
                    ),
                  ),
                  Row(
                    children: [
                      if (_step > 0)
                        OutlinedButton(
                          onPressed: _finishing ? null : () => _go(_step - 1),
                          child: const Text('Back'),
                        )
                      else
                        TextButton(
                          onPressed: _finishing
                              ? null
                              : () async {
                                  setState(() => _finishing = true);
                                  await appVm.completeOnboarding(name: 'Listener', enableBuddy: true);
                                },
                          child: const Text('Skip'),
                        ),
                      const Spacer(),
                      FilledButton(
                        onPressed: _finishing
                            ? null
                            : () async {
                                if (_step < _totalSteps - 1) {
                                  _go(_step + 1);
                                } else {
                                  setState(() => _finishing = true);
                                  final name = _nameCtrl.text.trim().isEmpty ? 'Listener' : _nameCtrl.text.trim();
                                  await appVm.completeOnboarding(name: name, enableBuddy: _buddyChoice);
                                }
                              },
                        child: Text(_step == _totalSteps - 1 ? 'Start listening' : 'Continue'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildStep(
    AppViewModel appVm,
    AppSettings settings,
    ColorScheme scheme,
    TextTheme textTheme,
  ) {
    switch (_step) {
      case 0:
        return Column(
          children: [
            const SizedBox(height: 8),
            Image.asset(
              'assets/valotune-mascot.png',
              width: 108,
              fit: BoxFit.contain,
              color: scheme.onSurface,
            ),
            const SizedBox(height: 22),
            Text(
              'Welcome to ValoTune',
              style: textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              'Ad-free music player with synced lyrics, Android Auto, and TV mode. No account needed.',
              style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
              textAlign: TextAlign.center,
            ),
          ],
        );

      case 1:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Color mode',
              style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 6),
            Text(
              'Choose between your default theme or colors matched to each song’s cover art.',
              style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
            ),
            const SizedBox(height: 16),
            _OptionTile(
              selected: !settings.dynamicPlayerColors,
              icon: Icons.palette_outlined,
              title: 'Default / System theme',
              subtitle: 'Uses the clean Material theme & your accent palette.',
              scheme: scheme,
              onTap: () => appVm.updateSettings(settings.copyWith(dynamicPlayerColors: false)),
            ),
            const SizedBox(height: 10),
            _OptionTile(
              selected: settings.dynamicPlayerColors,
              icon: Icons.album_outlined,
              title: 'Dynamic poster colors',
              subtitle: 'Adapts the entire app colors from each playing song’s artwork.',
              scheme: scheme,
              onTap: () => appVm.updateSettings(settings.copyWith(dynamicPlayerColors: true)),
            ),
            const SizedBox(height: 14),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                ChoiceChip(
                  label: const Text('System'),
                  selected: settings.theme == 'system',
                  onSelected: (_) => appVm.updateSettings(settings.copyWith(theme: 'system', amoledBlack: false)),
                ),
                ChoiceChip(
                  label: const Text('Dark'),
                  selected: settings.theme == 'dark' && !settings.amoledBlack,
                  onSelected: (_) => appVm.updateSettings(settings.copyWith(theme: 'dark', amoledBlack: false)),
                ),
                ChoiceChip(
                  label: const Text('AMOLED'),
                  selected: settings.theme == 'dark' && settings.amoledBlack,
                  onSelected: (_) => appVm.updateSettings(settings.copyWith(theme: 'dark', amoledBlack: true)),
                ),
                ChoiceChip(
                  label: const Text('Light'),
                  selected: settings.theme == 'light',
                  onSelected: (_) => appVm.updateSettings(settings.copyWith(theme: 'light')),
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
              'Audio quality',
              style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 12),
            for (final opt in const [
              ('high', 'High', 'Best bitrate Opus / M4A.', Icons.graphic_eq_rounded),
              ('balanced', 'Balanced', '128 kbps — fast start on mobile data.', Icons.speed_rounded),
              ('saver', 'Data saver', 'Lowest bandwidth for weak signal.', Icons.data_saver_on_rounded),
            ])
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: _OptionTile(
                  selected: settings.audioQuality == opt.$1,
                  icon: opt.$4,
                  title: opt.$2,
                  subtitle: opt.$3,
                  scheme: scheme,
                  onTap: () => appVm.updateSettings(settings.copyWith(audioQuality: opt.$1)),
                ),
              ),
          ],
        );

      default:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Almost ready',
              style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _nameCtrl,
              maxLength: 24,
              decoration: const InputDecoration(
                labelText: 'Display name (local only)',
                hintText: 'Listener',
                prefixIcon: Icon(Icons.person_outline_rounded),
              ),
            ),
            const SizedBox(height: 8),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Enable Valo command helper'),
              subtitle: const Text('Quick local commands for playback & lyrics.'),
              value: _buddyChoice,
              onChanged: (v) => setState(() => _buddyChoice = v),
            ),
          ],
        );
    }
  }
}

class _OptionTile extends StatelessWidget {
  const _OptionTile({
    required this.selected,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.scheme,
    required this.onTap,
  });

  final bool selected;
  final IconData icon;
  final String title;
  final String subtitle;
  final ColorScheme scheme;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? scheme.primaryContainer.withValues(alpha: 0.55) : scheme.surfaceContainer,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Icon(icon, color: selected ? scheme.primary : scheme.onSurfaceVariant),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
                    Text(subtitle, style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant)),
                  ],
                ),
              ),
              Icon(
                selected ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded,
                color: selected ? scheme.primary : scheme.outline,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
