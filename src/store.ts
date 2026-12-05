import { useEffect, useState } from 'react';

export function useLocal<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return initial;
      const saved = JSON.parse(raw);
      if (Array.isArray(initial)) {
        if (!Array.isArray(saved)) return initial;
        if (!saved.length) return saved as T;
        if (typeof saved[0] === 'string') return saved.filter(item => typeof item === 'string') as T;
        return saved.filter(item => item && typeof item === 'object' && typeof item.videoId === 'string' && typeof item.name === 'string' && typeof item.artist === 'string') as T;
      }
      if (initial && typeof initial === 'object') {
        if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return initial;
        const base = initial as Record<string, unknown>;
        const stored = saved as Record<string, unknown>;
        const merged: Record<string, unknown> = { ...base };
        for (const field of Object.keys(base)) {
          const fallback = base[field], candidate = stored[field];
          if (candidate === undefined || typeof candidate !== typeof fallback || (candidate !== null && typeof candidate === 'object')) continue;
          if (field === 'theme' && !['dark', 'light', 'system'].includes(String(candidate))) continue;
          if (field === 'lyricsProvider' && !['lrclib', 'ytmusic'].includes(String(candidate))) continue;
          if (field === 'sleepTimer' && !['off', '15', '30', '60', 'end'].includes(String(candidate))) continue;
          if (field === 'lyricsFontSize' && !['small', 'medium', 'large'].includes(String(candidate))) continue;
          if (field === 'lyricsAlignment' && !['left', 'center'].includes(String(candidate))) continue;
          if (field === 'accent' && !/^#[0-9a-f]{6}$/i.test(String(candidate))) continue;
          if (field === 'volume') merged[field] = Math.max(0, Math.min(100, Number(candidate)));
          else if (field === 'lyricsSyncOffset') merged[field] = Math.max(-5000, Math.min(5000, Number(candidate)));
          else merged[field] = candidate;
        }
        return merged as T;
      }
      return saved as T;
    } catch { return initial; }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be unavailable */ }
  }, [key, value]);
  return [value, setValue] as const;
}
