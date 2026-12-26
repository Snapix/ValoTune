import 'package:flutter/foundation.dart';

@immutable
class LyricWord {
  const LyricWord({
    required this.text,
    this.time,
    this.duration = 0.35,
  });

  final String text;
  final double? time;
  final double duration;

  Map<String, dynamic> toJson() => {
        'text': text,
        if (time != null) 'time': time,
        'duration': duration,
      };

  factory LyricWord.fromJson(Map<String, dynamic> json) => LyricWord(
        text: (json['text'] ?? '').toString(),
        time: (json['time'] is num) ? (json['time'] as num).toDouble() : null,
        duration: (json['duration'] is num) ? (json['duration'] as num).toDouble() : 0.35,
      );
}

@immutable
class LyricLine {
  const LyricLine({
    required this.text,
    this.time,
    this.words = const [],
  });

  final String text;
  final double? time;
  final List<LyricWord> words;

  Map<String, dynamic> toJson() => {
        'text': text,
        if (time != null) 'time': time,
        if (words.isNotEmpty) 'words': words.map((w) => w.toJson()).toList(),
      };

  factory LyricLine.fromJson(Map<String, dynamic> json) => LyricLine(
        text: (json['text'] ?? '').toString(),
        time: (json['time'] is num) ? (json['time'] as num).toDouble() : null,
        words: (json['words'] is List)
            ? (json['words'] as List)
                .whereType<Map>()
                .map((m) => LyricWord.fromJson(Map<String, dynamic>.from(m)))
                .toList()
            : const [],
      );
}

@immutable
class LyricsRecord {
  const LyricsRecord({
    required this.lines,
    required this.source,
    this.sourceUrl,
    this.synced = false,
    this.hasWords = false,
    this.instrumental = false,
    this.cached = false,
  });

  final List<LyricLine> lines;
  final String source;
  final String? sourceUrl;
  final bool synced;
  final bool hasWords;
  final bool instrumental;
  final bool cached;

  int get qualityScore => hasWords && synced ? 300 : synced ? 200 : 100;

  LyricsRecord asCached() => LyricsRecord(
        lines: lines,
        source: source,
        sourceUrl: sourceUrl,
        synced: synced,
        hasWords: hasWords,
        instrumental: instrumental,
        cached: true,
      );

  Map<String, dynamic> toJson() => {
        'lines': lines.map((l) => l.toJson()).toList(),
        'source': source,
        if (sourceUrl != null) 'sourceUrl': sourceUrl,
        'synced': synced,
        'hasWords': hasWords,
        'instrumental': instrumental,
      };

  factory LyricsRecord.fromJson(Map<String, dynamic> json) => LyricsRecord(
        lines: (json['lines'] is List)
            ? (json['lines'] as List)
                .whereType<Map>()
                .map((m) => LyricLine.fromJson(Map<String, dynamic>.from(m)))
                .toList()
            : const [],
        source: (json['source'] ?? 'Lyrics').toString(),
        sourceUrl: json['sourceUrl']?.toString(),
        synced: json['synced'] == true,
        hasWords: json['hasWords'] == true,
        instrumental: json['instrumental'] == true,
      );
}

@immutable
class ImmersivePreset {
  const ImmersivePreset({
    required this.id,
    required this.label,
    required this.hint,
    required this.zoom,
    required this.perspective,
    required this.depthSpacing,
    required this.spread,
    required this.tilt,
    required this.cameraSpeed,
    required this.glowIntensity,
    required this.wordScale,
    required this.bgStyle,
    required this.colorMode,
  });

  final String id;
  final String label;
  final String hint;
  final double zoom;
  final double perspective;
  final double depthSpacing;
  final double spread;
  final double tilt;
  final double cameraSpeed;
  final double glowIntensity;
  final double wordScale;
  final String bgStyle; // studio | oled | aurora | vignette
  final String colorMode; // dynamic | palette | monochrome
}

const List<ImmersivePreset> kImmersivePresets = [
  ImmersivePreset(
    id: 'balanced',
    label: 'Balanced',
    hint: 'Default studio mix',
    zoom: 100,
    perspective: 780,
    depthSpacing: 1150,
    spread: 100,
    tilt: 100,
    cameraSpeed: 100,
    glowIntensity: 100,
    wordScale: 100,
    bgStyle: 'studio',
    colorMode: 'dynamic',
  ),
  ImmersivePreset(
    id: 'cinema',
    label: 'Cinema zoom',
    hint: 'Deep tunnel & blur',
    zoom: 122,
    perspective: 620,
    depthSpacing: 1380,
    spread: 112,
    tilt: 85,
    cameraSpeed: 88,
    glowIntensity: 135,
    wordScale: 108,
    bgStyle: 'vignette',
    colorMode: 'dynamic',
  ),
  ImmersivePreset(
    id: 'oled',
    label: 'OLED neon',
    hint: 'Pure black stage',
    zoom: 108,
    perspective: 720,
    depthSpacing: 1060,
    spread: 100,
    tilt: 115,
    cameraSpeed: 112,
    glowIntensity: 155,
    wordScale: 104,
    bgStyle: 'oled',
    colorMode: 'palette',
  ),
  ImmersivePreset(
    id: 'aurora',
    label: 'Aurora drift',
    hint: 'Soft glowing wash',
    zoom: 96,
    perspective: 860,
    depthSpacing: 1180,
    spread: 118,
    tilt: 70,
    cameraSpeed: 82,
    glowIntensity: 125,
    wordScale: 96,
    bgStyle: 'aurora',
    colorMode: 'dynamic',
  ),
  ImmersivePreset(
    id: 'mono',
    label: 'Editorial mono',
    hint: 'Calm monochrome type',
    zoom: 95,
    perspective: 920,
    depthSpacing: 1100,
    spread: 85,
    tilt: 45,
    cameraSpeed: 90,
    glowIntensity: 35,
    wordScale: 100,
    bgStyle: 'studio',
    colorMode: 'monochrome',
  ),
];
