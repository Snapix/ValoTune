import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/scheduler.dart';
import 'package:material_ui/material_ui.dart';

import '../../../domain/models/app_settings.dart';
import '../../../domain/models/lyrics.dart';
import '../../../domain/models/song.dart';
import '../../core/widgets/expressive_motion.dart';
import '../../core/widgets/song_artwork.dart';
import '../../core/widgets/wavy_scrubber.dart';
import '../../tv/tv_mode.dart';

/// Faithful Flutter port of ValoTune web's `KineticLyrics.tsx` + `KineticLyrics3D.css`:
/// - True 3D Z-depth word-by-word fly-through (`Z_STEP = 1150`, `WORD_LEAD_MS = 75`)
/// - 60fps interpolated camera with tempo-adaptive `easeOutCubic` jump & breathing float
/// - Alternating neon/dynamic palette + rotating active-word FX:
///   shimmer sweep, chromatic pop, glow pulse, tracking breathe, hollow neon,
///   aurora flow, echo stack, and laser scan
/// - Atmospheric glowing nebula + blurred artwork wash + radially masked dot grid
/// - Liquid-glass top track card & bottom dock (no volume slider!)
class KineticLyrics3D extends StatefulWidget {
  const KineticLyrics3D({
    super.key,
    required this.song,
    required this.record,
    required this.currentSeconds,
    required this.durationSeconds,
    required this.isPlaying,
    required this.settings,
    required this.onTogglePlay,
    required this.onPrev,
    required this.onNext,
    required this.onBack,
    this.onSeek,
    this.onSwitchMode,
    this.scheme,
  });

  final Song song;
  final LyricsRecord? record;
  final double currentSeconds;
  final double durationSeconds;
  final bool isPlaying;
  final AppSettings settings;
  final VoidCallback onTogglePlay;
  final VoidCallback onPrev;
  final VoidCallback onNext;
  final VoidCallback onBack;
  final ValueChanged<double>? onSeek;
  final ValueChanged<String>? onSwitchMode;
  final ColorScheme? scheme;

  @override
  State<KineticLyrics3D> createState() => _KineticLyrics3DState();
}

enum _WordFx {
  shimmerSweep,
  chromaticPop,
  glowPulse,
  trackingBreathe,
  hollowNeon,
  auroraFlow,
  echoStack,
  laserScan,
}

class _KineticWord {
  const _KineticWord({
    required this.text,
    required this.timeMs,
    required this.durationMs,
    required this.gapMs,
    required this.x,
    required this.y,
    required this.z,
    required this.rotZ,
    required this.rotY,
    required this.color,
    required this.fx,
  });

  final String text;
  final int? timeMs;
  final int durationMs;
  final int gapMs;
  final double x;
  final double y;
  final double z;
  final double rotZ;
  final double rotY;
  final Color color;
  final _WordFx fx;
}

class _KineticLyrics3DState extends State<KineticLyrics3D> with SingleTickerProviderStateMixin {
  static const _wordLeadMs = 150;
  static const _zStepDefault = 1150.0;
  static const _palette = [
    Color(0xFFA855F7),
    Color(0xFFEC4899),
    Color(0xFF38BDF8),
    Color(0xFFF97316),
    Color(0xFF22D3EE),
    Color(0xFFC084FC),
    Color(0xFFF43F5E),
    Color(0xFF34D399),
  ];

  late final Ticker _ticker;
  late bool _hideChrome;
  late List<_KineticWord> _words;
  late List<double> _paceMs;
  bool _hasTiming = false;
  bool _hasWordLevelTiming = false;

  // Frame-accurate playback clock interpolation (monotonic Stopwatch avoids tick lag)
  double _anchorSec = 0;
  final _anchorWatch = Stopwatch();
  double _liveSec = 0;
  double _clockT = 0;

  // 3D camera state (ported from KineticLyrics.tsx stateRef)
  int _activeIdx = 0;
  double _wordElapsedMs = 0;
  double _camX = 0, _camY = 0, _camZ = 300, _camRotZ = 0, _camRotY = 0;
  double _jumpFromX = 0, _jumpFromY = 0, _jumpFromZ = 300, _jumpFromRotZ = 0, _jumpFromRotY = 0;
  double _jumpElapsedSec = 1.0, _jumpDurSec = 0.25;
  Duration _lastTick = Duration.zero;

  static double _seededRandom(int seed) {
    final x = math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - x.floorToDouble();
  }

  static double _easeOutCubic(double t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    final u = 1 - t;
    return 1 - u * u * u;
  }

  double get _baseCamOffsetZ {
    final zoom = widget.settings.kl3dZoom.clamp(40.0, 220.0);
    return 440.0 * (100.0 / zoom);
  }

  double get _zStep {
    final d = widget.settings.kl3dDepthSpacing;
    return d > 100 ? d : _zStepDefault;
  }

  @override
  void initState() {
    super.initState();
    _hideChrome = widget.settings.kl3dDockAutoHide;
    _anchorSec = widget.currentSeconds;
    _liveSec = widget.currentSeconds;
    if (widget.isPlaying) _anchorWatch.start();
    _rebuildWords();
    _snapCameraTo(_findWordAtMs((_liveSec * 1000).round() + _wordLeadMs));
    _ticker = createTicker(_onTick)..start();
  }

