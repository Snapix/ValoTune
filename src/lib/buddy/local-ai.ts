import type { MLCEngineInterface } from '@mlc-ai/web-llm';
import {
  parseAndValidateBuddyAIJson,
  validateIntentToBuddyAction,
  type BuddyAIValidationContext,
} from './intent-schema';
import type { BuddyAction } from '../../utils/buddyCommands';

export const BUDDY_AI_MODEL = 'Qwen2.5-3B-Instruct-q4f16_1-MLC';
export const BUDDY_AI_FALLBACK_MODEL = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC';
const BUDDY_AI_MODELS = [BUDDY_AI_MODEL, BUDDY_AI_FALLBACK_MODEL] as const;
const CACHE_FLAG_KEY = 'vt:buddy-ai-cached';

export type BuddyAIStatus = 'idle' | 'downloading' | 'ready' | 'unsupported' | 'error' | 'cancelled';

export interface BuddyChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

let enginePromise: Promise<MLCEngineInterface> | null = null;
let loadedEngine: MLCEngineInterface | null = null;
let activeModelId: string | null = null;
let loadGeneration = 0;

export function getBuddyAIModelLabel(): string {
  const model = activeModelId || BUDDY_AI_MODEL;
  return model === BUDDY_AI_FALLBACK_MODEL ? 'Qwen2.5 0.5B fallback' : 'Qwen2.5 3B';
}

export function isWebGPUAvailable(): boolean {
  if (typeof navigator === 'undefined') return false;
  return 'gpu' in navigator && Boolean((navigator as Navigator & { gpu?: unknown }).gpu);
}

export async function probeWebGPUAdapter(): Promise<{ supported: boolean; reason: string }> {
  if (typeof navigator === 'undefined') {
    return { supported: false, reason: 'Browser environment required for WebGPU.' };
  }
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown> } }).gpu;
  if (!gpu || typeof gpu.requestAdapter !== 'function') {
    return { supported: false, reason: 'WebGPU is not supported by this browser.' };
  }
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) {
      return { supported: false, reason: 'No active WebGPU GPU adapter found in this browser.' };
    }
    return { supported: true, reason: 'WebGPU GPU adapter ready.' };
  } catch (err) {
    return {
      supported: false,
      reason: err instanceof Error ? err.message : 'Unable to initialize WebGPU GPU adapter.',
    };
  }
}

export function isBuddyAILoaded(): boolean {
  return loadedEngine !== null;
}

export async function isBuddyAICached(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const webllm = await import('@mlc-ai/web-llm');
    if (typeof webllm.hasModelInCache === 'function') {
      for (const model of BUDDY_AI_MODELS) {
        if (await webllm.hasModelInCache(model)) {
          try {
            localStorage.setItem(CACHE_FLAG_KEY, 'true');
          } catch {
            /* ignore storage quota errors */
          }
          return true;
        }
      }
      return false;
    }
  } catch {
    /* ignore cache probe errors */
  }
  try {
    return localStorage.getItem(CACHE_FLAG_KEY) === 'true';
  } catch {
    return false;
  }
}

export function cancelBuddyAILoad(): void {
  loadGeneration += 1;
  enginePromise = null;
}

export async function unloadBuddyAI(): Promise<void> {
  loadGeneration += 1;
  const engine = loadedEngine;
  loadedEngine = null;
  activeModelId = null;
  enginePromise = null;
  activeModelId = null;
  try {
    await engine?.unload?.();
  } catch {
    /* ignore unload errors */
  }
}

