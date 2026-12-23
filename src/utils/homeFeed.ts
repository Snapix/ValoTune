import type { Section, Song } from '../types';

export const SEEN_IDS_KEY = 'vt:seenIds';
export const LAST_SEEDS_KEY = 'vt:lastSeeds';
export const MAX_SEEN_IDS = 100;
export const SHELF_DISPLAY_COUNT = 12;
export const MIN_SHELF_FALLBACK = 6;
export const PERSONALIZED_RATIO = 0.7;

export type TimeBucket = 'morning' | 'afternoon' | 'evening' | 'lateNight';

export interface DiscoverySeed {
  id: string;
  title: string;
  query: string;
  group: 'time' | 'genre' | 'language' | 'mood';
  timeBucket?: TimeBucket;
}

/**
 * 32 diverse discovery seeds grouped by time-of-day, genre, language, and mood.
 */
export const DISCOVERY_SEED_POOL: DiscoverySeed[] = [
  // Time-of-day (8)
  { id: 'time-morning-fresh', title: 'Morning boost', query: 'upbeat morning acoustic indie songs', group: 'time', timeBucket: 'morning' },
  { id: 'time-morning-coffee', title: 'Coffee & calm', query: 'soft morning coffee jazz indie songs', group: 'time', timeBucket: 'morning' },
  { id: 'time-afternoon-focus', title: 'Afternoon flow', query: 'chill instrumental focus beats study music', group: 'time', timeBucket: 'afternoon' },
  { id: 'time-afternoon-pop', title: 'Daylight grooves', query: 'feel good pop funk grooves playlist', group: 'time', timeBucket: 'afternoon' },
  { id: 'time-evening-unwind', title: 'Golden hour', query: 'sunset chill indie dream pop songs', group: 'time', timeBucket: 'evening' },
  { id: 'time-evening-rnb', title: 'Evening R&B', query: 'smooth modern rnb soul evening tracks', group: 'time', timeBucket: 'evening' },
  { id: 'time-late-drive', title: 'Late night drive', query: 'late night drive synthwave chill songs', group: 'time', timeBucket: 'lateNight' },
  { id: 'time-late-lofi', title: 'Midnight lofi', query: 'midnight lofi chillhop ambient beats', group: 'time', timeBucket: 'lateNight' },

  // Genres (12)
  { id: 'genre-indie-pop', title: 'Indie discoveries', query: 'best new indie pop alternative songs', group: 'genre' },
  { id: 'genre-hiphop', title: 'Hip hop pulse', query: 'trending hip hop rap tracks 2025 2026', group: 'genre' },
  { id: 'genre-alt-rock', title: 'Alt rock energy', query: 'modern alternative indie rock anthems', group: 'genre' },
  { id: 'genre-electronic', title: 'Electronic waves', query: 'melodic house electronic chill dance songs', group: 'genre' },
  { id: 'genre-jazz', title: 'Modern jazz', query: 'smooth modern jazz neo soul instrumentals', group: 'genre' },
  { id: 'genre-acoustic', title: 'Stripped acoustic', query: 'acoustic singer songwriter ballad gems', group: 'genre' },
  { id: 'genre-synth', title: 'Retro synth', query: 'retrowave synthpop 80s inspired modern songs', group: 'genre' },
  { id: 'genre-afro', title: 'Afrobeats heat', query: 'popular afrobeats amapiano hits', group: 'genre' },
  { id: 'genre-soul', title: 'Velvet soul', query: 'warm neo soul contemporary rnb hits', group: 'genre' },
  { id: 'genre-classical', title: 'Neo classical', query: 'modern piano cinematic neoclassical music', group: 'genre' },
  { id: 'genre-dnb', title: 'Liquid rhythms', query: 'liquid drum and bass chill electronic', group: 'genre' },
  { id: 'genre-funk', title: 'Funk & disco', query: 'nu disco modern funk groove songs', group: 'genre' },

  // Languages / regions (8)
  { id: 'lang-bollywood', title: 'Bollywood fresh', query: 'latest hit Bollywood Hindi songs', group: 'language' },
  { id: 'lang-tamil', title: 'Tamil hits', query: 'trending Tamil melody vibe songs', group: 'language' },
  { id: 'lang-kpop', title: 'K-pop spotlight', query: 'popular K-pop new releases hits', group: 'language' },
  { id: 'lang-latin', title: 'Latin rhythm', query: 'trending Latin pop reggaeton songs', group: 'language' },
  { id: 'lang-jpop', title: 'City pop & J-pop', query: 'japanese city pop chill jpop hits', group: 'language' },
  { id: 'lang-punjabi', title: 'Punjabi beats', query: 'popular Punjabi chill upbeat songs', group: 'language' },
  { id: 'lang-malayalam', title: 'Malayalam melodies', query: 'soothing Malayalam indie melody songs', group: 'language' },
  { id: 'lang-telugu', title: 'Telugu picks', query: 'latest popular Telugu melody mass songs', group: 'language' },

  // Moods / themes (4)
  { id: 'mood-workout', title: 'High energy', query: 'high energy workout gym motivation songs', group: 'mood' },
  { id: 'mood-rainy', title: 'Rainy day', query: 'cozy rainy day mellow indie songs', group: 'mood' },
  { id: 'mood-throwback', title: '2000s throwbacks', query: 'classic 2000s 2010s pop rock throwbacks', group: 'mood' },
  { id: 'mood-global', title: 'Global rising', query: 'viral global emerging artists songs 2026', group: 'mood' },
];

