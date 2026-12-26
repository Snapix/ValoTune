import type { Settings } from '../types';

export type ImmersiveEasing = 'cubic' | 'expo' | 'smooth';
export type ImmersiveEffectPack = 'all' | 'expressive' | 'clean' | 'glow' | 'glitch' | 'neon' | 'kinetic';
export type ImmersiveColorMode = 'dynamic' | 'palette' | 'monochrome';
export type ImmersiveBgStyle = 'studio' | 'oled' | 'aurora' | 'vignette';

export interface ImmersiveLyricsConfig {
  zoom: number;           // 60 - 160 (%)
  perspective: number;    // 420 - 1400 (px)
  depthSpacing: number;   // 650 - 1800 (px Z-step)
  spread: number;         // 50 - 160 (%)
  tilt: number;           // 0 - 180 (%)
  cameraSpeed: number;    // 50 - 180 (%)
  floatIntensity: number; // 0 - 180 (%)
  cameraGlide: number;    // 0 - 160 (%)
  easing: ImmersiveEasing;
  effectPack: ImmersiveEffectPack;
  glowIntensity: number;  // 0 - 180 (%)
  neonEnabled: boolean;
  strokeEnabled: boolean;
  colorMode: ImmersiveColorMode;
  wordScale: number;      // 65 - 145 (%)
  depthBlur: number;      // 0 - 10 (px)
  bgDots: boolean;
  bgStyle: ImmersiveBgStyle;
  depthOpacity: number;   // 10 - 75 (%)
  dockAutoHide: boolean;
}

export const DEFAULT_IMMERSIVE_LYRICS: ImmersiveLyricsConfig = {
  zoom: 100,
  perspective: 780,
  depthSpacing: 1150,
  spread: 100,
  tilt: 100,
  cameraSpeed: 100,
  floatIntensity: 100,
  cameraGlide: 100,
  easing: 'cubic',
  effectPack: 'all',
  glowIntensity: 100,
  neonEnabled: true,
  strokeEnabled: true,
  colorMode: 'dynamic',
  wordScale: 100,
  depthBlur: 0,
  bgDots: true,
  bgStyle: 'studio',
  depthOpacity: 35,
  dockAutoHide: false,
};

export const IMMERSIVE_LYRICS_DEFAULTS_FLAT: Pick<
  Settings,
  | 'kl3dZoom'
  | 'kl3dPerspective'
  | 'kl3dDepthSpacing'
  | 'kl3dSpread'
  | 'kl3dTilt'
  | 'kl3dCameraSpeed'
  | 'kl3dFloatIntensity'
  | 'kl3dCameraGlide'
  | 'kl3dEasing'
  | 'kl3dEffectPack'
  | 'kl3dGlowIntensity'
  | 'kl3dNeonEnabled'
  | 'kl3dStrokeEnabled'
  | 'kl3dColorMode'
  | 'kl3dWordScale'
  | 'kl3dDepthBlur'
  | 'kl3dBgDots'
  | 'kl3dBgStyle'
  | 'kl3dDepthOpacity'
  | 'kl3dDockAutoHide'
> = {
  kl3dZoom: DEFAULT_IMMERSIVE_LYRICS.zoom,
  kl3dPerspective: DEFAULT_IMMERSIVE_LYRICS.perspective,
  kl3dDepthSpacing: DEFAULT_IMMERSIVE_LYRICS.depthSpacing,
  kl3dSpread: DEFAULT_IMMERSIVE_LYRICS.spread,
  kl3dTilt: DEFAULT_IMMERSIVE_LYRICS.tilt,
  kl3dCameraSpeed: DEFAULT_IMMERSIVE_LYRICS.cameraSpeed,
  kl3dFloatIntensity: DEFAULT_IMMERSIVE_LYRICS.floatIntensity,
  kl3dCameraGlide: DEFAULT_IMMERSIVE_LYRICS.cameraGlide,
  kl3dEasing: DEFAULT_IMMERSIVE_LYRICS.easing,
  kl3dEffectPack: DEFAULT_IMMERSIVE_LYRICS.effectPack,
  kl3dGlowIntensity: DEFAULT_IMMERSIVE_LYRICS.glowIntensity,
  kl3dNeonEnabled: DEFAULT_IMMERSIVE_LYRICS.neonEnabled,
  kl3dStrokeEnabled: DEFAULT_IMMERSIVE_LYRICS.strokeEnabled,
  kl3dColorMode: DEFAULT_IMMERSIVE_LYRICS.colorMode,
  kl3dWordScale: DEFAULT_IMMERSIVE_LYRICS.wordScale,
  kl3dDepthBlur: DEFAULT_IMMERSIVE_LYRICS.depthBlur,
  kl3dBgDots: DEFAULT_IMMERSIVE_LYRICS.bgDots,
  kl3dBgStyle: DEFAULT_IMMERSIVE_LYRICS.bgStyle,
  kl3dDepthOpacity: DEFAULT_IMMERSIVE_LYRICS.depthOpacity,
  kl3dDockAutoHide: DEFAULT_IMMERSIVE_LYRICS.dockAutoHide,
};

