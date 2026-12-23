import type { Song } from '../../types';
import {
  buildConfirmationAction,
  parseBuddyCommand,
  parseConversationalFallback,
  parseFastBuddyCommand,
  type AgentToolStep,
  type BuddyAction,
  type BuddyInspectTarget,
  type BuddyNavTarget,
  type ConfirmOption,
} from '../../utils/buddyCommands';
import { ensureValoAIReady, getValoAIState } from './ai-store';
import {
  BUDDY_AI_MODEL,
  interpretWithBuddyAI,
  isBuddyAILoaded,
  type BuddyChatTurn,
} from './local-ai';

export interface ValoSiteActions {
  onToggleEnabled: (enabled: boolean) => void;
  onSearch: (query: string, mode: 'play' | 'queue') => Promise<Song[]>;
  onSearchMulti: (tracks: Array<{ query: string; label: string }>, mode: 'play' | 'queue') => Promise<Song[]>;
  onApplyTracks: (songs: Song[], mode: 'play' | 'queue') => Song[];
  onDiscoverInspect: (query: string) => Promise<Song[]>;
  onDiscoverSearch: (query: string) => void;
  onFindSimilar: (current?: Song | null) => Promise<Song[]>;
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
  onSetHighContrast: (value: boolean | 'toggle') => void;
  onSetReduceMotion: (value: boolean | 'toggle') => void;
  onSetAutoplay: (value: boolean | 'toggle') => void;
  onSetAccent: (color: string) => void;
  onSetLyricsFontSize: (value: 'small' | 'medium' | 'large') => void;
  onSetLyricsAlignment: (value: 'left' | 'center') => void;
  onSetKl3dPreset: (presetId: 'cinematic' | 'neon' | 'minimal' | 'calm' | 'club') => void;
  onSetSleepTimer: (value: 'off' | '15' | '30' | '60' | 'end') => void;
  onPlayCollection: (collection: 'liked' | 'recent') => string;
  onPlaylistAction: (operation: 'create' | 'addCurrent' | 'play', name: string) => string;
  onBuildPlaylist: (name: string, tracks: Song[], playAfter?: boolean, openPlaylist?: boolean) => string;
  onClearQueue: () => void;
  onPlayQueueIndex: (index: number) => Song | null;
  onRemoveQueueIndex: (index: number) => Song | null;
}

export interface ValoExecutionContext {
  current?: Song | null;
  queue?: Song[];
  playing: boolean;
  shuffled: boolean;
  repeat: 'off' | 'one';
  volume: number;
  time: number;
  duration: number;
  isLiked: boolean;
  confirmUnclear: boolean;
  activeTab?: 'home' | 'library' | 'discover' | 'settings' | 'app';
  fullscreenOpen?: boolean;
  playlists?: Array<{ name: string; count: number; sampleTracks: string[] }>;
  likedCount?: number;
  likedSample?: string[];
  recentCount?: number;
  recentSample?: string[];
  theme?: 'dark' | 'light' | 'system';
  amoled?: boolean;
  accent?: string;
  kl3dPreset?: string;
  sleepTimer?: string;
}

export interface ValoInterpretResult {
  action: BuddyAction;
  source: 'fast' | 'qwen-ai' | 'agent' | 'confirm';
  aiResponse?: string;
  rawJson?: string;
}

export interface ValoDispatchResult {
  feedback: string;
  shouldCloseOverlay?: boolean;
  toolSteps?: AgentToolStep[];
  confirmation?: {
    question: string;
    suggestion?: ConfirmOption;
    alternatives?: ConfirmOption[];
  };
}

function buildAIContextString(ctx: ValoExecutionContext): string {
  const queuePreview = (ctx.queue ?? [])
    .slice(0, 6)
    .map((s, idx) => `${idx + 1}. ${s.name} (${s.artist})`)
    .join('; ');
  const playlistPreview = (ctx.playlists ?? [])
    .slice(0, 8)
    .map((p) => `${p.name} (${p.count})`)
    .join(', ');

  return [
    `Active UI: ${ctx.fullscreenOpen ? 'Fullscreen Player / Lyrics' : ctx.activeTab || 'home'}`,
    `Current song: ${ctx.current ? `${ctx.current.name} by ${ctx.current.artist}` : 'none'}`,
    `Playing: ${ctx.playing}, Shuffle: ${ctx.shuffled}, Repeat: ${ctx.repeat}, Volume: ${ctx.volume}%`,
    `Queue (${ctx.queue?.length ?? 0} tracks): ${queuePreview || 'empty'}`,
    `Playlists (${ctx.playlists?.length ?? 0}): ${playlistPreview || 'none yet'}`,
    `Liked songs: ${ctx.likedCount ?? 0} | Recently played: ${ctx.recentCount ?? 0}`,
    `Theme: ${ctx.theme || 'dark'}, AMOLED: ${Boolean(ctx.amoled)}, 3D Preset: ${ctx.kl3dPreset || 'cinematic'}`,
    `Runtime AI: ${isBuddyAILoaded() ? BUDDY_AI_MODEL : 'Built-in Valo Agent'}`,
  ].join('\n');
}

