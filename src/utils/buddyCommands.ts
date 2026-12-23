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
  | {
      type: 'navigate';
      target:
        | 'home'
        | 'library'
        | 'playlists'
        | 'liked'
        | 'recent'
        | 'discover'
        | 'settings'
        | 'player'
        | 'minimize'
        | 'lyrics'
        | 'lyrics3d';
    }
  | { type: 'refreshHome' }
  | { type: 'theme'; value: 'dark' | 'light' | 'system' }
  | { type: 'amoled'; value: boolean | 'toggle' }
  | { type: 'compactPlayer'; value: boolean | 'toggle' }
  | { type: 'ambient'; value: boolean | 'toggle' }
  | { type: 'sleepTimer'; value: 'off' | '15' | '30' | '60' | 'end' }
  | { type: 'discoverSearch'; query: string }
  | { type: 'searchPlay'; query: string; mode: 'play' | 'queue' }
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
  { id: 'library', label: 'Likes & Queue' },
  { id: 'theme_timer', label: 'Theme & Timer' },
  { id: 'moods', label: 'Moods & Radio' },
  { id: 'search', label: 'Search' },
];

export const BUDDY_QUICK_COMMANDS: string[] = [
  "What's next?",
  'Next track',
  'Open 3D lyrics',
  'Show lyrics',
  'Find songs like this',
  'Turn it down a little',
  'Play something peaceful',
];

