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

type SpeechAlternative = { transcript?: string; confidence?: number };
type RecognitionResult = { isFinal: boolean; length: number; [index: number]: SpeechAlternative };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
const wakePattern = /(?:\b(?:hey|hi|hello|okay|ok)\s+buddy\b|(?:ஹேய்?|ஹே|ஹாய்|ஹலோ|ஏய்)\s*(?:buddy|படி|பட்டி))/i;
const clean = (value: string) => value.replace(/[.,!?;:]+/g, ' ').replace(/\s+/g, ' ').trim();
const normalize = (value: string) => clean(value).toLocaleLowerCase();

export default function Buddy({ enabled, onSearch, onPause, onResume, onNext, onPrevious, onVolume, current }: Props) {
  const [visible, setVisible] = useState(false);
  const [status, setStatus] = useState('Listening');
  const [heard, setHeard] = useState('');
  const [supported, setSupported] = useState(true);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const recognition = useRef<any>(null);
  const activeUntil = useRef(0);
  const active = useRef(false);
  const restart = useRef(false);
  const restartTimer = useRef<number | undefined>(undefined);
  const hideTimer = useRef<number | undefined>(undefined);
  const executeRef = useRef<(raw: string) => Promise<void>>(async () => undefined);
  const speaking = useRef(false);
  const processing = useRef(false);
  const lastCommand = useRef({ value: '', at: 0 });
  const busyRef = useRef(false);
  const commandBuffer = useRef('');
  const commandTimer = useRef<number | undefined>(undefined);

  const speak = useCallback((message: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = 'en-US';
    utterance.rate = 1.04;
    const voice = window.speechSynthesis.getVoices().find(item => /^en(-|_)/i.test(item.lang));
    if (voice) utterance.voice = voice;
    utterance.onstart = () => { speaking.current = true; };
    utterance.onend = () => { speaking.current = false; };
    utterance.onerror = () => { speaking.current = false; };
    window.speechSynthesis.speak(utterance);
  }, []);

  const show = useCallback((transcript = '', nextStatus = 'Listening') => {
    active.current = true;
    activeUntil.current = Date.now() + 10000;
    setVisible(true);
    setStatus(nextStatus);
    if (transcript) setHeard(transcript);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!busyRef.current && Date.now() >= activeUntil.current) {
        active.current = false;
        setVisible(false);
        setHeard('');
        setStatus('Listening');
      }
    }, 10300);
  }, []);

  const execute = useCallback(async (raw: string) => {
    const text = clean(raw);
    const lower = normalize(text);
    if (!text || processing.current) return;
    processing.current = true;
    busyRef.current = true;
    setHeard(text);
    setBusy(true);
    setStatus('Thinking');
    try {
      if (/^(pause|pause music|stop music|hold on|stop)$/i.test(lower)) {
        onPause(); speak('Paused.');
      } else if (/^(resume|continue|play music|unpause|start music)$/i.test(lower)) {
        onResume(); speak('Resuming.');
      } else if (/^(next|next song|skip|skip song|next track)$/i.test(lower)) {
        onNext(); speak('Skipping to the next song.');
      } else if (/^(previous|previous song|go back|last song|previous track)$/i.test(lower)) {
        onPrevious(); speak('Going back.');
      } else if (/^(volume up|increase volume|louder)$/i.test(lower)) {
        onVolume(10); speak('Volume up.');
      } else if (/^(volume down|decrease volume|quieter)$/i.test(lower)) {
        onVolume(-10); speak('Volume down.');
      } else if (/^(mute|mute volume)$/i.test(lower)) {
        onVolume(-100); speak('Muted.');
      } else if (/^(what('s| is) playing|current song|now playing)$/i.test(lower)) {
        const answer = current ? `${current.name} by ${current.artist}` : 'Nothing is playing right now.';
        speak(answer);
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
          setStatus('Say a song or artist');
        } else {
          const results = await onSearch(query, queueMode ? 'queue' : 'play');
          if (results.length) speak(queueMode ? 'Added to your queue.' : `Playing ${results[0].name}.`);
          else speak('I could not find that. Try another title or artist.');
        }
      }
    } catch {
      speak('I could not complete that request. Please try again.');
      setStatus('Please try again');
    } finally {
      processing.current = false;
      busyRef.current = false;
      setBusy(false);
      setStatus('Listening');
      activeUntil.current = Date.now() + 6500;
      window.clearTimeout(hideTimer.current);
      window.clearTimeout(commandTimer.current);
      commandBuffer.current = '';
      hideTimer.current = window.setTimeout(() => {
        if (!busyRef.current && Date.now() >= activeUntil.current) {
          active.current = false;
          setVisible(false);
          setHeard('');
        }
      }, 6800);
    }
  }, [current, onPause, onResume, onNext, onPrevious, onVolume, onSearch, speak]);

  executeRef.current = execute;

  useEffect(() => {
    if (!enabled) {
      restart.current = false;
      window.clearTimeout(restartTimer.current);
      window.clearTimeout(hideTimer.current);
      try { recognition.current?.abort?.(); } catch { /* already stopped */ }
      recognition.current = null;
      active.current = false;
      setVisible(false);
      setListening(false);
      return;
    }

    const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Speech) { setSupported(false); return; }
    setSupported(true);
    restart.current = true;
    let disposed = false;
    let restartDelay = 500;
    const instance = new Speech();
    recognition.current = instance;
    instance.continuous = true;
    instance.interimResults = true;
    instance.maxAlternatives = 3;
    // Follow the device speech locale. The original Unicode transcript is passed to music search.
    const preferredTamil = [navigator.language, ...(navigator.languages || [])].some(language => /^ta(?:-|$)/i.test(language));
    instance.lang = preferredTamil ? 'ta-IN' : (navigator.language || 'en-IN');

    instance.onstart = () => { restartDelay = 500; setListening(true); };
    instance.onaudiostart = () => setListening(true);
    instance.onspeechstart = () => {
      if (active.current) setStatus('Listening');
    };
    instance.onresult = (event: RecognitionEvent) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const alternatives = Array.from({ length: Math.min(result.length || 1, 3) }, (_, index) => result[index]?.transcript || '');
        const transcript = clean(alternatives.find(value => value.trim()) || '');
        if (!transcript || !result.isFinal || speaking.current) continue;

        // A wake phrase activates Buddy. Any words after it become the start of the command.
        const wake = transcript.match(wakePattern);
        if (wake) {
          const command = clean(transcript.slice((wake.index || 0) + wake[0].length));
          commandBuffer.current = command;
          show(command, command ? 'Listening' : 'Listening');
          window.clearTimeout(commandTimer.current);
          if (command) {
            commandTimer.current = window.setTimeout(() => {
              const complete = commandBuffer.current.trim();
              commandBuffer.current = '';
              if (complete) void executeRef.current(complete);
            }, 1100);
          }
          continue;
        }

        // "Buddy" alone opens the listening window without executing a command.
        if (/^(?:buddy|படி)$/i.test(transcript)) {
          commandBuffer.current = '';
          window.clearTimeout(commandTimer.current);
          show('', 'Listening');
          continue;
        }

        // Ignore unrelated speech until the wake phrase has been heard.
        if (!active.current || Date.now() >= activeUntil.current) continue;

        // Speech APIs can split one sentence into several final results.
        // Buffer them and execute only after the speaker pauses.
        commandBuffer.current = clean([commandBuffer.current, transcript].filter(Boolean).join(' '));
        show(commandBuffer.current, 'Listening');
        window.clearTimeout(commandTimer.current);
        commandTimer.current = window.setTimeout(() => {
          const complete = commandBuffer.current.trim();
          commandBuffer.current = '';
          if (complete) void executeRef.current(complete);
        }, 1100);
      }
    };
    instance.onerror = (event: any) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setStatus('Microphone permission needed');
        setVisible(true);
        restart.current = false;
      } else if (event.error === 'audio-capture') {
        setStatus('Microphone unavailable');
      } else if (event.error === 'network') {
        setStatus('Reconnecting');
      } else if (event.error === 'no-speech' && active.current) {
        setStatus('Listening');
      }
    };
    const scheduleRestart = () => {
      if (disposed || !restart.current || recognition.current !== instance) return;
      window.clearTimeout(restartTimer.current);
      restartTimer.current = window.setTimeout(() => {
        if (disposed || !restart.current || recognition.current !== instance) return;
        try {
          instance.start();
        } catch {
          restartDelay = Math.min(restartDelay * 1.7, 5000);
          scheduleRestart();
        }
      }, restartDelay);
    };
    instance.onend = () => {
      setListening(false);
      scheduleRestart();
    };
    try { instance.start(); } catch { setStatus('Microphone permission needed'); }
    return () => {
      disposed = true;
      restart.current = false;
      window.clearTimeout(restartTimer.current);
      window.clearTimeout(hideTimer.current);
      window.clearTimeout(commandTimer.current);
      commandBuffer.current = '';
      instance.onend = null;
      try { instance.abort?.(); } catch { /* ignore teardown errors */ }
      if (recognition.current === instance) recognition.current = null;
      setListening(false);
    };
  }, [enabled, show]);

  if (!enabled) return null;
  return <>
    {visible && <div className={'buddy-stage' + (busy ? ' is-thinking' : listening ? ' is-listening' : '')} role="status" aria-live="polite">
      <div className={'buddy-orb' + (busy ? ' is-thinking' : ' is-listening')}>
        <span className="buddy-aura buddy-aura-one" />
        <span className="buddy-aura buddy-aura-two" />
        <img src="/valotune-icon.svg" alt="Buddy" />
      </div>
      <div className="buddy-transcript">
        <span className="buddy-status">{supported ? (busy ? 'Thinking' : status) : 'Voice recognition unavailable'}</span>
        {heard && <span className="buddy-heard">“{heard}”</span>}
        {busy && <span className="buddy-thinking-dots" aria-label="Thinking"><i /><i /><i /></span>}
      </div>
    </div>}
    {!supported && <span className="buddy-support-note">Buddy needs a browser with Web Speech recognition support.</span>}
  </>;
}
