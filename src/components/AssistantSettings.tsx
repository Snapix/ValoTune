import { useEffect, useMemo, useRef, useState } from 'react';
import type { Settings } from '../types';
import {
  BUDDY_CATEGORY_LABELS,
  BUDDY_COMMAND_CATALOG,
  parseConfirmationReply,
  type AgentToolStep,
  type BuddyAction,
  type BuddyCommandCategory,
  type ConfirmOption,
} from '../utils/buddyCommands';
import {
  cancelLoadValoAI,
  probeValoAICache,
  startLoadValoAI,
  unloadValoAI,
  useValoAI,
} from '../lib/buddy/ai-store';
import {
  describeValoAction,
  dispatchValoAction,
  interpretValoCommand,
  type ValoExecutionContext,
  type ValoSiteActions,
} from '../lib/buddy/executor';
import { getBuddyAIModelLabel, type BuddyChatTurn } from '../lib/buddy/local-ai';
import ValoLogoOrb, { type ValoOrbState } from './ValoLogoOrb';
import './AssistantSettings.css';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: string;
  rawJson?: string;
  toolSteps?: AgentToolStep[];
  confirmation?: {
    suggestion?: ConfirmOption;
    alternatives?: ConfirmOption[];
  };
}

interface AssistantSettingsProps {
  settings: Settings;
  setPreference: <K extends keyof Settings>(field: K, value: Settings[K]) => void;
  siteActions: ValoSiteActions;
  execContext: ValoExecutionContext;
}

const TEST_PROMPTS = [
  'Hi Valo',
  'What model are you?',
  "What's ValoTune?",
  'Find 3 chill lofi songs on discover and queue them',
  'Create a workout playlist with 5 upbeat songs',
  "What's in my queue?",
  'Open threed lyrics',
  'AMOLED on, set accent color to cyan',
];