/**
 * Resolves user speech or text using:
 * 1) Deterministic Fast Command, Multi-Song & Agent Workflow engine (<1ms)
 * 2) Auto-connecting (when opted in) & querying Local Qwen2.5 0.5B Instruct (WebGPU)
 * 3) Conversational / Inspection fallback before asking user confirmation
 */
export async function interpretValoCommand(
  rawText: string,
  ctx: ValoExecutionContext,
  options?: { history?: BuddyChatTurn[]; autoConnectAI?: boolean }
): Promise<ValoInterpretResult> {
  const fast = parseFastBuddyCommand(rawText, { currentArtist: ctx.current?.artist });
  if (fast) {
    return { action: fast, source: 'fast' };
  }

  // In chat mode with WebGPU available, auto-connect cached Qwen2.5 0.5B seamlessly without blocking on a cold download
  if (options?.autoConnectAI && !isBuddyAILoaded()) {
    const aiState = getValoAIState();
    if (aiState.cached && (aiState.status === 'idle' || aiState.status === 'error')) {
      await ensureValoAIReady();
    }
  }

  if (isBuddyAILoaded()) {
    try {
      const aiResult = await interpretWithBuddyAI(
        rawText,
        buildAIContextString(ctx),
        { currentTrack: ctx.current ? { name: ctx.current.name, artist: ctx.current.artist } : null },
        options?.history ?? []
      );
      if (aiResult && aiResult.action.type !== 'unknown' && aiResult.action.type !== 'empty') {
        return {
          action: aiResult.action,
          source: 'qwen-ai',
          aiResponse: aiResult.response,
          rawJson: aiResult.rawJson,
        };
      }
      if (aiResult && aiResult.action.type === 'unknown') {
        const convo = parseConversationalFallback(rawText);
        if (convo) {
          return { action: convo, source: 'qwen-ai', rawJson: aiResult.rawJson };
        }
        const looksConversational =
          rawText.includes('?') ||
          /^(?:who|what|why|how|tell|explain|hi|hey|hello)\b/i.test(rawText.trim());
        if (
          looksConversational &&
          aiResult.response &&
          !/didn't quite catch/i.test(aiResult.response)
        ) {
          return {
            action: { type: 'chat', message: aiResult.response },
            source: 'qwen-ai',
            rawJson: aiResult.rawJson,
          };
        }
        if (ctx.confirmUnclear) {
          return {
            action: buildConfirmationAction(rawText),
            source: 'confirm',
            rawJson: aiResult.rawJson,
          };
        }
        return { action: aiResult.action, source: 'qwen-ai', rawJson: aiResult.rawJson };
      }
    } catch {
      /* gracefully fall back below */
    }
  }

  const convo = parseConversationalFallback(rawText);
  if (convo) {
    return { action: convo, source: 'agent' };
  }

  const fallback = parseBuddyCommand(rawText, {
    confirmUnclear: ctx.confirmUnclear,
    currentArtist: ctx.current?.artist,
  });

  return {
    action: fallback,
    source: fallback.type === 'confirm' ? 'confirm' : 'fast',
  };
}

