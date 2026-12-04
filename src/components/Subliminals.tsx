import { useEffect, useMemo, useRef, useState } from 'react';
import './Subliminals.css';

type Category = 'Focus' | 'Confidence' | 'Study' | 'Relaxation' | 'Sleep' | 'Custom';
type SavedTrack = { id: string; name: string; category: Category; blob: Blob; addedAt: number };

const CATEGORIES: Category[] = ['Focus', 'Confidence', 'Study', 'Relaxation', 'Sleep', 'Custom'];
const DB_NAME = 'valotune-subliminals';
const STORE = 'audio';

function openLibrary(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open your local audio library.'));
  });
}

function getTracks(db: IDBDatabase): Promise<SavedTrack[]> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    request.onsuccess = () => resolve((request.result || []) as SavedTrack[]);
    request.onerror = () => reject(request.error || new Error('Could not read your audio library.'));
  });
}

function writeTrack(db: IDBDatabase, track: SavedTrack): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readwrite').objectStore(STORE).put(track);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error || new Error('Could not save this audio file.'));
  });
}

function deleteTrack(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error || new Error('Could not remove this audio file.'));
  });
}

export default function Subliminals({ active, onBackToMusic }: { active: boolean; onBackToMusic: () => void }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const dbRef = useRef<IDBDatabase | null>(null);
  const urlsRef = useRef<Record<string, string>>({});
  const [tracks, setTracks] = useState<SavedTrack[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [category, setCategory] = useState<Category>('Focus');
  const [filter, setFilter] = useState<Category | 'All'>('All');
  const [volume, setVolume] = useState(24);
  const [loop, setLoop] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    openLibrary().then(async db => {
      if (cancelled) { db.close(); return; }
      dbRef.current = db;
      const saved = await getTracks(db);
      if (cancelled) return;
      const nextUrls: Record<string, string> = {};
      saved.forEach(track => { nextUrls[track.id] = URL.createObjectURL(track.blob); });
      urlsRef.current = nextUrls;
      setUrls(nextUrls);
      setTracks(saved.sort((a, b) => b.addedAt - a.addedAt));
      setSelectedId(saved[0]?.id || '');
      setBusy(false);
    }).catch(e => {
      if (!cancelled) { setError(e instanceof Error ? e.message : 'Local audio storage is unavailable.'); setBusy(false); }
    });
    return () => {
      cancelled = true;
      Object.values(urlsRef.current).forEach(URL.revokeObjectURL);
      urlsRef.current = {};
      dbRef.current?.close();
      dbRef.current = null;
    };
  }, []);

  const selected = tracks.find(track => track.id === selectedId) || null;
  const visibleTracks = useMemo(() => tracks.filter(track => filter === 'All' || track.category === filter), [tracks, filter]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    setPlaying(false);
    audio.src = selectedId ? urls[selectedId] || '' : '';
    audio.load();
  }, [selectedId, urls]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume / 100;
  }, [volume]);

  const addFiles = async (files: FileList | null) => {
    if (!files?.length || !dbRef.current) return;
    setError('');
    const accepted = Array.from(files).filter(file => file.type.startsWith('audio/'));
    if (!accepted.length) { setError('Choose an audio file (MP3, M4A, WAV, OGG, or another browser-supported format).'); return; }
    try {
      const added: SavedTrack[] = [];
      for (const file of accepted) {
        const track: SavedTrack = { id: crypto.randomUUID(), name: file.name.replace(/\\.[^.]+$/, '') || 'Untitled audio', category, blob: file, addedAt: Date.now() };
        await writeTrack(dbRef.current, track);
        added.push(track);
      }
      const nextUrls = { ...urlsRef.current };
      added.forEach(track => { nextUrls[track.id] = URL.createObjectURL(track.blob); });
      urlsRef.current = nextUrls;
      setUrls(nextUrls);
      setTracks(current => [...added, ...current]);
      if (added[0]) { setSelectedId(added[0].id); setFilter('All'); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save the selected audio.'); }
  };

  const removeTrack = async (id: string) => {
    if (!dbRef.current) return;
    try {
      await deleteTrack(dbRef.current, id);
      const url = urlsRef.current[id];
      if (url) URL.revokeObjectURL(url);
      const nextUrls = { ...urlsRef.current };
      delete nextUrls[id];
      urlsRef.current = nextUrls;
      setUrls(nextUrls);
      setTracks(current => current.filter(track => track.id !== id));
      if (selectedId === id) { setSelectedId(tracks.find(track => track.id !== id)?.id || ''); setPlaying(false); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not remove this audio.'); }
  };

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio || !selected || !urls[selected.id]) { setError('Add an audio file to your library first.'); return; }
    setError('');
    if (!audio.paused) { audio.pause(); setPlaying(false); return; }
    try { await audio.play(); setPlaying(true); }
    catch { setPlaying(false); setError('Playback was blocked. Tap Play again to allow audio on this device.'); }
  };

  return <section className="subliminal-page" hidden={!active} aria-label="Subliminal audio library">
    <audio ref={audioRef} loop={loop} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
    <div className="sub-hero">
      <div className="sub-hero-copy">
        <span className="sub-kicker">VALOTUNE AUDIO LAYER</span>
        <h1>Shape your <em>soundspace.</em></h1>
        <p>Play a personal audio track on its own, or layer it quietly underneath your music. Your mix stays under your control.</p>
        <div className="sub-hero-actions">
          <button className="sub-primary" onClick={() => document.getElementById('sub-audio-upload')?.click()}>＋ Add audio</button>
          <button className="sub-secondary" onClick={onBackToMusic}>Back to music ↗</button>
        </div>
      </div>
      <div className={playing ? 'sub-orbit is-playing' : 'sub-orbit'} aria-hidden="true"><span>♫</span><i /><i /><i /></div>
    </div>

    <div className="sub-section-head"><div><small className="sub-kicker">YOUR PERSONAL LIBRARY</small><h2>Audio library</h2></div><span>{tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}</span></div>
    <div className="sub-library-tools">
      <div className="sub-categories" role="group" aria-label="Filter audio by category">
        {(['All', ...CATEGORIES] as const).map(item => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}
      </div>
      <label className="sub-upload-select">Category for new audio
        <select value={category} onChange={event => setCategory(event.target.value as Category)}>{CATEGORIES.map(item => <option key={item}>{item}</option>)}</select>
      </label>
      <input id="sub-audio-upload" className="sub-file-input" type="file" accept="audio/*" multiple onChange={event => { void addFiles(event.target.files); event.currentTarget.value = ''; }} />
    </div>

    {error && <p className="sub-error" role="alert">{error}</p>}
    {busy ? <div className="sub-empty">Loading your local audio library…</div> : visibleTracks.length ? <div className="sub-track-list">
      {visibleTracks.map(track => <article className={selectedId === track.id ? 'sub-track selected' : 'sub-track'} key={track.id}>
        <button className="sub-track-art" onClick={() => setSelectedId(track.id)} aria-label={'Select ' + track.name}>♫</button>
        <button className="sub-track-info" onClick={() => setSelectedId(track.id)}><b>{track.name}</b><span>{track.category} · Stored on this device</span></button>
        <button className="sub-track-select" onClick={() => { setSelectedId(track.id); if (selectedId === track.id) void togglePlayback(); }} aria-label={'Select ' + track.name}> {selectedId === track.id ? 'Selected' : 'Select'} </button>
        <button className="sub-remove" onClick={() => void removeTrack(track.id)} aria-label={'Remove ' + track.name}>×</button>
      </article>)}
    </div> : <div className="sub-empty"><span>♫</span><b>Your audio space is ready.</b><p>Add an audio file from your device to start building your library. Files stay in this browser on this device.</p><button className="sub-primary" onClick={() => document.getElementById('sub-audio-upload')?.click()}>Choose audio files</button></div>}

    <section className="sub-mixer">
      <div className="sub-mixer-heading"><div><small className="sub-kicker">INDEPENDENT AUDIO CHANNEL</small><h2>Now mixing</h2></div><span className={playing ? 'sub-live live' : 'sub-live'}>{playing ? '● PLAYING' : '○ STANDBY'}</span></div>
      <div className="sub-mixer-row">
        <div className="sub-mixer-track"><div className="sub-mixer-art">♫</div><div><b>{selected?.name || 'No audio selected'}</b><span>{selected ? selected.category + ' audio' : 'Add a track to begin'}</span></div></div>
        <button className="sub-play" onClick={() => void togglePlayback()} disabled={!selected}>{playing ? 'Ⅱ Pause' : '▶ Play'}</button>
      </div>
      <div className="sub-mixer-controls">
        <label className="sub-volume">Subliminal volume <b>{volume}%</b><input type="range" min="0" max="100" value={volume} onChange={event => setVolume(Number(event.target.value))} /></label>
        <label className="sub-loop"><input type="checkbox" checked={loop} onChange={event => setLoop(event.target.checked)} /> Loop audio</label>
      </div>
      <p className="sub-mix-note">This audio runs as a separate channel, so your main ValoTune song can keep playing. Start both with their own Play controls and adjust each volume independently.</p>
    </section>
    <p className="sub-disclaimer">Audio is provided by you and stored locally in this browser. Subliminal audio is not a proven treatment or a guaranteed way to change thoughts, behaviour, or health.</p>
  </section>;
}
