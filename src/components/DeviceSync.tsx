import { useEffect, useRef, useState } from 'react';

type BackupFile = { app: 'ValoTune'; version: 1; createdAt: string; username: string; data: Record<string, string> };
type QRWindow = Window & { qrcode?: (typeNumber: number, errorCorrectionLevel: string) => { addData: (value: string) => void; make: () => void; createDataURL: (cellSize?: number, margin?: number) => string } };

const PREFIX = 'VT1';
const CHUNK_SIZE = 420;
const QR_SCRIPT = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';

function snapshot(): BackupFile {
  const data: Record<string, string> = {};
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key || !key.startsWith('vt:') || key === 'vt:sync-welcome') continue;
    const value = localStorage.getItem(key);
    if (value !== null) data[key] = value;
  }
  return { app: 'ValoTune', version: 1, createdAt: new Date().toISOString(), username: localStorage.getItem('vt:username') || 'Listener', data };
}

function encodeText(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

function decodeText(value: string) {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function checksum(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function validateBackup(value: unknown): value is BackupFile {
  if (!value || typeof value !== 'object') return false;
  const backup = value as Partial<BackupFile>;
  return backup.app === 'ValoTune' && backup.version === 1 && !!backup.data && typeof backup.data === 'object' && !Array.isArray(backup.data) &&
    Object.entries(backup.data).every(([key, item]) => key.startsWith('vt:') && typeof item === 'string' && key !== 'vt:sync-welcome');
}

function applyBackup(backup: BackupFile) {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('vt:') && key !== 'vt:sync-welcome' && !(key in backup.data)) localStorage.removeItem(key);
  }
  for (const [key, value] of Object.entries(backup.data)) localStorage.setItem(key, value);
  localStorage.setItem('vt:onboarding-complete', 'true');
  localStorage.setItem('vt:sync-welcome', backup.username || localStorage.getItem('vt:username') || 'listener');
}

function loadQrLibrary() {
  const win = window as QRWindow;
  if (win.qrcode) return Promise.resolve(win.qrcode);
  return new Promise<NonNullable<QRWindow['qrcode']>>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-valotune-qr]');
    const script = existing || document.createElement('script');
    const done = () => win.qrcode ? resolve(win.qrcode) : reject(new Error('QR generator did not initialise.'));
    script.addEventListener('load', done, { once: true });
    script.addEventListener('error', () => reject(new Error('Could not load the QR generator. Check your connection.')), { once: true });
    if (!existing) {
      script.src = QR_SCRIPT;
      script.async = true;
      script.dataset.valotuneQr = 'true';
      document.head.appendChild(script);
    } else if (win.qrcode) done();
  });
}

function makeFrames(backup: BackupFile) {
  const encoded = encodeText(JSON.stringify(backup));
  const parts = Array.from({ length: Math.ceil(encoded.length / CHUNK_SIZE) }, (_, index) => encoded.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE));
  const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => byte.toString(16).padStart(2, '0')).join('');
  const hash = checksum(encoded);
  return parts.map((part, index) => ({ id, index, total: parts.length, hash, part }));
}

