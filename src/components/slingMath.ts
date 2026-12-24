export type SlingDirection = 'left' | 'right' | 'up' | 'down' | 'none';

export type SlingAxis = 'any' | 'horizontal' | 'vertical';

export interface SlingSendPayload {
  kind: 'tap' | 'throw';
  direction: SlingDirection;
  /** Pull unit vector X (drag direction from center) */
  ux: number;
  /** Pull unit vector Y (drag direction from center) */
  uy: number;
  /** Normalized pull power from 0 to 1 */
  power: number;
}

export interface SlingAimState {
  direction: SlingDirection;
  armed: boolean;
  /** Progress toward armAt threshold (0 to 1+) */
  progress: number;
}

/**
 * Given the user's pull vector `(pullUx, pullUy)` from the slingshot center,
 * compute the direct cardinal control direction.
 *
 * Mapping:
 * - Pull left  → `'left'`  (Previous track)
 * - Pull right → `'right'` (Next track)
 * - Pull up    → `'up'`    (Volume +20%)
 * - Pull down  → `'down'`  (Volume -20%)
 */
export function resolveThrowDirection(pullUx: number, pullUy: number): SlingDirection {
  if (Math.hypot(pullUx, pullUy) < 0.01) return 'none';
  if (Math.abs(pullUx) >= Math.abs(pullUy)) {
    return pullUx < 0 ? 'left' : 'right';
  }
  return pullUy < 0 ? 'up' : 'down';
}

/**
 * Apply a rubber-band pull resistance curve so dragging feels taut and caps
 * smoothly at `maxPull`.
 */
export function applyRubberPull(
  rawDx: number,
  rawDy: number,
  maxPull: number,
  axis: SlingAxis
): { dx: number; dy: number; dist: number; ux: number; uy: number } {
  const sx = axis === 'vertical' ? rawDx * 0.22 : rawDx;
  const sy = axis === 'horizontal' ? rawDy * 0.22 : rawDy;
  const rawDist = Math.hypot(sx, sy);
  if (rawDist < 0.001 || maxPull <= 0) {
    return { dx: 0, dy: 0, dist: 0, ux: 0, uy: 0 };
  }
  // Smooth hyperbolic asymptote reaching maxPull gently without a hard wall
  const resisted = maxPull * Math.tanh(rawDist / (maxPull * 1.15));
  const ux = sx / rawDist;
  const uy = sy / rawDist;
  return {
    dx: ux * resisted,
    dy: uy * resisted,
    dist: resisted,
    ux,
    uy,
  };
}

export const SLING_VOLUME_STEP = 20;

export function stepSlingVolume(current: number, direction: 'up' | 'down', step = SLING_VOLUME_STEP): number {
  const safe = Number.isFinite(current) ? current : 0;
  const delta = direction === 'up' ? step : -step;
  return Math.max(0, Math.min(100, Math.round(safe + delta)));
}
