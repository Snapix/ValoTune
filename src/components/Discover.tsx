import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ArtworkLoader from './ArtworkLoader';
import { SmartGlassLens, SmartGlassSurface } from './SmartGlass';
import LikeButton from './LikeButton';
import Magnet from './Magnet';
import { PauseIcon, PlayIcon } from './PlayerIcons';
import PosterImage from './PosterImage';
import { api, hiRes, type ViewProps } from '../shared';
import { useLocal } from '../store';
import { fmt, type Artist, type Song } from '../types';
import { useWebGLChrome, type ResolvedGlassTier } from '../utils/glassPerf';
import {
  DISCOVER_GENRES,
  addRecentSearchTerm,
  partitionAllResults,
  pickTrendingFromHomePayload,
  removeRecentSearchTerm,
  type DiscoverFilter,
} from '../utils/discoverHelpers';

type SearchData = { songs: Song[]; artists: Artist[] };
type HomePoolPayload = { sections?: Array<{ title: string; songs: Song[] }> } | Array<{ title: string; songs: Song[] }>;

interface DiscoverProps extends ViewProps {
  notify: (message: string) => void;
  initialQuery: string;
  onConsumed: () => void;
  saveSearchHistory: boolean;
  glassTier?: ResolvedGlassTier;
}

function SearchGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function ClearGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

function RefreshGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 0 1 15.3-6.4L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15.3 6.4L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

function ArrowGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  );
}

function GenreIcon({ index }: { index: number }) {
  const paths = [
    <path key="0" d="M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />,
    <path key="1" d="M12 3v18M7 8v8M17 6v12M3 11v2M21 10v4" />,
    <path key="2" d="M12 3a9 9 0 1 0 9 9c0-.4-.03-.8-.08-1.2A5 5 0 0 1 13.2 3.08 9 9 0 0 0 12 3Z" />,
    <path key="3" d="m13 2-8 11h6l-1 9 9-12h-6l0-8Z" />,
    <path key="4" d="M4 17h16M7 13h10M10 9h4M12 5v12" />,
    <path key="5" d="M12 20.5s-7-4.5-9-9a5.2 5.2 0 0 1 9-4.5 5.2 5.2 0 0 1 9 4.5c-2 4.5-9 9-9 9Z" />,
  ];
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[index % paths.length]}
    </svg>
  );
}

function ArtistPortrait({ artist }: { artist: Artist }) {
  return (
    <PosterImage
      src={artist.thumb ? hiRes(artist.thumb, 320) : ''}
      artistName={artist.name}
      fallbackText={artist.name}
      size={320}
      alt=""
    />
  );
}

