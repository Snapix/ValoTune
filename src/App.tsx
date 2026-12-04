import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import ElasticSlider from './components/ElasticSlider';
import GooeyNav from './components/GooeyNav';
import LikeButton from './components/LikeButton';
import FullscreenPlayer from './components/FullscreenPlayer';
import { PlayIcon, PauseIcon, VolumeIcon, NextIcon, PreviousIcon } from './components/PlayerIcons';
import Home from './Home';
import { api, type ViewProps } from './shared';
import { usePlayer } from './player';
import { useLocal } from './store';
import { fmt, type Artist, type Settings, type Song } from './types';

const ACCENTS = ['#a3a3a3', '#8b5cf6', '#ec4899', '#22d3ee', '#34d399', '#f59e0b', '#f43f5e'];
const GENRES = ['Pop', 'Hip hop', 'Lofi', 'Rock', 'Bollywood', 'Tamil hits', 'Electronic', 'Jazz', 'Classical', 'K-pop', 'Indie', 'Romance'];
const TABS = ['Home', 'Library', 'Discover', 'Settings', 'App'];
type SearchData = { songs: Song[]; artists: Artist[] };
const key = (song: Song) => song.videoId;

export default function App() {
  const [tab, setTab] = useState(0);
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const [installedPwa, setInstalledPwa] = useState(standalone);
  const nativeApp = Capacitor.isNativePlatform();
  const showAppMenu = !nativeApp && !installedPwa;
  const navItems = (showAppMenu ? TABS : TABS.slice(0, 4)).map(label => ({ label }));
  const [pendingSearch, setPendingSearch] = useState('');
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const display = window.matchMedia('(display-mode: standalone)');
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setInstalledPwa(standalone());
    const onScheme = () => setSystemDark(scheme.matches);
    display.addEventListener?.('change', update); scheme.addEventListener?.('change', onScheme);
    window.addEventListener('appinstalled', update);
    return () => { display.removeEventListener?.('change', update); scheme.removeEventListener?.('change', onScheme); window.removeEventListener('appinstalled', update); };
  }, []);
  const [settings, setSettings] = useLocal<Settings>('vt:settings', { accent: ACCENTS[0], volume: 70, autoplay: true, theme: 'dark', compactPlayer: false, reduceMotion: false, ambientBackground: true, showHomeShelves: true, showGenres: true, showNavLabels: true, lyricsProvider: 'lrclib' });
  const [liked, setLiked] = useLocal<Song[]>('vt:liked', []);
  const [recent, setRecent] = useLocal<Song[]>('vt:recent', []);
  const [toast, setToast] = useState('');
  const [fullscreenPlayer, setFullscreenPlayer] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);
  const footerRef = useRef<HTMLElement>(null);
  const notify = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2600);
  }, []);
  const onPlayed = useCallback((song: Song) => setRecent(items => [song, ...items.filter(item => item.videoId !== song.videoId)].slice(0, 50)), [setRecent]);
  const player = usePlayer(settings.volume, settings.autoplay, onPlayed, notify);
  const likedIds = useMemo(() => new Set(liked.map(key)), [liked]);
  const toggleLike = useCallback((song: Song) => {
    setLiked(items => items.some(item => key(item) === key(song)) ? items.filter(item => key(item) !== key(song)) : [song, ...items]);
  }, [setLiked]);
  const theme = settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f5f5f8' : '#0a0a0c');
  }, [theme]);
  useEffect(() => {
    if (settings.accent.toLowerCase() === '#8b5cf6') setSettings(current => ({ ...current, accent: '#a3a3a3' }));
    document.documentElement.style.setProperty('--accent', settings.accent);
  }, [settings.accent, setSettings]);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  const hasTrack = Boolean(player.current);
  // Measure the real player height so page padding / toast never collide with it (no per-breakpoint guessing).
  useLayoutEffect(() => {
    const root = document.documentElement, el = footerRef.current;
    if (!el) { root.style.setProperty('--player-h', '0px'); return; }
    const set = () => root.style.setProperty('--player-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set); ro.observe(el);
    return () => ro.disconnect();
  }, [hasTrack]);
  const view: ViewProps = { play: player.play, toggle: player.toggle, liked: likedIds, toggleLike, currentId: player.current?.videoId, playing: player.playing };
  const setPreference = <K extends keyof Settings>(field: K, value: Settings[K]) => setSettings(current => ({ ...current, [field]: value }));
  const changeVolume = (v: number) => { setPreference('volume', v); player.setVolume(v); };
  const song = player.current;
  const openFs = () => setFullscreenPlayer(true);

  return <div className="app" data-player-layout={settings.compactPlayer ? 'compact' : 'default'} data-reduce-motion={settings.reduceMotion ? 'true' : 'false'} data-ambient={settings.ambientBackground ? 'true' : 'false'}>
    <header className="top">
      <button className="brand" onClick={() => setTab(0)} aria-label="ValoTune home"><span className="logo"><img className="logo-bloub" src="/bloub-my-cycle-3.gif" alt="" aria-hidden="true" /></span><span>valo<span className="brand-light">tune</span></span></button>
      <GooeyNav items={navItems} activeIndex={tab} onChange={setTab} color="var(--accent)" size="md" frame particleCount={16} spread={56} animationTime={700} timeVariance={220} gooeyness={0.8} wobble={0.75} hoverEffect className="top-nav" />
      <div className="top-status"><i /> MUSIC FOR EVERY MOMENT</div>
    </header>
    <main className="content" key={tab}>
      {tab === 0 && <Home {...view} reduceMotion={settings.reduceMotion} showHomeShelves={settings.showHomeShelves} showGenres={settings.showGenres} onExplore={term => { setPendingSearch(term); setTab(2); }} />}
      {tab === 1 && <Library {...view} likedList={liked} recent={recent} />}
      {tab === 2 && <Discover {...view} notify={notify} initialQuery={pendingSearch} onConsumed={() => setPendingSearch('')} />}
      {tab === 3 && <SettingsView settings={settings} setPreference={setPreference} clear={() => { setLiked([]); setRecent([]); notify('Library cleared.'); }} />}
      {tab === 4 && showAppMenu && <AppDownloads />}
    </main>
    <div className="yt-host" aria-hidden="true"><div ref={player.host} /></div>
    {song && <footer ref={footerRef} className="player" aria-label="Music player" onClick={event => { if (!(event.target as HTMLElement).closest('button,input,label')) openFs(); }}>
      <div className="np">
        <button className="np-open" onClick={openFs} aria-label="Open fullscreen player">
          <img src={song.thumb} alt="" onError={event => { event.currentTarget.style.visibility = 'hidden'; }} />
          <span className="np-text"><b title={song.name}>{song.name}</b><span>{song.artist}</span></span>
        </button>
        <LikeButton liked={likedIds.has(song.videoId)} onToggle={() => toggleLike(song)} />
      </div>
      <div className="controls">
        <div className="buttons">
          <button className="icon-btn player-control" onClick={player.prev} aria-label="Previous track"><PreviousIcon size={20} /></button>
          <button className="play-btn" onClick={player.toggle} aria-label={player.playing ? 'Pause' : 'Play'}>{player.playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}</button>
          <button className="icon-btn player-control" onClick={player.next} aria-label="Next track"><NextIcon size={20} /></button>
        </div>
        <div className="seek"><span>{fmt(player.time)}</span><ElasticSlider value={player.time} maxValue={Math.max(1, player.duration)} onChange={player.seek} commitOnEnd ariaLabel="Seek through track" /><span>{fmt(player.duration)}</span></div>
      </div>
      <div className="volume"><VolumeIcon size={20} aria-hidden="true" /><ElasticSlider value={settings.volume} onChange={changeVolume} ariaLabel="Playback volume" /></div>
    </footer>}
    {fullscreenPlayer && song && <FullscreenPlayer player={player} song={song} liked={likedIds.has(song.videoId)} onLike={() => toggleLike(song)} volume={settings.volume} onVolume={changeVolume} provider={settings.lyricsProvider} onClose={() => setFullscreenPlayer(false)} />}
    {toast && <div className="toast" role="status">{toast}</div>}
  </div>;
}

