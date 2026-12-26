import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../domain/models/song.dart';
import '../core/widgets/expressive_motion.dart';
import '../core/widgets/song_artwork.dart';

/// Core focusable wrapper tailored for Android TV D-pad navigation:
/// - Zero invisible focus: triggers `onFocusChanged` cleanly and scrolls itself
///   into view using `Scrollable.ensureVisible` whenever focused.
/// - Handles `Select` / `Enter` / `NumpadEnter` / `GameButtonA` cleanly.
/// - Supports optional directional overrides (`onLeft`, `onRight`, `onUp`, `onDown`)
///   so leftmost items jump straight into the TV Navigation Drawer without glitches.
class TvFocusable extends StatefulWidget {
  const TvFocusable({
    super.key,
    required this.child,
    required this.onPressed,
    this.focusNode,
    this.autofocus = false,
    this.scrollAlignment = 0.35,
    this.onFocusChanged,
    this.onLeft,
    this.onRight,
    this.onUp,
    this.onDown,
    this.semanticLabel,
    this.builder,
  });

  final Widget? child;
  final VoidCallback onPressed;
  final FocusNode? focusNode;
  final bool autofocus;
  final double scrollAlignment;
  final ValueChanged<bool>? onFocusChanged;
  final bool Function()? onLeft;
  final bool Function()? onRight;
  final bool Function()? onUp;
  final bool Function()? onDown;
  final String? semanticLabel;
  final Widget Function(BuildContext context, bool focused, bool pressed)? builder;

  @override
  State<TvFocusable> createState() => _TvFocusableState();
}

class _TvFocusableState extends State<TvFocusable> {
  FocusNode? _ownedNode;
  FocusNode get _node => widget.focusNode ?? (_ownedNode ??= FocusNode());
  bool _focused = false;
  bool _pressed = false;

  @override
  void initState() {
    super.initState();
    _focused = _node.hasFocus;
  }

  @override
  void dispose() {
    _ownedNode?.dispose();
    super.dispose();
  }

  bool _isActivateKey(LogicalKeyboardKey key) =>
      key == LogicalKeyboardKey.select ||
      key == LogicalKeyboardKey.enter ||
      key == LogicalKeyboardKey.numpadEnter ||
      key == LogicalKeyboardKey.space ||
      key == LogicalKeyboardKey.gameButtonA;

  void _trigger() {
    if (!mounted) return;
    setState(() => _pressed = true);
    widget.onPressed();
    Future.delayed(const Duration(milliseconds: 110), () {
      if (mounted) setState(() => _pressed = false);
    });
  }

  void _handleFocus(bool focused) {
    if (_focused == focused) return;
    setState(() => _focused = focused);
    widget.onFocusChanged?.call(focused);
    if (focused) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || !_node.hasFocus) return;
        final scrollable = Scrollable.maybeOf(context);
        if (scrollable != null) {
          Scrollable.ensureVisible(
            context,
            alignment: widget.scrollAlignment,
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
          );
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final content = widget.builder != null
        ? widget.builder!(context, _focused, _pressed)
        : (widget.child ?? const SizedBox.shrink());

    return Semantics(
      button: true,
      label: widget.semanticLabel,
      child: Focus(
        focusNode: _node,
        autofocus: widget.autofocus,
        onFocusChange: _handleFocus,
        onKeyEvent: (node, event) {
          if (event is KeyDownEvent || event is KeyRepeatEvent) {
            final key = event.logicalKey;
            if (key == LogicalKeyboardKey.arrowLeft && widget.onLeft != null) {
              if (widget.onLeft!()) return KeyEventResult.handled;
            } else if (key == LogicalKeyboardKey.arrowRight && widget.onRight != null) {
              if (widget.onRight!()) return KeyEventResult.handled;
            } else if (key == LogicalKeyboardKey.arrowUp && widget.onUp != null) {
              if (widget.onUp!()) return KeyEventResult.handled;
            } else if (key == LogicalKeyboardKey.arrowDown && widget.onDown != null) {
              if (widget.onDown!()) return KeyEventResult.handled;
            }
          }
          if (event is KeyDownEvent && _isActivateKey(event.logicalKey)) {
            _trigger();
            return KeyEventResult.handled;
          }
          return KeyEventResult.ignored;
        },
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: (_) => setState(() => _pressed = true),
          onTapCancel: () => setState(() => _pressed = false),
          onTapUp: (_) {
            setState(() => _pressed = false);
            if (!_node.hasFocus) _node.requestFocus();
            widget.onPressed();
          },
          child: content,
        ),
      ),
    );
  }
}

