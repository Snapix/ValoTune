export type BuddyCommandCategory =
  | 'playback'
  | 'seek_volume'
  | 'navigation'
  | 'library'
  | 'theme_timer'
  | 'moods'
  | 'search';

export interface BuddyCatalogEntry {
  id: string;
  phrase: string;
  summary: string;
  category: BuddyCommandCategory;
}

export type BuddyNavTarget =
  | 'home'
  | 'library'
  | 'playlists'
  | 'liked'
  | 'recent'
  | 'discover'
  | 'settings'
  | 'settings_appearance'
  | 'settings_player'
  | 'settings_playback'
  | 'settings_lyrics'
  | 'settings_home'
  | 'settings_accessibility'
  | 'settings_privacy'
  | 'settings_assistant'
  | 'settings_backup'
  | 'settings_about'
  | 'app'
  | 'player'
  | 'minimize'
  | 'lyrics'
  | 'lyrics3d';

export interface ConfirmOption {
  label: string;
  action: BuddyAction;
}

export interface AgentToolStep {
  tool: string;
  detail: string;
  status: 'ok' | 'info' | 'warn';
}

export type BuddyInspectTarget =
  | 'all'
  | 'queue'
  | 'playlists'
  | 'liked'
  | 'recent'
  | 'now_playing'
  | 'settings'
  | 'model';

export type BuddyAction =
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'restart' }
  | { type: 'shuffle'; value: boolean | 'toggle' }
  | { type: 'repeat'; value: boolean | 'toggle' }
  | { type: 'seekBy'; seconds: number }
  | { type: 'seekTo'; seconds: number | 'halfway' }
  | { type: 'volumeDelta'; delta: number }
  | { type: 'volumeSet'; value: number }
  | { type: 'mute'; muted: boolean | 'toggle' }
  | { type: 'like'; value: boolean | 'toggle' }
  | { type: 'nowPlaying' }
  | { type: 'whatsNext' }
  | { type: 'timeRemaining' }
  | { type: 'similarMusic' }
  | { type: 'goBack' }
  | { type: 'navigate'; target: BuddyNavTarget }
  | { type: 'refreshHome' }
  | { type: 'theme'; value: 'dark' | 'light' | 'system' }
  | { type: 'amoled'; value: boolean | 'toggle' }
  | { type: 'compactPlayer'; value: boolean | 'toggle' }
  | { type: 'ambient'; value: boolean | 'toggle' }
  | { type: 'highContrast'; value: boolean | 'toggle' }
  | { type: 'reduceMotion'; value: boolean | 'toggle' }
  | { type: 'autoplay'; value: boolean | 'toggle' }
  | { type: 'accent'; color: string }
  | { type: 'lyricsFontSize'; value: 'small' | 'medium' | 'large' }
  | { type: 'lyricsAlignment'; value: 'left' | 'center' }
  | { type: 'kl3dPreset'; presetId: 'cinematic' | 'neon' | 'minimal' | 'calm' | 'club' }
  | { type: 'sleepTimer'; value: 'off' | '15' | '30' | '60' | 'end' }
  | { type: 'playCollection'; collection: 'liked' | 'recent' }
  | { type: 'playlist'; operation: 'create' | 'addCurrent' | 'play'; name: string }
  | { type: 'playlistBuild'; name: string; query: string; count: number; playAfter?: boolean; openPlaylist?: boolean }
  | { type: 'discoverPick'; query: string; count: number; mode: 'play' | 'queue' | 'browse'; openDiscover?: boolean }
  | { type: 'inspectState'; target: BuddyInspectTarget }
  | { type: 'chat'; message: string }
  | { type: 'clearQueue' }
  | { type: 'playQueueIndex'; index: number }
  | { type: 'removeQueueIndex'; index: number }
  | { type: 'playMulti'; tracks: Array<{ query: string; label: string }>; mode: 'play' | 'queue' }
  | { type: 'sequence'; steps: BuddyAction[] }
  | { type: 'discoverSearch'; query: string }
  | { type: 'searchPlay'; query: string; mode: 'play' | 'queue' }
  | { type: 'confirm'; question: string; suggestion?: ConfirmOption; alternatives?: ConfirmOption[] }
  | { type: 'showCommands' }
  | { type: 'closeBuddy' }
  | { type: 'stopBuddy' }
  | { type: 'unknown'; response: string }
  | { type: 'empty' };

export const BUDDY_CATEGORY_LABELS: Array<{ id: 'all' | BuddyCommandCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'playback', label: 'Playback' },
  { id: 'seek_volume', label: 'Seek & Volume' },
  { id: 'navigation', label: 'Navigation' },
  { id: 'library', label: 'Playlists & Queue' },
  { id: 'theme_timer', label: 'Theme & 3D' },
  { id: 'moods', label: 'Moods & Radio' },
  { id: 'search', label: 'Multi-Song & Search' },
];

export const BUDDY_QUICK_COMMANDS: string[] = [
  'Open 3D lyrics',
  'Play 3D by Jungkook',
  'Play Dynamite, Butter by BTS, 3D by Jungkook',
  "What's next?",
  'Open assistant settings',
  'Play something peaceful',
];

