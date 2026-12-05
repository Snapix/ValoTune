import { useEffect, useMemo, useRef, useState } from 'react';
import { apiBase } from '../shared';
import type { Settings, Song } from '../types';

type Line = { time: number | null; text: string };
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
async function fromYtm(song: Song, signal: AbortSignal): Promise<Rec | null> {
  const res = await fetch(`${apiBase}/api/lyrics?videoId=${encodeURIComponent(song.videoId)}`, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('ytm failed');
  const data = await res.json() as { lyrics?: string | string[] };
  const text = Array.isArray(data.lyrics) ? data.lyrics.join('\n') : data.lyrics || '';
  return text.trim() ? { lines: plain(text), synced: false, source: 'YouTube Music' } : null;
}

export default function LyricsPanel({ song, time, provider, onSeek, className = '', autoScroll = true, syncOffset = 0, fontSize = 'medium', alignment = 'left' }: { song: Song; time: number; provider: Settings['lyricsProvider']; onSeek: (s: number) => void; className?: string; autoScroll?: boolean; syncOffset?: number; fontSize?: 'small' | 'medium' | 'large'; alignment?: 'left' | 'center' }) {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'empty' | 'error'; rec: Rec | null }>({ status: 'loading', rec: null });
  const [retry, setRetry] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const lineEls = useRef<Array<HTMLButtonElement | null>>([]);
  const holdUntil = useRef(0);
  const [pad, setPad] = useState(160);

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ status: 'loading', rec: null });
    scroller.current?.scrollTo({ top: 0 });
    (async () => {
      const order = provider === 'lrclib' ? [fromLrclib, fromYtm] : [fromYtm, fromLrclib];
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
  const hold = () => { holdUntil.current = Date.now() + 3500; };

  return <section className={`lyrics-panel ${className}`} aria-label="Song lyrics">
    <div className="lyrics-heading"><div><small>FOLLOW ALONG</small><h2>Lyrics</h2></div>{state.rec && <span>{state.rec.source}{synced ? ' · synced' : ''}</span>}</div>
    {state.status === 'loading' && <div className="lyrics-state" role="status">Finding lyrics…</div>}
    {state.status === 'error' && <div className="lyrics-state"><p>Lyrics couldn’t be loaded right now.</p><button className="lyrics-retry" onClick={() => setRetry(v => v + 1)}>Try again</button></div>}
    {state.status === 'empty' && <div className="lyrics-state">No lyrics found for this track.</div>}
    {state.status === 'ready' && state.rec?.instrumental && <div className="lyrics-state">This track is instrumental ♪</div>}
    {state.status === 'ready' && !state.rec?.instrumental && <div ref={scroller} className={`lyrics-scroll${synced ? '' : ' is-plain'}`} data-font-size={fontSize} data-alignment={alignment} onWheel={hold} onTouchMove={hold} onPointerDown={hold} style={{ paddingTop: synced ? pad : 8, paddingBottom: synced ? pad : 24 }}>
      {lines.map((line, i) => <button key={i} ref={el => { lineEls.current[i] = el; }} disabled={line.time === null} onClick={() => { if (line.time !== null) { holdUntil.current = 0; onSeek(line.time); } }}
        className={'lyrics-line' + (i === current ? ' is-current' : i < current ? ' is-past' : '')}>{line.text}</button>)}
    </div>}
    <p className="lyrics-credit">{state.rec ? `Lyrics from ${state.rec.source}` : 'Lyrics'} · availability varies by track.</p>
  </section>;
}