export const IMMERSIVE_PRESETS: Array<{ id: string; label: string; hint: string; config: Partial<ImmersiveLyricsConfig> }> = [
  {
    id: 'balanced',
    label: 'Balanced',
    hint: 'Default studio mix',
    config: DEFAULT_IMMERSIVE_LYRICS,
  },
  {
    id: 'cinema',
    label: 'Cinema zoom',
    hint: 'Deep tunnel & blur',
    config: {
      zoom: 122,
      perspective: 620,
      depthSpacing: 1380,
      spread: 112,
      tilt: 85,
      cameraSpeed: 88,
      floatIntensity: 90,
      cameraGlide: 140,
      easing: 'smooth',
      effectPack: 'glow',
      glowIntensity: 135,
      neonEnabled: true,
      strokeEnabled: true,
      colorMode: 'dynamic',
      wordScale: 108,
      depthBlur: 5,
      bgDots: false,
      bgStyle: 'vignette',
      depthOpacity: 28,
    },
  },
  {
    id: 'hyper',
    label: 'Neon hyper',
    hint: 'Fast, glitchy & bold',
    config: {
      zoom: 134,
      perspective: 540,
      depthSpacing: 1050,
      spread: 135,
      tilt: 145,
      cameraSpeed: 145,
      floatIntensity: 130,
      cameraGlide: 130,
      easing: 'expo',
      effectPack: 'glitch',
      glowIntensity: 165,
      neonEnabled: true,
      strokeEnabled: true,
      colorMode: 'palette',
      wordScale: 112,
      depthBlur: 2,
      bgDots: true,
      bgStyle: 'aurora',
      depthOpacity: 48,
    },
  },
  {
    id: 'calm',
    label: 'Calm minimal',
    hint: 'Clean & legible',
    config: {
      zoom: 88,
      perspective: 1120,
      depthSpacing: 950,
      spread: 65,
      tilt: 25,
      cameraSpeed: 80,
      floatIntensity: 35,
      cameraGlide: 50,
      easing: 'smooth',
      effectPack: 'clean',
      glowIntensity: 45,
      neonEnabled: false,
      strokeEnabled: false,
      colorMode: 'monochrome',
      wordScale: 96,
      depthBlur: 3,
      bgDots: false,
      bgStyle: 'oled',
      depthOpacity: 20,
    },
  },
];

export const EFFECT_PACK_MAP: Record<ImmersiveEffectPack, readonly string[]> = {
  all: [
    'shimmer-sweep',
    'chromatic-pop',
    'glow-pulse',
    'tracking-breathe',
    'outline-ghost',
    'glitch-flash',
    'neon-flicker',
    'rgb-slice',
    'hollow-neon',
    'aurora-flow',
    'echo-stack',
    'double-vision',
    'laser-scan',
    'electric-pulse',
    'gradient-flow',
    'gradient-conic',
    'text-pressure',
    'fuzzy-glitch',
    'neon-tube',
    'liquid-chrome',
    'prism-shift',
    'vapor-trail',
    'pulse-beat',
    'hologram-scan',
    'split-shadow',
  ],
  expressive: [
    'gradient-flow',
    'gradient-conic',
    'text-pressure',
    'fuzzy-glitch',
    'neon-tube',
    'liquid-chrome',
    'prism-shift',
    'pulse-beat',
  ],
  clean: ['shimmer-sweep', 'gradient-flow', 'liquid-chrome', 'glow-pulse', 'tracking-breathe'],
  glow: ['glow-pulse', 'gradient-flow', 'gradient-conic', 'aurora-flow', 'shimmer-sweep', 'laser-scan', 'pulse-beat'],
  glitch: ['fuzzy-glitch', 'glitch-flash', 'rgb-slice', 'prism-shift', 'hologram-scan', 'double-vision', 'electric-pulse'],
  neon: ['neon-tube', 'neon-flicker', 'hollow-neon', 'outline-ghost', 'hologram-scan', 'electric-pulse', 'glow-pulse'],
  kinetic: ['text-pressure', 'tracking-breathe', 'pulse-beat', 'split-shadow', 'vapor-trail', 'echo-stack', 'prism-shift'],
};