export const BUDDY_COMMAND_CATALOG: BuddyCatalogEntry[] = [
  // Playback
  { id: 'pause', phrase: 'Pause', summary: 'Pause playback', category: 'playback' },
  { id: 'resume', phrase: 'Resume', summary: 'Resume or start playback', category: 'playback' },
  { id: 'next', phrase: 'Next song', summary: 'Skip to the next track', category: 'playback' },
  { id: 'previous', phrase: 'Previous song', summary: 'Go back to the previous track', category: 'playback' },
  { id: 'restart', phrase: 'Play that again', summary: 'Restart current track from 0:00', category: 'playback' },
  { id: 'repeat-on', phrase: 'Repeat song', summary: 'Loop current track', category: 'playback' },
  { id: 'repeat-off', phrase: 'Repeat off', summary: 'Turn off repeat', category: 'playback' },
  { id: 'shuffle-on', phrase: 'Shuffle on', summary: 'Enable shuffle mode', category: 'playback' },
  { id: 'shuffle-off', phrase: 'Shuffle off', summary: 'Disable shuffle mode', category: 'playback' },
  { id: 'autoplay-on', phrase: 'Autoplay on', summary: 'Auto-advance queue tracks', category: 'playback' },
  { id: 'surprise-me', phrase: 'Surprise me', summary: 'Play discovery mix', category: 'playback' },

  // Seek & Volume
  { id: 'fwd-10', phrase: 'Forward 10 seconds', summary: 'Skip ahead 10s', category: 'seek_volume' },
  { id: 'fwd-30', phrase: 'Forward 30 seconds', summary: 'Skip ahead 30s', category: 'seek_volume' },
  { id: 'rew-10', phrase: 'Rewind 10 seconds', summary: 'Jump back 10s', category: 'seek_volume' },
  { id: 'halfway', phrase: 'Jump to halfway', summary: 'Seek to 50% of track', category: 'seek_volume' },
  { id: 'jump-time', phrase: 'Jump to 1:30', summary: 'Seek to timestamp', category: 'seek_volume' },
  { id: 'time-left', phrase: 'Time remaining', summary: 'Check remaining time', category: 'seek_volume' },
  { id: 'vol-up', phrase: 'Volume up', summary: 'Increase volume by 10%', category: 'seek_volume' },
  { id: 'vol-down', phrase: 'Turn it down a little', summary: 'Decrease volume by 10%', category: 'seek_volume' },
  { id: 'vol-50', phrase: 'Volume 50%', summary: 'Set volume to 50%', category: 'seek_volume' },
  { id: 'vol-max', phrase: 'Max volume', summary: 'Set volume to 100%', category: 'seek_volume' },
  { id: 'mute', phrase: 'Mute', summary: 'Mute playback', category: 'seek_volume' },
  { id: 'unmute', phrase: 'Unmute', summary: 'Restore volume', category: 'seek_volume' },

  // Navigation
  { id: 'nav-home', phrase: 'Go Home', summary: 'Open Home screen', category: 'navigation' },
  { id: 'nav-back', phrase: 'Go back', summary: 'Close fullscreen or go Home', category: 'navigation' },
  { id: 'nav-refresh', phrase: 'Refresh Home', summary: 'Load fresh recommendations', category: 'navigation' },
  { id: 'nav-discover', phrase: 'Open Discover', summary: 'Open Discover & Search', category: 'navigation' },
  { id: 'nav-library', phrase: 'Open Library', summary: 'Open Library', category: 'navigation' },
  { id: 'nav-playlists', phrase: 'Open Playlists', summary: 'View playlists', category: 'navigation' },
  { id: 'nav-liked', phrase: 'Open Liked Songs', summary: 'View liked songs', category: 'navigation' },
  { id: 'nav-recent', phrase: 'Recently played', summary: 'View listening history', category: 'navigation' },
  { id: 'nav-settings', phrase: 'Open Settings', summary: 'Open app settings', category: 'navigation' },
  { id: 'nav-settings-assistant', phrase: 'Open assistant settings', summary: 'Open Valo AI settings & chat', category: 'navigation' },
  { id: 'nav-settings-appearance', phrase: 'Open appearance settings', summary: 'Open theme & accent settings', category: 'navigation' },
  { id: 'nav-settings-lyrics', phrase: 'Open lyrics settings', summary: 'Open 3D & normal lyrics settings', category: 'navigation' },
  { id: 'nav-player', phrase: 'Open Player', summary: 'Expand fullscreen player', category: 'navigation' },
  { id: 'nav-minimize', phrase: 'Minimize Player', summary: 'Return to mini-player', category: 'navigation' },
  { id: 'nav-lyrics', phrase: 'Show lyrics', summary: 'Open normal synced lyrics', category: 'navigation' },
  { id: 'nav-lyrics3d', phrase: 'Open 3D lyrics', summary: 'Open 3D immersive lyrics', category: 'navigation' },
  { id: 'nav-immersive', phrase: 'Make lyrics immersive', summary: 'Switch to 3D lyrics stage', category: 'navigation' },

  // Playlists, Likes & Queue
  { id: 'now-playing', phrase: "What's playing", summary: 'Show current track & artist', category: 'library' },
  { id: 'whats-next', phrase: "What's next?", summary: 'Show next track in queue', category: 'library' },
  { id: 'like', phrase: 'Like this song', summary: 'Save track to Liked Songs', category: 'library' },
  { id: 'unlike', phrase: 'Unlike this song', summary: 'Remove from Liked Songs', category: 'library' },
  { id: 'play-liked', phrase: 'Play my liked songs', summary: 'Play saved liked songs', category: 'library' },
  { id: 'play-recent', phrase: 'Play recently played', summary: 'Play your recent tracks', category: 'library' },
  { id: 'create-playlist', phrase: 'Create playlist Chill Vibes', summary: 'Make a new playlist', category: 'library' },
  { id: 'add-playlist', phrase: 'Add this song to Chill Vibes', summary: 'Save current track to playlist', category: 'library' },
  { id: 'play-playlist', phrase: 'Play playlist Chill Vibes', summary: 'Play a saved playlist', category: 'library' },
  { id: 'clear-queue', phrase: 'Clear queue', summary: 'Remove upcoming queued tracks', category: 'library' },
  { id: 'play-queue-idx', phrase: 'Play track 3 in queue', summary: 'Jump to queued song number', category: 'library' },
  { id: 'similar', phrase: 'Find songs like this', summary: 'Discover similar tracks', category: 'library' },
  { id: 'queue-example', phrase: 'Queue Save Your Tears', summary: 'Add song to up-next queue', category: 'library' },

  // Theme, 3D & Timer
  { id: 'theme-dark', phrase: 'Dark mode', summary: 'Use dark theme', category: 'theme_timer' },
  { id: 'theme-light', phrase: 'Light mode', summary: 'Use light theme', category: 'theme_timer' },
  { id: 'theme-system', phrase: 'System theme', summary: 'Follow device theme', category: 'theme_timer' },
  { id: 'amoled-on', phrase: 'AMOLED on', summary: 'Enable true-black OLED surfaces', category: 'theme_timer' },
  { id: 'accent-cyan', phrase: 'Set accent color to cyan', summary: 'Change UI accent color', category: 'theme_timer' },
  { id: 'kl3d-neon', phrase: '3D lyrics neon preset', summary: 'Switch 3D stage to Neon Pulse', category: 'theme_timer' },
  { id: 'kl3d-club', phrase: '3D lyrics hyper club preset', summary: 'Switch 3D stage to Hyper Club', category: 'theme_timer' },
  { id: 'sleep-15', phrase: 'Sleep timer 15 minutes', summary: 'Pause playback in 15 min', category: 'theme_timer' },
  { id: 'sleep-end', phrase: 'Sleep at end of song', summary: 'Pause after current song', category: 'theme_timer' },
  { id: 'sleep-off', phrase: 'Cancel sleep timer', summary: 'Disable sleep timer', category: 'theme_timer' },

  // Moods & Radio
  { id: 'mood-peaceful', phrase: 'Play something peaceful', summary: 'Play calming ambient tracks', category: 'moods' },
  { id: 'mood-lofi', phrase: 'Play chill lofi', summary: 'Start lofi chill beats', category: 'moods' },
  { id: 'mood-focus', phrase: 'Play focus music', summary: 'Start study instrumentals', category: 'moods' },
  { id: 'mood-workout', phrase: 'Play workout music', summary: 'Start upbeat energy hits', category: 'moods' },
  { id: 'mood-kpop', phrase: 'Play K-pop', summary: 'Start K-pop top hits', category: 'moods' },
  { id: 'mood-bollywood', phrase: 'Play Bollywood hits', summary: 'Start popular Bollywood tracks', category: 'moods' },

  // Multi-song & Chained
  { id: 'multi-artist', phrase: 'Play Dynamite, Butter by BTS, 3D by Jungkook', summary: 'Build & play a multi-artist queue', category: 'search' },
  { id: 'chained', phrase: 'Play 3D by Jungkook then open 3D lyrics', summary: 'Chain multiple site commands', category: 'search' },
  { id: 'discover-pick', phrase: 'Find 3 chill lofi songs on discover and queue them', summary: 'Search Discover & queue top matches', category: 'search' },
  { id: 'build-playlist', phrase: 'Create a workout playlist with 5 upbeat songs', summary: 'Auto-build a playlist from Discover', category: 'library' },
  { id: 'inspect-queue', phrase: "What's in my queue?", summary: 'Inspect upcoming queue tracks', category: 'library' },
  { id: 'remove-queue-idx', phrase: 'Remove track 2 from queue', summary: 'Delete a specific queued song', category: 'library' },
  { id: 'search-3d', phrase: 'Play 3D by Jungkook', summary: 'Search and play 3D by Jungkook', category: 'search' },
  { id: 'search-discover', phrase: 'Search for A.R. Rahman', summary: 'Open search results in Discover', category: 'search' },
  { id: 'ask-model', phrase: 'What model are you?', summary: 'Inspect active AI engine & tools', category: 'search' },
  { id: 'stop-valo', phrase: 'Stop listening', summary: 'Turn off Hey Val voice wake', category: 'search' },
];

export type ValoWakeMode = 'both' | 'val' | 'valo';

// Strictly requires greeting + Val / Valo (plus common speech recognition transcriptions of Valo)
const WAKE_REGEX_BOTH = /\b(?:hey|hay|hi|okay|ok|hello)\s*,?\s*(?:valo|val|value|vallo|vale)\b/i;
const WAKE_REGEX_VAL = /\b(?:hey|hay|hi|okay|ok|hello)\s*,?\s*(?:val|vale)\b/i;
const WAKE_REGEX_VALO = /\b(?:hey|hay|hi|okay|ok|hello)\s*,?\s*(?:valo|value|vallo)\b/i;

const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  'twenty five': 25,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  half: 50,
  full: 100,
  max: 100,
};

