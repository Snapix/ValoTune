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
  const [shuffled, setShuffled] = useState(false);
  const shuffledRef = useRef(false);
  shuffledRef.current = shuffled;
  const [repeat, setRepeat] = useState<'off' | 'one'>('off');
  const repeatRef = useRef<'off' | 'one'>('off');
  repeatRef.current = repeat;
  const playingRef = useRef(false);
  const actualPlayingRef = useRef(false);
  const lastTimeRef = useRef(0);
  const lastTimeAtRef = useRef(0);
  const lastDurationRef = useRef(0);
  const lastUiTimeRef = useRef(-1);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(initialVolume);
  autoplayRef.current = autoplay;
  playedRef.current = onPlayed;

  const syncClock = useCallback((t: number) => {
    if (!Number.isFinite(t)) return;
    lastTimeRef.current = Math.max(0, t);
    lastTimeAtRef.current = performance.now();
  }, []);

  const getTime = useCallback(() => {
    if (actualPlayingRef.current && lastTimeAtRef.current > 0) {
      const elapsed = Math.max(0, (performance.now() - lastTimeAtRef.current) / 1000);
      const interpolated = lastTimeRef.current + Math.min(elapsed, 2);
      return lastDurationRef.current > 0 ? Math.min(lastDurationRef.current, interpolated) : interpolated;
    }
    return lastTimeRef.current;
  }, []);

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
    syncClock(0);
    lastUiTimeRef.current = 0;
    lastDurationRef.current = song.duration || 0;
    setTime(0);
    setDuration(song.duration || 0);
    playedRef.current(song);
    if (ready.current && player.current) player.current.loadVideoById(song.videoId);
    else pending.current = song;
  }, [syncClock]);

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
      syncClock(0);
      lastUiTimeRef.current = 0;
      player.current.seekTo(0, true);
      setTime(0);
      persistResume(0);
      return;
    }
    if (shuffledRef.current && direction === 1 && list.length > 1) {
      let nextIdx = indexRef.current;
      while (nextIdx === indexRef.current) nextIdx = Math.floor(Math.random() * list.length);
      indexRef.current = nextIdx;
    } else {
      indexRef.current = (indexRef.current + direction + list.length) % list.length;
    }
    load(list[indexRef.current]);
    persistResume(0);
  }, [load, persistResume]);
  const toggleShuffle = useCallback(() => setShuffled(prev => !prev), []);
  const toggleRepeat = useCallback(() => setRepeat(prev => (prev === 'one' ? 'off' : 'one')), []);
  const clearQueue = useCallback(() => {
    const active = queueRef.current[indexRef.current] ?? null;
    const trimmed = active ? [active] : [];
    queueRef.current = trimmed;
    indexRef.current = 0;
    setQueue(trimmed);
    if (!trimmed.length) {
      try { localStorage.removeItem('vt:resume-queue'); } catch { /* ignore */ }
    } else {
      persistResume();
    }
  }, [persistResume]);
  const playQueueIndex = useCallback((oneBasedIndex: number) => {
    const list = queueRef.current;
    if (!list.length || !Number.isFinite(oneBasedIndex)) return null;
    const zeroBased = Math.max(0, Math.min(list.length - 1, Math.round(oneBasedIndex) - 1));
    indexRef.current = zeroBased;
    const target = list[zeroBased];
    load(target);
    persistResume(0);
    return target;
  }, [load, persistResume]);
  const removeQueueIndex = useCallback((oneBasedIndex: number) => {
    const list = queueRef.current;
    if (!list.length || !Number.isFinite(oneBasedIndex)) return null;
    const zeroBased = Math.round(oneBasedIndex) - 1;
    if (zeroBased < 0 || zeroBased >= list.length) return null;
    const removed = list[zeroBased];
    const nextList = list.filter((_, idx) => idx !== zeroBased);
    queueRef.current = nextList;
    if (!nextList.length) {
      indexRef.current = 0;
      setQueue([]);
      setCurrent(null);
      setPlaying(false);
      if (ready.current && player.current) {
        try { player.current.stopVideo(); } catch { /* ignore */ }
      }
      try { localStorage.removeItem('vt:resume-queue'); } catch { /* ignore */ }
      return removed;
    }
    if (zeroBased < indexRef.current) {
      indexRef.current = Math.max(0, indexRef.current - 1);
    } else if (zeroBased === indexRef.current) {
      indexRef.current = Math.min(zeroBased, nextList.length - 1);
      load(nextList[indexRef.current]);
    }
    setQueue(nextList);
    persistResume();
    return removed;
  }, [load, persistResume]);
  const stepRef = useRef(step);
  stepRef.current = step;
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let cancelled = false;
    const interval = window.setInterval(() => {
      if (!ready.current || !player.current || !playingRef.current) return;
      try {
        const t = player.current.getCurrentTime();
        const d = player.current.getDuration();
        if (Number.isFinite(t)) {
          syncClock(t);
          if (Math.abs(t - lastUiTimeRef.current) >= 0.2) {
            lastUiTimeRef.current = t;
            setTime(t);
          }
        }
        if (resumeEnabledRef.current && Date.now() - lastPersistAt.current > 5000) { lastPersistAt.current = Date.now(); persistResume(t); }
        if (Number.isFinite(d) && d > 0) {
          if (Math.abs(d - lastDurationRef.current) > 0.25) {
            lastDurationRef.current = d;
            setDuration(d);
          }
          if ('mediaSession' in navigator && typeof navigator.mediaSession.setPositionState === 'function' && Date.now() - lastPersistAt.current < 150) {
            try { navigator.mediaSession.setPositionState({ duration: d, playbackRate: 1, position: Math.min(t, d) }); } catch { /* browser may reject transient position updates */ }
          }
        }
      } catch { /* player may still be initializing */ }
    }, 100);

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
              syncClock(saved.time);
              lastUiTimeRef.current = saved.time;
              lastDurationRef.current = song.duration || 0;
              setTime(saved.time);
              setDuration(song.duration || 0);
              event.target.cueVideoById({ videoId: song.videoId, startSeconds: saved.time });
            }
          },
          onStateChange: (event: any) => {
            const states = window.YT?.PlayerState;
            const isPlayingNow = event.data === states?.PLAYING;
            const isActive = isPlayingNow || event.data === states?.BUFFERING;
            actualPlayingRef.current = isPlayingNow;
            playingRef.current = isActive;
            setPlaying(isActive);
            try {
              const currentT = event.target.getCurrentTime();
              if (Number.isFinite(currentT)) {
                syncClock(currentT);
                lastUiTimeRef.current = currentT;
                setTime(currentT);
              }
            } catch { /* ignore transient state read errors */ }
            if (event.data === states?.PAUSED) persistResume(event.target.getCurrentTime());
            if (isPlayingNow) {
              failures.current = 0;
              const d = event.target.getDuration();
              if (Number.isFinite(d) && d > 0) {
                lastDurationRef.current = d;
                setDuration(d);
              }
            }
            if (event.data === states?.ENDED) {
              actualPlayingRef.current = false;
              if (repeatRef.current === 'one' && queueRef.current[indexRef.current]) {
                loadRef.current(queueRef.current[indexRef.current]);
                persistResume(0);
              } else if (autoplayRef.current) {
                stepRef.current(1);
              } else {
                playingRef.current = false;
                setPlaying(false);
              }
            }
          },
          onError: () => {
            actualPlayingRef.current = false;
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
    syncClock(target);
    lastUiTimeRef.current = target;
    player.current.seekTo(target, true);
    setTime(target);
    persistResume(target);
  }, [duration, persistResume, syncClock]);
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
      const target = Math.max(0, player.current.getCurrentTime() - offset);
      syncClock(target);
      lastUiTimeRef.current = target;
      player.current.seekTo(target, true);
      setTime(target);
    });
    set('seekforward', details => {
      if (!player.current) return;
      const offset = details.seekOffset ?? 10;
      const dur = player.current.getDuration();
      const target = Math.min(dur || Infinity, player.current.getCurrentTime() + offset);
      syncClock(target);
      lastUiTimeRef.current = target;
      player.current.seekTo(target, true);
      setTime(target);
    });
    set('seekto', details => {
      if (details.seekTime != null && player.current) {
        const target = Math.max(0, details.seekTime);
        syncClock(target);
        lastUiTimeRef.current = target;
        player.current.seekTo(target, true);
        setTime(target);
      }
    });
    return () => { (['play', 'pause', 'stop', 'previoustrack', 'nexttrack', 'seekbackward', 'seekforward', 'seekto'] as MediaSessionAction[]).forEach(a => set(a, null)); };
  }, []);

  return { host, current, queue, playing, shuffled, toggleShuffle, repeat, setRepeat, toggleRepeat, time, duration, volume, play, enqueue, clearQueue, playQueueIndex, removeQueueIndex, toggle, pause, seek, getTime, setVolume, next: () => step(1), prev: () => step(-1) };
}
