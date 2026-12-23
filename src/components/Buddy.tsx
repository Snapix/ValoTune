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
  type BuddyCommandCategory,
} from '../utils/buddyCommands';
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
  onPause: () => void;
  onResume: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onRestartTrack: () => void;
  onSeekBy: (seconds: number) => void;
  onSeekTo: (seconds: number | 'halfway') => void;
  onSetShuffle: (value: boolean | 'toggle') => boolean;
  onVolume: (delta: number) => void;
  onSetVolume: (value: number) => void;
  onMuteToggle: (muted: boolean) => void;
  onLike: (value: boolean | 'toggle') => void;
  onNavigate: (target: BuddyNavTarget) => void;
  onRefreshHome: () => void;
  onSetTheme: (value: 'dark' | 'light' | 'system') => void;
  onSetAmoled: (value: boolean | 'toggle') => void;
  onSetCompactPlayer: (value: boolean | 'toggle') => void;
  onSetAmbient: (value: boolean | 'toggle') => void;
  onSetSleepTimer: (value: 'off' | '15' | '30' | '60' | 'end') => void;
  current?: Song | null;
  playing: boolean;
  shuffled: boolean;
  volume: number;
  time: number;
  duration: number;
  isLiked: boolean;
};

type SpeechAlternative = { transcript?: string; confidence?: number };
type RecognitionResult = { isFinal: boolean; length: number; [index: number]: SpeechAlternative };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };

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
  onPause,
  onResume,
  onNext,
  onPrevious,
  onRestartTrack,
  onSeekBy,
  onSeekTo,
  onSetShuffle,
  onVolume,
  onSetVolume,
  onMuteToggle,
  onLike,
  onNavigate,
  onRefreshHome,
  onSetTheme,
  onSetAmoled,
  onSetCompactPlayer,
  onSetAmbient,
  onSetSleepTimer,
  current,
  playing,
  shuffled,
  volume,
  time,
  duration,
  isLiked,
}: Props) {
  const [wakeVisible, setWakeVisible] = useState(false);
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

  const recognition = useRef<any>(null);
  const activeUntil = useRef(0);
  const active = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;
  const restart = useRef(false);
  const restartTimer = useRef<number | undefined>(undefined);
  const hideTimer = useRef<number | undefined>(undefined);
  const executeRef = useRef<(raw: string) => Promise<void>>(async () => undefined);
  const processing = useRef(false);
  const lastCommand = useRef({ value: '', at: 0 });
  const busyRef = useRef(false);
  const commandBuffer = useRef('');
  const commandTimer = useRef<number | undefined>(undefined);

  const visible = open || wakeVisible;

  const scheduleAutoHide = useCallback((ms: number) => {
    activeUntil.current = Date.now() + ms;
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!busyRef.current && Date.now() >= activeUntil.current) {
        active.current = false;
        setWakeVisible(false);
        if (!openRef.current) {
          setHeard('');
          setFeedback('');
          setStatus('Listening for “Hey Buddy”');
        }
      }
    }, ms + 250);
  }, []);

  const showWakeWindow = useCallback(
    (transcript = '', nextStatus = 'Listening') => {
      active.current = true;
      setWakeVisible(true);
      setStatus(nextStatus);
      if (transcript) setHeard(transcript);
      scheduleAutoHide(9500);
    },
    [scheduleAutoHide]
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

      const action = parseBuddyCommand(text);
      if (action.type === 'empty') {
        setStatus('Say a command or song');
        setFeedback('Try “Pause”, “Next song”, or “Open 3D lyrics”.');
        return;
      }

      processing.current = true;
      busyRef.current = true;
      setHeard(text);
      setBusy(true);
      setStatus('Running command');

      try {
        switch (action.type) {
          case 'pause':
            onPause();
            setFeedback(playing ? 'Playback paused.' : 'Already paused.');
            break;
          case 'resume':
            onResume();
            setFeedback(current ? `Playing ${current.name}.` : 'Resumed playback.');
            break;
          case 'next':
            onNext();
            setFeedback('Skipped to next track.');
            break;
          case 'previous':
            onPrevious();
            setFeedback('Went to previous track.');
            break;
          case 'restart':
            onRestartTrack();
            setFeedback('Restarted current track.');
            break;
          case 'shuffle': {
            const nextState = onSetShuffle(action.value);
            setFeedback(nextState ? 'Shuffle enabled.' : 'Shuffle turned off.');
            break;
          }
          case 'seekBy':
            if (!current) {
              setFeedback('Start playing a track first.');
            } else {
              onSeekBy(action.seconds);
              setFeedback(action.seconds >= 0 ? `Skipped ahead ${action.seconds}s.` : `Rewound ${Math.abs(action.seconds)}s.`);
            }
            break;
          case 'seekTo':
            if (!current) {
              setFeedback('Start playing a track first.');
            } else {
              onSeekTo(action.seconds);
              setFeedback(action.seconds === 'halfway' ? 'Jumped to halfway.' : `Jumped to ${fmt(action.seconds)}.`);
            }
            break;
          case 'volumeDelta': {
            onVolume(action.delta);
            const est = Math.max(0, Math.min(100, volume + action.delta));
            setFeedback(`Volume ${action.delta > 0 ? 'up' : 'down'} (${est}%).`);
            break;
          }
          case 'volumeSet':
            onSetVolume(action.value);
            setFeedback(`Volume set to ${action.value}%.`);
            break;
          case 'mute':
            onMuteToggle(action.muted === 'toggle' ? volume > 0 : action.muted);
            setFeedback(action.muted ? 'Audio muted.' : 'Audio unmuted.');
            break;
          case 'like':
            if (!current) {
              setFeedback('No track is currently playing.');
            } else {
              onLike(action.value);
              const target = action.value === 'toggle' ? !isLiked : action.value;
              setFeedback(target ? `Saved “${current.name}” to Liked Songs.` : `Removed “${current.name}” from Liked Songs.`);
            }
            break;
          case 'nowPlaying':
            setFeedback(current ? `${current.name} — ${current.artist}` : 'Nothing is playing right now.');
            break;
          case 'timeRemaining':
            if (!current) {
              setFeedback('Nothing is playing right now.');
            } else {
              const left = Math.max(0, (duration || current.duration || 0) - time);
              setFeedback(`${fmt(time)} elapsed · ${fmt(left)} remaining`);
            }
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
              lyrics: current ? 'Opened synced lyrics.' : 'Play a track to view lyrics.',
              lyrics3d: current ? 'Launched 3D Lyrics.' : 'Play a track to launch 3D Lyrics.',
            };
            setFeedback(labels[action.target]);
            break;
          }
          case 'refreshHome':
            onRefreshHome();
            setFeedback('Loading fresh Home recommendations.');
            break;
          case 'theme':
            onSetTheme(action.value);
            setFeedback(`Switched theme to ${action.value}.`);
            break;
          case 'amoled':
            onSetAmoled(action.value);
            setFeedback(action.value ? 'AMOLED black enabled.' : 'AMOLED black disabled.');
            break;
          case 'compactPlayer':
            onSetCompactPlayer(action.value);
            setFeedback(action.value ? 'Compact player enabled.' : 'Default player bar restored.');
            break;
          case 'ambient':
            onSetAmbient(action.value);
            setFeedback(action.value ? 'Ambient background enabled.' : 'Ambient background disabled.');
            break;
          case 'sleepTimer':
            onSetSleepTimer(action.value);
            setFeedback(
              action.value === 'off'
                ? 'Sleep timer cancelled.'
                : action.value === 'end'
                  ? 'Sleep timer set for end of song.'
                  : `Sleep timer set for ${action.value} minutes.`
            );
            break;
          case 'discoverSearch':
            onDiscoverSearch(action.query);
            setFeedback(`Searching Discover for “${action.query}”.`);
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
            setWakeVisible(false);
            onOpenChange(false);
            setFeedback('');
            break;
          case 'stopBuddy':
            setWakeVisible(false);
            onOpenChange(false);
            onToggleEnabled(false);
            setFeedback('Buddy microphone turned off.');
            break;
        }
      } catch {
        setStatus('Could not complete command');
        setFeedback('Please try again.');
      } finally {
        processing.current = false;
        busyRef.current = false;
        setBusy(false);
        setSpeechActive(false);
        setStatus(enabled ? (openRef.current ? 'Ready · Listening directly' : 'Listening for “Hey Buddy”') : 'Microphone paused');
        window.clearTimeout(commandTimer.current);
        commandBuffer.current = '';
        if (!openRef.current) {
          scheduleAutoHide(5500);
        }
      }
    },
    [
      current,
      duration,
      enabled,
      isLiked,
      onDiscoverSearch,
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
      onSetShuffle,
      onSetSleepTimer,
      onSetTheme,
      onSetVolume,
      onToggleEnabled,
      onVolume,
      playing,
      scheduleAutoHide,
      time,
      volume,
    ]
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
    // Always recognize English, independent of browser UI locale.
    instance.lang = 'en-US';

    const queueBufferExecution = (rawCommand: string) => {
      const cmd = cleanSpeechText(rawCommand);
      commandBuffer.current = cmd;
      if (!cmd) return;
      const parsed = parseBuddyCommand(cmd);
      const delay = isInstantCommand(parsed) ? 240 : 850;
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
      setStatus(openRef.current ? 'Ready · Listening directly' : 'Listening for “Hey Buddy”');
    };
    instance.onaudiostart = () => setListening(true);
    instance.onspeechstart = () => {
      if (active.current || openRef.current) {
        setSpeechActive(true);
        setStatus('Hearing speech…');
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

        // Prefer any alternative containing a wake phrase or direct non-search command
        const wakeHit = alternatives
          .map((alt) => ({ alt, wake: extractWakeCommand(alt) }))
          .find((item) => item.wake.matched);

        const primary = alternatives[0];

        if (!result.isFinal) {
          if (wakeHit) {
            showWakeWindow(wakeHit.wake.command || 'Listening…', 'Hearing command…');
          } else if (openRef.current || active.current) {
            setHeard(primary);
            setSpeechActive(true);
            setStatus('Hearing speech…');
          }
          continue;
        }

        // Final result handling
        setSpeechActive(false);

        if (wakeHit) {
          const cmd = wakeHit.wake.command;
          showWakeWindow(cmd || 'Listening…', cmd ? 'Preparing command…' : 'Listening');
          window.clearTimeout(commandTimer.current);
          if (cmd) {
            queueBufferExecution(cmd);
          } else {
            commandBuffer.current = '';
          }
          continue;
        }

        // Direct execution when HUD is pinned open or within active wake window
        const inDirectSession = openRef.current || (active.current && Date.now() < activeUntil.current);
        if (!inDirectSession) continue;

        // Choose first alternative that maps to a direct built-in control if available
        const bestAlt =
          alternatives.find((alt) => isInstantCommand(parseBuddyCommand(alt))) || primary;

        const combined = cleanSpeechText([commandBuffer.current, bestAlt].filter(Boolean).join(' '));
        if (openRef.current) {
          setHeard(combined);
        } else {
          showWakeWindow(combined, 'Listening');
        }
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
      } else if (event.error === 'no-speech' && (active.current || openRef.current)) {
        setStatus(openRef.current ? 'Ready' : 'Listening for “Hey Buddy”');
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
      : speechActive || listening
        ? 'listening'
        : 'idle';

  return (
    <section
      className={`buddy-hud${open ? ' is-pinned' : ' is-wake'}${busy ? ' is-busy' : ''}${speechActive ? ' is-hearing' : ''}`}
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
                  ? 'Running command'
                  : !enabled
                    ? 'Mic off'
                    : !supported
                      ? 'Text & tap mode'
                      : status}
              </span>
            </div>
            <p className="buddy-hud-sub">
              {enabled
                ? open
                  ? 'Speak directly or “Hey Buddy”'
                  : 'Listening for voice commands'
                : 'Tap any command below or turn on mic'}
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
            title={enabled ? 'Pause microphone' : 'Turn microphone on'}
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

      {/* Live Speech Transcript / Deterministic Feedback Stage */}
      <div className="buddy-stage-box">
        <div className="buddy-stage-row">
          <div className={`buddy-wave${listening && enabled ? ' is-active' : ''}${speechActive ? ' is-speaking' : ''}`} aria-hidden="true">
            <i /><i /><i /><i />
          </div>
          <div className="buddy-stage-copy">
            {heard ? (
              <span className="buddy-heard-line">“{heard}”</span>
            ) : (
              <span className="buddy-prompt-line">
                {enabled && supported
                  ? 'Try “Play chill lofi”, “Open 3D lyrics”, or “Volume 50%”'
                  : 'Use a preset command or type any track below'}
              </span>
            )}
            {feedback && <span className="buddy-feedback-line">{feedback}</span>}
          </div>
        </div>
        {current && (
          <div className="buddy-now-meta">
            <span>Now playing: {current.name}</span>
            <span aria-hidden="true">·</span>
            <span>{volume}% vol</span>
            {shuffled && (
              <>
                <span aria-hidden="true">·</span>
                <span>Shuffle on</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Command Input Bar (works offline / without microphone) */}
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
          placeholder="Type a command or song (e.g. Forward 15 seconds)…"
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

      {/* Full Searchable Categorized Pre-Made Commands Drawer */}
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