export function describeValoAction(action: BuddyAction): string {
  switch (action.type) {
    case 'chat':
      return 'Conversational reply';
    case 'inspectState':
      return `Inspect ${action.target.replace('_', ' ')}`;
    case 'discoverPick':
      return `Discover ${action.count} tracks (${action.mode}): “${action.query}”`;
    case 'playlistBuild':
      return `Build playlist “${action.name}” (${action.count} tracks)`;
    case 'pause':
      return 'Pause playback';
    case 'resume':
      return 'Resume playback';
    case 'next':
      return 'Skip to next track';
    case 'previous':
      return 'Previous track';
    case 'restart':
      return 'Restart current track';
    case 'shuffle':
      return `Shuffle ${action.value === 'toggle' ? 'toggle' : action.value ? 'on' : 'off'}`;
    case 'repeat':
      return `Repeat ${action.value === 'toggle' ? 'toggle' : action.value ? 'on' : 'off'}`;
    case 'seekBy':
      return `Seek ${action.seconds > 0 ? '+' : ''}${action.seconds}s`;
    case 'seekTo':
      return action.seconds === 'halfway' ? 'Seek to halfway' : `Seek to ${action.seconds}s`;
    case 'volumeDelta':
      return `Volume ${action.delta > 0 ? '+' : ''}${action.delta}%`;
    case 'volumeSet':
      return `Set volume to ${action.value}%`;
    case 'mute':
      return action.muted ? 'Mute audio' : 'Unmute audio';
    case 'like':
      return action.value ? 'Like current track' : 'Unlike current track';
    case 'nowPlaying':
      return 'Show now playing';
    case 'whatsNext':
      return 'Check next in queue';
    case 'timeRemaining':
      return 'Check remaining time';
    case 'similarMusic':
      return 'Find similar tracks';
    case 'goBack':
      return 'Go back';
    case 'navigate':
      return `Open ${action.target.replace('settings_', 'settings · ')}`;
    case 'refreshHome':
      return 'Refresh Home recommendations';
    case 'theme':
      return `Theme: ${action.value}`;
    case 'amoled':
      return `AMOLED: ${action.value ? 'on' : 'off'}`;
    case 'compactPlayer':
      return `Compact player: ${action.value ? 'on' : 'off'}`;
    case 'ambient':
      return `Ambient background: ${action.value ? 'on' : 'off'}`;
    case 'highContrast':
      return `High contrast: ${action.value ? 'on' : 'off'}`;
    case 'reduceMotion':
      return `Reduce animations: ${action.value ? 'on' : 'off'}`;
    case 'autoplay':
      return `Autoplay: ${action.value ? 'on' : 'off'}`;
    case 'accent':
      return `Accent color ${action.color}`;
    case 'lyricsFontSize':
      return `Lyrics size: ${action.value}`;
    case 'lyricsAlignment':
      return `Lyrics alignment: ${action.value}`;
    case 'kl3dPreset':
      return `3D lyrics preset: ${action.presetId}`;
    case 'sleepTimer':
      return `Sleep timer: ${action.value}`;
    case 'playCollection':
      return `Play ${action.collection} songs`;
    case 'playlist':
      return `Playlist (${action.operation}): ${action.name}`;
    case 'clearQueue':
      return 'Clear queue';
    case 'playQueueIndex':
      return `Play queue track #${action.index}`;
    case 'removeQueueIndex':
      return `Remove queue track #${action.index}`;
    case 'playMulti':
      return `${action.mode === 'queue' ? 'Queue' : 'Play'} ${action.tracks.length} songs`;
    case 'sequence':
      return `Run ${action.steps.length} chained actions`;
    case 'discoverSearch':
      return `Discover search: “${action.query}”`;
    case 'searchPlay':
      return `${action.mode === 'queue' ? 'Queue' : 'Play'} “${action.query}”`;
    case 'confirm':
      return 'Confirmation requested';
    case 'showCommands':
      return 'Open Assistant settings & commands';
    case 'closeBuddy':
      return 'Dismiss Valo prompt';
    case 'stopBuddy':
      return 'Pause Hey Val voice wake';
    case 'unknown':
    case 'empty':
      return 'No action';
  }
}

