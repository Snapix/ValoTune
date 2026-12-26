import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

class TvNavDestination {
  const TvNavDestination({
    required this.label,
    required this.icon,
    required this.selectedIcon,
  });

  final String label;
  final IconData icon;
  final IconData selectedIcon;
}

/// Google TV Material 3 Collapsible Navigation Drawer:
/// - Collapsed: compact 76dp icon rail with active pill indicator.
/// - Expanded: 244dp drawer overlaid with smooth gradient scrim when any nav item has focus.
/// - 5 concise destinations with consistent icons (zero wrapping, zero mixing).
/// - Deterministic Left/Right D-pad handoff to/from active page content.
class TvNavDrawer extends StatefulWidget {
  const TvNavDrawer({
    super.key,
    required this.selectedIndex,
    required this.onSelect,
    required this.onOpenValo,
    required this.onExitRight,
    required this.itemFocusNodes,
    this.valoFocusNode,
  });

  final int selectedIndex;
  final ValueChanged<int> onSelect;
  final VoidCallback onOpenValo;
  final VoidCallback onExitRight;
  final List<FocusNode> itemFocusNodes;
  final FocusNode? valoFocusNode;

  static const destinations = [
    TvNavDestination(label: 'Home', icon: Icons.home_outlined, selectedIcon: Icons.home_rounded),
    TvNavDestination(label: 'Discover', icon: Icons.explore_outlined, selectedIcon: Icons.explore_rounded),
    TvNavDestination(label: 'Library', icon: Icons.library_music_outlined, selectedIcon: Icons.library_music_rounded),
    TvNavDestination(label: 'Now Playing', icon: Icons.play_circle_outline_rounded, selectedIcon: Icons.play_circle_rounded),
    TvNavDestination(label: 'Settings', icon: Icons.settings_outlined, selectedIcon: Icons.settings_rounded),
  ];

  @override
  State<TvNavDrawer> createState() => _TvNavDrawerState();
}

class _TvNavDrawerState extends State<TvNavDrawer> {
  bool _expanded = false;

  void _checkExpanded() {
    final anyFocused = widget.itemFocusNodes.any((n) => n.hasFocus) ||
        (widget.valoFocusNode?.hasFocus ?? false);
    if (anyFocused != _expanded && mounted) {
      setState(() => _expanded = anyFocused);
    }
  }

  @override
  void initState() {
    super.initState();
    for (final n in widget.itemFocusNodes) {
      n.addListener(_checkExpanded);
    }
    widget.valoFocusNode?.addListener(_checkExpanded);
  }

