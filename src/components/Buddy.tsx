import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fmt, type Song } from '../types';
import {
  BUDDY_CATEGORY_LABELS,
  BUDDY_COMMAND_CATALOG,
  BUDDY_QUICK_COMMANDS,
  cleanSpeechText,
  extractWakeCommand,
  isInstantCommand,
  parseBuddyCommand,
  parseFastBuddyCommand,
  type BuddyAction,
  type BuddyCommandCategory,
} from '../utils/buddyCommands';
import {
  cancelBuddyAILoad,
  interpretWithBuddyAI,
  isBuddyAICached,
  isBuddyAILoaded,
  isWebGPUAvailable,
  loadBuddyAI,
  unloadBuddyAI,
  type BuddyAIStatus,
} from '../lib/buddy/local-ai';
import './Buddy.css';
import Persona from './Persona';

export type BuddyNavTarget =
  | 'home'
  | 'library'
  | 'playlists'
  | 'liked'
  | 'recent'
  | 'discover'
  | 'settings'
  | 'player'
  | 'minimize'
  | 'lyrics'
  | 'lyrics3d';

type Props = {
  enabled: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onToggleEnabled: (enabled: boolean) => void;
  onSearch: (query: string, mode: 'play' | 'queue') => Promise<Song[]>;
  onDiscoverSearch: (query: string) => void;
  onFindSimilar: (song: Song | null) => Promise<Song[] | void> | void;
  onPause: () => void;
  onResume: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onRestartTrack: () => void;
  onSeekBy: (seconds: number) => void;
  onSeekTo: (seconds: number | 'halfway') => void;
  onSetShuffle: (value: boolean | 'toggle') => boolean;
  onSetRepeat: (value: boolean | 'toggle') => boolean;
  onVolume: (delta: number) => void;
  onSetVolume: (value: number) => void;
  onMuteToggle: (muted: boolean) => void;
  onLike: (value: boolean | 'toggle') => void;
  onNavigate: (target: BuddyNavTarget) => void;
  onGoBack: () => void;
  onRefreshHome: () => void;
  onSetTheme: (value: 'dark' | 'light' | 'system') => void;
  onSetAmoled: (value: boolean | 'toggle') => void;
  onSetCompactPlayer: (value: boolean | 'toggle') => void;
  onSetAmbient: (value: boolean | 'toggle') => void;
  onSetSleepTimer: (value: 'off' | '15' | '30' | '60' | 'end') => void;
  current?: Song | null;
  queue?: Song[];
  playing: boolean;
  shuffled: boolean;
  repeat: 'off' | 'one';
  volume: number;
  time: number;
  duration: number;
  isLiked: boolean;
};

type SpeechAlternative = { transcript?: string; confidence?: number };
type RecognitionResult = { isFinal: boolean; length: number; [index: number]: SpeechAlternative };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };

function playWakeChime() {
  if (typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.075);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.075);
      gain.gain.exponentialRampToValueAtTime(0.045, now + idx * 0.075 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.075 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.075);
      osc.stop(now + idx * 0.075 + 0.16);
    });
    window.setTimeout(() => void ctx.close().catch(() => undefined), 500);
  } catch {
    /* ignore Web Audio restrictions */
  }
}

function MicGlyph({ muted = false }: { muted?: boolean }) {
  return muted ? (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="2" y1="2" x2="22" y2="22" />
      <path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2" />
      <path d="M5 10v2a7 7 0 0 0 12 5" />
      <path d="M15 9.34V5a3 3 0 0 0-5.68-1.33" />
      <path d="M9 9v3a3 3 0 0 0 5.12 2.12" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  ) : (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  );
}

function CommandsGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6h16M4 12h16M4 18h10" />
    </svg>
  );
}

function CloseGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

