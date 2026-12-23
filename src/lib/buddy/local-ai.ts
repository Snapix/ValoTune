import type { MLCEngineInterface } from '@mlc-ai/web-llm';
import {
  parseAndValidateBuddyAIJson,
  validateIntentToBuddyAction,
  type BuddyAIValidationContext,
} from './intent-schema';
import type { BuddyAction } from '../../utils/buddyCommands';

export const BUDDY_AI_MODEL = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC';
const CACHE_FLAG_KEY = 'vt:buddy-ai-cached';

export type BuddyAIStatus = 'idle' | 'downloading' | 'ready' | 'unsupported' | 'error' | 'cancelled';

let enginePromise: Promise<MLCEngineInterface> | null = null;
let loadedEngine: MLCEngineInterface | null = null;
let loadGeneration = 0;

export function isWebGPUAvailable(): boolean {
  if (typeof navigator === 'undefined') return false;
  return 'gpu' in navigator && Boolean((navigator as Navigator & { gpu?: unknown }).gpu);
}

export function isBuddyAILoaded(): boolean {
  return loadedEngine !== null;
}

export async function isBuddyAICached(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const webllm = await import('@mlc-ai/web-llm');
    if (typeof webllm.hasModelInCache === 'function') {
      const inCache = await webllm.hasModelInCache(BUDDY_AI_MODEL);
      if (inCache) {
        try {
          localStorage.setItem(CACHE_FLAG_KEY, 'true');
        } catch {
          /* ignore storage quota errors */
        }
      }
      return inCache;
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
  enginePromise = null;
  try {
    await engine?.unload?.();
  } catch {
    /* ignore unload errors */
  }
}

export async function loadBuddyAI(
  onProgress?: (progress: number, message: string) => void
): Promise<MLCEngineInterface> {
  if (!isWebGPUAvailable()) {
    throw new Error('WebGPU is not supported by this browser.');
  }

  if (loadedEngine) {
    onProgress?.(1, 'Buddy Ready');
    return loadedEngine;
  }

  if (!enginePromise) {
    const currentGen = ++loadGeneration;
    enginePromise = (async () => {
      const { CreateMLCEngine } = await import('@mlc-ai/web-llm');
      if (currentGen !== loadGeneration) {
        throw new Error('Buddy AI download was cancelled.');
      }
      const engine = await CreateMLCEngine(BUDDY_AI_MODEL, {
        initProgressCallback: (report) => {
          if (currentGen !== loadGeneration) return;
          const pct = Number.isFinite(report.progress) ? Math.max(0, Math.min(1, report.progress)) : 0;
          onProgress?.(pct, report.text || 'Preparing your music assistant...');
        },
      });
      if (currentGen !== loadGeneration) {
        try {
          await engine.unload();
        } catch {
          /* ignore cancelled unload */
        }
        throw new Error('Buddy AI download was cancelled.');
      }
      loadedEngine = engine;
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
  return `You are Buddy, the voice assistant for ValoTune.

Understand music player commands and return only valid JSON.

Available intents:
PLAY, PAUSE, RESUME, NEXT, PREVIOUS,
RESTART, SEEK, VOLUME, SHUFFLE,
REPEAT, LIKE, UNLIKE, SEARCH,
OPEN_VIEW, GO_BACK, SLEEP_TIMER,
DISCOVER, QUEUE, WHATS_NEXT, SIMILAR, UNKNOWN.

Context:
${context}

Rules:
- "Open 3D lyrics" or "Make lyrics immersive" -> intent "OPEN_VIEW", parameters {"view":"3d_lyrics"}.
- "Show lyrics" or "normal lyrics" -> intent "OPEN_VIEW", parameters {"view":"lyrics"}.
- "Play 3D" -> intent "PLAY", parameters {"query":"3D"}.
- "Play 3D by Jungkook" -> intent "PLAY", parameters {"song":"3D","artist":"Jungkook"}.
- "Pause the music" -> intent "PAUSE".
- "Play that again" -> intent "RESTART".
- "Find songs like this" -> intent "SIMILAR".
- "What's next?" -> intent "WHATS_NEXT".
- "Turn it down a little" -> intent "VOLUME", parameters {"direction":"down","delta":-10}.
- "Play something peaceful" -> intent "DISCOVER", parameters {"query":"peaceful relaxing music","mode":"play"}.
- Never confuse navigation with music playback.
- Never invent song titles or artists.
- Return strictly JSON, no markdown or explanation.

JSON format:
{
  "intent": "OPEN_VIEW",
  "parameters": {},
  "response": "Opening 3D lyrics."
}`;
}

export async function askBuddyAI(command: string, context: string): Promise<string> {
  const engine = await loadBuddyAI();

  const completion = await engine.chat.completions.create({
    messages: [
      { role: 'system', content: buildSystemPrompt(context) },
      { role: 'user', content: command },
    ],
    temperature: 0.1,
    max_tokens: 150,
  });

  return completion.choices[0]?.message?.content ?? '';
}

export async function interpretWithBuddyAI(
  command: string,
  contextText: string,
  validationContext?: BuddyAIValidationContext
): Promise<{ action: BuddyAction; response: string; rawJson: string } | null> {
  const rawJson = await askBuddyAI(command, contextText);
  const validated = parseAndValidateBuddyAIJson(rawJson);
  if (!validated) return null;
  const result = validateIntentToBuddyAction(validated, validationContext);
  return { ...result, rawJson };
}
