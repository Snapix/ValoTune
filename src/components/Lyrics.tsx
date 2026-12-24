import { useEffect, useMemo, useRef, useState } from 'react';
import { apiBase } from '../shared';
import type { Settings, Song } from '../types';
import { detectIndicScript, transliterateIndic } from '../indic';
import KineticLyrics3D, { linesToLyricWords } from './KineticLyrics';
import {
  cleanTitle,
  firstArtist,
  normMatch,
  parseFastLyricsResponse,
  parseLrclibRecord,
  scoreLyricsResult,
  wordSeparator,
  type FastLyricsApiResponse,
  type Line,
  type LrclibRecord,
  type LyricsRec,
  type Word,
} from '../utils/lyricsParsers';
import {
  buildLyricsCacheKey,
  getCachedLyrics,
  getOrFetchLyrics,
  markWordUpgradeTried,
  setCachedLyrics,
  shouldAttemptWordUpgrade,
} from '../utils/lyricsCache';

export type { Word, Line };

function getLiriQoClientId(): string {
  try {
    let clientId = localStorage.getItem('vt:liriqo-client-id');
    if (!clientId) {
      clientId = typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : 'vt-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem('vt:liriqo-client-id', clientId);
    }
    return clientId;
  } catch {
    return 'vt-browser-client';
  }
}

async function fromLrclibDirect(song: Song, signal: AbortSignal): Promise<LyricsRec | null> {
  const title = cleanTitle(song.name);
  const artist = firstArtist(song.artist);
  // No custom headers on purpose: they trigger a CORS preflight that LRCLIB rejects.
  for (const q of [new URLSearchParams({ track_name: title, artist_name: artist }), new URLSearchParams({ q: `${title} ${artist}` })]) {
    const res = await fetch('https://lrclib.net/api/search?' + q, { signal });
    if (res.status === 429) throw new Error('rate-limited');
    if (!res.ok) continue;
    const list = await res.json() as LrclibRecord[];
    if (!Array.isArray(list) || !list.length) continue;
    let best: LrclibRecord | null = null, top = 1;
    for (const item of list) {
      const t = normMatch(item.trackName || item.name || ''), a = normMatch(item.artistName || '');
      let score = 0;
      if (t === normMatch(title)) score += 4; else if (t && (t.includes(normMatch(title)) || normMatch(title).includes(t))) score += 2;
      if (a && (a.includes(normMatch(artist)) || normMatch(artist).includes(a))) score += 3;
      if (song.duration > 0 && item.duration) {
        const d = Math.abs(item.duration - song.duration);
        score += d <= 2 ? 4 : d <= 6 ? 2 : d > 15 ? -4 : 0;
      }
      if (item.hasWordSync) score += 5;
      if (item.syncedLyrics) score += 2;
      if (score > top) { top = score; best = item; }
    }
    if (best) return parseLrclibRecord(best, 'LRCLIB');
  }
  return null;
}

async function fetchLyricsFast(song: Song, provider: Settings['lyricsProvider'], signal: AbortSignal): Promise<LyricsRec | null> {
  const params = new URLSearchParams({
    videoId: song.videoId,
    title: cleanTitle(song.name),
    artist: firstArtist(song.artist),
    duration: String(Math.max(0, Math.round(song.duration || 0))),
    provider: provider || 'auto',
  });
  let serverError = false;
  try {
    const res = await fetch(`${apiBase}/api/lyrics-fast?${params}`, {
      signal,
      headers: { 'X-Client-ID': getLiriQoClientId() },
    });
    if (res.ok) {
      const payload = await res.json() as FastLyricsApiResponse;
      const parsed = parseFastLyricsResponse(payload);
      if (parsed && (parsed.lines.length || parsed.instrumental)) return parsed;
    } else if (res.status !== 404) {
      serverError = true;
    }
  } catch (err) {
    if (signal.aborted) throw err;
    serverError = true;
  }

  // Browser fallback to direct LRCLIB only if server proxy failed
  if (serverError) {
    return await fromLrclibDirect(song, signal);
  }
  return null;
}

