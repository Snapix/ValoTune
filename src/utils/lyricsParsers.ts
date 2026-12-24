export type Word = { text: string; start: number; end: number };
export type Line = { time: number | null; text: string; words?: Word[] };
export type LyricsRec = {
  lines: Line[];
  synced: boolean;
  hasWords?: boolean;
  instrumental?: boolean;
  source: string;
  sourceUrl?: string;
  cached?: boolean;
};

export type LyricsPayloadFormat = 'ttml' | 'lrc' | 'kpoe' | 'lyricsdb' | 'zarz' | 'liriqo' | 'lrclib' | 'plain';

export type FastLyricsApiResponse = {
  format: LyricsPayloadFormat;
  source: string;
  sourceUrl?: string;
  hasWords?: boolean;
  data: unknown;
};

export const normMatch = (s: string) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');

export const cleanTitle = (t: string) =>
  String(t || '')
    .replace(/[([][^)\]]*(official|video|audio|lyric|remaster|visuali[sz]er|hd|4k|uhd|feat|ft\.?|prod\.?|from\s+"?|original\s+motion\s+picture)[^)\]]*[)\]]/gi, '')
    .replace(/\s+(?:-|\|)\s+(official|lyric|audio|video|remaster|music\s+video|visuali[sz]er).*$/i, '')
    .replace(/\s+-\s+(single|ep)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim() || String(t || '').trim();

export const firstArtist = (a: string) =>
  String(a || '')
    .replace(/\s*-\s*Topic\s*$/i, '')
    .split(/\s*(?:,|&|\/|•|;|\bx\b|\bfeat\.?\b|\bft\.?\b|\bwith\b)\s*/i)[0]
    .replace(/\s*-\s*Topic\s*$/i, '')
    .trim();

export const wordSeparator = (previous: string, next: string) =>
  !/\s$/u.test(previous) &&
  !/^\s/u.test(next) &&
  !/^[,.;:!?%)\]}…’'”]/u.test(next) &&
  !/[([{“‘]$/u.test(previous);

export function joinWords(words: Word[]): string {
  return words
    .reduce((result, word, index) => {
      if (!index) return word.text;
      const prev = words[index - 1].text;
      return result + (wordSeparator(prev, word.text) ? ' ' : '') + word.text;
    }, '')
    .trim();
}

export function plainLines(text: string): Line[] {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => ({ time: null, text: line.trim() }))
    .filter((line) => line.text);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function parseTimestampToken(raw: string): number | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (s.endsWith('ms')) {
    const val = Number(s.slice(0, -2));
    return Number.isFinite(val) && val >= 0 ? val / 1000 : null;
  }
  if (s.endsWith('s') && !s.includes(':')) {
    const val = Number(s.slice(0, -1));
    return Number.isFinite(val) && val >= 0 ? val : null;
  }
  const hms = s.match(/^(\d+):(\d{1,2}):(\d{1,2})(?:[.,:](\d{1,4}))?$/);
  if (hms) {
    const frac = hms[4] ? Number('0.' + hms[4]) : 0;
    return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]) + frac;
  }
  const ms = s.match(/^(\d{1,3}):(\d{1,2})(?:[.,:](\d{1,4}))?$/);
  if (ms) {
    const frac = ms[3] ? Number('0.' + ms[3]) : 0;
    return Number(ms[1]) * 60 + Number(ms[2]) + frac;
  }
  const plainSec = Number(s);
  return Number.isFinite(plainSec) && plainSec >= 0 ? plainSec : null;
}

function readAttr(attrs: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i');
  const match = attrs.match(re);
  return match ? decodeXmlEntities(match[2] ?? match[3] ?? '') : null;
}

/**
 * Parse LRC and Enhanced LRC (word-timed `<mm:ss.xx>word` tags) into lines.
 */
export function parseLrc(value: string): Line[] {
  const out: Line[] = [];
  for (const raw of String(value || '').split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (/^\[(ar|ti|al|by|offset|length|re|ve|id):/i.test(trimmed)) continue;

    const lineTags = [...trimmed.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!lineTags.length) continue;

    const body = trimmed.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, '').trim();
    if (!body) continue;

    const wordTagMatches = [...body.matchAll(/<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g)];
    if (wordTagMatches.length > 0) {
      const segments: Array<{ start: number; text: string }> = [];
      for (let i = 0; i < wordTagMatches.length; i += 1) {
        const m = wordTagMatches[i];
        const start = Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number('0.' + m[3]) : 0);
        const startIdx = (m.index ?? 0) + m[0].length;
        const endIdx = i + 1 < wordTagMatches.length ? (wordTagMatches[i + 1].index ?? body.length) : body.length;
        const text = body.slice(startIdx, endIdx).trim();
        if (text) segments.push({ start, text });
      }
      const lineTime = Number(lineTags[0][1]) * 60 + Number(lineTags[0][2]) + (lineTags[0][3] ? Number('0.' + lineTags[0][3]) : 0);
      const words: Word[] = segments.map((seg, i) => {
        const nextStart = segments[i + 1]?.start;
        const end = nextStart !== undefined && nextStart >= seg.start ? nextStart : seg.start + 0.45;
        return { text: seg.text, start: Math.max(0, seg.start), end: Math.max(seg.start, end) };
      });
      const text = joinWords(words) || body.replace(/<[^>]+>/g, '').trim();
      for (const m of lineTags) {
        const t = Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number('0.' + m[3]) : 0);
        out.push({ time: t || lineTime, text, ...(words.length ? { words } : {}) });
      }
    } else {
      const text = body.replace(/<[^>]+>/g, '').trim();
      if (!text) continue;
      for (const m of lineTags) {
        const t = Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number('0.' + m[3]) : 0);
        out.push({ time: t, text });
      }
    }
  }
  return out.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
}

