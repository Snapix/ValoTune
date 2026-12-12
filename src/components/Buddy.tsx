import { useCallback, useEffect, useRef, useState } from 'react';
import type { Song } from '../types';
import './Buddy.css';

type Props = {
  enabled: boolean;
  onSearch: (query: string, mode: 'play' | 'queue') => Promise<Song[]>;
  onPause: () => void;
  onResume: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onVolume: (delta: number) => void;
  current?: Song | null;
};

const wakePattern = /\b(?:hey\s+buddy|hi\s+buddy|hello\s+buddy|okay\s+buddy|ok\s+buddy|buddy)\b/i;
const clean = (value: string) => value.replace(/[.,!?;:]+/g, ' ').replace(/\s+/g, ' ').trim();

export default function Buddy({ enabled, onSearch, onPause, onResume, onNext, onPrevious, onVolume, current }: Props) {
  const [visible, setVisible] = useState(false);
  const [status, setStatus] = useState('Waiting for “Hey Buddy”…');
  const [heard, setHeard] = useState('');
  const [supported, setSupported] = useState(true);
  const [busy, setBusy] = useState(false);
  const recognition = useRef<any>(null);
  const activeUntil = useRef(0);
  const active = useRef(false);
  const restart = useRef(true);
  const hideTimer = useRef<number | undefined>(undefined);
  const executeRef = useRef<(raw: string) => Promise<void>>(async () => undefined);
  const speaking = useRef(false);

  const speak = useCallback((message: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = 'en-US';
    utterance.rate = 1;
    const voice = window.speechSynthesis.getVoices().find(item => /^en(-|_)/i.test(item.lang));
    if (voice) utterance.voice = voice;
    utterance.onstart = () => { speaking.current = true; };
    utterance.onend = () => { speaking.current = false; };
    utterance.onerror = () => { speaking.current = false; };
    window.speechSynthesis.speak(utterance);
  }, []);

  const summon = useCallback((message = '') => {
    active.current = true;
    activeUntil.current = Date.now() + 9000;
    setVisible(true);
    setStatus('Listening…');
    if (message) setHeard(message);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (Date.now() >= activeUntil.current) {
        active.current = false;
        setVisible(false);
        setHeard('');
        setStatus('Waiting for “Hey Buddy”…');
      }
    }, 9300);
  }, []);

  const execute = useCallback(async (raw: string) => {
    const text = clean(raw);
    const lower = text.toLocaleLowerCase();
    setHeard(text);
    setBusy(true);
    setStatus('Thinking…');
    try {
      if (/^(pause|pause music|stop music|hold on|stop)$/i.test(lower)) {
        onPause(); speak('Paused.'); setStatus('Paused.');
      } else if (/^(resume|continue|play music|unpause|start music)$/i.test(lower)) {
        onResume(); speak('Resuming.'); setStatus('Resuming playback.');
      } else if (/^(next|next song|skip|skip song|next track)$/i.test(lower)) {
        onNext(); speak('Skipping to the next song.'); setStatus('Next track.');
      } else if (/^(previous|previous song|go back|last song|previous track)$/i.test(lower)) {
        onPrevious(); speak('Going back.'); setStatus('Previous track.');
      } else if (/^(volume up|increase volume|louder)$/i.test(lower)) {
        onVolume(10); speak('Volume up.'); setStatus('Volume increased.');
      } else if (/^(volume down|decrease volume|quieter)$/i.test(lower)) {
        onVolume(-10); speak('Volume down.'); setStatus('Volume decreased.');
      } else if (/^(mute|mute volume)$/i.test(lower)) {
        onVolume(-100); speak('Muted.'); setStatus('Muted.');
      } else if (/^(what('s| is) playing|current song|now playing)$/i.test(lower)) {
        const answer = current ? `${current.name} by ${current.artist}` : 'Nothing is playing right now.';
        speak(answer); setStatus(answer);
      } else {
        const queueMode = /^(queue|add|add to queue)\b/i.test(text);
        let query = text
          .replace(/^(please\s+)?(queue|add(?:\s+to\s+queue)?|play|put on|listen to|start|open)\s+/i, '')
          .replace(/^album\s+/i, '')
          .replace(/^(the\s+)?(top|best|latest|popular)\s+(tunes|songs|tracks)\s+(of|by|from)\s+/i, '')
          .replace(/\s+(top|best|latest|popular)(?:\s+(tunes|songs|tracks))?$/i, '')
          .replace(/\s+album$/i, '')
          .replace(/\s+to queue$/i, '')
          .replace(/\s+please$/i, '')
          .trim();
        if (!query) {
          speak('Tell me which song or artist you want.');
          setStatus('Say a song, artist, or album name.');
        } else {
          // Preserve the user's original Unicode query; music search handles Tamil, Telugu,
          // Malayalam, Cyrillic, German, Spanish and other scripts.
          const results = await onSearch(query, queueMode ? 'queue' : 'play');
          if (results.length) {
            speak(queueMode ? 'Added to your queue.' : `Playing ${results[0].name}.`);
            setStatus(queueMode ? `Added ${results.length} tracks to the queue.` : `Playing ${results[0].name}`);
          } else {
            speak('I could not find that. Try another title or artist.');
            setStatus('No matching songs found.');
          }
        }
      }
    } catch {
      speak('I could not complete that request. Please try again.');
      setStatus('That command did not work. Try again.');
    } finally {
      setBusy(false);
      activeUntil.current = Date.now() + 5500;
      window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => {
        if (Date.now() >= activeUntil.current) { active.current = false; setVisible(false); setHeard(''); setStatus('Waiting for “Hey Buddy”…'); }
      }, 5700);
    }
  }, [current, onPause, onResume, onNext, onPrevious, onVolume, onSearch, speak]);

  executeRef.current = execute;

  useEffect(() => {
    if (!enabled) {
      restart.current = false;
      recognition.current?.stop();
      recognition.current = null;
      setVisible(false);
      active.current = false;
      window.clearTimeout(hideTimer.current);
      return;
    }
    const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Speech) { setSupported(false); return; }
    setSupported(true);
    restart.current = true;
    const instance = new Speech();
    recognition.current = instance;
    instance.continuous = true;
    instance.interimResults = false;
    // Recognition follows the device locale so titles in non-Latin scripts are preserved.
    instance.lang = navigator.language || 'en-US';
    instance.onresult = (event: any) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (!event.results[i].isFinal || speaking.current) continue;
        const transcript = clean(event.results[i][0]?.transcript || '');
        if (!transcript) continue;
        const wake = transcript.match(wakePattern);
        if (wake) {
          const command = clean(transcript.slice((wake.index || 0) + wake[0].length));
          summon(command);
          if (command) void executeRef.current(command);
          else speak('Hi. What would you like to hear?');
        } else if (active.current && Date.now() < activeUntil.current) {
          void executeRef.current(transcript);
        }
      }
    };
    instance.onerror = (event: any) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setStatus('Microphone permission is blocked. Enable it in browser settings.');
        setVisible(true);
        restart.current = false;
      } else if (event.error === 'network') {
        setStatus('Speech recognition service is unavailable.');
      }
    };
    instance.onend = () => {
      if (restart.current && recognition.current === instance) {
        window.setTimeout(() => { try { instance.start(); } catch { /* already starting */ } }, 450);
      }
    };
    try { instance.start(); } catch { setStatus('Allow microphone access to use Buddy.'); setVisible(true); }
    return () => {
      restart.current = false;
      instance.onend = null;
      try { instance.stop(); } catch { /* ignore */ }
      if (recognition.current === instance) recognition.current = null;
      window.clearTimeout(hideTimer.current);
    };
  }, [enabled, summon, speak]);

  if (!enabled) return null;
  return <>
    {visible && <div className="buddy-stage" role="status" aria-live="polite">
      <div className={'buddy-orb' + (busy ? ' is-thinking' : ' is-listening')}>
        <img src="/valotune-icon.svg" alt="Buddy" />
        <span className="buddy-pulse" />
      </div>
      <div className="buddy-copy">
        <b>Buddy</b><span>{supported ? status : 'Voice recognition is not supported in this browser.'}</span>
        {heard && <small>“{heard}”</small>}
      </div>
      <button className="buddy-dismiss" onClick={() => { active.current = false; setVisible(false); }} aria-label="Dismiss Buddy">×</button>
    </div>}
    {!supported && <span className="buddy-support-note">Buddy needs a browser with Web Speech recognition support.</span>}
  </>;
}