/// TV Filled Button — Material 3 TV spec:
/// fully rounded pill, solid fill, 1.1x scale on focus, single-line sentence case label.
class TvFilledButton extends StatelessWidget {
  const TvFilledButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.focusNode,
    this.autofocus = false,
    this.onLeft,
    this.onRight,
    this.onUp,
    this.onDown,
    this.scheme,
  });

  final String label;
  final VoidCallback onPressed;
  final IconData? icon;
  final FocusNode? focusNode;
  final bool autofocus;
  final bool Function()? onLeft;
  final bool Function()? onRight;
  final bool Function()? onUp;
  final bool Function()? onDown;
  final ColorScheme? scheme;

  @override
  Widget build(BuildContext context) {
    final s = scheme ?? Theme.of(context).colorScheme;
    return TvFocusable(
      focusNode: focusNode,
      autofocus: autofocus,
      onPressed: onPressed,
      onLeft: onLeft,
      onRight: onRight,
      onUp: onUp,
      onDown: onDown,
      semanticLabel: label,
      child: null,
      builder: (context, focused, pressed) {
        final scale = pressed ? 0.96 : (focused ? 1.10 : 1.0);
        final bg = focused ? s.primary : s.primaryContainer;
        final fg = focused ? s.onPrimary : s.onPrimaryContainer;
        return AnimatedScale(
          scale: scale,
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOutCubic,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 12),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(
                color: focused ? Colors.white.withValues(alpha: 0.9) : Colors.transparent,
                width: 2.2,
              ),
              boxShadow: focused
                  ? [
                      BoxShadow(
                        color: s.primary.withValues(alpha: 0.50),
                        blurRadius: 20,
                        spreadRadius: 1,
                      ),
                    ]
                  : null,
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (icon != null) ...[
                  Icon(icon, color: fg, size: 20),
                  const SizedBox(width: 8),
                ],
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: fg,
                    fontWeight: FontWeight.w700,
                    fontSize: 15,
                    letterSpacing: 0.1,
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// TV Outlined Button — medium emphasis, pill shape, gains stroke + fill on focus, 1.1x scale.
class TvOutlinedButton extends StatelessWidget {
  const TvOutlinedButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.selected = false,
    this.focusNode,
    this.autofocus = false,
    this.onLeft,
    this.onRight,
    this.onUp,
    this.onDown,
    this.scheme,
  });

  final String label;
  final VoidCallback onPressed;
  final IconData? icon;
  final bool selected;
  final FocusNode? focusNode;
  final bool autofocus;
  final bool Function()? onLeft;
  final bool Function()? onRight;
  final bool Function()? onUp;
  final bool Function()? onDown;
  final ColorScheme? scheme;

  @override
  Widget build(BuildContext context) {
    final s = scheme ?? Theme.of(context).colorScheme;
    return TvFocusable(
      focusNode: focusNode,
      autofocus: autofocus,
      onPressed: onPressed,
      onLeft: onLeft,
      onRight: onRight,
      onUp: onUp,
      onDown: onDown,
      semanticLabel: label,
      child: null,
      builder: (context, focused, pressed) {
        final scale = pressed ? 0.96 : (focused ? 1.10 : 1.0);
        final bg = focused
            ? s.onSurface
            : selected
                ? s.secondaryContainer
                : s.surfaceContainerHigh.withValues(alpha: 0.35);
        final fg = focused
            ? s.surface
            : selected
                ? s.onSecondaryContainer
                : s.onSurface;
        return AnimatedScale(
          scale: scale,
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOutCubic,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 11),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(
                color: focused
                    ? Colors.white
                    : selected
                        ? s.primary.withValues(alpha: 0.65)
                        : s.outline.withValues(alpha: 0.55),
                width: focused ? 2.2 : 1.3,
              ),
              boxShadow: focused
                  ? [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.45),
                        blurRadius: 16,
                        offset: const Offset(0, 6),
                      ),
                    ]
                  : null,
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (icon != null) ...[
                  Icon(icon, color: fg, size: 19),
                  const SizedBox(width: 8),
                ],
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: fg,
                    fontWeight: FontWeight.w600,
                    fontSize: 14.5,
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// TV Icon Button / Outline Icon Button — circular, three sizes, 1.1x focus scale.
class TvIconButton extends StatelessWidget {
  const TvIconButton({
    super.key,
    required this.icon,
    required this.onPressed,
    this.tooltip,
    this.outlined = false,
    this.filled = false,
    this.active = false,
    this.size = 48,
    this.iconSize = 22,
    this.focusNode,
    this.autofocus = false,
    this.onLeft,
    this.onRight,
    this.onUp,
    this.onDown,
    this.scheme,
  });

  final IconData icon;
  final VoidCallback onPressed;
  final String? tooltip;
  final bool outlined;
  final bool filled;
  final bool active;
  final double size;
  final double iconSize;
  final FocusNode? focusNode;
  final bool autofocus;
  final bool Function()? onLeft;
  final bool Function()? onRight;
  final bool Function()? onUp;
  final bool Function()? onDown;
  final ColorScheme? scheme;

  @override
  Widget build(BuildContext context) {
    final s = scheme ?? Theme.of(context).colorScheme;
    return TvFocusable(
      focusNode: focusNode,
      autofocus: autofocus,
      onPressed: onPressed,
      onLeft: onLeft,
      onRight: onRight,
      onUp: onUp,
      onDown: onDown,
      semanticLabel: tooltip,
      child: null,
      builder: (context, focused, pressed) {
        final scale = pressed ? 0.94 : (focused ? 1.12 : 1.0);
        final bg = focused
            ? (filled ? s.primary : s.onSurface)
            : filled
                ? s.primaryContainer
                : active
                    ? s.secondaryContainer
                    : s.surfaceContainerHigh.withValues(alpha: outlined ? 0.2 : 0.55);
        final fg = focused
            ? (filled ? s.onPrimary : s.surface)
            : filled
                ? s.onPrimaryContainer
                : active
                    ? s.primary
                    : s.onSurface;
        return AnimatedScale(
          scale: scale,
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOutCubic,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            width: size,
            height: size,
            decoration: BoxDecoration(
              color: bg,
              shape: BoxShape.circle,
              border: Border.all(
                color: focused
                    ? Colors.white.withValues(alpha: 0.95)
                    : outlined
                        ? s.outline.withValues(alpha: 0.6)
                        : Colors.transparent,
                width: focused ? 2.4 : 1.3,
              ),
              boxShadow: focused
                  ? [
                      BoxShadow(
                        color: (filled ? s.primary : Colors.white).withValues(alpha: 0.35),
                        blurRadius: 18,
                      ),
                    ]
                  : null,
            ),
            child: Icon(icon, color: fg, size: iconSize),
          ),
        );
      },
    );
  }
}

/// TV Wide Button — Material 3 TV spec: 12dp rounded corners, leading icon + title + subtitle anchored left.
class TvWideButton extends StatelessWidget {
  const TvWideButton({
    super.key,
    required this.title,
    required this.onPressed,
    this.subtitle,
    this.icon,
    this.trailing,
    this.focusNode,
    this.autofocus = false,
    this.width,
    this.onLeft,
    this.onRight,
    this.onUp,
    this.onDown,
    this.accent,
  });

  final String title;
  final String? subtitle;
  final IconData? icon;
  final Widget? trailing;
  final VoidCallback onPressed;
  final FocusNode? focusNode;
  final bool autofocus;
  final double? width;
  final bool Function()? onLeft;
  final bool Function()? onRight;
  final bool Function()? onUp;
  final bool Function()? onDown;
  final Color? accent;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    final a = accent ?? s.primary;
    return TvFocusable(
      focusNode: focusNode,
      autofocus: autofocus,
      onPressed: onPressed,
      onLeft: onLeft,
      onRight: onRight,
      onUp: onUp,
      onDown: onDown,
      semanticLabel: title,
      child: null,
      builder: (context, focused, pressed) {
        final scale = pressed ? 0.98 : (focused ? 1.05 : 1.0);
        return AnimatedScale(
          scale: scale,
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOutCubic,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            width: width,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
            decoration: BoxDecoration(
              color: focused ? s.onSurface : s.surfaceContainerHigh,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: focused ? Colors.white : s.outlineVariant.withValues(alpha: 0.25),
                width: focused ? 2.2 : 1.0,
              ),
              boxShadow: focused
                  ? [
                      BoxShadow(
                        color: a.withValues(alpha: 0.30),
                        blurRadius: 18,
                      ),
                    ]
                  : null,
            ),
            child: Row(
              children: [
                if (icon != null) ...[
                  Container(
                    width: 38,
                    height: 38,
                    decoration: BoxDecoration(
                      color: focused ? a.withValues(alpha: 0.16) : a.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(icon, color: focused ? s.surface : a, size: 21),
                  ),
                  const SizedBox(width: 14),
                ],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: focused ? s.surface : s.onSurface,
                          fontWeight: FontWeight.w700,
                          fontSize: 15,
                        ),
                      ),
                      if (subtitle != null && subtitle!.isNotEmpty)
                        Text(
                          subtitle!,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: focused
                                ? s.surface.withValues(alpha: 0.78)
                                : s.onSurfaceVariant,
                            fontSize: 12.5,
                          ),
                        ),
                    ],
                  ),
                ),
                if (trailing != null) ...[
                  const SizedBox(width: 10),
                  trailing!,
                ],
              ],
            ),
          ),
        );
      },
    );
  }
}