const clampNum = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export function normalizeImmersiveConfig(raw?: Partial<ImmersiveLyricsConfig>): ImmersiveLyricsConfig {
  const r = raw ?? {};
  const validEasing: ImmersiveEasing[] = ['cubic', 'expo', 'smooth'];
  const validPack: ImmersiveEffectPack[] = ['all', 'expressive', 'clean', 'glow', 'glitch', 'neon', 'kinetic'];
  const validColor: ImmersiveColorMode[] = ['dynamic', 'palette', 'monochrome'];
  const validBg: ImmersiveBgStyle[] = ['studio', 'oled', 'aurora', 'vignette'];

  return {
    zoom: clampNum(Number(r.zoom ?? DEFAULT_IMMERSIVE_LYRICS.zoom), 60, 160, DEFAULT_IMMERSIVE_LYRICS.zoom),
    perspective: clampNum(Number(r.perspective ?? DEFAULT_IMMERSIVE_LYRICS.perspective), 420, 1400, DEFAULT_IMMERSIVE_LYRICS.perspective),
    depthSpacing: clampNum(Number(r.depthSpacing ?? DEFAULT_IMMERSIVE_LYRICS.depthSpacing), 650, 1800, DEFAULT_IMMERSIVE_LYRICS.depthSpacing),
    spread: clampNum(Number(r.spread ?? DEFAULT_IMMERSIVE_LYRICS.spread), 50, 160, DEFAULT_IMMERSIVE_LYRICS.spread),
    tilt: clampNum(Number(r.tilt ?? DEFAULT_IMMERSIVE_LYRICS.tilt), 0, 180, DEFAULT_IMMERSIVE_LYRICS.tilt),
    cameraSpeed: clampNum(Number(r.cameraSpeed ?? DEFAULT_IMMERSIVE_LYRICS.cameraSpeed), 50, 180, DEFAULT_IMMERSIVE_LYRICS.cameraSpeed),
    floatIntensity: clampNum(Number(r.floatIntensity ?? DEFAULT_IMMERSIVE_LYRICS.floatIntensity), 0, 180, DEFAULT_IMMERSIVE_LYRICS.floatIntensity),
    cameraGlide: clampNum(Number(r.cameraGlide ?? DEFAULT_IMMERSIVE_LYRICS.cameraGlide), 0, 160, DEFAULT_IMMERSIVE_LYRICS.cameraGlide),
    easing: validEasing.includes(r.easing as ImmersiveEasing) ? (r.easing as ImmersiveEasing) : DEFAULT_IMMERSIVE_LYRICS.easing,
    effectPack: validPack.includes(r.effectPack as ImmersiveEffectPack) ? (r.effectPack as ImmersiveEffectPack) : DEFAULT_IMMERSIVE_LYRICS.effectPack,
    glowIntensity: clampNum(Number(r.glowIntensity ?? DEFAULT_IMMERSIVE_LYRICS.glowIntensity), 0, 180, DEFAULT_IMMERSIVE_LYRICS.glowIntensity),
    neonEnabled: typeof r.neonEnabled === 'boolean' ? r.neonEnabled : DEFAULT_IMMERSIVE_LYRICS.neonEnabled,
    strokeEnabled: typeof r.strokeEnabled === 'boolean' ? r.strokeEnabled : DEFAULT_IMMERSIVE_LYRICS.strokeEnabled,
    colorMode: validColor.includes(r.colorMode as ImmersiveColorMode) ? (r.colorMode as ImmersiveColorMode) : DEFAULT_IMMERSIVE_LYRICS.colorMode,
    wordScale: clampNum(Number(r.wordScale ?? DEFAULT_IMMERSIVE_LYRICS.wordScale), 65, 145, DEFAULT_IMMERSIVE_LYRICS.wordScale),
    depthBlur: clampNum(Number(r.depthBlur ?? DEFAULT_IMMERSIVE_LYRICS.depthBlur), 0, 10, DEFAULT_IMMERSIVE_LYRICS.depthBlur),
    bgDots: typeof r.bgDots === 'boolean' ? r.bgDots : DEFAULT_IMMERSIVE_LYRICS.bgDots,
    bgStyle: validBg.includes(r.bgStyle as ImmersiveBgStyle) ? (r.bgStyle as ImmersiveBgStyle) : DEFAULT_IMMERSIVE_LYRICS.bgStyle,
    depthOpacity: clampNum(Number(r.depthOpacity ?? DEFAULT_IMMERSIVE_LYRICS.depthOpacity), 10, 75, DEFAULT_IMMERSIVE_LYRICS.depthOpacity),
    dockAutoHide: typeof r.dockAutoHide === 'boolean' ? r.dockAutoHide : DEFAULT_IMMERSIVE_LYRICS.dockAutoHide,
  };
}

