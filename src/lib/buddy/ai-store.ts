import { useSyncExternalStore } from 'react';
import {
  cancelBuddyAILoad,
  isBuddyAICached,
  isBuddyAILoaded,
  getBuddyAIModelLabel,
  isWebGPUAvailable,
  loadBuddyAI,
  probeWebGPUAdapter,
  unloadBuddyAI,
  type BuddyAIStatus,
} from './local-ai';

export interface ValoAIState {
  status: BuddyAIStatus;
  progress: number;
  progressText: string;
  cached: boolean;
  error: string;
}

const listeners = new Set<() => void>();

let state: ValoAIState = {
  status: typeof navigator !== 'undefined' && isWebGPUAvailable() ? (isBuddyAILoaded() ? 'ready' : 'idle') : 'unsupported',
  progress: isBuddyAILoaded() ? 1 : 0,
  progressText: isBuddyAILoaded() ? 'Valo Ready' : '',
  cached: false,
  error: '',
};

let cachedProbed = false;
let activeLoadPromise: Promise<BuddyAIStatus> | null = null;

function setState(patch: Partial<ValoAIState>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

export function getValoAIState(): ValoAIState {
  return state;
}

export function subscribeValoAI(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useValoAI(): ValoAIState {
  return useSyncExternalStore(subscribeValoAI, getValoAIState, getValoAIState);
}

export async function probeValoAICache(autoLoad = false): Promise<boolean> {
  const gpu = await probeWebGPUAdapter();
  if (!gpu.supported) {
    setState({ status: 'unsupported', cached: false, error: gpu.reason });
    return false;
  }
  if (isBuddyAILoaded()) {
    setState({ status: 'ready', progress: 1, progressText: `Valo Ready · ${getBuddyAIModelLabel()} active`, cached: true, error: '' });
    return true;
  }
  const hasCache = await isBuddyAICached();
  setState({ status: state.status === 'unsupported' ? 'idle' : state.status, cached: hasCache, error: '' });
  if (hasCache && autoLoad && !cachedProbed) {
    cachedProbed = true;
    await startLoadValoAI();
  }
  cachedProbed = true;
  return hasCache;
}

export async function startLoadValoAI(): Promise<BuddyAIStatus> {
  if (activeLoadPromise) return activeLoadPromise;

  activeLoadPromise = (async () => {
    const gpu = await probeWebGPUAdapter();
    if (!gpu.supported) {
      setState({ status: 'unsupported', error: gpu.reason });
      return 'unsupported';
    }
    if (isBuddyAILoaded()) {
      setState({ status: 'ready', progress: 1, progressText: `Valo Ready · ${getBuddyAIModelLabel()} active`, cached: true, error: '' });
      return 'ready';
    }
    setState({ status: 'downloading', progress: 0.02, progressText: `Connecting ${getBuddyAIModelLabel()} (WebGPU)…`, error: '' });
    try {
      await loadBuddyAI((progress, message) => {
        setState({
          status: 'downloading',
          progress: Math.max(0.02, Math.min(0.99, progress)),
          progressText: message || 'Preparing Valo intelligence…',
        });
      });
      setState({
        status: 'ready',
        progress: 1,
        progressText: `Valo Ready · ${getBuddyAIModelLabel()} active`,
        cached: true,
        error: '',
      });
      return 'ready';
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load the local Qwen2.5 model.';
      if (/cancelled/i.test(msg)) {
        setState({ status: 'cancelled', progress: 0, progressText: 'Cancelled', error: '' });
        return 'cancelled';
      }
      if (/adapter|webgpu|not supported/i.test(msg)) {
        setState({ status: 'unsupported', progress: 0, progressText: '', error: msg });
        return 'unsupported';
      }
      setState({ status: 'error', error: msg });
      return 'error';
    } finally {
      activeLoadPromise = null;
    }
  })();

  return activeLoadPromise;
}

export async function ensureValoAIReady(): Promise<BuddyAIStatus> {
  if (isBuddyAILoaded()) return 'ready';
  return startLoadValoAI();
}

export function cancelLoadValoAI(): void {
  cancelBuddyAILoad();
  activeLoadPromise = null;
  setState({ status: 'cancelled', progress: 0, progressText: 'Download cancelled', error: '' });
}

export async function unloadValoAI(): Promise<void> {
  await unloadBuddyAI();
  activeLoadPromise = null;
  setState({ status: isWebGPUAvailable() ? 'idle' : 'unsupported', progress: 0, progressText: '', error: '' });
}
