import type { Artist, Section, Song } from '../types';

export type DiscoverFilter = 'all' | 'songs' | 'artists';

export interface GenreTile {
  label: string;
  query: string;
  subtitle: string;
  toneIndex: number;
}

export const DISCOVER_GENRES: GenreTile[] = [
  { label: 'Pop', query: 'Pop hits songs', subtitle: 'Chart anthems', toneIndex: 0 },
  { label: 'Hip hop', query: 'Hip hop rap songs', subtitle: '808s & flow', toneIndex: 1 },
  { label: 'Lofi', query: 'Chill lofi beats', subtitle: 'Warm study', toneIndex: 2 },
  { label: 'Rock', query: 'Rock anthems songs', subtitle: 'Guitars & drive', toneIndex: 3 },
  { label: 'Bollywood', query: 'Bollywood Hindi hits', subtitle: 'Hindi cinema', toneIndex: 4 },
  { label: 'Tamil hits', query: 'Tamil melody vibe songs', subtitle: 'Kollywood vibe', toneIndex: 5 },
  { label: 'Electronic', query: 'Electronic house dance songs', subtitle: 'Club pulse', toneIndex: 0 },
  { label: 'Jazz', query: 'Modern smooth jazz songs', subtitle: 'Late night brass', toneIndex: 1 },
  { label: 'Classical', query: 'Modern piano classical music', subtitle: 'Strings & keys', toneIndex: 2 },
  { label: 'K-pop', query: 'K-pop popular songs', subtitle: 'Seoul spotlight', toneIndex: 3 },
  { label: 'Indie', query: 'Indie alternative pop songs', subtitle: 'Fresh finds', toneIndex: 4 },
  { label: 'Romance', query: 'Acoustic romantic love songs', subtitle: 'Slow warmth', toneIndex: 5 },
];

export function addRecentSearchTerm(list: readonly string[], rawTerm: string, max = 8): string[] {
  const clean = rawTerm.trim();
  if (!clean) return [...list];
  const lower = clean.toLowerCase();
  return [clean, ...list.filter(item => item.trim().toLowerCase() !== lower)].slice(0, max);
}

export function removeRecentSearchTerm(list: readonly string[], target: string): string[] {
  const lower = target.trim().toLowerCase();
  return list.filter(item => item.trim().toLowerCase() !== lower);
}

export function pickTrendingFromHomePayload(payload: unknown, limit = 8): Song[] {
  const rawSections: Section[] = Array.isArray(payload)
    ? (payload as Section[])
    : Array.isArray((payload as { sections?: Section[] } | null)?.sections)
      ? ((payload as { sections: Section[] }).sections)
      : [];

  const out: Song[] = [];
  const seen = new Set<string>();
  const queues = rawSections.map(section => (section.songs || []).filter(s => s?.videoId && s.thumb));
  const cursors = queues.map(() => 0);

  while (out.length < limit) {
    let progressed = false;
    for (let i = 0; i < queues.length && out.length < limit; i += 1) {
      const q = queues[i];
      while (cursors[i] < q.length) {
        const candidate = q[cursors[i]++];
        if (!seen.has(candidate.videoId)) {
          seen.add(candidate.videoId);
          out.push(candidate);
          progressed = true;
          break;
        }
      }
    }
    if (!progressed) break;
  }

  return out;
}

export interface PartitionedDiscoverResults {
  topMatch: Song | null;
  topSongs: Song[];
  moreSongs: Song[];
  topArtists: Artist[];
}

export function partitionAllResults(
  songs: readonly Song[],
  artists: readonly Artist[]
): PartitionedDiscoverResults {
  const cleanSongs = songs.filter(s => Boolean(s?.videoId));
  const cleanArtists = artists.filter(a => Boolean(a?.name));
  return {
    topMatch: cleanSongs[0] ?? null,
    topSongs: cleanSongs.slice(1, 5),
    moreSongs: cleanSongs.slice(5),
    topArtists: cleanArtists.slice(0, 6),
  };
}
