import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanTitle,
  firstArtist,
  parseFastLyricsResponse,
  parseLrc,
  parseLrclibRecord,
  parseTtml,
  scoreLyricsResult,
  type LyricsRec,
} from './lyricsParsers';
import {
  _resetLyricsCacheForTests,
  clearLyricsCache,
  getCachedLyrics,
  getLyricsCacheStats,
  getOrFetchLyrics,
  setCachedLyrics,
} from './lyricsCache';

describe('lyricsParsers', () => {
  it('cleans titles and extracts primary artist', () => {
    assert.equal(cleanTitle('Blinding Lights (Official Video) [4K]'), 'Blinding Lights');
    assert.equal(cleanTitle('Starboy - Official Audio'), 'Starboy');
    assert.equal(cleanTitle('Tum Hi Ho | Official Video Song'), 'Tum Hi Ho');
    assert.equal(firstArtist('The Weeknd, Daft Punk'), 'The Weeknd');
    assert.equal(firstArtist('Drake & Future'), 'Drake');
    assert.equal(firstArtist('Ed Sheeran - Topic'), 'Ed Sheeran');
  });

  it('parses standard LRC and skips metadata tags', () => {
    const lrc = `
[ti:Test Song]
[ar:Test Artist]
[00:12.50]Hello world
[00:16.00]Second line
    `;
    const lines = parseLrc(lrc);
    assert.equal(lines.length, 2);
    assert.equal(lines[0].time, 12.5);
    assert.equal(lines[0].text, 'Hello world');
    assert.equal(lines[0].words, undefined);
    assert.equal(lines[1].time, 16);
  });

  it('parses enhanced word-synced LRC tags', () => {
    const lrc = '[00:05.00]<00:05.00>We <00:05.40>run <00:05.90>the <00:06.20>night';
    const lines = parseLrc(lrc);
    assert.equal(lines.length, 1);
    assert.equal(lines[0].text, 'We run the night');
    assert.equal(lines[0].words?.length, 4);
    assert.equal(lines[0].words?.[0].text, 'We');
    assert.equal(lines[0].words?.[0].start, 5);
    assert.equal(lines[0].words?.[0].end, 5.4);
    assert.equal(lines[0].words?.[3].text, 'night');
  });

  it('parses Apple Music / lrc.red TTML word-timed lyrics and joins syllables', () => {
    const xml = `
<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">
  <body><div>
    <p begin="00:01:02.100" end="00:01:05.000">
      <span begin="62.100s" end="62.500s">Hap</span><span begin="62.500s" end="62.900s">py</span>
      <span begin="00:01:03.000" end="00:01:03.800">days</span>
      <span ttm:role="x-translation">Dias felices</span>
    </p>
    <p begin="65000ms" end="68000ms">Simple line</p>
  </div></body>
</tt>`;
    const parsed = parseTtml(xml);
    assert.equal(parsed.hasWords, true);
    assert.equal(parsed.synced, true);
    assert.equal(parsed.lines.length, 2);
    assert.equal(parsed.lines[0].time, 62.1);
    assert.equal(parsed.lines[0].text, 'Happy days');
    assert.equal(parsed.lines[0].words?.length, 2);
    assert.equal(parsed.lines[0].words?.[0].text, 'Happy');
    assert.equal(parsed.lines[0].words?.[0].end, 62.9);
    assert.equal(parsed.lines[1].time, 65);
    assert.equal(parsed.lines[1].text, 'Simple line');
  });

  it('parses LRCLIB word-sync JSON extension and instrumental records', () => {
    const wordRec = parseLrclibRecord({
      hasWordSync: true,
      lines: [
        {
          startTime: 1.2,
          text: 'Fade away',
          words: [
            { text: 'Fade', start: 1.2, end: 1.6 },
            { text: 'away', start: 1.6, end: 2.2 },
          ],
        },
      ],
    });
    assert.ok(wordRec);
    assert.equal(wordRec.synced, true);
    assert.equal(wordRec.hasWords, true);
    assert.equal(wordRec.lines[0].words?.length, 2);

    const inst = parseLrclibRecord({ instrumental: true });
    assert.equal(inst?.instrumental, true);
  });

  it('scores word-synced > line-synced > plain > instrumental > empty', () => {
    const word: LyricsRec = {
      source: 'lrc.red',
      synced: true,
      hasWords: true,
      lines: [{ time: 1, text: 'Hi', words: [{ text: 'Hi', start: 1, end: 2 }] }],
    };
    const synced: LyricsRec = { source: 'LRCLIB', synced: true, lines: [{ time: 1, text: 'Hi' }] };
    const plain: LyricsRec = { source: 'YTM', synced: false, lines: [{ time: null, text: 'Hi' }] };
    const inst: LyricsRec = { source: 'LRCLIB', synced: false, instrumental: true, lines: [] };
    assert.ok(scoreLyricsResult(word) > scoreLyricsResult(synced));
    assert.ok(scoreLyricsResult(synced) > scoreLyricsResult(plain));
    assert.ok(scoreLyricsResult(plain) > scoreLyricsResult(inst));
    assert.equal(scoreLyricsResult(null), 0);
  });

  it('parses fast API TTML payload and preserves sourceUrl', () => {
    const rec = parseFastLyricsResponse({
      format: 'ttml',
      source: 'lrc.red',
      sourceUrl: 'https://lrc.red',
      hasWords: true,
      data: '<tt><body><p begin="00:01.000" end="00:03.000"><span begin="00:01.000" end="00:02.000">Hello</span></p></body></tt>',
    });
    assert.ok(rec);
    assert.equal(rec.source, 'lrc.red');
    assert.equal(rec.sourceUrl, 'https://lrc.red');
    assert.equal(rec.hasWords, true);
  });

  it('parses nested TTML x-bg spans and tt: prefixes without dropping words', () => {
    const xml = `
<tt:tt xmlns:tt="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">
  <tt:body><tt:div>
    <tt:p begin="00:10.000" end="00:13.000">
      <tt:span begin="00:10.000" end="00:10.500">Lead</tt:span>
      <tt:span ttm:role="x-bg">
        <tt:span begin="00:10.600" end="00:11.200">echo</tt:span>
        <tt:span begin="00:11.200" end="00:11.800">now</tt:span>
      </tt:span>
      <tt:span ttm:role="x-translation"><tt:span>Ignored</tt:span></tt:span>
    </tt:p>
  </tt:div></tt:body>
</tt:tt>`;
    const parsed = parseTtml(xml);
    assert.equal(parsed.hasWords, true);
    assert.equal(parsed.lines.length, 1);
    assert.equal(parsed.lines[0].text, 'Lead echo now');
    assert.equal(parsed.lines[0].words?.length, 3);
  });

  it('parses LrcMux KPOE word-by-word syllabus JSON', () => {
    const rec = parseFastLyricsResponse({
      format: 'kpoe',
      source: 'LrcMux',
      hasWords: true,
      data: {
        type: 'Word',
        lyrics: [
          {
            time: 9850,
            duration: 2225,
            text: "The club isn't best",
            syllabus: [
              { text: 'The ', time: 9850, duration: 200 },
              { text: 'club ', time: 10050, duration: 300 },
              { text: 'is', time: 10350, duration: 150 },
              { text: "n't ", time: 10500, duration: 200 },
              { text: 'best', time: 10700, duration: 400 },
            ],
          },
        ],
      },
    });
    assert.ok(rec);
    assert.equal(rec.hasWords, true);
    assert.equal(rec.synced, true);
    assert.equal(rec.lines[0].words?.length, 4);
    assert.equal(rec.lines[0].words?.[2].text, "isn't");
  });

  it('parses LyricsDB word-tuple arrays and joins syllables', () => {
    const rec = parseFastLyricsResponse({
      format: 'lyricsdb',
      source: 'LyricsDB',
      hasWords: true,
      data: [
        [
          [1, 9929, 147, 'The '],
          [1, 10076, 229, 'club'],
          [1, 10305, 100, '-in'],
          'translation text',
          '',
        ],
      ],
    });
    assert.ok(rec);
    assert.equal(rec.hasWords, true);
    assert.equal(rec.synced, true);
    assert.equal(rec.lines[0].words?.length, 2);
    assert.equal(rec.lines[0].words?.[1].text, 'club-in');
  });

  it('parses LRCLIB YAML lyricsfile word-by-word timing', () => {
    const rec = parseLrclibRecord({
      trackName: 'Shape of You',
      artistName: 'Ed Sheeran',
      hasWordSync: true,
      syncedLyrics: "[00:09.85] The club isn't",
      lyricsfile: `version: '1.0'
lines:
- text: The club isn't
  start_ms: 9850
  end_ms: 12010
  words:
  - text: 'The '
    start_ms: 10023
  - text: 'club '
    start_ms: 11294
  - text: 'isn''t'
    start_ms: 11390
`,
    });
    assert.ok(rec);
    assert.equal(rec.hasWords, true);
    assert.equal(rec.lines[0].words?.length, 3);
    assert.equal(rec.lines[0].words?.[2].text, "isn't");
    assert.equal(rec.lines[0].words?.[0].start, 10.023);
  });
});

