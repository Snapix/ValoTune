import { useCallback, useEffect, useRef, useState } from 'react';
import type { Song } from './types';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

type ResumeData = { queue: Song[]; index: number; time: number };
const readResume = (): ResumeData | null => {
  try {
    const value = JSON.parse(localStorage.getItem('vt:resume-queue') || 'null') as ResumeData | null;
    if (!value || !Array.isArray(value.queue) || !value.queue.length) return null;
    const queue = value.queue.filter(song => song && typeof song.videoId === 'string' && typeof song.name === 'string');
    if (!queue.length) return null;
    return { queue, index: Math.max(0, Math.min(queue.length - 1, Number.isInteger(value.index) ? value.index : 0)), time: Number.isFinite(value.time) ? Math.max(0, value.time) : 0 };
  } catch { return null; }
};

let apiPromise: Promise<void> | null = null;
function loadYouTubeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Playback requires a browser.'));
  if (window.YT?.Player) return Promise.resolve();
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    const timer = window.setTimeout(() => {
      apiPromise = null;
      reject(new Error('YouTube player failed to load.'));
    }, 15000);
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timer);
      previous?.();
      resolve();
    };
    let script = document.querySelector<HTMLScriptElement>('script[data-youtube-iframe-api]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.dataset.youtubeIframeApi = 'true';
      script.onerror = () => {
        window.clearTimeout(timer);
        apiPromise = null;
        reject(new Error('Unable to load YouTube playback.'));
      };
      document.head.appendChild(script);
    }
  });
  return apiPromise;
}