/// TV Standard 1:1 Square Card for Songs & Albums (strictly 1:1 aspect ratio per user request!).
/// Scales 1.08x on D-pad focus with bright border, soft glow, and auto-scrolls into view.
class TvSquareCard extends StatelessWidget {
  const TvSquareCard({
    super.key,
    required this.title,
    required this.subtitle,
    required this.imageUrl,
    required this.onPressed,
    this.videoId,
    this.width = 180,
    this.isActive = false,
    this.isPlaying = false,
    this.circular = false,
    this.focusNode,
    this.onLeft,
    this.onRight,
    this.onUp,
    this.onDown,
  });

  final String title;
  final String subtitle;
  final String imageUrl;
  final String? videoId;
  final double width;
  final bool isActive;
  final bool isPlaying;
  final bool circular;
  final VoidCallback onPressed;
  final FocusNode? focusNode;
  final bool Function()? onLeft;
  final bool Function()? onRight;
  final bool Function()? onUp;
  final bool Function()? onDown;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    final radius = circular ? width / 2 : 14.0;

    return TvFocusable(
      focusNode: focusNode,
      onPressed: onPressed,
      onLeft: onLeft,
      onRight: onRight,
      onUp: onUp,
      onDown: onDown,
      semanticLabel: '$title, $subtitle',
      child: null,
      builder: (context, focused, pressed) {
        final scale = pressed ? 0.96 : (focused ? 1.08 : 1.0);
        return SizedBox(
          width: width,
          child: Column(
            crossAxisAlignment: circular ? CrossAxisAlignment.center : CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              AnimatedScale(
                scale: scale,
                duration: const Duration(milliseconds: 180),
                curve: Curves.easeOutCubic,
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  width: width,
                  height: width, // Strict 1:1 aspect ratio
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(radius),
                    border: Border.all(
                      color: focused
                          ? Colors.white
                          : isActive
                              ? s.primary
                              : Colors.white.withValues(alpha: 0.08),
                      width: focused ? 3.0 : (isActive ? 2.2 : 1.0),
                    ),
                    boxShadow: focused
                        ? [
                            BoxShadow(
                              color: s.primary.withValues(alpha: 0.48),
                              blurRadius: 24,
                              spreadRadius: 1,
                              offset: const Offset(0, 8),
                            ),
                            BoxShadow(
                              color: Colors.black.withValues(alpha: 0.55),
                              blurRadius: 16,
                              offset: const Offset(0, 10),
                            ),
                          ]
                        : [
                            BoxShadow(
                              color: Colors.black.withValues(alpha: 0.28),
                              blurRadius: 10,
                              offset: const Offset(0, 4),
                            ),
                          ],
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      SongArtwork(
                        url: imageUrl,
                        videoId: videoId,
                        fallbackText: title,
                        size: width,
                        borderRadius: radius,
                        fallbackIcon: circular ? Icons.person_rounded : Icons.music_note_rounded,
                        expand: true,
                      ),
                      if (isActive || focused)
                        DecoratedBox(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.topCenter,
                              end: Alignment.bottomCenter,
                              colors: [
                                Colors.transparent,
                                Colors.black.withValues(alpha: focused ? 0.36 : 0.22),
                              ],
                            ),
                          ),
                        ),
                      if (isActive)
                        Positioned(
                          right: 10,
                          bottom: 10,
                          child: Container(
                            padding: const EdgeInsets.all(7),
                            decoration: BoxDecoration(
                              color: s.primary,
                              shape: BoxShape.circle,
                            ),
                            child: PlayingEqIndicator(
                              playing: isPlaying,
                              color: s.onPrimary,
                              size: 14,
                            ),
                          ),
                        )
                      else if (focused && !circular)
                        Positioned(
                          right: 10,
                          bottom: 10,
                          child: Container(
                            padding: const EdgeInsets.all(7),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              shape: BoxShape.circle,
                            ),
                            child: Icon(Icons.play_arrow_rounded, color: s.surface, size: 18),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Text(
                title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: circular ? TextAlign.center : TextAlign.start,
                style: TextStyle(
                  color: focused ? Colors.white : s.onSurface,
                  fontWeight: focused ? FontWeight.w800 : FontWeight.w700,
                  fontSize: 14.5,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: circular ? TextAlign.center : TextAlign.start,
                style: TextStyle(
                  color: focused ? s.primary : s.onSurfaceVariant,
                  fontSize: 12.5,
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

/// TV List Item — Material 3 TV spec:
/// NO container background when unfocused; gains subtle rounded container + border + scale ONLY on focus.
/// Never nests buttons inside the list item to avoid confusing D-pad focus.
class TvListItem extends StatelessWidget {
  const TvListItem({
    super.key,
    required this.title,
    required this.onPressed,
    this.subtitle,
    this.overline,
    this.leadingIcon,
    this.artworkUrl,
    this.videoId,
    this.selected = false,
    this.trailing,
    this.focusNode,
    this.autofocus = false,
    this.onLeft,
    this.onRight,
    this.onUp,
    this.onDown,
  });

  final String title;
  final String? subtitle;
  final String? overline;
  final IconData? leadingIcon;
  final String? artworkUrl;
  final String? videoId;
  final bool selected;
  final Widget? trailing;
  final VoidCallback onPressed;
  final FocusNode? focusNode;
  final bool autofocus;
  final bool Function()? onLeft;
  final bool Function()? onRight;
  final bool Function()? onUp;
  final bool Function()? onDown;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    return TvFocusable(
      focusNode: focusNode,
      autofocus: autofocus,
      onPressed: onPressed,
      onLeft: onLeft,
      onRight: onRight,
      onUp: onUp,
      onDown: onDown,
      semanticLabel: title,
      child: null,
      builder: (context, focused, pressed) {
        final scale = pressed ? 0.985 : (focused ? 1.02 : 1.0);
        return AnimatedScale(
          scale: scale,
          duration: const Duration(milliseconds: 150),
          curve: Curves.easeOutCubic,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 150),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
            decoration: BoxDecoration(
              color: focused
                  ? s.surfaceContainerHighest
                  : selected
                      ? s.secondaryContainer.withValues(alpha: 0.45)
                      : Colors.transparent,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: focused
                    ? Colors.white.withValues(alpha: 0.9)
                    : selected
                        ? s.primary.withValues(alpha: 0.4)
                        : Colors.transparent,
                width: focused ? 2.0 : 1.0,
              ),
            ),
            child: Row(
              children: [
                if (artworkUrl != null) ...[
                  SongArtwork(
                    url: artworkUrl!,
                    videoId: videoId,
                    fallbackText: title,
                    size: 46,
                    borderRadius: 10,
                  ),
                  const SizedBox(width: 14),
                ] else if (leadingIcon != null) ...[
                  Icon(
                    leadingIcon,
                    size: 22,
                    color: focused
                        ? s.primary
                        : selected
                            ? s.primary
                            : s.onSurfaceVariant,
                  ),
                  const SizedBox(width: 14),
                ],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (overline != null && overline!.isNotEmpty)
                        Text(
                          overline!.toUpperCase(),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: s.primary,
                            fontSize: 10,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 1.0,
                          ),
                        ),
                      Text(
                        title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: focused ? Colors.white : s.onSurface,
                          fontWeight: (focused || selected) ? FontWeight.w700 : FontWeight.w600,
                          fontSize: 15,
                        ),
                      ),
                      if (subtitle != null && subtitle!.isNotEmpty)
                        Text(
                          subtitle!,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: focused ? s.onSurface.withValues(alpha: 0.85) : s.onSurfaceVariant,
                            fontSize: 12.5,
                          ),
                        ),
                    ],
                  ),
                ),
                if (selected && trailing == null)
                  Icon(Icons.check_rounded, color: s.primary, size: 20),
                if (trailing != null) ...[
                  const SizedBox(width: 12),
                  trailing!,
                ],
              ],
            ),
          ),
        );
      },
    );
  }
}

