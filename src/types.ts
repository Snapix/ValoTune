export interface Song {
  videoId: string;
  name: string;
  artist: string;
  thumb: string;
  duration: number;
}
export interface Section { title: string; songs: Song[] }
export interface Artist { name: string; thumb: string }
export interface Settings { accent: string; volume: number; autoplay: boolean; theme: 'dark' | 'light' | 'system'; compactPlayer: boolean; reduceMotion: boolean; ambientBackground: boolean; showHomeShelves: boolean; showGenres: boolean; showNavLabels: boolean; lyricsProvider: 'zarz' | 'lrclib' | 'liriqo' | 'ytmusic'; sleepTimer: 'off' | '15' | '30' | '60' | 'end'; skipUnavailable: boolean; keyboardShortcuts: boolean; lyricsAutoScroll: boolean; lyricsSyncOffset: number; saveListeningHistory: boolean; keepScreenAwake: boolean; showRecentlyPlayed: boolean; lyricsFontSize: 'small' | 'medium' | 'large'; lyricsAlignment: 'left' | 'center'; amoledBlack: boolean; highContrast: boolean; saveSearchHistory: boolean; resumeQueue: boolean; buddyEnabled: boolean }
export const fmt = (seconds: number) => {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
};