  @override
  void dispose() {
    for (final n in widget.itemFocusNodes) {
      n.removeListener(_checkExpanded);
    }
    widget.valoFocusNode?.removeListener(_checkExpanded);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    final width = _expanded ? 248.0 : 78.0;

    return Stack(
      children: [
        // Gradient scrim when modal drawer is expanded for crystal legibility
        if (_expanded)
          Positioned.fill(
            child: IgnorePointer(
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 220),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.centerLeft,
                    end: Alignment.centerRight,
                    colors: [
                      Colors.black.withValues(alpha: 0.88),
                      Colors.black.withValues(alpha: 0.55),
                      Colors.transparent,
                    ],
                    stops: const [0.0, 0.35, 1.0],
                  ),
                ),
              ),
            ),
          ),

        AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOutCubic,
          width: width,
          padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 24),
          decoration: BoxDecoration(
            color: _expanded
                ? s.surfaceContainerLow.withValues(alpha: 0.96)
                : s.surface.withValues(alpha: 0.92),
            border: Border(
              right: BorderSide(
                color: s.outlineVariant.withValues(alpha: _expanded ? 0.35 : 0.14),
              ),
            ),
          ),
          child: FocusTraversalGroup(
            policy: OrderedTraversalPolicy(),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Top section: ValoTune logo + wordmark when expanded
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
                  child: Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(11),
                        child: Image.asset('assets/valotune-icon.png', width: 38, height: 38),
                      ),
                      if (_expanded) ...[
                        const SizedBox(width: 12),
                        Flexible(
                          child: Text(
                            'ValoTune',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: s.onSurface,
                              fontSize: 19,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -0.3,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 28),

                // Main destinations
                ...List.generate(TvNavDrawer.destinations.length, (i) {
                  final d = TvNavDrawer.destinations[i];
                  final selected = i == widget.selectedIndex;
                  final node = widget.itemFocusNodes[i];

                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: _TvNavItem(
                      focusNode: node,
                      label: d.label,
                      icon: selected ? d.selectedIcon : d.icon,
                      selected: selected,
                      expanded: _expanded,
                      onPressed: () => widget.onSelect(i),
                      onRight: () {
                        widget.onExitRight();
                        return true;
                      },
                    ),
                  );
                }),

                const Spacer(),

                // Subtle divider separating bottom quick action
                Container(
                  height: 1,
                  margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
                  color: s.outlineVariant.withValues(alpha: 0.25),
                ),

                // Bottom section: Valo Assistant
                _TvNavItem(
                  focusNode: widget.valoFocusNode,
                  label: 'Valo',
                  icon: Icons.auto_awesome_rounded,
                  selected: false,
                  expanded: _expanded,
                  onPressed: widget.onOpenValo,
                  onRight: () {
                    widget.onExitRight();
                    return true;
                  },
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _TvNavItem extends StatefulWidget {
  const _TvNavItem({
    required this.focusNode,
    required this.label,
    required this.icon,
    required this.selected,
    required this.expanded,
    required this.onPressed,
    required this.onRight,
  });

  final FocusNode? focusNode;
  final String label;
  final IconData icon;
  final bool selected;
  final bool expanded;
  final VoidCallback onPressed;
  final bool Function() onRight;

  @override
  State<_TvNavItem> createState() => _TvNavItemState();
}

class _TvNavItemState extends State<_TvNavItem> {
  bool _focused = false;

  bool _isActivate(LogicalKeyboardKey key) =>
      key == LogicalKeyboardKey.select ||
      key == LogicalKeyboardKey.enter ||
      key == LogicalKeyboardKey.numpadEnter ||
      key == LogicalKeyboardKey.gameButtonA;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    final bg = _focused
        ? s.onSurface
        : widget.selected
            ? s.secondaryContainer
            : Colors.transparent;
    final fg = _focused
        ? s.surface
        : widget.selected
            ? s.onSecondaryContainer
            : s.onSurfaceVariant;

    return Focus(
      focusNode: widget.focusNode,
      onFocusChange: (f) => setState(() => _focused = f),
      onKeyEvent: (_, event) {
        if (event is KeyDownEvent || event is KeyRepeatEvent) {
          if (event.logicalKey == LogicalKeyboardKey.arrowRight) {
            return widget.onRight() ? KeyEventResult.handled : KeyEventResult.ignored;
          }
        }
        if (event is KeyDownEvent && _isActivate(event.logicalKey)) {
          widget.onPressed();
          return KeyEventResult.handled;
        }
        return KeyEventResult.ignored;
      },
      child: GestureDetector(
        onTap: widget.onPressed,
        child: AnimatedScale(
          scale: _focused ? 1.05 : 1.0,
          duration: const Duration(milliseconds: 140),
          curve: Curves.easeOutCubic,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 150),
            height: 50,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(999),
              border: _focused
                  ? Border.all(color: Colors.white, width: 2)
                  : null,
            ),
            child: Row(
              mainAxisAlignment:
                  widget.expanded ? MainAxisAlignment.start : MainAxisAlignment.center,
              children: [
                Icon(widget.icon, color: fg, size: 22),
                if (widget.expanded) ...[
                  const SizedBox(width: 14),
                  Flexible(
                    child: Text(
                      widget.label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: fg,
                        fontWeight: (_focused || widget.selected) ? FontWeight.w800 : FontWeight.w600,
                        fontSize: 15,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