/**
 * Pure tokenizer TTML parser (compatible with Apple Music / BetterLyrics / lrc.red / Binimum / Unison).
 * Handles nested `<span>` tags (e.g. `<span ttm:role="x-bg">`) and optional `tt:` prefixes without DOMParser.
 */
export function parseTtml(xml: string): { lines: Line[]; hasWords: boolean; synced: boolean } {
  const input = String(xml || '');
  if (!/<(?:tt:)?p\b/i.test(input)) return { lines: [], hasWords: false, synced: false };

  const lines: Line[] = [];
  let anyWords = false;
  let anyTimed = false;

  const pRegex = /<(?:tt:)?p\b([^>]*)>([\s\S]*?)<\/(?:tt:)?p>/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRegex.exec(input)) !== null) {
    const pAttrs = pMatch[1] || '';
    const pBody = pMatch[2] || '';
    const pBegin = parseTimestampToken(readAttr(pAttrs, 'begin') || '');
    const pEnd = parseTimestampToken(readAttr(pAttrs, 'end') || '');
    if (pBegin !== null) anyTimed = true;

    const words: Word[] = [];
    // Walk tokens inside <p> with a span stack so nested spans (like x-bg, x-translation) are parsed accurately.
    const tokenRe = /<\/?(?:tt:)?span\b[^>]*>|[^<]+|<[^>]*>/gi;
    const spanStack: Array<{
      role: string;
      begin: number | null;
      end: number | null;
      ignored: boolean;
      text: string;
    }> = [];
    let gapSinceLastWord = '';
    let tokMatch: RegExpExecArray | null;

    while ((tokMatch = tokenRe.exec(pBody)) !== null) {
      const tok = tokMatch[0];
      if (/^<(?:tt:)?span\b/i.test(tok)) {
        const selfClosing = /\/>\s*$/.test(tok);
        if (selfClosing) continue;
        const attrs = tok.replace(/^<(?:tt:)?span\b/i, '').replace(/>$/, '');
        const role = (readAttr(attrs, 'ttm:role') || '').toLowerCase();
        const begin = parseTimestampToken(readAttr(attrs, 'begin') || '');
        const end = parseTimestampToken(readAttr(attrs, 'end') || '');
        const parentIgnored = spanStack.some((s) => s.ignored);
        const ignored = parentIgnored || role === 'x-translation' || role === 'x-roman';
        spanStack.push({ role, begin, end, ignored, text: '' });
      } else if (/^<\/(?:tt:)?span\s*>/i.test(tok)) {
        const frame = spanStack.pop();
        if (!frame || frame.ignored) continue;
        const cleanWord = decodeXmlEntities(frame.text).trim();
        if (!cleanWord) {
          gapSinceLastWord += frame.text;
          continue;
        }
        const hasLeadingSpace = /\s/.test(gapSinceLastWord) || /^\s/.test(decodeXmlEntities(frame.text));
        if (frame.begin !== null) {
          anyTimed = true;
          anyWords = true;
          const start = frame.begin;
          const end = frame.end !== null && frame.end >= start ? frame.end : start + 0.35;
          if (
            words.length > 0 &&
            !hasLeadingSpace &&
            !/^[,.;:!?%)\]}…’'”]/u.test(cleanWord) &&
            !/[([{“‘]$/u.test(words[words.length - 1].text)
          ) {
            const prev = words[words.length - 1];
            prev.text += cleanWord;
            prev.end = Math.max(prev.end, end);
          } else {
            words.push({ text: cleanWord, start, end });
          }
          gapSinceLastWord = /\s$/.test(decodeXmlEntities(frame.text)) ? ' ' : '';
        } else if (words.length > 0 && pBegin !== null) {
          const prev = words[words.length - 1];
          if (!hasLeadingSpace) prev.text += cleanWord;
          else words.push({ text: cleanWord, start: prev.end, end: prev.end + 0.25 });
          gapSinceLastWord = '';
        }
      } else if (!tok.startsWith('<')) {
        if (spanStack.length > 0) {
          const top = spanStack[spanStack.length - 1];
          if (!top.ignored) {
            if (!tok.trim() && top.begin === null) {
              gapSinceLastWord += tok;
            } else {
              top.text += tok;
            }
          }
        } else {
          gapSinceLastWord += tok;
        }
      }
    }

    if (words.length > 0) {
      words.sort((a, b) => a.start - b.start);
      const text = joinWords(words);
      const time = pBegin ?? words[0].start;
      if (pEnd !== null && words[words.length - 1].end < pEnd && words[words.length - 1].end === words[words.length - 1].start) {
        words[words.length - 1].end = pEnd;
      }
      if (text) lines.push({ time, text, words });
    } else {
      const stripped = pBody
        .replace(/<(?:tt:)?span\b[^>]*ttm:role\s*=\s*["']x-(?:translation|roman)["'][^>]*>[\s\S]*?<\/(?:tt:)?span>/gi, '')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]+>/g, '');
      const text = decodeXmlEntities(stripped).replace(/\s+/g, ' ').trim();
      if (text) lines.push({ time: pBegin, text });
    }
  }

  lines.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
  return { lines, hasWords: anyWords, synced: anyTimed && lines.some((l) => l.time !== null) };
}

/**
 * Parse KPOE / LyricsPlus v2 JSON (used by api.lrcmux.dev/compat/kpoe/v2/lyrics/get).
 */
type KpoeSyllable = { text?: string; time?: number; duration?: number };
type KpoeLine = { time?: number; duration?: number; text?: string; syllabus?: KpoeSyllable[] };
type KpoePayload = { type?: string; lyrics?: KpoeLine[] };

export function parseKpoePayload(data: unknown, source = 'LrcMux', sourceUrl?: string): LyricsRec | null {
  const payload = data as KpoePayload | null;
  if (!payload || !Array.isArray(payload.lyrics)) return null;
  let anyWords = false;
  let anyTimed = false;
  const isUnsynced = String(payload.type || '').toLowerCase() === 'plain';

  const lines: Line[] = payload.lyrics
    .map((line): Line | null => {
      const lineTime = Number.isFinite(line.time) ? Math.max(0, Number(line.time) / 1000) : null;
      if (lineTime !== null && !isUnsynced) anyTimed = true;

      const rawSyl = Array.isArray(line.syllabus) ? line.syllabus : [];
      const words: Word[] = [];
      let prevHadTrailingSpace = true;

      for (const s of rawSyl) {
        const rawText = String(s?.text ?? '');
        const clean = rawText.trim();
        if (!clean) {
          if (/\s/.test(rawText)) prevHadTrailingSpace = true;
          continue;
        }
        const start = Number.isFinite(s?.time) ? Math.max(0, Number(s.time) / 1000) : (lineTime ?? 0);
        const dur = Number.isFinite(s?.duration) && Number(s.duration) > 0 ? Number(s.duration) / 1000 : 0.35;
        const end = start + dur;
        const startsWithSpace = /^\s/.test(rawText);

        if (
          words.length > 0 &&
          !prevHadTrailingSpace &&
          !startsWithSpace &&
          !/^[,.;:!?%)\]}…’'”]/u.test(clean)
        ) {
          const prev = words[words.length - 1];
          prev.text += clean;
          prev.end = Math.max(prev.end, end);
        } else {
          words.push({ text: clean, start, end });
        }
        prevHadTrailingSpace = /\s$/.test(rawText);
      }

      if (words.length > 0 && !isUnsynced) anyWords = true;
      const text = String(line.text || '').trim() || joinWords(words);
      if (!text) return null;
      return {
        time: isUnsynced ? null : (lineTime ?? words[0]?.start ?? null),
        text,
        ...(words.length > 0 && !isUnsynced ? { words } : {}),
      };
    })
    .filter((l): l is Line => l !== null)
    .sort((a, b) => (a.time ?? 0) - (b.time ?? 0));

  if (!lines.length) return null;
  return { lines, synced: !isUnsynced && (anyTimed || anyWords), hasWords: anyWords, source, sourceUrl };
}

