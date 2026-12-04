import type { Song } from './types';

export const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/$/, '');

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
export const hiRes = (url: string, size = 600) => !url ? '' : url
  .replace(/=w\d+-h\d+[^/?]*$/, `=w${size}-h${size}-l90-rj`)
  .replace(/=s\d+[^/?]*$/, `=s${size}`);

export type ViewProps = {
  play: (song: Song, list?: Song[]) => void;
  toggle: () => void;
  liked: Set<string>;
  toggleLike: (song: Song) => void;
  currentId?: string;
  playing: boolean;
};
