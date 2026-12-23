import {
  cleanSpeechText,
  parseMultiSongRequest,
  type BuddyAction,
  type BuddyNavTarget,
} from '../../utils/buddyCommands';

export const BUDDY_AI_INTENTS = [
  'PLAY',
  'PLAY_MULTI',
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
  'CLEAR_QUEUE',
  'REMOVE_FROM_QUEUE',
  'PLAYLIST',
  'BUILD_PLAYLIST',
  'PLAY_COLLECTION',
  'SET_SETTING',
  'SEQUENCE',
  'CONFIRM',
  'INSPECT',
  'CHAT',
  'WHATS_NEXT',
  'SIMILAR',
  'UNKNOWN',
] as const;

export type BuddyAIIntent = (typeof BUDDY_AI_INTENTS)[number];

const INTENT_ALLOWLIST = new Set<string>(BUDDY_AI_INTENTS);

const VIEW_ALLOWLIST: Record<string, BuddyNavTarget> = {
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
  settings_appearance: 'settings_appearance',
  appearance_settings: 'settings_appearance',
  settings_player: 'settings_player',
  player_settings: 'settings_player',
  settings_playback: 'settings_playback',
  playback_settings: 'settings_playback',
  settings_lyrics: 'settings_lyrics',
  lyrics_settings: 'settings_lyrics',
  settings_home: 'settings_home',
  home_settings: 'settings_home',
  settings_accessibility: 'settings_accessibility',
  accessibility_settings: 'settings_accessibility',
  settings_privacy: 'settings_privacy',
  privacy_settings: 'settings_privacy',
  settings_assistant: 'settings_assistant',
  assistant_settings: 'settings_assistant',
  settings_backup: 'settings_backup',
  backup_settings: 'settings_backup',
  settings_about: 'settings_about',
  about_settings: 'settings_about',
  app: 'app',
  downloads: 'app',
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
  threed_lyrics: 'lyrics3d',
  lyrics3d: 'lyrics3d',
  immersive_lyrics: 'lyrics3d',
  kinetic_lyrics: 'lyrics3d',
  kinetic: 'lyrics3d',
};

const SLEEP_TIMER_ALLOWLIST = new Set(['off', '15', '30', '60', 'end']);
const KL3D_PRESETS = new Set(['cinematic', 'neon', 'minimal', 'calm', 'club']);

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