export default function AssistantSettings({
  settings,
  setPreference,
  siteActions,
  execContext,
}: AssistantSettingsProps) {
  const ai = useValoAI();
  const [liveExecution, setLiveExecution] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatPhase, setChatPhase] = useState<ValoOrbState>('standby');
  const [pendingConfirm, setPendingConfirm] = useState<{
    suggestion?: ConfirmOption;
    alternatives?: ConfirmOption[];
  } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hi! I’m Valo (Val), your ValoTune music agent. I have direct access to Discover, Queue, Playlists, Library, Playback, Themes, and 3D Lyrics. Ask me a question or give me a multi-step music command.',
      meta: 'Agent tools connected · discover, queue, playlists, ui, settings',
    },
  ]);

  const [cmdCategory, setCmdCategory] = useState<'all' | BuddyCommandCategory>('all');
  const [cmdFilter, setCmdFilter] = useState('');
  const threadRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void probeValoAICache(settings.valoAutoLoadAI);
  }, [settings.valoAutoLoadAI]);

  useEffect(() => {
    if (threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
  }, [messages]);

  const filteredCatalog = useMemo(() => {
    const q = cmdFilter.trim().toLowerCase();
    return BUDDY_COMMAND_CATALOG.filter((entry) => {
      if (cmdCategory !== 'all' && entry.category !== cmdCategory) return false;
      if (!q) return true;
      return entry.phrase.toLowerCase().includes(q) || entry.summary.toLowerCase().includes(q);
    });
  }, [cmdCategory, cmdFilter]);

  const buildHistory = (items: ChatMessage[]): BuddyChatTurn[] =>
    items
      .filter((m) => m.id !== 'welcome' && m.id !== 'reset')
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.text }));

  const appendMsg = (msg: Omit<ChatMessage, 'id'>) => {
    setMessages((prev) => [...prev, { ...msg, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }]);
  };

  const runDirectOption = async (option: ConfirmOption) => {
    setPendingConfirm(null);
    setChatBusy(true);
    setChatPhase('executing');
    try {
      const actionSummary = describeValoAction(option.action);
      if (liveExecution) {
        const res = await dispatchValoAction(option.action, siteActions, execContext);
        appendMsg({
          role: 'assistant',
          text: res.feedback || `Executed: ${actionSummary}`,
          meta: `Confirmed · ${actionSummary}`,
          toolSteps: res.toolSteps,
        });
      } else {
        appendMsg({
          role: 'assistant',
          text: `Dry-run confirmed: ${actionSummary}.`,
          meta: 'Preview mode',
        });
      }
    } finally {
      setChatBusy(false);
      setChatPhase('standby');
    }
  };

  const handleSendTest = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || chatBusy) return;
    setChatInput('');
    const nextHistory = buildHistory([...messages, { id: 'tmp', role: 'user', text: trimmed }]);
    appendMsg({ role: 'user', text: trimmed });

    if (pendingConfirm) {
      const reply = parseConfirmationReply(trimmed);
      if (reply === 'yes' && pendingConfirm.suggestion) {
        await runDirectOption(pendingConfirm.suggestion);
        return;
      }
      if (reply === 'no') {
        setPendingConfirm(null);
        appendMsg({
          role: 'assistant',
          text: 'Cancelled. Try another command anytime.',
          meta: 'Confirmation cancelled',
        });
        return;
      }
    }

    setPendingConfirm(null);
    setChatBusy(true);
    setChatPhase('thinking');

    try {
      const interpreted = await interpretValoCommand(trimmed, execContext, {
        history: nextHistory,
        autoConnectAI: settings.valoAutoLoadAI && ai.status !== 'unsupported' && ai.status !== 'cancelled',
      });
      const action: BuddyAction = interpreted.action;
      const summary = describeValoAction(action);
      const engineLabel =
        interpreted.source === 'qwen-ai'
          ? getBuddyAIModelLabel() + ' (WebGPU)'
          : interpreted.source === 'agent'
            ? 'Built-in Agent'
            : interpreted.source === 'fast'
              ? 'Fast Tool Engine'
              : 'Clarification Engine';

      if (action.type === 'confirm' || action.type === 'unknown') {
        setChatPhase('confirming');
        const question = action.type === 'confirm' ? action.question : action.response;
        const confirmData =
          action.type === 'confirm'
            ? { suggestion: action.suggestion, alternatives: action.alternatives }
            : undefined;
        setPendingConfirm(confirmData ?? null);
        appendMsg({
          role: 'assistant',
          text: question,
          meta: `${engineLabel} · Confirmation requested`,
          rawJson: interpreted.rawJson,
          confirmation: confirmData,
        });
        return;
      }

      setChatPhase('executing');
      const isReadOnlyOrChat = action.type === 'chat' || action.type === 'inspectState';
      if (liveExecution || isReadOnlyOrChat) {
        const res = await dispatchValoAction(action, siteActions, execContext, interpreted.aiResponse);
        appendMsg({
          role: 'assistant',
          text: res.feedback || summary,
          meta: isReadOnlyOrChat ? engineLabel : `${engineLabel} · ${summary}`,
          rawJson: interpreted.rawJson,
          toolSteps: res.toolSteps,
        });
      } else {
        appendMsg({
          role: 'assistant',
          text: interpreted.aiResponse || `Would execute: ${summary}`,
          meta: `${engineLabel} · Dry-run preview · ${summary}`,
          rawJson: interpreted.rawJson,
        });
      }
    } catch {
      appendMsg({
        role: 'assistant',
        text: 'Could not interpret that command cleanly. Please try again.',
        meta: 'Error',
      });
    } finally {
      setChatBusy(false);
      window.setTimeout(() => setChatPhase((cur) => (cur === 'confirming' ? cur : 'standby')), 700);
    }
  };

  const progressPct = Math.max(1, Math.min(100, Math.round(ai.progress * 100)));

  const statusText =
    ai.status === 'ready'
      ? `${getBuddyAIModelLabel()} connected (WebGPU)`
      : ai.status === 'downloading'
        ? `Downloading ${getBuddyAIModelLabel()}… ${progressPct}%`
        : ai.status === 'unsupported'
          ? 'WebGPU unavailable · Built-in Agent active'
          : ai.status === 'error'
            ? 'Model error · Built-in Agent active'
            : ai.cached
              ? `${getBuddyAIModelLabel()} cached · Ready to connect`
              : `${getBuddyAIModelLabel()} not loaded yet · Built-in Agent active`;

  const toggleRow = (
    title: string,
    description: string,
    field:
      | 'buddyEnabled'
      | 'valoOrbVisible'
      | 'valoWakeChime'
      | 'valoVoiceReply'
      | 'valoConfirmUnclear'
      | 'valoAutoLoadAI'
  ) => (
    <div className="panel" key={field}>
      <div>
        <b>{title}</b>
        <span>{description}</span>
      </div>
      <button
        type="button"
        className={'toggle ' + (settings[field] ? 'on' : '')}
        role="switch"
        aria-label={title}
        aria-checked={settings[field]}
        onClick={() => setPreference(field, !settings[field])}
      >
        <i />
      </button>
    </div>
  );

  return (
    <div className="assistant-settings">
      {/* 1. Local AI Engine Manager */}
      <section className="assistant-card" aria-label="Local AI model">
        <div className="assistant-card-head">
          <div className="assistant-card-id">
            <ValoLogoOrb state={ai.status === 'downloading' ? 'thinking' : chatPhase} size={40} />
            <div>
              <h3>Local AI Intelligence · Qwen2.5 3B</h3>
              <p>
                {ai.status === 'ready'
                  ? 'Valo Ready · Running privately in browser on WebGPU'
                  : ai.status === 'unsupported'
                    ? ai.error || 'WebGPU unavailable in this browser · Built-in Agent & tool controls remain active'
                    : ai.status === 'downloading'
                      ? 'Downloading & compiling Qwen2.5-3B-Instruct-q4f16_1-MLC (~2.5 GB VRAM)…'
                      : ai.cached
                        ? 'Cached locally in browser · Connect immediately without re-downloading'
                        : 'Primary: Qwen2.5 3B (~2.5 GB VRAM). Automatic 0.5B fallback · Zero API keys required'}
              </p>
            </div>
          </div>

          <div className="assistant-card-actions">
            {ai.status === 'downloading' ? (
              <button type="button" className="btn" onClick={cancelLoadValoAI}>
                Cancel
              </button>
            ) : ai.status === 'ready' ? (
              <button type="button" className="btn" onClick={() => void unloadValoAI()}>
                Unload
              </button>
            ) : ai.status !== 'unsupported' ? (
              <button type="button" className="btn sync-primary" onClick={() => void startLoadValoAI()}>
                {ai.status === 'error' ? 'Retry' : ai.cached ? 'Connect AI Model' : 'Download & Connect AI'}
              </button>
            ) : null}
          </div>
        </div>

        {ai.status === 'downloading' && (
          <div className="assistant-ai-progress">
            <div className="assistant-ai-progress-head">
              <span>{ai.progressText}</span>
              <b>{progressPct}%</b>
            </div>
            <div
              className="assistant-ai-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPct}
            >
              <div className="assistant-ai-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}

        {ai.status === 'error' && ai.error && (
          <p className="assistant-ai-error">{ai.error}</p>
        )}
      </section>

      {/* 2. Local AI Agent Chat */}
      <section className="assistant-card assistant-chat-card" aria-label="Local AI test chat">
        <div className="assistant-chat-head">
          <div>
            <h3>Valo Music Agent Chat</h3>
            <p>Full access to Discover, Queue, Playlists, Library, UI Navigation, Themes &amp; 3D Lyrics.</p>
          </div>
          <div className="assistant-chat-controls">
            <label className="assistant-live-switch">
              <input
                type="checkbox"
                checked={liveExecution}
                onChange={(e) => setLiveExecution(e.target.checked)}
              />
              <span>Apply live</span>
            </label>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setPendingConfirm(null);
                setMessages([
                  {
                    id: 'reset',
                    role: 'assistant',
                    text: 'Chat cleared. Ask Valo a question or give a music-app command.',
                    meta: statusText,
                  },
                ]);
              }}
            >
              Clear
            </button>
          </div>
        </div>

        <div className={`assistant-connection-bar is-${ai.status}`}>
          <span className="assistant-status-text">
            <i className={`assistant-status-dot is-${ai.status}`} aria-hidden="true" />
            <span>{statusText}</span>
          </span>
          {ai.status !== 'ready' && ai.status !== 'downloading' && ai.status !== 'unsupported' && (
            <button
              type="button"
              className="assistant-connect-btn"
              onClick={() => void startLoadValoAI()}
            >
              {ai.cached ? 'Connect now' : 'Load Qwen2.5 3B'}
            </button>
          )}
        </div>

        <div className="assistant-test-prompts" aria-label="Sample prompts">
          {TEST_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="assistant-prompt-btn"
              onClick={() => void handleSendTest(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>

        <div className="assistant-chat-thread" ref={threadRef} aria-live="polite">
          {messages.map((msg) => (
            <div key={msg.id} className={`assistant-msg is-${msg.role}`}>
              <div className="assistant-msg-bubble">
                {msg.toolSteps && msg.toolSteps.length > 0 && (
                  <div className="assistant-tool-trace" aria-label="Executed tools">
                    {msg.toolSteps.map((step, idx) => (
                      <span key={`${step.tool}-${idx}`} className={`assistant-tool-chip is-${step.status}`}>
                        <b>{step.tool}</b>
                        <span>{step.detail}</span>
                      </span>
                    ))}
                  </div>
                )}
                <p>{msg.text}</p>
                {msg.meta && <span className="assistant-msg-meta">{msg.meta}</span>}
                {msg.rawJson && (
                  <details className="assistant-msg-json">
                    <summary>Validated model JSON</summary>
                    <pre>{msg.rawJson}</pre>
                  </details>
                )}
                {msg.confirmation && (
                  <div className="assistant-msg-confirm">
                    {msg.confirmation.suggestion && (
                      <button
                        type="button"
                        className="valo-confirm-btn primary"
                        onClick={() => void runDirectOption(msg.confirmation!.suggestion!)}
                      >
                        {msg.confirmation.suggestion.label}
                      </button>
                    )}
                    {msg.confirmation.alternatives?.map((alt) => (
                      <button
                        key={alt.label}
                        type="button"
                        className="valo-confirm-btn"
                        onClick={() => void runDirectOption(alt)}
                      >
                        {alt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <form
          className="assistant-chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendTest(chatInput);
          }}
        >
          <input
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Ask Valo (e.g. Find 3 lofi songs on discover and queue them)…"
            aria-label="Test message for Valo AI"
          />
          <button type="submit" className="btn sync-primary" disabled={!chatInput.trim() || chatBusy}>
            {chatBusy ? 'Working…' : 'Send'}
          </button>
        </form>
      </section>

      {/* 3. Voice, Wake Word & Behavior Settings */}
      <div className="assistant-toggles">
        {toggleRow(
          'Enable Valo voice wake',
          'Listen hands-free for “Hey Val” or “Hey Valo” while active. ValoTune never uploads audio.',
          'buddyEnabled'
        )}
        {toggleRow(
          'Show bottom Valo orb',
          'Keep the animated site-logo assistant anchored at the bottom of the screen for quick tap access.',
          'valoOrbVisible'
        )}
        <div className="panel">
          <div>
            <b>Wake phrase</b>
            <span>Choose whether Valo wakes to “Hey Val”, “Hey Valo”, or both.</span>
          </div>
          <select
            className="settings-select"
            value={settings.valoWakeMode}
            onChange={(e) => setPreference('valoWakeMode', e.target.value as Settings['valoWakeMode'])}
            aria-label="Wake phrase"
          >
            <option value="both">Hey Val &amp; Hey Valo</option>
            <option value="val">Hey Val only</option>
            <option value="valo">Hey Valo only</option>
          </select>
        </div>
        <div className="panel">
          <div>
            <b>Speech language</b>
            <span>Accent &amp; language hint for browser voice recognition and spoken replies.</span>
          </div>
          <select
            className="settings-select"
            value={settings.valoLanguage}
            onChange={(e) => setPreference('valoLanguage', e.target.value)}
            aria-label="Speech language"
          >
            <option value="en-US">English (US)</option>
            <option value="en-GB">English (UK)</option>
            <option value="en-IN">English (India)</option>
            <option value="es-ES">Spanish</option>
            <option value="fr-FR">French</option>
            <option value="de-DE">German</option>
            <option value="ja-JP">Japanese</option>
            <option value="ko-KR">Korean</option>
          </select>
        </div>
        <div className="panel">
          <div>
            <b>Follow-up listening window</b>
            <span>How long Valo stays listening after hearing “Hey Val”.</span>
          </div>
          <select
            className="settings-select"
            value={String(settings.valoListenTimeout)}
            onChange={(e) => setPreference('valoListenTimeout', Number(e.target.value) as 6 | 10 | 15)}
            aria-label="Follow-up listening window"
          >
            <option value="6">6 seconds</option>
            <option value="10">10 seconds</option>
            <option value="15">15 seconds</option>
          </select>
        </div>
        {toggleRow(
          'Wake chime sound',
          'Play a soft tone when Valo hears “Hey Val” or wakes on tap.',
          'valoWakeChime'
        )}
        {toggleRow(
          'Spoken confirmations',
          'Read Valo responses aloud using your browser’s speech synthesis.',
          'valoVoiceReply'
        )}
        {toggleRow(
          'Ask confirmation when unsure',
          'Prompt you to confirm ambiguous or unclear commands instead of guessing blindly.',
          'valoConfirmUnclear'
        )}
        {toggleRow(
          'Auto-connect local AI',
          'Automatically connect cached Qwen2.5 3B weights (or the 0.5B fallback) on open-ended chat when WebGPU is supported.',
          'valoAutoLoadAI'
        )}
      </div>

      {/* 4. Full Command Reference */}
      <section className="assistant-card" aria-label="Valo command reference">
        <div className="assistant-chat-head">
          <div>
            <h3>Command Reference ({BUDDY_COMMAND_CATALOG.length})</h3>
            <p>Click any command below to run it right in the chat.</p>
          </div>
          <input
            type="search"
            className="assistant-catalog-search"
            value={cmdFilter}
            onChange={(e) => setCmdFilter(e.target.value)}
            placeholder="Filter commands…"
            aria-label="Filter Valo commands"
          />
        </div>

        <div className="assistant-category-tabs" role="tablist" aria-label="Command categories">
          {BUDDY_CATEGORY_LABELS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={cmdCategory === tab.id}
              className={cmdCategory === tab.id ? 'active' : ''}
              onClick={() => setCmdCategory(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="assistant-catalog-grid">
          {filteredCatalog.map((item) => (
            <button
              key={item.id}
              type="button"
              className="assistant-catalog-item"
              onClick={() => void handleSendTest(item.phrase)}
            >
              <b>“{item.phrase}”</b>
              <span>{item.summary}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