export function getTimeBucket(hour: number): TimeBucket {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'lateNight';
}

/** Fisher-Yates shuffle returning a new array (deterministic when rng is injected). */
export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function readStringList(storageKey: string, maxItems?: number): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean = parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
    return typeof maxItems === 'number' ? clean.slice(-maxItems) : clean;
  } catch {
    return [];
  }
}

export function writeStringList(storageKey: string, items: readonly string[], maxItems?: number): string[] {
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const value = item.trim();
    if (!value) continue;
    // Keep the most recent position when re-appending an existing ID.
    if (seen.has(value)) {
      const idx = deduped.indexOf(value);
      if (idx !== -1) deduped.splice(idx, 1);
    }
    seen.add(value);
    deduped.push(value);
  }
  const trimmed = typeof maxItems === 'number' && deduped.length > maxItems ? deduped.slice(-maxItems) : deduped;
  try {
    localStorage.setItem(storageKey, JSON.stringify(trimmed));
  } catch {
    // Storage may be full or disabled; ignore gracefully.
  }
  return trimmed;
}

export function appendSeenIds(existing: readonly string[], displayed: readonly string[], max = MAX_SEEN_IDS): string[] {
  const list = [...existing];
  const present = new Set(list);
  for (const id of displayed) {
    const clean = id.trim();
    if (!clean) continue;
    if (present.has(clean)) {
      const idx = list.indexOf(clean);
      if (idx !== -1) list.splice(idx, 1);
    }
    present.add(clean);
    list.push(clean);
  }
  return list.length > max ? list.slice(-max) : list;
}

/** Drop the oldest 50% of seen IDs (rounded up so even length 1 clears). */
export function dropOldestHalf(seenIds: readonly string[]): string[] {
  if (!seenIds.length) return [];
  const dropCount = Math.ceil(seenIds.length / 2);
  return seenIds.slice(dropCount);
}

/**
 * Randomly pick `count` discovery seeds (3-4) NOT in `lastSeeds`.
 * Prefers including 1 matching time-of-day seed plus diverse genre/language/mood seeds.
 */
export function pickDiscoverySeeds(
  lastSeeds: readonly string[],
  options: { count?: number; hour?: number; rng?: () => number } = {}
): DiscoverySeed[] {
  const count = Math.max(1, Math.min(options.count ?? 4, DISCOVERY_SEED_POOL.length));
  const rng = options.rng ?? Math.random;
  const bucket = getTimeBucket(options.hour ?? new Date().getHours());
  const blocked = new Set(lastSeeds.map(s => s.trim().toLowerCase()).filter(Boolean));

  const eligible = DISCOVERY_SEED_POOL.filter(seed => !blocked.has(seed.query.toLowerCase()));
  const pool = eligible.length >= count ? eligible : DISCOVERY_SEED_POOL;

  const picked: DiscoverySeed[] = [];
  const usedIds = new Set<string>();
  const usedGroups = new Set<string>();

  // 1) Try one matching time-of-day seed not used last refresh.
  const timeMatches = shuffle(
    pool.filter(s => s.group === 'time' && s.timeBucket === bucket),
    rng
  );
  if (timeMatches.length > 0 && picked.length < count) {
    picked.push(timeMatches[0]);
    usedIds.add(timeMatches[0].id);
    usedGroups.add('time');
  }

  // 2) Fill remaining slots preferring distinct groups (genre, language, mood).
  const nonTime = shuffle(
    pool.filter(s => s.group !== 'time' && !usedIds.has(s.id)),
    rng
  );
  for (const seed of nonTime) {
    if (picked.length >= count) break;
    if (!usedGroups.has(seed.group)) {
      picked.push(seed);
      usedIds.add(seed.id);
      usedGroups.add(seed.group);
    }
  }

  // 3) Fill any leftover slots from remaining non-time seeds, then any remaining eligible seeds.
  const leftovers = shuffle(
    pool.filter(s => !usedIds.has(s.id)),
    rng
  );
  for (const seed of leftovers) {
    if (picked.length >= count) break;
    picked.push(seed);
    usedIds.add(seed.id);
  }

  return shuffle(picked, rng);
}