export function usePlayer(initialVolume: number, autoplay: boolean, onPlayed: (song: Song) => void, onError?: (message: string) => void, skipUnavailable = true, resumeQueue = true) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<any>(null);
  const ready = useRef(false);
  const pending = useRef<Song | null>(null);
  const restored = useRef<ResumeData | null>(readResume());
  const queueRef = useRef<Song[]>(restored.current?.queue ?? []);
  const indexRef = useRef(restored.current?.index ?? 0);
  const resumeEnabledRef = useRef(resumeQueue);
  resumeEnabledRef.current = resumeQueue;
  const lastPersistAt = useRef(0);
  const autoplayRef = useRef(autoplay);
  const playedRef = useRef(onPlayed);
  const volumeRef = useRef(initialVolume);
  const errorRef = useRef(onError);
  const skipUnavailableRef = useRef(skipUnavailable);
  skipUnavailableRef.current = skipUnavailable;
  const failures = useRef(0);
  errorRef.current = onError;
  const [current, setCurrent] = useState<Song | null>(null);
  const [queue, setQueue] = useState<Song[]>(restored.current?.queue ?? []);
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(initialVolume);
  autoplayRef.current = autoplay;
  playedRef.current = onPlayed;

  const persistResume = useCallback((position?: number) => {
    if (!resumeEnabledRef.current || !queueRef.current.length) return;
    try {
      const currentTime = position ?? (ready.current && player.current ? player.current.getCurrentTime() : 0);
      localStorage.setItem('vt:resume-queue', JSON.stringify({ queue: queueRef.current, index: indexRef.current, time: Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0 } satisfies ResumeData));
    } catch { /* Local storage may be full or unavailable. */ }
  }, []);

  const load = useCallback((song: Song) => {
    if (!song?.videoId) return;
    setCurrent(song);
    setTime(0);
    setDuration(song.duration || 0);
    playedRef.current(song);
    if (ready.current && player.current) player.current.loadVideoById(song.videoId);
    else pending.current = song;
  }, []);

  const play = useCallback((song: Song, list?: Song[]) => {
    const valid = (list?.length ? list : [song]).filter(item => item?.videoId);
    if (!valid.length) return;
    failures.current = 0;
    queueRef.current = valid;
    setQueue(valid);
    indexRef.current = Math.max(0, valid.findIndex(item => item.videoId === song.videoId));
    load(valid[indexRef.current] || song);
    persistResume(0);
  }, [load, persistResume]);

  const enqueue = useCallback((songs: Song[]) => {
    const additions = songs.filter(item => item?.videoId && !queueRef.current.some(existing => existing.videoId === item.videoId));
    if (!additions.length) return;
    if (!current) { play(additions[0], additions); return; }
    const nextQueue = [...queueRef.current, ...additions];
    queueRef.current = nextQueue;
    setQueue(nextQueue);
    persistResume();
  }, [current, play, persistResume]);

  const step = useCallback((direction: 1 | -1) => {
    const list = queueRef.current;
    if (!list.length) return;
    if (direction === -1 && ready.current && player.current && player.current.getCurrentTime() > 4) {
      player.current.seekTo(0, true);
      return;
    }
    indexRef.current = (indexRef.current + direction + list.length) % list.length;
    load(list[indexRef.current]);
    persistResume(0);
  }, [load, persistResume]);
  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    let cancelled = false;
    const interval = window.setInterval(() => {
      if (!ready.current || !player.current || !playingRef.current) return;
      try {
        const t = player.current.getCurrentTime();
        const d = player.current.getDuration();
        if (Number.isFinite(t)) setTime(t);
        if (resumeEnabledRef.current && Date.now() - lastPersistAt.current > 5000) { lastPersistAt.current = Date.now(); persistResume(t); }
        if (Number.isFinite(d) && d > 0) {
          setDuration(d);
          if ('mediaSession' in navigator && typeof navigator.mediaSession.setPositionState === 'function') {
            try { navigator.mediaSession.setPositionState({ duration: d, playbackRate: 1, position: Math.min(t, d) }); } catch { /* browser may reject transient position updates */ }
          }
        }
      } catch { /* player may still be initializing */ }
    }, 500);

    const mount = document.createElement('div');
    loadYouTubeApi().then(() => {
      if (cancelled || !host.current || !window.YT?.Player) return;
      host.current.appendChild(mount);
      player.current = new window.YT.Player(mount, {
        width: '200', height: '200',
        playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, origin: window.location.origin },
        events: {
          onReady: (event: any) => {
            if (cancelled) { event.target.destroy(); return; }
            player.current = event.target;
            ready.current = true;
            event.target.setVolume(volumeRef.current);
            if (pending.current) {
              const song = pending.current;
              pending.current = null;
              restored.current = null;
              event.target.loadVideoById(song.videoId);
            } else if (resumeEnabledRef.current && restored.current) {
              const saved = restored.current;
              const song = saved.queue[saved.index];
              restored.current = null;
              setCurrent(song);
              setTime(saved.time);
              setDuration(song.duration || 0);
              event.target.cueVideoById({ videoId: song.videoId, startSeconds: saved.time });
            }
          },
          onStateChange: (event: any) => {
            const states = window.YT?.PlayerState;
            const isActive = event.data === states?.PLAYING || event.data === states?.BUFFERING;
            playingRef.current = isActive;
            setPlaying(isActive);
            if (event.data === states?.PAUSED) persistResume(event.target.getCurrentTime());
            if (event.data === states?.PLAYING) {
              failures.current = 0;
              const d = event.target.getDuration();
              if (Number.isFinite(d)) setDuration(d);
            }
            if (event.data === states?.ENDED) {
              if (autoplayRef.current) stepRef.current(1);
              else { playingRef.current = false; setPlaying(false); }
            }
          },
          onError: () => {
            playingRef.current = false;
            setPlaying(false);
            failures.current += 1;
            const list = queueRef.current;
            if (skipUnavailableRef.current && list.length > 1 && failures.current < list.length) { errorRef.current?.('That track is unavailable — skipping.'); stepRef.current(1); }
            else errorRef.current?.('This track can’t be played here (region or embed restriction).');
          }
        }
      });
    }).catch(error => console.warn(error.message));
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      ready.current = false;
      try { player.current?.destroy(); } catch { /* ignore teardown errors */ }
      mount.remove();
      player.current = null;
    };
  }, []);

  useEffect(() => {
    if (!resumeQueue) { try { localStorage.removeItem('vt:resume-queue'); } catch { /* ignore storage errors */ } }
  }, [resumeQueue]);

  useEffect(() => {
    volumeRef.current = Math.max(0, Math.min(100, initialVolume));
    setVolumeState(volumeRef.current);
    if (ready.current) player.current?.setVolume(volumeRef.current);
  }, [initialVolume]);

  const pause = useCallback(() => { if (ready.current && player.current) player.current.pauseVideo(); }, []);
  const toggle = useCallback(() => {
    if (!ready.current || !player.current) return;
    const state = player.current.getPlayerState();
    if (state === window.YT?.PlayerState?.PLAYING || state === window.YT?.PlayerState?.BUFFERING) player.current.pauseVideo();
    else player.current.playVideo();
  }, []);
  const seek = useCallback((seconds: number) => {
    if (!ready.current || !player.current || !Number.isFinite(seconds)) return;
    const target = Math.max(0, Math.min(duration || seconds, seconds));
    player.current.seekTo(target, true);
    setTime(target);
    persistResume(target);
  }, [duration, persistResume]);
  const setVolume = useCallback((next: number) => {
    const safe = Math.max(0, Math.min(100, Number(next) || 0));
    volumeRef.current = safe;
    setVolumeState(safe);
    if (ready.current) player.current?.setVolume(safe);
  }, []);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !current) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: current.name, artist: current.artist, artwork: current.thumb ? [{ src: current.thumb, sizes: '512x512' }] : [] });
  }, [current]);
  useEffect(() => { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'; }, [playing]);
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => { try { ms.setActionHandler(a, h); } catch { /* unsupported */ } };
    set('play', () => player.current?.playVideo());
    set('pause', () => player.current?.pauseVideo());
    set('stop', () => player.current?.pauseVideo());
    set('previoustrack', () => stepRef.current(-1));
    set('nexttrack', () => stepRef.current(1));
    set('seekbackward', details => {
      if (!player.current) return;
      const offset = details.seekOffset ?? 10;
      player.current.seekTo(Math.max(0, player.current.getCurrentTime() - offset), true);
    });
    set('seekforward', details => {
      if (!player.current) return;
      const offset = details.seekOffset ?? 10;
      const duration = player.current.getDuration();
      player.current.seekTo(Math.min(duration || Infinity, player.current.getCurrentTime() + offset), true);
    });
    set('seekto', details => {
      if (details.seekTime != null) player.current?.seekTo(details.seekTime, true);
    });
    return () => { (['play', 'pause', 'stop', 'previoustrack', 'nexttrack', 'seekbackward', 'seekforward', 'seekto'] as MediaSessionAction[]).forEach(a => set(a, null)); };
  }, []);

  return { host, current, queue, playing, time, duration, volume, play, enqueue, toggle, pause, seek, setVolume, next: () => step(1), prev: () => step(-1) };
}
