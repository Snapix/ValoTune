export type AutoDpiDensity = 'compact' | 'comfortable' | 'spacious';

export interface AutoDpiMetrics {
  /** Safe fluid scale factor (never used with CSS zoom). */
  scale: number;
  /** Semantic layout density tier. */
  density: AutoDpiDensity;
  /** Computed base body font size in CSS pixels. */
  fontSizePx: number;
  /** Minimum interactive touch target size in CSS pixels. */
  touchMinPx: number;
  /** True when viewport height is tight (e.g. scaled laptops / landscape phones). */
  isCompactHeight: boolean;
  /** True on narrow mobile widths. */
  isNarrow: boolean;
}

/**
 * Pure, deterministic auto-DPI & viewport density calculator.
 * Accounts for OS display scaling (125%–200% laptops expose smaller CSS viewports
 * with higher devicePixelRatio), large 1440p/4K PC monitors, and compact mobile screens.
 */
export function computeAutoDpi(width: number, height: number, dpr = 1): AutoDpiMetrics {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1440;
  const safeH = Number.isFinite(height) && height > 0 ? height : 900;
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;

  const isNarrow = safeW <= 720;
  const isCompactHeight = safeH <= 720;

  let scale = 1;
  if (safeW >= 2200) {
    // 2.5K / 4K monitors at 100% scaling
    scale = Math.min(1.16, 1 + (safeW - 2200) / 3600);
  } else if (safeW >= 1600) {
    scale = Math.min(1.06, 1 + (safeW - 1600) / 4000);
  } else if (isCompactHeight && !isNarrow) {
    // High-DPI laptops (e.g. 1280x720 or 1536x864 @ 125%–150%)
    scale = Math.max(0.92, Math.min(1, safeH / 780));
  } else if (safeW <= 360) {
    scale = 0.94;
  } else if (isNarrow && safeH <= 680) {
    scale = 0.95;
  }

  // Slight anti-crowding compensation when OS DPR >= 1.5 shrinks effective height on desktop
  if (!isNarrow && safeDpr >= 1.5 && safeH < 760) {
    scale = Math.min(scale, 0.94);
  }

  const density: AutoDpiDensity =
    isCompactHeight || safeW <= 380
      ? 'compact'
      : safeW >= 1920 && safeH >= 1000
        ? 'spacious'
        : 'comfortable';

  const baseFont = isNarrow ? 13.5 : 14;
  const fontSizePx = Math.round(Math.max(12.5, Math.min(16, baseFont * scale)) * 10) / 10;
  const touchMinPx = isNarrow ? 44 : 40;

  return {
    scale: Math.round(scale * 1000) / 1000,
    density,
    fontSizePx,
    touchMinPx,
    isCompactHeight,
    isNarrow,
  };
}

/**
 * Attaches a resize/visualViewport/DPR observer that keeps CSS custom properties
 * updated without using brittle CSS `zoom` (preserving slider/pointer drag math).
 */
export function observeAutoDpi(): () => void {
  if (typeof window === 'undefined') return () => {};

  let raf = 0;
  let dprMedia: MediaQueryList | null = null;

  const apply = () => {
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    const m = computeAutoDpi(vw, vh, dpr);
    const root = document.documentElement;
    root.style.setProperty('--vt-dpi-scale', String(m.scale));
    root.style.setProperty('--vt-base-font', `${m.fontSizePx}px`);
    root.style.setProperty('--vt-touch-min', `${m.touchMinPx}px`);
    root.dataset.density = m.density;
    root.dataset.compactHeight = m.isCompactHeight ? 'true' : 'false';
    root.dataset.dprTier = dpr >= 2.5 ? '3x' : dpr >= 1.5 ? '2x' : '1x';
  };

  const schedule = () => {
    window.cancelAnimationFrame(raf);
    raf = window.requestAnimationFrame(apply);
  };

  const bindDpr = () => {
    dprMedia?.removeEventListener?.('change', onDprChange);
    dprMedia = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    dprMedia.addEventListener?.('change', onDprChange);
  };

  const onDprChange = () => {
    schedule();
    bindDpr();
  };

  apply();
  bindDpr();
  window.addEventListener('resize', schedule, { passive: true });
  window.visualViewport?.addEventListener('resize', schedule, { passive: true });

  return () => {
    window.cancelAnimationFrame(raf);
    window.removeEventListener('resize', schedule);
    window.visualViewport?.removeEventListener('resize', schedule);
    dprMedia?.removeEventListener?.('change', onDprChange);
  };
}
