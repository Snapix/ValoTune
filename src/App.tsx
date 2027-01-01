import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Dispatch, type SetStateAction } from 'react';
import { Capacitor } from '@capacitor/core';
import ElasticSlider from './components/ElasticSlider';
import FloatingNavDock from './components/FloatingNavDock';
import { SmartGlassLens, SmartGlassSurface } from './components/SmartGlass';
import LikeButton from './components/LikeButton';
import Magnet from './components/Magnet';
import PosterImage from './components/PosterImage';
import FullscreenPlayer from './components/FullscreenPlayer';
import { PlayIcon, PauseIcon, VolumeIcon, NextIcon, PreviousIcon } from './components/PlayerIcons';
import Home from './Home';
import Discover from './components/Discover';
import ArtistView, { type ArtistSelection } from './components/ArtistView';
import DeviceSync from './components/DeviceSync';
import AppDownloads from './components/AppDownloads';
import NativeAppPopup from './components/NativeAppPopup';
import { type ViewProps } from './shared';
import { usePlayer } from './player';
import { useLocal } from './store';
import { contrastRatio, paletteToCssVars, pickMaterialPalette } from './components/materialPalette';
import {
  IMMERSIVE_LYRICS_DEFAULTS_FLAT,
  IMMERSIVE_PRESETS,
  configToFlatPatch,
  detectActivePresetId,
  extractImmersiveConfig,
} from './utils/immersiveLyricsConfig';
import { clearLyricsCache } from './utils/lyricsCache';
import { resolveGlassTier, useWebGLChrome, useWebGLDock, type ResolvedGlassTier } from './utils/glassPerf';
import { fmt, type Settings, type Song } from './types';

const ACCENTS = ['#a3a3a3', '#8b5cf6', '#ec4899', '#22d3ee', '#34d399', '#f59e0b', '#f43f5e'];
const TABS = ['Home', 'Library', 'Discover', 'Settings', 'App'];
type Playlist = { id: string; name: string; songs: Song[]; createdAt: string; updatedAt: string };
const key = (song: Song) => song.videoId;