/**
 * Parse LyricsDB word-tuple array: `[[[voice, startMs, durationMs, "word "], ..., "translation", "romanization"], ...]`
 */
export function parseLyricsDbPayload(data: unknown, source = 'LyricsDB', sourceUrl?: string): LyricsRec | null {
  if (!Array.isArray(data) || !data.length) return null;
  let anyWords = false;
  let anyTimed = false;

  const lines: Line[] = data
    .map((entry): Line | null => {
      if (!Array.isArray(entry)) return null;
      const words: Word[] = [];
      let prevHadTrailingSpace = true;

      for (const token of entry) {
        if (!Array.isArray(token) || token.length < 4) continue;
        const startMs = Number(token[1]);
        const durMs = Number(token[2]);
        const rawText = String(token[3] ?? '');
        if (!Number.isFinite(startMs) || startMs < 0) continue;
        const clean = rawText.trim();
        if (!clean) {
          if (/\s/.test(rawText)) prevHadTrailingSpace = true;
          continue;
        }
        const start = startMs / 1000;
        const end = start + (Number.isFinite(durMs) && durMs > 0 ? durMs / 1000 : 0.35);
        const startsWithSpace = /^\s/.test(rawText);

        if (
          words.length > 0 &&
          !prevHadTrailingSpace &&
          !startsWithSpace &&
          !/^[,.;:!?%)\]}…’'”]/u.test(clean)
        ) {
          const prev = words[words.length - 1];
          prev.text += clean;
          prev.end = Math.max(prev.end, end);
        } else {
          words.push({ text: clean, start, end });
        }
        prevHadTrailingSpace = /\s$/.test(rawText);
      }

      if (!words.length) return null;
      anyWords = true;
      anyTimed = true;
      return { time: words[0].start, text: joinWords(words), words };
    })
    .filter((l): l is Line => l !== null)
    .sort((a, b) => (a.time ?? 0) - (b.time ?? 0));

  if (!lines.length) return null;
  return { lines, synced: anyTimed, hasWords: anyWords, source, sourceUrl };
}