/**
 * Score artists and songs from liked & recently played history, then randomly
 * pick a subset of top-scored artists/tracks to seed related recommendations.
 */
export function pickPersonalizationSeeds(
  liked: readonly Song[],
  recent: readonly Song[],
  lastSeeds: readonly string[],
  options: { maxSeeds?: number; rng?: () => number } = {}
): string[] {
  const maxSeeds = options.maxSeeds ?? 2;
  const rng = options.rng ?? Math.random;
  if (!liked.length && !recent.length) return [];

  const artistScores = new Map<string, { label: string; score: number }>();
  const bumpArtist = (rawArtist: string, weight: number) => {
    const clean = (rawArtist || '').trim();
    if (!clean) return;
    // Skip generic placeholders.
    const key = clean.toLowerCase();
    if (key === 'unknown artist' || key === 'various artists') return;
    const prev = artistScores.get(key);
    if (prev) {
      prev.score += weight;
    } else {
      artistScores.set(key, { label: clean, score: weight });
    }
  };

  liked.forEach(song => bumpArtist(song.artist, 3));
  recent.forEach((song, idx) => bumpArtist(song.artist, idx < 5 ? 2 : 1));

  // Add top song titles as secondary diversity when the user has few distinct artists.
  const candidates: { label: string; score: number }[] = [...artistScores.values()];
  if (candidates.length < 4) {
    const seenTracks = new Set<string>();
    for (const song of [...liked.slice(0, 6), ...recent.slice(0, 6)]) {
      const name = (song.name || '').trim();
      const artist = (song.artist || '').trim();
      if (!name || seenTracks.has(song.videoId)) continue;
      seenTracks.add(song.videoId);
      candidates.push({ label: artist ? `${name} ${artist}` : name, score: 1.5 });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const topPool = candidates.slice(0, Math.min(8, candidates.length));
  const blocked = new Set(lastSeeds.map(s => s.trim().toLowerCase()));
  const freshTop = topPool.filter(item => !blocked.has(`songs similar to ${item.label.toLowerCase()}`));
  const pickFrom = freshTop.length >= 1 ? freshTop : topPool;

  return shuffle(pickFrom, rng)
    .slice(0, maxSeeds)
    .map(item => item.label);
}

/**
 * Filter a pool of songs against `seenIds` (and already-placed IDs).
 * Deduplicates by `videoId` and drops songs without thumbnails so cards stay crisp.
 */
function pickUnseen(
  pool: readonly Song[],
  count: number,
  blocked: Set<string>,
  placed: Set<string>
): Song[] {
  const out: Song[] = [];
  for (const song of pool) {
    if (out.length >= count) break;
    if (!song?.videoId || !song.thumb) continue;
    if (blocked.has(song.videoId) || placed.has(song.videoId)) continue;
    placed.add(song.videoId);
    out.push(song);
  }
  return out;
}

export interface AssembledFeedResult {
  sections: Section[];
  nextSeenIds: string[];
  displayedIds: string[];
  didTrimSeen: boolean;
}

/**
 * Assemble Home shelves applying:
 *  - No repeated tracks across shelves on the same render.
 *  - Rolling `seenIds` exclusion; if any shelf runs short, drops the oldest 50% of `seenIds` and backfills.
 *  - Returning users: mixes 70% personalized related tracks + 30% fresh discovery tracks per shelf.
 *  - Brand-new users: 100% fresh discovery tracks shuffled per shelf.
 */
export function assembleFreshHomeFeed(params: {
  discoverySections: readonly Section[];
  personalizedPool: readonly Song[];
  seenIds: readonly string[];
  displayCount?: number;
  isReturningUser: boolean;
  rng?: () => number;
}): AssembledFeedResult {
  const rng = params.rng ?? Math.random;
  const displayCount = params.displayCount ?? SHELF_DISPLAY_COUNT;
  const usePersonalMix = params.isReturningUser && params.personalizedPool.length > 0;

  let activeSeen = [...params.seenIds];
  let blocked = new Set(activeSeen);
  let didTrimSeen = false;

  const personalShuffled = shuffle(
    params.personalizedPool.filter(s => s?.videoId && s.thumb),
    rng
  );
  const discoveryAllShuffled = shuffle(
    params.discoverySections.flatMap(sec => sec.songs).filter(s => s?.videoId && s.thumb),
    rng
  );

  const usedGlobal = new Set<string>();
  const targetPersonal = usePersonalMix ? Math.round(displayCount * PERSONALIZED_RATIO) : 0;
  const targetDiscovery = displayCount - targetPersonal;

  const sections: Section[] = params.discoverySections.map(section => {
    const shelfDiscovery = shuffle(section.songs.filter(s => s?.videoId && s.thumb), rng);
    const placed = new Set<string>(usedGlobal);
    let chosen: Song[] = [];

    const fillFromPools = (targetBlocked: Set<string>, allowCrossReuse: boolean) => {
      const localPlaced = allowCrossReuse ? new Set<string>(chosen.map(s => s.videoId)) : placed;

      if (usePersonalMix) {
        const needPersonal = Math.max(0, targetPersonal - chosen.length);
        if (needPersonal > 0) {
          chosen = chosen.concat(pickUnseen(personalShuffled, needPersonal, targetBlocked, localPlaced));
        }
        const needDiscovery = Math.max(0, displayCount - chosen.length);
        if (needDiscovery > 0) {
          // Prefer this shelf's own discovery candidates first, then general discovery pool.
          const fromShelf = pickUnseen(shelfDiscovery, Math.min(targetDiscovery, needDiscovery), targetBlocked, localPlaced);
          chosen = chosen.concat(fromShelf);
          const stillNeed = Math.max(0, displayCount - chosen.length);
          if (stillNeed > 0) {
            chosen = chosen.concat(pickUnseen(discoveryAllShuffled, stillNeed, targetBlocked, localPlaced));
          }
          // If discovery pool is short, backfill remaining slots from personalized pool.
          const leftover = Math.max(0, displayCount - chosen.length);
          if (leftover > 0) {
            chosen = chosen.concat(pickUnseen(personalShuffled, leftover, targetBlocked, localPlaced));
          }
        }
      } else {
        const need = Math.max(0, displayCount - chosen.length);
        if (need > 0) {
          chosen = chosen.concat(pickUnseen(shelfDiscovery, need, targetBlocked, localPlaced));
        }
      }
    };

    fillFromPools(blocked, false);

    // If a shelf doesn't have enough unseen tracks left, drop oldest 50% of seenIds once and backfill.
    const desiredMin = Math.min(displayCount, shelfDiscovery.length + (usePersonalMix ? personalShuffled.length : 0));
    if (chosen.length < Math.min(MIN_SHELF_FALLBACK, desiredMin) && activeSeen.length > 0) {
      activeSeen = dropOldestHalf(activeSeen);
      blocked = new Set(activeSeen);
      didTrimSeen = true;
      fillFromPools(blocked, false);
    }

    // Final safety backfill (ignore seenIds completely if candidate pool is still below minimum).
    if (chosen.length < Math.min(displayCount, Math.max(MIN_SHELF_FALLBACK, 3))) {
      fillFromPools(new Set<string>(), false);
    }
    if (chosen.length < Math.min(3, shelfDiscovery.length + personalShuffled.length)) {
      fillFromPools(new Set<string>(), true);
    }

    // Shuffle final shelf order so returning-user 70/30 mix blends seamlessly.
    const finalSongs = shuffle(chosen, rng).slice(0, displayCount);
    finalSongs.forEach(s => usedGlobal.add(s.videoId));

    return { title: section.title, songs: finalSongs };
  });

  const displayedIds = Array.from(new Set(sections.flatMap(sec => sec.songs.map(s => s.videoId))));
  const nextSeenIds = appendSeenIds(activeSeen, displayedIds, MAX_SEEN_IDS);

  return { sections, nextSeenIds, displayedIds, didTrimSeen };
}
