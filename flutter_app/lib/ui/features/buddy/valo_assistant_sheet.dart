import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../../domain/models/buddy_command.dart';
import '../../view_models/app_view_model.dart';

class ValoAssistantSheet extends StatefulWidget {
  const ValoAssistantSheet({super.key, required this.onOpenPlayerView});

  final ValueChanged<String> onOpenPlayerView;

  @override
  State<ValoAssistantSheet> createState() => _ValoAssistantSheetState();
}

class _ValoAssistantSheetState extends State<ValoAssistantSheet> {
  final _ctrl = TextEditingController();
  final List<({String cmd, String reply, bool isError})> _history = [];
  bool _busy = false;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _run(String raw) async {
    final text = raw.trim();
    if (text.isEmpty || _busy) return;
    setState(() => _busy = true);
    var popped = false;
    try {
      final res = await context.read<AppViewModel>().runValoCommand(
            text,
            onOpenPlayer: (view) {
              popped = true;
              if (mounted) Navigator.pop(context);
              widget.onOpenPlayerView(view);
            },
          );
      if (!mounted || popped) return;
      setState(() {
        _history.insert(0, (cmd: text, reply: res, isError: false));
        if (_history.length > 6) _history.removeLast();
        _busy = false;
      });
      _ctrl.clear();
    } catch (e) {
      if (!mounted || popped) return;
      setState(() {
        _history.insert(
          0,
          (cmd: text, reply: 'Command failed: ${e.toString().replaceFirst('Exception: ', '')}', isError: true),
        );
        if (_history.length > 6) _history.removeLast();
        _busy = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final latest = _history.firstOrNull;

    return Padding(
      padding: EdgeInsets.fromLTRB(20, 8, 20, MediaQuery.viewInsetsOf(context).bottom + 24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Image.asset('assets/valotune-icon.png', width: 40, height: 40),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Valo Assistant', style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                    Text(
                      'Instant playback, queue, search, lyrics & theme commands',
                      style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
              if (_history.isNotEmpty)
                IconButton(
                  tooltip: 'Clear history',
                  icon: const Icon(Icons.delete_sweep_outlined, size: 20),
                  onPressed: () => setState(() => _history.clear()),
                ),
            ],
          ),
          const SizedBox(height: 14),
          AnimatedContainer(
            duration: const Duration(milliseconds: 220),
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: latest?.isError == true
                  ? scheme.errorContainer.withValues(alpha: 0.7)
                  : scheme.surfaceContainerHigh,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: latest?.isError == true
                    ? scheme.error.withValues(alpha: 0.4)
                    : scheme.outlineVariant.withValues(alpha: 0.25),
              ),
            ),
            child: _busy
                ? const Row(
                    children: [
                      SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
                      SizedBox(width: 10),
                      Text('Running command…'),
                    ],
                  )
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        latest?.reply ?? 'Try "play lofi chill", "open lyrics", "open 3d lyrics", "volume 60", or "dark mode".',
                        style: TextStyle(
                          color: latest?.isError == true ? scheme.onErrorContainer : scheme.onSurface,
                          fontWeight: latest != null ? FontWeight.w600 : FontWeight.w400,
                        ),
                      ),
                      if (_history.length > 1) ...[
                        const SizedBox(height: 8),
                        ..._history.skip(1).take(3).map(
                              (h) => Padding(
                                padding: const EdgeInsets.only(top: 3),
                                child: Text(
                                  '• ${h.cmd} → ${h.reply}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
                                ),
                              ),
                            ),
                      ],
                    ],
                  ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _ctrl,
                  autofocus: true,
                  textInputAction: TextInputAction.send,
                  onSubmitted: _run,
                  decoration: const InputDecoration(
                    hintText: 'Ask Valo to play, skip, theme, open 3D lyrics…',
                    prefixIcon: Icon(Icons.auto_awesome_rounded, size: 18),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(
                onPressed: _busy ? null : () => _run(_ctrl.text),
                child: const Text('Run'),
              ),
            ],
          ),
          const SizedBox(height: 12),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: kValoPresetCommands.map((cmd) {
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ActionChip(
                    label: Text(cmd.label),
                    onPressed: _busy ? null : () => _run(cmd.command),
                  ),
                );
              }).toList(),
            ),
          ),
        ],
      ),
    );
  }
}