function unquoteYaml(val: string): string {
  const s = val.trim();
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, '\n');
  }
  return s;
}

/**
 * Parse LRCLIB's YAML `lyricsfile` word-by-word format (used when `hasWordSync: true`).
 */
export function parseLrclibLyricsfile(yaml: string): Line[] {
  const input = String(yaml || '');
  if (!input.includes('lines:') || !input.includes('words:')) return [];

  const lines: Line[] = [];
  let inLines = false;
  let inWords = false;
  let curLine: { text: string; startMs: number | null; endMs: number | null; words: Array<{ text: string; startMs: number | null; endMs: number | null; hadTrailingSpace: boolean }> } | null = null;
  let curWord: { text: string; startMs: number | null; endMs: number | null; hadTrailingSpace: boolean } | null = null;

  const flushWord = () => {
    if (curLine && curWord && curWord.text.trim()) {
      curLine.words.push(curWord);
    }
    curWord = null;
  };
  const flushLine = () => {
    flushWord();
    if (!curLine) return;
    const rawWords = curLine.words.filter((w) => w.startMs !== null);
    const words: Word[] = [];
    for (let i = 0; i < rawWords.length; i += 1) {
      const rw = rawWords[i];
      const start = Math.max(0, (rw.startMs as number) / 1000);
      const nextStartMs = rawWords[i + 1]?.startMs;
      const fallbackEndMs = curLine.endMs ?? ((rw.startMs as number) + 350);
      const endMs = rw.endMs ?? (nextStartMs !== null && nextStartMs !== undefined && nextStartMs >= (rw.startMs as number) ? nextStartMs : fallbackEndMs);
      const end = Math.max(start, endMs / 1000);
      const clean = rw.text.trim();
      const prev = rawWords[i - 1];
      if (words.length > 0 && prev && !prev.hadTrailingSpace && !/^\s/.test(rw.text) && !/^[,.;:!?%)\]}…’'”]/u.test(clean)) {
        words[words.length - 1].text += clean;
        words[words.length - 1].end = Math.max(words[words.length - 1].end, end);
      } else {
        words.push({ text: clean, start, end });
      }
    }
    const lineTime = curLine.startMs !== null ? Math.max(0, curLine.startMs / 1000) : (words[0]?.start ?? null);
    const text = curLine.text.trim() || joinWords(words);
    if (text) {
      lines.push({ time: lineTime, text, ...(words.length ? { words } : {}) });
    }
    curLine = null;
    inWords = false;
  };

  for (const raw of input.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!inLines) {
      if (trimmed === 'lines:') inLines = true;
      continue;
    }
    if (/^-\s+text:\s*/.test(raw)) {
      flushLine();
      const val = unquoteYaml(raw.replace(/^-\s+text:\s*/, ''));
      curLine = { text: val, startMs: null, endMs: null, words: [] };
      continue;
    }
    if (!curLine) continue;
    if (/^\s+-\s+text:\s*/.test(raw)) {
      flushWord();
      const val = unquoteYaml(raw.replace(/^\s+-\s+text:\s*/, ''));
      curWord = { text: val, startMs: null, endMs: null, hadTrailingSpace: /\s$/.test(val) };
      inWords = true;
      continue;
    }
    if (inWords && curWord) {
      const mStart = trimmed.match(/^start_ms:\s*(\d+(?:\.\d+)?)$/);
      if (mStart) { curWord.startMs = Number(mStart[1]); continue; }
      const mEnd = trimmed.match(/^end_ms:\s*(\d+(?:\.\d+)?)$/);
      if (mEnd) { curWord.endMs = Number(mEnd[1]); continue; }
    }
    const mLineStart = trimmed.match(/^start_ms:\s*(\d+(?:\.\d+)?)$/);
    if (mLineStart && !inWords) { curLine.startMs = Number(mLineStart[1]); continue; }
    const mLineEnd = trimmed.match(/^end_ms:\s*(\d+(?:\.\d+)?)$/);
    if (mLineEnd && !inWords) { curLine.endMs = Number(mLineEnd[1]); continue; }
    if (trimmed === 'words:') { inWords = true; continue; }
  }
  flushLine();

  return lines.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
}

