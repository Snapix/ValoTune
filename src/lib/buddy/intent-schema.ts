import { cleanSpeechText, type BuddyAction } from '../../utils/buddyCommands';

export const BUDDY_AI_INTENTS = [
  'PLAY',
  'PAUSE',
  'RESUME',
  'NEXT',
  'PREVIOUS',
  'RESTART',
  'SEEK',
  'VOLUME',
  'SHUFFLE',
  'REPEAT',
  'LIKE',
  'UNLIKE',
  'SEARCH',
  'OPEN_VIEW',
  'GO_BACK',
  'SLEEP_TIMER',
  'DISCOVER',
  'QUEUE',
  'WHATS_NEXT',
  'SIMILAR',
  'UNKNOWN',
] as const;

export type BuddyAIIntent = (typeof BUDDY_AI_INTENTS)[number];

const INTENT_ALLOWLIST = new Set<string>(BUDDY_AI_INTENTS);

const VIEW_ALLOWLIST: Record<
  string,
  'home' | 'library' | 'playlists' | 'liked' | 'recent' | 'discover' | 'settings' | 'player' | 'minimize' | 'lyrics' | 'lyrics3d'
> = {
  home: 'home',
  library: 'library',
  playlists: 'playlists',
  liked: 'liked',
  liked_songs: 'liked',
  recent: 'recent',
  history: 'recent',
  recently_played: 'recent',
  discover: 'discover',
  search: 'discover',
  settings: 'settings',
  preferences: 'settings',
  player: 'player',
  fullscreen: 'player',
  fullscreen_player: 'player',
  now_playing: 'player',
  minimize: 'minimize',
  mini_player: 'minimize',
  lyrics: 'lyrics',
  normal_lyrics: 'lyrics',
  synced_lyrics: 'lyrics',
  '3d_lyrics': 'lyrics3d',
  lyrics3d: 'lyrics3d',
  immersive_lyrics: 'lyrics3d',
  kinetic_lyrics: 'lyrics3d',
  kinetic: 'lyrics3d',
};

const SLEEP_TIMER_ALLOWLIST = new Set(['off', '15', '30', '60', 'end']);

export interface BuddyAIJsonOutput {
  intent: BuddyAIIntent;
  parameters: Record<string, unknown>;
  response: string;
}

export interface BuddyAIValidationContext {
  currentTrack?: { name: string; artist: string } | null;
}

function sanitizeText(value: unknown, maxLen = 140): string {
  if (typeof value !== 'string') return '';
  return cleanSpeechText(value.replace(/[\u0000-\u001F\u007F<>]/g, ' ')).slice(0, maxLen);
}

function sanitizeParams(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    clean[key] = val;
  }
  return clean;
}

/**
 * Extracts and validates the first JSON object returned by the local LLM.
 * Rejects malformed output, invalid intents, or prototype-polluting keys.
 */
export function parseAndValidateBuddyAIJson(rawOutput: string): BuddyAIJsonOutput | null {
  if (typeof rawOutput !== 'string') return null;
  const trimmed = rawOutput
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!trimmed) return null;

  let candidate = trimmed;
  if (!candidate.startsWith('{')) {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start === -1 || end <= start) return null;
    candidate = trimmed.slice(start, end + 1);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  const rawIntent = typeof obj.intent === 'string' ? obj.intent.trim().toUpperCase() : 'UNKNOWN';
  const intent: BuddyAIIntent = INTENT_ALLOWLIST.has(rawIntent) ? (rawIntent as BuddyAIIntent) : 'UNKNOWN';
  const parameters = sanitizeParams(obj.parameters);
  const response = sanitizeText(obj.response, 160);

  return { intent, parameters, response };
}

function buildTrackQuery(params: Record<string, unknown>): string {
  const query = sanitizeText(params.query, 120);
  const song = sanitizeText(params.song ?? params.title ?? params.track, 80);
  const artist = sanitizeText(params.artist, 60);
  if (song && artist) return `${song} ${artist}`.trim();
  if (query && artist && !query.toLowerCase().includes(artist.toLowerCase())) {
    return `${query} ${artist}`.trim();
  }
  return query || song || artist;
}