function sanitizeReplyText(value: unknown, maxLen = 280): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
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
  const response = sanitizeReplyText(obj.response, 280);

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

    case 'CLEAR_QUEUE':
      return { action: { type: 'clearQueue' }, response: response || 'Cleared upcoming queue.' };

    case 'REMOVE_FROM_QUEUE': {
      const idx = clampNumber(parameters.index ?? parameters.position ?? parameters.track, 1, 200);
      if (idx === null) {
        return { action: { type: 'unknown', response: 'Which track number should I remove from the queue?' }, response: '' };
      }
      return { action: { type: 'removeQueueIndex', index: idx }, response: response || `Removing track #${idx} from queue.` };
    }

    case 'CHAT': {
      const msg = sanitizeReplyText(parameters.message ?? parameters.reply ?? parameters.answer, 280) || response;
      if (!msg) {
        return { action: { type: 'chat', message: 'Hi! I’m Valo. Ask me to play music, search Discover, manage playlists or your queue, or switch views.' }, response: '' };
      }
      return { action: { type: 'chat', message: msg }, response: msg };
    }

    case 'INSPECT': {
      const rawTarget = String(parameters.target ?? parameters.scope ?? 'all').trim().toLowerCase().replace(/[\s-]+/g, '_');
      const allowedTargets = new Set(['all', 'queue', 'playlists', 'liked', 'recent', 'now_playing', 'settings', 'model']);
      const target = (allowedTargets.has(rawTarget) ? rawTarget : 'all') as
        | 'all'
        | 'queue'
        | 'playlists'
        | 'liked'
        | 'recent'
        | 'now_playing'
        | 'settings'
        | 'model';
      return { action: { type: 'inspectState', target }, response: response || `Inspecting ${target.replace('_', ' ')}.` };
    }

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
        .replace(/[\s-]+/g, '_');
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

    case 'PLAY_MULTI': {
      const tracks: Array<{ query: string; label: string }> = [];
      if (Array.isArray(parameters.tracks)) {
        for (const item of parameters.tracks.slice(0, 12)) {
          if (typeof item === 'string') {
            const clean = sanitizeText(item, 90);
            if (clean) tracks.push({ query: clean, label: clean });
          } else if (item && typeof item === 'object' && !Array.isArray(item)) {
            const rec = item as Record<string, unknown>;
            const song = sanitizeText(rec.song ?? rec.title ?? rec.query, 70);
            const artist = sanitizeText(rec.artist, 50);
            const query = song && artist ? `${song} ${artist}` : song;
            const label = song && artist ? `${song} · ${artist}` : song;
            if (query) tracks.push({ query, label });
          }
        }
      } else if (typeof parameters.raw === 'string') {
        tracks.push(...parseMultiSongRequest(parameters.raw, { currentArtist: context?.currentTrack?.artist }));
      }
      if (!tracks.length) {
        return { action: { type: 'unknown', response: 'Which songs should I line up?' }, response: '' };
      }
      const mode = parameters.mode === 'queue' ? 'queue' : 'play';
      return {
        action: { type: 'playMulti', tracks, mode },
        response: response || `Lining up ${tracks.length} tracks.`,
      };
    }

    case 'PLAYLIST': {
      const opRaw = String(parameters.operation ?? 'play').toLowerCase();
      const name = sanitizeText(parameters.name ?? parameters.playlist, 48);
      if (!name) {
        return { action: { type: 'navigate', target: 'playlists' }, response: response || 'Opening playlists.' };
      }
      const operation: 'create' | 'addCurrent' | 'play' =
        opRaw === 'create' ? 'create' : opRaw === 'add' || opRaw === 'addcurrent' ? 'addCurrent' : 'play';
      return { action: { type: 'playlist', operation, name }, response: response || `Updating playlist ${name}.` };
    }

    case 'BUILD_PLAYLIST': {
      const name = sanitizeText(parameters.name ?? parameters.playlist ?? parameters.mood ?? 'Mix', 48) || 'Valo Mix';
      const query = sanitizeText(parameters.query ?? parameters.mood ?? parameters.topic ?? name, 90);
      const count = clampNumber(parameters.count ?? parameters.limit ?? 5, 1, 12) ?? 5;
      const playAfter = parameters.play === true || parameters.playAfter === true;
      if (!query) {
        return { action: { type: 'unknown', response: 'What kind of songs should I put in that playlist?' }, response: '' };
      }
      return {
        action: { type: 'playlistBuild', name, query, count, playAfter, openPlaylist: true },
        response: response || `Building playlist “${name}” with ${count} tracks.`,
      };
    }

    case 'PLAY_COLLECTION': {
      const col = String(parameters.collection ?? 'liked').toLowerCase();
      const collection = col === 'recent' || col === 'history' ? 'recent' : 'liked';
      return { action: { type: 'playCollection', collection }, response: response || `Playing ${collection} songs.` };
    }

    case 'SET_SETTING': {
      const setting = String(parameters.setting ?? parameters.key ?? '').toLowerCase();
      const val = parameters.value;
      if (setting === 'theme' && ['dark', 'light', 'system'].includes(String(val))) {
        return { action: { type: 'theme', value: val as 'dark' | 'light' | 'system' }, response: response || `Theme set to ${val}.` };
      }
      if (setting === 'amoled' && typeof val === 'boolean') {
        return { action: { type: 'amoled', value: val }, response: response || `AMOLED ${val ? 'enabled' : 'disabled'}.` };
      }
      if (setting === 'highcontrast' && typeof val === 'boolean') {
        return { action: { type: 'highContrast', value: val }, response: response || 'Updated high contrast.' };
      }
      if (setting === 'reducemotion' && typeof val === 'boolean') {
        return { action: { type: 'reduceMotion', value: val }, response: response || 'Updated animations.' };
      }
      if (setting === 'autoplay' && typeof val === 'boolean') {
        return { action: { type: 'autoplay', value: val }, response: response || 'Updated autoplay.' };
      }
      if (setting === 'accent' && /^#[0-9a-f]{6}$/i.test(String(val))) {
        return { action: { type: 'accent', color: String(val) }, response: response || 'Updated accent colour.' };
      }
      if (setting === 'kl3dpreset' && KL3D_PRESETS.has(String(val))) {
        return {
          action: { type: 'kl3dPreset', presetId: String(val) as 'cinematic' | 'neon' | 'minimal' | 'calm' | 'club' },
          response: response || `Switched 3D lyrics preset to ${val}.`,
        };
      }
      return { action: { type: 'unknown', response: response || 'That setting change isn’t supported.' }, response };
    }

    case 'SEQUENCE': {
      const rawSteps = Array.isArray(parameters.steps) ? parameters.steps.slice(0, 6) : [];
      const steps: BuddyAction[] = [];
      for (const step of rawSteps) {
        if (!step || typeof step !== 'object' || Array.isArray(step)) continue;
        const stepObj = step as Record<string, unknown>;
        const subIntentRaw = typeof stepObj.intent === 'string' ? stepObj.intent.trim().toUpperCase() : '';
        if (!INTENT_ALLOWLIST.has(subIntentRaw) || subIntentRaw === 'SEQUENCE' || subIntentRaw === 'CONFIRM') continue;
        const validated = validateIntentToBuddyAction(
          {
            intent: subIntentRaw as BuddyAIIntent,
            parameters: sanitizeParams(stepObj.parameters),
            response: '',
          },
          context
        );
        if (validated.action.type !== 'unknown' && validated.action.type !== 'empty') {
          steps.push(validated.action);
        }
      }
      if (steps.length < 2) {
        return { action: { type: 'unknown', response: response || 'Could not validate multi-step command.' }, response };
      }
      return { action: { type: 'sequence', steps }, response: response || `Running ${steps.length} actions.` };
    }

    case 'CONFIRM': {
      const question = sanitizeReplyText(parameters.question, 180) || response || 'Would you like me to proceed?';
      const suggestedQuery = sanitizeText(parameters.suggestedQuery, 90);
      return {
        action: {
          type: 'confirm',
          question,
          suggestion: suggestedQuery
            ? { label: `Play “${suggestedQuery}”`, action: { type: 'searchPlay', query: suggestedQuery, mode: 'play' } }
            : undefined,
        },
        response: question,
      };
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
      const count = clampNumber(parameters.count ?? parameters.limit, 1, 10);
      const modeRaw = String(parameters.mode ?? '').toLowerCase();
      const openDiscover = parameters.openDiscover === true || parameters.open_ui === true;
      if (count && count >= 1) {
        const pickMode = modeRaw === 'browse' ? 'browse' : modeRaw === 'play' ? 'play' : 'queue';
        return {
          action: { type: 'discoverPick', query: q, count, mode: pickMode, openDiscover },
          response: response || `Searching Discover for ${count} “${q}” tracks.`,
        };
      }
      if (modeRaw === 'queue') {
        return { action: { type: 'searchPlay', query: q, mode: 'queue' }, response: response || `Queuing ${q}.` };
      }
      if (modeRaw === 'browse' || openDiscover) {
        return { action: { type: 'discoverSearch', query: q }, response: response || `Exploring ${q} in Discover.` };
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