type ZarzDetail = { text?: string; part?: boolean; timestamp?: number; endtime?: number };
type ZarzPayload = {
  type?: string;
  content?: Array<{ timestamp?: number; text?: ZarzDetail[]; background?: boolean; backgroundText?: ZarzDetail[] }>;
  plain?: string;
};

export function parseZarzPayload(data: unknown, source = 'Zarz-LRC', sourceUrl?: string): LyricsRec | null {
  const payload = data as ZarzPayload | null;
  if (!payload || typeof payload !== 'object') return null;
  const kind = String(payload.type || '').toLowerCase();
  if (kind === 'unsynced' && payload.plain?.trim()) {
    return { lines: plainLines(payload.plain), synced: false, hasWords: false, source, sourceUrl };
  }
  if (!Array.isArray(payload.content)) {
    return payload.plain?.trim()
      ? { lines: plainLines(payload.plain), synced: false, hasWords: false, source, sourceUrl }
      : null;
  }
  let hasWords = false;
  const lines: Line[] = payload.content
    .map((line) => {
      const details = Array.isArray(line.text) ? line.text : [];
      const words: Word[] = [];
      for (const detail of details) {
        const fragment = String(detail.text || '');
        if (!fragment) continue;
        const start = Math.max(0, Number(detail.timestamp ?? line.timestamp ?? 0) / 1000);
        const end = Math.max(start, Number(detail.endtime ?? detail.timestamp ?? line.timestamp ?? 0) / 1000);
        if (detail.part && words.length) {
          const previous = words[words.length - 1];
          previous.text += fragment;
          previous.end = Math.max(previous.end, end);
        } else {
          words.push({ text: fragment, start, end });
        }
      }
      if (words.length) hasWords = true;
      const text = joinWords(words);
      return {
        time: Math.max(0, Number(line.timestamp || 0) / 1000),
        text,
        ...(words.length ? { words } : {}),
      };
    })
    .filter((line) => line.text);

  if (lines.length) {
    return { lines, synced: kind !== 'unsynced', hasWords, source, sourceUrl };
  }
  return payload.plain?.trim()
    ? { lines: plainLines(payload.plain), synced: false, hasWords: false, source, sourceUrl }
    : null;
}

