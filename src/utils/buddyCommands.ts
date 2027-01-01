/**
 * Shared command primitives used by Valo's structured intent validator.
 *
 * Kept dependency-free so the assistant intent layer can be compiled in both
 * browser and server-side build environments.
 */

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

/**
 * Action payloads are intentionally extensible: the intent validator owns
 * runtime validation and the playback layer owns execution.
 */
export type BuddyAction = {
  type: string;
  [key: string]: unknown;
};

export function cleanSpeechText(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ParseMultiSongOptions {
  currentArtist?: string;
}

export interface ParsedMultiSong {
  query: string;
  label: string;
}

/**
 * Split natural-language multi-track requests into individual searchable
 * tracks. Separators are deliberately conservative to avoid splitting song
 * titles containing words such as "and".
 */
export function parseMultiSongRequest(
  raw: string,
  options: ParseMultiSongOptions = {}
): ParsedMultiSong[] {
  const input = cleanSpeechText(raw);
  if (!input) return [];

  const withoutLeadIn = input.replace(
    /^(?:please\s+)?(?:play|queue|add|put\s+on|line\s+up)\s+/i,
    ''
  );

  const pieces = withoutLeadIn
    .split(/\s*(?:,|;|\n|\s+then\s+|\s+and\s+then\s+|\s*&\s*)\s*/i)
    .map((part) => cleanSpeechText(part).replace(/^(?:and|then)\s+/i, '').trim())
    .filter(Boolean);

  const currentArtist = cleanSpeechText(options.currentArtist ?? '');
  const unique = new Set<string>();
  const tracks: ParsedMultiSong[] = [];

  for (const piece of pieces) {
    const normalized = piece.toLocaleLowerCase();
    if (!normalized || unique.has(normalized)) continue;
    unique.add(normalized);

    const query =
      currentArtist && !piece.toLocaleLowerCase().includes(currentArtist.toLocaleLowerCase())
        ? `${piece} ${currentArtist}`
        : piece;

    tracks.push({ query, label: piece });
    if (tracks.length >= 12) break;
  }

  return tracks;
}