export async function loadBuddyAI(
  onProgress?: (progress: number, message: string) => void
): Promise<MLCEngineInterface> {
  const gpuProbe = await probeWebGPUAdapter();
  if (!gpuProbe.supported) {
    throw new Error(gpuProbe.reason);
  }

  if (loadedEngine) {
    onProgress?.(1, 'Valo Ready');
    return loadedEngine;
  }

  if (!enginePromise) {
    const currentGen = ++loadGeneration;
    enginePromise = (async () => {
      const { CreateMLCEngine } = await import('@mlc-ai/web-llm');
      if (currentGen !== loadGeneration) {
        throw new Error('Valo AI download was cancelled.');
      }
      let engine: MLCEngineInterface;
      let selectedModel = BUDDY_AI_MODEL;
      try {
        engine = await CreateMLCEngine(BUDDY_AI_MODEL, {
          initProgressCallback: (report) => {
            if (currentGen !== loadGeneration) return;
            const pct = Number.isFinite(report.progress) ? Math.max(0, Math.min(1, report.progress)) : 0;
            onProgress?.(pct, report.text || 'Preparing Qwen2.5 3B…');
          },
        });
      } catch (primaryError) {
        if (currentGen !== loadGeneration) {
          throw new Error('Valo AI download was cancelled.');
        }
        selectedModel = BUDDY_AI_FALLBACK_MODEL;
        onProgress?.(0.02, 'Qwen2.5 3B could not start. Trying lightweight Qwen2.5 0.5B fallback…');
        try {
          engine = await CreateMLCEngine(BUDDY_AI_FALLBACK_MODEL, {
            initProgressCallback: (report) => {
              if (currentGen !== loadGeneration) return;
              const pct = Number.isFinite(report.progress) ? Math.max(0, Math.min(1, report.progress)) : 0;
              onProgress?.(pct, report.text || 'Preparing lightweight fallback…');
            },
          });
        } catch (fallbackError) {
          const primaryMessage = primaryError instanceof Error ? primaryError.message : String(primaryError);
          const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
          throw new Error(`Qwen2.5 3B failed (${primaryMessage}). The 0.5B fallback also failed (${fallbackMessage}).`);
        }
      }
      if (currentGen !== loadGeneration) {
        try {
          await engine.unload();
        } catch {
          /* ignore cancelled unload */
        }
        throw new Error('Valo AI download was cancelled.');
      }
      loadedEngine = engine;
      activeModelId = selectedModel;
      try {
        localStorage.setItem(CACHE_FLAG_KEY, 'true');
      } catch {
        /* ignore storage quota errors */
      }
      return engine;
    })().catch((error) => {
      if (currentGen === loadGeneration) {
        enginePromise = null;
      }
      throw error;
    });
  }

  return enginePromise;
}