const ACCENT_MAP: Record<string, string> = {
  grey: '#a3a3a3',
  gray: '#a3a3a3',
  neutral: '#a3a3a3',
  silver: '#a3a3a3',
  purple: '#8b5cf6',
  violet: '#8b5cf6',
  pink: '#ec4899',
  magenta: '#ec4899',
  cyan: '#22d3ee',
  blue: '#22d3ee',
  teal: '#34d399',
  green: '#34d399',
  emerald: '#34d399',
  amber: '#f59e0b',
  gold: '#f59e0b',
  orange: '#f59e0b',
  yellow: '#f59e0b',
  red: '#f43f5e',
  rose: '#f43f5e',
};

const MOOD_QUERY_MAP: Array<{ pattern: RegExp; query: string }> = [
  {
    pattern: /^(?:play\s+)?(?:something\s+(?:peaceful|calm|relaxing|chill|quiet|soft)|peaceful\s+music|relaxing\s+music|chill\s+music)$/i,
    query: 'peaceful relaxing ambient music',
  },
  { pattern: /^(?:play\s+)?(?:chill\s+lofi|lofi|lo-fi|lofi beats|chill beats|study beats)$/i, query: 'chill lofi beats' },
  { pattern: /^(?:play\s+)?(?:focus music|study music|deep focus|concentration music)$/i, query: 'deep focus instrumental study music' },
  { pattern: /^(?:play\s+)?(?:workout music|gym music|workout beats|pump up music|fitness mix)$/i, query: 'high energy workout gym songs' },
  { pattern: /^(?:play\s+)?(?:late night jazz|jazz|smooth jazz|jazz vibes)$/i, query: 'late night smooth jazz' },
  { pattern: /^(?:play\s+)?(?:sleep music|bedtime music|calm ambient|relaxing sleep)$/i, query: 'calm sleep ambient music' },
  { pattern: /^(?:play\s+)?(?:party music|dance music|club hits|party hits)$/i, query: 'upbeat dance party hits' },
  { pattern: /^(?:play\s+)?(?:indie|indie discoveries|indie music|indie rock)$/i, query: 'indie alternative hits' },
  { pattern: /^(?:play\s+)?(?:bollywood|bollywood hits|hindi hits|hindi songs)$/i, query: 'latest bollywood hits' },
  { pattern: /^(?:play\s+)?(?:tamil|tamil hits|tamil songs|kollywood)$/i, query: 'tamil super hits' },
  { pattern: /^(?:play\s+)?(?:k-pop|kpop|korean pop)$/i, query: 'k-pop top hits' },
  { pattern: /^(?:play\s+)?(?:pop hits|top pop|pop music)$/i, query: 'top pop hits' },
  { pattern: /^(?:play\s+)?(?:rock classics|classic rock|rock music)$/i, query: 'classic rock hits' },
  { pattern: /^(?:play\s+)?(?:romantic songs|romance|love songs)$/i, query: 'romantic acoustic songs' },
  { pattern: /^(?:surprise me|play something random|random song|play random|play trending|trending songs)$/i, query: 'top trending hits music' },
];

/**
 * Fixes frequent speech-recognition mishearings (e.g. "open threed lyrics", "three d lyrics", "thread lyrics").
 */
