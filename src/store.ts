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
        return saved.filter(item => item && typeof item === 'object' && !Array.isArray(item)) as T;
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
          if (field === 'playerControls' && !['sling', 'material'].includes(String(candidate))) continue;
          if (field === 'lyricsProvider' && !['auto', 'lrcmux', 'lrcred', 'binimum', 'betterlyrics', 'unison', 'simpmusic', 'kugou', 'lyricsdb', 'zarz', 'liriqo', 'lrclib', 'ytmusic'].includes(String(candidate))) continue;
          if (field === 'sleepTimer' && !['off', '15', '30', '60', 'end'].includes(String(candidate))) continue;
          if (field === 'lyricsFontSize' && !['small', 'medium', 'large'].includes(String(candidate))) continue;
          if (field === 'lyricsAlignment' && !['left', 'center'].includes(String(candidate))) continue;
          if (field === 'kl3dEasing' && !['cubic', 'expo', 'smooth'].includes(String(candidate))) continue;
          if (field === 'kl3dEffectPack' && !['all', 'clean', 'glow', 'glitch', 'neon', 'kinetic'].includes(String(candidate))) continue;
          if (field === 'kl3dColorMode' && !['dynamic', 'palette', 'monochrome'].includes(String(candidate))) continue;
          if (field === 'kl3dBgStyle' && !['studio', 'oled', 'aurora', 'vignette'].includes(String(candidate))) continue;
          if (field === 'valoWakeMode' && !['both', 'val', 'valo'].includes(String(candidate))) continue;
          if (field === 'valoListenTimeout' && ![6, 10, 15].includes(Number(candidate))) continue;
          if (field === 'valoLanguage' && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(String(candidate))) continue;
          if (field === 'accent' && !/^#[0-9a-f]{6}$/i.test(String(candidate))) continue;
          if (field === 'volume') merged[field] = Math.max(0, Math.min(100, Number(candidate)));
          else if (field === 'lyricsSyncOffset') merged[field] = Math.max(-5000, Math.min(5000, Number(candidate)));
          else if (field === 'kl3dZoom') merged[field] = Math.max(60, Math.min(160, Number(candidate)));
          else if (field === 'kl3dPerspective') merged[field] = Math.max(420, Math.min(1400, Number(candidate)));
          else if (field === 'kl3dDepthSpacing') merged[field] = Math.max(650, Math.min(1800, Number(candidate)));
          else if (field === 'kl3dSpread') merged[field] = Math.max(50, Math.min(160, Number(candidate)));
          else if (field === 'kl3dTilt') merged[field] = Math.max(0, Math.min(180, Number(candidate)));
          else if (field === 'kl3dCameraSpeed') merged[field] = Math.max(50, Math.min(180, Number(candidate)));
          else if (field === 'kl3dFloatIntensity') merged[field] = Math.max(0, Math.min(180, Number(candidate)));
          else if (field === 'kl3dCameraGlide') merged[field] = Math.max(0, Math.min(160, Number(candidate)));
          else if (field === 'kl3dGlowIntensity') merged[field] = Math.max(0, Math.min(180, Number(candidate)));
          else if (field === 'kl3dWordScale') merged[field] = Math.max(65, Math.min(145, Number(candidate)));
          else if (field === 'kl3dDepthBlur') merged[field] = Math.max(0, Math.min(10, Number(candidate)));
          else if (field === 'kl3dDepthOpacity') merged[field] = Math.max(10, Math.min(75, Number(candidate)));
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