export function extractImmersiveConfig(settings: Settings): ImmersiveLyricsConfig {
  return normalizeImmersiveConfig({
    zoom: settings.kl3dZoom,
    perspective: settings.kl3dPerspective,
    depthSpacing: settings.kl3dDepthSpacing,
    spread: settings.kl3dSpread,
    tilt: settings.kl3dTilt,
    cameraSpeed: settings.kl3dCameraSpeed,
    floatIntensity: settings.kl3dFloatIntensity,
    cameraGlide: settings.kl3dCameraGlide,
    easing: settings.kl3dEasing,
    effectPack: settings.kl3dEffectPack,
    glowIntensity: settings.kl3dGlowIntensity,
    neonEnabled: settings.kl3dNeonEnabled,
    strokeEnabled: settings.kl3dStrokeEnabled,
    colorMode: settings.kl3dColorMode,
    wordScale: settings.kl3dWordScale,
    depthBlur: settings.kl3dDepthBlur,
    bgDots: settings.kl3dBgDots,
    bgStyle: settings.kl3dBgStyle,
    depthOpacity: settings.kl3dDepthOpacity,
    dockAutoHide: settings.kl3dDockAutoHide,
  });
}

export function configToFlatPatch(config: Partial<ImmersiveLyricsConfig>): Partial<Settings> {
  const patch: Partial<Settings> = {};
  if (config.zoom !== undefined) patch.kl3dZoom = config.zoom;
  if (config.perspective !== undefined) patch.kl3dPerspective = config.perspective;
  if (config.depthSpacing !== undefined) patch.kl3dDepthSpacing = config.depthSpacing;
  if (config.spread !== undefined) patch.kl3dSpread = config.spread;
  if (config.tilt !== undefined) patch.kl3dTilt = config.tilt;
  if (config.cameraSpeed !== undefined) patch.kl3dCameraSpeed = config.cameraSpeed;
  if (config.floatIntensity !== undefined) patch.kl3dFloatIntensity = config.floatIntensity;
  if (config.cameraGlide !== undefined) patch.kl3dCameraGlide = config.cameraGlide;
  if (config.easing !== undefined) patch.kl3dEasing = config.easing;
  if (config.effectPack !== undefined) patch.kl3dEffectPack = config.effectPack;
  if (config.glowIntensity !== undefined) patch.kl3dGlowIntensity = config.glowIntensity;
  if (config.neonEnabled !== undefined) patch.kl3dNeonEnabled = config.neonEnabled;
  if (config.strokeEnabled !== undefined) patch.kl3dStrokeEnabled = config.strokeEnabled;
  if (config.colorMode !== undefined) patch.kl3dColorMode = config.colorMode;
  if (config.wordScale !== undefined) patch.kl3dWordScale = config.wordScale;
  if (config.depthBlur !== undefined) patch.kl3dDepthBlur = config.depthBlur;
  if (config.bgDots !== undefined) patch.kl3dBgDots = config.bgDots;
  if (config.bgStyle !== undefined) patch.kl3dBgStyle = config.bgStyle;
  if (config.depthOpacity !== undefined) patch.kl3dDepthOpacity = config.depthOpacity;
  if (config.dockAutoHide !== undefined) patch.kl3dDockAutoHide = config.dockAutoHide;
  return patch;
}

export function evaluateEasing(t: number, mode: ImmersiveEasing): number {
  const x = Math.min(1, Math.max(0, t));
  if (mode === 'expo') {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return 1 - Math.pow(2, -10 * x);
  }
  if (mode === 'smooth') {
    // Quintic smoothstep-like ease-in-out / silky deceleration
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
  // cubic ease-out (default)
  return 1 - Math.pow(1 - x, 3);
}

/** Convert zoom percentage (60-160%) to camera offset Z distance (higher zoom = closer camera). */
export function computeCameraOffsetZ(zoomPct: number): number {
  const safe = clampNum(zoomPct, 60, 160, 100);
  // At 100% -> 290px (exact original distance). At 160% -> 140px. At 60% -> 460px.
  return Math.round(290 * (100 / safe));
}

export function detectActivePresetId(config: ImmersiveLyricsConfig): string | null {
  for (const preset of IMMERSIVE_PRESETS) {
    const entries = Object.entries(preset.config) as Array<[keyof ImmersiveLyricsConfig, unknown]>;
    const match = entries.every(([k, v]) => config[k] === v);
    if (match) return preset.id;
  }
  return null;
}
