import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Song } from '../types';
import {
  cleanSpeechText,
  extractWakeCommand,
  isInstantCommand,
  parseConfirmationReply,
  parseFastBuddyCommand,
  type BuddyAction,
  type BuddyNavTarget,
  type ConfirmOption,
} from '../utils/buddyCommands';
import { probeValoAICache } from '../lib/buddy/ai-store';
import {
  dispatchValoAction,
  interpretValoCommand,
  type ValoExecutionContext,
  type ValoSiteActions,
} from '../lib/buddy/executor';
import ValoLogoOrb, { type ValoOrbState } from './ValoLogoOrb';
import './Buddy.css';

export type { BuddyNavTarget };

type Props = ValoSiteActions &
  ValoExecutionContext & {
    enabled: boolean;
    orbVisible: boolean;
    wakeMode: 'both' | 'val' | 'valo';
    wakeChime: boolean;
    voiceReply: boolean;
    listenTimeout: 6 | 10 | 15;
    speechLang: string;
    autoLoadAI: boolean;
  };

type SpeechAlternative = { transcript?: string; confidence?: number };
type RecognitionResult = { isFinal: boolean; length: number; [index: number]: SpeechAlternative };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };

function playWakeChime() {
  if (typeof window === 'undefined') return;
  try {
    const Ctx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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

function speakFeedback(text: string, lang: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang || 'en-US';
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  } catch {
    /* ignore speechSynthesis errors */
  }
}

export default function Buddy(props: Props) {
  const {
    enabled,
    orbVisible,
    wakeMode,
    wakeChime,
    voiceReply,
    listenTimeout,
    speechLang,
    confirmUnclear,
    autoLoadAI,
    current,
    queue = [],
    playing,
    shuffled,
    repeat,
    volume,
    time,
    duration,
    isLiked,
    activeTab,
    fullscreenOpen,
    playlists,
    likedCount,
    likedSample,
    recentCount,
    recentSample,
    theme,
    amoled,
    accent,
    kl3dPreset,
    sleepTimer,
    onToggleEnabled,
    onNavigate,
  } = props;

  const [promptOpen, setPromptOpen] = useState(false);
  const [orbPhase, setOrbPhase] = useState<ValoOrbState>('standby');
  const [statusLabel, setStatusLabel] = useState('Say “Hey Val”');
  const [heard, setHeard] = useState('');
  const [feedback, setFeedback] = useState('');
  const [toolTrace, setToolTrace] = useState<Array<{ tool: string; detail: string; status: 'ok' | 'info' | 'warn' }>>([]);
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [speechActive, setSpeechActive] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<{
    question: string;
    suggestion?: ConfirmOption;
    alternatives?: ConfirmOption[];
  } | null>(null);

  const recognition = useRef<any>(null);
  const activeUntil = useRef(0);
  const active = useRef(false);
  const promptOpenRef = useRef(promptOpen);
  promptOpenRef.current = promptOpen;
  const restart = useRef(false);
  const restartTimer = useRef<number | undefined>(undefined);
  const hideTimer = useRef<number | undefined>(undefined);
  const phaseTimer = useRef<number | undefined>(undefined);
  const executeRef = useRef<(raw: string) => Promise<void>>(async () => undefined);
  const processing = useRef(false);
  const busyRef = useRef(false);
  const lastCommand = useRef({ value: '', at: 0 });
  const commandBuffer = useRef('');
  const commandTimer = useRef<number | undefined>(undefined);
  const historyRef = useRef<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const execCtx = useMemo<ValoExecutionContext>(
    () => ({
      current,
      queue,
      playing,
      shuffled,
      repeat,
      volume,
      time,
      duration,
      isLiked,
      confirmUnclear,
      activeTab,
      fullscreenOpen,
      playlists,
      likedCount,
      likedSample,
      recentCount,
      recentSample,
      theme,
      amoled,
      accent,
      kl3dPreset,
      sleepTimer,
    }),
    [
      accent,
      activeTab,
      amoled,
      confirmUnclear,
      current,
      duration,
      fullscreenOpen,
      isLiked,
      kl3dPreset,
      likedCount,
      likedSample,
      playing,
      playlists,
      queue,
      recentCount,
      recentSample,
      repeat,
      shuffled,
      sleepTimer,
      theme,
      time,
      volume,
    ]
  );

  // Warm up cached WebLLM Qwen model cleanly on background if enabled
  useEffect(() => {
    void probeValoAICache(autoLoadAI);
  }, [autoLoadAI]);

  const scheduleAutoHide = useCallback(
    (ms: number) => {
      activeUntil.current = Date.now() + ms;
      window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => {
        if (!busyRef.current && Date.now() >= activeUntil.current) {
          active.current = false;
          setOrbPhase('standby');
          setPendingConfirm(null);
          setPromptOpen(false);
          setHeard('');
          setFeedback('');
          setToolTrace([]);
          setStatusLabel(enabled ? 'Say “Hey Val”' : 'Tap to ask Valo');
        }
      }, ms + 200);
    },
    [enabled]
  );

  const showWakeWindow = useCallback(
    (transcript = '', nextStatus = 'Listening… Say your command', chime = false) => {
      const newlyWoken = !active.current;
      active.current = true;
      window.clearTimeout(phaseTimer.current);
      setOrbPhase('listening');
      setPromptOpen(true);
      setStatusLabel(nextStatus);
      if (transcript) setHeard(transcript);
      if (chime && newlyWoken && wakeChime) playWakeChime();
      scheduleAutoHide(listenTimeout * 1000);
    },
    [listenTimeout, scheduleAutoHide, wakeChime]
  );

  const runActionDirect = useCallback(
    async (action: BuddyAction, aiResponse?: string) => {
      window.clearTimeout(phaseTimer.current);
      setPendingConfirm(null);
      setToolTrace([]);
      setOrbPhase('executing');
      setStatusLabel('Executing…');
      busyRef.current = true;

      try {
        const res = await dispatchValoAction(action, props, execCtx, aiResponse);
        if (res.toolSteps?.length) setToolTrace(res.toolSteps);
        if (res.confirmation) {
          setPendingConfirm(res.confirmation);
          setFeedback(res.feedback);
          setOrbPhase('confirming');
          setStatusLabel('Confirmation needed');
          setPromptOpen(true);
          active.current = true;
          scheduleAutoHide(Math.max(15000, listenTimeout * 1000));
          if (voiceReply) speakFeedback(res.feedback, speechLang);
          return;
        }

        if (res.feedback) {
          setFeedback(res.feedback);
          if (voiceReply) speakFeedback(res.feedback, speechLang);
        }

        if (res.shouldCloseOverlay) {
          active.current = false;
          setPromptOpen(false);
          setOrbPhase('standby');
          return;
        }

        setPromptOpen(true);
        phaseTimer.current = window.setTimeout(() => {
          setOrbPhase('standby');
          setStatusLabel(enabled ? 'Say “Hey Val”' : 'Ready');
        }, 1250);
        scheduleAutoHide(5800);
      } finally {
        busyRef.current = false;
        active.current = false;
      }
    },
    [enabled, execCtx, listenTimeout, props, scheduleAutoHide, speechLang, voiceReply]
  );

  const execute = useCallback(
    async (raw: string) => {
      const text = cleanSpeechText(raw);
      if (!text || processing.current) return;

      if (pendingConfirm) {
        const reply = parseConfirmationReply(text);
        if (reply === 'yes' && pendingConfirm.suggestion) {
          setHeard(text);
          await runActionDirect(pendingConfirm.suggestion.action);
          return;
        }
        if (reply === 'no') {
          setHeard(text);
          setPendingConfirm(null);
          setFeedback('Cancelled.');
          setOrbPhase('standby');
          scheduleAutoHide(2400);
          return;
        }
      }

      const lowerKey = text.toLowerCase();
      const now = Date.now();
      if (lastCommand.current.value === lowerKey && now - lastCommand.current.at < 1000) {
        return;
      }
      lastCommand.current = { value: lowerKey, at: now };

      processing.current = true;
      busyRef.current = true;
      window.clearTimeout(phaseTimer.current);
      setPendingConfirm(null);
      setToolTrace([]);
      setPromptOpen(true);
      setHeard(text);
      setOrbPhase('thinking');
      setStatusLabel('Thinking…');

      try {
        const interpreted = await interpretValoCommand(raw, execCtx, { history: historyRef.current });
        if (interpreted.action.type === 'empty') {
          setOrbPhase('listening');
          setStatusLabel('Listening… Say your command');
          setFeedback('Try “Open 3D lyrics”, “Play 3D by Jungkook”, or “Create a workout playlist”.');
          scheduleAutoHide(7000);
          return;
        }

        setOrbPhase('executing');
        setStatusLabel(interpreted.source === 'qwen-ai' ? 'Executing AI command…' : 'Executing…');

        const res = await dispatchValoAction(interpreted.action, props, execCtx, interpreted.aiResponse);
        if (res.toolSteps?.length) setToolTrace(res.toolSteps);

        if (res.confirmation) {
          setPendingConfirm(res.confirmation);
          setFeedback(res.feedback);
          setOrbPhase('confirming');
          setStatusLabel('Confirmation needed');
          setPromptOpen(true);
          active.current = true;
          scheduleAutoHide(Math.max(15000, listenTimeout * 1000));
          if (voiceReply) speakFeedback(res.feedback, speechLang);
          return;
        }

        if (res.feedback) {
          setFeedback(res.feedback);
          historyRef.current = [
            ...historyRef.current,
            { role: 'user' as const, content: text },
            { role: 'assistant' as const, content: res.feedback },
          ].slice(-6);
          if (voiceReply) speakFeedback(res.feedback, speechLang);
        }

        if (res.shouldCloseOverlay) {
          active.current = false;
          setPromptOpen(false);
          setOrbPhase('standby');
          return;
        }

        phaseTimer.current = window.setTimeout(() => {
          setOrbPhase('standby');
          setStatusLabel(enabled ? 'Say “Hey Val”' : 'Tap to ask Valo');
        }, 1250);
        scheduleAutoHide(6500);
      } catch {
        setOrbPhase('confirming');
        setStatusLabel('Could not complete');
        setFeedback('Something interrupted that command. Please try again.');
        scheduleAutoHide(5000);
      } finally {
        processing.current = false;
        busyRef.current = false;
        setSpeechActive(false);
        if (!pendingConfirm) active.current = false;
        window.clearTimeout(commandTimer.current);
        commandBuffer.current = '';
      }
    },
    [enabled, execCtx, listenTimeout, pendingConfirm, props, runActionDirect, scheduleAutoHide, speechLang, voiceReply]
  );

  executeRef.current = execute;

  useEffect(() => {
    if (!enabled) {
      restart.current = false;
      window.clearTimeout(restartTimer.current);
      window.clearTimeout(commandTimer.current);
      commandBuffer.current = '';
      try {
        recognition.current?.abort?.();
      } catch {
        /* already stopped */
      }
      recognition.current = null;
      active.current = false;
      setListening(false);
      setSpeechActive(false);
      if (!promptOpenRef.current) {
        setOrbPhase('standby');
        setStatusLabel('Tap to ask Valo');
      }
      return;
    }

    const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Speech) {
      setSupported(false);
      setStatusLabel('Voice unavailable · Type command');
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
    instance.lang = speechLang || 'en-US';

    const queueBufferExecution = (rawCommand: string) => {
      const cmd = cleanSpeechText(rawCommand);
      commandBuffer.current = cmd;
      if (!cmd) return;
      const parsedFast = parseFastBuddyCommand(rawCommand, { currentArtist: execCtx.current?.artist });
      const delay = isInstantCommand(parsedFast) ? 240 : 900;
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
      if (!busyRef.current) {
        setStatusLabel(active.current ? 'Listening… Say your command' : 'Say “Hey Val”');
      }
    };
    instance.onaudiostart = () => setListening(true);
    instance.onspeechstart = () => {
      if (active.current) {
        setSpeechActive(true);
        setOrbPhase('listening');
        setStatusLabel('Listening…');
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
          (_, index) => result[index]?.transcript || ''
        )
          .map((t) => t.trim())
          .filter(Boolean);

        if (!alternatives.length) continue;

        const wakeHit = alternatives
          .map((alt) => ({ alt, wake: extractWakeCommand(alt, wakeMode) }))
          .find((item) => item.wake.matched);

        const primary = alternatives[0];

        if (!result.isFinal) {
          if (wakeHit) {
            showWakeWindow(wakeHit.wake.command || 'Listening…', 'Listening…', true);
          } else if (active.current && Date.now() < activeUntil.current) {
            setHeard(cleanSpeechText(primary));
            setSpeechActive(true);
            setOrbPhase('listening');
            setStatusLabel('Listening…');
          }
          continue;
        }

        setSpeechActive(false);

        if (wakeHit) {
          const cmd = wakeHit.wake.command;
          showWakeWindow(cmd || 'Listening…', cmd ? 'Thinking…' : 'Listening… Say your command', true);
          window.clearTimeout(commandTimer.current);
          if (cmd) {
            queueBufferExecution(cmd);
          } else {
            commandBuffer.current = '';
          }
          continue;
        }

        const inWakeWindow = active.current && Date.now() < activeUntil.current;
        if (!inWakeWindow) continue;

        const bestAlt =
          alternatives.find((alt) => isInstantCommand(parseFastBuddyCommand(alt, { currentArtist: execCtx.current?.artist }))) ||
          primary;

        const combined = [commandBuffer.current, bestAlt].filter(Boolean).join(' ').trim();
        showWakeWindow(cleanSpeechText(combined), 'Listening…', false);
        queueBufferExecution(combined);
      }
    };

    instance.onerror = (event: any) => {
      setSpeechActive(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setStatusLabel('Mic permission needed');
        setFeedback('Allow mic access or tap Valo at the bottom to type a command.');
        restart.current = false;
      } else if (event.error === 'audio-capture') {
        setStatusLabel('No mic detected · Tap to type');
      } else if (event.error === 'no-speech') {
        if (!busyRef.current) setStatusLabel(active.current ? 'Listening… Say your command' : 'Say “Hey Val”');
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
      setStatusLabel('Mic permission needed');
    }

    return () => {
      disposed = true;
      restart.current = false;
      window.clearTimeout(restartTimer.current);
      window.clearTimeout(hideTimer.current);
      window.clearTimeout(commandTimer.current);
      window.clearTimeout(phaseTimer.current);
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
  }, [enabled, execCtx.current?.artist, showWakeWindow, speechLang, wakeMode]);

  useEffect(() => {
    if (!promptOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        active.current = false;
        setPendingConfirm(null);
        setPromptOpen(false);
        setOrbPhase('standby');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [promptOpen]);

  const handleManualSubmit = (phrase: string) => {
    const clean = phrase.trim();
    if (!clean) return;
    setManualInput('');
    void execute(clean);
  };

  const handleOrbClick = () => {
    if (promptOpen) {
      active.current = false;
      setPendingConfirm(null);
      setPromptOpen(false);
      setOrbPhase('standby');
      window.clearTimeout(hideTimer.current);
      return;
    }
    window.clearTimeout(hideTimer.current);
    setPromptOpen(true);
    if (enabled && supported) {
      active.current = true;
      setOrbPhase('listening');
      setStatusLabel('Listening… Say or type command');
      if (wakeChime) playWakeChime();
      scheduleAutoHide(listenTimeout * 1000);
    } else {
      setOrbPhase('standby');
      setStatusLabel('Ask Valo');
    }
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  const showDock = orbVisible || promptOpen || orbPhase !== 'standby';
  if (!showDock) return null;

  const effectiveOrbState: ValoOrbState =
    orbPhase !== 'standby'
      ? orbPhase
      : speechActive || (promptOpen && enabled && supported)
        ? 'listening'
        : 'standby';

  const orbAriaLabel =
    effectiveOrbState === 'listening'
      ? 'Valo assistant listening'
      : effectiveOrbState === 'thinking'
        ? 'Valo assistant thinking'
        : effectiveOrbState === 'executing'
          ? 'Valo assistant executing command'
          : effectiveOrbState === 'confirming'
            ? 'Valo assistant needs confirmation'
            : 'Open Valo assistant';

  return (
    <div className={`valo-dock${promptOpen ? ' is-open' : ''}`} data-valo-state={effectiveOrbState}>
      {promptOpen && (
        <section
          className={`valo-bubble is-${effectiveOrbState}`}
          role="dialog"
          aria-label="Valo assistant"
          aria-live="polite"
        >
          <header className="valo-bubble-head">
            <div className="valo-bubble-title">
              <strong>Valo</strong>
              <span aria-hidden="true">·</span>
              <span className="valo-state-text">{statusLabel}</span>
            </div>
            <div className="valo-bubble-actions">
              <button
                type="button"
                className={`valo-mini-btn${enabled && listening ? ' is-live' : ''}`}
                onClick={() => onToggleEnabled(!enabled)}
                aria-pressed={enabled}
                title={enabled ? 'Pause Hey Val voice wake' : 'Enable Hey Val voice wake'}
              >
                {enabled ? 'Mic on' : 'Mic off'}
              </button>
              <button
                type="button"
                className="valo-mini-btn"
                onClick={() => {
                  setPromptOpen(false);
                  onNavigate('settings_assistant');
                }}
                title="Open Assistant Settings & Local AI Chat"
              >
                AI Chat
              </button>
              <button
                type="button"
                className="valo-mini-btn"
                onClick={() => {
                  active.current = false;
                  setPendingConfirm(null);
                  setPromptOpen(false);
                  setOrbPhase('standby');
                }}
                aria-label="Close Valo prompt"
              >
                ✕
              </button>
            </div>
          </header>

          {(heard || feedback || toolTrace.length > 0) && (
            <div className="valo-bubble-copy">
              {heard && <p className="valo-heard">“{heard}”</p>}
              {toolTrace.length > 0 && (
                <div className="valo-tool-trace" aria-label="Agent actions">
                  {toolTrace.map((step, idx) => (
                    <span key={`${step.tool}-${idx}`} className={`valo-tool-chip is-${step.status}`}>
                      <b>{step.tool}</b>
                      <span>{step.detail}</span>
                    </span>
                  ))}
                </div>
              )}
              {feedback && <p className="valo-feedback">{feedback}</p>}
            </div>
          )}

          {pendingConfirm && (
            <div className="valo-confirm-row" role="group" aria-label="Confirm action">
              {pendingConfirm.suggestion && (
                <button
                  type="button"
                  className="valo-confirm-btn primary"
                  onClick={() => void runActionDirect(pendingConfirm.suggestion!.action)}
                >
                  {pendingConfirm.suggestion.label}
                </button>
              )}
              {pendingConfirm.alternatives?.map((alt) => (
                <button
                  key={alt.label}
                  type="button"
                  className="valo-confirm-btn"
                  onClick={() => void runActionDirect(alt.action)}
                >
                  {alt.label}
                </button>
              ))}
              <button
                type="button"
                className="valo-confirm-btn subtle"
                onClick={() => {
                  setPendingConfirm(null);
                  setFeedback('Cancelled.');
                  setOrbPhase('standby');
                  scheduleAutoHide(2200);
                }}
              >
                Cancel
              </button>
            </div>
          )}

          <form
            className="valo-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              handleManualSubmit(manualInput);
            }}
          >
            <input
              ref={inputRef}
              value={manualInput}
              onChange={(e) => {
                setManualInput(e.target.value);
                if (promptOpen) scheduleAutoHide(18000);
              }}
              placeholder={
                pendingConfirm
                  ? 'Reply “yes”, “no”, or type another command…'
                  : 'Ask Valo (e.g. Open 3D lyrics, Play song1, song2 by Artist)…'
              }
              aria-label="Ask Valo"
            />
            <button type="submit" disabled={!manualInput.trim()}>
              Send
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className={`valo-orb-trigger is-${effectiveOrbState}`}
        onClick={handleOrbClick}
        aria-label={orbAriaLabel}
        aria-expanded={promptOpen}
        title={enabled ? 'Valo · Say “Hey Val” or tap to ask' : 'Tap to ask Valo'}
      >
        <ValoLogoOrb state={effectiveOrbState} size={52} />
        {effectiveOrbState !== 'standby' && !promptOpen && (
          <span className="valo-orb-caption">{statusLabel}</span>
        )}
      </button>
    </div>
  );
}
