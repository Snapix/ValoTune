import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/scheduler.dart';
import 'package:material_ui/material_ui.dart';

import '../../../domain/models/lyrics.dart';

/// ArchiveTune + ValoTune-inspired Expressive Lyrics Panel:
/// - Monotonic Stopwatch 60fps clock interpolation (zero drift or tick lag)
/// - Crisp word-by-word karaoke sweep fill (`ShaderMask` without shadow smear)
/// - Validated word timestamps with smooth synthetic fallback
/// - Optional distant-line blur & word-by-word toggle (wired to Settings)
/// - Clean plain/unsynced text mode (no top/bottom fade clipping)
/// - Accurate auto-center scroll using `Scrollable.ensureVisible`
/// - Pulsing 3-dot instrumental gap indicator
class LyricsPanel extends StatefulWidget {
  const LyricsPanel({
    super.key,
    required this.record,
    required this.loading,
    required this.error,
    required this.currentSeconds,
    required this.isPlaying,
    required this.syncOffsetMs,
    required this.autoScroll,
    required this.fontSize,
    required this.alignment,
    required this.onSeek,
    required this.onRetry,
    this.scheme,
    this.reduceMotion = false,
    this.wordSyncEnabled = true,
    this.blurEnabled = true,
    this.statusText = '',
  });

  final LyricsRecord? record;
  final bool loading;
  final bool error;
  final double currentSeconds;
  final bool isPlaying;
  final int syncOffsetMs;
  final bool autoScroll;
  final String fontSize; // small | medium | large
  final String alignment; // left | center
  final ValueChanged<double> onSeek;
  final VoidCallback onRetry;
  final ColorScheme? scheme;
  final bool reduceMotion;
  final bool wordSyncEnabled;
  final bool blurEnabled;
  final String statusText;

  @override
  State<LyricsPanel> createState() => _LyricsPanelState();
}

class _LyricsPanelState extends State<LyricsPanel> with SingleTickerProviderStateMixin {
  final _scrollCtrl = ScrollController();
  late final Ticker _ticker;
  final _anchorWatch = Stopwatch();
  final Map<int, GlobalKey> _lineKeys = {};

  double _anchorSec = 0;
  double _smoothSec = 0;
  int _lastActiveIdx = -1;
  DateTime _holdAutoScrollUntil = DateTime.fromMillisecondsSinceEpoch(0);

  @override
  void initState() {
    super.initState();
    _anchorSec = widget.currentSeconds;
    _smoothSec = widget.currentSeconds;
    _ticker = createTicker(_onTick);
    if (widget.isPlaying) {
      _anchorWatch.start();
      _ticker.start();
    }
  }

  @override
  void didUpdateWidget(covariant LyricsPanel old) {
    super.didUpdateWidget(old);
    if (old.record != widget.record) {
      _lineKeys.clear();
      _lastActiveIdx = -1;
      if (_scrollCtrl.hasClients) _scrollCtrl.jumpTo(0);
    }

    final timeChanged = (widget.currentSeconds - old.currentSeconds).abs() > 0.001;
    final playChanged = widget.isPlaying != old.isPlaying;
    if (timeChanged || playChanged) {
      _anchorSec = widget.currentSeconds;
      _anchorWatch.reset();
      if (widget.isPlaying) {
        _anchorWatch.start();
        if (!_ticker.isActive) _ticker.start();
      } else {
        _anchorWatch.stop();
        if (_ticker.isActive) _ticker.stop();
      }
      // Snap immediately on pause, backward seek, or large jump
      if (!widget.isPlaying ||
          widget.currentSeconds < _smoothSec - 0.15 ||
          (widget.currentSeconds - _smoothSec).abs() > 0.55) {
        _smoothSec = widget.currentSeconds;
      }
    }
  }

  void _onTick(Duration _) {
    final rec = widget.record;
    if (rec == null || !rec.synced || rec.lines.isEmpty || !widget.isPlaying) return;
    final elapsedSec = (_anchorWatch.elapsedMicroseconds / 1000000.0).clamp(0.0, 0.65);
    final next = _anchorSec + elapsedSec;
    if ((next - _smoothSec).abs() >= 0.012 && next >= _smoothSec - 0.05) {
      setState(() => _smoothSec = next);
    }
  }

