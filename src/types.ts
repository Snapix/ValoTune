export interface Song {
  videoId: string;
  name: string;
  artist: string;
  artistId?: string;
  thumb: string;
  duration: number;
}
export interface Section { title: string; songs: Song[] }
export interface Artist { name: string; thumb: string; artistId?: string }
export interface AlbumSummary {
  albumId: string;
  playlistId?: string;
  name: string;
  artist: string;
  artistId?: string;
  year?: number | null;
  thumb: string;
}
export interface ArtistProfile {
  artistId: string;
  name: string;
  thumb: string;
  banner?: string;
  subscribers?: string;
  topSongs: Song[];
  albums: AlbumSummary[];
  singles: AlbumSummary[];
  similarArtists: Artist[];
}
export interface Settings {
  accent: string;
  volume: number;
  autoplay: boolean;
  theme: 'dark' | 'light' | 'system';
  compactPlayer: boolean;
  playerControls: 'sling' | 'material';
  reduceMotion: boolean;
  ambientBackground: boolean;
  showHomeShelves: boolean;
  showGenres: boolean;
  showNavLabels: boolean;
  lyricsProvider:
    | 'auto'
    | 'lrcmux'
    | 'lrcred'
    | 'binimum'
    | 'betterlyrics'
    | 'unison'
    | 'simpmusic'
    | 'kugou'
    | 'lyricsdb'
    | 'zarz'
    | 'liriqo'
    | 'lrclib'
    | 'ytmusic';
  sleepTimer: 'off' | '15' | '30' | '60' | 'end';
  skipUnavailable: boolean;
  keyboardShortcuts: boolean;
  lyricsAutoScroll: boolean;
  lyricsSyncOffset: number;
  saveListeningHistory: boolean;
  keepScreenAwake: boolean;
  showRecentlyPlayed: boolean;
  lyricsFontSize: 'small' | 'medium' | 'large';
  lyricsAlignment: 'left' | 'center';
  amoledBlack: boolean;
  highContrast: boolean;
  saveSearchHistory: boolean;
  resumeQueue: boolean;
  buddyEnabled: boolean;
  valoOrbVisible: boolean;
  valoWakeMode: 'both' | 'val' | 'valo';
  valoWakeChime: boolean;
  valoVoiceReply: boolean;
  valoListenTimeout: 6 | 10 | 15;
  valoLanguage: string;
  valoConfirmUnclear: boolean;
  // Immersive 3D space lyrics settings
  kl3dZoom: number;
  kl3dPerspective: number;
  kl3dDepthSpacing: number;
  kl3dSpread: number;
  kl3dTilt: number;
  kl3dCameraSpeed: number;
  kl3dFloatIntensity: number;
  kl3dCameraGlide: number;
  kl3dEasing: 'cubic' | 'expo' | 'smooth';
  kl3dEffectPack: 'all' | 'expressive' | 'clean' | 'glow' | 'glitch' | 'neon' | 'kinetic';
  kl3dGlowIntensity: number;
  kl3dNeonEnabled: boolean;
  kl3dStrokeEnabled: boolean;
  kl3dColorMode: 'dynamic' | 'palette' | 'monochrome';
  kl3dWordScale: number;
  kl3dDepthBlur: number;
  kl3dBgDots: boolean;
  kl3dBgStyle: 'studio' | 'oled' | 'aurora' | 'vignette';
  kl3dDepthOpacity: number;
  kl3dDockAutoHide: boolean;
}
export const fmt = (seconds: number) => {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
};