export type LyricsState = { status: 'loading' | 'ready' | 'empty' | 'error'; rec: LyricsRec | null };

export function useLyricsState(song: Song, provider: Settings['lyricsProvider']) {
  const [retrySeq, setRetrySeq] = useState(0);

  // Initialize synchronously from browser cache so reopening Lyrics or switching to 3D renders instantly.
  const [state, setState] = useState<LyricsState>(() => {
    const cached = getCachedLyrics(song, provider);
    if (cached) return { status: cached.status, rec: cached.rec };
    return { status: 'loading', rec: null };
  });

  useEffect(() => {
    const bypassCache = retrySeq > 0;
    const ctrl = new AbortController();
    const cacheKey = buildLyricsCacheKey(song, provider);

    if (!bypassCache) {
      const cached = getCachedLyrics(song, provider);
      if (cached) {
        setState({ status: cached.status, rec: cached.rec });
        if (shouldAttemptWordUpgrade(song, provider, cached)) {
          markWordUpgradeTried(song);
          fetchLyricsFast(song, provider, ctrl.signal)
            .then((fresh) => {
              if (ctrl.signal.aborted || !fresh) return;
              if (scoreLyricsResult(fresh) > scoreLyricsResult(cached.rec)) {
                const upgraded = setCachedLyrics(song, provider, fresh);
                setState({ status: upgraded.status, rec: upgraded.rec });
              }
            })
            .catch(() => { /* keep cached fallback */ });
          return () => ctrl.abort();
        }
        return;
      }
    }

    setState({ status: 'loading', rec: null });

    getOrFetchLyrics(cacheKey, () => fetchLyricsFast(song, provider, ctrl.signal))
      .then((rec) => {
        if (ctrl.signal.aborted) return;
        const entry = setCachedLyrics(song, provider, rec);
        setState({ status: entry.status, rec: entry.rec });
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setState({ status: 'error', rec: null });
      });

    return () => ctrl.abort();
  }, [song.videoId, song.name, song.artist, song.duration, provider, retrySeq]);

  return { state, retry: () => setRetrySeq(v => v + 1) };
}

