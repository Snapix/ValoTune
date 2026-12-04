import { useCallback, useEffect, useMemo, useState } from 'react';
import AccordionGallery from './components/AccordionGallery';
import DepthCarousel from './components/DepthCarousel';
import LikeButton from './components/LikeButton';
import { useDragScroll } from './hooks/useDragScroll';
import { api, hiRes, type ViewProps } from './shared';
import type { Section, Song } from './types';

const GENRES = ['Pop', 'Hip hop', 'Lofi', 'Rock', 'Bollywood', 'Tamil hits', 'Electronic', 'Jazz', 'Classical', 'K-pop', 'Indie', 'Romance'];
let homeCache: { data: Section[]; at: number } | null = null;

type HomeProps = ViewProps & { onExplore: (term: string) => void; showHomeShelves: boolean; showGenres: boolean; reduceMotion: boolean };

export default function Home(v: HomeProps) {
  const [sections, setSections] = useState<Section[] | null>(homeCache?.data ?? null);
  const [error, setError] = useState('');
  const [pick, setPick] = useState(2);
  const load = useCallback(() => {
    setError('');
    api<Section[]>('/api/home').then(data => { homeCache = { data, at: Date.now() }; setSections(data); }).catch(e => setError(e.message));
  }, []);
  useEffect(() => { if (!homeCache || Date.now() - homeCache.at > 10 * 60_000) load(); }, [load]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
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
    <div className="hero-row"><div><small className="eyebrow">YOUR SOUND, YOUR WAY</small><h1>{greeting}<br /><em>find your next favourite.</em></h1><p className="sub">Real songs, real artists. Pick a sound and press play.</p></div><div className="hero-note"><span>♫</span><b>Made for the moment</b><small>Discover something new today.</small></div></div>
    {error && <div className="notice" role="alert"><b>Music is taking a moment.</b><span>{error}</span><button onClick={() => { setSections(null); homeCache = null; load(); }}>Retry</button></div>}

    <section className="block" aria-label="Trending and popular">
      <div className="section-title"><div><small className="eyebrow">TRENDING / POPULAR</small><h2>Hot right now</h2></div><span>Tap a panel to open it · tap again to play</span></div>
      {featured.length >= 3
        ? <AccordionGallery items={featured.map(s => ({ image: hiRes(s.thumb, 700), label: s.name, sublabel: s.artist }))}
            defaultIndex={2} expandRatio={0.52} trigger="hover" grayscale={false} duration={0.75} ease="back.out" height={370} gap={9} radius={39}
            onSelect={i => act(featured[i], featured)} />
        : !error && <div className="sk-wide" />}
    </section>

    <section className="block" aria-label="Song picker">
      <div className="section-title"><div><small className="eyebrow">PICK A SOUND</small><h2>Songs picker</h2></div><span>Drag to browse · tap the centre card to play</span></div>
      {sections && <div className="chip-row" role="tablist" aria-label="Pick a collection">{sections.map((s, i) => <button key={s.title} role="tab" aria-selected={i === pickIdx} className={i === pickIdx ? 'active' : ''} onClick={() => setPick(i)}>{s.title}</button>)}</div>}
      <div className="picker-stage">
        {pickSongs.length >= 3
          ? <DepthCarousel key={pickIdx} items={pickSongs.map(s => ({ image: hiRes(s.thumb, 600), alt: s.name, label: s.name, sublabel: s.artist }))}
              depth={220} spread={220} tilt={26} tiltDirection="right" perspective={2400} visibleCards={6} falloff={0.17} blur={8}
              autoplay={!v.reduceMotion} loop cardHeight={300} radius={25} ease="back.out(1.4)" onSelect={i => act(pickSongs[i], pickSongs)} />
          : !error && <div className="sk-wide" />}
      </div>
    </section>

    {v.showHomeShelves && sections?.map(section => <Shelf key={section.title} section={section} {...v} act={act} />)}
    {v.showHomeShelves && !sections && !error && <div className="skeleton-row">{Array.from({ length: 6 }, (_, i) => <div className="sk" key={i} />)}</div>}
    {v.showGenres && <section className="genre-section"><div className="section-title"><div><small className="eyebrow">FOLLOW THE FEELING</small><h2>Explore by mood</h2></div></div><div className="genre-grid">{GENRES.map((genre, i) => <button key={genre} className={`genre genre-${i % 6}`} onClick={() => v.onExplore(genre + ' songs')}><span>{['✦', '◉', '☾', '↗', '♫', '♡'][i % 6]}</span>{genre}<b>↗</b></button>)}</div></section>}
  </section>;
}

function Shelf({ section, liked, toggleLike, currentId, playing, act }: { section: Section; act: (s: Song, l: Song[]) => void } & ViewProps) {
  const ref = useDragScroll<HTMLDivElement>();
  return <section className="shelf"><div className="section-title"><div><small className="eyebrow">CURATED FOR YOU</small><h2>{section.title}</h2></div><span>{section.songs.length} tracks · drag →</span></div>
    <div className="scroller" ref={ref}>{section.songs.map(song => {
      const isCurrent = currentId === song.videoId;
      return <article key={song.videoId} className={`card${isCurrent ? ' is-current' : ''}`}>
        <div className="cover-wrap">
          <button className="cover-button" onClick={() => act(song, section.songs)} aria-label={`${isCurrent && playing ? 'Pause' : 'Play'} ${song.name}`}><img src={song.thumb} alt="" loading="lazy" draggable={false} onError={e => { e.currentTarget.style.opacity = '0'; }} /><span>{isCurrent && playing ? 'Ⅱ' : '▶'}</span></button>
          <div className="cover-like"><LikeButton liked={liked.has(song.videoId)} onToggle={() => toggleLike(song)} size={32} /></div>
        </div>
        <button className="card-title" onClick={() => act(song, section.songs)} title={song.name}>{song.name}</button><span className="card-artist">{song.artist}</span>
      </article>;
    })}</div></section>;
}
