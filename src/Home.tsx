import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AccordionGallery from './components/AccordionGallery';
import DepthCarousel from './components/DepthCarousel';
import PosterImage from './components/PosterImage';
import ArtworkLoader from './components/ArtworkLoader';
import { api, hiRes, type ViewProps } from './shared';
import type { Section, Song } from './types';
import {
  LAST_SEEDS_KEY,
  MAX_SEEN_IDS,
  SEEN_IDS_KEY,
  SHELF_DISPLAY_COUNT,
  assembleFreshHomeFeed,
  pickDiscoverySeeds,
  pickPersonalizationSeeds,
  readStringList,
  writeStringList,
} from './utils/homeFeed';

const GENRES = ['Pop', 'Hip hop', 'Lofi', 'Rock', 'Bollywood', 'Tamil hits', 'Electronic', 'Jazz', 'Classical', 'K-pop', 'Indie', 'Romance'];
type HomePoolResponse = { sections?: Section[]; personalizedPool?: Song[] } | Section[];
type HomeProps = ViewProps & {
  refreshToken?: number;
  onExplore: (term: string) => void;
  showHomeShelves: boolean;
  showGenres: boolean;
  showRecentlyPlayed: boolean;
  reduceMotion: boolean;
  likedList: Song[];
  recent: Song[];
};