export const BUDDY_COMMAND_CATALOG: BuddyCatalogEntry[] = [
  // Playback
  { id: 'pause', phrase: 'Pause', summary: 'Pause playback', category: 'playback' },
  { id: 'resume', phrase: 'Resume', summary: 'Resume or start playback', category: 'playback' },
  { id: 'next', phrase: 'Next song', summary: 'Skip to the next track', category: 'playback' },
  { id: 'previous', phrase: 'Previous song', summary: 'Go back to the previous track', category: 'playback' },
  { id: 'restart', phrase: 'Play that again', summary: 'Restart the current track from 0:00', category: 'playback' },
  { id: 'repeat-on', phrase: 'Repeat song', summary: 'Loop the current track', category: 'playback' },
  { id: 'repeat-off', phrase: 'Repeat off', summary: 'Turn off single-track repeat', category: 'playback' },
  { id: 'shuffle-on', phrase: 'Shuffle on', summary: 'Enable shuffle mode', category: 'playback' },
  { id: 'shuffle-off', phrase: 'Shuffle off', summary: 'Disable shuffle mode', category: 'playback' },
  { id: 'surprise-me', phrase: 'Surprise me', summary: 'Play a random discovery mix', category: 'playback' },

  // Seek & Volume
  { id: 'fwd-10', phrase: 'Forward 10 seconds', summary: 'Skip ahead 10s', category: 'seek_volume' },
  { id: 'fwd-30', phrase: 'Forward 30 seconds', summary: 'Skip ahead 30s', category: 'seek_volume' },
  { id: 'rew-10', phrase: 'Rewind 10 seconds', summary: 'Jump back 10s', category: 'seek_volume' },
  { id: 'rew-30', phrase: 'Rewind 30 seconds', summary: 'Jump back 30s', category: 'seek_volume' },
  { id: 'halfway', phrase: 'Jump to halfway', summary: 'Seek to 50% of the track', category: 'seek_volume' },
  { id: 'jump-time', phrase: 'Jump to 1:30', summary: 'Seek to an exact timestamp', category: 'seek_volume' },
  { id: 'time-left', phrase: 'Time remaining', summary: 'Show elapsed & remaining time', category: 'seek_volume' },
  { id: 'vol-up', phrase: 'Volume up', summary: 'Increase volume by 10%', category: 'seek_volume' },
  { id: 'vol-down', phrase: 'Turn it down a little', summary: 'Decrease volume by 10%', category: 'seek_volume' },
  { id: 'vol-25', phrase: 'Volume 25%', summary: 'Set volume to 25%', category: 'seek_volume' },
  { id: 'vol-50', phrase: 'Volume 50%', summary: 'Set volume to 50%', category: 'seek_volume' },
  { id: 'vol-80', phrase: 'Volume 80%', summary: 'Set volume to 80%', category: 'seek_volume' },
  { id: 'vol-max', phrase: 'Max volume', summary: 'Set volume to 100%', category: 'seek_volume' },
  { id: 'mute', phrase: 'Mute', summary: 'Silence playback', category: 'seek_volume' },
  { id: 'unmute', phrase: 'Unmute', summary: 'Restore previous volume', category: 'seek_volume' },

  // Navigation
  { id: 'nav-home', phrase: 'Go Home', summary: 'Switch to Home screen', category: 'navigation' },
  { id: 'nav-back', phrase: 'Go back', summary: 'Exit fullscreen or return to Home', category: 'navigation' },
  { id: 'nav-refresh', phrase: 'Refresh Home', summary: 'Load fresh Home recommendations', category: 'navigation' },
  { id: 'nav-discover', phrase: 'Open Discover', summary: 'Switch to Discover & Search', category: 'navigation' },
  { id: 'nav-library', phrase: 'Open Library', summary: 'Switch to Library', category: 'navigation' },
  { id: 'nav-playlists', phrase: 'Open Playlists', summary: 'View saved playlists', category: 'navigation' },
  { id: 'nav-liked', phrase: 'Open Liked Songs', summary: 'View liked songs', category: 'navigation' },
  { id: 'nav-recent', phrase: 'Recently played', summary: 'View listening history', category: 'navigation' },
  { id: 'nav-settings', phrase: 'Open Settings', summary: 'Open app preferences', category: 'navigation' },
  { id: 'nav-player', phrase: 'Open Player', summary: 'Expand fullscreen player', category: 'navigation' },
  { id: 'nav-minimize', phrase: 'Minimize Player', summary: 'Return to mini-player', category: 'navigation' },
  { id: 'nav-lyrics', phrase: 'Show lyrics', summary: 'Open normal synced lyrics view', category: 'navigation' },
  { id: 'nav-lyrics3d', phrase: 'Open 3D lyrics', summary: 'Launch immersive 3D lyrics space', category: 'navigation' },
  { id: 'nav-immersive', phrase: 'Make lyrics immersive', summary: 'Switch to 3D immersive lyrics', category: 'navigation' },

  // Likes & Queue
  { id: 'now-playing', phrase: "What's playing", summary: 'Show current track & artist', category: 'library' },
  { id: 'whats-next', phrase: "What's next?", summary: 'Show the next queued track', category: 'library' },
  { id: 'like', phrase: 'Like this song', summary: 'Save current track to Liked Songs', category: 'library' },
  { id: 'unlike', phrase: 'Unlike this song', summary: 'Remove current track from Liked', category: 'library' },
  { id: 'similar', phrase: 'Find songs like this', summary: 'Discover similar tracks', category: 'library' },
  { id: 'queue-example', phrase: 'Queue Save Your Tears', summary: 'Add a song to the up-next queue', category: 'library' },

  // Theme & Timer
  { id: 'theme-dark', phrase: 'Dark mode', summary: 'Switch to Material Dark theme', category: 'theme_timer' },
  { id: 'theme-light', phrase: 'Light mode', summary: 'Switch to Material Light theme', category: 'theme_timer' },
  { id: 'theme-system', phrase: 'System theme', summary: 'Match OS dark/light theme', category: 'theme_timer' },
  { id: 'amoled-on', phrase: 'AMOLED on', summary: 'Use true-black OLED surfaces', category: 'theme_timer' },
  { id: 'amoled-off', phrase: 'AMOLED off', summary: 'Disable true-black surfaces', category: 'theme_timer' },
  { id: 'compact-on', phrase: 'Compact player', summary: 'Switch to compact bottom player', category: 'theme_timer' },
  { id: 'compact-off', phrase: 'Full player bar', summary: 'Use default bottom player height', category: 'theme_timer' },
  { id: 'sleep-15', phrase: 'Sleep timer 15 minutes', summary: 'Pause playback after 15 min', category: 'theme_timer' },
  { id: 'sleep-30', phrase: 'Sleep timer 30 minutes', summary: 'Pause playback after 30 min', category: 'theme_timer' },
  { id: 'sleep-60', phrase: 'Sleep timer 60 minutes', summary: 'Pause playback after 60 min', category: 'theme_timer' },
  { id: 'sleep-end', phrase: 'Sleep at end of song', summary: 'Pause after current track ends', category: 'theme_timer' },
  { id: 'sleep-off', phrase: 'Cancel sleep timer', summary: 'Turn off active sleep timer', category: 'theme_timer' },

  // Moods & Radio
  { id: 'mood-peaceful', phrase: 'Play something peaceful', summary: 'Play calming ambient & chill tracks', category: 'moods' },
  { id: 'mood-lofi', phrase: 'Play chill lofi', summary: 'Start lofi chill beats', category: 'moods' },
  { id: 'mood-focus', phrase: 'Play focus music', summary: 'Start instrumental study music', category: 'moods' },
  { id: 'mood-workout', phrase: 'Play workout music', summary: 'Start upbeat energy tracks', category: 'moods' },
  { id: 'mood-jazz', phrase: 'Play late night jazz', summary: 'Start smooth jazz session', category: 'moods' },
  { id: 'mood-indie', phrase: 'Play indie discoveries', summary: 'Start indie tracks', category: 'moods' },
  { id: 'mood-bollywood', phrase: 'Play Bollywood hits', summary: 'Start popular Bollywood songs', category: 'moods' },
  { id: 'mood-tamil', phrase: 'Play Tamil hits', summary: 'Start Tamil hits', category: 'moods' },
  { id: 'mood-kpop', phrase: 'Play K-pop', summary: 'Start K-pop favorites', category: 'moods' },

  // Search & Buddy controls
  { id: 'search-3d', phrase: 'Play 3D by Jungkook', summary: 'Search and play 3D by Jungkook', category: 'search' },
  { id: 'search-song', phrase: 'Play Blinding Lights', summary: 'Search and play any track immediately', category: 'search' },
  { id: 'search-discover', phrase: 'Search for A.R. Rahman', summary: 'Show search results in Discover', category: 'search' },
  { id: 'help', phrase: 'Show commands', summary: 'Open this Buddy command list', category: 'search' },
  { id: 'stop-buddy', phrase: 'Stop listening', summary: 'Disable Buddy microphone', category: 'search' },
];

