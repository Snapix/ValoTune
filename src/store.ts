import { useEffect, useState } from 'react';

export function useLocal<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return initial;
      const saved = JSON.parse(raw);
      if (Array.isArray(initial)) return (Array.isArray(saved) ? saved : initial) as T;
      if (initial && typeof initial === 'object') {
        if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return initial;
        const base = initial as Record<string, unknown>;
        const stored = saved as Record<string, unknown>;
        const merged: Record<string, unknown> = { ...base };
        for (const field of Object.keys(base)) {
          const fallback = base[field], candidate = stored[field];
          if (candidate !== undefined && typeof candidate === typeof fallback && (candidate === null || typeof candidate !== 'object')) merged[field] = candidate;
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
