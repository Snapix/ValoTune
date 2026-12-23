import { useEffect, useMemo, useRef, useState } from 'react';
import { apiBase } from '../shared';
import type { Settings, Song } from '../types';
import { detectIndicScript, transliterateIndic } from '../indic';
import KineticLyrics3D, { linesToLyricWords } from './KineticLyrics';

export type Word = { text: string; start: number; end: number };
export type Line = { time: number | null; text: string; words?: Word[] };
type Rec = { lines: Line[]; synced: boolean; instrumental?: boolean; source: string };
type Lrc = { trackName?: string; name?: string; artistName?: string; duration?: number; plainLyrics?: string | null; syncedLyrics?: string | null; instrumental?: boolean };

function parseLrc(value: string): Line[] {
  const out: Line[] = [];
  for (const raw of value.split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of tags) if (text) out.push({ time: Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number('0.' + m[3]) : 0), text });
  }
  return out.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
}
const plain = (text: string): Line[] => text.split(/\r?\n/).map(t => ({ time: null, text: t.trim() })).filter(l => l.text);
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const cleanTitle = (t: string) => t
  .replace(/[([][^)\]]*(official|video|audio|lyric|remaster|visuali[sz]er|hd|4k|feat|ft\.?|prod|from)[^)\]]*[)\]]/gi, '')
  .replace(/\s+-\s+(official|lyric|audio|video|remaster).*$/i, '').replace(/\s{2,}/g, ' ').trim() || t;
const firstArtist = (a: string) => a.split(/,|&| x | feat\.? | ft\.? /i)[0].trim();
const wordSeparator = (previous: string, next: string) => !/^[,.;:!?%)\]}…’'”]/u.test(next) && !/[([{“‘]$/u.test(previous);

function toRec(item: Lrc): Rec {
  if (item.instrumental) return { lines: [], synced: false, instrumental: true, source: 'LRCLIB' };
  if (item.syncedLyrics?.trim()) { const lines = parseLrc(item.syncedLyrics); if (lines.length) return { lines, synced: true, source: 'LRCLIB' }; }
  return { lines: plain(item.plainLyrics || ''), synced: false, source: 'LRCLIB' };
}
async function fromLrclib(song: Song, signal: AbortSignal): Promise<Rec | null> {
  const title = cleanTitle(song.name), artist = firstArtist(song.artist);
  // No custom headers on purpose: they trigger a CORS preflight that LRCLIB rejects.
  for (const q of [new URLSearchParams({ track_name: title, artist_name: artist }), new URLSearchParams({ q: `${title} ${artist}` })]) {
    const res = await fetch('https://lrclib.net/api/search?' + q, { signal });
    if (res.status === 429) throw new Error('rate-limited');
    if (!res.ok) continue;
    const list = await res.json() as Lrc[];
    if (!Array.isArray(list) || !list.length) continue;
    let best: Lrc | null = null, top = 1;
    for (const item of list) {
      const t = norm(item.trackName || item.name || ''), a = norm(item.artistName || '');
      let score = 0;
      if (t === norm(title)) score += 4; else if (t && (t.includes(norm(title)) || norm(title).includes(t))) score += 2;
      if (a && (a.includes(norm(artist)) || norm(artist).includes(a))) score += 3;
      if (song.duration > 0 && item.duration) { const d = Math.abs(item.duration - song.duration); score += d <= 2 ? 4 : d <= 6 ? 2 : d > 15 ? -4 : 0; }
      if (item.syncedLyrics) score += 2;
      if (score > top) { top = score; best = item; }
    }
    if (best) return toRec(best);
  }
  return null;
}

