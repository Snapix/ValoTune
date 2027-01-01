import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import GlassSurface, { GlassGroup, GlassLens } from './GlassSurface';
import MaterialPlayer from './MaterialPlayer';
import { paletteToCssVars, pickMaterialPalette } from './materialPalette';
import LyricsPanel, { useLyricsState } from './Lyrics';
import KineticLyrics3D, { linesToLyricWords } from './KineticLyrics';
import { CloseIcon } from './PlayerIcons';
import { hiRes } from '../shared';
import type { Settings, Song } from '../types';
import type { ImmersiveLyricsConfig } from '../utils/immersiveLyricsConfig';

type P = {
  current: Song | null;
  playing: boolean;
  shuffled?: boolean;
  toggleShuffle?: () => void;
  time: number;
  duration: number;
  toggle: () => void;
  prev: () => void;
  next: () => void;
  seek: (s: number) => void;
  getTime?: () => number;
};
type Playlist = { id: string; name: string; songs: Song[]; createdAt: string; updatedAt: string };

export default function FullscreenPlayer({
  player,
  song,
  liked,
  onLike,
  playlists,
  onAddToPlaylist,
  onCreatePlaylist,
  volume,
  onVolume,
  provider,
  onClose,
  lyricsAutoScroll = true,
  lyricsSyncOffset = 0,
  lyricsFontSize = 'medium',
  lyricsAlignment = 'left',
  accentColor,
  themeMode = 'dark',
  amoled = false,
  playerControls = 'liquid',
  immersiveConfig,
  requestedView,
  requestedViewSeq,
  onOpenArtist,
}: {
  player: P;
  song: Song;
  liked: boolean;
  onLike: () => void;
  playlists: Playlist[];
  onAddToPlaylist: (playlistId: string) => void;
  onCreatePlaylist: (name: string) => void;
  volume: number;
  onVolume: (v: number) => void;
  provider: Settings['lyricsProvider'];
  onClose: () => void;
  lyricsAutoScroll?: boolean;
  lyricsSyncOffset?: number;
  lyricsFontSize?: 'small' | 'medium' | 'large';
  lyricsAlignment?: 'left' | 'center';
  accentColor?: string;
  themeMode?: 'dark' | 'light';
  amoled?: boolean;
  playerControls?: Settings['playerControls'];
  immersiveConfig?: Partial<ImmersiveLyricsConfig>;
  requestedView?: 'player' | 'lyrics' | 'kinetic';
  requestedViewSeq?: number;
  onOpenArtist?: (artist: { name: string; artistId?: string; thumb?: string }) => void;
}) {
  const [view, setView] = useState<'player' | 'lyrics' | 'kinetic'>(requestedView || 'player');
  useEffect(() => {
    if (requestedView) setView(requestedView);
  }, [requestedView, requestedViewSeq]);
  const [playlistPicker, setPlaylistPicker] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [localShuffled, setLocalShuffled] = useState(false);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const closed = useRef(false);
  const close = () => {
    if (closed.current) return;
    closed.current = true;
    if (history.state?.vtFs) history.back();
    onClose();
  };

  const { state: lyricsState, retry: retryLyrics } = useLyricsState(song, provider);
  const kineticWords = useMemo(() => {
    const lines = lyricsState.rec?.lines;
    return lines?.length ? linesToLyricWords(lines) : undefined;
  }, [lyricsState.rec?.lines]);

  const palette = useMemo(() => pickMaterialPalette(song.videoId, themeMode), [song.videoId, themeMode]);
  const paletteVars = useMemo(
    () => paletteToCssVars(palette, amoled && themeMode === 'dark') as CSSProperties,
    [palette, amoled, themeMode]
  );
  const isInPlaylist = useMemo(
    () => playlists.some((playlist) => playlist.songs.some((track) => track.videoId === song.videoId)),
    [playlists, song.videoId]
  );

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    document.documentElement.classList.add('fs-open');
    history.pushState({ vtFs: true }, '');
    const onPop = () => { if (!closed.current) { closed.current = true; onClose(); } };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('fs-open');
      opener?.focus?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (view === 'kinetic') {
    return (
      <KineticLyrics3D
        words={kineticWords}
        videoId={song.videoId}
        title={song.name || 'Unknown track'}
        artist={song.artist || 'Unknown artist'}
        artworkUrl={hiRes(song.thumb, 800)}
        currentTime={Math.max(0, player.time + lyricsSyncOffset / 1000)}
        getTime={player.getTime ? () => Math.max(0, player.getTime!() + lyricsSyncOffset / 1000) : undefined}
        duration={player.duration}
        isPlaying={player.playing}
        volume={volume}
        onVolumeChange={onVolume}
        onTogglePlay={player.toggle}
        onSeek={(s) => player.seek(Math.max(0, s - lyricsSyncOffset / 1000))}
        onPrevTrack={player.prev}
        onNextTrack={player.next}
        onClose={close}
        onBackToPlayer={() => setView('player')}
        statusOverride={lyricsState.status}
        sourceLabel={lyricsState.rec?.source}
        sourceUrl={lyricsState.rec?.sourceUrl}
        accentColor={accentColor}
        immersiveConfig={immersiveConfig}
        fullscreen
      />
    );
  }

  return (
    <section
      className="m3p-shell"
      data-view={view}
      data-control-mode={playerControls}
      style={paletteVars}
      role="dialog"
      aria-modal="true"
      aria-label="Fullscreen music player"
    >
      <div className="m3p-ambient" aria-hidden="true" />

      <header className="m3p-top">
        <GlassGroup
          merge={16}
          frost={12}
          refraction={1}
          depth={18}
          dispersion={0.22}
          saturation={1.25}
          brightness={1.06}
          shine={1}
          shadow={0.5}
          className="m3p-top-glass-group"
        >
          <GlassSurface
            width="auto"
            height={42}
            borderRadius={21}
            tint="auto"
            tintOpacity={0.24}
            elasticity={0.9}
            interactive
            adaptive
            intro={false}
            className="m3p-close-glass"
          >
            <button ref={closeBtn} className="m3p-close is-glass" onClick={close} aria-label="Minimize player">
              <CloseIcon size={18} />
              <span>Minimize</span>
            </button>
          </GlassSurface>

          <GlassSurface
            width="auto"
            height={42}
            borderRadius={21}
            tint="auto"
            tintOpacity={0.28}
            elasticity={0.9}
            interactive
            adaptive
            intro={false}
            className="m3p-tabs-glass"
          >
            <div className="m3p-tabs is-glass" role="tablist" aria-label="Player view">
              <button role="tab" aria-selected={view === 'player'} className={view === 'player' ? 'active' : ''} onClick={() => setView('player')}>
                Player
              </button>
              <button role="tab" aria-selected={view === 'lyrics'} className={view === 'lyrics' ? 'active' : ''} onClick={() => setView('lyrics')}>
                Lyrics
              </button>
              <button role="tab" aria-selected={false} onClick={() => setView('kinetic')}>
                3D Lyrics
              </button>
            </div>
            <GlassLens
              control="tabs"
              value={view === 'player' ? 0 : view === 'lyrics' ? 1 : 2}
              onChange={(i) => setView(i === 0 ? 'player' : i === 1 ? 'lyrics' : 'kinetic')}
            />
          </GlassSurface>
        </GlassGroup>
      </header>

      <div className="m3p-stage">
        <MaterialPlayer
          videoId={song.videoId}
          title={song.name || 'Unknown track'}
          artist={song.artist || 'Unknown artist'}
          artworkUrl={hiRes(song.thumb, 800)}
          palette={palette}
          isPlaying={player.playing}
          currentTime={player.time}
          getTime={player.getTime}
          duration={player.duration}
          volume={volume}
          isLiked={liked}
          isInPlaylist={isInPlaylist}
          isShuffled={player.shuffled ?? localShuffled}
          onTogglePlay={player.toggle}
          onPrev={player.prev}
          onNext={player.next}
          onSeek={player.seek}
          onVolumeChange={onVolume}
          onToggleLike={onLike}
          onOpenPlaylist={() => setPlaylistPicker(true)}
          onToggleShuffle={player.toggleShuffle ?? (() => setLocalShuffled((prev) => !prev))}
          onOpenArtist={onOpenArtist ? () => { onClose(); onOpenArtist({ name: song.artist, artistId: song.artistId }); } : undefined}
          controlMode={playerControls}
        />

        <div className="m3p-lyrics-col">
          <LyricsPanel
            className="fs-lyrics"
            song={song}
            time={player.time}
            getTime={player.getTime}
            provider={provider}
            onSeek={player.seek}
            autoScroll={lyricsAutoScroll}
            syncOffset={lyricsSyncOffset}
            fontSize={lyricsFontSize}
            alignment={lyricsAlignment}
            externalState={lyricsState}
            onRetry={retryLyrics}
          />
        </div>
      </div>

      {playlistPicker && (
        <div
          className="playlist-picker-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPlaylistPicker(false);
          }}
        >
          <section className="playlist-picker" role="dialog" aria-modal="true" aria-labelledby="playlist-picker-title">
            <header>
              <div>
                <small className="eyebrow">SAVE THIS SONG</small>
                <h2 id="playlist-picker-title">Add to playlist</h2>
                <p>{song.name}</p>
              </div>
              <button className="btn" onClick={() => setPlaylistPicker(false)} aria-label="Close">✕</button>
            </header>
            <div className="playlist-picker-list">
              {playlists.length ? (
                playlists.map((playlist) => {
                  const exists = playlist.songs.some((track) => track.videoId === song.videoId);
                  return (
                    <button
                      key={playlist.id}
                      disabled={exists}
                      onClick={() => {
                        onAddToPlaylist(playlist.id);
                        setPlaylistPicker(false);
                      }}
                    >
                      <span className="playlist-picker-icon">♫</span>
                      <span>
                        <b>{playlist.name}</b>
                        <small>{playlist.songs.length} songs</small>
                      </span>
                      <strong>{exists ? 'Added' : '＋'}</strong>
                    </button>
                  );
                })
              ) : (
                <p className="playlist-picker-empty">You haven’t created a playlist yet. Create one below.</p>
              )}
            </div>
            <form
              className="playlist-picker-create"
              onSubmit={(event) => {
                event.preventDefault();
                if (!newPlaylistName.trim()) return;
                onCreatePlaylist(newPlaylistName);
                setNewPlaylistName('');
                setPlaylistPicker(false);
              }}
            >
              <input
                value={newPlaylistName}
                onChange={(event) => setNewPlaylistName(event.target.value)}
                maxLength={48}
                placeholder="Create a new playlist"
                aria-label="New playlist name"
              />
              <button className="btn sync-primary" type="submit" disabled={!newPlaylistName.trim()}>
                Create & add
              </button>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