  @override
  void didUpdateWidget(covariant KineticLyrics3D old) {
    super.didUpdateWidget(old);
    if (old.record != widget.record ||
        old.song.videoId != widget.song.videoId ||
        old.settings.kl3dSpread != widget.settings.kl3dSpread ||
        old.settings.kl3dTilt != widget.settings.kl3dTilt ||
        old.settings.kl3dColorMode != widget.settings.kl3dColorMode ||
        old.settings.kl3dDepthSpacing != widget.settings.kl3dDepthSpacing) {
      _rebuildWords();
      _snapCameraTo(_findWordAtMs((_liveSec * 1000).round() + _wordLeadMs));
    }
    if ((widget.currentSeconds - old.currentSeconds).abs() > 0.001 ||
        widget.isPlaying != old.isPlaying) {
      _anchorSec = widget.currentSeconds;
      _anchorWatch.reset();
      if (widget.isPlaying) {
        _anchorWatch.start();
      } else {
        _anchorWatch.stop();
      }
      if (!widget.isPlaying ||
          widget.currentSeconds < _liveSec - 0.15 ||
          (widget.currentSeconds - _liveSec).abs() > 0.65) {
        _liveSec = widget.currentSeconds;
      }
    }
  }

  void _rebuildWords() {
    final raw = <({String text, int? timeMs, int durationMs})>[];
    final lines = widget.record?.lines ?? const <LyricLine>[];
    bool anyRealWordLevel = false;

    for (var li = 0; li < lines.length; li++) {
      final line = lines[li];
      final lineStartSec = line.time ?? 0.0;
      double lineEndSec = lineStartSec + 3.2;
      for (var j = li + 1; j < lines.length; j++) {
        final nt = lines[j].time;
        if (nt != null && nt > lineStartSec + 0.15) {
          lineEndSec = math.min(lineStartSec + 9.0, nt);
          break;
        }
      }

      // Use real word-by-word timestamps whenever validated monotonic & non-corrupt
      if (line.words.isNotEmpty) {
        final valid = line.words.where((w) {
          final wt = w.time;
          return w.text.trim().isNotEmpty &&
              wt != null &&
              wt.isFinite &&
              wt >= lineStartSec - 1.5 &&
              wt <= lineEndSec + 1.5;
        }).toList();
        final hasProgression = valid.length >= 2 &&
            (valid.last.time! - valid.first.time!) > 0.06;
        if (hasProgression || (valid.length == 1 && line.words.length == 1)) {
          anyRealWordLevel = true;
          for (var wi = 0; wi < line.words.length; wi++) {
            final w = line.words[wi];
            final txt = w.text.trim();
            if (txt.isEmpty) continue;
            final startMs = w.time != null ? math.max(0, (w.time! * 1000).round()) : math.max(0, (lineStartSec * 1000).round());
            final nextT = (wi + 1 < line.words.length && line.words[wi + 1].time != null)
                ? (line.words[wi + 1].time! * 1000).round()
                : null;
            final durMs = (nextT != null && nextT > startMs)
                ? math.min(nextT - startMs, math.max(90, (w.duration * 1000).round()))
                : math.max(90, (w.duration * 1000).round());
            raw.add((text: txt, timeMs: startMs, durationMs: durMs));
          }
          continue;
        }
      }

      final tokens = line.text.trim().split(RegExp(r'\s+')).where((s) => s.isNotEmpty).toList();
      if (tokens.isEmpty) continue;
      if (line.time == null) {
        for (final tok in tokens) {
          raw.add((text: tok, timeMs: null, durationMs: (560 + tok.length * 55).clamp(600, 1400)));
        }
        continue;
      }
      final startMs = math.max(0, (line.time! * 1000).round());
      final lineDurMs = ((lineEndSec - lineStartSec) * 1000).round().clamp(250, 7000);
      final totalChars = tokens.fold<int>(0, (acc, tok) => acc + math.max(2, tok.length));
      var cursorMs = startMs;
      for (final tok in tokens) {
        final share = math.max(2, tok.length) / totalChars;
        final wDur = math.max(90, (lineDurMs * share).round());
        raw.add((text: tok, timeMs: cursorMs, durationMs: wDur));
        cursorMs += wDur;
      }
    }

    if (raw.isEmpty) {
      final fallback = widget.song.name.split(RegExp(r'\s+')).where((s) => s.isNotEmpty).toList();
      final seed = fallback.isNotEmpty ? fallback : ['ValoTune', 'Spatial', 'Audio'];
      for (final tok in seed) {
        raw.add((text: tok, timeMs: null, durationMs: 1100));
      }
    }

    final realTimed = raw.any((w) => w.timeMs != null && w.timeMs! > 0);
    if (realTimed) {
      raw.sort((a, b) {
        if (a.timeMs == null && b.timeMs == null) return 0;
        if (a.timeMs == null) return 1;
        if (b.timeMs == null) return -1;
        return a.timeMs!.compareTo(b.timeMs!);
      });
    }
    _hasTiming = realTimed;
    _hasWordLevelTiming = anyRealWordLevel || (widget.record?.hasWords ?? false);

    final spread = widget.settings.kl3dSpread / 100.0;
    final radius = 320.0 * spread;
    final tiltFactor = widget.settings.kl3dTilt / 100.0;
    final zStep = _zStep;
    final accent = widget.scheme?.primary ?? _palette.first;
    final mono = [
      Colors.white,
      const Color(0xFFE4E4E7),
      const Color(0xFFD4D4D8),
      const Color(0xFFF4F4F5),
    ];

    _words = List.generate(raw.length, (i) {
      final item = raw[i];
      final angle = i * 1.15;
      final radialBoost = 0.6 + _seededRandom(i * 7 + 3) * 0.55;
      final sideBias = (i.isEven ? 1.0 : -1.0) * (105.0 + _seededRandom(i * 11 + 5) * 155.0) * spread;
      final next = i + 1 < raw.length ? raw[i + 1] : null;
      final gapMs = (realTimed && item.timeMs != null && next?.timeMs != null)
          ? math.max(90, next!.timeMs! - item.timeMs!)
          : item.durationMs;
      final color = switch (widget.settings.kl3dColorMode) {
        'monochrome' => mono[i % mono.length],
        'palette' => _palette[i % _palette.length],
        _ => i % 3 == 0 ? accent : _palette[i % _palette.length],
      };

      return _KineticWord(
        text: item.text,
        timeMs: realTimed ? item.timeMs : null,
        durationMs: math.min(gapMs, math.max(90, item.durationMs)),
        gapMs: gapMs,
        x: math.cos(angle) * radius * radialBoost + sideBias,
        y: math.sin(angle) * (radius * 0.42) * radialBoost,
        z: -i * zStep,
        rotZ: (_seededRandom(i * 13 + 2) - 0.5) * 16.0 * tiltFactor * (math.pi / 180.0),
        rotY: (i.isEven ? 1.0 : -1.0) * (10.0 + _seededRandom(i * 17 + 9) * 14.0) * tiltFactor * (math.pi / 180.0),
        color: color,
        fx: _WordFx.values[i % _WordFx.values.length],
      );
    });

    _paceMs = List.generate(_words.length, (i) {
      final w = _words[i];
      if (w.timeMs == null) return math.max(240.0, w.durationMs.toDouble());
      final samples = <double>[];
      for (var j = math.max(0, i - 3); j <= math.min(_words.length - 1, i + 3); j++) {
        final g = _words[j].gapMs;
        if (g >= 80 && g <= 1400) samples.add(g.toDouble());
      }
      if (samples.isEmpty) return w.gapMs.clamp(90, 1200).toDouble();
      final avg = samples.reduce((a, b) => a + b) / samples.length;
      return w.gapMs.clamp(85, 1200) * 0.65 + avg * 0.35;
    });
  }