type LiriQoWord = { text?: string; start?: number; end?: number };
type LiriQoLine = { id?: number; text?: string; start?: number; end?: number; words?: LiriQoWord[] };
type LiriQoTrack = { syncLevel?: string; timed?: LiriQoLine[]; words?: Record<string, LiriQoWord[]>; plain?: string };
type LiriQoPayload = { primary?: LiriQoTrack; tracks?: LiriQoTrack[] };

export function parseLiriQoPayload(data: unknown, source = 'LiriQo', sourceUrl?: string): LyricsRec | null {
  const payload = data as LiriQoPayload | null;
  if (!payload || typeof payload !== 'object') return null;
  const track = payload.primary || payload.tracks?.[0];
  const timed = Array.isArray(track?.timed) ? track.timed : [];
  const hasRealTimedLines =
    track?.syncLevel !== 'plain' && timed.some((line) => Number.isFinite(line.start) && Number(line.start) >= 0);

  if (hasRealTimedLines) {
    let hasWords = false;
    const lines = timed
      .filter((line) => typeof line.text === 'string' && line.text.trim() && Number.isFinite(line.start))
      .map((line) => {
        const rawWords = Array.isArray(line.words)
          ? line.words
          : track?.words && line.id !== undefined
            ? track.words[String(line.id)]
            : undefined;
        const words = Array.isArray(rawWords)
          ? rawWords
              .filter((w) => typeof w.text === 'string' && Number.isFinite(w.start) && Number.isFinite(w.end))
              .map((w) => ({
                text: w.text!,
                start: Math.max(0, Number(w.start) / 1000),
                end: Math.max(0, Number(w.end) / 1000),
              }))
          : [];
        if (words.length) hasWords = true;
        return {
          time: Math.max(0, Number(line.start) / 1000),
          text: line.text!.trim(),
          ...(words.length ? { words } : {}),
        };
      })
      .sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
    if (lines.length) return { lines, synced: true, hasWords, source, sourceUrl };
  }
  const text = track?.plain || timed.map((line) => line.text || '').join('\n');
  return text.trim() ? { lines: plainLines(text), synced: false, hasWords: false, source, sourceUrl } : null;
}

export type LrclibRecord = {
  trackName?: string;
  name?: string;
  artistName?: string;
  duration?: number;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
  lyricsfile?: string | null;
  instrumental?: boolean;
  hasWordSync?: boolean;
  lines?: Array<{
    time?: number;
    startTime?: number;
    start?: number;
    text?: string;
    words?: Array<{ text?: string; word?: string; start?: number; startTime?: number; end?: number; endTime?: number }>;
  }>;
};

function toSeconds(v: number | undefined): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
  return v > 6000 ? v / 1000 : v;
}