export default function DeviceSync({ notify }: { notify: (message: string) => void }) {
  const [mode, setMode] = useState<'idle' | 'show' | 'scan'>('idle');
  const [frames, setFrames] = useState<ReturnType<typeof makeFrames>>([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState({ received: 0, total: 0 });
  const [working, setWorking] = useState(false);
  const [transferName, setTransferName] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const receivedRef = useRef<{ id: string; total: number; hash: string; chunks: Map<number, string> } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mode !== 'show' || !frames.length) return;
    const timer = window.setInterval(() => setFrameIndex(index => (index + 1) % frames.length), 320);
    return () => window.clearInterval(timer);
  }, [mode, frames]);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
  }, []);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const saveBackup = (backup: BackupFile) => {
    if (!window.confirm('This will replace the ValoTune data currently saved on this device. Continue?')) return false;
    applyBackup(backup);
    notify('Backup restored. Welcome to ValoTune!');
    window.setTimeout(() => window.location.assign('/'), 450);
    return true;
  };

  const exportJson = () => {
    try {
      const backup = snapshot();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'valotune-backup.json';
      anchor.click();
      URL.revokeObjectURL(url);
      notify('Your ValoTune backup is ready.');
    } catch { setError('Could not create the backup file.'); }
  };

  const importJson = async (file?: File) => {
    if (!file) return;
    setError('');
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!validateBackup(parsed)) throw new Error('This is not a valid ValoTune backup file.');
      saveBackup(parsed);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not read this backup file.');
    }
  };

  const startQrDisplay = async () => {
    setError('');
    setWorking(true);
    try {
      await loadQrLibrary();
      const nextFrames = makeFrames(snapshot());
      setFrames(nextFrames);
      setFrameIndex(0);
      setMode('show');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create QR transfer.');
    } finally { setWorking(false); }
  };

  const startScanner = async () => {
    setError('');
    setProgress({ received: 0, total: 0 });
    receivedRef.current = null;
    if (!('BarcodeDetector' in window)) {
      setError('QR scanning is not supported by this browser. Use Chrome on Android, or restore from a JSON backup file.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access requires HTTPS and a browser that supports camera capture.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      setMode('scan');
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => setError('Could not start the camera preview.'));
        }
      }, 80);
    } catch {
      setError('Camera permission was denied or the camera is unavailable. Allow camera access and try again.');
    }
  };

  useEffect(() => {
    if (mode !== 'scan') return;
    let stopped = false;
    let busy = false;
    const Detector = (window as unknown as { BarcodeDetector: new (options: { formats: string[] }) => { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;
    const detector = new Detector({ formats: ['qr_code'] });
    const scan = async () => {
      if (stopped || busy) return;
      const video = videoRef.current;
      if (video && video.readyState >= 2) {
        busy = true;
        try {
          const codes = await detector.detect(video);
          for (const code of codes) {
            const raw = code.rawValue || '';
            if (!raw.startsWith(PREFIX + '|')) continue;
            const fields = raw.split('|');
            if (fields.length !== 7) continue;
            const [, id, epochRaw, indexRaw, totalRaw, hash, part] = fields;
            const epoch = Number(epochRaw), index = Number(indexRaw), total = Number(totalRaw);
            if (!Number.isFinite(epoch) || Date.now() - epoch > 120_000 || epoch > Date.now() + 10_000 || !Number.isInteger(index) || !Number.isInteger(total) || total < 1 || total > 2000 || index < 0 || index >= total) continue;
            let transfer = receivedRef.current;
            if (!transfer || transfer.id !== id || transfer.total !== total || transfer.hash !== hash) {
              transfer = { id, total, hash, chunks: new Map() };
              receivedRef.current = transfer;
            }
            transfer.chunks.set(index, part);
            setProgress({ received: transfer.chunks.size, total });
            if (transfer.chunks.size === total) {
              const encoded = Array.from({ length: total }, (_, partIndex) => transfer!.chunks.get(partIndex) || '').join('');
              if (checksum(encoded) !== hash) {
                receivedRef.current = null;
                setError('Transfer verification failed. Keep the QR display open and scan again.');
                continue;
              }
              const parsed: unknown = JSON.parse(decodeText(encoded));
              if (!validateBackup(parsed)) throw new Error('The QR data is not a valid ValoTune backup.');
              stopCamera();
              setMode('idle');
              if (saveBackup(parsed)) setTransferName(parsed.username || 'listener');
              return;
            }
          }
        } catch (reason) {
          if (reason instanceof Error && reason.message.includes('valid ValoTune')) setError(reason.message);
        } finally { busy = false; }
      }
      if (!stopped) window.setTimeout(scan, 140);
    };
    void scan();
    return () => { stopped = true; };
  }, [mode]);

  const current = frames[frameIndex];
  const qrPayload = current ? [PREFIX, current.id, Math.floor(Date.now() / 60_000) * 60_000, current.index, current.total, current.hash, current.part].join('|') : '';


  return <section className="device-sync">
    <div className="sync-intro"><b>Your ValoTune, on every device.</b><p>Move your settings, liked songs, playlists and listening data directly between devices. Transfers stay on your devices; no account or cloud storage is used.</p></div>
    <div className="sync-actions">
      <button className="btn" onClick={exportJson}>Download JSON backup</button>
      <button className="btn" onClick={() => fileRef.current?.click()}>Restore JSON backup</button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={event => { void importJson(event.target.files?.[0]); event.currentTarget.value = ''; }} />
    </div>
    <div className="sync-device-grid">
      <article className="sync-device-card"><span className="sync-device-icon">⌕</span><h3>Add new device</h3><p>On the device you want to receive your data, scan the QR code shown by your existing device.</p><button className="btn sync-primary" onClick={() => { setMode('idle'); void startScanner(); }}>Scan QR code</button></article>
      <article className="sync-device-card"><span className="sync-device-icon">▦</span><h3>Sync data</h3><p>Show a rotating QR sequence containing a JSON backup. Keep this screen open while the other device scans.</p><button className="btn sync-primary" disabled={working} onClick={() => void startQrDisplay()}>{working ? 'Preparing…' : 'Show sync QR'}</button></article>
    </div>
    {error && <p className="sync-error" role="alert">{error}</p>}
    {mode === 'show' && current && <div className="sync-overlay-panel">
      <div className="sync-panel-heading"><div><b>Scan this with your new device</b><span>Frame {frameIndex + 1} of {frames.length} · QR transfer refreshes its time token every 60 seconds</span></div><button className="btn" onClick={() => setMode('idle')}>Close</button></div>
      <div className="sync-qr-wrap"><QrFrame value={qrPayload} /></div>
      <p>Keep both devices nearby. The QR sequence repeats automatically until you close it.</p>
    </div>}
    {mode === 'scan' && <div className="sync-overlay-panel">
      <div className="sync-panel-heading"><div><b>Scan the QR sequence</b><span>{progress.total ? `${progress.received} of ${progress.total} parts received` : 'Point your camera at the QR code on the other device.'}</span></div><button className="btn" onClick={() => { stopCamera(); setMode('idle'); }}>Cancel</button></div>
      <video ref={videoRef} className="sync-camera" muted playsInline />
      {progress.total > 0 && <div className="sync-progress"><i style={{ width: `${Math.round(progress.received / progress.total * 100)}%` }} /></div>}
      <p>Hold the QR display steady. The receiver combines frames automatically and verifies the complete backup before restoring.</p>
    </div>}
    {transferName && <p className="sync-success">Welcome, {transferName}. Your ValoTune data has been restored.</p>}
    <p className="sync-privacy">QR transfer uses a local QR encoder and your device camera. The QR library download does not receive your data. A QR transfer can be photographed, so only scan with a device you trust.</p>
  </section>;
}

function QrFrame({ value }: { value: string }) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    loadQrLibrary().then(qrcode => {
      const qr = qrcode(0, 'M');
      qr.addData(value);
      qr.make();
      if (!cancelled) { setSrc(qr.createDataURL(5, 3)); setError(''); }
    }).catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'QR generation failed.'); });
    return () => { cancelled = true; };
  }, [value]);
  return <div className="sync-qr">{src ? <img src={src} alt="ValoTune device sync QR code" /> : <span>{error || 'Preparing QR…'}</span>}</div>;
}
