import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:valotune/data/services/lyrics_service.dart';
import 'package:valotune/domain/models/app_settings.dart';
import 'package:valotune/domain/models/buddy_command.dart';
import 'package:valotune/domain/models/song.dart';
import 'package:valotune/ui/core/theme/theme.dart';

void main() {
  test('MaterialTheme provides light, dark, medium, high contrast, and AMOLED schemes', () {
    final mt = MaterialTheme(const TextTheme());
    final light = mt.resolve(brightness: Brightness.light, contrast: 'standard');
    final dark = mt.resolve(brightness: Brightness.dark, contrast: 'standard');
    final darkHigh = mt.resolve(brightness: Brightness.dark, contrast: 'high');
    final amoled = mt.resolve(brightness: Brightness.dark, contrast: 'standard', amoled: true);

    expect(light.colorScheme.primary, const Color(0xff415f91));
    expect(dark.colorScheme.primary, const Color(0xffaac7ff));
    expect(darkHigh.colorScheme.onSurface, const Color(0xffffffff));
    expect(amoled.colorScheme.surface, const Color(0xff000000));
  });

  test('formatDuration formats seconds cleanly', () {
    expect(formatDuration(0), '0:00');
    expect(formatDuration(9), '0:09');
    expect(formatDuration(65), '1:05');
    expect(formatDuration(214), '3:34');
    expect(formatDuration(-5), '0:00');
  });

  test('LyricsService parses synced LRC and word-level enhanced LRC', () {
    final rec = LyricsService.parseLrc(
      '[00:10.50]Hello <00:10.50>world\n[00:15.00]Second line',
      source: 'Test',
    );
    expect(rec, isNotNull);
    expect(rec!.synced, isTrue);
    expect(rec.hasWords, isTrue);
    expect(rec.lines.length, 2);
    expect(rec.lines.first.time, closeTo(10.5, 0.01));
  });

  test('LyricsService parses TTML XML with word spans', () {
    const ttml = '''
      <tt><body><div>
        <p begin="00:01.00" end="00:03.00">
          <span begin="00:01.00" end="00:02.00">Hello</span>
          <span begin="00:02.00" end="00:03.00">World</span>
        </p>
      </div></body></tt>
    ''';
    final rec = LyricsService.parseTtml(ttml, source: 'TTML');
    expect(rec, isNotNull);
    expect(rec!.synced, isTrue);
    expect(rec.hasWords, isTrue);
    expect(rec.lines.first.text, 'Hello World');
  });

  test('parseBuddyCommand parses ValoTune commands accurately', () {
    expect(parseBuddyCommand('Hey Valo, pause').type, BuddyActionType.pause);
    expect(parseBuddyCommand('next song').type, BuddyActionType.next);
    final vol = parseBuddyCommand('set volume to 55');
    expect(vol.type, BuddyActionType.volumeSet);
    expect(vol.number, 55);
    final play = parseBuddyCommand('play lofi chill beats');
    expect(play.type, BuddyActionType.playQuery);
    expect(play.text, 'lofi chill beats');
    final nav = parseBuddyCommand('open 3d lyrics');
    expect(nav.type, BuddyActionType.navigate);
    expect(nav.text, 'lyrics3d');
  });

  test('AppSettings serializes and restores all fields cleanly', () {
    const orig = AppSettings(
      theme: 'light',
      contrast: 'high',
      amoledBlack: true,
      volume: 82,
      audioQuality: 'balanced',
      prefetchNext: false,
      ambientGlowStrength: 140,
      lyricsSyncOffset: -200,
      kl3dZoom: 120,
      kl3dWordScale: 112,
      kl3dParticles: false,
    );
    final restored = AppSettings.fromJson(orig.toJson());
    expect(restored.theme, 'light');
    expect(restored.contrast, 'high');
    expect(restored.amoledBlack, isTrue);
    expect(restored.volume, 82);
    expect(restored.audioQuality, 'balanced');
    expect(restored.prefetchNext, isFalse);
    expect(restored.ambientGlowStrength, 140);
    expect(restored.lyricsSyncOffset, -200);
    expect(restored.kl3dZoom, 120);
    expect(restored.kl3dWordScale, 112);
    expect(restored.kl3dParticles, isFalse);
    expect(restored.playerControls, 'material');
    expect(AppSettings.fromJson({'playerControls': 'sling'}).playerControls, 'material');
  });

  test('LyricsService parses kpoe, lyricsdb, zarz, liriqo, and lyricsfile word sync', () {
    final kpoe = LyricsService.parseKpoe({
      'type': 'word',
      'lyrics': [
        {
          'time': 1000,
          'text': 'Hello world',
          'syllabus': [
            {'text': 'Hel', 'time': 1000, 'duration': 200},
            {'text': 'lo ', 'time': 1200, 'duration': 200},
            {'text': 'world', 'time': 1400, 'duration': 350},
          ],
        },
      ],
    });
    expect(kpoe?.hasWords, isTrue);
    expect(kpoe?.lines.first.words.map((w) => w.text).toList(), ['Hello', 'world']);

    final ldb = LyricsService.parseLyricsDb([
      [
        [1, 2000, 300, 'Night '],
        [1, 2300, 400, 'sky'],
      ],
    ]);
    expect(ldb?.hasWords, isTrue);
    expect(ldb?.lines.first.text, 'Night sky');

    final zarz = LyricsService.parseZarz({
      'type': 'synced',
      'content': [
        {
          'timestamp': 3000,
          'text': [
            {'text': 'Glow', 'part': false, 'timestamp': 3000, 'endtime': 3300},
            {'text': 'ing', 'part': true, 'timestamp': 3300, 'endtime': 3600},
          ],
        },
      ],
    });
    expect(zarz?.hasWords, isTrue);
    expect(zarz?.lines.first.words.first.text, 'Glowing');

    final lq = LyricsService.parseLiriQo({
      'primary': {
        'syncLevel': 'word',
        'timed': [
          {'id': 1, 'text': 'Echo', 'start': 4000, 'end': 4600},
        ],
        'words': {
          '1': [
            {'text': 'Echo', 'start': 4000, 'end': 4600},
          ],
        },
      },
    });
    expect(lq?.hasWords, isTrue);
    expect(lq?.lines.first.words.first.text, 'Echo');

    final lf = LyricsService.parseLrclibLyricsfile('''
lines:
  - text: "Run away"
    start_ms: 5000
    end_ms: 6000
    words:
      - text: "Run "
        start_ms: 5000
        end_ms: 5400
      - text: "away"
        start_ms: 5400
        end_ms: 6000
''');
    expect(lf.length, 1);
    expect(lf.first.words.map((w) => w.text).toList(), ['Run', 'away']);
  });
}