/// Convenience helper for consistent TV song rows.
Widget buildTvSongRow({
  required BuildContext context,
  required String title,
  required List<Song> songs,
  required String? currentVideoId,
  required bool isPlaying,
  required void Function(Song song, List<Song> list) onPlay,
  required bool Function() onLeftEdge,
  FocusNode? firstCardFocusNode,
  double cardWidth = 176,
}) {
  if (songs.isEmpty) return const SizedBox.shrink();
  final scheme = Theme.of(context).colorScheme;
  return Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(32, 24, 32, 14),
        child: Text(
          title,
          style: TextStyle(
            color: scheme.onSurface,
            fontWeight: FontWeight.w800,
            fontSize: 20,
            letterSpacing: -0.3,
          ),
        ),
      ),
      SizedBox(
        height: cardWidth + 68,
        child: FocusTraversalGroup(
          policy: ReadingOrderTraversalPolicy(),
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 10),
            itemCount: songs.length,
            separatorBuilder: (_, _) => const SizedBox(width: 20), // Google TV 20dp card spacing
            itemBuilder: (context, i) {
              final song = songs[i];
              final isCurrent = currentVideoId == song.videoId;
              return TvSquareCard(
                focusNode: i == 0 ? firstCardFocusNode : null,
                title: song.name,
                subtitle: song.artist,
                imageUrl: song.thumb,
                videoId: song.videoId,
                width: cardWidth,
                isActive: isCurrent,
                isPlaying: isCurrent && isPlaying,
                onLeft: i == 0 ? onLeftEdge : null,
                onPressed: () => onPlay(song, songs),
              );
            },
          ),
        ),
      ),
    ],
  );
}