  int _findWordAtMs(int targetMs) {
    if (_words.isEmpty) return 0;
    var lo = 0, hi = _words.length - 1, found = 0;
    while (lo <= hi) {
      final mid = (lo + hi) >> 1;
      final t = _words[mid].timeMs;
      if (t != null && t <= targetMs) {
        found = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return found;
  }

  void _snapCameraTo(int idx) {
    if (_words.isEmpty) return;
    final safe = idx.clamp(0, _words.length - 1);
    final w = _words[safe];
    _activeIdx = safe;
    _wordElapsedMs = 0;
    _camX = _jumpFromX = w.x;
    _camY = _jumpFromY = w.y;
    _camZ = _jumpFromZ = w.z + _baseCamOffsetZ;
    _camRotZ = _jumpFromRotZ = -w.rotZ;
    _camRotY = _jumpFromRotY = -w.rotY;
    _jumpElapsedSec = 1.0;
    _jumpDurSec = 0.08;
  }

  void _beginJump(int nextIdx, bool isSeekJump) {
    final next = _words[nextIdx];
    final pace = _paceMs[nextIdx];
    final baseDur = isSeekJump
        ? 0.28
        : _hasTiming
            ? (pace / 1000.0 * 0.68).clamp(0.16, 0.42)
            : (pace / 1000.0 * 0.58).clamp(0.26, 0.48);
    final speedScale = math.max(0.5, widget.settings.kl3dCameraSpeed / 100.0);
    _jumpDurSec = (baseDur / speedScale).clamp(0.08, 0.85);
    _jumpElapsedSec = 0.0;
    if (isSeekJump) {
      _jumpFromX = next.x;
      _jumpFromY = next.y;
      _jumpFromZ = next.z + _baseCamOffsetZ + _zStep * 0.55;
      _jumpFromRotZ = -next.rotZ;
      _jumpFromRotY = -next.rotY;
    } else {
      _jumpFromX = _camX;
      _jumpFromY = _camY;
      _jumpFromZ = _camZ;
      _jumpFromRotZ = _camRotZ;
      _jumpFromRotY = _camRotY;
    }
    _activeIdx = nextIdx;
    _wordElapsedMs = 0;
  }

  void _onTick(Duration elapsed) {
    final dtMs = _lastTick == Duration.zero
        ? 16.0
        : ((elapsed - _lastTick).inMicroseconds / 1000.0).clamp(1.0, 48.0);
    _lastTick = elapsed;
    final dtSec = dtMs / 1000.0;
    _clockT = elapsed.inMicroseconds / 1000000.0;

    if (widget.isPlaying) {
      final interpDt = (_anchorWatch.elapsedMicroseconds / 1000000.0).clamp(0.0, 0.65);
      _liveSec = _anchorSec + interpDt;
    }

    if (_words.isNotEmpty) {
      final targetMs = ((_liveSec + widget.settings.lyricsSyncOffset / 1000.0) * 1000.0).round() + _wordLeadMs;
      if (_hasTiming) {
        final found = _findWordAtMs(targetMs);
        if (found != _activeIdx) {
          _beginJump(found, (found - _activeIdx).abs() > 4);
        }
      } else if (widget.isPlaying) {
        _wordElapsedMs += dtMs;
        if (_wordElapsedMs >= _words[_activeIdx].durationMs) {
          final nextIdx = (_activeIdx + 1) % _words.length;
          _beginJump(nextIdx, nextIdx == 0 && _words.length > 4);
        }
      }

      final active = _words[_activeIdx];
      if (widget.isPlaying && _hasTiming) {
        _wordElapsedMs = math.min(active.durationMs.toDouble(), _wordElapsedMs + dtMs);
      }
      final prog = (_wordElapsedMs / math.max(80.0, active.durationMs.toDouble())).clamp(0.0, 1.0);
      final easedGlide = prog * prog * (3.0 - 2.0 * prog);
      final paceSec = (_paceMs[_activeIdx] / 1000.0).clamp(0.085, 1.4);
      final floatScale = (paceSec / 0.55).clamp(0.15, 1.0);

      final fx = (math.sin(_clockT * 0.55) * 12 + math.cos(_clockT * 0.27) * 5) * floatScale;
      final fy = (math.cos(_clockT * 0.44) * 8 + math.sin(_clockT * 0.23) * 4) * floatScale;
      final fRotZ = math.sin(_clockT * 0.36) * 0.014 * floatScale;
      final fRotY = math.cos(_clockT * 0.31) * 0.017 * floatScale;

      final tx = active.x + fx;
      final ty = active.y + fy;
      final tz = active.z + _baseCamOffsetZ - easedGlide * 68.0;
      final tRotZ = -active.rotZ + fRotZ;
      final tRotY = -active.rotY + fRotY;

      _jumpElapsedSec = math.min(_jumpDurSec, _jumpElapsedSec + dtSec);
      final k = _easeOutCubic(_jumpDurSec > 0 ? (_jumpElapsedSec / _jumpDurSec).clamp(0.0, 1.0) : 1.0);

      _camX = _jumpFromX + (tx - _jumpFromX) * k;
      _camY = _jumpFromY + (ty - _jumpFromY) * k;
      _camZ = _jumpFromZ + (tz - _jumpFromZ) * k;
      _camRotZ = _jumpFromRotZ + (tRotZ - _jumpFromRotZ) * k;
      _camRotY = _jumpFromRotY + (tRotY - _jumpFromRotY) * k;
    }

    setState(() {});
  }

  @override
  void dispose() {
    _anchorWatch.stop();
    _ticker.dispose();
    super.dispose();
  }

  Widget _buildActiveWordText(_KineticWord w, double fontSize, double glow) {
    final baseStyle = TextStyle(
      fontSize: fontSize,
      fontWeight: FontWeight.w900,
      letterSpacing: -fontSize * 0.032,
      height: 1.18,
    );

    switch (w.fx) {
      case _WordFx.shimmerSweep:
        final slide = (_clockT * 0.85) % 2.0 - 0.5;
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
          child: Stack(
            alignment: Alignment.center,
            children: [
              Text(
                w.text,
                style: baseStyle.copyWith(
                  color: w.color.withValues(alpha: 0.25),
                  shadows: [Shadow(color: w.color.withValues(alpha: 0.55 * glow), blurRadius: 32 * glow)],
                ),
              ),
              ShaderMask(
                blendMode: BlendMode.srcIn,
                shaderCallback: (r) => LinearGradient(
                  begin: Alignment(-1.5 + slide * 2.0, -0.3),
                  end: Alignment(0.5 + slide * 2.0, 0.3),
                  colors: [Colors.white, w.color, Colors.white, w.color],
                ).createShader(r),
                child: Text(w.text, style: baseStyle.copyWith(color: Colors.white)),
              ),
            ],
          ),
        );
      case _WordFx.chromaticPop:
        return Text(
          w.text,
          style: baseStyle.copyWith(
            color: Colors.white,
            shadows: [
              Shadow(color: const Color(0xFF00F0FF).withValues(alpha: 0.9), offset: const Offset(-5, 0), blurRadius: 8),
              Shadow(color: const Color(0xFFFF2A85).withValues(alpha: 0.9), offset: const Offset(5, 0), blurRadius: 8),
              Shadow(color: w.color.withValues(alpha: 0.72 * glow), blurRadius: 46 * glow),
            ],
          ),
        );
      case _WordFx.glowPulse:
        final pulse = 0.72 + 0.28 * math.sin(_clockT * 5.0);
        return Text(
          w.text,
          style: baseStyle.copyWith(
            color: Colors.white,
            shadows: [
              Shadow(color: Colors.white.withValues(alpha: 0.85 * pulse), blurRadius: 16 * glow),
              Shadow(color: w.color.withValues(alpha: 0.9 * pulse * glow), blurRadius: 48 * glow),
            ],
          ),
        );
      case _WordFx.trackingBreathe:
        final track = -fontSize * 0.02 + math.sin(_clockT * 3.8) * 3.2;
        return Text(
          w.text,
          style: baseStyle.copyWith(
            fontStyle: FontStyle.italic,
            letterSpacing: track,
            color: Colors.white,
            shadows: [
              Shadow(color: w.color.withValues(alpha: 0.8 * glow), blurRadius: 38 * glow),
            ],
          ),
        );
      case _WordFx.hollowNeon:
        return Stack(
          alignment: Alignment.center,
          children: [
            Text(
              w.text,
              style: baseStyle.copyWith(
                foreground: Paint()
                  ..style = PaintingStyle.stroke
                  ..strokeWidth = 3.2
                  ..color = w.color,
                shadows: [
                  Shadow(color: w.color.withValues(alpha: 0.95 * glow), blurRadius: 28 * glow),
                  Shadow(color: w.color.withValues(alpha: 0.55 * glow), blurRadius: 62 * glow),
                ],
              ),
            ),
            Text(
              w.text,
              style: baseStyle.copyWith(color: Colors.white.withValues(alpha: 0.14)),
            ),
          ],
        );
      case _WordFx.auroraFlow:
        final p = math.sin(_clockT * 1.4);
        return ShaderMask(
          blendMode: BlendMode.srcIn,
          shaderCallback: (r) => LinearGradient(
            begin: Alignment(-1.0 + p * 0.8, -0.5),
            end: Alignment(1.0 + p * 0.8, 0.5),
            colors: const [
              Colors.white,
              Color(0xFF38BDF8),
              Color(0xFFA855F7),
              Color(0xFFEC4899),
              Color(0xFF34D399),
              Colors.white,
            ],
          ).createShader(r),
          child: Text(w.text, style: baseStyle.copyWith(color: Colors.white)),
        );
      case _WordFx.echoStack:
        final spread = 4.0 + 4.0 * math.sin(_clockT * 4.0).abs();
        return Stack(
          alignment: Alignment.center,
          children: [
            Transform.translate(
              offset: Offset(-spread, spread * 0.6),
              child: Text(w.text, style: baseStyle.copyWith(color: w.color.withValues(alpha: 0.28))),
            ),
            Transform.translate(
              offset: Offset(spread, -spread * 0.6),
              child: Text(w.text, style: baseStyle.copyWith(color: w.color.withValues(alpha: 0.40))),
            ),
            Text(
              w.text,
              style: baseStyle.copyWith(
                color: Colors.white,
                shadows: [Shadow(color: w.color.withValues(alpha: 0.6 * glow), blurRadius: 28 * glow)],
              ),
            ),
          ],
        );
      case _WordFx.laserScan:
        final scan = (_clockT * 1.1) % 2.0 - 0.5;
        return ShaderMask(
          blendMode: BlendMode.srcIn,
          shaderCallback: (r) => LinearGradient(
            begin: Alignment(0, -1.2 + scan * 2.2),
            end: Alignment(0, 0.2 + scan * 2.2),
            colors: [
              Colors.white.withValues(alpha: 0.35),
              Colors.white,
              w.color,
              Colors.white.withValues(alpha: 0.35),
            ],
          ).createShader(r),
          child: Text(w.text, style: baseStyle.copyWith(color: Colors.white)),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = widget.scheme ?? Theme.of(context).colorScheme;
    final activeWord = _words.isNotEmpty ? _words[_activeIdx.clamp(0, _words.length - 1)] : null;
    final activeAccent = activeWord?.color ?? scheme.primary;
    final glow = (widget.settings.kl3dGlowIntensity / 100.0).clamp(0.0, 1.8);
    final size = MediaQuery.sizeOf(context);
    final baseFontSize = (size.width * 0.115).clamp(52.0, 146.0) * (widget.settings.kl3dWordScale / 100.0);
    final perspective = widget.settings.kl3dPerspective.clamp(300.0, 2000.0);
    final maxDist = math.max(4200.0, _zStep * 4.5);
    const distantFloor = 0.20;
    final maxBlur = TvMode.isTv ? 0.0 : 4.0;

    // Build visible depth-sorted word layers (back to front)
    final items = <({int idx, double dz, double relX, double relY, double relZ, double rotZ, double rotY})>[];
    for (var i = 0; i < _words.length; i++) {
      final w = _words[i];
      final relZ = w.z - _camZ;
      final dz = -relZ;
      if (dz < -200 || dz > maxDist) continue;
      items.add((
        idx: i,
        dz: dz,
        relX: w.x - _camX,
        relY: w.y - _camY,
        relZ: relZ,
        rotZ: w.rotZ + _camRotZ,
        rotY: w.rotY + _camRotY,
      ));
    }
    items.sort((a, b) => b.dz.compareTo(a.dz));

    // Pitch-black background for immersive 3D lyrics (as requested!)
    final isPitchBlack = widget.settings.kl3dBgStyle == 'oled' ||
        widget.settings.kl3dBgStyle == 'studio' ||
        widget.settings.kl3dBgStyle == 'vignette';
    final bgBase = isPitchBlack ? Colors.black : const Color(0xFF040308);

    return GestureDetector(
      onTap: () => setState(() => _hideChrome = !_hideChrome),
      child: ColoredBox(
        color: bgBase,
        child: Stack(
          fit: StackFit.expand,
          children: [
            // Optional album art ambient wash (OFF by default so background stays pitch black)
            if (widget.settings.kl3dArtWash && !isPitchBlack && widget.song.thumb.isNotEmpty)
              Opacity(
                opacity: 0.22,
                child: ImageFiltered(
                  imageFilter: ImageFilter.blur(sigmaX: 70, sigmaY: 70),
                  child: SongArtwork(
                    url: widget.song.thumb,
                    videoId: widget.song.videoId,
                    fallbackText: widget.song.name,
                    size: 400,
                    borderRadius: 0,
                    expand: true,
                  ),
                ),
              ),

            // Subtle radial accent glow reacting to active word (only when glow > 0 & aurora/not pure oled)
            if (glow > 0 && widget.settings.kl3dBgStyle == 'aurora')
              AnimatedContainer(
                duration: const Duration(milliseconds: 650),
                curve: Curves.easeOut,
                decoration: BoxDecoration(
                  gradient: RadialGradient(
                    center: const Alignment(-0.4, -0.3),
                    radius: 1.0,
                    colors: [
                      activeAccent.withValues(alpha: (0.24 * glow).clamp(0.0, 0.38)),
                      const Color(0xFF38BDF8).withValues(alpha: 0.12),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),

            // Radially masked dot grid matching .kl3d-bg-dots
            if (widget.settings.kl3dBgDots)
              IgnorePointer(
                child: CustomPaint(
                  painter: _MaskedDotGridPainter(color: Colors.white.withValues(alpha: 0.075)),
                ),
              ),

            // True 3D Z-depth word fly-through stage
            ClipRect(
              child: Center(
                child: Stack(
                  clipBehavior: Clip.none,
                  alignment: Alignment.center,
                  children: items.map((it) {
                    final w = _words[it.idx];
                    final isActive = it.idx == _activeIdx;
                    final opacity = isActive
                        ? 1.0
                        : it.dz < 140
                            ? ((it.dz + 200) / 340).clamp(0.0, 1.0)
                            : (0.85 - (it.dz - 240) / (maxDist - 240)).clamp(distantFloor, 0.85);
                    final blurSigma = (isActive || maxBlur <= 0)
                        ? 0.0
                        : (((it.dz - 240).abs() / 1400.0) * maxBlur * 0.45).clamp(0.0, 5.0);
                    final projScale = (perspective / math.max(120.0, perspective + it.dz * 0.48)).clamp(0.22, 1.9);

                    Widget wordChild = isActive
                        ? _buildActiveWordText(w, baseFontSize, glow)
                        : Text(
                            w.text,
                            maxLines: 1,
                            style: TextStyle(
                              fontSize: baseFontSize,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -baseFontSize * 0.025,
                              color: Colors.white,
                              shadows: glow > 0.05
                                  ? [
                                      Shadow(color: w.color.withValues(alpha: 0.55 * glow), blurRadius: 22 * glow),
                                    ]
                                  : null,
                            ),
                          );

                    if (isActive && glow > 0.05) {
                      final bloomW = math.max(180.0, w.text.length * baseFontSize * 0.78);
                      final bloomH = baseFontSize * 2.3;
                      wordChild = Stack(
                        alignment: Alignment.center,
                        clipBehavior: Clip.none,
                        children: [
                          IgnorePointer(
                            child: Container(
                              width: bloomW,
                              height: bloomH,
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(bloomH),
                                gradient: RadialGradient(
                                  colors: [
                                    w.color.withValues(alpha: (0.52 * glow).clamp(0.0, 0.72)),
                                    w.color.withValues(alpha: (0.20 * glow).clamp(0.0, 0.34)),
                                    Colors.transparent,
                                  ],
                                  stops: const [0.0, 0.45, 1.0],
                                ),
                              ),
                            ),
                          ),
                          wordChild,
                        ],
                      );
                    }

                    if (blurSigma > 0.25) {
                      wordChild = ImageFiltered(
                        imageFilter: ImageFilter.blur(sigmaX: blurSigma, sigmaY: blurSigma),
                        child: wordChild,
                      );
                    }

                    final matrix = Matrix4.identity()
                      ..setEntry(3, 2, 1.0 / perspective)
                      ..translateByDouble(it.relX * projScale, it.relY * projScale, 0.0, 1.0)
                      ..rotateZ(it.rotZ)
                      ..rotateY(it.rotY)
                      ..scaleByDouble(projScale, projScale, 1.0, 1.0);

                    return Opacity(
                      key: ValueKey('klw-${it.idx}'),
                      opacity: opacity.clamp(0.0, 1.0),
                      child: Transform(
                        alignment: Alignment.center,
                        transform: matrix,
                        child: wordChild,
                      ),
                    );
                  }).toList(),
                ),
              ),
            ),

            // Top liquid-glass track card & close action
            AnimatedPositioned(
              duration: const Duration(milliseconds: 300),
              curve: Curves.easeOutCubic,
              top: _hideChrome ? -90 : 16,
              left: 16,
              right: 16,
              child: SafeArea(
                child: Row(
                  children: [
                    // Glass Track Card (no clipping on word-sync badge; lightweight on Android TV)
                    Flexible(
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(18),
                        child: BackdropFilter(
                          filter: TvMode.isTv
                              ? ImageFilter.blur(sigmaX: 0.01, sigmaY: 0.01)
                              : ImageFilter.blur(sigmaX: 24, sigmaY: 24),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: TvMode.isTv ? 0.12 : 0.08),
                              borderRadius: BorderRadius.circular(18),
                              border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                SongArtwork(
                                  url: widget.song.thumb,
                                  videoId: widget.song.videoId,
                                  fallbackText: widget.song.name,
                                  size: 40,
                                  borderRadius: 11,
                                ),
                                const SizedBox(width: 12),
                                Flexible(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text(
                                        widget.song.name,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontWeight: FontWeight.w700,
                                          fontSize: 14,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        widget.song.artist,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(color: Colors.white.withValues(alpha: 0.65), fontSize: 11.5),
                                      ),
                                      const SizedBox(height: 3),
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: activeAccent.withValues(alpha: 0.22),
                                          borderRadius: BorderRadius.circular(99),
                                          border: Border.all(color: activeAccent.withValues(alpha: 0.5)),
                                        ),
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Container(
                                              width: 5,
                                              height: 5,
                                              decoration: BoxDecoration(color: activeAccent, shape: BoxShape.circle),
                                            ),
                                            const SizedBox(width: 4),
                                            Flexible(
                                              child: Text(
                                                _hasWordLevelTiming
                                                    ? 'WORD SYNC${widget.record?.source != null ? ' · ${widget.record!.source.toUpperCase()}' : ''}'
                                                    : _hasTiming
                                                        ? 'LINE SYNC'
                                                        : 'AMBIENT',
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(
                                                  color: Colors.white,
                                                  fontSize: 9,
                                                  fontWeight: FontWeight.w800,
                                                  letterSpacing: 0.5,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 10),
                                PlayingEqIndicator(playing: widget.isPlaying, color: activeAccent, size: 16),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                    const Spacer(),
                    if (widget.onSwitchMode != null) ...[
                      ClipRRect(
                        borderRadius: BorderRadius.circular(16),
                        child: BackdropFilter(
                          filter: TvMode.isTv
                              ? ImageFilter.blur(sigmaX: 0.01, sigmaY: 0.01)
                              : ImageFilter.blur(sigmaX: 24, sigmaY: 24),
                          child: Container(
                            padding: const EdgeInsets.all(3),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: TvMode.isTv ? 0.12 : 0.08),
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                                  decoration: BoxDecoration(
                                    color: activeAccent.withValues(alpha: 0.28),
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(color: activeAccent.withValues(alpha: 0.5)),
                                  ),
                                  child: const Text(
                                    'Hollow',
                                    style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 12),
                                  ),
                                ),
                                InkWell(
                                  borderRadius: BorderRadius.circular(12),
                                  onTap: () => widget.onSwitchMode!.call('board'),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                                    child: Text(
                                      'Board',
                                      style: TextStyle(
                                        color: Colors.white.withValues(alpha: 0.72),
                                        fontWeight: FontWeight.w600,
                                        fontSize: 12,
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                    ],
                    // Back / Close glass button
                    ClipRRect(
                      borderRadius: BorderRadius.circular(16),
                      child: BackdropFilter(
                        filter: TvMode.isTv
                            ? ImageFilter.blur(sigmaX: 0.01, sigmaY: 0.01)
                            : ImageFilter.blur(sigmaX: 24, sigmaY: 24),
                        child: Material(
                          color: Colors.white.withValues(alpha: 0.08),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                            side: BorderSide(color: Colors.white.withValues(alpha: 0.14)),
                          ),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(16),
                            onTap: widget.onBack,
                            child: const Padding(
                              padding: EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.close_rounded, color: Colors.white, size: 18),
                                  SizedBox(width: 6),
                                  Text('Player', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 13)),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),

            // Bottom liquid-glass dock (matches .kl3d-dock — NO volume slider)
            AnimatedPositioned(
              duration: const Duration(milliseconds: 300),
              curve: Curves.easeOutCubic,
              left: 16,
              right: 16,
              bottom: _hideChrome ? -140 : 20,
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 560),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(26),
                    child: BackdropFilter(
                      filter: TvMode.isTv
                          ? ImageFilter.blur(sigmaX: 0.01, sigmaY: 0.01)
                          : ImageFilter.blur(sigmaX: 28, sigmaY: 28),
                      child: Container(
                        padding: const EdgeInsets.fromLTRB(18, 12, 18, 12),
                        decoration: BoxDecoration(
                          color: const Color(0xCC12121B),
                          borderRadius: BorderRadius.circular(26),
                          border: Border.all(
                            color: activeAccent.withValues(alpha: widget.isPlaying ? 0.36 : 0.24),
                          ),
                          boxShadow: [
                            BoxShadow(color: Colors.black.withValues(alpha: 0.55), blurRadius: 36, offset: const Offset(0, 14)),
                            BoxShadow(
                              color: activeAccent.withValues(alpha: (widget.isPlaying ? 0.22 : 0.14) * glow),
                              blurRadius: 30,
                            ),
                          ],
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            // Glowing scrubber row
                            Row(
                              children: [
                                Text(
                                  formatDuration(_liveSec),
                                  style: const TextStyle(color: Colors.white70, fontSize: 11, fontWeight: FontWeight.w700),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: WavyScrubber(
                                    value: _liveSec,
                                    max: widget.durationSeconds > 0 ? widget.durationSeconds : 1,
                                    isPlaying: widget.isPlaying,
                                    compact: true,
                                    activeColor: activeAccent,
                                    inactiveColor: Colors.white24,
                                    onSeek: (sec) {
                                      setState(() => _liveSec = sec);
                                      widget.onSeek?.call(sec);
                                    },
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Text(
                                  widget.durationSeconds > 0 ? formatDuration(widget.durationSeconds) : '--:--',
                                  style: const TextStyle(color: Colors.white70, fontSize: 11, fontWeight: FontWeight.w700),
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                IconButton(
                                  tooltip: 'Restart',
                                  icon: const Icon(Icons.replay_rounded, color: Colors.white70, size: 20),
                                  onPressed: () {
                                    setState(() => _liveSec = 0);
                                    widget.onSeek?.call(0);
                                  },
                                ),
                                const SizedBox(width: 12),
                                IconButton(
                                  tooltip: 'Previous',
                                  icon: const Icon(Icons.skip_previous_rounded, color: Colors.white, size: 26),
                                  onPressed: widget.onPrev,
                                ),
                                const SizedBox(width: 10),
                                AnimatedContainer(
                                  duration: const Duration(milliseconds: 220),
                                  curve: Curves.easeOutBack,
                                  width: 54,
                                  height: 54,
                                  decoration: BoxDecoration(
                                    color: activeAccent,
                                    borderRadius: BorderRadius.circular(widget.isPlaying ? 18 : 27),
                                    boxShadow: [
                                      BoxShadow(color: activeAccent.withValues(alpha: 0.45), blurRadius: 20),
                                    ],
                                  ),
                                  child: InkWell(
                                    borderRadius: BorderRadius.circular(widget.isPlaying ? 18 : 27),
                                    onTap: widget.onTogglePlay,
                                    child: Icon(
                                      widget.isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                                      color: Colors.white,
                                      size: 30,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                IconButton(
                                  tooltip: 'Next',
                                  icon: const Icon(Icons.skip_next_rounded, color: Colors.white, size: 26),
                                  onPressed: widget.onNext,
                                ),
                                const SizedBox(width: 12),
                                IconButton(
                                  tooltip: 'Hide controls',
                                  icon: const Icon(Icons.visibility_off_outlined, color: Colors.white70, size: 19),
                                  onPressed: () => setState(() => _hideChrome = true),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),

            // Cinema exit chip when hidden
            if (_hideChrome)
              Positioned(
                top: 20,
                right: 20,
                child: SafeArea(
                  child: FilledButton.tonalIcon(
                    style: FilledButton.styleFrom(
                      backgroundColor: Colors.white.withValues(alpha: 0.12),
                      foregroundColor: Colors.white,
                    ),
                    onPressed: () => setState(() => _hideChrome = false),
                    icon: const Icon(Icons.visibility_rounded, size: 16),
                    label: const Text('Show Controls'),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _MaskedDotGridPainter extends CustomPainter {
  _MaskedDotGridPainter({required this.color});
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final maxR = math.min(size.width, size.height) * 0.56;
    const gap = 32.0;
    final paint = Paint();
    for (double y = gap / 2; y < size.height; y += gap) {
      for (double x = gap / 2; x < size.width; x += gap) {
        final d = (Offset(x, y) - center).distance;
        final fade = (1.0 - d / maxR).clamp(0.0, 1.0);
        if (fade <= 0.02) continue;
        paint.color = color.withValues(alpha: color.a * fade * fade);
        canvas.drawCircle(Offset(x, y), 1.25, paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _MaskedDotGridPainter old) => old.color != color;
}