function buildSystemPrompt(context: string): string {
  return `You are Valo (Val), the in-app AI music agent for ValoTune running locally on ${getBuddyAIModelLabel()} (WebGPU).
You have full access to ValoTune's Discover search, Queue, Playlists, Library, Playback, Appearance/3D Lyrics Settings, and UI Navigation.

Return ONLY one valid JSON object:
{"intent":"...","parameters":{...},"response":"..."}

Intents:
- CHAT: greetings, identity/model questions, ValoTune questions, conversation. Set {"message":"..."} and "response".
- INSPECT: read app state. {"target":"all|queue|playlists|liked|recent|now_playing|settings|model"}.
- PLAY: {"song":"...","artist":"..."} or {"query":"..."}.
- PLAY_MULTI: {"tracks":[{"song":"...","artist":"..."}],"mode":"play|queue"}.
- QUEUE: {"query":"..."} | CLEAR_QUEUE: {} | REMOVE_FROM_QUEUE: {"index":1}.
- DISCOVER: {"query":"...","count":1..10,"mode":"play|queue|browse","openDiscover":true|false,"similar":true|false}.
- BUILD_PLAYLIST: {"name":"...","query":"...","count":5,"play":false}.
- PLAYLIST: {"operation":"create|addCurrent|play","name":"..."} | PLAY_COLLECTION: {"collection":"liked|recent"}.
- OPEN_VIEW: {"view":"home|library|playlists|liked|recent|discover|settings|settings_appearance|settings_player|settings_playback|settings_lyrics|settings_home|settings_accessibility|settings_privacy|settings_assistant|settings_backup|settings_about|app|player|minimize|lyrics|3d_lyrics"}.
- SET_SETTING: {"setting":"theme|amoled|highContrast|reduceMotion|autoplay|accent|kl3dPreset","value":...}.
- PAUSE, RESUME, NEXT, PREVIOUS, RESTART, SEEK, VOLUME, SHUFFLE, REPEAT, LIKE, UNLIKE, GO_BACK, SLEEP_TIMER, WHATS_NEXT, SIMILAR.
- SEQUENCE: {"steps":[{"intent":"...","parameters":{...}}]}.
- CONFIRM: only when a music request is ambiguous/unclear. {"question":"...","suggestedQuery":"..."}.

Live ValoTune State:
${context}

Examples:
User: "hi valo" -> {"intent":"CHAT","parameters":{"message":"Hi! I'm Valo, powered locally by ${getBuddyAIModelLabel()}. What should we play or explore?"},"response":"Hi! I'm Valo, powered locally by the active local model. What should we play or explore?"}
User: "what model are you?" -> {"intent":"INSPECT","parameters":{"target":"model"},"response":"Checking active model details."}
User: "what is valotune?" -> {"intent":"CHAT","parameters":{"message":"ValoTune is an ad-free, privacy-first music player using YouTube Music & YouTube with synced and 3D lyrics, local playlists, and offline-capable browser AI."},"response":"ValoTune is an ad-free, privacy-first music player."}
User: "what playlists do I have?" -> {"intent":"INSPECT","parameters":{"target":"playlists"},"response":"Checking your playlists."}
User: "find 3 chill lofi songs on discover and queue them" -> {"intent":"DISCOVER","parameters":{"query":"chill lofi","count":3,"mode":"queue","openDiscover":true},"response":"Searching Discover for 3 chill lofi tracks to queue."}
User: "create a workout playlist with 5 songs" -> {"intent":"BUILD_PLAYLIST","parameters":{"name":"Workout","query":"upbeat workout songs","count":5,"play":false},"response":"Building your Workout playlist."}
User: "open 3D lyrics" -> {"intent":"OPEN_VIEW","parameters":{"view":"3d_lyrics"},"response":"Opening 3D lyrics."}

Rules:
- Never return UNKNOWN for greetings or questions about Valo/ValoTune/library — use CHAT or INSPECT.
- "Open 3D lyrics" / "open threed lyrics" -> OPEN_VIEW {"view":"3d_lyrics"}. "Play 3D" -> PLAY {"query":"3D"}.
- Return strictly JSON.`;
}

export async function askBuddyAI(
  command: string,
  context: string,
  history: BuddyChatTurn[] = []
): Promise<string> {
  const engine = await loadBuddyAI();

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: buildSystemPrompt(context) },
    ...history.slice(-4).map((turn) => ({
      role: turn.role,
      content: turn.content.slice(0, 220),
    })),
    { role: 'user', content: command },
  ];

  try {
    const completion = await engine.chat.completions.create({
      messages,
      temperature: 0.15,
      max_tokens: 260,
      response_format: { type: 'json_object' },
    });
    return completion.choices[0]?.message?.content ?? '';
  } catch {
    const completion = await engine.chat.completions.create({
      messages,
      temperature: 0.15,
      max_tokens: 260,
    });
    return completion.choices[0]?.message?.content ?? '';
  }
}

export async function interpretWithBuddyAI(
  command: string,
  contextText: string,
  validationContext?: BuddyAIValidationContext,
  history: BuddyChatTurn[] = []
): Promise<{ action: BuddyAction; response: string; rawJson: string } | null> {
  const rawJson = await askBuddyAI(command, contextText, history);
  const validated = parseAndValidateBuddyAIJson(rawJson);
  if (!validated) return null;
  const result = validateIntentToBuddyAction(validated, validationContext);
  return { ...result, rawJson };
}
