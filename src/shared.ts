import type { Song } from './types';

export const apiBase = ((import.meta.env?.VITE_API_BASE_URL as string | undefined) || '').replace(/\/$/, '');

export const api = async <T,>(url: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(`${apiBase}${url}`, init);
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try { message = (await response.json()).error || message; } catch { /* ignore */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
};

/** Ask Google's image CDN for a larger copy of a thumbnail (sharper carousel / gallery art). */
export const hiRes = (url: string, size = 600): string => {
  const clean = String(url || '').trim().replace(/^http:\/\//i, 'https://');
  if (!clean) return '';
  if (!/(googleusercontent\.com|ggpht\.com|ytimg\.com|mzstatic\.com)/i.test(clean)) return clean;
  if (/mzstatic\.com/i.test(clean)) {
    return clean.replace(/\/\d+x\d+bb\.(jpg|png|webp)(\?.*)?$/i, `/${size}x${size}bb.$1$2`);
  }
  return clean
    .replace(/=w\d+-h\d+[^/?#]*(?=$|[?#])/i, `=w${size}-h${size}-l90-rj`)
    .replace(/=s\d+[^/?#]*(?=$|[?#])/i, `=s${size}-l90-rj`);
};

export const ytPosterFallback = (
  videoId: string,
  quality: 'sddefault' | 'hqdefault' | 'mqdefault' = 'hqdefault'
): string => (videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/${quality}.jpg` : '');

export type ViewProps = {
  play: (song: Song, list?: Song[]) => void;
  toggle: () => void;
  liked: Set<string>;
  toggleLike: (song: Song) => void;
  onOpenArtist?: (artist: { name: string; artistId?: string; thumb?: string }) => void;
  currentId?: string;
  playing: boolean;
};
