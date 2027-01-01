export type GlassQualitySetting = 'auto' | 'full' | 'balanced' | 'lite';
export type ResolvedGlassTier = 'full' | 'balanced' | 'lite';

export interface GlassHardwareInput {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  prefersReducedMotion?: boolean;
  saveData?: boolean;
  userAgent?: string;
}

export function detectHardwareGlassTier(input?: GlassHardwareInput): ResolvedGlassTier {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const navExt = nav as (Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }) | undefined;

  const prefersReducedMotion =
    input?.prefersReducedMotion ??
    (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches));
  const saveData = input?.saveData ?? Boolean(navExt?.connection?.saveData);
  const cores = input?.hardwareConcurrency ?? nav?.hardwareConcurrency;
  const memory = input?.deviceMemory ?? navExt?.deviceMemory;
  const ua = (input?.userAgent ?? nav?.userAgent ?? '').toLowerCase();
  const isMobile = /android|iphone|ipad|ipod|mobile/i.test(ua);

  // Respect reduced motion / data-saver / genuinely constrained hardware
  if (prefersReducedMotion || saveData) return 'lite';
  if ((typeof cores === 'number' && cores <= 4) || (typeof memory === 'number' && memory <= 4)) {
    return 'lite';
  }
  // Mid-range or mobile devices get balanced: real glass on floating dock/hero, zero-lag CSS glass everywhere else
  if (isMobile || (typeof cores === 'number' && cores <= 6) || (typeof memory === 'number' && memory <= 6)) {
    return 'balanced';
  }
  // High-end desktops default to balanced so multi-tab browsing stays silky 60fps; users can opt into 'full'
  return 'balanced';
}

export function resolveGlassTier(
  setting: GlassQualitySetting | undefined,
  input?: GlassHardwareInput
): ResolvedGlassTier {
  if (setting === 'full' || setting === 'balanced' || setting === 'lite') {
    return setting;
  }
  return detectHardwareGlassTier(input);
}

/** True when real WebGL refraction should run on secondary chrome controls (search, tabs, player transport). */
export function useWebGLChrome(tier: ResolvedGlassTier): boolean {
  return tier === 'full';
}

/** True when the primary floating bottom dock should run a single real WebGL GlassSurface. */
export function useWebGLDock(tier: ResolvedGlassTier): boolean {
  return tier !== 'lite';
}

/** True when heavy showcase WebGL2 FluidGlass should render on the App Downloads page. */
export function useWebGLHero(tier: ResolvedGlassTier): boolean {
  return tier !== 'lite';
}
