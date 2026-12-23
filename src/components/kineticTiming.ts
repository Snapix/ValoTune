/** Pure timing, binary-search, and easing utilities for 3D kinetic lyrics. */

export const WORD_LEAD_MS = 75;
export const Z_STEP = 1150;

/** Balanced cubic ease-out: snappy launch with a clearly visible 3D deceleration glide. */
export function easeOutCubic(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.pow(1 - t, 3);
}

/** Snappy exponential ease-out kept as a helper for instant-snap cases. */
export function easeOutExpo(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.pow(2, -10 * t);
}

/**
 * Parse LRC, TTML, and clock-style timestamps into milliseconds.
 * Supports: MM:SS(.frac), HH:MM:SS(.frac), and SS(.frac)s.
 */
export function parseLrcTimestamp(raw: string): number {
  const str = String(raw || '').trim();
  if (!str) return 0;

  const hms = str.match(/^(\d+):(\d+):(\d+)(?:\.(\d+))?$/);
  if (hms) {
    const hours = parseInt(hms[1], 10);
    const mins = parseInt(hms[2], 10);
    const secs = parseInt(hms[3], 10);
    const frac = hms[4] ? parseInt(hms[4].padEnd(3, '0').slice(0, 3), 10) : 0;
    return (hours * 3600 + mins * 60 + secs) * 1000 + frac;
  }

  const ms = str.match(/(\d+):(\d+)(?:\.(\d+))?/);
  if (ms) {
    const mins = parseInt(ms[1], 10);
    const secs = parseInt(ms[2], 10);
    const frac = ms[3] ? parseInt(ms[3].padEnd(3, '0').slice(0, 3), 10) : 0;
    return (mins * 60 + secs) * 1000 + frac;
  }

  const secOnly = str.match(/^(\d+(?:\.\d+)?)s$/i);
  if (secOnly) {
    return Math.round(parseFloat(secOnly[1]) * 1000);
  }

  return 0;
}

/**
 * Binary-search the active word index for a playback timestamp (in ms).
 * Assumes timed entries are sorted ascending by `timeMs` (with any `null`s last).
 */
export function findWordIndexAtMs(words: ReadonlyArray<{ timeMs: number | null }>, targetMs: number): number {
  let lo = 0;
  let hi = words.length - 1;
  let found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = words[mid].timeMs;
    if (t !== null && t <= targetMs) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/**
 * Compute tempo-adaptive camera jump duration (seconds) so high-BPM passages
 * stay fast enough to chain smoothly while keeping the 3D fly-through clearly visible.
 */
export function computeJumpDurationSec(paceMs: number, isTimestamped: boolean, isSeekJump: boolean): number {
  if (isSeekJump) return 0.28;
  const safePaceSec = Math.max(0.05, Number.isFinite(paceMs) ? paceMs / 1000 : 0.45);
  if (isTimestamped) {
    return Math.max(0.16, Math.min(0.42, safePaceSec * 0.68));
  }
  return Math.max(0.26, Math.min(0.48, safePaceSec * 0.58));
}