function formatInspectResponse(
  target: BuddyInspectTarget,
  ctx: ValoExecutionContext
): { feedback: string; toolSteps: AgentToolStep[] } {
  const aiState = getValoAIState();

  if (target === 'model') {
    const modelLine = isBuddyAILoaded()
      ? `I’m Valo, running locally in your browser via ${BUDDY_AI_MODEL} on WebGPU.`
      : aiState.status === 'downloading'
        ? `I’m Valo — currently downloading ${BUDDY_AI_MODEL} (${Math.round(aiState.progress * 100)}%) for WebGPU.`
        : aiState.status === 'unsupported'
          ? `I’m Valo running via the Built-in Agent Engine (${aiState.error || 'WebGPU hardware is unavailable in this browser'}).`
          : `I’m Valo. Local model ${BUDDY_AI_MODEL} is ${aiState.cached ? 'cached and ready to activate' : 'idle — click “Connect AI Model” above to load it on WebGPU'}. Right now the Built-in Agent Engine is handling your commands.`;

    return {
      feedback: `${modelLine} Connected tools: Discover search, Queue editor, Playlist builder, UI navigation, Playback, and Appearance / 3D Lyrics settings.`,
      toolSteps: [
        { tool: 'agent.runtime', detail: isBuddyAILoaded() ? `${BUDDY_AI_MODEL} (WebGPU)` : `Status: ${aiState.status}`, status: 'info' },
        { tool: 'agent.tools', detail: 'discover, queue, playlists, playback, ui, settings', status: 'ok' },
      ],
    };
  }

  if (target === 'queue') {
    const q = ctx.queue ?? [];
    if (!q.length) {
      return {
        feedback: 'Your queue is currently empty. Ask me to play songs or search Discover to add tracks.',
        toolSteps: [{ tool: 'queue.inspect', detail: '0 tracks queued', status: 'info' }],
      };
    }
    const list = q.slice(0, 6).map((s, i) => `${i + 1}. ${s.name} (${s.artist})`).join(' · ');
    const more = q.length > 6 ? ` (+${q.length - 6} more)` : '';
    return {
      feedback: `Queue has ${q.length} track${q.length === 1 ? '' : 's'}: ${list}${more}.`,
      toolSteps: [{ tool: 'queue.inspect', detail: `${q.length} track(s) loaded`, status: 'ok' }],
    };
  }

  if (target === 'playlists') {
    const pls = ctx.playlists ?? [];
    if (!pls.length) {
      return {
        feedback: 'You don’t have any playlists yet. Say “create a chill lofi playlist with 5 songs” and I’ll build one from Discover!',
        toolSteps: [{ tool: 'playlists.list', detail: '0 playlists', status: 'info' }],
      };
    }
    const list = pls.map((p) => `${p.name} (${p.count})`).join(', ');
    return {
      feedback: `You have ${pls.length} playlist${pls.length === 1 ? '' : 's'}: ${list}.`,
      toolSteps: [{ tool: 'playlists.list', detail: `${pls.length} playlist(s)`, status: 'ok' }],
    };
  }

  if (target === 'liked') {
    const count = ctx.likedCount ?? 0;
    const sample = ctx.likedSample?.slice(0, 4).join(', ');
    return {
      feedback: count
        ? `You have ${count} liked song${count === 1 ? '' : 's'}${sample ? `, including ${sample}` : ''}.`
        : 'You have 0 liked songs right now.',
      toolSteps: [{ tool: 'library.liked', detail: `${count} saved track(s)`, status: 'ok' }],
    };
  }

  if (target === 'recent') {
    const count = ctx.recentCount ?? 0;
    const sample = ctx.recentSample?.slice(0, 4).join(', ');
    return {
      feedback: count
        ? `Recently played (${count}): ${sample || 'available in Library'}.`
        : 'No recently played songs recorded yet.',
      toolSteps: [{ tool: 'library.recent', detail: `${count} track(s)`, status: 'ok' }],
    };
  }

  if (target === 'settings') {
    return {
      feedback: `Theme is ${ctx.theme || 'dark'}${ctx.amoled ? ' (AMOLED)' : ''}, 3D lyrics preset is ${ctx.kl3dPreset || 'cinematic'}, sleep timer is ${ctx.sleepTimer || 'off'}, volume ${ctx.volume}%.`,
      toolSteps: [{ tool: 'settings.read', detail: `theme=${ctx.theme || 'dark'}, amoled=${Boolean(ctx.amoled)}`, status: 'ok' }],
    };
  }

  if (target === 'now_playing') {
    return {
      feedback: ctx.current
        ? `Now playing “${ctx.current.name}” by ${ctx.current.artist} (${ctx.playing ? 'playing' : 'paused'}).`
        : 'Nothing is playing right now.',
      toolSteps: [{ tool: 'player.status', detail: ctx.current ? ctx.current.name : 'idle', status: 'ok' }],
    };
  }

  return {
    feedback: `Active screen: ${ctx.fullscreenOpen ? 'Fullscreen Player' : ctx.activeTab || 'home'}. ${ctx.current ? `Playing “${ctx.current.name}”.` : 'Nothing playing.'} Queue: ${ctx.queue?.length ?? 0} tracks · Playlists: ${ctx.playlists?.length ?? 0} · Liked: ${ctx.likedCount ?? 0}.`,
    toolSteps: [{ tool: 'app.inspect', detail: `tab=${ctx.activeTab || 'home'}, queue=${ctx.queue?.length ?? 0}, playlists=${ctx.playlists?.length ?? 0}`, status: 'ok' }],
  };
}