export default function Home(v: HomeProps) {
  const [sections, setSections] = useState<Section[] | null>(null);
  const [error, setError] = useState('');
  const [pick, setPick] = useState(0);

  // Keep latest listening history in refs so playing a track on Home doesn't mid-session wipe the shelves.
  const recentRef = useRef(v.recent);
  const likedRef = useRef(v.likedList);
  recentRef.current = v.recent;
  likedRef.current = v.likedList;

  const activeAbortRef = useRef<AbortController | null>(null);

  const load = useCallback(() => {
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setError('');
    setSections(null);
    setPick(0);

    const lastSeeds = readStringList(LAST_SEEDS_KEY);
    const seenIds = readStringList(SEEN_IDS_KEY, MAX_SEEN_IDS);

    const discoverySeeds = pickDiscoverySeeds(lastSeeds, { count: 4 });
    const recentList = recentRef.current;
    const likedList = likedRef.current;
    const isReturningUser = recentList.length > 0 || likedList.length > 0;
    const personalSeeds = isReturningUser
      ? pickPersonalizationSeeds(likedList, recentList, lastSeeds, { maxSeeds: 2 })
      : [];

    const params = new URLSearchParams({
      format: 'pool',
      discovery: discoverySeeds.map(s => s.query).join('|'),
      discoveryTitles: discoverySeeds.map(s => s.title).join('|'),
      seeds: personalSeeds.join('|'),
      nonce: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    });

    api<HomePoolResponse>('/api/home?' + params.toString(), {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(payload => {
        if (controller.signal.aborted) return;

        const rawSections = Array.isArray(payload) ? payload : payload.sections || [];
        const personalizedPool = Array.isArray(payload) ? [] : payload.personalizedPool || [];

        const assembled = assembleFreshHomeFeed({
          discoverySections: rawSections,
          personalizedPool,
          seenIds,
          displayCount: SHELF_DISPLAY_COUNT,
          isReturningUser,
        });

        writeStringList(SEEN_IDS_KEY, assembled.nextSeenIds, MAX_SEEN_IDS);
        const usedQueries = [
          ...discoverySeeds.map(s => s.query),
          ...personalSeeds.map(s => `songs similar to ${s}`),
        ];
        writeStringList(LAST_SEEDS_KEY, usedQueries);

        setSections(assembled.sections);
      })
      .catch(e => {
        if (controller.signal.aborted || e?.name === 'AbortError') return;
        setError(e?.message || 'Unable to load recommendations.');
      });

    return () => controller.abort();
  }, []);

  // Generate a fresh feed on mount and whenever Refresh is triggered (active Home tab / logo).
  useEffect(() => {
    const cancel = load();
    return cancel;
  }, [load, v.refreshToken]);

  const act = (song: Song, list: Song[]) => (v.currentId === song.videoId ? v.toggle() : v.play(song, list));

  const featured = useMemo(() => {
    const out: Song[] = [], seen = new Set<string>();
    const add = (s: Song) => { if (s.thumb && !seen.has(s.videoId) && out.length < 5) { seen.add(s.videoId); out.push(s); } };
    sections?.[0]?.songs.slice(0, 3).forEach(add);
    sections?.[1]?.songs.forEach(add);
    sections?.[0]?.songs.forEach(add);
    return out;
  }, [sections]);
  const pickIdx = sections ? Math.min(pick, sections.length - 1) : 0;
  const pickSongs = useMemo(() => (sections?.[pickIdx]?.songs ?? []).filter(s => s.thumb).slice(0, 10), [sections, pickIdx]);

  return <section className="home">
    {error && <div className="notice" role="alert"><b>Music is taking a moment.</b><span>{error}</span><button onClick={() => { load(); }}>Retry</button></div>}

    <section className="block" aria-label="Trending and popular">
      {featured.length >= 3
        ? <AccordionGallery items={featured.map(s => ({ image: hiRes(s.thumb, 700), label: s.name, sublabel: s.artist }))}
            defaultIndex={2} expandRatio={0.52} trigger="hover" grayscale={false} duration={0.75} ease="back.out" height={370} gap={9} radius={39}
            onSelect={i => act(featured[i], featured)} />
        : !error && <div className="sk-wide"><ArtworkLoader /></div>}
    </section>

    <section className="block" aria-label="Song picker">
      <div className="section-title"><div><small className="eyebrow">PICK A SOUND</small><h2>Songs picker</h2></div><span>Drag to browse · tap the centre card to play</span></div>
      {sections && <div className="chip-row" role="tablist" aria-label="Pick a collection">{sections.map((s, i) => <button key={s.title} role="tab" aria-selected={i === pickIdx} className={i === pickIdx ? 'active' : ''} onClick={() => setPick(i)}>{s.title}</button>)}</div>}
      <div className="picker-stage">
        {pickSongs.length >= 3
          ? <DepthCarousel key={pickIdx} items={pickSongs.map(s => ({ image: hiRes(s.thumb, 600), alt: s.name, label: s.name, sublabel: s.artist }))}
              depth={190} spread={260} tilt={24} tiltDirection="right" perspective={2400} visibleCards={6} falloff={0.16} blur={0}
              autoplay={!v.reduceMotion} loop cardHeight={380} radius={26} ease="back.out(1.4)" onSelect={i => act(pickSongs[i], pickSongs)} />
          : !error && <div className="sk-wide"><ArtworkLoader /></div>}
      </div>
    </section>

    {v.showRecentlyPlayed && v.recent.length > 0 && <Shelf key="recently-played" section={{ title: 'Recently played', songs: v.recent }} currentId={v.currentId} act={act} reduceMotion={v.reduceMotion} />}
    {v.showHomeShelves && sections?.map(section => <Shelf key={section.title} section={section} {...v} reduceMotion={v.reduceMotion} act={act} />)}
    {v.showHomeShelves && !sections && !error && <div className="skeleton-row">{Array.from({ length: 6 }, (_, i) => <div className="sk" key={i}><ArtworkLoader /></div>)}</div>}
    {v.showGenres && <section className="genre-section"><div className="section-title"><div><small className="eyebrow">FOLLOW THE FEELING</small><h2>Explore by mood</h2></div></div><div className="genre-grid">{GENRES.map((genre, i) => <button key={genre} className={`genre genre-${i % 6}`} onClick={() => v.onExplore(genre + ' songs')}><span>{['✦', '◉', '☾', '↗', '♫', '♡'][i % 6]}</span>{genre}<b>↗</b></button>)}</div></section>}
  </section>;
}

function Shelf({ section, currentId, act, reduceMotion }: { section: Section; currentId?: string; reduceMotion: boolean; act: (s: Song, l: Song[]) => void }) {
  const songs = section.songs.filter(song => song.thumb).slice(0, SHELF_DISPLAY_COUNT);
  return <section className="shelf"><div className="section-title"><div><small className="eyebrow">CURATED FOR YOU</small><h2>{section.title}</h2></div><span>{songs.length} tracks · swipe to browse</span></div>
    <div className="picker-stage">
      {songs.length >= 3
        ? <DepthCarousel items={songs.map(song => ({ image: hiRes(song.thumb, 600), alt: song.name, label: song.name, sublabel: song.artist }))}
            depth={170} spread={240} tilt={22} tiltDirection="right" perspective={2200} visibleCards={6} falloff={0.17} blur={0}
            autoplay={!reduceMotion} loop cardHeight={345} radius={24} ease="back.out(1.4)" onSelect={i => act(songs[i], songs)} />
        : <div className="skeleton-row">{songs.map(song => <PosterImage key={song.videoId} className="sk" src={song.thumb} videoId={song.videoId} titleText={song.name} artistName={song.artist} fallbackText={song.name} alt={song.name} />)}</div>}
    </div>
  </section>;
}
