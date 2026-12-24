import { normMatch, scoreLyricsResult, type LyricsRec } from './lyricsParsers';

export const LYRICS_CACHE_STORAGE_KEY = 'vt:lyrics-cache:v3';
const MAX_CACHE_ENTRIES = 80;

const TTL_SYNCED_MS = 24 * 60 * 60 * 1000; // 24 hours
const TTL_PLAIN_MS = 6 * 60 * 60 * 1000; // 6 hours
const TTL_EMPTY_MS = 30 * 60 * 1000; // 30 minutes

export type CachedLyricsEntry = {
  rec: LyricsRec | null;
  status: 'ready' | 'empty';
  storedAt: number;
  expiresAt: number;
  lastAccess: number;
};

type SongKeyLike = {
  videoId?: string;
  name: string;
  artist: string;
};

const memCache = new Map<string, CachedLyricsEntry>();
const inFlight = new Map<string, Promise<LyricsRec | null>>();
const wordUpgradeTried = new Set<string>();
let storageLoaded = false;

function hasStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

export function buildLyricsTrackKey(song: SongKeyLike): string {
  if (song.videoId && song.videoId.trim()) return `vid:${song.videoId.trim()}`;
  return `meta:${normMatch(song.name)}:${normMatch(song.artist)}`;
}

export function buildLyricsCacheKey(song: SongKeyLike, provider: string): string {
  return `${provider || 'auto'}::${buildLyricsTrackKey(song)}`;
}

function entryTtl(rec: LyricsRec | null): number {
  if (!rec || (!rec.lines.length && !rec.instrumental)) return TTL_EMPTY_MS;
  if (rec.synced || rec.hasWords) return TTL_SYNCED_MS;
  return TTL_PLAIN_MS;
}