export default function Discover(v: DiscoverProps) {
  const webglChrome = useWebGLChrome(v.glassTier ?? 'balanced');
  const [query, setQuery] = useState('');
  const [committedQuery, setCommittedQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [result, setResult] = useState<SearchData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<DiscoverFilter>('all');
  const [recentTerms, setRecentTerms] = useLocal<string[]>('vt:search-history', []);

  // Live trending picks shown when Discover is in its idle zero-query state
  const [trendingSongs, setTrendingSongs] = useState<Song[]>([]);
  const [trendingBusy, setTrendingBusy] = useState(false);

  const searchShellRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const skipSuggest = useRef(false);
  const reqId = useRef(0);
  const trendingReqId = useRef(0);

  const loadTrending = useCallback(async () => {
    const id = ++trendingReqId.current;
    setTrendingBusy(true);
    try {
      const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload = await api<HomePoolPayload>(`/api/home?format=pool&nonce=${nonce}`, { cache: 'no-store' });
      if (id !== trendingReqId.current) return;
      setTrendingSongs(pickTrendingFromHomePayload(payload, 8));
    } catch {
      // Genre tiles still render gracefully if trending fetch fails
    } finally {
      if (id === trendingReqId.current) setTrendingBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!trendingSongs.length && !v.initialQuery) {
      void loadTrending();
    }
  }, [loadTrending, trendingSongs.length, v.initialQuery]);

  // Close anchored overlay on outside click or Escape key
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!searchShellRef.current?.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDropdownOpen(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const run = useCallback(async (term: string) => {
    const value = term.trim();
    if (!value) return;
    const id = ++reqId.current;
    skipSuggest.current = true;
    setQuery(value);
    setCommittedQuery(value);
    setSuggestions([]);
    setDropdownOpen(false);
    setBusy(true);
    setError('');
    try {
      const data = await api<SearchData>('/api/search?q=' + encodeURIComponent(value));
      if (id !== reqId.current) return;
      setResult({ songs: data.songs || [], artists: data.artists || [] });
      setFilter('all');
      if (v.saveSearchHistory) {
        setRecentTerms(items => addRecentSearchTerm(items, value, 8));
      }
    } catch (e) {
      if (id !== reqId.current) return;
      setError(e instanceof Error ? e.message : 'Search failed.');
      setResult(null);
    } finally {
      if (id === reqId.current) setBusy(false);
    }
  }, [v.saveSearchHistory, setRecentTerms]);

  const clearToIdle = useCallback(() => {
    reqId.current += 1;
    window.clearTimeout(timer.current);
    setQuery('');
    setCommittedQuery('');
    setSuggestions([]);
    setResult(null);
    setError('');
    setBusy(false);
    setFilter('all');
    if (!trendingSongs.length) void loadTrending();
    inputRef.current?.focus();
    setDropdownOpen(v.saveSearchHistory && recentTerms.length > 0);
  }, [loadTrending, recentTerms.length, trendingSongs.length, v.saveSearchHistory]);

  const removeRecent = useCallback((term: string) => {
    setRecentTerms(items => removeRecentSearchTerm(items, term));
  }, [setRecentTerms]);

  const clearAllRecent = useCallback(() => {
    setRecentTerms([]);
    setDropdownOpen(false);
    v.notify('Search history cleared.');
  }, [setRecentTerms, v]);

  useEffect(() => {
    if (v.initialQuery) {
      void run(v.initialQuery);
      v.onConsumed();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.initialQuery, run]);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (skipSuggest.current) {
      skipSuggest.current = false;
      return;
    }
    const value = query.trim();
    if (value.length < 2) {
      setSuggestions([]);
      return;
    }
    timer.current = window.setTimeout(() => {
      api<string[]>('/api/suggest?q=' + encodeURIComponent(value))
        .then(list => setSuggestions(list))
        .catch(() => setSuggestions([]));
    }, 220);
    return () => window.clearTimeout(timer.current);
  }, [query]);

  const songs = useMemo(() => result?.songs || [], [result]);
  const artists = useMemo(() => result?.artists || [], [result]);
  const parted = useMemo(() => partitionAllResults(songs, artists), [songs, artists]);

  const showTypedSuggestions = query.trim().length >= 2 && suggestions.length > 0;
  const showOverlayRecents = query.trim().length < 2 && v.saveSearchHistory && recentTerms.length > 0;
  const isDropdownVisible = dropdownOpen && (showTypedSuggestions || showOverlayRecents);

  const playOrToggle = (song: Song, queueList: Song[]) => {
    if (v.currentId === song.videoId) v.toggle();
    else v.play(song, queueList);
  };

  const openArtistFromSong = (song: Song) => {
    if (v.onOpenArtist) v.onOpenArtist({ name: song.artist, artistId: song.artistId });
    else void run(song.artist);
  };

  const renderSongRow = (song: Song, queueList: Song[], compact = false) => {
    const isActive = v.currentId === song.videoId;
    const isPlayingRow = isActive && v.playing;
    return (
      <div className={`discover-song-row${isActive ? ' is-active' : ''}${compact ? ' is-compact' : ''}`} key={song.videoId}>
        <button
          type="button"
          className="result-play"
          onClick={() => playOrToggle(song, queueList)}
          aria-label={isPlayingRow ? `Pause ${song.name}` : `Play ${song.name}`}
        >
          <PosterImage
            src={song.thumb ? hiRes(song.thumb, 200) : ''}
            videoId={song.videoId}
            titleText={song.name}
            artistName={song.artist}
            fallbackText={song.name}
            size={200}
            loading="eager"
            alt=""
          />
          <span>{isPlayingRow ? <PauseIcon size={16} /> : <PlayIcon size={16} />}</span>
        </button>
        <div className="result-info">
          <button type="button" className="result-title-btn" onClick={() => playOrToggle(song, queueList)}>
            <b>{song.name}</b>
          </button>
          <button
            type="button"
            className="artist-inline-link"
            onClick={() => openArtistFromSong(song)}
          >
            {song.artist}
          </button>
        </div>
        <span className="result-duration">{fmt(song.duration)}</span>
        <LikeButton liked={v.liked.has(song.videoId)} onToggle={() => v.toggleLike(song)} />
      </div>
    );
  };

  const isIdle = !result && !busy && !error;

  return (
    <section className="discover-page" aria-label="Discover music">
      {/* Compact M3 Search Shell + Anchored Autocomplete/Recents Overlay */}
      <div className="discover-search-shell" ref={searchShellRef}>
        <SmartGlassSurface
          webgl={webglChrome}
          width="100%"
          height={56}
          borderRadius={36}
          tint="#ffffff"
          tintOpacity={0.04}
          frost={16}
          refraction={1}
          depth={20}
          zoom={1}
          dispersion={0}
          shine={1}
          lightAngle={0}
          shadow={0.5}
          saturation={1.45}
          brightness={1.1}
          elasticity={1}
          followPointer={false}
          intro={false}
          adaptive
          className="discover-search-glass"
        >
          <form
            className="discover-search-bar is-glass"
            role="search"
            onSubmit={e => {
              e.preventDefault();
              void run(query);
            }}
          >
            <span className="discover-search-icon"><SearchGlyph /></span>
            <input
              ref={inputRef}
              value={query}
              onFocus={() => setDropdownOpen(true)}
              onChange={e => {
                setQuery(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder="Search songs, artists, albums, or moods…"
              aria-label="Search music"
              aria-expanded={isDropdownVisible}
              aria-controls={isDropdownVisible ? 'discover-search-overlay' : undefined}
            />
            {(query.length > 0 || result) && (
              <button
                type="button"
                className="discover-clear-input"
                onClick={clearToIdle}
                aria-label="Clear search"
                title="Clear search"
              >
                <ClearGlyph />
              </button>
            )}
            <button type="submit" className="discover-search-submit" disabled={busy || !query.trim()}>
              {busy ? 'Searching…' : 'Search'}
            </button>
          </form>
        </SmartGlassSurface>

        {isDropdownVisible && (
          <div id="discover-search-overlay" className="discover-dropdown" role="region" aria-label="Search suggestions">
            {showTypedSuggestions ? (
              <div className="discover-dropdown-list">
                <div className="discover-dropdown-head">
                  <span>Suggestions</span>
                </div>
                {suggestions.map(item => (
                  <button key={item} type="button" className="discover-dropdown-row" onClick={() => void run(item)}>
                    <SearchGlyph />
                    <span>{item}</span>
                    <ArrowGlyph />
                  </button>
                ))}
              </div>
            ) : (
              <div className="discover-dropdown-recents">
                <div className="discover-dropdown-head">
                  <span>Recent searches</span>
                  <button type="button" className="discover-text-action" onClick={clearAllRecent}>
                    Clear all
                  </button>
                </div>
                <div className="discover-chip-cluster">
                  {recentTerms.map(term => (
                    <span className="discover-removable-chip" key={term}>
                      <button type="button" className="discover-chip-label" onClick={() => void run(term)}>
                        {term}
                      </button>
                      <button
                        type="button"
                        className="discover-chip-remove"
                        onClick={() => removeRecent(term)}
                        aria-label={`Remove ${term} from recent searches`}
                      >
                        <ClearGlyph />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Inline Recent Search Strip (always quick-accessible in idle or above browse content) */}
      {isIdle && v.saveSearchHistory && recentTerms.length > 0 && (
        <div className="discover-recent-strip" aria-label="Recent searches">
          <span className="discover-strip-label">Recent</span>
          <div className="discover-chip-cluster">
            {recentTerms.map(term => (
              <span className="discover-removable-chip" key={term}>
                <button type="button" className="discover-chip-label" onClick={() => void run(term)}>
                  {term}
                </button>
                <button
                  type="button"
                  className="discover-chip-remove"
                  onClick={() => removeRecent(term)}
                  aria-label={`Remove ${term}`}
                >
                  <ClearGlyph />
                </button>
              </span>
            ))}
          </div>
          <button type="button" className="discover-text-action" onClick={clearAllRecent}>
            Clear all
          </button>
        </div>
      )}

      {error && (
        <div className="notice" role="alert">
          <b>Search couldn’t complete.</b>
          <span>{error}</span>
          <button type="button" onClick={() => void run(committedQuery || query)}>Retry</button>
        </div>
      )}

      {/* IDLE BROWSE CANVAS: Trending Picks + Dense Genre Grid */}
      {isIdle && (
        <div className="discover-idle-stack">
          {(trendingBusy || trendingSongs.length > 0) && (
            <section className="discover-section" aria-label="Trending picks">
              <div className="discover-section-head">
                <div>
                  <small className="eyebrow">FRESH RIGHT NOW</small>
                  <h2>Trending picks</h2>
                </div>
                <button
                  type="button"
                  className="discover-tonal-btn"
                  onClick={() => void loadTrending()}
                  disabled={trendingBusy}
                >
                  <RefreshGlyph />
                  <span>{trendingBusy ? 'Refreshing…' : 'Refresh picks'}</span>
                </button>
              </div>

              {trendingBusy && trendingSongs.length === 0 ? (
                <div className="discover-trending-grid">
                  {Array.from({ length: 8 }, (_, idx) => (
                    <div className="discover-trending-skeleton" key={idx}>
                      <ArtworkLoader />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="discover-trending-grid">
                  {trendingSongs.map(song => {
                    const isActive = v.currentId === song.videoId;
                    const isPlayingCard = isActive && v.playing;
                    return (
                      <article className={`discover-trend-card${isActive ? ' is-active' : ''}`} key={song.videoId}>
                        <button
                          type="button"
                          className="discover-trend-art"
                          onClick={() => playOrToggle(song, trendingSongs)}
                          aria-label={isPlayingCard ? `Pause ${song.name}` : `Play ${song.name}`}
                        >
                          <PosterImage
                            src={song.thumb ? hiRes(song.thumb, 320) : ''}
                            videoId={song.videoId}
                            titleText={song.name}
                            artistName={song.artist}
                            fallbackText={song.name}
                            size={320}
                            loading="eager"
                            alt=""
                          />
                          <span className="discover-trend-play">
                            {isPlayingCard ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
                          </span>
                        </button>
                        <div className="discover-trend-meta">
                          <div className="discover-trend-copy">
                            <button type="button" className="discover-trend-title" onClick={() => playOrToggle(song, trendingSongs)}>
                              <b>{song.name}</b>
                            </button>
                            <span className="discover-trend-sub">
                              <button type="button" className="artist-inline-link" onClick={() => openArtistFromSong(song)}>
                                {song.artist}
                              </button>
                              {' · '}
                              {fmt(song.duration)}
                            </span>
                          </div>
                          <LikeButton liked={v.liked.has(song.videoId)} onToggle={() => v.toggleLike(song)} />
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          <section className="discover-section" aria-label="Browse genres and moods">
            <div className="discover-section-head">
              <div>
                <small className="eyebrow">BROWSE CATEGORIES</small>
                <h2>Genres &amp; moods</h2>
              </div>
              <span className="discover-meta-caption">12 curated sounds · tap to search</span>
            </div>
            <div className="discover-genre-grid">
              {DISCOVER_GENRES.map(genre => (
                <button
                  key={genre.label}
                  type="button"
                  className={`discover-genre-tile genre-${genre.toneIndex}`}
                  onClick={() => void run(genre.query)}
                >
                  <span className="discover-genre-icon"><GenreIcon index={genre.toneIndex} /></span>
                  <span className="discover-genre-copy">
                    <b>{genre.label}</b>
                    <small>{genre.subtitle}</small>
                  </span>
                  <span className="discover-genre-arrow"><ArrowGlyph /></span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ACTIVE SEARCH RESULTS STATE */}
      {(busy || result) && (
        <div className="discover-results-stack">
          <div className="discover-results-bar">
            <div className="discover-results-title">
              <h2>Results for “{committedQuery || query}”</h2>
              {result && !busy && (
                <span className="discover-results-summary">
                  {songs.length} {songs.length === 1 ? 'song' : 'songs'} · {artists.length} {artists.length === 1 ? 'artist' : 'artists'}
                </span>
              )}
            </div>
            <div className="discover-results-actions">
              <SmartGlassSurface
                webgl={webglChrome}
                width="min(264px, calc(100vw - 84px))"
                height={44}
                borderRadius={34}
                tint="auto"
                tintOpacity={0.7}
                frost={10}
                refraction={1}
                depth={20}
                zoom={1}
                dispersion={0}
                shine={1}
                lightAngle={0}
                shadow={0.5}
                saturation={1}
                brightness={1}
                elasticity={1}
                followPointer={false}
                intro={false}
                adaptive
                className="liquid-tabs-glass"
              >
                <div className="filter-tabs is-glass" role="tablist" aria-label="Filter results">
                  {(['all', 'songs', 'artists'] as const).map(item => (
                    <button
                      key={item}
                      type="button"
                      role="tab"
                      aria-selected={filter === item}
                      className={filter === item ? 'active' : ''}
                      onClick={() => setFilter(item)}
                    >
                      {item === 'all' ? 'All' : item === 'songs' ? 'Songs' : 'Artists'}
                    </button>
                  ))}
                </div>
                <SmartGlassLens
                  webgl={webglChrome}
                  control="tabs"
                  count={3}
                  value={filter === 'all' ? 0 : filter === 'songs' ? 1 : 2}
                  onChange={i => setFilter(i === 0 ? 'all' : i === 1 ? 'songs' : 'artists')}
                />
              </SmartGlassSurface>
              <button type="button" className="discover-text-action" onClick={clearToIdle}>
                Explore
              </button>
            </div>
          </div>

          {busy && (
            <div className="discover-loading-grid" aria-label="Loading search results">
              <div className="discover-top-match-skeleton"><ArtworkLoader /></div>
              <div className="discover-loading-rows">
                {Array.from({ length: 4 }, (_, idx) => (
                  <div className="discover-row-skeleton" key={idx} />
                ))}
              </div>
            </div>
          )}

          {/* ALL TAB: Top Match + Paired Top Songs -> Artists Strip -> Remaining Songs Grid */}
          {!busy && result && filter === 'all' && (songs.length > 0 || artists.length > 0) && (
            <div className="discover-all-stack">
              {parted.topMatch && (
                <div className={`discover-spotlight-grid${parted.topSongs.length === 0 ? ' is-solo' : ''}`}>
                  <article className={`discover-top-match${v.currentId === parted.topMatch.videoId ? ' is-active' : ''}`}>
                    <div className="discover-top-match-media">
                      <PosterImage
                        key={parted.topMatch.videoId}
                        src={parted.topMatch.thumb ? hiRes(parted.topMatch.thumb, 420) : ''}
                        videoId={parted.topMatch.videoId}
                        titleText={parted.topMatch.name}
                        artistName={parted.topMatch.artist}
                        fallbackText={parted.topMatch.name}
                        size={420}
                        loading="eager"
                        alt=""
                      />
                    </div>
                    <div className="discover-top-match-body">
                      <span className="discover-top-kicker">Top match · Song · {fmt(parted.topMatch.duration)}</span>
                      <h3>{parted.topMatch.name}</h3>
                      <p>
                        <button
                          type="button"
                          className="artist-inline-link discover-top-match-artist"
                          onClick={() => openArtistFromSong(parted.topMatch!)}
                        >
                          {parted.topMatch.artist}
                        </button>
                      </p>
                      <div className="discover-top-match-actions">
                        <Magnet padding={64} magnetStrength={4.5} maxOffset={10}>
                          <button
                            type="button"
                            className="m3-btn m3-btn--filled discover-play-hero"
                            onClick={() => playOrToggle(parted.topMatch!, songs)}
                          >
                            {v.currentId === parted.topMatch.videoId && v.playing ? (
                              <><PauseIcon size={17} /><span>Pause</span></>
                            ) : (
                              <><PlayIcon size={17} /><span>Play now</span></>
                            )}
                          </button>
                        </Magnet>
                        <LikeButton liked={v.liked.has(parted.topMatch.videoId)} onToggle={() => v.toggleLike(parted.topMatch!)} size={40} />
                      </div>
                    </div>
                  </article>

                  {parted.topSongs.length > 0 && (
                    <section className="discover-paired-songs" aria-label="Top songs">
                      <div className="discover-subhead">
                        <span>Top songs</span>
                        {songs.length > 5 && (
                          <button type="button" className="discover-text-action" onClick={() => setFilter('songs')}>
                            See all {songs.length}
                          </button>
                        )}
                      </div>
                      <div className="discover-paired-list">
                        {parted.topSongs.map(song => renderSongRow(song, songs, true))}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {parted.topArtists.length > 0 && (
                <section className="discover-section" aria-label="Matching artists">
                  <div className="discover-subhead">
                    <span>Artists</span>
                    {artists.length > 6 && (
                      <button type="button" className="discover-text-action" onClick={() => setFilter('artists')}>
                        See all {artists.length}
                      </button>
                    )}
                  </div>
                  <div className="discover-artist-strip">
                    {parted.topArtists.map(artist => (
                      <button
                        key={`${artist.artistId || artist.name}`}
                        type="button"
                        className="discover-artist-card"
                        onClick={() => v.onOpenArtist ? v.onOpenArtist({ name: artist.name, artistId: artist.artistId, thumb: artist.thumb }) : void run(artist.name)}
                      >
                        <ArtistPortrait artist={artist} />
                        <b>{artist.name}</b>
                        <span>Artist</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {parted.moreSongs.length > 0 && (
                <section className="discover-section" aria-label="More songs">
                  <div className="discover-subhead">
                    <span>More tracks</span>
                  </div>
                  <div className="discover-songs-grid">
                    {parted.moreSongs.map(song => renderSongRow(song, songs))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* SONGS TAB */}
          {!busy && result && filter === 'songs' && songs.length > 0 && (
            <div className="discover-songs-grid">
              {songs.map(song => renderSongRow(song, songs))}
            </div>
          )}

          {/* ARTISTS TAB */}
          {!busy && result && filter === 'artists' && artists.length > 0 && (
            <div className="discover-artist-grid">
              {artists.map(artist => (
                <button
                  key={`${artist.artistId || artist.name}`}
                  type="button"
                  className="discover-artist-card"
                  onClick={() => v.onOpenArtist ? v.onOpenArtist({ name: artist.name, artistId: artist.artistId, thumb: artist.thumb }) : void run(artist.name)}
                >
                  <ArtistPortrait artist={artist} />
                  <b>{artist.name}</b>
                  <span>Open artist</span>
                </button>
              ))}
            </div>
          )}

          {/* EMPTY RESULTS */}
          {!busy && result && (
            (filter === 'all' && songs.length === 0 && artists.length === 0) ||
            (filter === 'songs' && songs.length === 0) ||
            (filter === 'artists' && artists.length === 0)
          ) && (
            <div className="empty">
              <span>♫</span>
              <b>No {filter === 'all' ? 'results' : filter} found</b>
              <p>Try a different title, artist, or pick a genre from Discover.</p>
              <button type="button" className="btn" onClick={clearToIdle}>Back to Discover</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