  @override
  void dispose() {
    _anchorWatch.stop();
    _ticker.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  GlobalKey _keyFor(int idx) => _lineKeys.putIfAbsent(idx, () => GlobalKey());

  int _findActiveIndex(LyricsRecord rec, double t) {
    if (!rec.synced || rec.lines.isEmpty) return -1;
    int lo = 0, hi = rec.lines.length - 1, idx = -1;
    while (lo <= hi) {
      final mid = (lo + hi) >> 1;
      if ((rec.lines[mid].time ?? 0) <= t) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return idx;
  }

  List<_WordSpan> _resolveWords(LyricLine line, int lineIdx, List<LyricLine> lines) {
    final lineStart = line.time ?? 0.0;
    double lineEnd = lineStart + 3.2;
    for (var i = lineIdx + 1; i < lines.length; i++) {
      final nt = lines[i].time;
      if (nt != null && nt > lineStart + 0.2) {
        lineEnd = math.min(lineStart + 9.0, nt);
        break;
      }
    }

    // Validate real word timings before using them (prevents broken/all-zero timestamps from freezing!)
    if (line.words.isNotEmpty) {
      final validTimed = line.words.where((w) {
        final wt = w.time;
        return wt != null && wt.isFinite && wt >= lineStart - 1.2 && wt <= lineEnd + 1.2;
      }).toList();
      final hasProgression = validTimed.length >= 2 &&
          (validTimed.last.time! - validTimed.first.time!) > 0.08;
      if (hasProgression) {
        return line.words.asMap().entries.map((entry) {
          final w = entry.value;
          final rawText = w.text.trim();
          final nextTime = (entry.key + 1 < line.words.length) ? line.words[entry.key + 1].time : null;
          final start = w.time ?? lineStart;
          final fallbackEnd = nextTime != null && nextTime > start ? nextTime : start + math.max(0.12, w.duration);
          final end = (start + math.max(0.10, w.duration)).clamp(start + 0.10, math.max(start + 0.12, fallbackEnd + 0.25)).toDouble();
          return _WordSpan(text: rawText, start: start, end: end);
        }).where((w) => w.text.isNotEmpty).toList();
      }
    }

    // Graceful synthetic word timings for line-synced lyrics
    final tokens = line.text.trim().split(RegExp(r'\s+')).where((s) => s.isNotEmpty).toList();
    if (tokens.isEmpty) return const [];
    final totalChars = tokens.fold<int>(0, (acc, t) => acc + math.max(2, t.length));
    final dur = math.max(0.45, (lineEnd - lineStart) * 0.90);
    var cursor = lineStart;
    return tokens.map((tok) {
      final share = math.max(2, tok.length) / totalChars;
      final wDur = math.max(0.12, dur * share);
      final span = _WordSpan(text: tok, start: cursor, end: cursor + wDur);
      cursor += wDur;
      return span;
    }).toList();
  }

  void _scrollToActive(int activeIdx) {
    if (!widget.autoScroll || activeIdx < 0 || activeIdx == _lastActiveIdx) return;
    if (DateTime.now().isBefore(_holdAutoScrollUntil)) return;
    _lastActiveIdx = activeIdx;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final ctx = _lineKeys[activeIdx]?.currentContext;
      if (ctx == null) return;
      Scrollable.ensureVisible(
        ctx,
        alignment: 0.36,
        duration: Duration(milliseconds: widget.reduceMotion ? 0 : 420),
        curve: Curves.easeOutCubic,
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    final scheme = widget.scheme ?? Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    final rec = widget.record;
    final liveLog = widget.statusText.trim();
    if (rec == null && widget.loading) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircularProgressIndicator(color: scheme.primary),
              const SizedBox(height: 14),
              AnimatedSwitcher(
                duration: const Duration(milliseconds: 220),
                child: Text(
                  liveLog.isNotEmpty ? liveLog : 'Grabbing lyrics…',
                  key: ValueKey(liveLog),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                  style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
                ),
              ),
            ],
          ),
        ),
      );
    }

    if (rec == null || (rec.lines.isEmpty && !rec.instrumental)) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.lyrics_outlined, size: 44, color: scheme.onSurfaceVariant.withValues(alpha: 0.55)),
              const SizedBox(height: 12),
              Text(
                liveLog.isNotEmpty
                    ? liveLog
                    : (widget.error ? 'Could not reach lyrics providers.' : 'No lyrics found for this track.'),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
              ),
              const SizedBox(height: 14),
              FilledButton.tonalIcon(
                onPressed: widget.onRetry,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('Deep Retry'),
              ),
            ],
          ),
        ),
      );
    }

    if (rec.instrumental) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.piano_rounded, size: 48, color: scheme.primary),
            const SizedBox(height: 12),
            Text('Instrumental track', style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
          ],
        ),
      );
    }

    // Lead slightly (+0.16s) to compensate for WebKitGTK tick latency & match vocal onset
    final t = _smoothSec + widget.syncOffsetMs / 1000.0 + 0.16;
    final activeIdx = _findActiveIndex(rec, t);
    _scrollToActive(activeIdx);

    final baseSize = switch (widget.fontSize) {
      'small' => 18.0,
      'large' => 27.0,
      _ => 22.0,
    };
    final isCentered = widget.alignment == 'center';
    final align = isCentered ? Alignment.center : Alignment.centerLeft;
    final wrapAlign = isCentered ? WrapAlignment.center : WrapAlignment.start;

    final nextTime = (activeIdx + 1 < rec.lines.length) ? rec.lines[activeIdx + 1].time : null;
    final activeEndGap = (activeIdx >= 0 && nextTime != null)
        ? (nextTime - (rec.lines[activeIdx].time ?? 0))
        : 0.0;
    final showIntroDots = rec.synced && activeIdx < 0 && (rec.lines.first.time ?? 0) > 2.5;
    final showGapDots = rec.synced &&
        activeIdx >= 0 &&
        activeEndGap > 7.5 &&
        nextTime != null &&
        t > (rec.lines[activeIdx].time ?? 0) + 3.2 &&
        t < nextTime - 0.5;

    final scrollChild = SingleChildScrollView(
      controller: _scrollCtrl,
      padding: EdgeInsets.fromLTRB(24, rec.synced ? 88 : 16, 24, rec.synced ? 210 : 96),
      child: Column(
        crossAxisAlignment: isCentered ? CrossAxisAlignment.center : CrossAxisAlignment.stretch,
        children: [
          if (showIntroDots)
            Padding(
              padding: const EdgeInsets.only(bottom: 18),
              child: Align(
                alignment: align,
                child: _InstrumentalDots(color: scheme.primary, active: widget.isPlaying),
              ),
            ),
          ...List.generate(rec.lines.length, (idx) {
            final line = rec.lines[idx];
            final isActive = idx == activeIdx;
            final dist = activeIdx < 0 ? 1 : (idx - activeIdx).abs();
            final isPast = rec.synced && activeIdx > idx;
            final words = (isActive && rec.synced && widget.wordSyncEnabled)
                ? _resolveWords(line, idx, rec.lines)
                : const <_WordSpan>[];

            final lineOpacity = !rec.synced
                ? 0.92
                : isActive
                    ? 1.0
                    : isPast
                        ? (0.40 - (dist - 1) * 0.08).clamp(0.20, 0.40)
                        : (0.58 - (dist - 1) * 0.11).clamp(0.24, 0.58);

            final blurSigma = (!rec.synced || !widget.blurEnabled || isActive || widget.reduceMotion)
                ? 0.0
                : math.min(1.5, (dist - 1) * 0.5);

            Widget textWidget;
            if (isActive && words.isNotEmpty) {
              textWidget = Wrap(
                alignment: wrapAlign,
                spacing: 6,
                runSpacing: 5,
                children: words.map((w) {
                  final dur = math.max(0.08, w.end - w.start);
                  final rawProgress = (t - w.start) / dur;
                  final progress = rawProgress.clamp(0.0, 1.0);
                  final isCurrentWord = rawProgress >= -0.06 && rawProgress <= 1.04;
                  final isDone = rawProgress > 1.04;
                  final sinPulse = isCurrentWord ? math.sin(progress * math.pi).clamp(0.0, 1.0) : 0.0;

                  final liftY = (isCurrentWord && !widget.reduceMotion) ? -2.4 * sinPulse : 0.0;
                  final wordScale = (isCurrentWord && !widget.reduceMotion) ? 1.0 + 0.05 * sinPulse : 1.0;

                  final wordStyle = (textTheme.headlineSmall ?? const TextStyle()).copyWith(
                    fontSize: baseSize + 3.5,
                    fontWeight: FontWeight.w800,
                    height: 1.32,
                    letterSpacing: -0.25,
                  );

                  // Separate soft glow layer so ShaderMask(srcIn) never smears shadows!
                  return Transform.translate(
                    offset: Offset(0, liftY),
                    child: Transform.scale(
                      scale: wordScale,
                      alignment: Alignment.bottomCenter,
                      child: Stack(
                        children: [
                          if (isCurrentWord || isDone)
                            Text(
                              w.text,
                              style: wordStyle.copyWith(
                                color: scheme.primary.withValues(alpha: isCurrentWord ? 0.35 : 0.14),
                                shadows: [
                                  Shadow(
                                    color: scheme.primary.withValues(alpha: isCurrentWord ? 0.52 : 0.18),
                                    blurRadius: isCurrentWord ? 16 : 8,
                                  ),
                                ],
                              ),
                            ),
                          ShaderMask(
                            blendMode: BlendMode.srcIn,
                            shaderCallback: (rect) {
                              if (isDone) {
                                return LinearGradient(
                                  colors: [scheme.primary, scheme.primary],
                                ).createShader(rect);
                              }
                              if (progress <= 0.0) {
                                final dim = scheme.onSurface.withValues(alpha: 0.38);
                                return LinearGradient(colors: [dim, dim]).createShader(rect);
                              }
                              final edge = (progress * 1.08).clamp(0.0, 1.0);
                              final soft = (edge + 0.14).clamp(0.0, 1.0);
                              return LinearGradient(
                                begin: Alignment.centerLeft,
                                end: Alignment.centerRight,
                                colors: [
                                  scheme.primary,
                                  scheme.primary,
                                  scheme.onSurface.withValues(alpha: 0.38),
                                ],
                                stops: [0.0, edge, soft],
                              ).createShader(rect);
                            },
                            child: Text(
                              w.text,
                              style: wordStyle.copyWith(color: Colors.white),
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                }).toList(),
              );
            } else {
              textWidget = Text(
                line.text,
                textAlign: isCentered ? TextAlign.center : TextAlign.left,
                style: (textTheme.titleLarge ?? const TextStyle()).copyWith(
                  fontSize: isActive ? baseSize + 3 : baseSize,
                  fontWeight: isActive ? FontWeight.w800 : FontWeight.w600,
                  height: 1.38,
                  letterSpacing: isActive ? -0.25 : -0.05,
                  color: isActive ? scheme.primary : scheme.onSurface,
                ),
              );
            }

            if (blurSigma > 0.1) {
              textWidget = ImageFiltered(
                imageFilter: ImageFilter.blur(sigmaX: blurSigma, sigmaY: blurSigma),
                child: textWidget,
              );
            }

            return Column(
              crossAxisAlignment: isCentered ? CrossAxisAlignment.center : CrossAxisAlignment.stretch,
              children: [
                InkWell(
                  key: _keyFor(idx),
                  borderRadius: BorderRadius.circular(16),
                  onTap: line.time != null
                      ? () {
                          _holdAutoScrollUntil = DateTime.fromMillisecondsSinceEpoch(0);
                          widget.onSeek((line.time! - widget.syncOffsetMs / 1000.0).clamp(0.0, 86400.0));
                        }
                      : null,
                  child: AnimatedContainer(
                    duration: Duration(milliseconds: widget.reduceMotion ? 0 : 280),
                    curve: Curves.easeOutCubic,
                    alignment: align,
                    padding: EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: isActive ? 12 : rec.synced ? 9 : 7,
                    ),
                    child: AnimatedScale(
                      scale: !rec.synced ? 1.0 : (isActive ? 1.03 : 0.96),
                      alignment: align,
                      duration: Duration(milliseconds: widget.reduceMotion ? 0 : 300),
                      curve: Curves.easeOutBack,
                      child: AnimatedOpacity(
                        opacity: lineOpacity,
                        duration: Duration(milliseconds: widget.reduceMotion ? 0 : 260),
                        child: textWidget,
                      ),
                    ),
                  ),
                ),
                if (isActive && showGapDots)
                  Padding(
                    padding: const EdgeInsets.only(left: 10, top: 2, bottom: 10),
                    child: Align(
                      alignment: align,
                      child: _InstrumentalDots(color: scheme.primary, active: widget.isPlaying),
                    ),
                  ),
              ],
            );
          }),
        ],
      ),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 16, 4),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: scheme.surfaceContainerHigh.withValues(alpha: 0.58),
                  borderRadius: BorderRadius.circular(99),
                  border: Border.all(color: scheme.onSurface.withValues(alpha: 0.08)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      rec.hasWords
                          ? Icons.auto_awesome_rounded
                          : rec.synced
                              ? Icons.graphic_eq_rounded
                              : Icons.notes_rounded,
                      size: 14,
                      color: scheme.primary,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      '${rec.source}${rec.hasWords ? ' · Word sync' : rec.synced ? ' · Synced' : ' · Plain'}${rec.cached ? ' · Cached' : ''}',
                      style: textTheme.labelSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.2,
                      ),
                    ),
                  ],
                ),
              ),
              const Spacer(),
              IconButton(
                tooltip: 'Refresh lyrics',
                icon: Icon(Icons.refresh_rounded, size: 18, color: scheme.onSurfaceVariant),
                onPressed: widget.onRetry,
              ),
            ],
          ),
        ),
        Expanded(
          child: Listener(
            onPointerDown: (_) => _holdAutoScrollUntil = DateTime.now().add(const Duration(seconds: 4)),
            onPointerSignal: (_) => _holdAutoScrollUntil = DateTime.now().add(const Duration(seconds: 4)),
            child: rec.synced
                ? ShaderMask(
                    shaderCallback: (bounds) => const LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        Colors.transparent,
                        Colors.white,
                        Colors.white,
                        Colors.transparent,
                      ],
                      stops: [0.0, 0.11, 0.88, 1.0],
                    ).createShader(bounds),
                    blendMode: BlendMode.dstIn,
                    child: scrollChild,
                  )
                : scrollChild,
          ),
        ),
      ],
    );
  }
}

class _WordSpan {
  const _WordSpan({required this.text, required this.start, required this.end});
  final String text;
  final double start;
  final double end;
}

class _InstrumentalDots extends StatefulWidget {
  const _InstrumentalDots({required this.color, required this.active});
  final Color color;
  final bool active;

  @override
  State<_InstrumentalDots> createState() => _InstrumentalDotsState();
}

class _InstrumentalDotsState extends State<_InstrumentalDots> with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200))..repeat();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _ctrl,
      builder: (_, _) {
        return Row(
          mainAxisSize: MainAxisSize.min,
          children: List.generate(3, (i) {
            final phase = (_ctrl.value * math.pi * 2) - i * 0.9;
            final wave = widget.active ? (0.4 + 0.6 * (0.5 + 0.5 * math.sin(phase))) : 0.4;
            return Container(
              width: 8,
              height: 8,
              margin: const EdgeInsets.only(right: 6),
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: widget.color.withValues(alpha: wave),
              ),
            );
          }),
        );
      },
    );
  }
}
