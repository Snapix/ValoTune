import { useEffect, useRef, useState, type FormEvent } from 'react';
import ElasticSlider from './ElasticSlider';
import LikeButton from './LikeButton';
import PosterImage from './PosterImage';
import LyricsPanel from './Lyrics';
import { CloseIcon, NextIcon, PauseIcon, PlayIcon, PreviousIcon, VolumeIcon } from './PlayerIcons';
import { hiRes } from '../shared';
import { fmt, type Settings, type Song } from '../types';

type P = { current: Song | null; playing: boolean; time: number; duration: number; toggle: () => void; prev: () => void; next: () => void; seek: (s: number) => void };
type Playlist = { id: string; name: string; songs: Song[]; createdAt: string; updatedAt: string };
export default function FullscreenPlayer({ player, song, liked, onLike, playlists, onAddToPlaylist, onCreatePlaylist, volume, onVolume, provider, onClose, lyricsAutoScroll = true, lyricsSyncOffset = 0, lyricsFontSize = 'medium', lyricsAlignment = 'left' }: {
  player: P; song: Song; liked: boolean; onLike: () => void; playlists: Playlist[]; onAddToPlaylist: (playlistId: string) => void; onCreatePlaylist: (name: string) => void; volume: number; onVolume: (v: number) => void; provider: Settings['lyricsProvider']; onClose: () => void; lyricsAutoScroll?: boolean; lyricsSyncOffset?: number; lyricsFontSize?: 'small' | 'medium' | 'large'; lyricsAlignment?: 'left' | 'center';
}) {
  const [view, setView] = useState<'player' | 'lyrics'>('player');
  const [playlistPicker, setPlaylistPicker] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState('');
  const [downloadStatus, setDownloadStatus] = useState('');
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const downloadController = useRef<AbortController | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const closed = useRef(false);
  const close = () => { if (closed.current) return; closed.current = true; downloadController.current?.abort(); if (history.state?.vtFs) history.back(); onClose(); };
  useEffect(() => () => downloadController.current?.abort(), []);
  const downloadAudio = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    let source: URL;
    try { source = new URL(downloadUrl.trim()); } catch { setDownloadStatus('Enter a valid direct audio-file URL.'); return; }
    if (!['https:', 'http:'].includes(source.protocol)) { setDownloadStatus('Only HTTP and HTTPS audio URLs are supported.'); return; }
    const controller = new AbortController();
    downloadController.current = controller;
    setDownloadStatus('Connecting to audio source…');
    setDownloadProgress(0);
    try {
      const response = await fetch(source.toString(), { signal: controller.signal, mode: 'cors' });
      if (!response.ok) throw new Error(`The source returned HTTP ${response.status}.`);
      const type = (response.headers.get('content-type') || '').toLowerCase();
      if (type && !type.startsWith('audio/') && !type.includes('octet-stream')) throw new Error('That link does not appear to point to an audio file.');
      const length = Number(response.headers.get('content-length')) || 0;
      if (length > 150 * 1024 * 1024) throw new Error('Files larger than 150 MB are not supported.');
      if (!response.body) throw new Error('This browser cannot read the download stream.');
      const reader = response.body.getReader();
      const chunks: BlobPart[] = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          received += value.length;
          if (received > 150 * 1024 * 1024) { await reader.cancel(); throw new Error('Files larger than 150 MB are not supported.'); }
          chunks.push(new Uint8Array(value).buffer as ArrayBuffer);
          if (length) setDownloadProgress(Math.min(99, Math.round(received / length * 100)));
        }
      }
      const blob = new Blob(chunks, { type: type.startsWith('audio/') ? type : 'audio/mpeg' });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const safeName = `${song.name} - ${song.artist}`.replace(/[\\/:*?\"<>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'ValoTune audio';
      const extension = type.includes('ogg') ? 'ogg' : type.includes('wav') ? 'wav' : type.includes('flac') ? 'flac' : type.includes('mp4') ? 'm4a' : 'mp3';
      anchor.href = objectUrl;
      anchor.download = `${safeName}.${extension}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      setDownloadProgress(100);
      setDownloadStatus('Download started. Check your device’s downloads.');
    } catch (error) {
      if (controller.signal.aborted) setDownloadStatus('Download cancelled.');
      else setDownloadStatus(error instanceof Error && error.message.includes('Failed to fetch') ? 'This source blocks browser downloads (CORS). Use a direct audio link that allows cross-origin access.' : (error instanceof Error ? error.message : 'Download failed.'));
      setDownloadProgress(null);
    } finally {
      if (downloadController.current === controller) downloadController.current = null;
    }
  };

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

  return <section className="fs" data-view={view} role="dialog" aria-modal="true" aria-label="Fullscreen music player">
    <header className="fs-top">
      <button ref={closeBtn} className="fs-close" onClick={close} aria-label="Minimize player"><CloseIcon size={22} /><span>Minimize</span></button>
      <div className="fs-tabs" role="tablist" aria-label="Player view">
        <button role="tab" aria-selected={view === 'player'} className={view === 'player' ? 'active' : ''} onClick={() => setView('player')}>Player</button>
        <button role="tab" aria-selected={view === 'lyrics'} className={view === 'lyrics' ? 'active' : ''} onClick={() => setView('lyrics')}>Lyrics</button>
      </div>
    </header>
    <div className="fs-body">
      <div className="fs-art"><PosterImage src={hiRes(song.thumb, 800)} alt={song.name ? `Artwork for ${song.name}` : 'Track artwork'} loading="eager" /></div>
      <div className="fs-track"><div><small>NOW PLAYING</small><h1>{song.name || 'Unknown track'}</h1><p>{song.artist || 'Unknown artist'}</p></div><div className="fs-track-actions"><button className="fs-add-playlist" onClick={() => setPlaylistPicker(true)} aria-label="Add current song to a playlist" title="Add to playlist">＋ <span>Add to playlist</span></button><button className="fs-add-playlist" onClick={() => { setDownloadOpen(true); setDownloadStatus(''); setDownloadProgress(null); }} aria-label="Download audio file" title="Download audio">↓ <span>Download</span></button><LikeButton liked={liked} onToggle={onLike} size={44} /></div></div>
      <div className="fs-seek"><ElasticSlider value={player.time} maxValue={Math.max(1, player.duration)} onChange={player.seek} commitOnEnd ariaLabel="Seek through track" /><div className="fs-time"><span>{fmt(player.time)}</span><span>{fmt(player.duration)}</span></div></div>
      <div className="fs-controls">
        <button className="fs-icon" onClick={player.prev} aria-label="Previous track"><PreviousIcon size={30} /></button>
        <button className="fs-play" onClick={player.toggle} aria-label={player.playing ? 'Pause' : 'Play'}>{player.playing ? <PauseIcon size={32} /> : <PlayIcon size={32} />}</button>
        <button className="fs-icon" onClick={player.next} aria-label="Next track"><NextIcon size={30} /></button>
      </div>
      <div className="fs-volume"><VolumeIcon size={20} aria-hidden="true" /><ElasticSlider value={volume} onChange={onVolume} ariaLabel="Playback volume" /></div>
      <LyricsPanel className="fs-lyrics" song={song} time={player.time} provider={provider} onSeek={player.seek} autoScroll={lyricsAutoScroll} syncOffset={lyricsSyncOffset} fontSize={lyricsFontSize} alignment={lyricsAlignment} />
    </div>
    {downloadOpen && <div className="playlist-picker-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !downloadController.current) setDownloadOpen(false); }}><section className="playlist-picker download-picker" role="dialog" aria-modal="true" aria-labelledby="download-picker-title"><header><div><small className="eyebrow">DOWNLOAD AUDIO</small><h2 id="download-picker-title">Save this song</h2><p>{song.name} · {song.artist}</p></div><button className="btn" onClick={() => { downloadController.current?.abort(); if (!downloadController.current) setDownloadOpen(false); }} aria-label="Close download dialog">✕</button></header><p className="download-picker-note">Paste a direct audio-file link from a source that permits downloads. YouTube playback links are not downloadable audio files.</p><form className="playlist-picker-create" onSubmit={downloadAudio}><input type="url" value={downloadUrl} onChange={event => setDownloadUrl(event.target.value)} placeholder="https://example.com/song.mp3" aria-label="Direct audio file URL" required disabled={Boolean(downloadController.current)} /><button className="btn sync-primary" type="submit" disabled={!downloadUrl.trim() || Boolean(downloadController.current)}>Download</button></form>{downloadController.current && <button className="btn danger-btn download-cancel" onClick={() => downloadController.current?.abort()}>Cancel download</button>}{downloadProgress !== null && <div className="download-progress"><div><span>{downloadStatus}</span><b>{downloadProgress}%</b></div><progress max="100" value={downloadProgress} /></div>}{downloadStatus && <p className="download-status" role="status">{downloadStatus}</p>}</section></div>}
    {playlistPicker && <div className="playlist-picker-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setPlaylistPicker(false); }}><section className="playlist-picker" role="dialog" aria-modal="true" aria-labelledby="playlist-picker-title"><header><div><small className="eyebrow">SAVE THIS SONG</small><h2 id="playlist-picker-title">Add to playlist</h2><p>{song.name}</p></div><button className="btn" onClick={() => setPlaylistPicker(false)} aria-label="Close">✕</button></header><div className="playlist-picker-list">{playlists.length ? playlists.map(playlist => { const exists = playlist.songs.some(track => track.videoId === song.videoId); return <button key={playlist.id} disabled={exists} onClick={() => { onAddToPlaylist(playlist.id); setPlaylistPicker(false); }}><span className="playlist-picker-icon">♫</span><span><b>{playlist.name}</b><small>{playlist.songs.length} songs</small></span><strong>{exists ? 'Added' : '＋'}</strong></button>; }) : <p className="playlist-picker-empty">You haven’t created a playlist yet. Create one below.</p>}</div><form className="playlist-picker-create" onSubmit={event => { event.preventDefault(); if (!newPlaylistName.trim()) return; onCreatePlaylist(newPlaylistName); setNewPlaylistName(''); setPlaylistPicker(false); }}><input value={newPlaylistName} onChange={event => setNewPlaylistName(event.target.value)} maxLength={48} placeholder="Create a new playlist" aria-label="New playlist name" /><button className="btn sync-primary" type="submit" disabled={!newPlaylistName.trim()}>Create & add</button></form></section></div>}
  </section>;
}
