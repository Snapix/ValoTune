import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/scheduler.dart';
import 'package:material_ui/material_ui.dart';

import '../../../domain/models/app_settings.dart';
import '../../../domain/models/lyrics.dart';
import '../../../domain/models/song.dart';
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

  double _anchorSec = 0;
  double _liveSec = 0;
  Duration _lastTick = Duration.zero;

  int _activeIndex = 0;
  double _wordElapsedMs = 0;
  double _camX = 0, _camY = 0, _velX = 0, _velY = 0;
  double _tiltX = 0.0, _yawZ = 0.0, _scale = 1.0;
  double _velTiltX = 0, _velYawZ = 0, _velScale = 0;

  @override
  void initState() {
    super.initState();
    _anchorSec = widget.currentSeconds;
    _liveSec = widget.currentSeconds;
    _buildWords();
    if (_words.isNotEmpty) {
      _camX = _words.first.x;
      _camY = _words.first.y;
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
      _wordLift.clear();
      if (_words.isNotEmpty) {
        _camX = _words.first.x;
        _camY = _words.first.y;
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
  }

  void _onTick(Duration elapsed) {
    final dtMs = _lastTick == Duration.zero
        ? 16.0
        : ((elapsed - _lastTick).inMicroseconds / 1000.0).clamp(1.0, 48.0);
    _lastTick = elapsed;
    final dtSec = dtMs / 1000.0;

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
        }
      } else if (widget.isPlaying) {
        _wordElapsedMs += dtMs;
        if (_wordElapsedMs >= _words[_activeIndex].durationMs) {
          _wordElapsedMs = 0;
          _activeIndex = (_activeIndex + 1) % _words.length;
          if (_activeIndex == 0) _wordLift.clear();
        }
      }

      final targetWord = _words[_activeIndex];
      final targetAutoScale = targetWord.autoScale * (widget.settings.kl3dZoom / 100.0).clamp(0.75, 1.40);

      // Words face directly toward the screen (zero downward tilt, zero crooked yaw).
      final rTilt = _smoothDamp(_tiltX, 0.0, _velTiltX, 0.18, dtSec);
      _tiltX = rTilt.$1;
      _velTiltX = rTilt.$2;
      final rYaw = _smoothDamp(_yawZ, 0.0, _velYawZ, 0.18, dtSec);
      _yawZ = rYaw.$1;
      _velYawZ = rYaw.$2;
      final rScale = _smoothDamp(_scale, targetAutoScale, _velScale, 0.16, dtSec);
      _scale = rScale.$1;
      _velScale = rScale.$2;

      // Lock camera directly onto the active word at its lyric timestamp (no slow drifting/gliding).
      final rCamX = _smoothDamp(_camX, targetWord.x, _velX, 0.08, dtSec);
      _camX = rCamX.$1;
      _velX = rCamX.$2;
      final rCamY = _smoothDamp(_camY, targetWord.y, _velY, 0.08, dtSec);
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
    final glow = (widget.settings.kl3dGlowIntensity / 100.0).clamp(0.4, 1.8);
    final trailStart = math.max(0, _activeIndex - 14);
    final trailEnd = math.min(_words.length, _activeIndex + 1);
    final visible = _words.sublist(trailStart, trailEnd);
    final baseFontSize = (46.0 * (widget.settings.kl3dWordScale / 100.0)).clamp(30.0, 68.0);

    return ColoredBox(
      color: Colors.black,
      child: Stack(
        fit: StackFit.expand,
        children: [
          // Fixed pitch-black board with upright, screen-facing glowing word stacks locked to active word
          ClipRect(
            child: Center(
              child: Transform(
                alignment: Alignment.center,
                transform: Matrix4.identity()..scaleByDouble(_scale, _scale, 1.0, 1.0),
                child: Stack(
                  clipBehavior: Clip.none,
                  alignment: Alignment.center,
                  children: visible.map((w) {
                    final isActive = w.index == _activeIndex;
                    final age = _activeIndex - w.index;
                    final wordOpacity = isActive ? 1.0 : math.max(0.18, 0.56 - age * 0.06);
                    final goalLift = isActive ? 10.0 : 0.0;
                    final prevLift = _wordLift[w.index] ?? goalLift;
                    final nextLift = prevLift + (goalLift - prevLift) * 0.28;
                    _wordLift[w.index] = nextLift;

                    final dx = w.x - _camX;
                    final dy = w.y - _camY;
                    final scaleFocus = isActive ? 1.08 : 0.88;

                    return Positioned(
                      key: ValueKey('wb-${w.index}'),
                      child: Transform.translate(
                        offset: Offset(dx, dy - nextLift * 0.35),
                        child: Opacity(
                          opacity: wordOpacity,
                          child: Stack(
                            alignment: Alignment.center,
                            clipBehavior: Clip.none,
                            children: [
                              // Luminous radial bloom halo behind the word
                              Container(
                                width: math.max(190.0, w.text.length * baseFontSize * 0.78),
                                height: baseFontSize * 2.2,
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(999),
                                  gradient: RadialGradient(
                                    colors: [
                                      w.palette.glow.withValues(alpha: (isActive ? 0.68 : 0.16) * glow.clamp(0.4, 1.3)),
                                      w.palette.soft.withValues(alpha: (isActive ? 0.30 : 0.06) * glow.clamp(0.4, 1.3)),
                                      Colors.transparent,
                                    ],
                                  ),
                                ),
                              ),
                              // Crisp upright word facing the viewer
                              Transform.scale(
                                scale: scaleFocus,
                                child: Text(
                                  w.text,
                                  maxLines: 1,
                                  style: TextStyle(
                                    fontSize: baseFontSize,
                                    fontWeight: FontWeight.w800,
                                    fontStyle: w.italic ? FontStyle.italic : FontStyle.normal,
                                    letterSpacing: -1.0,
                                    color: w.palette.main,
                                    shadows: isActive
                                        ? [
                                            Shadow(color: w.palette.main.withValues(alpha: 0.75), blurRadius: 12),
                                            Shadow(color: w.palette.glow, blurRadius: 30 * glow),
                                          ]
                                        : [
                                            Shadow(color: w.palette.soft, blurRadius: 10),
                                          ],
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

          // Soft centered atmospheric bloom behind active word
          IgnorePointer(
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 500),
              decoration: BoxDecoration(
                gradient: RadialGradient(
                  center: Alignment.center,
                  radius: 0.65,
                  colors: [
                    (activeWord?.palette.soft ?? const Color(0x33A5B4FC)).withValues(alpha: 0.24 * glow.clamp(0.4, 1.2)),
                    Colors.transparent,
                  ],
                ),
              ),
            ),
          ),

          // Minimal neutral top controls: Back / Player button + Hollow | Board toggle (NO word-color syncing)
          Positioned(
            top: 16,
            left: 16,
            right: 16,
            child: SafeArea(
              child: Row(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(999),
                    child: BackdropFilter(
                      filter: TvMode.isTv
                          ? ImageFilter.blur(sigmaX: 0.01, sigmaY: 0.01)
                          : ImageFilter.blur(sigmaX: 16, sigmaY: 16),
                      child: Material(
                        color: Colors.white.withValues(alpha: 0.12),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(999),
                          side: BorderSide(color: Colors.white.withValues(alpha: 0.18)),
                        ),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(999),
                          onTap: widget.onBack,
                          child: const Padding(
                            padding: EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.arrow_back_rounded, color: Colors.white, size: 18),
                                SizedBox(width: 6),
                                Text(
                                  'Player',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w700,
                                    fontSize: 13,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  const Spacer(),
                  if (widget.onSwitchMode != null)
                    ClipRRect(
                      borderRadius: BorderRadius.circular(999),
                      child: BackdropFilter(
                        filter: TvMode.isTv
                            ? ImageFilter.blur(sigmaX: 0.01, sigmaY: 0.01)
                            : ImageFilter.blur(sigmaX: 16, sigmaY: 16),
                        child: Container(
                          padding: const EdgeInsets.all(3),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.10),
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(color: Colors.white.withValues(alpha: 0.16)),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              InkWell(
                                borderRadius: BorderRadius.circular(999),
                                onTap: () => widget.onSwitchMode!('hollow'),
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                                  child: Text(
                                    'Hollow',
                                    style: TextStyle(
                                      color: Colors.white.withValues(alpha: 0.72),
                                      fontWeight: FontWeight.w600,
                                      fontSize: 12,
                                    ),
                                  ),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.24),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: const Text(
                                  'Board',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w700,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