export default function App() {
  const [tab, setTab] = useState(() => window.location.pathname.startsWith('/settings/') ? 3 : 0);
  const [homeRefresh, setHomeRefresh] = useState(0);
  const [onboardingDone, setOnboardingDone] = useState(() => localStorage.getItem('vt:onboarding-complete') === 'true');
  const nativeApp = Capacitor.isNativePlatform();
  const showAppMenu = !nativeApp;
  const navItems = (showAppMenu ? TABS : TABS.slice(0, 4)).map(label => ({ label }));
  const [pendingSearch, setPendingSearch] = useState('');
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => setSystemDark(scheme.matches);
    scheme.addEventListener?.('change', onScheme);
    return () => scheme.removeEventListener?.('change', onScheme);
  }, []);
  const [settings, setSettings] = useLocal<Settings>('vt:settings', { accent: ACCENTS[0], volume: 70, autoplay: true, theme: 'dark', compactPlayer: false, playerControls: 'liquid', glassQuality: 'auto', reduceMotion: false, ambientBackground: true, showHomeShelves: true, showGenres: true, showNavLabels: true, lyricsProvider: 'auto', sleepTimer: 'off', skipUnavailable: true, keyboardShortcuts: true, lyricsAutoScroll: true, lyricsSyncOffset: 0, saveListeningHistory: true, keepScreenAwake: false, showRecentlyPlayed: true, lyricsFontSize: 'medium', lyricsAlignment: 'left', amoledBlack: false, highContrast: false, saveSearchHistory: true, resumeQueue: true, ...IMMERSIVE_LYRICS_DEFAULTS_FLAT });
  const [liked, setLiked] = useLocal<Song[]>('vt:liked', []);
  const [recent, setRecent] = useLocal<Song[]>('vt:recent', []);
  const [playlists, setPlaylists] = useLocal<Playlist[]>('vt:playlists', []);
  const [toast, setToast] = useState('');
  const lastAudibleVolume = useRef(settings.volume || 70);
  const [fullscreenPlayer, setFullscreenPlayer] = useState(false);
  const [artistStack, setArtistStack] = useState<ArtistSelection[]>([]);
  const toastTimer = useRef<number | undefined>(undefined);
  const footerRef = useRef<HTMLElement>(null);
  const openArtist = useCallback((artist: ArtistSelection) => {
    const cleanName = artist.name?.trim();
    if (!cleanName && !artist.artistId) return;
    setFullscreenPlayer(false);
    setArtistStack((prev) => {
      const top = prev[prev.length - 1];
      if (top && ((artist.artistId && top.artistId === artist.artistId) || (!artist.artistId && top.name.toLowerCase() === cleanName.toLowerCase()))) {
        return prev;
      }
      return [...prev, { ...artist, name: cleanName || 'Artist' }];
    });
  }, []);
  const popArtist = useCallback(() => {
    setArtistStack((prev) => prev.slice(0, -1));
  }, []);
  const activeArtist = artistStack.length ? artistStack[artistStack.length - 1] : null;
  const notify = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2600);
  }, []);
  useEffect(() => {
    const syncedName = localStorage.getItem('vt:sync-welcome');
    if (!syncedName) return;
    localStorage.removeItem('vt:sync-welcome');
    notify(`Welcome, ${syncedName}! Your ValoTune is ready.`);
  }, [notify]);
  const onPlayed = useCallback((song: Song) => { if (settings.saveListeningHistory) setRecent(items => [song, ...items.filter(item => item.videoId !== song.videoId)].slice(0, 50)); }, [setRecent, settings.saveListeningHistory]);
  const player = usePlayer(settings.volume, settings.autoplay, onPlayed, notify, settings.skipUnavailable, settings.resumeQueue);
  const setPreference = useCallback(<K extends keyof Settings,>(field: K, value: Settings[K]) => setSettings(current => ({ ...current, [field]: value })), [setSettings]);
  useEffect(() => {
    if (settings.lyricsProvider === 'lrclib' && localStorage.getItem('vt:lyrics-provider-choice') !== 'custom') {
      setPreference('lyricsProvider', 'auto');
      localStorage.setItem('vt:lyrics-provider-choice', 'custom');
    }
  }, []);
  useEffect(() => {
    try {
      if (localStorage.getItem('vt:player-controls-v2') !== 'done') {
        setPreference('playerControls', 'liquid');
        localStorage.setItem('vt:player-controls-v2', 'done');
      }
    } catch { /* storage may be unavailable */ }
  }, []);
  useEffect(() => {
    if (!settings.keepScreenAwake || !player.playing) return;
    const wakeLockApi = (navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    if (!wakeLockApi) return;
    let lock: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    const requestLock = async () => { try { const next = await wakeLockApi.request('screen'); if (cancelled || document.visibilityState !== 'visible') await next.release(); else lock = next; } catch { /* Wake Lock is unavailable or blocked by the browser. */ } };
    void requestLock();
    const onVisibility = () => { if (document.visibilityState === 'visible' && !lock && !cancelled) void requestLock(); else if (document.visibilityState === 'hidden' && lock) { const previous = lock; lock = null; void previous.release(); } };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onVisibility); if (lock) void lock.release(); };
  }, [settings.keepScreenAwake, player.playing]);
  useEffect(() => {
    if (settings.sleepTimer === 'off' || settings.sleepTimer === 'end') return;
    const timer = window.setTimeout(() => {
      player.pause();
      setPreference('sleepTimer', 'off');
      notify('Sleep timer finished.');
    }, Number(settings.sleepTimer) * 60_000);
    return () => window.clearTimeout(timer);
  }, [settings.sleepTimer, player.pause, notify, setPreference]);
  useEffect(() => {
    if (settings.sleepTimer === 'end' && player.current && player.duration > 0 && player.time >= player.duration - 1) {
      player.pause();
      setPreference('sleepTimer', 'off');
      notify('Sleep timer finished at the end of the song.');
    }
  }, [settings.sleepTimer, player.current, player.duration, player.time, player.pause, notify, setPreference]);
  useEffect(() => {
    if (!settings.keyboardShortcuts) return;
    if (settings.volume > 0) lastAudibleVolume.current = settings.volume;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (document.querySelector('.kl3d-root')) return;
      if (event.code === 'Space') { event.preventDefault(); player.toggle(); }
      else if (event.key === 'ArrowRight' && player.current) { event.preventDefault(); player.seek(Math.min(player.duration || Infinity, player.time + 5)); }
      else if (event.key === 'ArrowLeft' && player.current) { event.preventDefault(); player.seek(Math.max(0, player.time - 5)); }
      else if (event.key.toLowerCase() === 'm') {
        event.preventDefault();
        if (settings.volume > 0) { lastAudibleVolume.current = settings.volume; changeVolume(0); }
        else changeVolume(lastAudibleVolume.current || 70);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settings.keyboardShortcuts, settings.volume, player.toggle, player.seek, player.current, player.duration, player.time]);
  const likedIds = useMemo(() => new Set(liked.map(key)), [liked]);
  const toggleLike = useCallback((song: Song) => {
    setLiked(items => items.some(item => key(item) === key(song)) ? items.filter(item => key(item) !== key(song)) : [song, ...items]);
  }, [setLiked]);
  const theme = settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;
  const activePalette = useMemo(
    () => pickMaterialPalette(player.current?.videoId || '', theme),
    [player.current?.videoId, theme]
  );
  const immersiveConfig = useMemo(() => extractImmersiveConfig(settings), [settings]);
  const glassTier = useMemo(() => resolveGlassTier(settings.glassQuality), [settings.glassQuality]);
  useEffect(() => {
    const isAmoled = settings.amoledBlack && theme === 'dark';
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.amoled = isAmoled ? 'true' : 'false';
    root.dataset.highContrast = settings.highContrast ? 'true' : 'false';

    const vars = paletteToCssVars(activePalette, isAmoled);
    for (const [prop, val] of Object.entries(vars)) {
      root.style.setProperty(prop, val);
    }
    // When no song is playing and user chose a custom swatch, apply it with an accessible on-primary ink
    const accentLower = settings.accent ? settings.accent.toLowerCase() : '';
    const customAccent = Boolean(accentLower && accentLower !== '#a3a3a3' && accentLower !== '#8b5cf6' && accentLower !== '#d0bcff');
    if (!player.current && customAccent) {
      root.style.setProperty('--m3-primary', settings.accent);
      const darkInk = '#1C1B1F';
      const lightInk = '#FFFFFF';
      const onPrimary = contrastRatio(settings.accent, darkInk) >= contrastRatio(settings.accent, lightInk) ? darkInk : lightInk;
      root.style.setProperty('--m3-on-primary', onPrimary);
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', vars['--m3-surface-dim']);
  }, [theme, settings.amoledBlack, settings.highContrast, settings.accent, activePalette, player.current]);
  useEffect(() => {
    if (settings.accent.toLowerCase() === '#8b5cf6') setSettings(current => ({ ...current, accent: '#a3a3a3' }));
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
  const clickOrigin = useRef<DOMRect | null>(null);
  useEffect(() => {
    const captureOrigin = (event: MouseEvent | TouchEvent) => {
      const target = event.target as HTMLElement | null;
      const source = target?.closest('button, [role="button"], .dc-card, .accordion-item');
      if (!source) return;
      const image = source.querySelector('img') as HTMLImageElement | null;
      const rect = (image || source).getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) clickOrigin.current = rect;
    };
    document.addEventListener('click', captureOrigin, true);
    document.addEventListener('touchend', captureOrigin, true);
    return () => {
      document.removeEventListener('click', captureOrigin, true);
      document.removeEventListener('touchend', captureOrigin, true);
    };
  }, []);
  const playWithFlight = useCallback((track: Song, queue?: Song[]) => {
    const origin = clickOrigin.current;
    clickOrigin.current = null;
    player.play(track, queue);
    if (!origin || settings.reduceMotion) return;

    // Wait for React to paint the newly selected track in the mini-player.
    requestAnimationFrame(() => requestAnimationFrame(async () => {
      const destination = document.querySelector('.np-open img') as HTMLImageElement | null;
      if (!destination || !destination.isConnected) return;
      const end = destination.getBoundingClientRect();
      if (!end.width || !end.height) return;

      const ghost = document.createElement('img');
      ghost.alt = '';
      ghost.decoding = 'async';
      ghost.draggable = false;
      const fallback = track.thumb;
      const highResolution = `https://img.youtube.com/vi/${track.videoId}/maxresdefault.jpg`;
      ghost.src = highResolution;
      ghost.onerror = () => { ghost.onerror = null; ghost.src = fallback; };
      Object.assign(ghost.style, {
        position: 'fixed', zIndex: '10050', left: `${origin.left}px`, top: `${origin.top}px`,
        width: `${origin.width}px`, height: `${origin.height}px`, objectFit: 'cover',
        borderRadius: '12px', pointerEvents: 'none', margin: '0',
        boxShadow: '0 14px 42px rgba(0,0,0,.38)', willChange: 'transform, opacity',
        transform: 'translate3d(0,0,0)', backfaceVisibility: 'hidden'
      });
      document.body.appendChild(ghost);
      try { await ghost.decode(); } catch { /* fallback image may still be loading */ }
      if (!ghost.isConnected) return;

      const dx = end.left + end.width / 2 - (origin.left + origin.width / 2);
      const dy = end.top + end.height / 2 - (origin.top + origin.height / 2);
      const sx = Math.max(.05, end.width / origin.width);
      const sy = Math.max(.05, end.height / origin.height);
      const animation = ghost.animate([
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1, offset: 0 },
        { transform: `translate3d(${dx * .24}px,${dy * .24 - 34}px,0) scale(${1 + (sx - 1) * .24},${1 + (sy - 1) * .24})`, opacity: 1, offset: .24 },
        { transform: `translate3d(${dx * .68}px,${dy * .68 - 48}px,0) scale(${1 + (sx - 1) * .68},${1 + (sy - 1) * .68})`, opacity: 1, offset: .68 },
        { transform: `translate3d(${dx}px,${dy}px,0) scale(${sx},${sy})`, opacity: .96, offset: 1 }
      ], { duration: 1250, easing: 'cubic-bezier(.18,.72,.22,1)', fill: 'forwards' });
      animation.onfinish = () => ghost.remove();

      destination.classList.remove('np-arrival');
      void destination.offsetWidth;
      destination.classList.add('np-arrival');
      window.setTimeout(() => destination.classList.remove('np-arrival'), 760);
    }));
  }, [player.play, settings.reduceMotion]);
    const view: ViewProps = { play: playWithFlight, toggle: player.toggle, liked: likedIds, toggleLike, currentId: player.current?.videoId, playing: player.playing, onOpenArtist: openArtist };
  const changeVolume = (v: number) => { setPreference('volume', v); player.setVolume(v); };
  const song = player.current;
  const openFs = () => setFullscreenPlayer(true);

  return <div className="app" data-player-layout={settings.compactPlayer ? 'compact' : 'default'} data-reduce-motion={settings.reduceMotion ? 'true' : 'false'} data-ambient={settings.ambientBackground ? 'true' : 'false'} data-glass-tier={glassTier}>
    {!onboardingDone && <div className="onboarding-overlay"><Onboarding accent={settings.accent} setAccent={value => setPreference('accent', value)} onComplete={() => { localStorage.setItem('vt:onboarding-complete', 'true'); setOnboardingDone(true); }} /></div>}
    <header className="top">
      <div className="brand-glass lg-css-surface" data-glass-css="true">
        <button className="brand is-glass" onClick={() => { setArtistStack([]); if (tab === 0) setHomeRefresh(n => n + 1); else setTab(0); }} aria-label="ValoTune home"><span className="logo"><img className="logo-bloub" src="/valotune-icon.svg" alt="" aria-hidden="true" /></span><span>valo<span className="brand-light">tune</span></span></button>
      </div>
    </header>
    <main className="content" key={activeArtist ? `artist:${activeArtist.artistId || activeArtist.name}` : tab}>
      {activeArtist ? (
        <ArtistView {...view} artist={activeArtist} onBack={popArtist} onOpenArtist={openArtist} notify={notify} />
      ) : (
        <>
          {tab === 0 && <Home {...view} refreshToken={homeRefresh} likedList={liked} recent={recent} reduceMotion={settings.reduceMotion} showHomeShelves={settings.showHomeShelves} showGenres={settings.showGenres} showRecentlyPlayed={settings.showRecentlyPlayed} onExplore={term => { setArtistStack([]); setPendingSearch(term); setTab(2); }} />}
          {tab === 1 && <Library {...view} likedList={liked} recent={recent} playlists={playlists} setPlaylists={setPlaylists} notify={notify} glassTier={glassTier} />}
          {tab === 2 && <Discover {...view} notify={notify} initialQuery={pendingSearch} onConsumed={() => setPendingSearch('')} saveSearchHistory={settings.saveSearchHistory} glassTier={glassTier} />}
          {tab === 3 && <SettingsView settings={settings} glassTier={glassTier} setPreference={setPreference} clear={() => { setLiked([]); setRecent([]); notify('Library cleared.'); }} notifySettingsCleared={() => notify('Search history cleared.')} notify={notify} />}
          {tab === 4 && showAppMenu && <AppDownloads glassTier={glassTier} />}
        </>
      )}
    </main>
    <div className="yt-host" aria-hidden="true"><div ref={player.host} /></div>
    {song && <footer ref={footerRef} className="player" aria-label="Music player" onClick={event => { if (!(event.target as HTMLElement).closest('button,input,label')) openFs(); }}>
      <div className="np">
        <div className="np-open">
          <button type="button" className="np-cover-btn" onClick={openFs} aria-label="Open fullscreen player">
            <PosterImage src={song.thumb} videoId={song.videoId} titleText={song.name} artistName={song.artist} fallbackText={song.name} size={160} alt="" loading="eager" />
          </button>
          <div className="np-text">
            <button type="button" className="np-title-btn" onClick={openFs} aria-label="Open fullscreen player">
              <b title={song.name}>{song.name}</b>
            </button>
            <button
              type="button"
              className="artist-inline-link np-artist-link"
              onClick={() => openArtist({ name: song.artist, artistId: song.artistId })}
              aria-label={`View artist ${song.artist}`}
            >
              {song.artist}
            </button>
          </div>
        </div>
        <LikeButton liked={likedIds.has(song.videoId)} onToggle={() => toggleLike(song)} />
      </div>
      <div className="controls">
        <div className="buttons">
          <button className="icon-btn player-control" onClick={player.prev} aria-label="Previous track"><PreviousIcon size={20} /></button>
          <Magnet padding={44} magnetStrength={5.2} maxOffset={6}>
            <button className="play-btn" onClick={player.toggle} aria-label={player.playing ? 'Pause' : 'Play'}>{player.playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}</button>
          </Magnet>
          <button className="icon-btn player-control" onClick={player.next} aria-label="Next track"><NextIcon size={20} /></button>
        </div>
        <div className="seek"><span>{fmt(player.time)}</span><ElasticSlider value={player.time} maxValue={Math.max(1, player.duration)} onChange={player.seek} commitOnEnd wavy playing={player.playing} ariaLabel="Seek through track" /><span>{fmt(player.duration)}</span></div>
      </div>
      <div className="volume"><VolumeIcon size={20} aria-hidden="true" /><ElasticSlider value={settings.volume} onChange={changeVolume} ariaLabel="Playback volume" /></div>
    </footer>}
    {fullscreenPlayer && song && <FullscreenPlayer player={player} song={song} liked={likedIds.has(song.videoId)} onLike={() => toggleLike(song)} playlists={playlists} onAddToPlaylist={(playlistId) => { setPlaylists(items => items.map(item => item.id === playlistId && !item.songs.some(track => track.videoId === song.videoId) ? { ...item, songs: [...item.songs, song], updatedAt: new Date().toISOString() } : item)); notify('Added to playlist.'); }} onCreatePlaylist={(name) => { const clean = name.trim().slice(0, 48); if (!clean) return; const created = { id: crypto.randomUUID(), name: clean, songs: [song], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }; setPlaylists(items => [...items, created]); notify(`Created “${clean}” and added the song.`); }} volume={settings.volume} onVolume={changeVolume} provider={settings.lyricsProvider} lyricsAutoScroll={settings.lyricsAutoScroll} lyricsSyncOffset={settings.lyricsSyncOffset} lyricsFontSize={settings.lyricsFontSize} lyricsAlignment={settings.lyricsAlignment} accentColor={activePalette.primary} themeMode={theme} amoled={settings.amoledBlack && theme === 'dark'} playerControls={settings.playerControls} glassTier={glassTier} immersiveConfig={immersiveConfig} onOpenArtist={openArtist} onClose={() => setFullscreenPlayer(false)} />}
    <FloatingNavDock
      items={navItems}
      activeIndex={tab}
      showLabels={settings.showNavLabels}
      useWebGL={useWebGLDock(glassTier)}
      onChange={index => {
        setArtistStack([]);
        if (index === 0 && tab === 0) setHomeRefresh(n => n + 1);
        else setTab(index);
      }}
    />
    <NativeAppPopup
      enabled={showAppMenu && onboardingDone && tab !== 4 && !fullscreenPlayer}
      hasPlayerBar={Boolean(song)}
      onOpenApps={() => {
        setArtistStack([]);
        setTab(4);
      }}
    />
    {toast && <div className="toast" role="status">{toast}</div>}
  </div>;
}


function Onboarding({ accent, setAccent, onComplete }: { accent: string; setAccent: (value: string) => void; onComplete: () => void }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(() => localStorage.getItem('vt:username') || '');
  const [choiceConfirmed, setChoiceConfirmed] = useState(false);
  const [settingUp, setSettingUp] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(6);
  const colours = ['#a3a3a3', '#8b5cf6', '#ec4899', '#22d3ee', '#34d399', '#f59e0b', '#f43f5e', '#fb7185', '#60a5fa', '#c084fc'];
  useEffect(() => {
    if (step !== 4) return;
    const start = Date.now();
    setSecondsLeft(6);
    const timer = window.setInterval(() => setSecondsLeft(Math.max(0, 6 - Math.floor((Date.now() - start) / 1000))), 200);
    return () => window.clearInterval(timer);
  }, [step]);
  const next = () => {
    if (step === 2 && !choiceConfirmed) { setChoiceConfirmed(true); return; }
    if (step === 3) {
      const cleanName = name.trim().slice(0, 24);
      if (!cleanName) return;
      setName(cleanName);
      localStorage.setItem('vt:username', cleanName);
      setSettingUp(true);
      window.setTimeout(() => { setSettingUp(false); setStep(4); }, 1100);
      return;
    }
    setStep(current => Math.min(5, current + 1));
  };
  const titles = ['Welcome', 'A better listening experience', 'Your colour', 'Your name', 'A note from the creator', 'You’re all set'];
  return <main className="onboarding" style={{ '--onboard-accent': accent } as CSSProperties}>
    <div className="onboard-top"><span className="onboard-brand"><img src="/valotune-icon.svg" alt="" /> valo<span>tune</span></span><span className="onboard-count">{step + 1} / 6</span></div>
    <div className="onboard-progress" aria-label={`Step ${step + 1} of 6`}>{titles.map((title, i) => <i key={title} className={i <= step ? 'complete' : ''} />)}</div>
    <section className="onboard-card" key={step}>
      <small className="eyebrow">VALOTUNE · QUICK SETUP</small>
      {step === 0 && <div className="onboard-welcome"><img className="onboard-mark" src="/valotune-icon.svg" alt="ValoTune icon" /><h1>Welcome to <em>ValoTune.</em></h1><p>Your music, your space. Let’s make it yours.</p></div>}
      {step === 1 && <div><h1>Music without the noise.</h1><p>ValoTune is an ad-free, privacy-conscious music player you can use every day. No account or login required.</p><div className="onboard-points"><span>✦ No ads</span><span>◈ No login required</span><span>♫ Made for daily listening</span></div></div>}
      {step === 2 && <div><h1>Choose your <em>accent colour.</em></h1><p>Pick the colour you want to see across your player and controls.</p><div className="onboard-colours">{colours.map(colour => <button key={colour} type="button" style={{ background: colour }} className={accent.toLowerCase() === colour.toLowerCase() ? 'selected' : ''} aria-label={`Choose ${colour}`} aria-pressed={accent.toLowerCase() === colour.toLowerCase()} onClick={() => { setAccent(colour); setChoiceConfirmed(true); }} />)}</div>{choiceConfirmed && <p className="onboard-confirm">Great choice! That colour is yours.</p>}</div>}
      {step === 3 && <div><h1>What should we <em>call you?</em></h1><p>Choose a name for your ValoTune welcome. It stays on this device.</p><input className="onboard-name" value={name} maxLength={24} autoFocus placeholder="Your name" onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && name.trim()) next(); }} /></div>}
      {step === 4 && <div className="onboard-creator"><h1>A little about <em>the creator.</em></h1><p className="creator-copy">ValoTune is made by <b>Snappy / Girish</b>.</p><p className="creator-copy">I use AI to build useful websites and apps that help people escape privacy tracking and adware. I also make manual changes as I learn, experiment, and improve along the way.</p><p className="creator-signoff">Built independently, improved continuously.</p><div className="reading-timer">{secondsLeft > 0 ? `Please take a moment to read · ${secondsLeft}s` : 'Thanks for reading.'}</div></div>}
      {step === 5 && <div className="onboard-welcome"><div className="onboard-ready">♫</div><h1>Welcome, <em>{name.trim() || 'listener'}</em>, to ValoTune!</h1><p>Your setup is complete. Find something worth listening to.</p></div>}
      {settingUp && <div className="onboard-loading"><span className="onboard-spinner" /><b>Setting up your profile…</b><small>This may take a few seconds.</small></div>}
    </section>
    {!settingUp && <div className="onboard-actions">
      {step > 0 && step < 5 && <button className="onboard-back" onClick={() => setStep(current => current - 1)}>Back</button>}
      {step === 5
        ? <button className="onboard-next" onClick={onComplete}>Start listening <span>→</span></button>
        : <button className="onboard-next" disabled={(step === 2 && !choiceConfirmed) || (step === 3 && !name.trim()) || (step === 4 && secondsLeft > 0)} onClick={next}>{step === 4 ? (secondsLeft > 0 ? `Please read · ${secondsLeft}s` : 'Continue') : step === 2 && choiceConfirmed ? 'Great choice · Next' : 'Next'} <span>→</span></button>}
    </div>}
    <p className="onboard-foot">A quick setup. Under 60 seconds.</p>
  </main>;
}