// Strictly matches "Hey Buddy" (and phonetic ASR transcriptions of "Hey Buddy")
const WAKE_REGEX = /\b(?:hey|a|hey,|hay|hi)\s+(?:buddy|body|badi|baddie|bobby|paddy)\b/i;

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

export function cleanSpeechText(value: string): string {
  return value
    .replace(/(\d):(\d)/g, '$1__COLON__$2')
    .replace(/[.,!?;:"'“”‘’]+/g, ' ')
    .replace(/__COLON__/g, ':')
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
 * Detects "Hey Buddy" wake phrase (like Google Assistant / Alexa / Siri).
 * Casual conversation containing "buddy" without "hey" will NOT wake the assistant.
 */
export function extractWakeCommand(transcript: string): { matched: boolean; command: string } {
  const cleaned = cleanSpeechText(transcript);
  if (!cleaned) return { matched: false, command: '' };
  const wake = cleaned.match(WAKE_REGEX);
  if (wake && wake.index !== undefined) {
    return {
      matched: true,
      command: cleanSpeechText(cleaned.slice(wake.index + wake[0].length)),
    };
  }
  return { matched: false, command: '' };
}

/**
 * Fast, deterministic parser for known explicit commands (<1ms).
 * Returns `null` when an utterance is conversational/natural-language so Local Qwen AI
 * can interpret it when active (or fall back to heuristic/search if offline).
 */
export function parseFastBuddyCommand(raw: string): BuddyAction | null {
  const text = cleanSpeechText(raw);
  if (!text) return { type: 'empty' };
  const lower = text.toLowerCase();

  const stripped = lower
    .replace(/^(?:please|can you|could you|would you|buddy)\s+/i, '')
    .replace(/\s+(?:please|thanks|thank you)$/i, '')
    .trim();

  if (!stripped) return { type: 'empty' };

  // 1. Buddy self-controls
  if (/^(?:help|commands|show commands|what can you do|what can you say|command list|list commands)$/i.test(stripped)) {
    return { type: 'showCommands' };
  }
  if (/^(?:close|dismiss|hide|never mind|nevermind|cancel)$/i.test(stripped)) {
    return { type: 'closeBuddy' };
  }
  if (/^(?:stop listening|turn off buddy|disable buddy|sleep buddy|go to sleep|goodbye)$/i.test(stripped)) {
    return { type: 'stopBuddy' };
  }

  // 2. Navigation & Player views (strict distinction: "open 3D lyrics" vs "play 3D")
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
  if (/^(?:open\s+settings|go\s+to\s+settings|show\s+settings|settings|preferences)$/i.test(stripped)) {
    return { type: 'navigate', target: 'settings' };
  }
  if (
    /^(?:(?:open|show|view|enable|turn\s+on|switch\s+to|make(?:\s+the)?)\s+(?:lyrics\s+immersive|(?:3d|immersive|kinetic)\s+lyrics)|(?:3d|immersive|kinetic)\s+lyrics)$/i.test(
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

  // 3. Appearance, Layout & Sleep Timer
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

  // 7. Likes, Queue Info & Similar Music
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
  if (/^(?:find\s+(?:songs|music|tracks)\s+like\s+this|more\s+like\s+this|similar\s+(?:songs|music|tracks)|songs\s+like\s+this)$/i.test(stripped)) {
    return { type: 'similarMusic' };
  }

  // 8. Pre-made Mood / Radio Presets
  for (const mood of MOOD_QUERY_MAP) {
    if (mood.pattern.test(stripped)) {
      return { type: 'searchPlay', query: mood.query, mode: 'play' };
    }
  }

  // 9. Explicit Discover Search vs Play/Queue Song Search (explicit verb required so conversational queries can go to Qwen AI!)
  const discoverMatch = text.match(/^(?:please\s+)?search(?:\s+for)?\s+(.+)$/i);
  if (discoverMatch && discoverMatch[1]?.trim()) {
    return { type: 'discoverSearch', query: cleanSpeechText(discoverMatch[1]) };
  }

  const queueMatch = text.match(/^(?:please\s+)?(?:queue|add(?:\s+to\s+queue)?)\s+(.+)$/i);
  if (queueMatch && queueMatch[1]?.trim()) {
    const q = cleanSpeechText(queueMatch[1].replace(/\s+to\s+queue$/i, ''));
    if (q) return { type: 'searchPlay', query: q, mode: 'queue' };
  }

  const playMatch = text.match(/^(?:please\s+)?(?:play|put\s+on|listen\s+to)\s+(.+)$/i);
  if (playMatch && playMatch[1]?.trim()) {
    const rawTarget = cleanSpeechText(playMatch[1]);
    // Do not hijack natural-language requests like "play something calm..." -> let Qwen interpret if available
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
 * Fallback deterministic parser used when WebLLM / WebGPU is unavailable or skipped.
 * Always resolves to a safe BuddyAction (explicit match, fallback play search, or empty).
 */
export function parseBuddyCommand(raw: string): BuddyAction {
  const fast = parseFastBuddyCommand(raw);
  if (fast) return fast;

  const text = cleanSpeechText(raw);
  if (!text) return { type: 'empty' };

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
    action.type !== 'discoverSearch' &&
    action.type !== 'similarMusic' &&
    action.type !== 'empty' &&
    action.type !== 'unknown'
  );
}