function clampNumber(val: unknown, min: number, max: number): number | null {
  const n = typeof val === 'number' ? val : typeof val === 'string' ? Number(val) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Converts allowlisted Qwen AI JSON into a safe, strictly typed ValoTune BuddyAction.
 * Never executes arbitrary model-generated fields or unvalidated actions.
 */
export function validateIntentToBuddyAction(
  parsed: BuddyAIJsonOutput,
  context?: BuddyAIValidationContext
): { action: BuddyAction; response: string } {
  const { intent, parameters, response } = parsed;

  switch (intent) {
    case 'PAUSE':
      return { action: { type: 'pause' }, response: response || 'Playback paused.' };

    case 'RESUME':
      return { action: { type: 'resume' }, response: response || 'Resuming playback.' };

    case 'NEXT':
      return { action: { type: 'next' }, response: response || 'Skipping to the next track.' };

    case 'PREVIOUS':
      return { action: { type: 'previous' }, response: response || 'Going back to the previous track.' };

    case 'RESTART':
      return { action: { type: 'restart' }, response: response || 'Restarting the current track.' };

    case 'GO_BACK':
      return { action: { type: 'goBack' }, response: response || 'Going back.' };

    case 'LIKE':
      return { action: { type: 'like', value: true }, response: response || 'Liked current song.' };

    case 'UNLIKE':
      return { action: { type: 'like', value: false }, response: response || 'Removed like.' };

    case 'WHATS_NEXT':
      return { action: { type: 'whatsNext' }, response: response || 'Checking the queue.' };

    case 'SIMILAR':
      return { action: { type: 'similarMusic' }, response: response || 'Finding similar music.' };

    case 'SHUFFLE': {
      const enabled = parameters.enabled ?? parameters.value ?? parameters.state;
      const value = typeof enabled === 'boolean' ? enabled : 'toggle';
      return { action: { type: 'shuffle', value }, response: response || 'Updated shuffle.' };
    }

    case 'REPEAT': {
      const enabled = parameters.enabled ?? parameters.value ?? parameters.state;
      const value = typeof enabled === 'boolean' ? enabled : 'toggle';
      return { action: { type: 'repeat', value }, response: response || 'Updated repeat.' };
    }

    case 'SEEK': {
      if (parameters.target === 'halfway' || parameters.position === 'halfway') {
        return { action: { type: 'seekTo', seconds: 'halfway' }, response: response || 'Jumping halfway.' };
      }
      const exact = clampNumber(parameters.seconds ?? parameters.to, 0, 36000);
      if (exact !== null) {
        return { action: { type: 'seekTo', seconds: exact }, response: response || 'Seeking track.' };
      }
      const delta = clampNumber(parameters.delta ?? parameters.offset, -600, 600);
      if (delta !== null && delta !== 0) {
        return { action: { type: 'seekBy', seconds: delta }, response: response || 'Seeking track.' };
      }
      const dir = typeof parameters.direction === 'string' ? parameters.direction.toLowerCase() : '';
      const step = clampNumber(parameters.amount, 1, 600) ?? 10;
      return {
        action: { type: 'seekBy', seconds: dir === 'back' || dir === 'backward' || dir === 'rewind' ? -step : step },
        response: response || 'Seeking track.',
      };
    }

    case 'VOLUME': {
      if (typeof parameters.muted === 'boolean') {
        return {
          action: { type: 'mute', muted: parameters.muted },
          response: response || (parameters.muted ? 'Audio muted.' : 'Audio unmuted.'),
        };
      }
      const level = clampNumber(parameters.level ?? parameters.value ?? parameters.volume, 0, 100);
      if (level !== null) {
        return { action: { type: 'volumeSet', value: level }, response: response || `Volume set to ${level}%.` };
      }
      const delta = clampNumber(parameters.delta ?? parameters.change, -100, 100);
      if (delta !== null && delta !== 0) {
        return { action: { type: 'volumeDelta', delta }, response: response || 'Adjusting volume.' };
      }
      const dir = typeof parameters.direction === 'string' ? parameters.direction.toLowerCase() : '';
      if (dir === 'down' || dir === 'lower' || dir === 'quieter' || dir === 'decrease') {
        return { action: { type: 'volumeDelta', delta: -10 }, response: response || 'Turning volume down.' };
      }
      if (dir === 'up' || dir === 'higher' || dir === 'louder' || dir === 'increase') {
        return { action: { type: 'volumeDelta', delta: 10 }, response: response || 'Turning volume up.' };
      }
      return { action: { type: 'unknown', response: response || 'Specify a volume level or up/down.' }, response };
    }

    case 'OPEN_VIEW': {
      const rawView = String(parameters.view ?? parameters.target ?? parameters.screen ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_');
      const mapped = VIEW_ALLOWLIST[rawView];
      if (!mapped) {
        return {
          action: { type: 'unknown', response: 'Which screen would you like to open?' },
          response: 'Which screen would you like to open?',
        };
      }
      return { action: { type: 'navigate', target: mapped }, response: response || `Opening ${mapped}.` };
    }

    case 'SLEEP_TIMER': {
      const rawTimer = String(parameters.duration ?? parameters.minutes ?? parameters.value ?? '').trim().toLowerCase();
      if (SLEEP_TIMER_ALLOWLIST.has(rawTimer)) {
        return {
          action: { type: 'sleepTimer', value: rawTimer as 'off' | '15' | '30' | '60' | 'end' },
          response: response || 'Sleep timer updated.',
        };
      }
      const mins = clampNumber(rawTimer, 1, 240);
      if (mins !== null) {
        const bucket = mins <= 20 ? '15' : mins <= 45 ? '30' : '60';
        return {
          action: { type: 'sleepTimer', value: bucket },
          response: response || `Sleep timer set to ${bucket} minutes.`,
        };
      }
      return { action: { type: 'unknown', response: 'Try 15, 30, 60 minutes, or end of song.' }, response: '' };
    }

    case 'QUEUE': {
      const q = buildTrackQuery(parameters);
      if (!q) {
        return { action: { type: 'unknown', response: 'Which song should I add to your queue?' }, response: '' };
      }
      return { action: { type: 'searchPlay', query: q, mode: 'queue' }, response: response || `Queuing ${q}.` };
    }

    case 'SEARCH': {
      const q = buildTrackQuery(parameters);
      if (!q) {
        return { action: { type: 'navigate', target: 'discover' }, response: response || 'Opening Discover search.' };
      }
      return { action: { type: 'discoverSearch', query: q }, response: response || `Searching for ${q}.` };
    }

    case 'DISCOVER': {
      if (parameters.similar === true) {
        return { action: { type: 'similarMusic' }, response: response || 'Finding songs like this.' };
      }
      const q = buildTrackQuery(parameters) || sanitizeText(parameters.mood, 80);
      if (!q) {
        return {
          action: context?.currentTrack ? { type: 'similarMusic' } : { type: 'navigate', target: 'discover' },
          response: response || 'Opening music discovery.',
        };
      }
      if (parameters.mode === 'browse') {
        return { action: { type: 'discoverSearch', query: q }, response: response || `Exploring ${q}.` };
      }
      return { action: { type: 'searchPlay', query: q, mode: 'play' }, response: response || `Playing ${q}.` };
    }

    case 'PLAY': {
      const q = buildTrackQuery(parameters);
      if (!q) {
        return { action: { type: 'resume' }, response: response || 'Resuming playback.' };
      }
      return { action: { type: 'searchPlay', query: q, mode: 'play' }, response: response || `Playing ${q}.` };
    }

    case 'UNKNOWN':
    default:
      return {
        action: { type: 'unknown', response: response || "I didn't quite catch that command." },
        response: response || "I didn't quite catch that command.",
      };
  }
}