describe('lyricsCache', () => {
  beforeEach(() => {
    _resetLyricsCacheForTests();
  });

  it('returns cached synced hit instantly and shares it with auto mode', () => {
    const song = { videoId: 'abc123def', name: 'Test', artist: 'Artist' };
    const rec: LyricsRec = {
      source: 'lrc.red',
      sourceUrl: 'https://lrc.red',
      synced: true,
      hasWords: true,
      lines: [{ time: 1, text: 'Hello', words: [{ text: 'Hello', start: 1, end: 2 }] }],
    };
    setCachedLyrics(song, 'lrcred', rec);

    const exact = getCachedLyrics(song, 'lrcred');
    assert.equal(exact?.status, 'ready');
    assert.equal(exact?.rec?.cached, true);
    assert.equal(exact?.rec?.sourceUrl, 'https://lrc.red');

    const auto = getCachedLyrics(song, 'auto');
    assert.equal(auto?.status, 'ready');
    assert.equal(auto?.rec?.source, 'lrc.red');
  });

  it('deduplicates concurrent in-flight requests', async () => {
    let calls = 0;
    const fetcher = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return { source: 'Binimum', synced: true, lines: [{ time: 1, text: 'One' }] };
    };
    const [a, b] = await Promise.all([
      getOrFetchLyrics('auto::vid:xyz', fetcher),
      getOrFetchLyrics('auto::vid:xyz', fetcher),
    ]);
    assert.equal(calls, 1);
    assert.deepEqual(a, b);
  });

  it('evicts oldest entries past LRU cap and clears cleanly', () => {
    for (let i = 0; i < 95; i += 1) {
      setCachedLyrics({ videoId: `vid_${i}`, name: `Song ${i}`, artist: 'A' }, 'auto', {
        source: 'LRCLIB',
        synced: true,
        lines: [{ time: 0, text: `line ${i}` }],
      });
    }
    const stats = getLyricsCacheStats();
    assert.ok(stats.count <= stats.max);
    assert.equal(getCachedLyrics({ videoId: 'vid_0', name: 'Song 0', artist: 'A' }, 'auto'), null);
    assert.ok(getCachedLyrics({ videoId: 'vid_94', name: 'Song 94', artist: 'A' }, 'auto'));

    clearLyricsCache();
    assert.equal(getLyricsCacheStats().count, 0);
  });
});