export default function LyricsPanel({
  song,
  time,
  getTime,
  provider,
  onSeek,
  className = '',
  autoScroll = true,
  syncOffset = 0,
  fontSize = 'medium',
  alignment = 'left',
  mode = 'standard',
  externalState,
  onRetry,
}: {
  mode?: 'standard' | 'kinetic';
  song: Song;
  time: number;
  getTime?: () => number;
  provider: Settings['lyricsProvider'];
  onSeek: (s: number) => void;
  className?: string;
  autoScroll?: boolean;
  syncOffset?: number;
  fontSize?: 'small' | 'medium' | 'large';
  alignment?: 'left' | 'center';
  externalState?: LyricsState;
  onRetry?: () => void;
}) {
  const localLyrics = useLyricsState(song, provider);
  const state = externalState ?? localLyrics.state;
  const retryLyrics = onRetry ?? localLyrics.retry;
  const scroller = useRef<HTMLDivElement>(null);
  const lineEls = useRef<Array<HTMLButtonElement | null>>([]);
  const holdUntil = useRef(0);
  const [pad, setPad] = useState(160);
  const getTimeRef = useRef(getTime);
  getTimeRef.current = getTime;
  const [liveTime, setLiveTime] = useState(time);

  const lines = state.rec?.lines ?? [];
  const synced = Boolean(state.rec?.synced);
  const hasWordTiming = Boolean(state.rec?.hasWords || lines.some(l => Boolean(l.words?.length)));

  // High-frequency clock only when word-by-word lyrics + getTime are active so short words never get skipped.
  useEffect(() => {
    if (!synced || !hasWordTiming || mode === 'kinetic' || !getTimeRef.current) {
      setLiveTime(time);
      return;
    }
    let raf = 0;
    let lastSample = -1;
    const tick = () => {
      const t = getTimeRef.current ? getTimeRef.current() : time;
      if (Math.abs(t - lastSample) >= 0.04) {
        lastSample = t;
        setLiveTime(t);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [synced, hasWordTiming, mode, time]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [song.videoId, song.name, song.artist, provider]);

  const effectiveTime = getTimeRef.current && synced && hasWordTiming && mode !== 'kinetic' ? liveTime : time;
  const current = useMemo(() => {
    if (!synced) return -1;
    let lo = 0, hi = lines.length - 1, idx = -1;
    const t = effectiveTime + syncOffset / 1000 + 0.12;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if ((lines[mid].time ?? 0) <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return idx;
  }, [lines, synced, effectiveTime, syncOffset]);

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
  const { activeWord, lastPastWord } = useMemo(() => {
    const words = current >= 0 ? lines[current]?.words : undefined;
    if (!words?.length) return { activeWord: -1, lastPastWord: -1 };
    const t = effectiveTime + syncOffset / 1000;
    const exact = words.findIndex(word => t >= word.start && t < word.end);
    if (exact >= 0) return { activeWord: exact, lastPastWord: exact - 1 };
    // Smoothly keep completed words marked past during tiny gaps between words.
    let past = -1;
    for (let i = 0; i < words.length; i += 1) {
      if (t >= words[i].end) past = i;
      else break;
    }
    return { activeWord: -1, lastPastWord: past };
  }, [current, lines, effectiveTime, syncOffset]);
  const hold = () => { holdUntil.current = Date.now() + 3500; };

  const source = state.rec?.source;
  const sourceUrl = state.rec?.sourceUrl;

  return <section className={`lyrics-panel ${className}`} aria-label="Song lyrics">
    <div className="lyrics-heading">
      <h2>Lyrics</h2>
      {state.status === 'ready' && source && (
        sourceUrl ? (
          <a className="lyrics-source-link" href={sourceUrl} target="_blank" rel="noreferrer">{source}</a>
        ) : (
          <span>{source}</span>
        )
      )}
    </div>
    {state.status === 'loading' && <div className="lyrics-state" role="status">Finding lyrics…</div>}
    {state.status === 'error' && <div className="lyrics-state"><p>Lyrics couldn’t be loaded right now.</p><button className="lyrics-retry" onClick={retryLyrics}>Try again</button></div>}
    {state.status === 'empty' && <div className="lyrics-state">No lyrics found for this track.</div>}
    {state.status === 'ready' && state.rec?.instrumental && <div className="lyrics-state">This track is instrumental ♪</div>}
    {state.status === 'ready' && !state.rec?.instrumental && (mode === 'kinetic'
      ? <KineticLyrics3D words={linesToLyricWords(lines)} videoId={song.videoId} title={song.name} artist={song.artist} currentTime={Math.max(0, time + syncOffset / 1000)} getTime={getTime ? () => Math.max(0, getTime() + syncOffset / 1000) : undefined} duration={song.duration} onSeek={onSeek} statusOverride={state.status} sourceLabel={source} sourceUrl={sourceUrl} fullscreen={false} />
      : <div ref={scroller} className={`lyrics-scroll${synced ? '' : ' is-plain'}`} data-font-size={fontSize} data-alignment={alignment} onWheel={hold} onTouchMove={hold} onPointerDown={hold} style={{ paddingTop: synced ? pad : 8, paddingBottom: synced ? pad : 24 }}>
          {lines.map((line, i) => <button key={i} ref={el => { lineEls.current[i] = el; }} disabled={line.time === null} onClick={() => { if (line.time !== null) { holdUntil.current = 0; onSeek(line.time); } }}
            className={'lyrics-line' + (i === current ? ' is-current' : i < current ? ' is-past' : '')}><span className="lyrics-original">{line.words?.length ? line.words.map((word, wi) => <span key={wi} className={'lyrics-word' + (i === current && wi === activeWord ? ' is-word-current' : i === current && wi <= lastPastWord ? ' is-word-past' : '')}>{wi > 0 && wordSeparator(line.words![wi - 1].text, word.text) ? ' ' : ''}{word.text}</span>) : line.text}</span>{detectIndicScript(line.text) && <span className="lyrics-romanized" lang="en">{transliterateIndic(line.text)}</span>}</button>)}
        </div>)}
  </section>;
}
