import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/scheduler.dart';
import 'package:material_ui/material_ui.dart';

import '../../../domain/models/app_settings.dart';
import '../../../domain/models/lyrics.dart';
import '../../../domain/models/song.dart';
import '../../core/widgets/song_artwork.dart';
import '../../core/widgets/wavy_scrubber.dart';
import '../../tv/tv_mode.dart';

/// Dart/Flutter port of the 3D Whiteboard Lyrics stage (`WhiteboardLyrics3D`):
/// - Pitch-black infinite board plane angled in 3D perspective (`tiltX = 50°`, `yawZ = -18°`)
/// - Critically damped spring camera (`smoothDamp`) smoothly gliding between 1–3 word stacks
/// - Organically meandering editorial path with deterministic seeded jitter
/// - Luminous colored floor glow pool + optical text bloom halo behind every levitating word
/// - Crisp drag-to-pan in board-plane coordinates, double-tap/button recenter
/// - Seamless mode switcher (`Hollow` | `Board`) and compact glass transport dock.
class WhiteboardLyrics3D extends StatefulWidget {
  const WhiteboardLyrics3D({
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
  State<WhiteboardLyrics3D> createState() => _WhiteboardLyrics3DState();
}

class _BoardPalette {
  const _BoardPalette({
    required this.main,
    required this.soft,
    required this.glow,
  });

  final Color main;
  final Color soft;
  final Color glow;
}

const _kBoardPalette = <_BoardPalette>[
  _BoardPalette(main: Color(0xFFF8FAFC), soft: Color(0x47C7D2FE), glow: Color(0x94A5B4FC)),
  _BoardPalette(main: Color(0xFF60A5FA), soft: Color(0x4D60A5FA), glow: Color(0x9E3B82F6)),
  _BoardPalette(main: Color(0xFFFB7185), soft: Color(0x4DFB7185), glow: Color(0x9EF43F5E)),
  _BoardPalette(main: Color(0xFFC084FC), soft: Color(0x52C084FC), glow: Color(0xA3A855F7)),
  _BoardPalette(main: Color(0xFF2DD4BF), soft: Color(0x4D2DD4BF), glow: Color(0x9914B8A6)),
  _BoardPalette(main: Color(0xFFFB923C), soft: Color(0x4DFB923C), glow: Color(0x9EF97316)),
  _BoardPalette(main: Color(0xFF818CF8), soft: Color(0x52818CF8), glow: Color(0xA36366F1)),
  _BoardPalette(main: Color(0xFFF472B6), soft: Color(0x4DF472B6), glow: Color(0x9EEC4899)),
  _BoardPalette(main: Color(0xFF38BDF8), soft: Color(0x4D38BDF8), glow: Color(0x9E0EA5E9)),
  _BoardPalette(main: Color(0xFF4ADE80), soft: Color(0x474ADE80), glow: Color(0x9422C55E)),
];

class _BoardWord {
  const _BoardWord({
    required this.index,
    required this.text,
    required this.timeMs,
    required this.durationMs,
    required this.x,
    required this.y,
    required this.clusterCenterX,
    required this.clusterCenterY,
    required this.autoScale,
    required this.palette,
    required this.italic,
    required this.liftHeight,
  });

  final int index;
  final String text;
  final int? timeMs;
  final int durationMs;
  final double x;
  final double y;
  final double clusterCenterX;
  final double clusterCenterY;
  final double autoScale;
  final _BoardPalette palette;
  final bool italic;
  final double liftHeight;
}

class _RawBoardWord {
  const _RawBoardWord(this.text, this.timeMs, this.durationMs);
  final String text;
  final int? timeMs;
  final int durationMs;
}

class _WhiteboardLyrics3DState extends State<WhiteboardLyrics3D> with SingleTickerProviderStateMixin {
  static double _seededRandom(int seed) {
    final x = math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - x.floorToDouble();
  }

  static (double, double) _smoothDamp(
    double current,
    double target,
    double velocity,
    double smoothTime,
    double dtSec,
  ) {
    final omega = 2.0 / math.max(0.0001, smoothTime);
    final x = omega * dtSec;
    final exp = 1.0 / (1.0 + x + 0.48 * x * x + 0.235 * x * x * x);
    final change = current - target;
    final temp = (velocity + omega * change) * dtSec;
    final nextVel = (velocity - omega * temp) * exp;
    final nextVal = target + (change + temp) * exp;
    return (nextVal, nextVel);
  }

  late final Ticker _ticker;
  final _anchorWatch = Stopwatch();
  final Map<int, double> _wordLift = {};

  List<_BoardWord> _words = const [];
  bool _hasTiming = false;
  bool _hasWordLevel = false;
  bool _hideChrome = false;

  double _anchorSec = 0;
  double _liveSec = 0;
  double _clockT = 0;
  Duration _lastTick = Duration.zero;

  int _activeIndex = 0;
  double _wordElapsedMs = 0;
  double _camX = 0, _camY = 0, _velX = 0, _velY = 0;
  double _tiltX = 50.0, _yawZ = -18.0, _scale = 1.0;
  double _velTiltX = 0, _velYawZ = 0, _velScale = 0;
  double _dragOffsetX = 0, _dragOffsetY = 0;
  bool _isDragging = false;

  @override
  void initState() {
    super.initState();
    _anchorSec = widget.currentSeconds;
    _liveSec = widget.currentSeconds;
    _buildWords();
    if (_words.isNotEmpty) {
      _camX = _words.first.clusterCenterX;
      _camY = _words.first.clusterCenterY;
    }
    if (widget.isPlaying) _anchorWatch.start();
    _ticker = createTicker(_onTick)..start();
  }

  @override
  void didUpdateWidget(covariant WhiteboardLyrics3D old) {
    super.didUpdateWidget(old);
    if (old.record != widget.record || old.song.videoId != widget.song.videoId) {
      _buildWords();
      _activeIndex = 0;
      _wordElapsedMs = 0;
      _dragOffsetX = 0;
      _dragOffsetY = 0;
      _wordLift.clear();
      if (_words.isNotEmpty) {
        _camX = _words.first.clusterCenterX;
        _camY = _words.first.clusterCenterY;
        _velX = 0;
        _velY = 0;
      }
    }
    if ((widget.currentSeconds - old.currentSeconds).abs() > 0.001 ||
        widget.isPlaying != old.isPlaying) {
      _anchorSec = widget.currentSeconds;
      _anchorWatch.reset();
      if (widget.isPlaying) _anchorWatch.start();
      if (!widget.isPlaying ||
          widget.currentSeconds < _liveSec - 0.15 ||
          (widget.currentSeconds - _liveSec).abs() > 0.65) {
        _liveSec = widget.currentSeconds;
      }
    }
  }

  void _buildWords() {
    final rec = widget.record;
    final raw = <_RawBoardWord>[];
    bool hasTiming = false;
    bool hasWordLevel = false;

    if (rec != null && rec.lines.isNotEmpty && !rec.instrumental) {
      for (var i = 0; i < rec.lines.length; i++) {
        final line = rec.lines[i];
        final lineStartMs = line.time != null ? (line.time! * 1000).round() : null;
        if (lineStartMs != null && rec.synced) hasTiming = true;
        final nextLineMs = (i + 1 < rec.lines.length && rec.lines[i + 1].time != null)
            ? (rec.lines[i + 1].time! * 1000).round()
            : null;
        final lineDurMs = (lineStartMs != null && nextLineMs != null && nextLineMs > lineStartMs)
            ? (nextLineMs - lineStartMs).clamp(500, 9000)
            : 2800;

        if (line.words.isNotEmpty && rec.synced) {
          hasWordLevel = true;
          for (var j = 0; j < line.words.length; j++) {
            final w = line.words[j];
            final txt = w.text.trim();
            if (txt.isEmpty) continue;
            final wStartMs = w.time != null ? (w.time! * 1000).round() : lineStartMs;
            final durMs = math.max(260, (w.duration * 1000).round());
            raw.add(_RawBoardWord(txt, wStartMs, durMs));
          }
        } else {
          final tokens = line.text.trim().split(RegExp(r'\s+')).where((s) => s.isNotEmpty).toList();
          if (tokens.isEmpty) continue;
          final step = lineDurMs / tokens.length;
          for (var j = 0; j < tokens.length; j++) {
            raw.add(_RawBoardWord(
              tokens[j],
              lineStartMs != null ? (lineStartMs + j * step).round() : null,
              math.max(300, step.round()),
            ));
          }
        }
      }
    }

    if (raw.isEmpty) {
      final fallback = widget.song.name.trim().isNotEmpty
          ? '${widget.song.name} — ${widget.song.artist}'
          : 'Waiting for lyrics';
      final tokens = fallback.split(RegExp(r'\s+')).where((s) => s.isNotEmpty).toList();
      for (final tok in tokens) {
        raw.add(_RawBoardWord(tok, null, 900));
      }
    }

    final result = <_BoardWord>[];
    double anchorX = 0;
    double anchorY = 0;
    int cursor = 0;
    int clusterIdx = 0;

    while (cursor < raw.length) {
      final remaining = raw.length - cursor;
      final rSize = _seededRandom(clusterIdx * 19 + 5);
      final desiredSize = rSize < 0.2 ? 1 : rSize < 0.65 ? 2 : 3;
      final stackSize = math.min(remaining, desiredSize);

      final sweepWave = math.sin(clusterIdx * 0.72 + 0.35);
      final secondaryDrift = math.cos(clusterIdx * 0.38) * 0.45;
      final horizDir = sweepWave + secondaryDrift;

      if (clusterIdx > 0) {
        anchorX += horizDir * (210 + _seededRandom(clusterIdx * 13 + 7) * 110);
        anchorY += 185 + _seededRandom(clusterIdx * 17 + 11) * 90;
      }

      final staggerSign = horizDir >= -0.25 ? 1.0 : -1.0;
      final clusterItems = <({
        int idx,
        _RawBoardWord item,
        double x,
        double y,
        _BoardPalette pal,
        bool italic,
        double lift,
      })>[];

      double sumX = 0;
      double sumY = 0;
      var maxLen = 0;
      for (var slot = 0; slot < stackSize; slot++) {
        final idx = cursor + slot;
        final item = raw[idx];
        final x = anchorX + slot * staggerSign * (44 + _seededRandom(idx * 7 + 2) * 30);
        final y = anchorY + slot * (84 + _seededRandom(idx * 11 + 3) * 14);
        sumX += x;
        sumY += y;
        maxLen = math.max(maxLen, item.text.length);
        clusterItems.add((
          idx: idx,
          item: item,
          x: x,
          y: y,
          pal: _kBoardPalette[(clusterIdx * 2 + slot) % _kBoardPalette.length],
          italic: _seededRandom(idx * 23 + 5) > 0.72,
          lift: 32 + _seededRandom(idx * 13 + 2) * 10,
        ));
      }

      final cx = sumX / stackSize;
      final cy = sumY / stackSize;
      final lengthAdj = maxLen > 10 ? 0.90 : 1.0;
      final stackAdj = stackSize == 1 ? 1.03 : stackSize == 2 ? 0.96 : 0.89;
      final autoScale = stackAdj * lengthAdj;

      for (final e in clusterItems) {
        result.add(_BoardWord(
          index: e.idx,
          text: e.item.text,
          timeMs: e.item.timeMs,
          durationMs: e.item.durationMs,
          x: e.x,
          y: e.y,
          clusterCenterX: cx,
          clusterCenterY: cy,
          autoScale: autoScale,
          palette: e.pal,
          italic: e.italic,
          liftHeight: e.lift,
        ));
      }

      anchorX = clusterItems.last.x;
      anchorY = clusterItems.last.y;
      cursor += stackSize;
      clusterIdx += 1;
    }

    _words = result;
    _hasTiming = hasTiming;
    _hasWordLevel = hasWordLevel;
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
      if (_hasTiming) {
        final ms = ((_liveSec + widget.settings.lyricsSyncOffset / 1000.0) * 1000.0).round() + 120;
        int found = 0;
        for (var i = 0; i < _words.length; i++) {
          final t = _words[i].timeMs;
          if (t != null && ms >= t) found = i;
        }
        if (found != _activeIndex) {
          _activeIndex = found;
          _wordElapsedMs = 0;
          if (!_isDragging) {
            _dragOffsetX = 0;
            _dragOffsetY = 0;
          }
        }
      } else if (widget.isPlaying) {
        _wordElapsedMs += dtMs;
        if (_wordElapsedMs >= _words[_activeIndex].durationMs) {
          _wordElapsedMs = 0;
          _activeIndex = (_activeIndex + 1) % _words.length;
          if (_activeIndex == 0) _wordLift.clear();
          if (!_isDragging) {
            _dragOffsetX = 0;
            _dragOffsetY = 0;
          }
        }
      }

      final targetWord = _words[_activeIndex];
      final targetAutoScale = targetWord.autoScale * (widget.settings.kl3dZoom / 100.0).clamp(0.65, 1.45);
      final dynamicYaw = -18.0 + math.sin(targetWord.index * 0.28) * 3.2;

      final rTilt = _smoothDamp(_tiltX, 50.0, _velTiltX, 0.55, dtSec);
      _tiltX = rTilt.$1;
      _velTiltX = rTilt.$2;
      final rYaw = _smoothDamp(_yawZ, dynamicYaw, _velYawZ, 0.72, dtSec);
      _yawZ = rYaw.$1;
      _velYawZ = rYaw.$2;
      final rScale = _smoothDamp(_scale, targetAutoScale, _velScale, 0.62, dtSec);
      _scale = rScale.$1;
      _velScale = rScale.$2;

      final breathX = _isDragging ? 0.0 : math.sin(_clockT * 0.45) * 5.0;
      final breathY = _isDragging ? 0.0 : math.cos(_clockT * 0.38) * 4.0;
      final focusX = targetWord.x * 0.58 + targetWord.clusterCenterX * 0.42;
      final focusY = targetWord.y * 0.58 + targetWord.clusterCenterY * 0.42;
      final smoothTime = _isDragging ? 0.055 : 0.58;

      final rCamX = _smoothDamp(_camX, focusX + _dragOffsetX + breathX, _velX, smoothTime, dtSec);
      _camX = rCamX.$1;
      _velX = rCamX.$2;
      final rCamY = _smoothDamp(_camY, focusY + _dragOffsetY + breathY, _velY, smoothTime, dtSec);
      _camY = rCamY.$1;
      _velY = rCamY.$2;
    }

    setState(() {});
  }

  @override
  void dispose() {
    _anchorWatch.stop();
    _ticker.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final activeWord = _words.isNotEmpty ? _words[_activeIndex] : null;
    final activeAccent = activeWord?.palette.main ?? const Color(0xFF818CF8);
    final glow = (widget.settings.kl3dGlowIntensity / 100.0).clamp(0.4, 1.8);
    final trailStart = math.max(0, _activeIndex - 22);
    final trailEnd = math.min(_words.length, _activeIndex + 1);
    final visible = _words.sublist(trailStart, trailEnd);
    final baseFontSize = (46.0 * (widget.settings.kl3dWordScale / 100.0)).clamp(30.0, 68.0);
    final tiltRad = _tiltX * math.pi / 180.0;
    final yawRad = _yawZ * math.pi / 180.0;

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => setState(() => _hideChrome = !_hideChrome),
      onDoubleTap: () => setState(() {
        _dragOffsetX = 0;
        _dragOffsetY = 0;
      }),
      onPanStart: (_) => setState(() => _isDragging = true),
      onPanUpdate: (d) {
        final invScale = 1.0 / math.max(0.5, _scale);
        final vx = d.delta.dx * invScale;
        final vy = (d.delta.dy / math.max(0.32, math.cos(tiltRad))) * invScale;
        final boardDx = vx * math.cos(-yawRad) - vy * math.sin(-yawRad);
        final boardDy = vx * math.sin(-yawRad) + vy * math.cos(-yawRad);
        _dragOffsetX -= boardDx;
        _dragOffsetY -= boardDy;
      },
      onPanEnd: (_) => setState(() => _isDragging = false),
      onPanCancel: () => setState(() => _isDragging = false),
      child: ColoredBox(
        color: Colors.black,
        child: Stack(
          fit: StackFit.expand,
          children: [
            // Pitch-black angled 3D board stage with glowing levitating word stacks
            ClipRect(
              child: Center(
                child: Transform(
                  alignment: Alignment.center,
                  transform: Matrix4.identity()
                    ..setEntry(3, 2, 1.0 / 1150.0)
                    ..scaleByDouble(_scale, _scale, 1.0, 1.0)
                    ..rotateX(tiltRad)
                    ..rotateZ(yawRad),
                  child: Stack(
                    clipBehavior: Clip.none,
                    alignment: Alignment.center,
                    children: visible.map((w) {
                      final isActive = w.index == _activeIndex;
                      final age = _activeIndex - w.index;
                      final wordOpacity = isActive ? 1.0 : math.max(0.28, 0.84 - age * 0.045);
                      final gentleFloat = math.sin(_clockT * 1.45 + w.index * 1.1) * (isActive ? 2.0 : 0.8);
                      final goalLift = (isActive ? w.liftHeight : 14.0) + gentleFloat;
                      final prevLift = _wordLift[w.index] ?? goalLift * 0.65;
                      final nextLift = prevLift + (goalLift - prevLift) * (isActive ? 0.14 : 0.08);
                      _wordLift[w.index] = nextLift;

                      final dx = w.x - _camX;
                      final dy = w.y - _camY;
                      final scaleFocus = isActive ? 1.06 : 0.94;

                      return Positioned(
                        key: ValueKey('wb-${w.index}'),
                        child: Transform.translate(
                          offset: Offset(dx, dy),
                          child: Opacity(
                            opacity: wordOpacity,
                            child: Stack(
                              alignment: Alignment.center,
                              clipBehavior: Clip.none,
                              children: [
                                // 1. Luminous colored bloom reflection cast onto the pitch-black board
                                Container(
                                  width: math.max(200.0, w.text.length * 38.0),
                                  height: 112,
                                  decoration: BoxDecoration(
                                    borderRadius: BorderRadius.circular(999),
                                    gradient: RadialGradient(
                                      colors: [
                                        w.palette.glow.withValues(alpha: (isActive ? 0.72 : 0.28) * glow.clamp(0.4, 1.3)),
                                        w.palette.soft.withValues(alpha: (isActive ? 0.34 : 0.12) * glow.clamp(0.4, 1.3)),
                                        Colors.transparent,
                                      ],
                                    ),
                                  ),
                                ),
                                // 2. Optical text bloom halo directly behind the levitating word
                                Transform.translate(
                                  offset: Offset(0, -nextLift * 0.55),
                                  child: Transform.scale(
                                    scale: scaleFocus * 1.04,
                                    child: Text(
                                      w.text,
                                      maxLines: 1,
                                      style: TextStyle(
                                        fontSize: baseFontSize,
                                        fontWeight: FontWeight.w800,
                                        fontStyle: w.italic ? FontStyle.italic : FontStyle.normal,
                                        letterSpacing: -1.2,
                                        color: w.palette.main.withValues(alpha: isActive ? 0.42 : 0.14),
                                        shadows: [
                                          Shadow(
                                            color: w.palette.glow.withValues(alpha: isActive ? 0.92 : 0.35),
                                            blurRadius: isActive ? 38 * glow : 18 * glow,
                                          ),
                                          if (isActive)
                                            Shadow(
                                              color: w.palette.main.withValues(alpha: 0.65),
                                              blurRadius: 18 * glow,
                                            ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                                // 3. Crisp levitating word floating above the board
                                Transform.translate(
                                  offset: Offset(0, -nextLift * 0.6),
                                  child: Transform.scale(
                                    scale: scaleFocus,
                                    child: Text(
                                      w.text,
                                      maxLines: 1,
                                      style: TextStyle(
                                        fontSize: baseFontSize,
                                        fontWeight: FontWeight.w800,
                                        fontStyle: w.italic ? FontStyle.italic : FontStyle.normal,
                                        letterSpacing: -1.2,
                                        color: w.palette.main,
                                        shadows: isActive
                                            ? [
                                                Shadow(color: w.palette.main.withValues(alpha: 0.8), blurRadius: 12),
                                                Shadow(color: w.palette.glow, blurRadius: 34 * glow),
                                              ]
                                            : [
                                                Shadow(color: w.palette.soft, blurRadius: 14),
                                              ],
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                ),
              ),
            ),

            // Atmospheric screen-blend radial bloom overlay
            IgnorePointer(
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 900),
                decoration: BoxDecoration(
                  gradient: RadialGradient(
                    center: Alignment.center,
                    radius: 0.72,
                    colors: [
                      (activeWord?.palette.soft ?? const Color(0x33A5B4FC)).withValues(alpha: 0.32 * glow.clamp(0.4, 1.3)),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),

            // Top bar with song badge, Hollow | Board switcher, and Close button
            AnimatedPositioned(
              duration: const Duration(milliseconds: 280),
              curve: Curves.easeOutCubic,
              top: _hideChrome ? -90 : 14,
              left: 16,
              right: 16,
              child: SafeArea(
                child: Row(
                  children: [
                    Flexible(
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.09),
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
                              size: 36,
                              borderRadius: 10,
                            ),
                            const SizedBox(width: 10),
                            Flexible(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    widget.song.name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 13.5),
                                  ),
                                  Text(
                                    _hasWordLevel
                                        ? 'BOARD · WORD SYNC'
                                        : _hasTiming
                                            ? 'BOARD · LINE SYNC'
                                            : 'BOARD · AMBIENT',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(color: activeAccent, fontSize: 9.5, fontWeight: FontWeight.w800, letterSpacing: 0.6),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const Spacer(),
                    if (widget.onSwitchMode != null) ...[
                      Container(
                        padding: const EdgeInsets.all(3),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.09),
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            _ModePill(
                              label: 'Hollow',
                              selected: false,
                              accent: activeAccent,
                              onTap: () => widget.onSwitchMode!('hollow'),
                            ),
                            _ModePill(
                              label: 'Board',
                              selected: true,
                              accent: activeAccent,
                              onTap: () {},
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                    ],
                    Material(
                      color: Colors.white.withValues(alpha: 0.09),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                        side: BorderSide(color: Colors.white.withValues(alpha: 0.14)),
                      ),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(16),
                        onTap: widget.onBack,
                        child: const Padding(
                          padding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                          child: Icon(Icons.close_rounded, color: Colors.white, size: 18),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),

            // Bottom transport dock
            AnimatedPositioned(
              duration: const Duration(milliseconds: 280),
              curve: Curves.easeOutCubic,
              left: 16,
              right: 16,
              bottom: _hideChrome ? -140 : 20,
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 520),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(26),
                    child: BackdropFilter(
                      filter: TvMode.isTv
                          ? ImageFilter.blur(sigmaX: 0.01, sigmaY: 0.01)
                          : ImageFilter.blur(sigmaX: 20, sigmaY: 20),
                      child: Container(
                        padding: const EdgeInsets.fromLTRB(18, 12, 18, 12),
                        decoration: BoxDecoration(
                          color: const Color(0xCC12121B),
                          borderRadius: BorderRadius.circular(26),
                          border: Border.all(color: activeAccent.withValues(alpha: 0.34)),
                          boxShadow: [
                            BoxShadow(color: activeAccent.withValues(alpha: 0.22 * glow), blurRadius: 28),
                          ],
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Row(
                              children: [
                                Text(formatDuration(_liveSec), style: const TextStyle(color: Colors.white70, fontSize: 11, fontWeight: FontWeight.w700)),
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
                                Text(widget.durationSeconds > 0 ? formatDuration(widget.durationSeconds) : '--:--', style: const TextStyle(color: Colors.white70, fontSize: 11, fontWeight: FontWeight.w700)),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                IconButton(
                                  tooltip: 'Recenter',
                                  icon: const Icon(Icons.center_focus_strong_rounded, color: Colors.white70, size: 20),
                                  onPressed: () => setState(() {
                                    _dragOffsetX = 0;
                                    _dragOffsetY = 0;
                                  }),
                                ),
                                const SizedBox(width: 10),
                                IconButton(
                                  tooltip: 'Previous',
                                  icon: const Icon(Icons.skip_previous_rounded, color: Colors.white, size: 26),
                                  onPressed: widget.onPrev,
                                ),
                                const SizedBox(width: 10),
                                AnimatedContainer(
                                  duration: const Duration(milliseconds: 220),
                                  curve: Curves.easeOutBack,
                                  width: 52,
                                  height: 52,
                                  decoration: BoxDecoration(
                                    color: activeAccent,
                                    borderRadius: BorderRadius.circular(widget.isPlaying ? 18 : 26),
                                    boxShadow: [
                                      BoxShadow(color: activeAccent.withValues(alpha: 0.45), blurRadius: 18),
                                    ],
                                  ),
                                  child: InkWell(
                                    borderRadius: BorderRadius.circular(widget.isPlaying ? 18 : 26),
                                    onTap: widget.onTogglePlay,
                                    child: Icon(
                                      widget.isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                                      color: Colors.white,
                                      size: 28,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                IconButton(
                                  tooltip: 'Next',
                                  icon: const Icon(Icons.skip_next_rounded, color: Colors.white, size: 26),
                                  onPressed: widget.onNext,
                                ),
                                const SizedBox(width: 10),
                                IconButton(
                                  tooltip: 'Restart',
                                  icon: const Icon(Icons.replay_rounded, color: Colors.white70, size: 20),
                                  onPressed: () {
                                    setState(() => _liveSec = 0);
                                    widget.onSeek?.call(0);
                                  },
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
          ],
        ),
      ),
    );
  }
}

class _ModePill extends StatelessWidget {
  const _ModePill({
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
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: selected ? accent : Colors.transparent,
          borderRadius: BorderRadius.circular(999),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: selected ? Colors.black : Colors.white70,
            fontSize: 11.5,
            fontWeight: FontWeight.w800,
          ),
        ),
      ),
    );
  }
}