export default function Buddy({
  enabled,
  open,
  onOpenChange,
  onToggleEnabled,
  onSearch,
  onDiscoverSearch,
  onFindSimilar,
  onPause,
  onResume,
  onNext,
  onPrevious,
  onRestartTrack,
  onSeekBy,
  onSeekTo,
  onSetShuffle,
  onSetRepeat,
  onVolume,
  onSetVolume,
  onMuteToggle,
  onLike,
  onNavigate,
  onGoBack,
  onRefreshHome,
  onSetTheme,
  onSetAmoled,
  onSetCompactPlayer,
  onSetAmbient,
  onSetSleepTimer,
  current,
  queue = [],
  playing,
  shuffled,
  repeat,
  volume,
  time,
  duration,
  isLiked,
}: Props) {
  const [wakeVisible, setWakeVisible] = useState(false);
  const [wakeActiveUI, setWakeActiveUI] = useState(false);
  const [status, setStatus] = useState('Listening for “Hey Buddy”');
  const [heard, setHeard] = useState('');
  const [feedback, setFeedback] = useState('');
  const [supported, setSupported] = useState(true);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechActive, setSpeechActive] = useState(false);
  const [showCommands, setShowCommands] = useState(false);
  const [category, setCategory] = useState<'all' | BuddyCommandCategory>('all');
  const [filterText, setFilterText] = useState('');
  const [manualInput, setManualInput] = useState('');

  // Local WebLLM + Qwen2.5 0.5B Instruct state
  const webGpuSupported = useMemo(() => isWebGPUAvailable(), []);
  const [aiStatus, setAiStatus] = useState<BuddyAIStatus>(() =>
    !webGpuSupported ? 'unsupported' : isBuddyAILoaded() ? 'ready' : 'idle'
  );
  const [aiProgress, setAiProgress] = useState(() => (isBuddyAILoaded() ? 1 : 0));
  const [aiProgressText, setAiProgressText] = useState('Preparing your music assistant…');
  const [aiCached, setAiCached] = useState(false);
  const [aiError, setAiError] = useState('');

  const recognition = useRef<any>(null);
  const activeUntil = useRef(0);
  const active = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;
  const aiStatusRef = useRef(aiStatus);
  aiStatusRef.current = aiStatus;
  const restart = useRef(false);
  const restartTimer = useRef<number | undefined>(undefined);
  const hideTimer = useRef<number | undefined>(undefined);
  const executeRef = useRef<(raw: string) => Promise<void>>(async () => undefined);
  const processing = useRef(false);
  const lastCommand = useRef({ value: '', at: 0 });
  const busyRef = useRef(false);
  const commandBuffer = useRef('');
  const commandTimer = useRef<number | undefined>(undefined);
  const autoLoadStarted = useRef(false);

  const visible = open || wakeVisible;

  const nextQueuedSong = useMemo(() => {
    if (!queue.length) return null;
    if (!current) return queue[0] ?? null;
    const idx = queue.findIndex((item) => item.videoId === current.videoId);
    if (idx === -1) return queue[0] ?? null;
    if (idx + 1 < queue.length) return queue[idx + 1];
    return queue.length > 1 ? queue[0] : null;
  }, [current, queue]);

  const startLoadBuddyAI = useCallback(async () => {
    if (!webGpuSupported) {
      setAiStatus('unsupported');
      return;
    }
    setAiError('');
    setAiStatus('downloading');
    setAiProgress(0.02);
    setAiProgressText('Preparing your music assistant…');
    try {
      await loadBuddyAI((progress, message) => {
        setAiProgress(progress);
        setAiProgressText(message || 'Preparing your music assistant…');
      });
      setAiProgress(1);
      setAiCached(true);
      setAiStatus('ready');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not load local AI.';
      if (/cancelled/i.test(msg)) {
        setAiStatus('cancelled');
      } else {
        setAiError(msg);
        setAiStatus('error');
      }
    }
  }, [webGpuSupported]);

  const handleCancelLoadAI = useCallback(() => {
    cancelBuddyAILoad();
    setAiProgress(0);
    setAiStatus('cancelled');
  }, []);

  const handleUnloadAI = useCallback(async () => {
    await unloadBuddyAI();
    setAiProgress(0);
    setAiStatus(webGpuSupported ? 'idle' : 'unsupported');
  }, [webGpuSupported]);

  // Check browser cache for Qwen2.5 0.5B and reuse automatically when already downloaded
  useEffect(() => {
    if (!webGpuSupported || isBuddyAILoaded()) return;
    let cancelled = false;
    void isBuddyAICached().then((cached) => {
      if (cancelled) return;
      setAiCached(cached);
      if (cached && visible && !autoLoadStarted.current) {
        autoLoadStarted.current = true;
        void startLoadBuddyAI();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [webGpuSupported, visible, startLoadBuddyAI]);

  const scheduleAutoHide = useCallback((ms: number) => {
    activeUntil.current = Date.now() + ms;
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!busyRef.current && Date.now() >= activeUntil.current) {
        active.current = false;
        setWakeActiveUI(false);
        setWakeVisible(false);
        if (!openRef.current) {
          setHeard('');
          setFeedback('');
        }
        setStatus('Listening for “Hey Buddy”');
      }
    }, ms + 250);
  }, []);

  const showWakeWindow = useCallback(
    (transcript = '', nextStatus = 'Listening… Say your command', chime = false) => {
      const newlyWoken = !active.current;
      active.current = true;
      setWakeActiveUI(true);
      setWakeVisible(true);
      setStatus(nextStatus);
      if (transcript) setHeard(transcript);
      if (chime && newlyWoken) playWakeChime();
      scheduleAutoHide(10000);
    },
    [scheduleAutoHide]
  );

  const dispatchAction = useCallback(
    async (action: BuddyAction, aiResponse?: string) => {
      switch (action.type) {
        case 'pause':
          onPause();
          setFeedback(aiResponse || (playing ? 'Playback paused.' : 'Already paused.'));
          break;
        case 'resume':
          onResume();
          setFeedback(aiResponse || (current ? `Playing ${current.name}.` : 'Resumed playback.'));
          break;
        case 'next':
          onNext();
          setFeedback(aiResponse || 'Skipped to next track.');
          break;
        case 'previous':
          onPrevious();
          setFeedback(aiResponse || 'Went to previous track.');
          break;
        case 'restart':
          onRestartTrack();
          setFeedback(aiResponse || (current ? `Restarted ${current.name}.` : 'Restarted current track.'));
          break;
        case 'shuffle': {
          const nextState = onSetShuffle(action.value);
          setFeedback(aiResponse || (nextState ? 'Shuffle enabled.' : 'Shuffle turned off.'));
          break;
        }
        case 'repeat': {
          const nextRepeat = onSetRepeat(action.value);
          setFeedback(aiResponse || (nextRepeat ? 'Repeating current song.' : 'Repeat turned off.'));
          break;
        }
        case 'seekBy':
          if (!current) {
            setFeedback('Start playing a track first.');
          } else {
            onSeekBy(action.seconds);
            setFeedback(
              aiResponse ||
                (action.seconds >= 0 ? `Skipped ahead ${action.seconds}s.` : `Rewound ${Math.abs(action.seconds)}s.`)
            );
          }
          break;
        case 'seekTo':
          if (!current) {
            setFeedback('Start playing a track first.');
          } else {
            onSeekTo(action.seconds);
            setFeedback(
              aiResponse || (action.seconds === 'halfway' ? 'Jumped to halfway.' : `Jumped to ${fmt(action.seconds)}.`)
            );
          }
          break;
        case 'volumeDelta': {
          onVolume(action.delta);
          const est = Math.max(0, Math.min(100, volume + action.delta));
          setFeedback(aiResponse || `Volume ${action.delta > 0 ? 'up' : 'down'} (${est}%).`);
          break;
        }
        case 'volumeSet':
          onSetVolume(action.value);
          setFeedback(aiResponse || `Volume set to ${action.value}%.`);
          break;
        case 'mute': {
          const targetMute = action.muted === 'toggle' ? volume > 0 : action.muted;
          onMuteToggle(targetMute);
          setFeedback(aiResponse || (targetMute ? 'Audio muted.' : 'Audio unmuted.'));
          break;
        }
        case 'like':
          if (!current) {
            setFeedback('No track is currently playing.');
          } else {
            onLike(action.value);
            const target = action.value === 'toggle' ? !isLiked : action.value;
            setFeedback(
              aiResponse || (target ? `Saved “${current.name}” to Liked Songs.` : `Removed “${current.name}” from Liked Songs.`)
            );
          }
          break;
        case 'nowPlaying':
          setFeedback(current ? `${current.name} — ${current.artist}` : 'Nothing is playing right now.');
          break;
        case 'whatsNext':
          if (nextQueuedSong) {
            setFeedback(`Up next: “${nextQueuedSong.name}” by ${nextQueuedSong.artist}.`);
          } else if (repeat === 'one' && current) {
            setFeedback(`Up next: repeating “${current.name}”.`);
          } else {
            setFeedback('Nothing else queued after the current track.');
          }
          break;
        case 'timeRemaining':
          if (!current) {
            setFeedback('Nothing is playing right now.');
          } else {
            const left = Math.max(0, (duration || current.duration || 0) - time);
            setFeedback(`${fmt(time)} elapsed · ${fmt(left)} remaining`);
          }
          break;
        case 'similarMusic': {
          const found = await onFindSimilar(current ?? null);
          if (Array.isArray(found) && found.length) {
            setFeedback(
              aiResponse ||
                (current
                  ? `Found ${found.length} tracks similar to ${current.name} in Discover.`
                  : 'Loaded fresh similar tracks in Discover.')
            );
          } else {
            setFeedback(
              aiResponse ||
                (current
                  ? `Searching Discover for songs like “${current.name}”.`
                  : 'Opened Discover for music recommendations.')
            );
          }
          break;
        }
        case 'goBack':
          onGoBack();
          setFeedback(aiResponse || 'Went back.');
          break;
        case 'navigate': {
          onNavigate(action.target);
          const labels: Record<BuddyNavTarget, string> = {
            home: 'Opened Home.',
            library: 'Opened Library.',
            playlists: 'Opened Playlists.',
            liked: 'Opened Liked Songs.',
            recent: 'Opened Recently played.',
            discover: 'Opened Discover.',
            settings: 'Opened Settings.',
            player: current ? 'Expanded fullscreen player.' : 'Play a track to open fullscreen player.',
            minimize: 'Minimized fullscreen player.',
            lyrics: current ? 'Opened normal synced lyrics.' : 'Play a track to view lyrics.',
            lyrics3d: current ? 'Launched 3D Lyrics.' : 'Play a track to launch 3D Lyrics.',
          };
          setFeedback(aiResponse || labels[action.target]);
          break;
        }
        case 'refreshHome':
          onRefreshHome();
          setFeedback(aiResponse || 'Loading fresh Home recommendations.');
          break;
        case 'theme':
          onSetTheme(action.value);
          setFeedback(aiResponse || `Switched theme to ${action.value}.`);
          break;
        case 'amoled':
          onSetAmoled(action.value);
          setFeedback(aiResponse || (action.value ? 'AMOLED black enabled.' : 'AMOLED black disabled.'));
          break;
        case 'compactPlayer':
          onSetCompactPlayer(action.value);
          setFeedback(aiResponse || (action.value ? 'Compact player enabled.' : 'Default player bar restored.'));
          break;
        case 'ambient':
          onSetAmbient(action.value);
          setFeedback(aiResponse || (action.value ? 'Ambient background enabled.' : 'Ambient background disabled.'));
          break;
        case 'sleepTimer':
          onSetSleepTimer(action.value);
          setFeedback(
            aiResponse ||
              (action.value === 'off'
                ? 'Sleep timer cancelled.'
                : action.value === 'end'
                  ? 'Sleep timer set for end of song.'
                  : `Sleep timer set for ${action.value} minutes.`)
          );
          break;
        case 'discoverSearch':
          onDiscoverSearch(action.query);
          setFeedback(aiResponse || `Searching Discover for “${action.query}”.`);
          break;
        case 'searchPlay': {
          const results = await onSearch(action.query, action.mode);
          if (results.length) {
            setFeedback(
              action.mode === 'queue'
                ? `Added “${results[0].name}” to queue.`
                : `Playing “${results[0].name}” by ${results[0].artist}.`
            );
          } else {
            setFeedback(`No matches found for “${action.query}”.`);
          }
          break;
        }
        case 'showCommands':
          setShowCommands(true);
          onOpenChange(true);
          setFeedback(`${BUDDY_COMMAND_CATALOG.length} pre-made commands ready.`);
          break;
        case 'closeBuddy':
          active.current = false;
          setWakeActiveUI(false);
          setWakeVisible(false);
          onOpenChange(false);
          setFeedback('');
          break;
        case 'stopBuddy':
          active.current = false;
          setWakeActiveUI(false);
          setWakeVisible(false);
          onOpenChange(false);
          onToggleEnabled(false);
          setFeedback('Buddy microphone turned off.');
          break;
        case 'unknown':
          setFeedback(action.response || "I didn't understand that command.");
          break;
        case 'empty':
          break;
      }
    },
    [
      current,
      duration,
      isLiked,
      nextQueuedSong,
      onDiscoverSearch,
      onFindSimilar,
      onGoBack,
      onLike,
      onMuteToggle,
      onNavigate,
      onNext,
      onOpenChange,
      onPause,
      onPrevious,
      onRefreshHome,
      onRestartTrack,
      onSearch,
      onSeekBy,
      onSeekTo,
      onSetAmbient,
      onSetAmoled,
      onSetCompactPlayer,
      onSetRepeat,
      onSetShuffle,
      onSetSleepTimer,
      onSetTheme,
      onSetVolume,
      onToggleEnabled,
      onVolume,
      playing,
      repeat,
      time,
      volume,
    ]
  );

  const execute = useCallback(
    async (raw: string) => {
      const text = cleanSpeechText(raw);
      if (!text || processing.current) return;

      const lowerKey = text.toLowerCase();
      const now = Date.now();
      if (lastCommand.current.value === lowerKey && now - lastCommand.current.at < 1100) {
        return;
      }
      lastCommand.current = { value: lowerKey, at: now };

      const fastAction = parseFastBuddyCommand(text);
      if (fastAction?.type === 'empty') {
        setStatus('Say a command or song');
        setFeedback('Try “Pause”, “Open 3D lyrics”, or “What’s next?”.');
        return;
      }

      processing.current = true;
      busyRef.current = true;
      setHeard(text);
      setBusy(true);

      try {
        if (fastAction) {
          setStatus('Running command');
          await dispatchAction(fastAction);
        } else if (aiStatusRef.current === 'ready') {
          setStatus('Thinking locally…');
          const contextText = [
            current ? `Current song: "${current.name}" by ${current.artist}` : 'Current song: none',
            nextQueuedSong ? `Next in queue: "${nextQueuedSong.name}" by ${nextQueuedSong.artist}` : 'Next in queue: none',
            `Playing: ${playing}`,
            `Volume: ${volume}%`,
            `Shuffle: ${shuffled ? 'on' : 'off'}`,
            `Repeat: ${repeat}`,
          ].join(' | ');

          const aiResult = await interpretWithBuddyAI(text, contextText, { currentTrack: current ?? null });
          if (aiResult) {
            await dispatchAction(aiResult.action, aiResult.response);
          } else {
            await dispatchAction(parseBuddyCommand(text));
          }
        } else {
          setStatus('Running command');
          await dispatchAction(parseBuddyCommand(text));
        }
      } catch {
        setStatus('Could not complete command');
        setFeedback('Please try again.');
      } finally {
        processing.current = false;
        busyRef.current = false;
        setBusy(false);
        setSpeechActive(false);
        active.current = false;
        setWakeActiveUI(false);
        setStatus(enabled ? 'Listening for “Hey Buddy”' : 'Microphone paused');
        window.clearTimeout(commandTimer.current);
        commandBuffer.current = '';
        if (!openRef.current) {
          scheduleAutoHide(5500);
        }
      }
    },
    [current, dispatchAction, enabled, nextQueuedSong, playing, repeat, scheduleAutoHide, shuffled, volume]
  );

  executeRef.current = execute;

  useEffect(() => {
    if (!enabled) {
      restart.current = false;
      window.clearTimeout(restartTimer.current);
      window.clearTimeout(hideTimer.current);
      window.clearTimeout(commandTimer.current);
      commandBuffer.current = '';
      try {
        recognition.current?.abort?.();
      } catch {
        /* already stopped */
      }
      recognition.current = null;
      active.current = false;
      setWakeActiveUI(false);
      setWakeVisible(false);
      setListening(false);
      setSpeechActive(false);
      setStatus('Microphone paused');
      return;
    }

    const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Speech) {
      setSupported(false);
      setStatus('Voice recognition unavailable');
      return;
    }

    setSupported(true);
    restart.current = true;
    let disposed = false;
    let restartDelay = 400;
    const instance = new Speech();
    recognition.current = instance;
    instance.continuous = true;
    instance.interimResults = true;
    instance.maxAlternatives = 5;
    instance.lang = 'en-US';

    const queueBufferExecution = (rawCommand: string) => {
      const cmd = cleanSpeechText(rawCommand);
      commandBuffer.current = cmd;
      if (!cmd) return;
      const parsedFast = parseFastBuddyCommand(cmd);
      const delay = isInstantCommand(parsedFast) ? 240 : 850;
      window.clearTimeout(commandTimer.current);
      commandTimer.current = window.setTimeout(() => {
        const complete = commandBuffer.current.trim();
        commandBuffer.current = '';
        if (complete) void executeRef.current(complete);
      }, delay);
    };

    instance.onstart = () => {
      restartDelay = 400;
      setListening(true);
      setStatus(active.current ? 'Listening… Say your command' : 'Listening for “Hey Buddy”');
    };
    instance.onaudiostart = () => setListening(true);
    instance.onspeechstart = () => {
      if (active.current) {
        setSpeechActive(true);
        setStatus('Hearing command…');
      }
    };
    instance.onspeechend = () => {
      setSpeechActive(false);
    };

    instance.onresult = (event: RecognitionEvent) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const alternatives = Array.from(
          { length: Math.min(result.length || 1, 5) },
          (_, index) => cleanSpeechText(result[index]?.transcript || '')
        ).filter(Boolean);

        if (!alternatives.length) continue;

        // Strictly check for "Hey Buddy" wake phrase
        const wakeHit = alternatives
          .map((alt) => ({ alt, wake: extractWakeCommand(alt) }))
          .find((item) => item.wake.matched);

        const primary = alternatives[0];

        if (!result.isFinal) {
          if (wakeHit) {
            showWakeWindow(wakeHit.wake.command || 'Listening…', 'Hearing command…', true);
          } else if (active.current && Date.now() < activeUntil.current) {
            setHeard(primary);
            setSpeechActive(true);
            setStatus('Hearing command…');
          }
          continue;
        }

        setSpeechActive(false);

        if (wakeHit) {
          const cmd = wakeHit.wake.command;
          showWakeWindow(cmd || 'Listening…', cmd ? 'Preparing command…' : 'Listening… Say your command', true);
          window.clearTimeout(commandTimer.current);
          if (cmd) {
            queueBufferExecution(cmd);
          } else {
            commandBuffer.current = '';
          }
          continue;
        }

        // Only accept follow-up commands if "Hey Buddy" (or Wake button) activated the listening window
        const inWakeWindow = active.current && Date.now() < activeUntil.current;
        if (!inWakeWindow) continue;

        const bestAlt =
          alternatives.find((alt) => isInstantCommand(parseFastBuddyCommand(alt))) || primary;

        const combined = cleanSpeechText([commandBuffer.current, bestAlt].filter(Boolean).join(' '));
        showWakeWindow(combined, 'Preparing command…', false);
        queueBufferExecution(combined);
      }
    };

    instance.onerror = (event: any) => {
      setSpeechActive(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setStatus('Mic access needed');
        setFeedback('Allow mic access in browser settings or run commands below.');
        setWakeVisible(true);
        restart.current = false;
      } else if (event.error === 'audio-capture') {
        setStatus('Mic unavailable');
        setFeedback('No microphone detected — you can type or tap commands below.');
      } else if (event.error === 'network') {
        setStatus('Reconnecting…');
      } else if (event.error === 'no-speech') {
        setStatus(active.current ? 'Listening… Say your command' : 'Listening for “Hey Buddy”');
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
          restartDelay = Math.min(restartDelay * 1.6, 4500);
          scheduleRestart();
        }
      }, restartDelay);
    };

    instance.onend = () => {
      setListening(false);
      setSpeechActive(false);
      scheduleRestart();
    };

    try {
      instance.start();
    } catch {
      setStatus('Mic access needed');
    }

    return () => {
      disposed = true;
      restart.current = false;
      window.clearTimeout(restartTimer.current);
      window.clearTimeout(hideTimer.current);
      window.clearTimeout(commandTimer.current);
      commandBuffer.current = '';
      instance.onend = null;
      try {
        instance.abort?.();
      } catch {
        /* ignore teardown errors */
      }
      if (recognition.current === instance) recognition.current = null;
      setListening(false);
      setSpeechActive(false);
    };
  }, [enabled, scheduleAutoHide, showWakeWindow]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const filteredCatalog = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return BUDDY_COMMAND_CATALOG.filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false;
      if (!q) return true;
      return entry.phrase.toLowerCase().includes(q) || entry.summary.toLowerCase().includes(q);
    });
  }, [category, filterText]);

  const handleRunManual = (phrase: string) => {
    const clean = phrase.trim();
    if (!clean) return;
    setManualInput('');
    void execute(clean);
  };

  if (!visible) {
    return !supported && enabled ? (
      <span className="buddy-support-note">Buddy needs a browser with Web Speech recognition support.</span>
    ) : null;
  }

  const personaState = busy
    ? 'thinking'
    : !enabled || !supported
      ? 'asleep'
      : wakeActiveUI || speechActive
        ? 'listening'
        : 'idle';

  const progressPct = Math.max(1, Math.min(100, Math.round(aiProgress * 100)));

  return (
    <section
      className={`buddy-hud${open ? ' is-pinned' : ' is-wake'}${busy ? ' is-busy' : ''}${wakeActiveUI || speechActive ? ' is-hearing' : ''}`}
      role={open ? 'dialog' : 'status'}
      aria-label="Buddy voice assistant"
      aria-live={open ? undefined : 'polite'}
    >
      <header className="buddy-hud-head">
        <div className="buddy-hud-identity">
          <div className="buddy-hud-orb">
            <Persona
              className="buddy-persona"
              variant="halo"
              state={personaState}
              aria-label={`Buddy is ${personaState}`}
            />
          </div>
          <div className="buddy-hud-titles">
            <div className="buddy-hud-title-row">
              <strong>Buddy</strong>
              <span className="buddy-mode-sep" aria-hidden="true">·</span>
              <span className="buddy-hud-status">
                {busy
                  ? status
                  : !enabled
                    ? 'Mic off'
                    : !supported
                      ? 'Text & tap mode'
                      : wakeActiveUI
                        ? 'Awake · Listening'
                        : status}
              </span>
            </div>
            <p className="buddy-hud-sub">
              {enabled
                ? wakeActiveUI
                  ? 'Speak your music command now…'
                  : 'Say “Hey Buddy” to wake'
                : 'Turn on mic for “Hey Buddy” or type below'}
            </p>
          </div>
        </div>

        <div className="buddy-hud-actions">
          <button
            type="button"
            className={`buddy-icon-btn${enabled && listening ? ' is-live' : ''}`}
            onClick={() => onToggleEnabled(!enabled)}
            aria-label={enabled ? 'Pause Buddy microphone' : 'Enable Buddy microphone'}
            aria-pressed={enabled}
            title={enabled ? 'Pause microphone' : 'Enable “Hey Buddy” mic'}
          >
            <MicGlyph muted={!enabled} />
          </button>
          <button
            type="button"
            className={`buddy-commands-btn${showCommands ? ' is-active' : ''}`}
            onClick={() => {
              onOpenChange(true);
              setShowCommands((v) => !v);
            }}
            aria-expanded={showCommands}
          >
            <CommandsGlyph />
            <span>Commands ({BUDDY_COMMAND_CATALOG.length})</span>
          </button>
          <button
            type="button"
            className="buddy-icon-btn"
            onClick={() => {
              active.current = false;
              setWakeActiveUI(false);
              setWakeVisible(false);
              onOpenChange(false);
            }}
            aria-label="Close Buddy"
            title="Close"
          >
            <CloseGlyph />
          </button>
        </div>
      </header>

      {/* Local WebLLM + Qwen2.5 0.5B Instruct + WebGPU Loading & Status Interface */}
      <div className={`buddy-ai-panel is-${aiStatus}`} aria-live="polite">
        {aiStatus === 'downloading' ? (
          <div className="buddy-ai-loading">
            <div className="buddy-ai-top">
              <div className="buddy-ai-titles">
                <strong>Buddy AI</strong>
                <span aria-hidden="true">·</span>
                <span>Downloading local intelligence…</span>
              </div>
              <span className="buddy-ai-pct">{progressPct}%</span>
            </div>
            <div
              className="buddy-ai-progress-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPct}
              aria-label="Buddy AI model download progress"
            >
              <div className="buddy-ai-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <div className="buddy-ai-foot">
              <span className="buddy-ai-hint" title={aiProgressText}>
                Preparing your music assistant…
              </span>
              <button type="button" className="buddy-ai-action" onClick={handleCancelLoadAI}>
                Cancel
              </button>
            </div>
          </div>
        ) : aiStatus === 'ready' ? (
          <div className="buddy-ai-row">
            <div className="buddy-ai-copy">
              <strong>Buddy Ready</strong>
              <span>Qwen2.5 0.5B local intelligence active on WebGPU</span>
            </div>
            <button type="button" className="buddy-ai-action subtle" onClick={() => void handleUnloadAI()}>
              Unload
            </button>
          </div>
        ) : aiStatus === 'unsupported' ? (
          <div className="buddy-ai-row">
            <div className="buddy-ai-copy">
              <strong>Fast Command Mode</strong>
              <span>WebGPU is unavailable on this browser · Instant commands & search active</span>
            </div>
          </div>
        ) : (
          <div className="buddy-ai-row">
            <div className="buddy-ai-copy">
              <strong>Buddy AI · Qwen2.5 0.5B</strong>
              <span>
                {aiStatus === 'error'
                  ? aiError || 'Download interrupted · Retry anytime'
                  : aiCached
                    ? 'Cached locally in browser · Activate without re-downloading'
                    : 'Private in-browser AI via WebGPU · Fast commands stay instant'}
              </span>
            </div>
            <button type="button" className="buddy-ai-action" onClick={() => void startLoadBuddyAI()}>
              {aiStatus === 'error' ? 'Retry' : aiCached ? 'Activate' : 'Load AI'}
            </button>
          </div>
        )}
      </div>

      {/* Live Speech Transcript / Deterministic Feedback Stage */}
      <div className="buddy-stage-box">
        <div className="buddy-stage-row">
          <div className={`buddy-wave${listening && enabled ? ' is-active' : ''}${wakeActiveUI || speechActive ? ' is-speaking' : ''}`} aria-hidden="true">
            <i /><i /><i /><i />
          </div>
          <div className="buddy-stage-copy">
            {heard ? (
              <span className="buddy-heard-line">“{heard}”</span>
            ) : (
              <span className="buddy-prompt-line">
                {enabled && supported
                  ? 'Say “Hey Buddy, play 3D by Jungkook” or “Open 3D lyrics”'
                  : 'Use a quick command or type a request below'}
              </span>
            )}
            {feedback && <span className="buddy-feedback-line">{feedback}</span>}
          </div>
          {enabled && supported && !wakeActiveUI && (
            <button
              type="button"
              className="buddy-wake-btn"
              onClick={() => showWakeWindow('', 'Listening… Say your command', true)}
              title="Wake Buddy without saying Hey Buddy"
            >
              Wake
            </button>
          )}
        </div>
        {current && (
          <div className="buddy-now-meta">
            <span>Now playing: {current.name}</span>
            <span aria-hidden="true">·</span>
            <span>{volume}% vol</span>
            {shuffled && (
              <>
                <span aria-hidden="true">·</span>
                <span>Shuffle</span>
              </>
            )}
            {repeat === 'one' && (
              <>
                <span aria-hidden="true">·</span>
                <span>Repeat</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Command Input Bar */}
      <form
        className="buddy-cmd-form"
        onSubmit={(e) => {
          e.preventDefault();
          handleRunManual(manualInput);
        }}
      >
        <input
          value={manualInput}
          onChange={(e) => setManualInput(e.target.value)}
          placeholder="Ask Buddy (e.g. Play something peaceful, Make lyrics immersive)…"
          aria-label="Run a Buddy command"
        />
        <button type="submit" disabled={!manualInput.trim() || busy}>
          Run
        </button>
      </form>

      {/* Quick Starter Buttons */}
      <div className="buddy-quick-strip" aria-label="Quick voice commands">
        {BUDDY_QUICK_COMMANDS.map((phrase) => (
          <button
            key={phrase}
            type="button"
            className="buddy-quick-btn"
            onClick={() => handleRunManual(phrase)}
          >
            {phrase}
          </button>
        ))}
      </div>

      {/* Searchable Categorized Pre-Made Commands Drawer */}
      {showCommands && (
        <div className="buddy-catalog">
          <div className="buddy-catalog-toolbar">
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`Search ${BUDDY_COMMAND_CATALOG.length} pre-made commands…`}
              aria-label="Filter pre-made commands"
            />
          </div>
          <div className="buddy-category-tabs" role="tablist" aria-label="Command categories">
            {BUDDY_CATEGORY_LABELS.map((tabItem) => (
              <button
                key={tabItem.id}
                type="button"
                role="tab"
                aria-selected={category === tabItem.id}
                className={category === tabItem.id ? 'active' : ''}
                onClick={() => setCategory(tabItem.id)}
              >
                {tabItem.label}
              </button>
            ))}
          </div>
          <div className="buddy-catalog-grid" role="list">
            {filteredCatalog.length ? (
              filteredCatalog.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className="buddy-catalog-item"
                  onClick={() => handleRunManual(entry.phrase)}
                >
                  <b>“{entry.phrase}”</b>
                  <span>{entry.summary}</span>
                </button>
              ))
            ) : (
              <div className="buddy-catalog-empty">No commands match “{filterText}”.</div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