function loadFromStorage() {
  if (storageLoaded) return;
  storageLoaded = true;
  if (!hasStorage()) return;
  try {
    const raw = localStorage.getItem(LYRICS_CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CachedLyricsEntry>;
    if (!parsed || typeof parsed !== 'object') return;
    const now = Date.now();
    for (const [k, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== 'object' || typeof entry.expiresAt !== 'number') continue;
      if (entry.expiresAt <= now) continue;
      memCache.set(k, entry);
    }
  } catch {
    // Ignore corrupted storage entries
  }
}

function pruneAndPersist() {
  const now = Date.now();
  for (const [k, entry] of memCache.entries()) {
    if (entry.expiresAt <= now) memCache.delete(k);
  }
  if (memCache.size > MAX_CACHE_ENTRIES) {
    const ordered = [...memCache.entries()].sort((a, b) => a[1].lastAccess - b[1].lastAccess);
    const excess = memCache.size - MAX_CACHE_ENTRIES;
    for (let i = 0; i < excess; i += 1) {
      memCache.delete(ordered[i][0]);
    }
  }
  if (!hasStorage()) return;
  try {
    const obj: Record<string, CachedLyricsEntry> = {};
    for (const [k, entry] of memCache.entries()) obj[k] = entry;
    localStorage.setItem(LYRICS_CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Quota exceeded: drop oldest half and retry once
    try {
      const ordered = [...memCache.entries()].sort((a, b) => a[1].lastAccess - b[1].lastAccess);
      const keep = ordered.slice(Math.floor(ordered.length / 2));
      memCache.clear();
      const obj: Record<string, CachedLyricsEntry> = {};
      for (const [k, entry] of keep) {
        memCache.set(k, entry);
        obj[k] = entry;
      }
      localStorage.setItem(LYRICS_CACHE_STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // Leave in-memory cache intact
    }
  }
}

export function getCachedLyrics(song: SongKeyLike, provider: string): CachedLyricsEntry | null {
  loadFromStorage();
  const now = Date.now();
  const exactKey = buildLyricsCacheKey(song, provider);
  const exact = memCache.get(exactKey);
  if (exact) {
    if (exact.expiresAt > now) {
      exact.lastAccess = now;
      return exact.rec
        ? { ...exact, rec: { ...exact.rec, cached: true } }
        : exact;
    }
    memCache.delete(exactKey);
  }

  // If requesting 'auto', reuse any cached synced/word-synced result for the same track instantly.
  if (provider === 'auto') {
    const trackKey = buildLyricsTrackKey(song);
    let best: CachedLyricsEntry | null = null;
    let bestScore = -1;
    for (const [k, entry] of memCache.entries()) {
      if (!k.endsWith(`::${trackKey}`)) continue;
      if (entry.expiresAt <= now) {
        memCache.delete(k);
        continue;
      }
      const s = entry.status === 'ready' ? scoreLyricsResult(entry.rec) : -1;
      if (s > bestScore) {
        bestScore = s;
        best = entry;
      }
    }
    if (best && bestScore >= 200) {
      best.lastAccess = now;
      return best.rec ? { ...best, rec: { ...best.rec, cached: true } } : best;
    }
  }

  return null;
}

export function shouldAttemptWordUpgrade(song: SongKeyLike, provider: string, entry: CachedLyricsEntry | null): boolean {
  if (provider !== 'auto' || !entry || entry.status !== 'ready' || !entry.rec) return false;
  if (entry.rec.hasWords || entry.rec.instrumental) return false;
  const trackKey = buildLyricsTrackKey(song);
  if (wordUpgradeTried.has(trackKey)) return false;
  return true;
}

export function markWordUpgradeTried(song: SongKeyLike): void {
  wordUpgradeTried.add(buildLyricsTrackKey(song));
}

export function setCachedLyrics(song: SongKeyLike, provider: string, rec: LyricsRec | null): CachedLyricsEntry {
  loadFromStorage();
  const now = Date.now();
  const isReady = Boolean(rec && (rec.lines.length || rec.instrumental));
  const cleanRec = isReady && rec ? { ...rec, cached: false } : null;
  const entry: CachedLyricsEntry = {
    rec: cleanRec,
    status: isReady ? 'ready' : 'empty',
    storedAt: now,
    expiresAt: now + entryTtl(cleanRec),
    lastAccess: now,
  };
  const key = buildLyricsCacheKey(song, provider);
  memCache.set(key, entry);
  // Also index under track key for 'auto' when this is a strong word/line-synced hit
  if (provider !== 'auto' && cleanRec && (cleanRec.hasWords || cleanRec.synced)) {
    const autoKey = buildLyricsCacheKey(song, 'auto');
    const existingAuto = memCache.get(autoKey);
    if (!existingAuto || existingAuto.expiresAt <= now || scoreLyricsResult(cleanRec) > scoreLyricsResult(existingAuto.rec)) {
      memCache.set(autoKey, entry);
    }
  }
  pruneAndPersist();
  return entry;
}

export function getOrFetchLyrics(key: string, fetcher: () => Promise<LyricsRec | null>): Promise<LyricsRec | null> {
  const active = inFlight.get(key);
  if (active) return active;
  const promise = fetcher().finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, promise);
  return promise;
}

export function clearLyricsCache(): void {
  memCache.clear();
  inFlight.clear();
  wordUpgradeTried.clear();
  storageLoaded = true;
  if (hasStorage()) {
    try {
      localStorage.removeItem(LYRICS_CACHE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

export function getLyricsCacheStats(): { count: number; max: number } {
  loadFromStorage();
  const now = Date.now();
  for (const [k, entry] of memCache.entries()) {
    if (entry.expiresAt <= now) memCache.delete(k);
  }
  return { count: memCache.size, max: MAX_CACHE_ENTRIES };
}

/**
 * Reset internal state for unit tests only.
 */
export function _resetLyricsCacheForTests(): void {
  memCache.clear();
  inFlight.clear();
  wordUpgradeTried.clear();
  storageLoaded = false;
}
