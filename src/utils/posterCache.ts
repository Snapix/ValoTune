import { apiBase, hiRes, ytPosterFallback } from '../shared';

export const POSTER_CACHE_STORAGE_KEY = 'vt:poster-cache:v1';
const MAX_POSTER_ENTRIES = 180;
const POSTER_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface PosterCacheEntry {
  url: string;
  storedAt: number;
  expiresAt: number;
  lastAccess: number;
}

const memPosterCache = new Map<string, PosterCacheEntry>();
const loadedPosterUrls = new Set<string>();
const failedPosterUrls = new Set<string>();
const inFlightPosterLookups = new Map<string, Promise<string | null>>();
let storageLoaded = false;

function hasStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

export const normalizePosterArtistKey = (name: string): string =>
  String(name || '')
    .toLowerCase()
    .replace(/\s*-\s*topic\s*$/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();

export function songPosterKey(videoId?: string): string {
  const clean = String(videoId || '').trim();
  return clean ? `song:${clean}` : '';
}

export function albumPosterKey(albumId?: string, titleText?: string, artistName?: string): string {
  const cleanId = String(albumId || '').trim();
  if (cleanId) return `album:${cleanId}`;
  const cleanTitle = normalizePosterArtistKey(titleText || '');
  if (!cleanTitle) return '';
  const cleanArtist = normalizePosterArtistKey(artistName || '');
  return `album:${cleanTitle}:${cleanArtist}`;
}

export function artistPosterKey(name?: string): string {
  const clean = normalizePosterArtistKey(name || '');
  return clean ? `artist:${clean}` : '';
}

export function resolvePosterCacheKey(opts: {
  videoId?: string;
  albumId?: string;
  titleText?: string;
  artistName?: string;
  posterKind?: 'song' | 'album' | 'artist';
}): string {
  if (opts.posterKind === 'song' || opts.videoId) return songPosterKey(opts.videoId);
  if (opts.posterKind === 'album' || opts.albumId || opts.titleText) {
    return albumPosterKey(opts.albumId, opts.titleText, opts.artistName);
  }
  return artistPosterKey(opts.artistName);
}

function loadStorage(): void {
  if (storageLoaded) return;
  storageLoaded = true;
  if (!hasStorage()) return;
  try {
    const raw = localStorage.getItem(POSTER_CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, PosterCacheEntry>;
    if (!parsed || typeof parsed !== 'object') return;
    const now = Date.now();
    for (const [key, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry.url !== 'string' || !entry.url || entry.expiresAt <= now) continue;
      memPosterCache.set(key, entry);
    }
  } catch {
    // Ignore corrupted storage entries
  }
}

function pruneAndPersist(): void {
  const now = Date.now();
  for (const [k, entry] of memPosterCache.entries()) {
    if (entry.expiresAt <= now) memPosterCache.delete(k);
  }
  if (memPosterCache.size > MAX_POSTER_ENTRIES) {
    const ordered = [...memPosterCache.entries()].sort((a, b) => a[1].lastAccess - b[1].lastAccess);
    const excess = memPosterCache.size - MAX_POSTER_ENTRIES;
    for (let i = 0; i < excess; i += 1) {
      memPosterCache.delete(ordered[i][0]);
    }
  }
  if (!hasStorage()) return;
  try {
    const obj: Record<string, PosterCacheEntry> = {};
    for (const [k, entry] of memPosterCache.entries()) obj[k] = entry;
    localStorage.setItem(POSTER_CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    try {
      const ordered = [...memPosterCache.entries()].sort((a, b) => a[1].lastAccess - b[1].lastAccess);
      const keep = ordered.slice(Math.floor(ordered.length / 2));
      memPosterCache.clear();
      const obj: Record<string, PosterCacheEntry> = {};
      for (const [k, entry] of keep) {
        memPosterCache.set(k, entry);
        obj[k] = entry;
      }
      localStorage.setItem(POSTER_CACHE_STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // Keep in-memory cache intact
    }
  }
}

export function getCachedPosterUrl(cacheKey: string): string | null {
  if (!cacheKey) return null;
  loadStorage();
  const hit = memPosterCache.get(cacheKey);
  if (!hit) return null;
  const now = Date.now();
  if (hit.expiresAt <= now) {
    memPosterCache.delete(cacheKey);
    return null;
  }
  hit.lastAccess = now;
  return hit.url;
}

export function setCachedPosterUrl(cacheKey: string, url: string): void {
  const cleanUrl = String(url || '').trim();
  if (!cacheKey || !cleanUrl) return;
  loadStorage();
  const now = Date.now();
  memPosterCache.set(cacheKey, {
    url: cleanUrl,
    storedAt: now,
    expiresAt: now + POSTER_TTL_MS,
    lastAccess: now,
  });
  pruneAndPersist();
}

export function isPosterLoaded(url: string): boolean {
  return Boolean(url && loadedPosterUrls.has(url));
}

export function markPosterLoaded(url: string): void {
  if (!url) return;
  failedPosterUrls.delete(url);
  loadedPosterUrls.add(url);
}

export function markPosterFailed(url: string): void {
  if (!url) return;
  loadedPosterUrls.delete(url);
  failedPosterUrls.add(url);
}

export function buildPosterCandidates(opts: {
  src?: string;
  fallbackSrc?: string;
  videoId?: string;
  albumId?: string;
  titleText?: string;
  artistName?: string;
  posterKind?: 'song' | 'album' | 'artist';
  size?: number;
}): string[] {
  const size = opts.size ?? 540;
  const rawList: string[] = [];

  // Always prefer explicit upstream URLs first so fresh API metadata cannot be hijacked by stale cache entries
  if (opts.src) {
    const sized = hiRes(opts.src, size);
    if (sized) rawList.push(sized);
    rawList.push(opts.src.trim().replace(/^http:\/\//i, 'https://'));
  }

  if (opts.fallbackSrc) {
    const sizedFallback = hiRes(opts.fallbackSrc, size);
    if (sizedFallback) rawList.push(sizedFallback);
    rawList.push(opts.fallbackSrc.trim().replace(/^http:\/\//i, 'https://'));
  }

  const cacheKey = resolvePosterCacheKey(opts);
  const cached = getCachedPosterUrl(cacheKey);
  if (cached) {
    const sized = hiRes(cached, size);
    if (sized) rawList.push(sized);
    rawList.push(cached);
  }

  if (opts.videoId) {
    rawList.push(ytPosterFallback(opts.videoId, 'sddefault'));
    rawList.push(ytPosterFallback(opts.videoId, 'hqdefault'));
    rawList.push(ytPosterFallback(opts.videoId, 'mqdefault'));
  }

  const out: string[] = [];
  const seen = new Set<string>();
  for (const url of rawList) {
    if (!url || seen.has(url) || failedPosterUrls.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

export async function resolvePosterUrl(opts: {
  videoId?: string;
  title?: string;
  artist?: string;
  kind?: 'song' | 'artist';
  signal?: AbortSignal;
}): Promise<string | null> {
  const key = opts.kind === 'artist'
    ? artistPosterKey(opts.artist)
    : songPosterKey(opts.videoId) || (opts.title ? `meta:${normalizePosterArtistKey(opts.title)}:${normalizePosterArtistKey(opts.artist || '')}` : '');

  if (key) {
    const cached = getCachedPosterUrl(key);
    if (cached && !failedPosterUrls.has(cached)) return cached;
  }

  if (!opts.videoId && !opts.title && !opts.artist) return null;
  const inflightKey = key || `${opts.kind || 'song'}:${opts.title || ''}:${opts.artist || ''}`;
  const active = inFlightPosterLookups.get(inflightKey);
  if (active) return active;

  const params = new URLSearchParams();
  if (opts.videoId) params.set('videoId', opts.videoId);
  if (opts.title) params.set('title', opts.title);
  if (opts.artist) params.set('artist', opts.artist);
  if (opts.kind) params.set('kind', opts.kind);

  const task = fetch(`${apiBase}/api/poster?${params}`, { signal: opts.signal })
    .then(async (res) => {
      if (!res.ok) return null;
      const data = (await res.json()) as { thumb?: string };
      const url = String(data?.thumb || '').trim();
      if (!url) return null;
      if (key) setCachedPosterUrl(key, url);
      return url;
    })
    .catch(() => null)
    .finally(() => {
      inFlightPosterLookups.delete(inflightKey);
    });

  inFlightPosterLookups.set(inflightKey, task);
  return task;
}

export function getPosterCacheStats(): { count: number; max: number; loadedCount: number } {
  loadStorage();
  return { count: memPosterCache.size, max: MAX_POSTER_ENTRIES, loadedCount: loadedPosterUrls.size };
}

export function _resetPosterCacheForTests(): void {
  memPosterCache.clear();
  loadedPosterUrls.clear();
  failedPosterUrls.clear();
  inFlightPosterLookups.clear();
  storageLoaded = false;
}