type ZarzDetail = { text?: string; part?: boolean; timestamp?: number; endtime?: number };
type ZarzPayload = { type?: string; content?: Array<{ timestamp?: number; text?: ZarzDetail[]; background?: boolean; backgroundText?: ZarzDetail[] }> ; plain?: string };
async function fromZarz(song: Song, signal: AbortSignal): Promise<Rec | null> {
  const params = new URLSearchParams({
    title: cleanTitle(song.name),
    artist: firstArtist(song.artist),
    duration: String(Math.max(0, Math.round(song.duration))),
  });
  const res = await fetch(`${apiBase}/api/zarz-lyrics?${params}`, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Zarz-LRC lyrics unavailable');
  const data = await res.json() as ZarzPayload;
  const kind = String(data.type || '').toLowerCase();
  if (kind === 'unsynced' && data.plain?.trim()) return { lines: plain(data.plain), synced: false, source: 'Zarz-LRC' };
  if (!Array.isArray(data.content)) return null;
  const lines: Line[] = data.content.map(line => {
    const details = Array.isArray(line.text) ? line.text : [];
    const words: Word[] = [];
    for (const detail of details) {
      const fragment = String(detail.text || '');
      if (!fragment) continue;
      const start = Math.max(0, Number(detail.timestamp ?? line.timestamp ?? 0) / 1000);
      const end = Math.max(start, Number(detail.endtime ?? detail.timestamp ?? line.timestamp ?? 0) / 1000);
      // Zarz marks continuation fragments with "part". Join those fragments into
      // one timed word; every completed word remains a separate karaoke token.
      if (detail.part && words.length) {
        const previous = words[words.length - 1];
        previous.text += fragment;
        previous.end = Math.max(previous.end, end);
      } else {
        words.push({ text: fragment, start, end });
      }
    }
    // Build the display text from the exact same tokens used by karaoke. This
    // prevents providers' fragment payloads from rendering as one joined string.
    const text = words.reduce((result, word, index) => {
      if (!index) return word.text;
      const previous = words[index - 1].text;
      const needsSpace = !/\s$/u.test(previous) && !/^\s/u.test(word.text)
        && !/^[,.;:!?%)\]}…’'”]/u.test(word.text)
        && !/[([{“‘]$/u.test(previous);
      return result + (needsSpace ? ' ' : '') + word.text;
    }, '').trim();
    return {
      time: Math.max(0, Number(line.timestamp || 0) / 1000),
      text,
      ...(words.length ? { words } : {}),
    };
  }).filter(line => line.text);
  if (lines.length) return { lines, synced: kind !== 'unsynced', source: 'Zarz-LRC' };
  return data.plain?.trim() ? { lines: plain(data.plain), synced: false, source: 'Zarz-LRC' } : null;
}

async function fromLiriQo(song: Song, signal: AbortSignal): Promise<Rec | null> {
  // Keep one stable client ID per ValoTune installation; the server forwards it to LiriQo.
  let clientId = localStorage.getItem('vt:liriqo-client-id');
  if (!clientId) {
    clientId = typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'vt-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem('vt:liriqo-client-id', clientId);
  }
  const params = new URLSearchParams({
    videoId: song.videoId,
    title: cleanTitle(song.name),
    artist: firstArtist(song.artist),
    duration: String(Math.max(0, Math.round(song.duration))),
  });
  const res = await fetch(`${apiBase}/api/liriqo-lyrics?${params}`, {
    signal,
    headers: { 'X-Client-ID': clientId },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('LiriQo lyrics unavailable');
  const data = await res.json() as {
    primary?: { syncLevel?: string; timed?: Array<{ id?: number; text?: string; start?: number; end?: number; words?: Array<{ text?: string; start?: number; end?: number }> }>; words?: Record<string, Array<{ text?: string; start?: number; end?: number }>>; plain?: string };
    tracks?: Array<{ syncLevel?: string; timed?: Array<{ id?: number; text?: string; start?: number; end?: number; words?: Array<{ text?: string; start?: number; end?: number }> }>; words?: Record<string, Array<{ text?: string; start?: number; end?: number }>>; plain?: string }>;
    metadata?: { title?: string; artist?: string };
  };
  const track = data.primary || data.tracks?.[0];
  const timed = Array.isArray(track?.timed) ? track.timed : [];
  const hasRealTimedLines = track?.syncLevel !== 'plain' && timed.some(line => Number.isFinite(line.start) && Number(line.start) > 0);
  if (hasRealTimedLines) {
    const lines = timed
      .filter(line => typeof line.text === 'string' && line.text.trim() && Number.isFinite(line.start))
      .map(line => {
        const rawWords = Array.isArray(line.words) ? line.words : (track?.words && line.id !== undefined ? track.words[String(line.id)] : undefined);
        const words = Array.isArray(rawWords) ? rawWords
          .filter(word => typeof word.text === 'string' && Number.isFinite(word.start) && Number.isFinite(word.end))
          .map(word => ({ text: word.text!, start: Math.max(0, Number(word.start) / 1000), end: Math.max(0, Number(word.end) / 1000) })) : [];
        return { time: Math.max(0, Number(line.start) / 1000), text: line.text!.trim(), ...(words.length ? { words } : {}) };
      })
      .sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
    if (lines.length) return { lines, synced: true, source: 'LiriQo' };
  }
  const text = track?.plain || timed.map(line => line.text || '').join('\n');
  return text.trim() ? { lines: plain(text), synced: false, source: 'LiriQo' } : null;
}

async function fromYtm(song: Song, signal: AbortSignal): Promise<Rec | null> {
  const res = await fetch(`${apiBase}/api/lyrics?videoId=${encodeURIComponent(song.videoId)}`, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('ytm failed');
  const data = await res.json() as { lyrics?: string | string[] };
  const text = Array.isArray(data.lyrics) ? data.lyrics.join('\n') : data.lyrics || '';
  return text.trim() ? { lines: plain(text), synced: false, source: 'YouTube Music' } : null;
}

export type LyricsState = { status: 'loading' | 'ready' | 'empty' | 'error'; rec: Rec | null };

export function useLyricsState(song: Song, provider: Settings['lyricsProvider']) {
  const [state, setState] = useState<LyricsState>({ status: 'loading', rec: null });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ status: 'loading', rec: null });
    (async () => {
      const providers = { zarz: [fromZarz, fromLiriQo, fromLrclib, fromYtm], lrclib: [fromLrclib, fromZarz, fromLiriQo, fromYtm], liriqo: [fromLiriQo, fromZarz, fromLrclib, fromYtm], ytmusic: [fromYtm, fromZarz, fromLiriQo, fromLrclib] } as const;
      const order = providers[provider];
      let failed = 0;
      for (const source of order) {
        try {
          const rec = await source(song, ctrl.signal);
          if (ctrl.signal.aborted) return;
          if (rec && (rec.lines.length || rec.instrumental)) { setState({ status: 'ready', rec }); return; }
        } catch (e) { if (ctrl.signal.aborted) return; failed++; }
      }
      if (!ctrl.signal.aborted) setState({ status: failed === order.length ? 'error' : 'empty', rec: null });
    })();
    return () => ctrl.abort();
  }, [song.videoId, song.name, song.artist, provider, retry]);

  return { state, retry: () => setRetry(v => v + 1) };
}

export default function LyricsPanel({ song, time, provider, onSeek, className = '', autoScroll = true, syncOffset = 0, fontSize = 'medium', alignment = 'left', mode = 'standard', externalState, onRetry }: { mode?: 'standard' | 'kinetic'; song: Song; time: number; provider: Settings['lyricsProvider']; onSeek: (s: number) => void; className?: string; autoScroll?: boolean; syncOffset?: number; fontSize?: 'small' | 'medium' | 'large'; alignment?: 'left' | 'center'; externalState?: LyricsState; onRetry?: () => void }) {
  const localLyrics = useLyricsState(song, provider);
  const state = externalState ?? localLyrics.state;
  const retryLyrics = onRetry ?? localLyrics.retry;
  const scroller = useRef<HTMLDivElement>(null);
  const lineEls = useRef<Array<HTMLButtonElement | null>>([]);
  const holdUntil = useRef(0);
  const [pad, setPad] = useState(160);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [song.videoId, song.name, song.artist, provider]);

  const lines = state.rec?.lines ?? [];
  const synced = Boolean(state.rec?.synced);
  const current = useMemo(() => {
    if (!synced) return -1;
    let lo = 0, hi = lines.length - 1, idx = -1;
    const t = time + syncOffset / 1000 + 0.2;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if ((lines[mid].time ?? 0) <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
    return idx;
  }, [lines, synced, time, syncOffset]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPad(Math.round(el.clientHeight * 0.4)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const box = scroller.current, line = lineEls.current[current];
    if (!autoScroll || !box || !line || current < 0 || Date.now() < holdUntil.current) return;
    box.scrollTo({ top: line.offsetTop - box.clientHeight / 2 + line.offsetHeight / 2, behavior: 'smooth' });
  }, [current, pad, autoScroll]);
  const activeWord = useMemo(() => {
    const words = current >= 0 ? lines[current]?.words : undefined;
    if (!words?.length) return -1;
    const t = time + syncOffset / 1000;
    return words.findIndex(word => t >= word.start && t < word.end);
  }, [current, lines, time, syncOffset]);
  const hold = () => { holdUntil.current = Date.now() + 3500; };

  return <section className={`lyrics-panel ${className}`} aria-label="Song lyrics">
    <div className="lyrics-heading"><h2>Lyrics</h2></div>
    {state.status === 'loading' && <div className="lyrics-state" role="status">Finding lyrics…</div>}
    {state.status === 'error' && <div className="lyrics-state"><p>Lyrics couldn’t be loaded right now.</p><button className="lyrics-retry" onClick={retryLyrics}>Try again</button></div>}
    {state.status === 'empty' && <div className="lyrics-state">No lyrics found for this track.</div>}
    {state.status === 'ready' && state.rec?.instrumental && <div className="lyrics-state">This track is instrumental ♪</div>}
    {state.status === 'ready' && !state.rec?.instrumental && (mode === 'kinetic'
      ? <KineticLyrics3D words={linesToLyricWords(lines)} videoId={song.videoId} title={song.name} artist={song.artist} currentTime={Math.max(0, time + syncOffset / 1000)} duration={song.duration} onSeek={onSeek} statusOverride={state.status} sourceLabel={state.rec?.source} fullscreen={false} />
      : <div ref={scroller} className={`lyrics-scroll${synced ? '' : ' is-plain'}`} data-font-size={fontSize} data-alignment={alignment} onWheel={hold} onTouchMove={hold} onPointerDown={hold} style={{ paddingTop: synced ? pad : 8, paddingBottom: synced ? pad : 24 }}>
          {lines.map((line, i) => <button key={i} ref={el => { lineEls.current[i] = el; }} disabled={line.time === null} onClick={() => { if (line.time !== null) { holdUntil.current = 0; onSeek(line.time); } }}
            className={'lyrics-line' + (i === current ? ' is-current' : i < current ? ' is-past' : '')}><span className="lyrics-original">{line.words?.length ? line.words.map((word, wi) => <span key={wi} className={'lyrics-word' + (i === current && wi === activeWord ? ' is-word-current' : i === current && activeWord >= 0 && wi < activeWord ? ' is-word-past' : '')}>{wi > 0 && wordSeparator(line.words![wi - 1].text, word.text) ? ' ' : ''}{word.text}</span>) : line.text}</span>{detectIndicScript(line.text) && <span className="lyrics-romanized" lang="en">{transliterateIndic(line.text)}</span>}</button>)}
        </div>)}

  </section>;
}
