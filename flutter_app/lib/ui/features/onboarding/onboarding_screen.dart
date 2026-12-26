import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../../domain/models/app_settings.dart';
import '../../view_models/app_view_model.dart';

/// 7-step onboarding flow mirroring ValoTune web.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  int _step = 0;
  final _nameCtrl = TextEditingController();
  bool _buddyChoice = false;

  @override
  void dispose() {
    _nameCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final appVm = context.watch<AppViewModel>();
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      backgroundColor: scheme.surface,
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                children: [
                  Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(10),
                        child: Image.asset('assets/valotune-icon.png', width: 32, height: 32),
                      ),
                      const SizedBox(width: 10),
                      RichText(
                        text: TextSpan(
                          style: textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.w800,
                            color: scheme.onSurface,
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
                      Text('${_step + 1} / 7', style: textTheme.labelLarge?.copyWith(color: scheme.onSurfaceVariant)),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: List.generate(7, (i) {
                      return Expanded(
                        child: Container(
                          height: 4,
                          margin: const EdgeInsets.symmetric(horizontal: 2),
                          decoration: BoxDecoration(
                            color: i <= _step ? scheme.primary : scheme.surfaceContainerHighest,
                            borderRadius: BorderRadius.circular(99),
                          ),
                        ),
                      );
                    }),
                  ),
                  const Spacer(),
                  AnimatedSwitcher(
                    duration: const Duration(milliseconds: 260),
                    child: Container(
                      key: ValueKey(_step),
                      width: double.infinity,
                      padding: const EdgeInsets.all(28),
                      decoration: BoxDecoration(
                        color: scheme.surfaceContainer,
                        borderRadius: BorderRadius.circular(28),
                        border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.45)),
                      ),
                      child: _buildStepBody(context, appVm, scheme, textTheme),
                    ),
                  ),
                  const Spacer(),
                  Row(
                    children: [
                      if (_step > 0)
                        OutlinedButton(
                          onPressed: () => setState(() => _step -= 1),
                          child: const Text('Back'),
                        ),
                      const Spacer(),
                      FilledButton.icon(
                        onPressed: () async {
                          if (_step == 3 && _nameCtrl.text.trim().isEmpty) {
                            _nameCtrl.text = 'Listener';
                          }
                          if (_step < 6) {
                            setState(() => _step += 1);
                          } else {
                            await appVm.completeOnboarding(
                              name: _nameCtrl.text.trim().isEmpty ? 'Listener' : _nameCtrl.text.trim(),
                              enableBuddy: _buddyChoice,
                            );
                          }
                        },
                        icon: Icon(_step == 6 ? Icons.play_arrow_rounded : Icons.arrow_forward_rounded),
                        label: Text(_step == 6 ? 'Start listening' : 'Next'),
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

  Widget _buildStepBody(BuildContext context, AppViewModel appVm, ColorScheme scheme, TextTheme textTheme) {
    switch (_step) {
      case 0:
        return Column(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(24),
              child: Image.asset('assets/valotune-icon.png', width: 92, height: 92),
            ),
            const SizedBox(height: 20),
            Text('Welcome to ValoTune.', style: textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w700), textAlign: TextAlign.center),
            const SizedBox(height: 10),
            Text('Your music, your space. Cross-platform Material 3 listening.', style: textTheme.bodyLarge?.copyWith(color: scheme.onSurfaceVariant), textAlign: TextAlign.center),
          ],
        );
      case 1:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Music without the noise.', style: textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            Text('Ad-free, privacy-conscious, and local-first. No account or login required.', style: textTheme.bodyLarge?.copyWith(color: scheme.onSurfaceVariant)),
            const SizedBox(height: 18),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: const [
                Chip(avatar: Icon(Icons.block_rounded, size: 16), label: Text('No ads')),
                Chip(avatar: Icon(Icons.lock_open_rounded, size: 16), label: Text('No login')),
                Chip(avatar: Icon(Icons.lyrics_rounded, size: 16), label: Text('Synced & 3D lyrics')),
              ],
            ),
          ],
        );
      case 2:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Choose your accent.', style: textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 10),
            Text('Default uses the Material Theme blue palette from your theme file.', style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant)),
            const SizedBox(height: 20),
            Wrap(
              spacing: 12,
              runSpacing: 12,
              children: AppSettings.accentSwatches.map((hex) {
                final selected = appVm.settings.accent == hex;
                final color = hex == 'theme'
                    ? const Color(0xff415f91)
                    : Color(0xFF000000 | int.parse(hex.replaceFirst('#', ''), radix: 16));
                return GestureDetector(
                  onTap: () => appVm.updateSettings(appVm.settings.copyWith(accent: hex)),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 180),
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: color,
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: selected ? scheme.onSurface : Colors.transparent,
                        width: 3,
                      ),
                    ),
                    child: selected ? const Icon(Icons.check_rounded, color: Colors.white) : null,
                  ),
                );
              }).toList(),
            ),
          ],
        );
      case 3:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('What should we call you?', style: textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 10),
            Text('Stays locally on this device.', style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant)),
            const SizedBox(height: 18),
            TextField(
              controller: _nameCtrl,
              maxLength: 24,
              decoration: const InputDecoration(hintText: 'Your name', prefixIcon: Icon(Icons.person_outline_rounded)),
            ),
          ],
        );
      case 4:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('A note from the creator.', style: textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            Text('ValoTune is made by Snappy / Girish.', style: textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            Text(
              'Built independently to give listeners a clean, ad-free, expressive music experience across web, desktop, and mobile — inspired by Material 3 Expressive and ArchiveTune.',
              style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
            ),
          ],
        );
      case 5:
        return Column(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(20),
              child: Image.asset('assets/valotune-icon.png', width: 64, height: 64),
            ),
            const SizedBox(height: 14),
            Text('Meet Valo.', style: textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            Text(
              'Valo is your built-in command assistant for playback, playlists, lyrics, and theme controls — zero API keys needed.',
              textAlign: TextAlign.center,
              style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
            ),
            const SizedBox(height: 16),
            SegmentedButton<bool>(
              segments: const [
                ButtonSegment(value: false, label: Text('Not now')),
                ButtonSegment(value: true, label: Text('Enable Valo')),
              ],
              selected: {_buddyChoice},
              onSelectionChanged: (s) => setState(() => _buddyChoice = s.first),
            ),
          ],
        );
      default:
        final displayName = _nameCtrl.text.trim().isEmpty ? 'Listener' : _nameCtrl.text.trim();
        return Column(
          children: [
            CircleAvatar(
              radius: 36,
              backgroundColor: scheme.primaryContainer,
              child: Icon(Icons.music_note_rounded, size: 36, color: scheme.onPrimaryContainer),
            ),
            const SizedBox(height: 16),
            Text('Welcome, $displayName!', style: textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700), textAlign: TextAlign.center),
            const SizedBox(height: 8),
            Text('Your setup is complete. Discover something worth listening to.', textAlign: TextAlign.center, style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant)),
          ],
        );
    }
  }
}