export async function dispatchValoAction(
  action: BuddyAction,
  site: ValoSiteActions,
  ctx: ValoExecutionContext,
  aiResponse?: string
): Promise<ValoDispatchResult> {
  switch (action.type) {
    case 'empty':
      return { feedback: '' };

    case 'chat':
      return { feedback: action.message };

    case 'inspectState': {
      const inspected = formatInspectResponse(action.target, ctx);
      return { feedback: inspected.feedback, toolSteps: inspected.toolSteps };
    }

    case 'unknown':
      return {
        feedback: action.response || 'I did not understand that command.',
        confirmation: { question: action.response || 'Could you rephrase or pick an action?' },
      };

    case 'confirm':
      return {
        feedback: action.question,
        confirmation: {
          question: action.question,
          suggestion: action.suggestion,
          alternatives: action.alternatives,
        },
      };

    case 'showCommands':
      site.onNavigate('settings_assistant');
      return {
        feedback: 'Opening Valo Assistant & Command Reference.',
        toolSteps: [{ tool: 'ui.navigate', detail: 'settings_assistant', status: 'ok' }],
      };

    case 'closeBuddy':
      return { feedback: 'Closed.', shouldCloseOverlay: true };

    case 'stopBuddy':
      site.onToggleEnabled(false);
      return {
        feedback: 'Hey Val wake word paused. Tap the bottom orb anytime.',
        toolSteps: [{ tool: 'assistant.mic', detail: 'paused', status: 'info' }],
      };

    case 'pause':
      site.onPause();
      return { feedback: aiResponse || 'Playback paused.', toolSteps: [{ tool: 'player.pause', detail: 'paused', status: 'ok' }] };

    case 'resume':
      site.onResume();
      return {
        feedback: aiResponse || (ctx.current ? `Playing ${ctx.current.name}.` : 'Resuming playback.'),
        toolSteps: [{ tool: 'player.resume', detail: ctx.current?.name || 'resumed', status: 'ok' }],
      };

    case 'next':
      site.onNext();
      return { feedback: aiResponse || 'Skipped to the next song.', toolSteps: [{ tool: 'player.next', detail: 'next track', status: 'ok' }] };

    case 'previous':
      site.onPrevious();
      return { feedback: aiResponse || 'Went to the previous song.', toolSteps: [{ tool: 'player.prev', detail: 'previous track', status: 'ok' }] };

    case 'restart':
      site.onRestartTrack();
      return {
        feedback: aiResponse || (ctx.current ? `Restarted ${ctx.current.name}.` : 'Restarted track.'),
        toolSteps: [{ tool: 'player.seek', detail: '0:00', status: 'ok' }],
      };

    case 'shuffle': {
      const next = site.onSetShuffle(action.value);
      return {
        feedback: next ? 'Shuffle enabled.' : 'Shuffle turned off.',
        toolSteps: [{ tool: 'queue.shuffle', detail: String(next), status: 'ok' }],
      };
    }

    case 'repeat': {
      const next = site.onSetRepeat(action.value);
      return {
        feedback: next ? 'Repeating current song.' : 'Repeat turned off.',
        toolSteps: [{ tool: 'player.repeat', detail: next ? 'one' : 'off', status: 'ok' }],
      };
    }

    case 'seekBy':
      site.onSeekBy(action.seconds);
      return {
        feedback:
          action.seconds > 0
            ? `Skipped forward ${action.seconds} seconds.`
            : `Rewound ${Math.abs(action.seconds)} seconds.`,
        toolSteps: [{ tool: 'player.seek', detail: `${action.seconds > 0 ? '+' : ''}${action.seconds}s`, status: 'ok' }],
      };

    case 'seekTo':
      site.onSeekTo(action.seconds);
      return {
        feedback:
          action.seconds === 'halfway'
            ? 'Jumped to halfway.'
            : `Jumped to ${Math.floor(action.seconds / 60)}:${String(Math.floor(action.seconds % 60)).padStart(2, '0')}.`,
        toolSteps: [{ tool: 'player.seek', detail: String(action.seconds), status: 'ok' }],
      };

    case 'timeRemaining': {
      if (!ctx.current || !ctx.duration) return { feedback: 'No track timing available right now.' };
      const rem = Math.max(0, Math.round(ctx.duration - ctx.time));
      return {
        feedback: `${Math.floor(rem / 60)}m ${rem % 60}s remaining on ${ctx.current.name}.`,
        toolSteps: [{ tool: 'player.timing', detail: `${rem}s left`, status: 'info' }],
      };
    }

    case 'volumeDelta':
      site.onVolume(action.delta);
      return {
        feedback: action.delta > 0 ? 'Turned volume up.' : 'Turned volume down.',
        toolSteps: [{ tool: 'player.volume', detail: `${action.delta > 0 ? '+' : ''}${action.delta}%`, status: 'ok' }],
      };

    case 'volumeSet':
      site.onSetVolume(action.value);
      return {
        feedback: `Volume set to ${action.value}%.`,
        toolSteps: [{ tool: 'player.volume', detail: `${action.value}%`, status: 'ok' }],
      };

    case 'mute': {
      const targetMute = action.muted === 'toggle' ? ctx.volume > 0 : action.muted;
      site.onMuteToggle(targetMute);
      return {
        feedback: targetMute ? 'Muted.' : 'Unmuted.',
        toolSteps: [{ tool: 'player.mute', detail: String(targetMute), status: 'ok' }],
      };
    }

    case 'like':
      if (!ctx.current) return { feedback: 'Play a song first to save it to Liked Songs.' };
      site.onLike(action.value);
      return {
        feedback:
          action.value === true
            ? `Liked “${ctx.current.name}”.`
            : action.value === false
              ? `Removed “${ctx.current.name}” from Liked.`
              : `Updated like for “${ctx.current.name}”.`,
        toolSteps: [{ tool: 'library.like', detail: ctx.current.name, status: 'ok' }],
      };

    case 'nowPlaying':
      return {
        feedback: ctx.current
          ? `Now playing “${ctx.current.name}” by ${ctx.current.artist}.`
          : 'Nothing is playing right now.',
        toolSteps: [{ tool: 'player.status', detail: ctx.current?.name || 'idle', status: 'info' }],
      };

    case 'whatsNext': {
      const q = ctx.queue ?? [];
      if (!ctx.current || q.length < 2) {
        return { feedback: 'No upcoming song in the queue right now.' };
      }
      const idx = q.findIndex((item) => item.videoId === ctx.current?.videoId);
      const nextTrack = q[(idx >= 0 ? idx + 1 : 1) % q.length];
      return {
        feedback: nextTrack ? `Up next: “${nextTrack.name}” by ${nextTrack.artist}.` : 'Nothing queued next.',
        toolSteps: [{ tool: 'queue.peek', detail: nextTrack?.name || 'none', status: 'info' }],
      };
    }

    case 'similarMusic': {
      const found = await site.onFindSimilar(ctx.current);
      return {
        feedback: found.length
          ? `Found ${found.length} similar tracks in Discover.`
          : 'Opened Discover for similar music.',
        toolSteps: [
          { tool: 'discover.similar', detail: `${found.length} match(es)`, status: 'ok' },
          { tool: 'ui.navigate', detail: 'discover', status: 'ok' },
        ],
      };
    }

    case 'goBack':
      site.onGoBack();
      return { feedback: 'Went back.', toolSteps: [{ tool: 'ui.back', detail: 'navigated back', status: 'ok' }] };

    case 'navigate':
      if ((action.target === 'player' || action.target === 'lyrics' || action.target === 'lyrics3d') && !ctx.current) {
        return {
          feedback: 'Play a song first so I can open lyrics or the fullscreen player.',
          confirmation: {
            question: 'No song is currently loaded. Play a trending track first?',
            suggestion: {
              label: 'Play Trending + Open 3D Lyrics',
              action: {
                type: 'sequence',
                steps: [
                  { type: 'searchPlay', query: 'top trending hits', mode: 'play' },
                  { type: 'navigate', target: action.target },
                ],
              },
            },
          },
        };
      }
      site.onNavigate(action.target);
      return {
        feedback: aiResponse || `Opened ${action.target.replace('settings_', 'settings · ')}.`,
        toolSteps: [{ tool: 'ui.navigate', detail: action.target, status: 'ok' }],
      };

    case 'refreshHome':
      site.onRefreshHome();
      return {
        feedback: 'Refreshing Home recommendations.',
        toolSteps: [{ tool: 'home.refresh', detail: 'new mix loaded', status: 'ok' }],
      };

    case 'theme':
      site.onSetTheme(action.value);
      return {
        feedback: `Switched to ${action.value} theme.`,
        toolSteps: [{ tool: 'settings.theme', detail: action.value, status: 'ok' }],
      };

    case 'amoled':
      site.onSetAmoled(action.value);
      return {
        feedback: action.value === true ? 'AMOLED black enabled.' : 'AMOLED black turned off.',
        toolSteps: [{ tool: 'settings.amoled', detail: String(action.value), status: 'ok' }],
      };

    case 'compactPlayer':
      site.onSetCompactPlayer(action.value);
      return {
        feedback: action.value === true ? 'Compact player enabled.' : 'Default player bar restored.',
        toolSteps: [{ tool: 'settings.compactPlayer', detail: String(action.value), status: 'ok' }],
      };

    case 'ambient':
      site.onSetAmbient(action.value);
      return {
        feedback: action.value === true ? 'Ambient wash enabled.' : 'Ambient wash disabled.',
        toolSteps: [{ tool: 'settings.ambient', detail: String(action.value), status: 'ok' }],
      };

    case 'highContrast':
      site.onSetHighContrast(action.value);
      return {
        feedback: action.value === true ? 'High contrast enabled.' : 'High contrast disabled.',
        toolSteps: [{ tool: 'settings.highContrast', detail: String(action.value), status: 'ok' }],
      };

    case 'reduceMotion':
      site.onSetReduceMotion(action.value);
      return {
        feedback: action.value === true ? 'Reduced animations enabled.' : 'Animations enabled.',
        toolSteps: [{ tool: 'settings.reduceMotion', detail: String(action.value), status: 'ok' }],
      };

    case 'autoplay':
      site.onSetAutoplay(action.value);
      return {
        feedback: action.value === true ? 'Autoplay enabled.' : 'Autoplay disabled.',
        toolSteps: [{ tool: 'settings.autoplay', detail: String(action.value), status: 'ok' }],
      };

    case 'accent':
      site.onSetAccent(action.color);
      return {
        feedback: 'Updated accent colour.',
        toolSteps: [{ tool: 'settings.accent', detail: action.color, status: 'ok' }],
      };

    case 'lyricsFontSize':
      site.onSetLyricsFontSize(action.value);
      return {
        feedback: `Lyrics text size set to ${action.value}.`,
        toolSteps: [{ tool: 'settings.lyricsSize', detail: action.value, status: 'ok' }],
      };

    case 'lyricsAlignment':
      site.onSetLyricsAlignment(action.value);
      return {
        feedback: `Lyrics alignment set to ${action.value}.`,
        toolSteps: [{ tool: 'settings.lyricsAlign', detail: action.value, status: 'ok' }],
      };

    case 'kl3dPreset':
      site.onSetKl3dPreset(action.presetId);
      return {
        feedback: `3D lyrics stage set to ${action.presetId} preset.`,
        toolSteps: [{ tool: 'settings.kl3dPreset', detail: action.presetId, status: 'ok' }],
      };

    case 'sleepTimer':
      site.onSetSleepTimer(action.value);
      return {
        feedback:
          action.value === 'off'
            ? 'Sleep timer cancelled.'
            : action.value === 'end'
              ? 'Sleep timer set for end of song.'
              : `Sleep timer set for ${action.value} minutes.`,
        toolSteps: [{ tool: 'settings.sleepTimer', detail: action.value, status: 'ok' }],
      };

    case 'playCollection':
      return {
        feedback: site.onPlayCollection(action.collection),
        toolSteps: [{ tool: `library.play_${action.collection}`, detail: 'started playback', status: 'ok' }],
      };

    case 'playlist':
      return {
        feedback: site.onPlaylistAction(action.operation, action.name),
        toolSteps: [{ tool: `playlists.${action.operation}`, detail: action.name, status: 'ok' }],
      };

    case 'playlistBuild': {
      const steps: AgentToolStep[] = [];
      const found = await site.onDiscoverInspect(action.query);
      const picked = found.slice(0, action.count);
      steps.push({
        tool: 'discover.search',
        detail: `“${action.query}” → ${found.length} found, picked ${picked.length}`,
        status: picked.length ? 'ok' : 'warn',
      });
      if (!picked.length) {
        return {
          feedback: `I searched Discover for “${action.query}” but couldn’t find playable tracks right now.`,
          toolSteps: steps,
        };
      }
      const msg = site.onBuildPlaylist(action.name, picked, action.playAfter, action.openPlaylist);
      steps.push({
        tool: 'playlists.build',
        detail: `${action.name} (+${picked.length} tracks)`,
        status: 'ok',
      });
      if (action.openPlaylist) {
        steps.push({ tool: 'ui.navigate', detail: 'playlists', status: 'ok' });
      }
      const trackList = picked.map((s) => `${s.name}`).join(', ');
      return {
        feedback: `${msg} Added: ${trackList}.`,
        toolSteps: steps,
      };
    }

    case 'discoverPick': {
      const steps: AgentToolStep[] = [];
      if (action.openDiscover) {
        site.onDiscoverSearch(action.query);
        steps.push({ tool: 'ui.navigate', detail: `discover (“${action.query}”)`, status: 'ok' });
      }
      if (action.mode === 'browse') {
        if (!action.openDiscover) site.onDiscoverSearch(action.query);
        return {
          feedback: `Opened Discover results for “${action.query}”.`,
          toolSteps: [{ tool: 'discover.search', detail: action.query, status: 'ok' }],
        };
      }
      const found = await site.onDiscoverInspect(action.query);
      const picked = found.slice(0, action.count);
      steps.push({
        tool: 'discover.search',
        detail: `“${action.query}” → ${picked.length} track(s)`,
        status: picked.length ? 'ok' : 'warn',
      });
      if (!picked.length) {
        return {
          feedback: `No playable matches found on Discover for “${action.query}”.`,
          toolSteps: steps,
        };
      }
      const applied = site.onApplyTracks(picked, action.mode);
      steps.push({
        tool: action.mode === 'queue' ? 'queue.enqueue' : 'player.play_list',
        detail: `${applied.length} track(s)`,
        status: 'ok',
      });
      const list = applied.slice(0, 4).map((s) => s.name).join(', ');
      return {
        feedback:
          action.mode === 'queue'
            ? `Queued ${applied.length} tracks from Discover: ${list}.`
            : `Playing ${applied.length} tracks from Discover: ${list}.`,
        toolSteps: steps,
      };
    }

    case 'clearQueue':
      site.onClearQueue();
      return {
        feedback: 'Cleared upcoming tracks from queue.',
        toolSteps: [{ tool: 'queue.clear', detail: 'upcoming cleared', status: 'ok' }],
      };

    case 'playQueueIndex': {
      const picked = site.onPlayQueueIndex(action.index);
      return {
        feedback: picked ? `Playing track #${action.index}: “${picked.name}”.` : `Track #${action.index} is not in your queue.`,
        toolSteps: [{ tool: 'queue.play_index', detail: picked ? picked.name : `invalid #${action.index}`, status: picked ? 'ok' : 'warn' }],
      };
    }

    case 'removeQueueIndex': {
      const removed = site.onRemoveQueueIndex(action.index);
      return {
        feedback: removed
          ? `Removed track #${action.index} (“${removed.name}”) from your queue.`
          : `Track #${action.index} is not in your queue.`,
        toolSteps: [{ tool: 'queue.remove', detail: removed ? removed.name : `invalid #${action.index}`, status: removed ? 'ok' : 'warn' }],
      };
    }

    case 'discoverSearch':
      site.onDiscoverSearch(action.query);
      return {
        feedback: `Searching Discover for “${action.query}”.`,
        toolSteps: [
          { tool: 'discover.search', detail: action.query, status: 'ok' },
          { tool: 'ui.navigate', detail: 'discover', status: 'ok' },
        ],
      };

    case 'searchPlay': {
      const hits = await site.onSearch(action.query, action.mode);
      if (!hits.length) {
        return {
          feedback: `No playable track found for “${action.query}”.`,
          toolSteps: [{ tool: 'discover.search', detail: `0 hits for “${action.query}”`, status: 'warn' }],
          confirmation: {
            question: `Couldn’t find a direct match for “${action.query}”. Open Discover search instead?`,
            suggestion: { label: 'Open in Discover', action: { type: 'discoverSearch', query: action.query } },
          },
        };
      }
      const first = hits[0];
      return {
        feedback:
          action.mode === 'queue'
            ? `Queued “${first.name}” by ${first.artist}.`
            : `Playing “${first.name}” by ${first.artist}.`,
        toolSteps: [
          { tool: 'discover.search', detail: `“${action.query}” → ${first.name}`, status: 'ok' },
          { tool: action.mode === 'queue' ? 'queue.enqueue' : 'player.play', detail: first.name, status: 'ok' },
        ],
      };
    }

    case 'playMulti': {
      const queued = await site.onSearchMulti(action.tracks, action.mode);
      if (!queued.length) {
        return {
          feedback: 'Could not find matching playable tracks for that song list.',
          toolSteps: [{ tool: 'discover.batch', detail: '0 matches', status: 'warn' }],
        };
      }
      const names = queued.slice(0, 3).map((s) => s.name).join(', ');
      const tail = queued.length > 3 ? ` +${queued.length - 3} more` : '';
      return {
        feedback:
          action.mode === 'queue'
            ? `Queued ${queued.length} songs: ${names}${tail}.`
            : `Playing ${queued.length}-song mix: ${names}${tail}.`,
        toolSteps: [
          { tool: 'discover.batch', detail: `${action.tracks.length} queried → ${queued.length} matched`, status: 'ok' },
          { tool: action.mode === 'queue' ? 'queue.enqueue' : 'player.play_list', detail: `${queued.length} tracks`, status: 'ok' },
        ],
      };
    }

    case 'sequence': {
      const notes: string[] = [];
      const steps: AgentToolStep[] = [];
      for (const step of action.steps) {
        const res = await dispatchValoAction(step, site, ctx);
        if (res.toolSteps) steps.push(...res.toolSteps);
        if (res.confirmation) return res;
        if (res.feedback) notes.push(res.feedback);
      }
      return { feedback: notes.join(' ') || 'All actions completed.', toolSteps: steps };
    }
  }
}