export function parseLrclibRecord(item: LrclibRecord, source = 'LRCLIB', sourceUrl?: string): LyricsRec | null {
  if (!item || typeof item !== 'object') return null;
  if (item.instrumental) {
    return { lines: [], synced: false, hasWords: false, instrumental: true, source, sourceUrl };
  }

  // 1) LRCLIB native YAML lyricsfile word-by-word sync
  if (typeof item.lyricsfile === 'string' && item.lyricsfile.includes('words:')) {
    const lfLines = parseLrclibLyricsfile(item.lyricsfile);
    const hasWords = lfLines.some((l) => Boolean(l.words?.length));
    if (lfLines.length && hasWords) {
      return { lines: lfLines, synced: true, hasWords: true, source, sourceUrl };
    }
  }

  // 2) JSON lines[].words extension
  if (Array.isArray(item.lines) && item.lines.length > 0) {
    let anyWords = false;
    let anyTimed = false;
    const lines: Line[] = item.lines
      .map((line): Line | null => {
        const lineTime = toSeconds(line.startTime ?? line.start ?? line.time);
        if (lineTime !== null) anyTimed = true;
        const words: Word[] = Array.isArray(line.words)
          ? line.words
              .map((w) => {
                const text = String(w.text ?? w.word ?? '').trim();
                const start = toSeconds(w.startTime ?? w.start);
                const end = toSeconds(w.endTime ?? w.end);
                if (!text || start === null) return null;
                return { text, start, end: end !== null && end >= start ? end : start + 0.35 };
              })
              .filter((w): w is Word => w !== null)
          : [];
        if (words.length) anyWords = true;
        const text = String(line.text || '').trim() || joinWords(words);
        if (!text) return null;
        return { time: lineTime ?? words[0]?.start ?? null, text, ...(words.length ? { words } : {}) };
      })
      .filter((l): l is Line => l !== null)
      .sort((a, b) => (a.time ?? 0) - (b.time ?? 0));

    if (lines.length && (anyWords || anyTimed)) {
      return { lines, synced: anyTimed || anyWords, hasWords: anyWords, source, sourceUrl };
    }
  }

  // 3) Standard / Enhanced LRC syncedLyrics
  if (item.syncedLyrics?.trim()) {
    const lines = parseLrc(item.syncedLyrics);
    if (lines.length) {
      const hasWords = lines.some((l) => Boolean(l.words?.length));
      return { lines, synced: true, hasWords, source, sourceUrl };
    }
  }

  // 4) Plain lyrics fallback
  if (item.plainLyrics?.trim()) {
    return { lines: plainLines(item.plainLyrics), synced: false, hasWords: false, source, sourceUrl };
  }
  return null;
}

export function parseFastLyricsResponse(payload: FastLyricsApiResponse): LyricsRec | null {
  if (!payload || payload.data == null) return null;
  const { format, source, sourceUrl, data } = payload;

  if (format === 'ttml') {
    const parsed = parseTtml(String(data));
    if (!parsed.lines.length) return null;
    return {
      lines: parsed.lines,
      synced: parsed.synced,
      hasWords: parsed.hasWords,
      source,
      sourceUrl,
    };
  }
  if (format === 'kpoe') return parseKpoePayload(data, source, sourceUrl);
  if (format === 'lyricsdb') return parseLyricsDbPayload(data, source, sourceUrl);
  if (format === 'lrc') {
    const lines = parseLrc(String(data));
    if (!lines.length) {
      const fallback = plainLines(String(data));
      return fallback.length ? { lines: fallback, synced: false, hasWords: false, source, sourceUrl } : null;
    }
    return {
      lines,
      synced: lines.some((l) => l.time !== null),
      hasWords: lines.some((l) => Boolean(l.words?.length)),
      source,
      sourceUrl,
    };
  }
  if (format === 'zarz') return parseZarzPayload(data, source, sourceUrl);
  if (format === 'liriqo') return parseLiriQoPayload(data, source, sourceUrl);
  if (format === 'lrclib') return parseLrclibRecord(data as LrclibRecord, source, sourceUrl);

  const text = typeof data === 'string' ? data : Array.isArray(data) ? data.join('\n') : String((data as { lyrics?: string })?.lyrics || '');
  const lines = plainLines(text);
  return lines.length ? { lines, synced: false, hasWords: false, source, sourceUrl } : null;
}

export function scoreLyricsResult(rec: LyricsRec | null | undefined): number {
  if (!rec) return 0;
  if (rec.instrumental) return 50;
  if (!rec.lines.length) return 0;
  const hasWords = rec.hasWords ?? rec.lines.some((l) => Boolean(l.words?.length));
  if (hasWords && rec.synced) return 300 + Math.min(50, rec.lines.length);
  if (rec.synced) return 200 + Math.min(50, rec.lines.length);
  return 100 + Math.min(50, rec.lines.length);
}