export function normalizeVoiceTranscript(raw: string): string {
  return raw
    .replace(/\b(?:threed|3\s+d|three\s*-?\s*d)\b/gi, '3d')
    .replace(/\b(?:thread|third)\s+(?=lyrics|mode|stage|space)\b/gi, '3d ')
    .replace(/\b(?:lyric|lyrical|lyrics)\b/gi, 'lyrics')
    .replace(/\bamo\s+led\b/gi, 'amoled')
    .replace(/\b(?:playlist|play\s+list)\b/gi, 'playlist')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanSpeechTextKeepCommas(value: string): string {
  return normalizeVoiceTranscript(value)
    .replace(/(\d):(\d)/g, '$1__COLON__$2')
    .replace(/[.!?;"'“”‘’]+/g, ' ')
    .replace(/__COLON__/g, ':')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanSpeechText(value: string): string {
  return cleanSpeechTextKeepCommas(value)
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractNumberFromSpeech(raw: string): number | null {
  const digitMatch = raw.match(/(\d+(?:\.\d+)?)/);
  if (digitMatch) return Number(digitMatch[1]);
  const lower = raw.toLowerCase();
  for (const [word, val] of Object.entries(WORD_NUMBERS)) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(lower)) return val;
  }
  return null;
}

export function parseTimestampSeconds(raw: string): number | null {
  const colonMatch = raw.match(/(\d{1,2})\s*:\s*(\d{1,2})/);
  if (colonMatch) {
    const mins = Number(colonMatch[1]);
    const secs = Number(colonMatch[2]);
    if (Number.isFinite(mins) && Number.isFinite(secs)) return mins * 60 + secs;
  }
  const spaceTimeMatch = raw.match(/\b(\d{1,2})\s+(\d{2})\b/);
  if (spaceTimeMatch) {
    const mins = Number(spaceTimeMatch[1]);
    const secs = Number(spaceTimeMatch[2]);
    if (Number.isFinite(mins) && Number.isFinite(secs) && secs < 60) return mins * 60 + secs;
  }
  const minSecMatch = raw.match(/(\d+)\s*(?:minute|minutes|min|m)\s*(?:and\s*)?(\d+)\s*(?:second|seconds|sec|s)?/i);
  if (minSecMatch) {
    return Number(minSecMatch[1]) * 60 + Number(minSecMatch[2]);
  }
  const minOnly = raw.match(/(\d+)\s*(?:minute|minutes|min)\b/i);
  if (minOnly) return Number(minOnly[1]) * 60;
  const secOnly = raw.match(/(\d+)\s*(?:second|seconds|sec)\b/i);
  if (secOnly) return Number(secOnly[1]);
  return null;
}

/**
 * Strictly wakes only when user says "Hey Val" or "Hey Valo".
 */
export function extractWakeCommand(
  transcript: string,
  mode: ValoWakeMode = 'both'
): { matched: boolean; command: string } {
  const cleaned = cleanSpeechTextKeepCommas(transcript);
  if (!cleaned) return { matched: false, command: '' };
  const pattern =
    mode === 'val' ? WAKE_REGEX_VAL : mode === 'valo' ? WAKE_REGEX_VALO : WAKE_REGEX_BOTH;
  const wake = cleaned.match(pattern);
  if (wake && wake.index !== undefined) {
    return {
      matched: true,
      command: cleanSpeechTextKeepCommas(cleaned.slice(wake.index + wake[0].length)),
    };
  }
  return { matched: false, command: '' };
}

/**
 * Parses comma/"and"-separated song lists with shared trailing artist & "that artist" back-references.
 * Example:
 * "song1, song3, song 4, song 6 and song 10 by artist 2, song 8 but that artist"
 */
export function parseMultiSongRequest(
  rawList: string,
  context?: { currentArtist?: string }
): Array<{ query: string; label: string }> {
  const cleaned = cleanSpeechTextKeepCommas(rawList);
  if (!cleaned || (!cleaned.includes(',') && !/\band\b/i.test(cleaned))) {
    return [];
  }

  // Split by commas first, keeping commas separate from "and" so we respect artist group boundaries
  const commaTokens = cleaned
    .split(/\s*,\s*/g)
    .map((token) => token.trim())
    .filter(Boolean);

  interface RawSlot {
    song: string;
    explicitArtist?: string;
    refersPreviousArtist?: boolean;
  }

  const rawSlots: RawSlot[] = [];

  for (const token of commaTokens) {
    const cleanTok = token.replace(/^(?:and|then|also|plus)\s+/i, '').trim();
    if (!cleanTok) continue;

    // Detect "X but/by that/same artist"
    const thatArtistMatch = cleanTok.match(
      /^(.+?)\s+(?:but|by|from)\s+(?:that|the\s+same|same)\s+artist$/i
    );
    if (thatArtistMatch) {
      rawSlots.push({
        song: cleanSpeechText(thatArtistMatch[1]),
        refersPreviousArtist: true,
      });
      continue;
    }

    // Detect "... by Artist" or "... from Artist"
    const byArtistMatch = cleanTok.match(/^(.+?)\s+(?:by|from)\s+(.+)$/i);
    if (byArtistMatch) {
      const leftPart = byArtistMatch[1].trim();
      const artist = cleanSpeechText(byArtistMatch[2]);
      // Split leftPart if it ends with "song A and song B by Artist"
      const leftSongs = leftPart
        .split(/\s+\band\b\s+/i)
        .map((s) => cleanSpeechText(s))
        .filter(Boolean);
      leftSongs.forEach((song, idx) => {
        rawSlots.push({
          song,
          // Attach explicit artist on the last item in this "and" group; propagate backward below
          explicitArtist: idx === leftSongs.length - 1 ? artist : undefined,
        });
      });
      continue;
    }

    // Split plain "song A and song B" inside a comma token
    const subSongs = cleanTok
      .split(/\s+\band\b\s+/i)
      .map((s) => cleanSpeechText(s))
      .filter(Boolean);
    for (const s of subSongs) {
      rawSlots.push({ song: s });
    }
  }

  if (rawSlots.length < 2) return [];

  // Pass 1: Backward propagation within contiguous artist groups before an explicit "by Artist"
  // Wait until we know which slots already had explicitArtist, then propagate backward to preceding
  // un-attributed slots in the same trailing-"by Artist" run.
  let nextArtist: string | undefined;
  for (let i = rawSlots.length - 1; i >= 0; i--) {
    const slot = rawSlots[i];
    if (slot.explicitArtist) {
      nextArtist = slot.explicitArtist;
    } else if (!slot.refersPreviousArtist && nextArtist) {
      slot.explicitArtist = nextArtist;
    } else if (slot.refersPreviousArtist) {
      // Do not propagate nextArtist across a "that artist" marker; it reads forward from previous!
      nextArtist = undefined;
    }
  }

  // Pass 2: Forward resolution for "that artist" / "same artist"
  let prevResolvedArtist: string | undefined = context?.currentArtist;
  const resolved: Array<{ query: string; label: string }> = [];

  for (const slot of rawSlots) {
    if (!slot.song) continue;
    let artist = slot.explicitArtist;
    if (slot.refersPreviousArtist) {
      artist = prevResolvedArtist;
    }
    if (artist) {
      prevResolvedArtist = artist;
    }
    const query = artist ? `${slot.song} ${artist}` : slot.song;
    const label = artist ? `${slot.song} · ${artist}` : slot.song;
    resolved.push({ query, label });
  }

  return resolved.length >= 2 ? resolved : [];
}

export function stripLeadingWakeGreeting(raw: string): string {
  return cleanSpeechTextKeepCommas(raw)
    .replace(/^(?:hey|hay|hi|okay|ok|hello)\s*,?\s*(?:valo|val|buddy)\s*[,:\-]?\s+/i, '')
    .trim();
}

function parseSingleFastCommand(
  raw: string,
  context?: { currentArtist?: string }
): BuddyAction | null {
  const deWaked = stripLeadingWakeGreeting(raw);
  const text = cleanSpeechText(deWaked);
  const commaAware = cleanSpeechTextKeepCommas(deWaked);
  if (!text) return { type: 'empty' };
  const lower = text.toLowerCase();

  const stripped = lower
    .replace(/^(?:please|can you|could you|would you|valo|val|buddy)\s+/i, '')
    .replace(/\s+(?:please|thanks|thank you)$/i, '')
    .trim();

  if (!stripped) return { type: 'empty' };

  // 1. Assistant self-controls
  if (/^(?:help|commands|show commands|what can you do|what can you say|command list|list commands)$/i.test(stripped)) {
    return { type: 'showCommands' };
  }
  if (/^(?:close|dismiss|hide|never mind|nevermind|cancel)$/i.test(stripped)) {
    return { type: 'closeBuddy' };
  }
  if (/^(?:stop listening|turn off (?:valo|val|buddy)|disable (?:valo|val|buddy)|sleep (?:valo|val|buddy)|go to sleep|goodbye)$/i.test(stripped)) {
    return { type: 'stopBuddy' };
  }

  // 2. Full Navigation & Settings Categories (strict distinction: "open 3d lyrics" vs "play 3d")
  if (/^(?:go\s+home|open\s+home|show\s+home|home\s+screen|home)$/i.test(stripped)) {
    return { type: 'navigate', target: 'home' };
  }
  if (/^(?:go\s+back|back\s+out|return\s+back)$/i.test(stripped)) {
    return { type: 'goBack' };
  }
  if (/^(?:refresh\s+home|refresh\s+recommendations|new\s+recommendations|fresh\s+feed|reload\s+home)$/i.test(stripped)) {
    return { type: 'refreshHome' };
  }
  if (/^(?:open\s+discover|go\s+to\s+discover|show\s+discover|discover|open\s+search)$/i.test(stripped)) {
    return { type: 'navigate', target: 'discover' };
  }
  if (/^(?:open\s+library|go\s+to\s+library|my\s+library|show\s+library|library)$/i.test(stripped)) {
    return { type: 'navigate', target: 'library' };
  }
  if (/^(?:open\s+playlists|show\s+playlists|my\s+playlists|playlists)$/i.test(stripped)) {
    return { type: 'navigate', target: 'playlists' };
  }
  if (/^(?:open\s+liked(?:\s+songs)?|show\s+liked(?:\s+songs)?|my\s+liked(?:\s+songs)?|liked\s+songs)$/i.test(stripped)) {
    return { type: 'navigate', target: 'liked' };
  }
  if (/^(?:open\s+(?:history|recently\s+played)|show\s+(?:history|recently\s+played)|recently\s+played|listening\s+history)$/i.test(stripped)) {
    return { type: 'navigate', target: 'recent' };
  }
  if (/^(?:open|show|go\s+to)?\s*(?:the\s+)?(?:app|download|downloads)\s*(?:page|tab|screen)?$/i.test(stripped)) {
    return { type: 'navigate', target: 'app' };
  }

  // Specific Settings sub-pages
  const settingsCatMap: Array<[RegExp, BuddyNavTarget]> = [
    [/appearance\s+settings|settings\s+appearance/i, 'settings_appearance'],
    [/player\s+settings|settings\s+player/i, 'settings_player'],
    [/playback\s+settings|settings\s+playback/i, 'settings_playback'],
    [/lyrics\s+settings|3d\s+lyrics\s+settings|settings\s+lyrics/i, 'settings_lyrics'],
    [/home\s+settings|discover\s+settings|settings\s+home/i, 'settings_home'],
    [/accessibility\s+settings|settings\s+accessibility/i, 'settings_accessibility'],
    [/privacy\s+settings|data\s+settings|settings\s+privacy/i, 'settings_privacy'],
    [/assistant\s+settings|ai\s+settings|valo\s+settings|buddy\s+settings|ai\s+chat/i, 'settings_assistant'],
    [/backup\s+settings|sync\s+settings|settings\s+backup/i, 'settings_backup'],
    [/about\s+settings|settings\s+about/i, 'settings_about'],
  ];
  for (const [pat, target] of settingsCatMap) {
    if (pat.test(stripped)) return { type: 'navigate', target };
  }

  if (/^(?:open\s+settings|go\s+to\s+settings|show\s+settings|settings|preferences)$/i.test(stripped)) {
    return { type: 'navigate', target: 'settings' };
  }

  // 3D lyrics vs Normal lyrics (handles ASR "open threed lyrics" normalized -> "open 3d lyrics")
  if (
    /^(?:(?:open|show|view|launch|start|enable|turn\s+on|switch\s+to|go\s+to|make(?:\s+the)?)\s+)?(?:lyrics\s+(?:3d|immersive|kinetic)|(?:the\s+)?(?:3d|immersive|kinetic)\s+lyrics)$/i.test(
      stripped
    )
  ) {
    return { type: 'navigate', target: 'lyrics3d' };
  }
  if (/^(?:(?:open|show|view|switch\s+to|normal|standard)\s+lyrics|lyrics|make\s+lyrics\s+normal)$/i.test(stripped)) {
    return { type: 'navigate', target: 'lyrics' };
  }
  if (/^(?:open\s+player|fullscreen\s+player|expand\s+player|big\s+player|full\s+screen\s+player|fullscreen)$/i.test(stripped)) {
    return { type: 'navigate', target: 'player' };
  }
  if (/^(?:minimize\s+player|close\s+player|exit\s+fullscreen|mini\s+player|collapse\s+player|close\s+lyrics|hide\s+lyrics)$/i.test(stripped)) {
    return { type: 'navigate', target: 'minimize' };
  }

  // 3. Full Site Appearance, Accent, 3D Presets, Accessibility & Sleep Timer
  if (/^(?:dark\s+mode|dark\s+theme|switch\s+to\s+dark(?:\s+mode|\s+theme)?|enable\s+dark\s+mode)$/i.test(stripped)) {
    return { type: 'theme', value: 'dark' };
  }
  if (/^(?:light\s+mode|light\s+theme|switch\s+to\s+light(?:\s+mode|\s+theme)?|enable\s+light\s+mode)$/i.test(stripped)) {
    return { type: 'theme', value: 'light' };
  }
  if (/^(?:system\s+theme|auto\s+theme|follow\s+system)$/i.test(stripped)) {
    return { type: 'theme', value: 'system' };
  }
  if (/^(?:amoled\s+on|enable\s+amoled|amoled\s+mode|amoled\s+black(?:\s+on)?|true\s+black)$/i.test(stripped)) {
    return { type: 'amoled', value: true };
  }
  if (/^(?:amoled\s+off|disable\s+amoled|turn\s+off\s+amoled)$/i.test(stripped)) {
    return { type: 'amoled', value: false };
  }
  if (/^(?:compact\s+player(?:\s+on)?|enable\s+compact\s+player)$/i.test(stripped)) {
    return { type: 'compactPlayer', value: true };
  }
  if (/^(?:full\s+player\s+bar|compact\s+player\s+off|disable\s+compact\s+player|default\s+player\s+bar)$/i.test(stripped)) {
    return { type: 'compactPlayer', value: false };
  }
  if (/^(?:ambient\s+(?:background\s+)?on|enable\s+ambient)$/i.test(stripped)) {
    return { type: 'ambient', value: true };
  }
  if (/^(?:ambient\s+(?:background\s+)?off|disable\s+ambient)$/i.test(stripped)) {
    return { type: 'ambient', value: false };
  }
  if (/^(?:high\s+contrast\s+on|enable\s+high\s+contrast)$/i.test(stripped)) {
    return { type: 'highContrast', value: true };
  }
  if (/^(?:high\s+contrast\s+off|disable\s+high\s+contrast)$/i.test(stripped)) {
    return { type: 'highContrast', value: false };
  }
  if (/^(?:reduce\s+(?:motion|animations)\s+on|enable\s+reduce\s+(?:motion|animations))$/i.test(stripped)) {
    return { type: 'reduceMotion', value: true };
  }
  if (/^(?:reduce\s+(?:motion|animations)\s+off|disable\s+reduce\s+(?:motion|animations))$/i.test(stripped)) {
    return { type: 'reduceMotion', value: false };
  }
  if (/^(?:autoplay\s+on|enable\s+autoplay)$/i.test(stripped)) {
    return { type: 'autoplay', value: true };
  }
  if (/^(?:autoplay\s+off|disable\s+autoplay)$/i.test(stripped)) {
    return { type: 'autoplay', value: false };
  }
  const accentMatch = stripped.match(/^(?:set\s+)?accent(?:\s+colou?r)?(?:\s+to)?\s+([a-z]+)$/i);
  if (accentMatch && ACCENT_MAP[accentMatch[1]]) {
    return { type: 'accent', color: ACCENT_MAP[accentMatch[1]] };
  }
  if (/^(?:lyrics\s+(?:text\s+)?size\s+(small|medium|large)|(?:small|medium|large)\s+lyrics)$/i.test(stripped)) {
    const size = stripped.match(/\b(small|medium|large)\b/i)?.[1] as 'small' | 'medium' | 'large';
    return { type: 'lyricsFontSize', value: size };
  }
  if (/^(?:center\s+lyrics|lyrics\s+align\s+center|align\s+lyrics\s+center)$/i.test(stripped)) {
    return { type: 'lyricsAlignment', value: 'center' };
  }
  if (/^(?:left\s+align\s+lyrics|lyrics\s+align\s+left|align\s+lyrics\s+left)$/i.test(stripped)) {
    return { type: 'lyricsAlignment', value: 'left' };
  }
  const presetMatch = stripped.match(/(?:3d\s+lyrics\s+)?(cinematic|neon|minimal|calm|club|hyper\s+club)\s*(?:preset|mode)?/i);
  if (presetMatch && /3d|preset/i.test(stripped)) {
    const rawP = presetMatch[1].replace(/\s+/g, '');
    const presetId = (rawP === 'hyperclub' ? 'club' : rawP) as 'cinematic' | 'neon' | 'minimal' | 'calm' | 'club';
    return { type: 'kl3dPreset', presetId };
  }

  if (/^(?:cancel\s+sleep\s+timer|turn\s+off\s+sleep\s+timer|sleep\s+timer\s+off|disable\s+sleep\s+timer)$/i.test(stripped)) {
    return { type: 'sleepTimer', value: 'off' };
  }
  if (/^(?:sleep\s+(?:at\s+)?end\s+of\s+(?:song|track)|sleep\s+timer\s+end)$/i.test(stripped)) {
    return { type: 'sleepTimer', value: 'end' };
  }
  if (/^(?:set\s+)?sleep\s+timer\b/i.test(stripped)) {
    const num = extractNumberFromSpeech(stripped);
    if (num !== null) {
      if (num <= 20) return { type: 'sleepTimer', value: '15' };
      if (num <= 45) return { type: 'sleepTimer', value: '30' };
      return { type: 'sleepTimer', value: '60' };
    }
  }

  // 4. Transport Controls
  if (/^(?:pause|pause(?:\s+the)?\s+music|pause(?:\s+the)?\s+song|stop(?:\s+the)?\s+music|stop\s+playing|hold\s+on|stop)$/i.test(stripped)) {
    return { type: 'pause' };
  }
  if (/^(?:play|resume|continue|play(?:\s+the)?\s+music|unpause|start(?:\s+the)?\s+music|resume(?:\s+the)?\s+music)$/i.test(stripped)) {
    return { type: 'resume' };
  }
  if (/^(?:next|next\s+song|next\s+track|skip|skip\s+song|skip\s+this|skip\s+track|skip\s+ahead)$/i.test(stripped)) {
    return { type: 'next' };
  }
  if (/^(?:previous|previous\s+song|previous\s+track|prev|last\s+song|back)$/i.test(stripped)) {
    return { type: 'previous' };
  }
  if (/^(?:restart(?:\s+song|\s+track)?|replay(?:\s+song|\s+this)?|play(?:\s+that|\s+this)?\s+again|start\s+over|from\s+the\s+top)$/i.test(stripped)) {
    return { type: 'restart' };
  }
  if (/^(?:repeat\s+on|enable\s+repeat|loop(?:\s+this)?(?:\s+song)?|repeat\s+song|repeat\s+track)$/i.test(stripped)) {
    return { type: 'repeat', value: true };
  }
  if (/^(?:repeat\s+off|turn\s+off\s+repeat|disable\s+repeat|stop\s+repeating)$/i.test(stripped)) {
    return { type: 'repeat', value: false };
  }
  if (/^(?:repeat|toggle\s+repeat)$/i.test(stripped)) {
    return { type: 'repeat', value: 'toggle' };
  }
  if (/^(?:shuffle\s+on|turn\s+on\s+shuffle|enable\s+shuffle|start\s+shuffle)$/i.test(stripped)) {
    return { type: 'shuffle', value: true };
  }
  if (/^(?:shuffle\s+off|turn\s+off\s+shuffle|disable\s+shuffle|stop\s+shuffle)$/i.test(stripped)) {
    return { type: 'shuffle', value: false };
  }
  if (/^(?:shuffle|toggle\s+shuffle)$/i.test(stripped)) {
    return { type: 'shuffle', value: 'toggle' };
  }

  // 5. Seek & Time Info
  if (/^(?:jump\s+to\s+halfway|halfway|middle\s+of\s+song|seek\s+halfway)$/i.test(stripped)) {
    return { type: 'seekTo', seconds: 'halfway' };
  }
  if (/^(?:how\s+long\s+is\s+left|time\s+remaining|how\s+much\s+time\s+left|song\s+progress)$/i.test(stripped)) {
    return { type: 'timeRemaining' };
  }
  if (
    /^(?:fast\s+forward|skip\s+forward|forward|seek\s+forward)(?:\s+(?:by\s+)?(?:\d+|one|two|five|ten|fifteen|twenty|thirty|sixty)(?:\s*(?:seconds?|secs?|s))?)?$/i.test(
      stripped
    ) ||
    /^(?:forward|skip\s+ahead)\s+(?:by\s+)?(?:\d+|ten|fifteen|twenty|thirty|sixty)\s*(?:seconds?|secs?|s)?$/i.test(stripped)
  ) {
    const num = extractNumberFromSpeech(stripped) ?? 10;
    return { type: 'seekBy', seconds: Math.max(1, Math.min(180, num)) };
  }
  if (
    /^(?:rewind|seek\s+back|skip\s+back|go\s+back|back)\s+(?:by\s+)?(?:\d+|one|two|five|ten|fifteen|twenty|thirty|sixty)\s*(?:seconds?|secs?|s)?$/i.test(
      stripped
    ) ||
    /^(?:rewind|seek\s+back|skip\s+back)$/i.test(stripped)
  ) {
    const num = extractNumberFromSpeech(stripped) ?? 10;
    return { type: 'seekBy', seconds: -Math.max(1, Math.min(180, num)) };
  }
  if (/^(?:jump\s+to|seek\s+to|go\s+to|skip\s+to)\s+/i.test(stripped)) {
    const sec = parseTimestampSeconds(stripped);
    if (sec !== null) return { type: 'seekTo', seconds: sec };
  }

  // 6. Volume
  if (/^(?:volume\s+up|turn\s+(?:it|the\s+volume|the\s+music)?\s*up(?:\s+a\s+little|\s+a\s+bit)?|increase\s+volume|louder|raise\s+volume|a\s+(?:little|bit)\s+louder)$/i.test(stripped)) {
    return { type: 'volumeDelta', delta: 10 };
  }
  if (/^(?:volume\s+down|turn\s+(?:it|the\s+volume|the\s+music)?\s*down(?:\s+a\s+little|\s+a\s+bit)?|decrease\s+volume|quieter|softer|lower\s+volume|a\s+(?:little|bit)\s+(?:quieter|softer))$/i.test(stripped)) {
    return { type: 'volumeDelta', delta: -10 };
  }
  if (/^(?:mute|mute\s+volume|silence|mute\s+audio)$/i.test(stripped)) {
    return { type: 'mute', muted: true };
  }
  if (/^(?:unmute|unmute\s+volume|sound\s+on|audio\s+on)$/i.test(stripped)) {
    return { type: 'mute', muted: false };
  }
  if (/^(?:max\s+volume|full\s+volume|volume\s+max|volume\s+full)$/i.test(stripped)) {
    return { type: 'volumeSet', value: 100 };
  }
  if (/^(?:half\s+volume|volume\s+half)$/i.test(stripped)) {
    return { type: 'volumeSet', value: 50 };
  }
  if (/^(?:set\s+)?volume(?:\s+to)?\s+(?:\d+|zero|ten|twenty(?:\s+five)?|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|half|full|max)(?:\s*(?:percent|%))?$/i.test(stripped)) {
    const num = extractNumberFromSpeech(stripped);
    if (num !== null) return { type: 'volumeSet', value: Math.max(0, Math.min(100, Math.round(num))) };
  }

  // 7. Likes, Playlists, Queue, Collections & Agent Inspection
  if (/^(?:like|like\s+this|like\s+this\s+song|love\s+this|save\s+song|add\s+to\s+liked|favorite(?:\s+this)?)$/i.test(stripped)) {
    return { type: 'like', value: true };
  }
  if (/^(?:unlike|unlike\s+this(?:\s+song)?|remove\s+like|remove\s+from\s+liked|unfavorite)$/i.test(stripped)) {
    return { type: 'like', value: false };
  }
  if (/^(?:what(?:'s|\s+s|\s+is)\s+playing|what\s+song\s+is\s+this|current\s+song|now\s+playing|who\s+sings\s+this|song\s+info)$/i.test(stripped)) {
    return { type: 'nowPlaying' };
  }
  if (/^(?:what(?:'s|\s+s|\s+is)\s+next|what\s+song\s+is\s+next|up\s+next|next\s+in\s+queue|next\s+up)$/i.test(stripped)) {
    return { type: 'whatsNext' };
  }
  if (/^(?:what(?:'s|\s+s|s|\s+is)?\s+(?:in\s+)?(?:my\s+|the\s+)?queue|show\s+(?:my\s+|the\s+)?queue|list\s+(?:my\s+|the\s+)?queue|queue\s+status|inspect\s+queue)$/i.test(stripped)) {
    return { type: 'inspectState', target: 'queue' };
  }
  if (/^(?:what\s+playlists\s+do\s+i\s+have|list\s+(?:my\s+)?playlists|inspect\s+playlists|how\s+many\s+playlists)$/i.test(stripped)) {
    return { type: 'inspectState', target: 'playlists' };
  }
  if (/^(?:how\s+many\s+liked\s+songs|inspect\s+liked|what\s+songs\s+are\s+liked)$/i.test(stripped)) {
    return { type: 'inspectState', target: 'liked' };
  }
  if (/^(?:what\s+theme\s+am\s+i\s+using|current\s+settings|inspect\s+settings|what(?:'s|\s+s|s|\s+is)\s+my\s+theme)$/i.test(stripped)) {
    return { type: 'inspectState', target: 'settings' };
  }
  if (/^(?:find\s+(?:songs|music|tracks)\s+like\s+this|more\s+like\s+this|similar\s+(?:songs|music|tracks)|songs\s+like\s+this)$/i.test(stripped)) {
    return { type: 'similarMusic' };
  }
  if (/^(?:clear\s+(?:the\s+)?queue|empty\s+(?:the\s+)?queue)$/i.test(stripped)) {
    return { type: 'clearQueue' };
  }
  const qRemoveMatch = stripped.match(/^(?:remove|delete)\s+(?:track|song)\s+(?:number\s+|#)?(\d+)\s+(?:from|in)\s+(?:the\s+)?queue$/i);
  if (qRemoveMatch) {
    return { type: 'removeQueueIndex', index: Math.max(1, Number(qRemoveMatch[1])) };
  }
  const qIndexMatch = stripped.match(/^(?:play|jump\s+to)\s+(?:track|song)\s+(?:number\s+)?(\d+)\s+(?:in|from)\s+(?:the\s+)?queue$/i);
  if (qIndexMatch) {
    return { type: 'playQueueIndex', index: Math.max(1, Number(qIndexMatch[1])) };
  }
  if (/^(?:play|start)\s+(?:my\s+)?liked(?:\s+songs)?$/i.test(stripped)) {
    return { type: 'playCollection', collection: 'liked' };
  }
  if (/^(?:play|start)\s+(?:my\s+)?(?:recently\s+played|recent\s+songs|listening\s+history)$/i.test(stripped)) {
    return { type: 'playCollection', collection: 'recent' };
  }

  // Agent Playlist Builder: e.g. "create a workout playlist with 5 upbeat songs", "make playlist Gym Mix with 4 songs for hip hop"
  const buildNamedWithQuery = text.match(
    /^(?:create|make|build)\s+(?:a\s+)?playlist\s+(?:called|named)\s+(.+?)\s+(?:with|of|from)\s+(?:(\d+)\s+)?(.+?)(?:\s+(?:songs?|tracks?))?(?:\s+and\s+play(?:\s+it)?)?$/i
  );
  if (buildNamedWithQuery) {
    const name = cleanSpeechText(buildNamedWithQuery[1]).slice(0, 48);
    const count = Math.max(1, Math.min(12, Number(buildNamedWithQuery[2] || 5)));
    const query = cleanSpeechText(buildNamedWithQuery[3]);
    if (name && query) {
      return {
        type: 'playlistBuild',
        name,
        query,
        count,
        playAfter: /\band\s+play\b/i.test(text),
        openPlaylist: true,
      };
    }
  }
  const buildMoodPlaylist = text.match(
    /^(?:create|make|build)\s+(?:a|an)\s+(.+?)\s+playlist(?:\s+(?:called|named)\s+([^,]+?))?(?:\s+with\s+(\d+)\s+(?:songs?|tracks?))?(?:\s+and\s+play(?:\s+it)?)?$/i
  );
  if (buildMoodPlaylist?.[1]?.trim()) {
    const rawMood = cleanSpeechText(buildMoodPlaylist[1]);
    const name = cleanSpeechText(buildMoodPlaylist[2] || rawMood).slice(0, 48);
    const count = Math.max(1, Math.min(12, Number(buildMoodPlaylist[3] || 5)));
    const query = `${rawMood} songs`;
    if (name && !/^(?:called|named|new)$/i.test(rawMood)) {
      return {
        type: 'playlistBuild',
        name,
        query,
        count,
        playAfter: /\band\s+play\b/i.test(text),
        openPlaylist: true,
      };
    }
  }

  const createPl = text.match(/^(?:create|make|new)\s+(?:a\s+)?playlist(?:\s+called|\s+named)?\s+(.+)$/i);
  if (createPl?.[1]?.trim()) {
    return { type: 'playlist', operation: 'create', name: cleanSpeechText(createPl[1]).slice(0, 48) };
  }
  const addPl = text.match(/^add\s+(?:this(?:\s+song|\s+track)?|current\s+(?:song|track))\s+to\s+(?:playlist\s+)?(.+)$/i);
  if (addPl?.[1]?.trim()) {
    return { type: 'playlist', operation: 'addCurrent', name: cleanSpeechText(addPl[1]).slice(0, 48) };
  }
  const playPl = text.match(/^(?:play|start)\s+(?:my\s+)?playlist\s+(.+)$/i);
  if (playPl?.[1]?.trim()) {
    return { type: 'playlist', operation: 'play', name: cleanSpeechText(playPl[1]).slice(0, 48) };
  }

  // 8. Pre-made Mood / Radio Presets
  for (const mood of MOOD_QUERY_MAP) {
    if (mood.pattern.test(stripped)) {
      return { type: 'searchPlay', query: mood.query, mode: 'play' };
    }
  }

  // 9. Discover + Multi-pick Agent Commands ("find 3 chill lofi songs on discover and queue them")
  const discoverQueueMatch = text.match(
    /^(?:find|search(?:\s+for)?|get|pick)\s+(?:top\s+)?(\d+)\s+(.+?)(?:\s+(?:songs?|tracks?))?(?:\s+on\s+discover)?(?:\s+and\s+(queue|play)(?:\s+them)?)?$/i
  );
  if (discoverQueueMatch?.[2]?.trim()) {
    const count = Math.max(1, Math.min(10, Number(discoverQueueMatch[1])));
    const mode = discoverQueueMatch[3]?.toLowerCase() === 'play' ? 'play' : 'queue';
    const q = cleanSpeechText(discoverQueueMatch[2]);
    if (q) {
      return { type: 'discoverPick', query: q, count, mode, openDiscover: /on\s+discover/i.test(text) };
    }
  }
  const discoverThenQueue = text.match(
    /^(?:find|search(?:\s+for)?)\s+(.+?)\s+on\s+discover(?:\s+and\s+(queue|play)(?:\s+top)?(?:\s+(\d+))?)?$/i
  );
  if (discoverThenQueue?.[1]?.trim()) {
    const q = cleanSpeechText(discoverThenQueue[1]);
    const act = discoverThenQueue[2]?.toLowerCase();
    const count = Math.max(1, Math.min(10, Number(discoverThenQueue[3] || (act === 'queue' ? 3 : 1))));
    if (act === 'queue' || act === 'play') {
      return { type: 'discoverPick', query: q, count, mode: act, openDiscover: true };
    }
    return { type: 'discoverSearch', query: q };
  }

  // Explicit Discover Search vs Play/Queue (multi-song + single-song)
  const discoverMatch = text.match(/^(?:please\s+)?search(?:\s+for)?\s+(.+)$/i);
  if (discoverMatch?.[1]?.trim()) {
    return { type: 'discoverSearch', query: cleanSpeechText(discoverMatch[1]) };
  }

  const queueBodyMatch = commaAware.match(/^(?:please\s+)?(?:queue|add(?:\s+to\s+queue)?)\s+(.+)$/i);
  if (queueBodyMatch?.[1]?.trim()) {
    const rawBody = queueBodyMatch[1].replace(/\s+to\s+queue$/i, '').trim();
    const numMatch = rawBody.match(/^(?:top\s+)?(\d+)\s+(.+?)(?:\s+(?:songs?|tracks?))?$/i);
    if (numMatch?.[2] && !rawBody.includes(',')) {
      return {
        type: 'discoverPick',
        query: cleanSpeechText(numMatch[2]),
        count: Math.max(1, Math.min(10, Number(numMatch[1]))),
        mode: 'queue',
      };
    }
    const multi = parseMultiSongRequest(rawBody, context);
    if (multi.length >= 2) {
      return { type: 'playMulti', tracks: multi, mode: 'queue' };
    }
    const q = cleanSpeechText(rawBody);
    if (q) return { type: 'searchPlay', query: q, mode: 'queue' };
  }

  const playBodyMatch = commaAware.match(/^(?:please\s+)?(?:play|put\s+on|listen\s+to)\s+(.+)$/i);
  if (playBodyMatch?.[1]?.trim()) {
    const rawBody = playBodyMatch[1].trim();
    // Multi-song list ("play song1, song3, song4, song6 and song10 by artist 2, song8 but that artist")
    const multi = parseMultiSongRequest(rawBody, context);
    if (multi.length >= 2) {
      return { type: 'playMulti', tracks: multi, mode: 'play' };
    }
    const rawTarget = cleanSpeechText(rawBody);
    if (!/^(?:something|anything)\b/i.test(rawTarget)) {
      const songQuery = cleanSpeechText(
        rawTarget
          .replace(/^album\s+/i, '')
          .replace(/^(?:the\s+)?(?:top|best|latest|popular)\s+(?:tunes|songs|tracks)\s+(?:of|by|from)\s+/i, '')
          .replace(/\s+(?:top|best|latest|popular)(?:\s+(?:tunes|songs|tracks))?$/i, '')
          .replace(/\s+album$/i, '')
          .replace(/\b(.+?)\s+by\s+(.+)$/i, '$1 $2')
      );
      if (songQuery) return { type: 'searchPlay', query: songQuery, mode: 'play' };
    }
  }

  return null;
}

/**
 * Fast, deterministic parser supporting chained commands ("... then ..."),
 * multi-song queues, full-site settings, and ASR corrections.
 */
export function parseFastBuddyCommand(
  raw: string,
  context?: { currentArtist?: string }
): BuddyAction | null {
  const commaAware = cleanSpeechTextKeepCommas(raw);
  if (!commaAware) return { type: 'empty' };

  // Chained sequence commands: split on "then" / "and then" / ";"
  if (/\b(?:and\s+)?then\b|;/i.test(commaAware)) {
    const parts = commaAware
      .split(/\s*(?:;|\b(?:and\s+)?then\b)\s*/i)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 1) {
      const steps: BuddyAction[] = [];
      for (const part of parts) {
        const parsed = parseSingleFastCommand(part, context);
        if (!parsed || parsed.type === 'empty') {
          steps.length = 0;
          break;
        }
        steps.push(parsed);
      }
      if (steps.length > 1) return { type: 'sequence', steps };
    }
  }

  // Also allow comma-separated distinct control commands when NOT starting with play/queue (e.g. "AMOLED on, volume 50%")
  if (commaAware.includes(',') && !/^(?:please\s+)?(?:play|put\s+on|listen\s+to|queue|add)\b/i.test(commaAware)) {
    const parts = commaAware.split(/\s*,\s*/).map((p) => p.trim()).filter(Boolean);
    if (parts.length > 1) {
      const steps: BuddyAction[] = [];
      for (const part of parts) {
        const parsed = parseSingleFastCommand(part, context);
        if (!parsed || parsed.type === 'empty') {
          steps.length = 0;
          break;
        }
        steps.push(parsed);
      }
      if (steps.length > 1) return { type: 'sequence', steps };
    }
  }

  return parseSingleFastCommand(raw, context);
}

/**
 * Generates an explicit confirmation prompt when an utterance is ambiguous or unrecognized,
 * instead of silently playing a random unrelated song.
 */
export function buildConfirmationAction(raw: string): BuddyAction {
  const cleaned = cleanSpeechText(raw);
  if (!cleaned) return { type: 'empty' };

  if (/\blyrics?\b/i.test(cleaned)) {
    return {
      type: 'confirm',
      question: `Did you want to open 3D lyrics or normal synced lyrics?`,
      suggestion: { label: 'Open 3D Lyrics', action: { type: 'navigate', target: 'lyrics3d' } },
      alternatives: [
        { label: 'Show Normal Lyrics', action: { type: 'navigate', target: 'lyrics' } },
        { label: `Search “${cleaned}”`, action: { type: 'discoverSearch', query: cleaned } },
      ],
    };
  }

  const lower = cleaned.toLowerCase();
  if (/^(?:3d|three\s*d)$/i.test(lower)) {
    return {
      type: 'confirm',
      question: 'Did you want to play “3D” or open 3D Lyrics?',
      suggestion: { label: 'Play “3D”', action: { type: 'searchPlay', query: '3D', mode: 'play' } },
      alternatives: [{ label: 'Open 3D Lyrics', action: { type: 'navigate', target: 'lyrics3d' } }],
    };
  }

  return {
    type: 'confirm',
    question: `I wasn’t sure what you meant by “${cleaned}”. Should I play or search for it?`,
    suggestion: { label: `Play “${cleaned}”`, action: { type: 'searchPlay', query: cleaned, mode: 'play' } },
    alternatives: [
      { label: `Search in Discover`, action: { type: 'discoverSearch', query: cleaned } },
      { label: 'Show Commands', action: { type: 'navigate', target: 'settings_assistant' } },
    ],
  };
}

export function parseConfirmationReply(raw: string): 'yes' | 'no' | null {
  const cleaned = cleanSpeechText(raw).toLowerCase();
  if (!cleaned) return null;
  if (/^(?:yes|yeah|yep|yup|sure|ok|okay|confirm|do it|go ahead|please|sounds good|yes please)$/i.test(cleaned)) {
    return 'yes';
  }
  if (/^(?:no|nope|nah|cancel|never mind|nevermind|stop|don't|dont)$/i.test(cleaned)) {
    return 'no';
  }
  return null;
}

/**
 * Handles conversational greetings, AI model identity, ValoTune questions,
 * and capability questions cleanly when Qwen is not loaded or unavailable,
 * so prompts like "hi valo" or "what model are u?" never trigger "Should I play 'hi'?".
 */
export function parseConversationalFallback(raw: string): BuddyAction | null {
  const cleaned = cleanSpeechText(raw);
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  if (
    /^(?:hi|hey|hello|hiya|yo|sup|good\s+(?:morning|afternoon|evening)|howdy)(?:\s+(?:valo|val|buddy|there|friend|ai))?$/i.test(
      lower
    ) ||
    /^(?:how\s+are\s+you|how\s+s\s+it\s+going|hows\s+it\s+going|how\s+are\s+u|whats\s+up|what\s+s\s+up)$/i.test(lower)
  ) {
    return {
      type: 'chat',
      message:
        'Hi! I’m Valo, your ValoTune music agent. Ask me to search Discover, build playlists, edit your queue, switch themes or 3D lyrics, or inspect what’s playing.',
    };
  }

  if (
    /^(?:what(?:'s|\s+s|s|\s+is|\s+are)?\s+(?:your\s+)?model|which\s+model\s+are\s+(?:you|u)|what\s+model\s+are\s+(?:you|u)|what\s+ai\s+(?:is\s+this|are\s+(?:you|u))|are\s+(?:you|u)\s+(?:qwen|ai|chatgpt|gemini)|who\s+are\s+(?:you|u)|what\s+(?:r|are)\s+(?:u|you)|who\s+(?:r|are)\s+(?:u|you)|tell\s+me\s+about\s+(?:you|yourself))$/i.test(
      lower
    )
  ) {
    return { type: 'inspectState', target: 'model' };
  }

  if (
    /^(?:what(?:'s|\s+s|s|\s+is)\s+valotune|tell\s+me\s+about\s+valotune|who\s+(?:made|built|created)\s+valotune|what\s+is\s+this\s+app)$/i.test(
      lower
    )
  ) {
    return {
      type: 'chat',
      message:
        'ValoTune is an ad-free, privacy-first music player built by Snappy / Girish. It streams via YouTube Music & YouTube, includes synced & 3D kinetic lyrics, local playlists, AMOLED/Material themes, and runs Qwen2.5 0.5B Instruct privately in your browser on WebGPU.',
    };
  }

  if (
    /^(?:what\s+(?:all\s+)?can\s+(?:you|u)\s+do|help\s+me|what\s+are\s+your\s+(?:tools|skills|features|capabilities)|how\s+do\s+(?:you|u)\s+work)$/i.test(
      lower
    )
  ) {
    return {
      type: 'chat',
      message:
        'I have direct access across ValoTune: Discover search & queueing (“find 3 chill lofi songs on discover and queue them”), Playlists (“create a workout playlist with 5 songs”), Queue (“what’s in my queue?”, “remove track 2 from queue”), UI navigation (“open 3D lyrics”, “open assistant settings”), and full Appearance/3D presets.',
    };
  }

  if (
    /^(?:testing(?:\s+(?:ai|valo|val|assistant))?|test(?:ing)?\s+(?:the\s+)?(?:ai|assistant)|ping|are\s+you\s+(?:working|online|there)|can\s+you\s+hear\s+me)$/i.test(lower)
  ) {
    return {
      type: 'chat',
      message:
        'I’m online and responding. Valo’s local Qwen2.5 0.5B model is connected; I can help search and queue music, manage playlists, control playback, navigate ValoTune, and change appearance or 3D lyrics settings.',
    };
  }

  if (/^(?:thanks|thank\s+you|thx|cool|nice|awesome|great|ok|okay)$/i.test(lower)) {
    return { type: 'chat', message: 'Anytime! Let me know what you want to play or explore next.' };
  }

  return null;
}

/**
 * Fallback parser: returns deterministic action for known phrases,
 * handles greetings & conversational questions cleanly, or asks back
 * confirmation only for genuinely ambiguous music/command inputs.
 */
export function parseBuddyCommand(
  raw: string,
  options?: { confirmUnclear?: boolean; currentArtist?: string }
): BuddyAction {
  const fast = parseFastBuddyCommand(raw, { currentArtist: options?.currentArtist });
  if (fast) return fast;

  const convo = parseConversationalFallback(raw);
  if (convo) return convo;

  const text = cleanSpeechText(raw);
  if (!text) return { type: 'empty' };

  if (options?.confirmUnclear !== false) {
    return buildConfirmationAction(text);
  }

  const cleanedQuery = cleanSpeechText(
    text
      .replace(/^(?:please\s+)?(?:could you|can you|would you|start|open|find)\s+/i, '')
      .replace(/\s+please$/i, '')
  );
  if (!cleanedQuery) return { type: 'empty' };
  return { type: 'searchPlay', query: cleanedQuery, mode: 'play' };
}

export function isInstantCommand(action: BuddyAction | null): boolean {
  return (
    action !== null &&
    action.type !== 'searchPlay' &&
    action.type !== 'playMulti' &&
    action.type !== 'discoverPick' &&
    action.type !== 'playlistBuild' &&
    action.type !== 'sequence' &&
    action.type !== 'discoverSearch' &&
    action.type !== 'similarMusic' &&
    action.type !== 'confirm' &&
    action.type !== 'empty' &&
    action.type !== 'unknown'
  );
}