function Discover(v: ViewProps & { notify: (message: string) => void; initialQuery: string; onConsumed: () => void }) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [result, setResult] = useState<SearchData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'songs' | 'artists'>('songs');
  const [recentTerms, setRecentTerms] = useState<string[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const skipSuggest = useRef(false);
  const reqId = useRef(0);
  const run = useCallback(async (term: string) => {
    const value = term.trim();
    if (!value) return;
    const id = ++reqId.current;
    skipSuggest.current = true;
    setQuery(value); setSuggestions([]); setBusy(true); setError('');
    try {
      const data = await api<SearchData>('/api/search?q=' + encodeURIComponent(value));
      if (id !== reqId.current) return;
      setResult({ songs: data.songs || [], artists: data.artists || [] });
      setRecentTerms(items => [value, ...items.filter(item => item.toLowerCase() !== value.toLowerCase())].slice(0, 6));
    } catch (e) { setError(e instanceof Error ? e.message : 'Search failed.'); setResult(null); }
    finally { if (id === reqId.current) setBusy(false); }
  }, []);
  useEffect(() => {
    if (v.initialQuery) { void run(v.initialQuery); v.onConsumed(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.initialQuery, run]);
  useEffect(() => {
    window.clearTimeout(timer.current);
    if (skipSuggest.current) { skipSuggest.current = false; return; }
    const value = query.trim();
    if (value.length < 2) { setSuggestions([]); return; }
    timer.current = window.setTimeout(() => { api<string[]>('/api/suggest?q=' + encodeURIComponent(value)).then(setSuggestions).catch(() => setSuggestions([])); }, 280);
    return () => window.clearTimeout(timer.current);
  }, [query]);
  const songs = result?.songs || [];
  return <section className="discover-page">
    <small className="eyebrow">THE WORLD OF MUSIC</small><h1 className="page-heading">Find your <em>frequency.</em></h1><p className="sub">Search real tracks and artists. No placeholder playlists.</p>
    <form className="search" role="search" onSubmit={e => { e.preventDefault(); void run(query); }}><span>⌕</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Songs, artists, albums, moods…" aria-label="Search music" /><button type="submit" disabled={busy}>{busy ? 'Searching…' : 'Search'}</button></form>
    {suggestions.length > 0 && <div className="suggestions">{suggestions.map(item => <button key={item} onClick={() => void run(item)}>⌕ <span>{item}</span> ↗</button>)}</div>}
    {recentTerms.length > 0 && <div className="recent-terms"><span>Recent searches</span>{recentTerms.map(term => <button key={term} onClick={() => void run(term)}>{term}</button>)}</div>}
    {error && <div className="notice" role="alert">{error}<button onClick={() => void run(query)}>Retry</button></div>}
    <div className="section-title results-heading"><div><small className="eyebrow">YOUR RESULTS</small><h2>{result ? `Results for “${query}”` : 'Start exploring'}</h2></div>{result && <span>{songs.length} songs · {result.artists.length} artists</span>}</div>
    <div className="filter-tabs"><button className={filter === 'songs' ? 'active' : ''} onClick={() => setFilter('songs')}>Songs</button><button className={filter === 'artists' ? 'active' : ''} onClick={() => setFilter('artists')}>Artists</button></div>
    {busy && <div className="skeleton-row">{Array.from({ length: 5 }, (_, i) => <div className="sk" key={i} />)}</div>}
    {!busy && filter === 'songs' && songs.length > 0 && <div className="result-list">{songs.map(song => <div className="result-row" key={song.videoId}><button className="result-play" onClick={() => v.currentId === song.videoId ? v.toggle() : v.play(song, songs)} aria-label={`Play ${song.name}`}><img src={song.thumb} alt="" loading="lazy" /><span>{v.currentId === song.videoId && v.playing ? 'Ⅱ' : '▶'}</span></button><button className="result-info" onClick={() => v.currentId === song.videoId ? v.toggle() : v.play(song, songs)}><b>{song.name}</b><span>{song.artist}</span></button><span className="result-duration">{fmt(song.duration)}</span><LikeButton liked={v.liked.has(song.videoId)} onToggle={() => v.toggleLike(song)} /></div>)}</div>}
    {!busy && filter === 'artists' && (result?.artists.length ?? 0) > 0 && <div className="artist-grid">{result!.artists.map(artist => <button key={artist.name} onClick={() => void run(artist.name)}><img src={artist.thumb} alt="" loading="lazy" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} /><b>{artist.name}</b><span>Search artist tracks ↗</span></button>)}</div>}
    {!busy && result && (filter === 'songs' ? songs.length === 0 : result.artists.length === 0) && <div className="empty"><span>♫</span><b>No {filter} found</b><p>Try a different title, artist, or spelling.</p></div>}
    {!result && !busy && !error && <div className="discover-empty"><span>♫</span><b>What are you in the mood for?</b><p>Search above or pick a popular genre.</p><div>{GENRES.slice(0, 6).map(genre => <button key={genre} onClick={() => void run(genre + ' songs')}>{genre}</button>)}</div></div>}
  </section>;
}

function Library({ play, toggle, liked, toggleLike, currentId, playing, likedList, recent }: ViewProps & { likedList: Song[]; recent: Song[] }) {
  const [mode, setMode] = useState<'liked' | 'recent'>('liked');
  const songs = mode === 'liked' ? likedList : recent;
  return <section className="library-page"><small className="eyebrow">YOUR PERSONAL COLLECTION</small><h1 className="page-heading">Your <em>library.</em></h1><p className="sub">Saved on this device, ready whenever you are.</p><div className="filter-tabs library-tabs"><button className={mode === 'liked' ? 'active' : ''} onClick={() => setMode('liked')}>Liked songs <span>{likedList.length}</span></button><button className={mode === 'recent' ? 'active' : ''} onClick={() => setMode('recent')}>Recently played <span>{recent.length}</span></button></div>
    {songs.length ? <div className="result-list">{songs.map(song => <div className="result-row" key={song.videoId}><button className="result-play" onClick={() => currentId === song.videoId ? toggle() : play(song, songs)} aria-label={`Play ${song.name}`}><img src={song.thumb} alt="" loading="lazy" /><span>{currentId === song.videoId && playing ? 'Ⅱ' : '▶'}</span></button><button className="result-info" onClick={() => currentId === song.videoId ? toggle() : play(song, songs)}><b>{song.name}</b><span>{song.artist}</span></button><span className="result-duration">{fmt(song.duration)}</span>{mode === 'liked' && <LikeButton liked label="Remove from liked songs" onToggle={() => toggleLike(song)} />}</div>)}</div> : <div className="empty"><span>♫</span><b>{mode === 'liked' ? 'Your liked songs live here' : 'Nothing played yet'}</b><p>{mode === 'liked' ? 'Save tracks with the heart button and they will appear here.' : 'Play a song and it will show up in your listening history.'}</p></div>}
  </section>;
}

function SettingsView({ settings, setPreference, clear }: { settings: Settings; setPreference: <K extends keyof Settings>(field: K, value: Settings[K]) => void; clear: () => void }) {
  const resetPreferences = () => {
    if (!window.confirm('Reset appearance and playback preferences to their defaults?')) return;
    setPreference('accent', ACCENTS[0]);
    setPreference('volume', 70);
    setPreference('autoplay', true);
    setPreference('theme', 'dark');
    setPreference('compactPlayer', false);
    setPreference('reduceMotion', false);
    setPreference('ambientBackground', true);
    setPreference('showHomeShelves', true);
    setPreference('showGenres', true);
    setPreference('showNavLabels', true);
    setPreference('lyricsProvider', 'lrclib');
  };
  const toggle = (label: string, description: string, field: 'compactPlayer' | 'reduceMotion' | 'ambientBackground' | 'showHomeShelves' | 'showGenres' | 'showNavLabels' | 'autoplay') => (
    <div className="panel" key={field}><div><b>{label}</b><span>{description}</span></div><button type="button" className={`toggle ${settings[field] ? 'on' : ''}`} role="switch" aria-label={label} aria-checked={settings[field]} onClick={() => setPreference(field, !settings[field])}><i /></button></div>
  );
  return <section className="settings-page"><small className="eyebrow">TUNE THE EXPERIENCE</small><h1 className="page-heading">Settings</h1><p className="sub">Straightforward controls. Your preferences stay in this browser.</p>
    <div className="settings-group"><div className="settings-title"><h2>Appearance</h2><p>Make ValoTune feel like yours.</p></div>
      <div className="panel"><div><b>Theme</b><span>Choose dark, light, or follow your device.</span></div><select className="settings-select" value={settings.theme} onChange={event => setPreference('theme', event.target.value as Settings['theme'])} aria-label="Theme"><option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option></select></div>
      <div className="panel"><div><b>Accent colour</b><span>Used across navigation, highlights, buttons, and playback controls.</span></div><div className="swatches">{ACCENTS.map(color => <button key={color} className={settings.accent === color ? 'on' : ''} style={{ background: color }} onClick={() => setPreference('accent', color)} aria-label={`Accent ${color}`} aria-pressed={settings.accent === color} />)}</div></div>
      {toggle('Ambient background', 'Keep the subtle colour wash behind the page.', 'ambientBackground')}
    </div>
    <div className="settings-group"><div className="settings-title"><h2>Player</h2><p>Choose a comfortable player layout.</p></div>
      {toggle('Compact player', 'Use a shorter bottom player on larger screens.', 'compactPlayer')}
      <div className="panel"><div><b>Default volume</b><span>{settings.volume}%</span></div><div className="panel-slider"><ElasticSlider value={settings.volume} onChange={value => setPreference('volume', value)} ariaLabel="Default volume" /></div></div>
      {toggle('Autoplay next', 'Continue to the next song when a track ends.', 'autoplay')}
    </div>
    <div className="settings-group"><div className="settings-title"><h2>Lyrics</h2><p>Choose where the fullscreen player pulls lyrics from.</p></div>
      <div className="panel"><div><b>Lyrics source</b><span>LRCLIB supports synchronized lyrics. If the chosen source has nothing, the other one is tried automatically.</span></div><select className="settings-select" value={settings.lyricsProvider} onChange={event => setPreference('lyricsProvider', event.target.value as Settings['lyricsProvider'])} aria-label="Lyrics source"><option value="lrclib">LRCLIB (recommended)</option><option value="ytmusic">YouTube Music</option></select></div>
    </div>
    <div className="settings-group"><div className="settings-title"><h2>Home screen</h2><p>Keep only the sections you use.</p></div>
      {toggle('Music shelves', 'Show curated song rows on the home screen.', 'showHomeShelves')}
      {toggle('Explore by mood', 'Show the genre and mood shortcuts.', 'showGenres')}
    </div>
    <div className="settings-group"><div className="settings-title"><h2>Motion & navigation</h2><p>Keep interactions comfortable and readable.</p></div>
      {toggle('Reduce animations', 'Minimise transitions and moving effects.', 'reduceMotion')}
    </div>
    <div className="settings-group"><div className="settings-title"><h2>Data & reset</h2><p>Manage preferences and locally saved listening data.</p></div>
      <div className="panel"><div><b>Clear library</b><span>Remove liked songs and listening history from this browser.</span></div><button className="btn" onClick={() => { if (window.confirm('Clear liked songs and listening history from this browser?')) clear(); }}>Clear data</button></div>
      <div className="panel"><div><b>Reset preferences</b><span>Restore the default appearance and playback options.</span></div><button className="btn" onClick={resetPreferences}>Reset settings</button></div>
    </div>
    <p className="about">ValoTune uses YouTube Music search and the YouTube player. Playback availability depends on YouTube, regional restrictions, and the track. Settings are saved locally in this browser.</p>
  </section>;
}



function AppDownloads() {
  return <section className="app-downloads">
    <div className="app-download-hero">
      <small className="eyebrow">TAKE YOUR MUSIC WITH YOU</small>
      <h1 className="page-heading">Enjoy ValoTune <em>natively.</em></h1>
      <p className="sub">A more focused listening experience, right on your device. Choose your platform below.</p>
    </div>
    <div className="download-grid">
      <article className="download-card download-ready">
        <div className="download-icon">▣</div>
        <span className="download-platform">ANDROID</span>
        <h2>ValoTune for Android</h2>
        <p>Install the Android APK and keep ValoTune close at hand.</p>
        <a className="download-action" href="https://github.com/Snapix/ValoTune/actions/workflows/android-apk.yml" target="_blank" rel="noreferrer">Get Android APK <span>↗</span></a>
        <small className="download-note">Debug build · Open the latest successful build and download its APK artifact.</small>
      </article>
      <article className="download-card">
        <div className="download-icon">⌘</div>
        <span className="download-platform">LINUX</span>
        <h2>ValoTune for Linux</h2>
        <p>A native desktop package for your Linux machine.</p>
        <span className="download-soon">AppImage · Coming soon</span>
        <small className="download-note">We’ll publish a portable AppImage when the desktop build is ready.</small>
      </article>
      <article className="download-card">
        <div className="download-icon">▦</div>
        <span className="download-platform">WINDOWS</span>
        <h2>ValoTune for Windows</h2>
        <p>A dedicated desktop installer with a familiar app experience.</p>
        <span className="download-soon">EXE installer · Coming soon</span>
        <small className="download-note">The signed Windows installer is not available yet.</small>
      </article>
    </div>
    <p className="download-footnote">Already installed ValoTune? This download page stays on the website and is hidden inside the installed app.</p>
  </section>;
}