function Library({ play, toggle, liked, toggleLike, currentId, playing, onOpenArtist, likedList, recent, playlists, setPlaylists, notify, glassTier }: ViewProps & { likedList: Song[]; recent: Song[]; playlists: Playlist[]; setPlaylists: Dispatch<SetStateAction<Playlist[]>>; notify: (message: string) => void; glassTier: ResolvedGlassTier }) {
  const webglChrome = useWebGLChrome(glassTier);
  const [mode, setMode] = useState<'playlists' | 'liked' | 'recent'>('playlists');
  const [activePlaylist, setActivePlaylist] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const selected = playlists.find(item => item.id === activePlaylist) || null;
  const songs = mode === 'liked' ? likedList : mode === 'recent' ? recent : selected?.songs || [];
  const createPlaylist = () => {
    const name = newName.trim().slice(0, 48);
    if (!name) return;
    const playlist = { id: crypto.randomUUID(), name, songs: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    setPlaylists(items => [...items, playlist]);
    setNewName('');
    setMode('playlists');
    setActivePlaylist(playlist.id);
    notify('Playlist created.');
  };
  const removePlaylist = (playlist: Playlist) => {
    if (!window.confirm(`Delete “${playlist.name}”? Songs in your liked songs and history will not be affected.`)) return;
    setPlaylists(items => items.filter(item => item.id !== playlist.id));
    if (activePlaylist === playlist.id) setActivePlaylist(null);
    notify('Playlist deleted.');
  };
  const removeSong = (song: Song) => {
    if (!selected) return;
    setPlaylists(items => items.map(item => item.id === selected.id ? { ...item, songs: item.songs.filter(track => track.videoId !== song.videoId), updatedAt: new Date().toISOString() } : item));
    notify('Removed from playlist.');
  };
  const renamePlaylist = () => {
    const name = renameValue.trim().slice(0, 48);
    if (!selected || !name) return;
    setPlaylists(items => items.map(item => item.id === selected.id ? { ...item, name, updatedAt: new Date().toISOString() } : item));
    setRenaming(false);
    notify('Playlist renamed.');
  };
  return <section className="library-page">
    <div className="library-heading"><div><small className="eyebrow">YOUR COLLECTION</small><h1>Library</h1><p>Playlists, liked songs and listening history.</p></div></div>
    <div className="library-glass-group">
      <SmartGlassSurface
        webgl={webglChrome}
        width="min(420px, calc(100vw - 32px))"
        height={48}
        borderRadius={36}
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
        <div className="filter-tabs library-tabs is-glass">
          <button type="button" className={mode === 'playlists' ? 'active' : ''} onClick={() => { setMode('playlists'); setActivePlaylist(null); }}>Playlists <span>{playlists.length}</span></button>
          <button type="button" className={mode === 'liked' ? 'active' : ''} onClick={() => { setMode('liked'); setActivePlaylist(null); }}>Liked songs <span>{likedList.length}</span></button>
          <button type="button" className={mode === 'recent' ? 'active' : ''} onClick={() => { setMode('recent'); setActivePlaylist(null); }}>Recently played <span>{recent.length}</span></button>
        </div>
        <SmartGlassLens
          webgl={webglChrome}
          control="tabs"
          count={3}
          value={mode === 'playlists' ? 0 : mode === 'liked' ? 1 : 2}
          onChange={i => {
            setMode(i === 0 ? 'playlists' : i === 1 ? 'liked' : 'recent');
            setActivePlaylist(null);
          }}
        />
      </SmartGlassSurface>
    </div>
    {mode === 'playlists' && !selected && <>
      <form className="playlist-create" onSubmit={event => { event.preventDefault(); createPlaylist(); }}>
        <input value={newName} onChange={event => setNewName(event.target.value)} maxLength={48} placeholder="Name your new playlist" aria-label="New playlist name" />
        <button className="btn sync-primary" type="submit" disabled={!newName.trim()}>＋ Create playlist</button>
      </form>
      {playlists.length ? <div className="playlist-grid">{playlists.map(playlist => <article className="playlist-card" key={playlist.id}>
        <button className="playlist-card-main" onClick={() => setActivePlaylist(playlist.id)}><span className="playlist-cover">♫</span><b>{playlist.name}</b><small>{playlist.songs.length} {playlist.songs.length === 1 ? 'song' : 'songs'}</small></button>
        <div className="playlist-card-actions"><Magnet padding={56} magnetStrength={4.8} maxOffset={9} disabled={!playlist.songs.length} style={{ flex: 1 }}><button className="btn" style={{ width: '100%' }} onClick={() => playlist.songs.length ? play(playlist.songs[0], playlist.songs) : notify('Add songs to this playlist first.')}>▶ Play</button></Magnet><button className="btn danger-btn" onClick={() => removePlaylist(playlist)} aria-label={`Delete ${playlist.name}`}>Delete</button></div>
      </article>)}</div> : <div className="empty"><span>♫</span><b>Create your first playlist</b><p>Make collections for every mood, moment or journey.</p></div>}
    </>}
    {mode === 'playlists' && selected && <>
      <div className="playlist-detail-heading"><button className="btn" onClick={() => setActivePlaylist(null)}>← All playlists</button><div className="playlist-detail-copy">{renaming ? <form onSubmit={event => { event.preventDefault(); renamePlaylist(); }}><input value={renameValue} onChange={event => setRenameValue(event.target.value)} maxLength={48} aria-label="Playlist name" /><button className="btn" type="submit">Save</button><button className="btn" type="button" onClick={() => setRenaming(false)}>Cancel</button></form> : <><h2>{selected.name}</h2><span>{selected.songs.length} songs</span></>}</div><div className="playlist-detail-actions"><button className="btn" onClick={() => { setRenameValue(selected.name); setRenaming(true); }}>Rename</button><button className="btn danger-btn" onClick={() => removePlaylist(selected)}>Delete</button><Magnet padding={58} magnetStrength={4.8} maxOffset={9} disabled={!selected.songs.length}><button className="btn sync-primary" disabled={!selected.songs.length} onClick={() => play(selected.songs[0], selected.songs)}>▶ Play all</button></Magnet></div></div>
      {selected.songs.length ? <div className="result-list">{selected.songs.map(song => <div className="result-row" key={song.videoId}><button className="result-play" onClick={() => currentId === song.videoId ? toggle() : play(song, selected.songs)} aria-label={`Play ${song.name}`}><PosterImage src={song.thumb} videoId={song.videoId} titleText={song.name} artistName={song.artist} fallbackText={song.name} size={200} alt="" /><span>{currentId === song.videoId && playing ? 'Ⅱ' : '▶'}</span></button><div className="result-info"><button type="button" className="result-title-btn" onClick={() => currentId === song.videoId ? toggle() : play(song, selected.songs)}><b>{song.name}</b></button><button type="button" className="artist-inline-link" onClick={() => onOpenArtist?.({ name: song.artist, artistId: song.artistId })}>{song.artist}</button></div><span className="result-duration">{fmt(song.duration)}</span><button className="btn danger-btn playlist-remove" onClick={() => removeSong(song)} aria-label={`Remove ${song.name} from playlist`}>Remove</button></div>)}</div> : <div className="empty"><span>♫</span><b>This playlist is empty</b><p>Play a song and use “Add to playlist” in the fullscreen player to add it here.</p></div>}
    </>}
    {(mode === 'liked' || mode === 'recent') && (songs.length ? <div className="result-list">{songs.map(song => <div className="result-row" key={song.videoId}><button className="result-play" onClick={() => currentId === song.videoId ? toggle() : play(song, songs)} aria-label={`Play ${song.name}`}><PosterImage src={song.thumb} videoId={song.videoId} titleText={song.name} artistName={song.artist} fallbackText={song.name} size={200} alt="" /><span>{currentId === song.videoId && playing ? 'Ⅱ' : '▶'}</span></button><div className="result-info"><button type="button" className="result-title-btn" onClick={() => currentId === song.videoId ? toggle() : play(song, songs)}><b>{song.name}</b></button><button type="button" className="artist-inline-link" onClick={() => onOpenArtist?.({ name: song.artist, artistId: song.artistId })}>{song.artist}</button></div><span className="result-duration">{fmt(song.duration)}</span>{mode === 'liked' && <LikeButton liked label="Remove from liked songs" onToggle={() => toggleLike(song)} />}</div>)}</div> : <div className="empty"><span>♫</span><b>{mode === 'liked' ? 'Your liked songs live here' : 'Nothing played yet'}</b><p>{mode === 'liked' ? 'Save tracks with the heart button and they will appear here.' : 'Play a song and it will show up in your listening history.'}</p></div>)}
  </section>;
}

function SettingsView({ settings, glassTier, setPreference, clear, notifySettingsCleared, notify }: { settings: Settings; glassTier: ResolvedGlassTier; setPreference: <K extends keyof Settings>(field: K, value: Settings[K]) => void; clear: () => void; notifySettingsCleared: () => void; notify: (message: string) => void }) {
  const webglChrome = useWebGLChrome(glassTier);
  const categories = [
    { id: 'appearance', label: 'Appearance', hint: 'Theme, colour and ambience', icon: '◐' },
    { id: 'player', label: 'Player', hint: 'Player layout and controls', icon: '♫' },
    { id: 'playback', label: 'Playback', hint: 'Volume and autoplay', icon: '▶' },
    { id: 'lyrics', label: 'Lyrics', hint: 'Lyrics provider and display', icon: '≋' },
    { id: 'home', label: 'Home and Discover', hint: 'Shelves and music discovery', icon: '⌂' },
    { id: 'accessibility', label: 'Accessibility', hint: 'Motion and comfort', icon: '◉' },
    { id: 'privacy', label: 'Privacy and Data', hint: 'Local data and reset controls', icon: '⌑' },
    { id: 'backup', label: 'Backup and Sync', hint: 'Export and move your data', icon: '⇧' },
    { id: 'about', label: 'About', hint: 'Version, credits and information', icon: 'ⓘ' },
  ] as const;
  type CategoryId = typeof categories[number]['id'];
  const routeCategory = (): CategoryId | null => {
    const id = window.location.pathname.match(/^\/settings\/([^/]+)/)?.[1];
    return categories.some(item => item.id === id) ? id as CategoryId : null;
  };
  const [active, setActive] = useState<CategoryId | null>(routeCategory);
  const [lyricsTab, setLyricsTab] = useState<'normal' | 'immersive'>('normal');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const sync = () => setActive(routeCategory());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  const navigate = (id: CategoryId | null) => {
    window.history.pushState({ settingsCategory: id }, '', id ? '/settings/' + id : '/settings');
    setActive(id);
  };
  const applyImmersivePatch = (patch: Partial<Settings>) => {
    (Object.keys(patch) as Array<keyof Settings>).forEach(field => {
      const value = patch[field];
      if (value !== undefined) setPreference(field, value as Settings[typeof field]);
    });
  };
  const resetImmersiveLyrics = () => {
    applyImmersivePatch(IMMERSIVE_LYRICS_DEFAULTS_FLAT);
    notify('Immersive 3D lyrics reset to defaults.');
  };
  const resetPreferences = () => {
    if (!window.confirm('Reset appearance and playback preferences to their defaults?')) return;
    setPreference('accent', ACCENTS[0]); setPreference('volume', 70); setPreference('autoplay', true);
    setPreference('theme', 'dark'); setPreference('compactPlayer', false); setPreference('playerControls', 'liquid'); setPreference('glassQuality', 'auto'); setPreference('reduceMotion', false);
    setPreference('ambientBackground', true); setPreference('showHomeShelves', true); setPreference('showGenres', true);
    setPreference('showNavLabels', true); setPreference('lyricsProvider', 'auto');
    setPreference('sleepTimer', 'off'); setPreference('skipUnavailable', true); setPreference('keyboardShortcuts', true);
    setPreference('lyricsAutoScroll', true); setPreference('lyricsSyncOffset', 0); setPreference('saveListeningHistory', true); setPreference('keepScreenAwake', false); setPreference('showRecentlyPlayed', true); setPreference('lyricsFontSize', 'medium'); setPreference('lyricsAlignment', 'left'); setPreference('amoledBlack', false); setPreference('highContrast', false); setPreference('saveSearchHistory', true); setPreference('resumeQueue', true);
    applyImmersivePatch(IMMERSIVE_LYRICS_DEFAULTS_FLAT);
  };
  const toggle = (label: string, description: string, field: 'compactPlayer' | 'reduceMotion' | 'ambientBackground' | 'amoledBlack' | 'highContrast' | 'saveSearchHistory' | 'showHomeShelves' | 'showGenres' | 'showNavLabels' | 'autoplay' | 'skipUnavailable' | 'keyboardShortcuts' | 'lyricsAutoScroll' | 'saveListeningHistory' | 'keepScreenAwake' | 'showRecentlyPlayed' | 'resumeQueue' | 'kl3dNeonEnabled' | 'kl3dStrokeEnabled' | 'kl3dBgDots' | 'kl3dDockAutoHide') => (
    <div className="panel" key={field}><div><b>{label}</b><span>{description}</span></div><button type="button" className={'toggle ' + (settings[field] ? 'on' : '')} role="switch" aria-label={label} aria-checked={settings[field]} onClick={() => setPreference(field, !settings[field])}><i /></button></div>
  );
  const sliderRow = (
    title: string,
    description: string,
    valueLabel: string,
    field: 'kl3dZoom' | 'kl3dPerspective' | 'kl3dDepthSpacing' | 'kl3dSpread' | 'kl3dTilt' | 'kl3dCameraSpeed' | 'kl3dFloatIntensity' | 'kl3dCameraGlide' | 'kl3dGlowIntensity' | 'kl3dWordScale' | 'kl3dDepthBlur' | 'kl3dDepthOpacity',
    min: number,
    max: number
  ) => (
    <div className="panel panel-has-slider" key={field}>
      <div><b>{title}</b><span>{description}</span></div>
      <div className="panel-slider-wrap">
        <span className="settings-value-pill">{valueLabel}</span>
        <div className="panel-slider">
          <ElasticSlider
            value={settings[field]}
            startingValue={min}
            maxValue={max}
            onChange={val => setPreference(field, val)}
            ariaLabel={title}
          />
        </div>
      </div>
    </div>
  );
  const immersiveCfg = extractImmersiveConfig(settings);
  const activePresetId = detectActivePresetId(immersiveCfg);
  const row = (title: string, description: string, control: ReactNode) => <div className="panel" key={title}><div><b>{title}</b><span>{description}</span></div>{control}</div>;
  const glassQualityOptions = ['auto', 'full', 'balanced', 'lite'] as const;
  const glassTierLabel = glassTier === 'full' ? 'Full' : glassTier === 'balanced' ? 'Balanced' : 'Lite';
  const groups: Record<CategoryId, ReactNode> = {
    appearance: <>
      {row('Theme', 'Choose dark, light, or follow your device.', (
        <div className="liquid-seg-glass lg-css-surface" data-glass-css="true" style={{ width: 'min(240px, 100%)', height: 42, borderRadius: 21 }}>
          <div className="liquid-seg-row" role="radiogroup" aria-label="Theme">
            {(['dark', 'light', 'system'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={settings.theme === mode}
                className={settings.theme === mode ? 'active' : ''}
                onClick={() => setPreference('theme', mode)}
              >
                {mode === 'dark' ? 'Dark' : mode === 'light' ? 'Light' : 'System'}
              </button>
            ))}
          </div>
          <span
            className="lg-css-lens"
            aria-hidden="true"
            style={{
              width: 'calc((100% - 8px) / 3)',
              transform: `translate3d(${(settings.theme === 'dark' ? 0 : settings.theme === 'light' ? 1 : 2) * 100}%, 0, 0)`,
            }}
          />
        </div>
      ))}
      {row(
        'Liquid glass quality',
        settings.glassQuality === 'auto'
          ? `Auto (${glassTierLabel}) — adapts GPU effects for smoother FPS on your device.`
          : settings.glassQuality === 'lite'
            ? 'Zero WebGL & blur — fastest FPS with specular CSS glass everywhere.'
            : settings.glassQuality === 'balanced'
              ? 'Smooth 60fps default — live refraction on dock & hero, fast CSS glass on controls.'
              : 'Full WebGL refraction on dock, search, tabs, and player controls.',
        (
          <div className="liquid-seg-glass lg-css-surface is-four" data-glass-css="true" style={{ width: 'min(308px, 100%)', height: 42, borderRadius: 21 }}>
            <div className="liquid-seg-row" role="radiogroup" aria-label="Liquid glass quality">
              {glassQualityOptions.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={settings.glassQuality === mode}
                  className={settings.glassQuality === mode ? 'active' : ''}
                  onClick={() => setPreference('glassQuality', mode)}
                >
                  {mode === 'auto' ? 'Auto' : mode === 'full' ? 'Full' : mode === 'balanced' ? 'Balanced' : 'Lite'}
                </button>
              ))}
            </div>
            <span
              className="lg-css-lens"
              aria-hidden="true"
              style={{
                width: 'calc((100% - 8px) / 4)',
                transform: `translate3d(${Math.max(0, glassQualityOptions.indexOf(settings.glassQuality)) * 100}%, 0, 0)`,
              }}
            />
          </div>
        )
      )}
      {row('Accent colour', 'Used across navigation, highlights, buttons, and playback controls.', <div className="swatches">{ACCENTS.map(color => <button key={color} className={settings.accent === color ? 'on' : ''} style={{ background: color }} onClick={() => setPreference('accent', color)} aria-label={'Accent ' + color} aria-pressed={settings.accent === color} />)}</div>)}
      {toggle('Ambient background', 'Keep the subtle colour wash behind the page.', 'ambientBackground')}{toggle('AMOLED black', 'Use true black surfaces on dark theme to reduce screen power on OLED displays.', 'amoledBlack')}
    </>,
    player: <>
      {row('Fullscreen player controls', 'Switch between translucent Liquid glass controls or solid Material 3 buttons.', (
        <div className="liquid-seg-glass lg-css-surface" data-glass-css="true" style={{ width: 'min(236px, 100%)', height: 42, borderRadius: 21 }}>
          <div className="liquid-seg-row" role="radiogroup" aria-label="Fullscreen player controls">
            <button
              type="button"
              role="radio"
              aria-checked={settings.playerControls === 'liquid'}
              className={settings.playerControls === 'liquid' ? 'active' : ''}
              onClick={() => setPreference('playerControls', 'liquid')}
            >
              Liquid glass
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={settings.playerControls === 'material'}
              className={settings.playerControls === 'material' ? 'active' : ''}
              onClick={() => setPreference('playerControls', 'material')}
            >
              Material
            </button>
          </div>
          <span
            className="lg-css-lens"
            aria-hidden="true"
            style={{
              width: 'calc((100% - 8px) / 2)',
              transform: `translate3d(${(settings.playerControls === 'liquid' ? 0 : 1) * 100}%, 0, 0)`,
            }}
          />
        </div>
      ))}
      {toggle('Compact player', 'Use a shorter bottom player on larger screens.', 'compactPlayer')}
      {toggle('Keep screen awake', 'Prevent the display from sleeping while music is playing when your browser supports it.', 'keepScreenAwake')}
    </>,
    playback: <>
      {row('Default volume', settings.volume + '%', <div className="panel-slider"><ElasticSlider value={settings.volume} onChange={value => setPreference('volume', value)} ariaLabel="Default volume" /></div>)}
      {toggle('Autoplay next', 'Continue to the next song when a track ends.', 'autoplay')}{toggle('Remember queue and position', 'Restore your queue and last playback position after a refresh on this device.', 'resumeQueue')}
      {row('Sleep timer', 'Pause playback after a set time or when the current song ends.', <select className="settings-select" value={settings.sleepTimer} onChange={event => setPreference('sleepTimer', event.target.value as Settings['sleepTimer'])} aria-label="Sleep timer"><option value="off">Off</option><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">60 minutes</option><option value="end">End of current song</option></select>)}
      {toggle('Skip unavailable tracks', 'Automatically move past tracks that YouTube cannot play.', 'skipUnavailable')}
    </>,
    lyrics: <>
      <SmartGlassSurface
        webgl={webglChrome}
        width="min(320px, calc(100vw - 32px))"
        height={48}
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
        className="liquid-tabs-glass settings-subtabs-glass"
      >
        <div className="settings-subtabs is-glass" role="tablist" aria-label="Lyrics settings sections">
          <button
            type="button"
            role="tab"
            aria-selected={lyricsTab === 'normal'}
            className={lyricsTab === 'normal' ? 'active' : ''}
            onClick={() => setLyricsTab('normal')}
          >
            Normal lyrics
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={lyricsTab === 'immersive'}
            className={lyricsTab === 'immersive' ? 'active' : ''}
            onClick={() => setLyricsTab('immersive')}
          >
            Immersive lyrics
          </button>
        </div>
        <SmartGlassLens
          webgl={webglChrome}
          control="tabs"
          count={2}
          value={lyricsTab === 'normal' ? 0 : 1}
          onChange={i => setLyricsTab(i === 0 ? 'normal' : 'immersive')}
        />
      </SmartGlassSurface>

      {lyricsTab === 'normal' ? (
        <div className="settings-subgroup" role="tabpanel" aria-label="Normal lyrics settings">
          {row('Lyrics source', 'Auto races all word-by-word and synced providers simultaneously for the fastest match. Results are cached temporarily in your browser.', <select className="settings-select" value={settings.lyricsProvider} onChange={event => { localStorage.setItem('vt:lyrics-provider-choice', 'custom'); setPreference('lyricsProvider', event.target.value as Settings['lyricsProvider']); }} aria-label="Lyrics source"><option value="auto">Fastest word-by-word (All)</option><option value="lrcmux">LrcMux (word sync)</option><option value="lrcred">lrc.red (TTML word sync)</option><option value="binimum">Binimum (TTML word sync)</option><option value="betterlyrics">BetterLyrics (TTML word sync)</option><option value="unison">Unison (community synced)</option><option value="simpmusic">SimpMusic (video ID)</option><option value="kugou">KuGou (LRC)</option><option value="lyricsdb">LyricsDB</option><option value="zarz">Zarz-LRC (word sync)</option><option value="liriqo">LiriQo (karaoke)</option><option value="lrclib">LRCLIB</option><option value="ytmusic">YouTube Music</option></select>)}
          {toggle('Auto-scroll lyrics', 'Keep the currently sung line centred while playing.', 'lyricsAutoScroll')}
          {row('Lyrics sync offset', (settings.lyricsSyncOffset > 0 ? '+' : '') + settings.lyricsSyncOffset + ' ms', <div className="settings-stepper"><button type="button" aria-label="Decrease lyrics offset" onClick={() => setPreference('lyricsSyncOffset', Math.max(-5000, settings.lyricsSyncOffset - 100))}>−</button><button type="button" aria-label="Increase lyrics offset" onClick={() => setPreference('lyricsSyncOffset', Math.min(5000, settings.lyricsSyncOffset + 100))}>+</button></div>)}
          {row('Lyrics text size', 'Adjust the size of lyric lines.', <select className="settings-select" value={settings.lyricsFontSize} onChange={event => setPreference('lyricsFontSize', event.target.value as Settings['lyricsFontSize'])} aria-label="Lyrics text size"><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select>)}
          {row('Lyrics alignment', 'Choose how lyrics are aligned in the fullscreen player.', <select className="settings-select" value={settings.lyricsAlignment} onChange={event => setPreference('lyricsAlignment', event.target.value as Settings['lyricsAlignment'])} aria-label="Lyrics alignment"><option value="left">Left</option><option value="center">Center</option></select>)}
          {row('Lyrics cache', 'Clear temporarily cached lyrics from this browser to force fresh fetches.', <button type="button" className="btn" onClick={() => { clearLyricsCache(); notify('Lyrics cache cleared.'); }}>Clear lyrics cache</button>)}
        </div>
      ) : (
        <div className="settings-subgroup" role="tabpanel" aria-label="Immersive 3D lyrics settings">
          <div className="settings-presets-head">
            <div>
              <small className="eyebrow">3D SPACE PRESETS</small>
              <p>Quick looks for the fullscreen 3D lyrics stage.</p>
            </div>
            <button type="button" className="btn" onClick={resetImmersiveLyrics}>Reset 3D</button>
          </div>
          <div className="settings-presets">
            {IMMERSIVE_PRESETS.map(preset => (
              <button
                key={preset.id}
                type="button"
                className={'settings-preset-btn ' + (activePresetId === preset.id ? 'active' : '')}
                aria-pressed={activePresetId === preset.id}
                onClick={() => applyImmersivePatch(configToFlatPatch(preset.config))}
              >
                <b>{preset.label}</b>
                <small>{preset.hint}</small>
              </button>
            ))}
          </div>

          <h3 className="settings-subhead">Zoom &amp; camera</h3>
          {sliderRow('Zoom level', 'Move the 3D camera closer to or farther from the active word.', settings.kl3dZoom + '%', 'kl3dZoom', 60, 160)}
          {sliderRow('Perspective depth', 'Lower values create a dramatic wide-angle tunnel; higher values flatten depth.', settings.kl3dPerspective + ' px', 'kl3dPerspective', 420, 1400)}
          {sliderRow('Word spacing (Z depth)', 'Distance between consecutive words along the 3D tunnel.', settings.kl3dDepthSpacing + ' px', 'kl3dDepthSpacing', 650, 1800)}
          {sliderRow('3D spread radius', 'How widely words scatter across left, right, up, and down.', settings.kl3dSpread + '%', 'kl3dSpread', 50, 160)}
          {sliderRow('Camera tilt & roll', 'Intensity of Z/Y rotation angles as the camera swings between words.', settings.kl3dTilt + '%', 'kl3dTilt', 0, 180)}
          {sliderRow('Camera fly speed', 'Multiplier for transition speed when jumping from word to word.', settings.kl3dCameraSpeed + '%', 'kl3dCameraSpeed', 50, 180)}
          {sliderRow('Forward zoom glide', 'How far the camera pushes in while a word is held.', settings.kl3dCameraGlide + '%', 'kl3dCameraGlide', 0, 160)}
          {sliderRow('Breathing float', 'Subtle continuous idle camera sway between jumps.', settings.kl3dFloatIntensity + '%', 'kl3dFloatIntensity', 0, 180)}
          {row('Jump easing curve', 'Motion curve used for 3D camera transitions.', <select className="settings-select" value={settings.kl3dEasing} onChange={event => setPreference('kl3dEasing', event.target.value as Settings['kl3dEasing'])} aria-label="Jump easing curve"><option value="cubic">Balanced cubic</option><option value="expo">Snappy expo</option><option value="smooth">Smooth cinema</option></select>)}

          <h3 className="settings-subhead">Effects &amp; atmosphere</h3>
          {row('Active effect pack', 'Choose which animated text effects cycle across active words.', <select className="settings-select" value={settings.kl3dEffectPack} onChange={event => setPreference('kl3dEffectPack', event.target.value as Settings['kl3dEffectPack'])} aria-label="Active effect pack"><option value="all">All 25 effects</option><option value="expressive">Gradient, Pressure, Fuzzy &amp; Neon</option><option value="clean">Clean minimal</option><option value="glow">Glow &amp; aurora</option><option value="glitch">Glitch &amp; RGB</option><option value="neon">Neon outlines</option><option value="kinetic">Kinetic type</option></select>)}
          {row('Word colour mode', 'Blend track colours, rotate the full neon palette, or keep pure white/silver.', <select className="settings-select" value={settings.kl3dColorMode} onChange={event => setPreference('kl3dColorMode', event.target.value as Settings['kl3dColorMode'])} aria-label="Word colour mode"><option value="dynamic">Dynamic track accent</option><option value="palette">Full neon palette</option><option value="monochrome">Clean monochrome</option></select>)}
          {row('Background atmosphere', 'Backdrop style behind the 3D lyrics space.', <select className="settings-select" value={settings.kl3dBgStyle} onChange={event => setPreference('kl3dBgStyle', event.target.value as Settings['kl3dBgStyle'])} aria-label="Background atmosphere"><option value="studio">Matte studio</option><option value="oled">True black OLED</option><option value="aurora">Aurora wash</option><option value="vignette">Deep vignette</option></select>)}
          {sliderRow('Glow intensity', 'Strength of the radial spotlight and word halo shadows.', settings.kl3dGlowIntensity + '%', 'kl3dGlowIntensity', 0, 180)}
          {sliderRow('Word text scale', 'Resize active and background 3D lyric typography.', settings.kl3dWordScale + '%', 'kl3dWordScale', 65, 145)}
          {sliderRow('Depth-of-field blur', 'Softly blur distant upcoming and past words for cinematic focus.', settings.kl3dDepthBlur + ' px', 'kl3dDepthBlur', 0, 10)}
          {sliderRow('Distant word opacity', 'Minimum visibility of background words deep in the tunnel.', settings.kl3dDepthOpacity + '%', 'kl3dDepthOpacity', 10, 75)}
          {toggle('WebGL neon heat-map words', 'Enable interactive shader-lit neon words on highlighted beats.', 'kl3dNeonEnabled')}
          {toggle('SVG stroke draw-on words', 'Enable animated outline-to-fill hand-drawn lyric words.', 'kl3dStrokeEnabled')}
          {toggle('Studio dot grid', 'Show the subtle radial dot pattern behind the 3D stage.', 'kl3dBgDots')}
          {toggle('Start in cinema mode', 'Hide header and dock controls on open (press H to toggle anytime).', 'kl3dDockAutoHide')}
        </div>
      )}
    </>,
    home: <>{toggle('Music shelves', 'Show recommendation rows on the home screen.', 'showHomeShelves')}{toggle('Explore by mood', 'Show genre and mood shortcuts.', 'showGenres')}{toggle('Recently played shelf', 'Show your recently played tracks on the home screen.', 'showRecentlyPlayed')}</>,
    accessibility: <>{toggle('Reduce animations', 'Minimise transitions and moving effects.', 'reduceMotion')}{toggle('High contrast', 'Strengthen borders and text contrast for easier reading.', 'highContrast')}{toggle('Keyboard shortcuts', 'Space: play/pause · ←/→: seek 5 seconds · M: mute/unmute.', 'keyboardShortcuts')}</>,
    privacy: <>{toggle('Save listening history', 'Keep recently played tracks in your Library. Turn this off to stop recording new plays.', 'saveListeningHistory')}{toggle('Save search history', 'Keep recent search terms on this device for quick access.', 'saveSearchHistory')}{row('Clear search history', 'Remove saved recent search terms from this browser.', <button className="btn" onClick={() => { if (window.confirm('Clear recent search history?')) { localStorage.removeItem('vt:search-history'); notifySettingsCleared(); } }}>Clear searches</button>)}<div className="settings-danger"><div className="settings-title"><h3>Danger zone</h3><p>These actions cannot be undone.</p></div>
      {row('Clear library', 'Remove liked songs and listening history from this browser.', <button className="btn danger-btn" onClick={() => { if (window.confirm('Clear liked songs and listening history from this browser?')) clear(); }}>Clear data</button>)}
      {row('Reset preferences', 'Restore the default appearance and playback options.', <button className="btn danger-btn" onClick={resetPreferences}>Reset settings</button>)}
    </div></>,
    backup: <DeviceSync notify={notify} />,
    about: <div className="settings-about"><b>ValoTune</b><p>Ad-free online music player.</p><p>ValoTune uses YouTube Music search and the YouTube player. Playback availability depends on YouTube, regional restrictions, and the track.</p><p>Settings are saved locally in this browser.</p><p>Built by Snappy / Girish.</p></div>,
  };
  const keywords: Record<CategoryId, string> = {
    appearance: 'theme accent colour ambient background amoled black oled glass quality performance fps lite balanced full auto gpu speed', player: 'compact player fullscreen controls liquid glass material layout keep screen awake display wake lock',
    playback: 'volume autoplay next song sleep timer skip unavailable remember queue position resume', lyrics: 'lyrics source auto lrcmux lrcred binimum betterlyrics unison simpmusic kugou lyricsdb lrclib youtube music zarz liriqo cache ttml word sync offset auto scroll font size alignment normal immersive 3d space zoom perspective depth spacing spread tilt camera speed glide float easing effects glow glitch neon stroke blur monochrome aurora oled vignette cinema presets',
    home: 'music shelves explore mood genres discover recently played', accessibility: 'reduce animations motion high contrast keyboard shortcuts',
    privacy: 'clear library data reset preferences search history privacy', backup: 'backup sync export import',
    about: 'version credits information youtube',
  };
  const visible = categories.filter(item => !query.trim() || (item.label + ' ' + item.hint + ' ' + keywords[item.id]).toLowerCase().includes(query.toLowerCase()));
  const selected = categories.find(item => item.id === active);
  return <section className={'settings-page ' + (active ? 'has-active-category' : '')}>
    <div className="settings-heading"><div><small className="eyebrow">PREFERENCES</small><h1>Settings</h1></div><label className="settings-search"><span>⌕</span><input value={query} onChange={event => { setQuery(event.target.value); setActive(null); }} placeholder="Search settings…" aria-label="Search settings" /></label></div>
    <div className="settings-layout">
      <nav className={'settings-rail ' + (active ? 'mobile-hidden' : '')} aria-label="Settings categories">
        {visible.map(item => <button type="button" key={item.id} className={active === item.id ? 'active' : ''} onClick={() => navigate(item.id)}><span className="settings-rail-icon">{item.icon}</span><span className="settings-rail-copy"><b>{item.label}</b><small>{item.hint}</small></span><span className="settings-rail-arrow">›</span></button>)}
        {visible.length === 0 && <p className="settings-no-results">No matching categories.</p>}
      </nav>
      <div className={'settings-detail ' + (active ? 'mobile-visible' : '')}>
        {selected ? <>
          <button className="settings-mobile-back" onClick={() => navigate(null)}>← All settings</button>
          <div className="settings-detail-heading"><span>{selected.icon}</span><div><h2>{selected.label}</h2><p>{selected.hint}</p></div></div>
          <div className="settings-controls">{groups[selected.id]}</div>
        </> : <div className="settings-select-prompt"><span>⚙</span><b>Choose a category</b><p>Select a settings category to view its controls.</p></div>}
      </div>
    </div>
  </section>;
}
