import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { apiBase } from '../shared';
import {
  WORD_LEAD_MS,
  Z_STEP,
  computeJumpDurationSec,
  findWordIndexAtMs,
  parseLrcTimestamp,
} from './kineticTiming';
import {
  EFFECT_PACK_MAP,
  computeCameraOffsetZ,
  evaluateEasing,
  normalizeImmersiveConfig,
  type ImmersiveLyricsConfig,
} from '../utils/immersiveLyricsConfig';
import GradientText from './GradientText';
import TextPressure from './TextPressure';
import FuzzyText from './FuzzyText';
import NeonText from './NeonText';
import './KineticLyrics3D.css';

export interface LyricWord {
  text: string;
  timeMs: number | null;
  durationMs: number;
}

export type KineticLine = {
  time: number | null;
  text: string;
  words?: Array<{ text: string; start: number; end: number }>;
};

export interface KineticLyrics3DProps {
  /** Optional pre-parsed words from ValoTune's existing Lyrics.tsx state */
  words?: LyricWord[];
  /** Or fetch directly from LiriQo API using videoId / title / artist */
  videoId?: string;
  title?: string;
  artist?: string;
  artworkUrl?: string;
  /** Audio playback clock & total track duration in seconds (from player.ts) */
  currentTime?: number;
  /** Optional high-precision clock callback polled every animation frame */
  getTime?: () => number;
  duration?: number;
  isPlaying?: boolean;
  /** Optional volume controls (0-100) for the bottom dock */
  volume?: number;
  onVolumeChange?: (volume: number) => void;
  /** Optional ValoTune player transport callbacks */
  onTogglePlay?: () => void;
  onSeek?: (timeSec: number) => void;
  onPrevTrack?: () => void;
  onNextTrack?: () => void;
  onClose?: () => void;
  /** Optional callback to return to the split-screen player / standard lyrics view */
  onBackToPlayer?: () => void;
  /** Optional status label & state when driven by ValoTune's Lyrics hook */
  statusOverride?: 'loading' | 'ready' | 'empty' | 'error';
  sourceLabel?: string;
  sourceUrl?: string;
  /** Dominant track accent color to match album art */
  accentColor?: string;
  liriqoBaseUrl?: string;
  clientId?: string;
  /** When true, positions fixed over the entire viewport */
  fullscreen?: boolean;
  /** Customizable 3D space lyrics settings from ValoTune Settings */
  immersiveConfig?: Partial<ImmersiveLyricsConfig>;
  className?: string;
}

const ACCENT_PALETTE = [
  '#a855f7',
  '#ec4899',
  '#38bdf8',
  '#f97316',
  '#22d3ee',
  '#c084fc',
  '#f43f5e',
  '#34d399',
];

const CSS_EFFECTS = [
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
];

const SAMPLE_LYRICS = [
  'Midnight Static',
  'Neon Echoes In The Dark',
  'Drifting Through Gravity',
  'Velvet Frequencies Collide',
  'Electric Dreams Awake',
];

const FONT_STACK = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";

const seededRandom = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};

/** Convert ValoTune's parsed lyrics lines into flat word timings for KineticLyrics3D. */
export function linesToLyricWords(lines: KineticLine[]): LyricWord[] {
  const result: LyricWord[] = [];
  lines.forEach((line, lineIndex) => {
    if (line.words?.length) {
      line.words.forEach((word) => {
        const text = word.text.trim();
        if (!text) return;
        const startMs = Number.isFinite(word.start) ? Math.max(0, Math.round(word.start * 1000)) : null;
        const endMs = Number.isFinite(word.end) ? Math.max(startMs ?? 0, Math.round(word.end * 1000)) : null;
        const durationMs = startMs !== null && endMs !== null
          ? Math.max(90, endMs - startMs)
          : Math.max(600, Math.min(1400, 560 + text.length * 55));
        result.push({ text, timeMs: startMs, durationMs });
      });
      return;
    }

    const tokens = line.text.trim().split(/\s+/u).filter(Boolean);
    if (!tokens.length) return;
    if (line.time === null) {
      tokens.forEach((text) => {
        result.push({
          text,
          timeMs: null,
          durationMs: Math.max(600, Math.min(1400, 560 + text.length * 55)),
        });
      });
      return;
    }
    const startMs = Math.max(0, Math.round(line.time * 1000));
    const nextLine = lines.slice(lineIndex + 1).find((item) => item.time !== null);
    const lineDuration = nextLine && nextLine.time !== null
      ? Math.max(250, Math.min(7000, Math.round((nextLine.time - line.time) * 1000)))
      : 2800;
    const step = lineDuration / tokens.length;
    tokens.forEach((text, idx) => {
      result.push({
        text,
        timeMs: Math.round(startMs + idx * step),
        durationMs: Math.max(90, Math.round(step)),
      });
    });
  });

  // Only sort when genuine progressive timestamps exist (prevents all-zero plain payloads from scrambling lines)
  const hasRealTiming = result.some((w) => w.timeMs !== null && w.timeMs > 0);
  if (hasRealTiming) {
    result.sort((a, b) => {
      if (a.timeMs === null && b.timeMs === null) return 0;
      if (a.timeMs === null) return 1;
      if (b.timeMs === null) return -1;
      return a.timeMs - b.timeMs;
    });
  } else {
    for (const w of result) w.timeMs = null;
  }
  return result;
}

// ============================================================================
// LiriQo API Parsers & Fetcher (uses ValoTune backend proxy first)
// ============================================================================
const getOrCreateClientId = (preferred?: string) => {
  if (preferred && /^[A-Za-z0-9._:-]{8,128}$/.test(preferred)) return preferred;
  try {
    let clientId = localStorage.getItem('vt:liriqo-client-id');
    if (!clientId || !/^[A-Za-z0-9._:-]{8,128}$/.test(clientId)) {
      clientId = typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : 'vt-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem('vt:liriqo-client-id', clientId);
    }
    return clientId;
  } catch {
    return 'valotune-web-client';
  }
};

const parseTtmlToWords = (ttml: string): LyricWord[] => {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(ttml, 'application/xml');
    const spans = Array.from(doc.getElementsByTagName('span'));
    const words: LyricWord[] = [];
    for (const span of spans) {
      const begin = span.getAttribute('begin');
      const end = span.getAttribute('end');
      const text = (span.textContent || '').trim();
      if (!begin || !text || text.includes(' ')) continue;
      const startMs = parseLrcTimestamp(begin);
      const endMs = end ? parseLrcTimestamp(end) : startMs + 500;
      words.push({ text, timeMs: startMs, durationMs: Math.max(90, endMs - startMs) });
    }
    words.sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0));
    return words;
  } catch {
    return [];
  }
};

const parseLrcToWords = (lrc: string): LyricWord[] => {
  const entries: { timeMs: number; text: string }[] = [];
  for (const line of lrc.split(/\r?\n/)) {
    const timeMatch = line.match(/^\[(\d+:\d+(?:\.\d+)?)\](.*)$/);
    if (!timeMatch) continue;
    const text = timeMatch[2].trim();
    if (text) entries.push({ timeMs: parseLrcTimestamp(timeMatch[1]), text });
  }
  entries.sort((a, b) => a.timeMs - b.timeMs);
  const words: LyricWord[] = [];
  for (let i = 0; i < entries.length; i++) {
    const curr = entries[i];
    const next = entries[i + 1];
    const lineDuration = next ? Math.max(250, next.timeMs - curr.timeMs) : 2800;
    const tokens = curr.text.split(/\s+/).filter(Boolean);
    const step = lineDuration / Math.max(1, tokens.length);
    tokens.forEach((token, idx) => {
      words.push({ text: token, timeMs: Math.round(curr.timeMs + idx * step), durationMs: Math.max(90, Math.round(step)) });
    });
  }
  return words;
};

type LiriQoPayload = {
  ttml?: string;
  lrc?: string;
  plain?: string;
  primary?: {
    syncLevel?: string;
    timed?: Array<{ id?: number; text?: string; start?: number; end?: number; words?: Array<{ text?: string; start?: number; end?: number }> }>;
    words?: Record<string, Array<{ text?: string; start?: number; end?: number }>>;
    plain?: string;
  };
  tracks?: Array<{
    syncLevel?: string;
    timed?: Array<{ id?: number; text?: string; start?: number; end?: number; words?: Array<{ text?: string; start?: number; end?: number }> }>;
    words?: Record<string, Array<{ text?: string; start?: number; end?: number }>>;
    plain?: string;
  }>;
  metadata?: { title?: string; artist?: string };
};

function parseLiriQoPayload(data: LiriQoPayload): LyricWord[] | null {
  if (data?.ttml) {
    const parsed = parseTtmlToWords(data.ttml);
    if (parsed.length) return parsed;
  }
  if (data?.lrc) {
    const parsed = parseLrcToWords(data.lrc);
    if (parsed.length) return parsed;
  }
  const track = data?.primary || data?.tracks?.[0];
  const timed = Array.isArray(track?.timed) ? track.timed : [];
  const hasRealTimedLines =
    track?.syncLevel !== 'plain' &&
    timed.some((line) => Number.isFinite(line.start) && Number(line.start) > 0);
  if (hasRealTimedLines) {
    const lines: KineticLine[] = timed
      .filter((line) => typeof line.text === 'string' && line.text.trim() && Number.isFinite(line.start))
      .map((line) => {
        const rawWords = Array.isArray(line.words)
          ? line.words
          : track?.words && line.id !== undefined
            ? track.words[String(line.id)]
            : undefined;
        const words = Array.isArray(rawWords)
          ? rawWords
              .filter((w) => typeof w.text === 'string' && Number.isFinite(w.start) && Number.isFinite(w.end))
              .map((w) => ({
                text: w.text!,
                start: Math.max(0, Number(w.start) / 1000),
                end: Math.max(0, Number(w.end) / 1000),
              }))
          : [];
        return {
          time: Math.max(0, Number(line.start) / 1000),
          text: line.text!.trim(),
          ...(words.length ? { words } : {}),
        };
      })
      .sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
    const parsed = linesToLyricWords(lines);
    if (parsed.length) return parsed;
  }
  const plainText = data?.plain || track?.plain || timed.map((l) => l.text || '').join(' ');
  if (String(plainText).trim()) {
    return String(plainText)
      .split(/\s+/)
      .filter(Boolean)
      .map((text) => ({
        text,
        timeMs: null,
        durationMs: Math.max(900, Math.min(1500, 720 + text.length * 60)),
      }));
  }
  return null;
}

async function fetchLiriQoLyrics(opts: {
  baseUrl?: string;
  videoId?: string;
  title?: string;
  artist?: string;
  clientId?: string;
}): Promise<{ words: LyricWord[]; title?: string; artist?: string } | null> {
  const clientId = getOrCreateClientId(opts.clientId);

  // Use ValoTune's Express proxy endpoint first when videoId is provided (avoids CORS issues).
  if (opts.videoId) {
    const proxyParams = new URLSearchParams({ videoId: opts.videoId });
    if (opts.title) proxyParams.set('title', opts.title);
    if (opts.artist) proxyParams.set('artist', opts.artist);
    try {
      const res = await fetch(`${apiBase}/api/liriqo-lyrics?${proxyParams.toString()}`, {
        headers: { 'X-Client-ID': clientId },
      });
      if (res.ok) {
        const data = (await res.json()) as LiriQoPayload;
        const words = parseLiriQoPayload(data);
        if (words?.length) {
          return { words, title: data.metadata?.title, artist: data.metadata?.artist };
        }
      }
    } catch {
      // Fall through to direct fetch when custom baseUrl is supplied
    }
  }

  if (!opts.baseUrl) return null;
  const params = new URLSearchParams();
  if (opts.videoId) params.set('v', opts.videoId);
  else if (opts.title) {
    params.set('title', opts.title);
    if (opts.artist) params.set('artist', opts.artist);
  } else return null;
  params.set('full', '1');

  const res = await fetch(`${opts.baseUrl.replace(/\/$/, '')}/v1/lyrics?${params.toString()}`, {
    headers: { 'X-Client-ID': clientId },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as LiriQoPayload;
  const words = parseLiriQoPayload(data);
  return words?.length ? { words, title: data.metadata?.title, artist: data.metadata?.artist } : null;
}

// ============================================================================
// Zero-Dependency StrokeText (rAF)
// ============================================================================
const stGetWipeFrames = (box: { x: number; y: number; width: number; height: number }, wipeFrom: string) => {
  const end = { x: box.x, y: box.y, width: box.width, height: box.height };
  if (wipeFrom === 'right') return { start: { ...end, x: box.x + box.width, width: 0 }, end };
  if (wipeFrom === 'top') return { start: { ...end, height: 0 }, end };
  if (wipeFrom === 'bottom') return { start: { ...end, y: box.y + box.height, height: 0 }, end };
  return { start: { ...end, width: 0 }, end };
};

const stEaseOutQuad = (t: number) => 1 - (1 - t) * (1 - t);
const stEaseInOutQuad = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

const StrokeText: React.FC<{
  text: string;
  strokeColor: string;
  wipeFrom: string;
  fontSize?: number;
  durationMs?: number;
}> = ({ text, strokeColor, wipeFrom, fontSize = 152, durationMs = 700 }) => {
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const strokeTextRef = useRef<SVGTextElement | null>(null);
  const wipeRectRef = useRef<SVGRectElement | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const wipeId = `st-wipe-${baseId}`;
  const characters = useMemo(() => Array.from(text), [text]);
  const dash = Math.max(fontSize * 7, 200);

  const fontStyle = useMemo(
    () => ({
      fontFamily: FONT_STACK,
      fontSize: `${fontSize}px`,
      fontWeight: 800,
      letterSpacing: '-4px',
    }),
    [fontSize]
  );

  useLayoutEffect(() => {
    const measure = () => {
      if (!strokeTextRef.current) return;
      try {
        const bbox = strokeTextRef.current.getBBox();
        if (!bbox?.width) return;
        const pad = Math.max(2.2, fontSize * 0.1);
        setBox({ x: bbox.x - pad, y: bbox.y - pad, width: bbox.width + pad * 2, height: bbox.height + pad * 2 });
      } catch {
        // Ignore SVG measurement errors on detached elements
      }
    };
    measure();
    document.fonts?.ready?.then(measure).catch(() => {});
  }, [characters, fontSize]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !box) return undefined;
    const strokes = Array.from(root.querySelectorAll<SVGTSpanElement>('[data-stroke-char]'));
    const wipe = wipeRectRef.current;
    const frames = stGetWipeFrames(box, wipeFrom);
    const wordSec = Math.max(0.14, durationMs / 1000);
    const speedScale = Math.min(1, wordSec / 0.85);
    const strokeDur = Math.max(0.12, 0.72 * speedScale);
    const charStagger = Math.min(0.04, (strokeDur * 0.35) / Math.max(1, characters.length));
    const fillDelay = Math.max(0.04, 0.45 * speedScale);
    const fillDur = Math.max(0.08, 0.38 * speedScale);
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = (now - startTime) / 1000;
      let done = true;
      strokes.forEach((el, idx) => {
        const p = Math.min(1, Math.max(0, (elapsed - idx * charStagger) / strokeDur));
        if (p < 1) done = false;
        el.style.strokeDasharray = `${dash}`;
        el.style.strokeDashoffset = `${dash * (1 - stEaseOutQuad(p))}`;
      });
      if (wipe) {
        const fp = Math.min(1, Math.max(0, (elapsed - fillDelay) / fillDur));
        if (fp < 1) done = false;
        const e = stEaseInOutQuad(fp);
        wipe.setAttribute('x', String(frames.start.x + (frames.end.x - frames.start.x) * e));
        wipe.setAttribute('y', String(frames.start.y + (frames.end.y - frames.start.y) * e));
        wipe.setAttribute('width', String(frames.start.width + (frames.end.width - frames.start.width) * e));
        wipe.setAttribute('height', String(frames.start.height + (frames.end.height - frames.start.height) * e));
      }
      if (!done) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [box, dash, wipeFrom, durationMs, characters.length]);

  const viewBox = box ? `${box.x} ${box.y} ${box.width} ${box.height}` : `0 ${-fontSize} 600 ${fontSize * 1.3}`;
  const wipeStart = box ? stGetWipeFrames(box, wipeFrom).start : null;

  return (
    <span ref={rootRef} className="kl3d-stroke-wrap">
      <svg className="kl3d-stroke-svg" viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
        <defs>
          {wipeStart && (
            <clipPath id={wipeId} clipPathUnits="userSpaceOnUse">
              <rect ref={wipeRectRef} x={wipeStart.x} y={wipeStart.y} width={wipeStart.width} height={wipeStart.height} />
            </clipPath>
          )}
        </defs>
        <text
          ref={strokeTextRef}
          x="0"
          y="0"
          fill="none"
          stroke={strokeColor}
          strokeWidth={2.2}
          strokeLinejoin="round"
          strokeLinecap="round"
          style={fontStyle}
        >
          {characters.map((c, i) => (
            <tspan data-stroke-char key={`s-${i}`}>{c}</tspan>
          ))}
        </text>
        <text x="0" y="0" fill="#ffffff" style={fontStyle} clipPath={wipeStart ? `url(#${wipeId})` : undefined}>
          {characters.map((c, i) => (
            <tspan key={`f-${i}`}>{c}</tspan>
          ))}
        </text>
      </svg>
    </span>
  );
};

// ============================================================================
// WebGL2 NeonLogo Component (Heat-Map Glow)
// ============================================================================
const NL_FLOOR = 34;
const NL_MAX_RENDER_DIM = 2400;
const NL_GROW_SECONDS = 0.72;
const NL_FLARE_LEAD = 1;
const NL_FLARE_HOLD = 0.95;
const NL_FLARE_SECONDS = 2.2;
const NL_DEFAULT_COLORS = ['#ffc9f4', '#ea6fe0', '#d351b6', '#a6f3fa', '#6fd6f7', '#5aaef0', '#2b4bb8', '#121646'];

const NL_VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const NL_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uField;
uniform sampler2D uPalette;
uniform vec2 uRes;
uniform vec3 uBase;
uniform float uGain;
uniform float uGrow;
uniform vec3 uHand;
uniform vec3 uRadii;
uniform float uCool;
uniform float uSwell;
uniform float uLit;
uniform vec4 uFlare;
uniform float uFlareWidth;
uniform float uOpacity;
out vec4 outColor;

void main() {
  vec2 frag = gl_FragCoord.xy;
  float f = min(texture(uField, frag / uRes).r * uGain, 1.0) * uGrow;
  vec2 dv = frag - uHand.xy;
  float d2 = dot(dv, dv);
  float on = uHand.z;
  float m = uLit;
  if (on > 0.002) {
    f = min(f * (1.0 + uSwell * on * exp(-d2 / (uRadii.z * uRadii.z))), 1.0);
    float r = sqrt(d2) / uRadii.x;
    float k = r < 0.45 ? mix(1.0, 0.6, r / 0.45) : mix(0.6, 0.0, clamp((r - 0.45) / 0.55, 0.0, 1.0));
    f *= 1.0 - uCool * on * k;
    float t = clamp(1.0 - d2 / (uRadii.y * uRadii.y), 0.0, 1.0);
    m = max(m, on * t * t * (3.0 - 2.0 * t));
  }
  if (uFlare.z > 0.0) {
    float fd = length(frag - uFlare.xy);
    float lead = clamp((uFlare.z - fd) / uFlareWidth + 0.5, 0.0, 1.0);
    float trail = clamp((uFlare.w - fd) / uFlareWidth + 0.5, 0.0, 1.0);
    lead = lead * lead * (3.0 - 2.0 * lead);
    trail = trail * trail * (3.0 - 2.0 * trail);
    m = max(m, lead * (1.0 - trail));
  }
  vec4 heat = texture(uPalette, vec2((f * 255.0 + 0.5) / 256.0, 0.5));
  float grey = clamp((f * 255.0 - 70.0) / 45.0, 0.0, 1.0);
  vec3 rgb = mix(uBase, heat.rgb, m);
  float alpha = mix(grey, heat.a, m) * uOpacity;
  outColor = vec4(rgb * alpha, alpha);
}`;

const NL_UNIFORMS = [
  'uField',
  'uPalette',
  'uRes',
  'uBase',
  'uGain',
  'uGrow',
  'uHand',
  'uRadii',
  'uCool',
  'uSwell',
  'uLit',
  'uFlare',
  'uFlareWidth',
  'uOpacity',
] as const;

const nlClamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const nlCompileShader = (gl: WebGL2RenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
};

const nlCreateProgram = (gl: WebGL2RenderingContext) => {
  const vertex = nlCompileShader(gl, gl.VERTEX_SHADER, NL_VERTEX);
  const fragment = nlCompileShader(gl, gl.FRAGMENT_SHADER, NL_FRAGMENT);
  const program = vertex && fragment ? gl.createProgram() : null;
  if (!vertex || !fragment || !program) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!linked) {
    gl.deleteProgram(program);
    return null;
  }
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  for (const name of NL_UNIFORMS) uniforms[name] = gl.getUniformLocation(program, name);
  return { program, uniforms };
};

const nlMakeTexture = (gl: WebGL2RenderingContext) => {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return texture;
};

const nlBuildField = (
  canvas: HTMLCanvasElement,
  text: string,
  fontFamily: string,
  fontWeight: number,
  scale: number,
  softness: number,
  width: number,
  height: number
) => {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);

  const boxW = width * scale;
  const boxH = height * scale;
  const cx = width / 2;
  const cy = height / 2;
  ctx.font = `${fontWeight} 100px ${fontFamily}`;
  const m = ctx.measureText(text);
  const left = m.actualBoundingBoxLeft || 0;
  const right = m.actualBoundingBoxRight || m.width;
  const ascent = m.actualBoundingBoxAscent || 72;
  const descent = m.actualBoundingBoxDescent || 0;
  const mw = Math.max(1, left + right);
  const mh = Math.max(1, ascent + descent);
  const k = Math.min(boxW / mw, boxH / mh);
  const drawW = mw * k;
  const drawH = mh * k;
  const x = cx - drawW / 2 + left * k;
  const y = cy + ((ascent - descent) / 2) * k;
  const offset = width * 3 + 64;
  const unit = Math.sqrt(Math.max(drawW * drawH, 1)) / 139;

  ctx.shadowColor = '#fff';
  ctx.shadowBlur = (6 + softness * 16) * unit;
  ctx.shadowOffsetX = offset;
  ctx.shadowOffsetY = 0;
  ctx.font = `${fontWeight} ${100 * k}px ${fontFamily}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  ctx.fillText(text, x - offset, y);
  ctx.fillText(text, x - offset, y);
  ctx.shadowColor = 'transparent';
  return { unit, box: [cx, cy, drawW, drawH] as [number, number, number, number] };
};

const nlMeasureGain = (canvas: HTMLCanvasElement) => {
  const probe = document.createElement('canvas');
  const scale = Math.min(1, 320 / Math.max(canvas.width, canvas.height));
  probe.width = Math.max(1, Math.round(canvas.width * scale));
  probe.height = Math.max(1, Math.round(canvas.height * scale));
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 1;
  ctx.drawImage(canvas, 0, 0, probe.width, probe.height);
  const data = ctx.getImageData(0, 0, probe.width, probe.height).data;
  let peak = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > peak) peak = data[i];
  return peak > 0 ? nlClamp(235 / peak, 1, 4) : 1;
};

const NeonLogo: React.FC<{
  text: string;
  baseColor: string;
  colors?: string[];
  durationMs?: number;
}> = ({ text, baseColor, colors = NL_DEFAULT_COLORS, durationMs = 700 }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
    });
    if (!gl) {
      setFallback(true);
      return undefined;
    }

    const surface = nlCreateProgram(gl);
    if (!surface) {
      setFallback(true);
      return undefined;
    }
    setFallback(false);

    const vao = gl.createVertexArray();
    const fieldTexture = nlMakeTexture(gl);
    const paletteTexture = nlMakeTexture(gl);
    const fieldCanvas = document.createElement('canvas');
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const probeCtx = probe.getContext('2d', { willReadFrequently: true });

    const toRgb = (value: string, fallbackRgb: [number, number, number]): [number, number, number] => {
      if (!probeCtx || !value) return fallbackRgb;
      probeCtx.clearRect(0, 0, 1, 1);
      probeCtx.fillStyle = '#000000';
      probeCtx.fillStyle = value;
      probeCtx.fillRect(0, 0, 1, 1);
      const [r, g, b] = probeCtx.getImageData(0, 0, 1, 1).data;
      return [r, g, b];
    };

    const stops = colors.map((c) => toRgb(c, [255, 255, 255]));
    if (stops.length === 1) stops.push(stops[0]);
    const table = new Uint8Array(256 * 4);
    for (let i = NL_FLOOR; i < 256; i++) {
      const x = ((i - NL_FLOOR) / (255 - NL_FLOOR)) * (stops.length - 1);
      const k = Math.min(stops.length - 2, Math.floor(x));
      const f = x - k;
      for (let c = 0; c < 3; c++) table[i * 4 + c] = Math.round(stops[k][c] + (stops[k + 1][c] - stops[k][c]) * f);
      table[i * 4 + 3] = Math.round(255 * nlClamp((i - NL_FLOOR) / 26, 0, 1));
    }
    gl.bindTexture(gl.TEXTURE_2D, paletteTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, table);

    const baseRgb = toRgb(baseColor, [168, 85, 247]).map((v) => v / 255) as [number, number, number];
    let ratio = 1;
    let unit = 1;
    let box: [number, number, number, number] = [0, 0, 0, 0];
    let gain = 1;
    let grow = 0;
    let drift = 0;
    let handX = 0;
    let handY = 0;
    let handPower = 0;
    let flare: { x: number; y: number; age: number } | null = null;
    let raf = 0;
    let last = 0;
    let alive = true;

    const rebuildField = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const longest = Math.max(w, h) * dpr;
      const r = longest > NL_MAX_RENDER_DIM ? (dpr * NL_MAX_RENDER_DIM) / longest : dpr;
      canvas.width = Math.max(1, Math.round(w * r));
      canvas.height = Math.max(1, Math.round(h * r));
      ratio = canvas.height / h;

      const built = nlBuildField(fieldCanvas, text, FONT_STACK, 700, 0.78, 0.25, canvas.width, canvas.height);
      if (!built) return;
      unit = built.unit;
      box = built.box;
      gain = nlMeasureGain(fieldCanvas);
      gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, fieldCanvas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    };

    const render = () => {
      const u = surface.uniforms;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(surface.program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, paletteTexture);
      gl.uniform1i(u.uField, 0);
      gl.uniform1i(u.uPalette, 1);
      gl.uniform2f(u.uRes, canvas.width, canvas.height);
      gl.uniform3f(u.uBase, baseRgb[0], baseRgb[1], baseRgb[2]);
      gl.uniform1f(u.uGain, gain);
      gl.uniform1f(u.uGrow, grow * grow * (3 - 2 * grow));
      gl.uniform3f(u.uHand, handX * ratio, canvas.height - handY * ratio, handPower);
      gl.uniform3f(u.uRadii, 87.5 * unit * 1.5, 125.25 * unit * 1.5, 62 * unit * 1.5);
      gl.uniform1f(u.uCool, 0.65);
      gl.uniform1f(u.uSwell, 0.09);
      gl.uniform1f(u.uLit, 0);
      const flareWidth = 70 * unit;
      if (flare) {
        const [cx, cy, bw, bh] = box;
        const fx = flare.x * ratio;
        const fy = flare.y * ratio;
        const reach =
          Math.max(
            Math.hypot(fx - (cx - bw / 2), fy - (cy - bh / 2)),
            Math.hypot(fx - (cx + bw / 2), fy - (cy - bh / 2)),
            Math.hypot(fx - (cx - bw / 2), fy - (cy + bh / 2)),
            Math.hypot(fx - (cx + bw / 2), fy - (cy + bh / 2))
          ) +
          flareWidth * 1.5;
        const lead = nlClamp(flare.age / NL_FLARE_LEAD, 0, 1);
        const trail = nlClamp((flare.age - NL_FLARE_HOLD) / (NL_FLARE_SECONDS - NL_FLARE_HOLD), 0, 1);
        gl.uniform4f(
          u.uFlare,
          fx,
          canvas.height - fy,
          Math.max(reach * (1 - (1 - lead) * (1 - lead)) - flareWidth, 0.001),
          trail > 0 ? reach * trail * trail * (3 - 2 * trail) - flareWidth : -1e6
        );
      } else {
        gl.uniform4f(u.uFlare, 0, 0, 0, 0);
      }
      gl.uniform1f(u.uFlareWidth, flareWidth);
      gl.uniform1f(u.uOpacity, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    };

    const growSeconds = Math.min(NL_GROW_SECONDS, Math.max(0.14, (durationMs / 1000) * 0.65));
    const tick = (now: number) => {
      if (!alive) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      grow = Math.min(1, grow + dt / growSeconds);
      drift += dt * 2.2;
      const [cx, cy, bw, bh] = box;
      const tx = (cx + Math.sin(drift * 0.53) * bw * 0.42) / (ratio || 1);
      const ty = (cy + Math.sin(drift * 0.79 + 0.6) * bh * 0.32) / (ratio || 1);
      handX += (tx - handX) * (1 - Math.pow(0.002, dt));
      handY += (ty - handY) * (1 - Math.pow(0.002, dt));
      handPower += (grow - handPower) * (1 - Math.pow(0.01, dt));
      if (flare) {
        flare.age += dt;
        if (flare.age >= NL_FLARE_SECONDS) flare = null;
      }
      render();
      raf = requestAnimationFrame(tick);
    };

    const onPointerDown = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      flare = { x: e.clientX - rect.left, y: e.clientY - rect.top, age: 0 };
    };

    const ro = new ResizeObserver(rebuildField);
    ro.observe(container);
    container.addEventListener('pointerdown', onPointerDown);
    rebuildField();
    raf = requestAnimationFrame(tick);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      container.removeEventListener('pointerdown', onPointerDown);
      if (!gl.isContextLost()) {
        gl.deleteVertexArray(vao);
        gl.deleteTexture(fieldTexture);
        gl.deleteTexture(paletteTexture);
        gl.deleteProgram(surface.program);
      }
    };
  }, [text, baseColor, colors, durationMs]);

  if (fallback) {
    return (
      <span
        className="kl3d-word-text kl3d-fx-glow-pulse"
        style={{ '--accent': baseColor } as React.CSSProperties}
      >
        {text}
      </span>
    );
  }

  return (
    <div ref={containerRef} className="kl3d-neon-wrap">
      <canvas ref={canvasRef} className="kl3d-neon-canvas" aria-hidden="true" />
    </div>
  );
};

// Format mm:ss for player HUD
const formatTime = (sec: number) => {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
};

// ============================================================================
// Main Drop-In Component for ValoTune (Upgraded Fullscreen 3D Lyric Player)
// ============================================================================
export const KineticLyrics3D: React.FC<KineticLyrics3DProps> = ({
  words: externalWords,
  videoId,
  title,
  artist,
  artworkUrl,
  currentTime,
  getTime,
  duration: externalDuration,
  isPlaying: externalPlaying,
  volume = 70,
  onVolumeChange,
  onTogglePlay,
  onSeek,
  onPrevTrack,
  onNextTrack,
  onClose,
  statusOverride,
  sourceLabel,
  sourceUrl,
  accentColor,
  liriqoBaseUrl = 'https://api.liriqo-alfarrizi.my.id',
  clientId,
  fullscreen = true,
  immersiveConfig,
  className = '',
}) => {
  const cfg = useMemo(() => normalizeImmersiveConfig(immersiveConfig), [immersiveConfig]);
  const baseCamOffsetZ = useMemo(() => computeCameraOffsetZ(cfg.zoom), [cfg.zoom]);
  const zStep = cfg.depthSpacing || Z_STEP;

  const [internalPlaying, setInternalPlaying] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [remoteWords, setRemoteWords] = useState<LyricWord[] | null>(null);
  const [cinemaMode, setCinemaMode] = useState(cfg.dockAutoHide);

  useEffect(() => {
    setCinemaMode(cfg.dockAutoHide);
  }, [cfg.dockAutoHide]);

  const isControlled = typeof currentTime === 'number' || typeof getTime === 'function';
  const isPlaying = typeof externalPlaying === 'boolean' ? externalPlaying : internalPlaying;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (externalWords?.length || statusOverride) {
      setRemoteWords(null);
      return undefined;
    }
    if (!videoId && !title) {
      setRemoteWords(null);
      return undefined;
    }
    let cancelled = false;
    fetchLiriQoLyrics({ baseUrl: liriqoBaseUrl, videoId, title, artist, clientId })
      .then((result) => {
        if (!cancelled && result?.words.length) {
          setRemoteWords(result.words);
          setActiveIndex(0);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [externalWords, statusOverride, videoId, title, artist, liriqoBaseUrl, clientId]);

  const words = useMemo(() => {
    const source =
      remoteWords && remoteWords.length > 0
        ? remoteWords
        : externalWords && externalWords.length > 0
          ? externalWords
          : SAMPLE_LYRICS.join(' ')
              .split(/\s+/)
              .map((text) => ({
                text,
                timeMs: null,
                durationMs: Math.max(950, Math.min(1550, 760 + text.length * 65)),
              }));

    const ST_WIPES = ['left', 'right', 'top', 'bottom'];
    const RADIUS = Math.round(480 * (cfg.spread / 100));
    const tiltFactor = cfg.tilt / 100;
    const activeEffects = EFFECT_PACK_MAP[cfg.effectPack] || CSS_EFFECTS;
    const monoPalette = ['#ffffff', '#e4e4e7', '#d4d4d8', '#f4f4f5'];

    const wordsLen = source.length;
    return source.map((item, i) => {
      const angle = i * 1.15;
      const radialBoost = 0.6 + seededRandom(i * 7 + 3) * 0.55;
      const sideBias = (i % 2 === 0 ? 1 : -1) * (160 + seededRandom(i * 11 + 5) * 240) * (cfg.spread / 100);
      const roll = seededRandom(i * 19 + 7);
      const fx = activeEffects[i % activeEffects.length];
      const isSpecialFx = fx === 'gradient-flow' || fx === 'gradient-conic' || fx === 'text-pressure' || fx === 'fuzzy-glitch' || fx === 'neon-tube';
      const isStroke = cfg.strokeEnabled && !isSpecialFx && roll > 0.78;
      const isNeon = cfg.neonEnabled && !isSpecialFx && !isStroke && roll > 0.62;
      const nextItem = i + 1 < wordsLen ? source[i + 1] : null;
      const gapMs =
        item.timeMs !== null && nextItem?.timeMs !== null && nextItem
          ? Math.max(90, nextItem.timeMs - item.timeMs)
          : item.durationMs || 1000;
      const effectiveDuration = Math.min(gapMs, Math.max(90, item.durationMs || gapMs));
      const wordColor =
        cfg.colorMode === 'monochrome'
          ? monoPalette[i % monoPalette.length]
          : cfg.colorMode === 'palette'
            ? ACCENT_PALETTE[i % ACCENT_PALETTE.length]
            : accentColor && i % 3 === 0
              ? accentColor
              : ACCENT_PALETTE[i % ACCENT_PALETTE.length];
      return {
        text: item.text,
        timeMs: item.timeMs,
        x: Math.round(Math.cos(angle) * RADIUS * radialBoost + sideBias),
        y: Math.round(Math.sin(angle) * (RADIUS * 0.5) * radialBoost),
        z: -i * zStep,
        rotZ: Math.round((seededRandom(i * 13 + 2) - 0.5) * 18 * tiltFactor),
        rotY: Math.round((i % 2 === 0 ? 1 : -1) * (12 + seededRandom(i * 17 + 9) * 16) * tiltFactor),
        color: wordColor,
        effect: fx,
        isStroke,
        isNeon,
        wipeFrom: ST_WIPES[i % ST_WIPES.length],
        duration: effectiveDuration,
        gapMs,
      };
    });
  }, [externalWords, remoteWords, accentColor, cfg.spread, cfg.tilt, cfg.effectPack, cfg.strokeEnabled, cfg.neonEnabled, cfg.colorMode, zStep]);

  // Compute local lyric cadence (ms per word) around each index so the camera
  // accelerates automatically during fast/high-BPM passages and glides on slow ones.
  const wordPaceMs = useMemo(() => {
    const windowRadius = 3;
    return words.map((w, i) => {
      if (w.timeMs === null) return Math.max(220, w.duration);
      const samples: number[] = [];
      for (let j = Math.max(0, i - windowRadius); j <= Math.min(words.length - 1, i + windowRadius); j++) {
        const g = words[j].gapMs;
        // Ignore long instrumental breaks when measuring lyrical BPM cadence.
        if (g >= 80 && g <= 1400) samples.push(g);
      }
      if (!samples.length) return Math.max(90, Math.min(1200, w.gapMs));
      // Blend the exact current word gap (65%) with the local phrase cadence (35%).
      const avg = samples.reduce((sum, v) => sum + v, 0) / samples.length;
      const clampedGap = Math.max(85, Math.min(1200, w.gapMs));
      return clampedGap * 0.65 + avg * 0.35;
    });
  }, [words]);

  const hasWordTiming = useMemo(() => words.some((w) => w.timeMs !== null), [words]);

  const getTimeRef = useRef(getTime);
  const currentTimeRef = useRef(currentTime);
  const externalDurationRef = useRef(externalDuration);
  const lastDockVolRef = useRef(volume > 0 ? volume : 70);
  const scrubFillRef = useRef<HTMLDivElement | null>(null);
  const scrubInputRef = useRef<HTMLInputElement | null>(null);
  const elapsedRef = useRef<HTMLSpanElement | null>(null);
  const isScrubbingRef = useRef(false);

  useEffect(() => { getTimeRef.current = getTime; }, [getTime]);
  useEffect(() => { currentTimeRef.current = currentTime; }, [currentTime]);
  useEffect(() => { externalDurationRef.current = externalDuration; }, [externalDuration]);
  useEffect(() => { if (volume > 0) lastDockVolRef.current = volume; }, [volume]);

  const stateRef = useRef({
    isPlaying: true,
    activeIndex: 0,
    wordElapsed: 0,
    camX: 0,
    camY: 0,
    camZ: 300,
    camRotZ: 0,
    camRotY: 0,
    jumpFromX: 0,
    jumpFromY: 0,
    jumpFromZ: 300,
    jumpFromRotZ: 0,
    jumpFromRotY: 0,
    jumpElapsedSec: 1,
    jumpDurSec: 0.12,
  });

  useEffect(() => {
    stateRef.current.isPlaying = isPlaying;
  }, [isPlaying]);

  const findWordAtMs = (targetMs: number) => findWordIndexAtMs(words, targetMs);

  useEffect(() => {
    if (words.length > 0) {
      const nowSec = getTimeRef.current ? getTimeRef.current() : currentTimeRef.current || 0;
      const safeIdx = isControlled && hasWordTiming
        ? findWordAtMs(nowSec * 1000 + WORD_LEAD_MS)
        : Math.min(stateRef.current.activeIndex, words.length - 1);
      const target = words[safeIdx] || words[0];
      const targetZ = target.z + baseCamOffsetZ;
      stateRef.current.activeIndex = safeIdx;
      stateRef.current.wordElapsed = 0;
      stateRef.current.camX = target.x;
      stateRef.current.camY = target.y;
      stateRef.current.camZ = targetZ;
      stateRef.current.camRotZ = -target.rotZ;
      stateRef.current.camRotY = -target.rotY;
      stateRef.current.jumpFromX = target.x;
      stateRef.current.jumpFromY = target.y;
      stateRef.current.jumpFromZ = targetZ;
      stateRef.current.jumpFromRotZ = -target.rotZ;
      stateRef.current.jumpFromRotY = -target.rotY;
      stateRef.current.jumpElapsedSec = 1;
      stateRef.current.jumpDurSec = 0.08;
      setActiveIndex(safeIdx);
    }
  }, [words]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastElapsedSec = -1;
    const visibleIdx = new Set<number>();

    const beginJump = (nextIdx: number, isSeekJump: boolean) => {
      const st = stateRef.current;
      const nextWord = words[nextIdx] || words[0];
      const paceMs = wordPaceMs[nextIdx] || nextWord.duration || 400;
      const isTimestamped = nextWord.timeMs !== null;
      const baseDur = computeJumpDurationSec(paceMs, isTimestamped, isSeekJump);
      const speedScale = Math.max(0.5, cfg.cameraSpeed / 100);
      st.jumpDurSec = Math.max(0.08, Math.min(0.85, baseDur / speedScale));
      st.jumpElapsedSec = 0;
      if (isSeekJump) {
        st.jumpFromX = nextWord.x;
        st.jumpFromY = nextWord.y;
        st.jumpFromZ = nextWord.z + baseCamOffsetZ + zStep * 0.55;
        st.jumpFromRotZ = -nextWord.rotZ;
        st.jumpFromRotY = -nextWord.rotY;
      } else {
        st.jumpFromX = st.camX;
        st.jumpFromY = st.camY;
        st.jumpFromZ = st.camZ;
        st.jumpFromRotZ = st.camRotZ;
        st.jumpFromRotY = st.camRotY;
      }
      st.activeIndex = nextIdx;
      st.wordElapsed = 0;
      setActiveIndex(nextIdx);
    };

    const animate = (now: number) => {
      const dtMs = Math.min(48, Math.max(1, now - lastTime));
      const dtSec = dtMs / 1000;
      lastTime = now;
      const st = stateRef.current;

      const liveTimeSec = getTimeRef.current ? getTimeRef.current() : currentTimeRef.current;
      const dur = externalDurationRef.current;

      if (isControlled && hasWordTiming && typeof liveTimeSec === 'number' && words.length > 0) {
        const found = findWordAtMs(liveTimeSec * 1000 + WORD_LEAD_MS);
        if (found !== st.activeIndex) {
          const isSeekJump = Math.abs(found - st.activeIndex) > 4;
          beginJump(found, isSeekJump);
        }
      } else if ((!isControlled || !hasWordTiming) && st.isPlaying && words.length > 0) {
        const currentWord = words[st.activeIndex] || words[0];
        st.wordElapsed += dtMs;
        if (st.wordElapsed >= currentWord.duration) {
          const nextIdx = (st.activeIndex + 1) % words.length;
          beginJump(nextIdx, nextIdx === 0 && words.length > 4);
        }
      }

      if (isControlled && !isScrubbingRef.current && typeof liveTimeSec === 'number') {
        const floored = Math.floor(liveTimeSec);
        if (floored !== lastElapsedSec && elapsedRef.current) {
          lastElapsedSec = floored;
          elapsedRef.current.textContent = formatTime(liveTimeSec);
        }
        if (dur && dur > 0) {
          const pct = Math.min(100, Math.max(0, (liveTimeSec / dur) * 100));
          if (scrubFillRef.current) scrubFillRef.current.style.width = `${pct.toFixed(2)}%`;
          if (scrubInputRef.current) scrubInputRef.current.value = String(pct);
        }
      }

      const targetWord = words[st.activeIndex] || words[0];
      if (targetWord) {
        if (st.isPlaying && isControlled && hasWordTiming) {
          st.wordElapsed = Math.min(targetWord.duration, st.wordElapsed + dtMs);
        }
        const progress = Math.min(1, st.wordElapsed / Math.max(80, targetWord.duration));
        const easedGlide = progress * progress * (3 - 2 * progress);
        const paceSec = Math.max(0.085, Math.min(1.4, (wordPaceMs[st.activeIndex] || targetWord.duration) / 1000));

        const floatScale = st.isPlaying
          ? Math.max(0.15, Math.min(1, paceSec / 0.55)) * (cfg.floatIntensity / 100)
          : 0;
        const t = now * 0.001;
        const floatX = (Math.sin(t * 0.55) * 12 + Math.cos(t * 0.27) * 5) * floatScale;
        const floatY = (Math.cos(t * 0.44) * 8 + Math.sin(t * 0.23) * 4) * floatScale;
        const floatRotZ = Math.sin(t * 0.36) * 0.8 * floatScale;
        const floatRotY = Math.cos(t * 0.31) * 1.0 * floatScale;

        const targetX = targetWord.x + floatX;
        const targetY = targetWord.y + floatY;
        const targetZ = targetWord.z + baseCamOffsetZ - easedGlide * 68 * (cfg.cameraGlide / 100);
        const targetRotZ = -targetWord.rotZ + floatRotZ;
        const targetRotY = -targetWord.rotY + floatRotY;

        st.jumpElapsedSec = Math.min(st.jumpDurSec, st.jumpElapsedSec + dtSec);
        const jumpT = st.jumpDurSec > 0 ? Math.min(1, st.jumpElapsedSec / st.jumpDurSec) : 1;
        const k = evaluateEasing(jumpT, cfg.easing);

        st.camX = st.jumpFromX + (targetX - st.jumpFromX) * k;
        st.camY = st.jumpFromY + (targetY - st.jumpFromY) * k;
        st.camZ = st.jumpFromZ + (targetZ - st.jumpFromZ) * k;
        st.camRotZ = st.jumpFromRotZ + (targetRotZ - st.jumpFromRotZ) * k;
        st.camRotY = st.jumpFromRotY + (targetRotY - st.jumpFromRotY) * k;

        const maxDist = Math.max(4200, zStep * 4.5);
        const distantFloor = Math.max(0.06, Math.min(0.75, cfg.depthOpacity / 100));
        const maxBlur = cfg.depthBlur;

        // Only update the small visible window around activeIndex instead of iterating all hundreds of words
        const winStart = Math.max(0, st.activeIndex - 3);
        const winEnd = Math.min(words.length - 1, st.activeIndex + 7);
        const nextVisible = new Set<number>();

        for (let idx = winStart; idx <= winEnd; idx++) {
          const el = wordRefs.current[idx];
          if (!el) continue;
          const w = words[idx];
          const relZ = w.z - st.camZ;
          const dz = -relZ;
          if (dz < -200 || dz > maxDist) {
            if (visibleIdx.has(idx)) {
              el.style.opacity = '0';
              el.style.visibility = 'hidden';
              el.classList.remove('is-near');
            }
            continue;
          }
          nextVisible.add(idx);
          const relX = w.x - st.camX;
          const relY = w.y - st.camY;
          const relRotZ = w.rotZ + st.camRotZ;
          const relRotY = w.rotY + st.camRotY;
          el.style.transform = `translate3d(${relX.toFixed(1)}px, ${relY.toFixed(1)}px, ${relZ.toFixed(1)}px) translate(-50%, -50%) rotateZ(${relRotZ.toFixed(1)}deg) rotateY(${relRotY.toFixed(1)}deg)`;
          const opacity =
            idx === st.activeIndex
              ? 1
              : dz < 140
                ? Math.max(0, (dz + 200) / 340)
                : Math.max(distantFloor, 0.85 - (dz - 240) / (maxDist - 240));
          if (!visibleIdx.has(idx)) {
            el.style.visibility = 'visible';
            el.classList.add('is-near');
          }
          el.style.opacity = opacity.toFixed(2);
          if (maxBlur > 0) {
            const blurPx = idx === st.activeIndex ? 0 : Math.min(maxBlur, Math.max(0, Math.abs(dz - 240) / 1400) * maxBlur);
            el.style.filter = blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : '';
          } else if (el.style.filter) {
            el.style.filter = '';
          }
        }

        // Hide any words that just exited the visible window ONCE
        visibleIdx.forEach((oldIdx) => {
          if (!nextVisible.has(oldIdx)) {
            const el = wordRefs.current[oldIdx];
            if (el) {
              el.style.opacity = '0';
              el.style.visibility = 'hidden';
              el.classList.remove('is-near');
            }
          }
        });
        visibleIdx.clear();
        nextVisible.forEach((i) => visibleIdx.add(i));
      }
      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [words, wordPaceMs, isControlled, hasWordTiming, baseCamOffsetZ, zStep, cfg.cameraSpeed, cfg.floatIntensity, cfg.cameraGlide, cfg.easing, cfg.depthBlur, cfg.depthOpacity]); // eslint-disable-line react-hooks/exhaustive-deps

  const jumpToWord = (idx: number) => {
    const safeIdx = Math.max(0, Math.min(words.length - 1, idx));
    const target = words[safeIdx];
    if (!target) return;
    const st = stateRef.current;
    st.jumpFromX = st.camX;
    st.jumpFromY = st.camY;
    st.jumpFromZ = Math.abs(target.z + baseCamOffsetZ - st.camZ) > zStep * 4 ? target.z + baseCamOffsetZ + zStep * 0.55 : st.camZ;
    st.jumpFromRotZ = st.camRotZ;
    st.jumpFromRotY = st.camRotY;
    st.jumpElapsedSec = 0;
    st.jumpDurSec = 0.28;
    st.activeIndex = safeIdx;
    st.wordElapsed = 0;
    setActiveIndex(safeIdx);
    if (isControlled && onSeek && target.timeMs !== null) {
      onSeek(target.timeMs / 1000);
    }
  };

  // Keyboard shortcuts (Space: Play/Pause, Arrows: Step words, H: Cinema Mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (onTogglePlay) onTogglePlay();
        else setInternalPlaying((p) => !p);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        jumpToWord((stateRef.current.activeIndex + 1) % words.length);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        jumpToWord((stateRef.current.activeIndex - 1 + words.length) % words.length);
      } else if (e.key.toLowerCase() === 'h') {
        setCinemaMode((c) => !c);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onTogglePlay, words.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleTogglePlay = () => {
    if (onTogglePlay) onTogglePlay();
    else setInternalPlaying((p) => !p);
  };

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    const pct = Number(e.target.value);
    if (scrubFillRef.current) scrubFillRef.current.style.width = `${pct}%`;
    if (isControlled && onSeek && externalDuration && externalDuration > 0) {
      const sec = (pct / 100) * externalDuration;
      if (elapsedRef.current) elapsedRef.current.textContent = formatTime(sec);
      onSeek(sec);
    } else {
      jumpToWord(Math.round((pct / 100) * Math.max(0, words.length - 1)));
    }
  };

  const handleToggleMute = () => {
    if (!onVolumeChange) return;
    if (volume > 0) {
      lastDockVolRef.current = volume;
      onVolumeChange(0);
    } else {
      onVolumeChange(lastDockVolRef.current || 70);
    }
  };

  const activeWord = words[activeIndex] || words[0];
  const initialLiveSec = getTimeRef.current ? getTimeRef.current() : currentTime || 0;
  const progressPct =
    isControlled && externalDuration && externalDuration > 0
      ? Math.min(100, Math.max(0, (initialLiveSec / externalDuration) * 100))
      : words.length > 1
        ? (activeIndex / (words.length - 1)) * 100
        : 0;
  const activeAccent = activeWord?.color || accentColor || '#a855f7';
  const glowAlphaHex = Math.round(Math.min(255, Math.max(0, 24 * (cfg.glowIntensity / 100))))
    .toString(16)
    .padStart(2, '0');
  const wordShadowGlow = Math.min(1, cfg.glowIntensity / 100);

  return (
    <div
      className={`kl3d-root${fullscreen ? ' is-fullscreen' : ''}${className ? ` ${className}` : ''}`}
      data-word-index={activeIndex}
      data-playing={isPlaying ? 'true' : 'false'}
      data-bg-style={cfg.bgStyle}
      style={{
        '--kl3d-perspective': `${cfg.perspective}px`,
        '--kl3d-word-scale': String(cfg.wordScale / 100),
        '--kl3d-glow-alpha': String(Math.min(1.6, cfg.glowIntensity / 100)),
      } as React.CSSProperties}
    >
      {/* Minimalist Matte Studio / Custom Atmosphere Background */}
      <div className="kl3d-bg-studio" aria-hidden="true" />
      {cfg.glowIntensity > 0 && (
        <div
          className="kl3d-bg-glow"
          style={{
            background:
              cfg.bgStyle === 'aurora'
                ? `radial-gradient(circle at 30% 35%, ${activeAccent}35 0%, transparent 52%), radial-gradient(circle at 72% 68%, #38bdf828 0%, transparent 55%)`
                : `radial-gradient(circle at 50% 48%, ${activeAccent}${glowAlphaHex} 0%, transparent 54%)`,
          }}
          aria-hidden="true"
        />
      )}
      {cfg.bgDots && <div className="kl3d-bg-dots" aria-hidden="true" />}

      {/* Top Header (Close action only) */}
      {onClose && (
        <header className={`kl3d-header${cinemaMode ? ' is-hidden' : ''}`}>
          <div className="kl3d-header-actions">
            <button
              type="button"
              onClick={onClose}
              className="kl3d-glass-btn is-icon"
              aria-label="Close Fullscreen Player"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </header>
      )}

      {/* Cinema Mode Exit Pill */}
      {cinemaMode && (
        <button type="button" onClick={() => setCinemaMode(false)} className="kl3d-cinema-exit">
          Show Controls
        </button>
      )}

      {/* 3D Perspective Lyric Stage */}
      <div className="kl3d-stage-wrap">
        <div ref={stageRef} className="kl3d-stage">
          {words.map((w, idx) => {
            const isActive = idx === activeIndex;
            const useNeon = isActive && (w.effect === 'neon-tube' || w.isNeon);
            const useGradientFlow = isActive && w.effect === 'gradient-flow';
            const useGradientConic = isActive && w.effect === 'gradient-conic';
            const usePressure = isActive && w.effect === 'text-pressure';
            const useFuzzy = isActive && w.effect === 'fuzzy-glitch';
            return (
              <div
                key={`${w.text}-${idx}`}
                ref={(el) => {
                  wordRefs.current[idx] = el;
                }}
                className={`kl3d-word-slot${isActive ? ' is-near' : ''}`}
                data-effect={isActive ? w.effect : undefined}
                style={{
                  width: w.isStroke ? 'clamp(420px, 80vw, 1320px)' : undefined,
                  transform: `translate3d(${w.x}px, ${w.y}px, ${w.z}px) translate(-50%, -50%) rotateZ(${w.rotZ}deg) rotateY(${w.rotY}deg)`,
                  pointerEvents: usePressure ? 'auto' : 'none',
                  '--accent': w.color,
                } as React.CSSProperties}
              >
                {w.isStroke && isActive ? (
                  <StrokeText key={`st-${idx}-${activeIndex}`} text={w.text} strokeColor={w.color} wipeFrom={w.wipeFrom} durationMs={w.duration} />
                ) : useNeon ? (
                  <span className="kl3d-word-text">
                    <NeonText
                      text={w.text}
                      colors={[w.color, '#ffffff', '#38bdf8']}
                      tubes={idx % 2 === 0 ? 'outline' : 'single'}
                      glow={Math.max(0.4, cfg.glowIntensity / 100)}
                      flicker={0.28}
                      intro
                    />
                  </span>
                ) : useGradientFlow || useGradientConic ? (
                  <span className="kl3d-word-text">
                    <GradientText
                      colors={[w.color, '#FF9FFC', '#38bdf8', '#B497CF']}
                      variant={useGradientConic ? 'conic' : 'flow'}
                      animationSpeed={useGradientConic ? 4.5 : 5.2}
                      glow={Math.min(0.65, 0.35 * (cfg.glowIntensity / 100))}
                    >
                      {w.text}
                    </GradientText>
                  </span>
                ) : usePressure ? (
                  <span className="kl3d-word-text">
                    <TextPressure
                      text={w.text}
                      textColor="#ffffff"
                      strokeColor={w.color}
                      stroke={cfg.glowIntensity > 20}
                      width
                      weight
                      italic
                      idle="wave"
                    />
                  </span>
                ) : useFuzzy ? (
                  <FuzzyText
                    fontSize={120}
                    color="#ffffff"
                    accentColor={w.color}
                    colorSplit={0.62}
                    sliceSize={3}
                    baseIntensity={0.2}
                    fps={24}
                  >
                    {w.text}
                  </FuzzyText>
                ) : (
                  <span
                    className={`kl3d-word-text${isActive ? ` kl3d-fx-${w.effect}` : ''}`}
                    style={{
                      color: isActive ? undefined : w.isNeon ? w.color : '#ffffff',
                      textShadow: isActive
                        ? undefined
                        : wordShadowGlow > 0.05
                          ? `0 0 ${Math.round(18 * wordShadowGlow)}px ${w.color}99`
                          : 'none',
                    }}
                  >
                    {w.text}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Upgraded Liquid-Glass Bottom Player Dock */}
      <footer
        className={`kl3d-dock${cinemaMode ? ' is-hidden' : ''}${isPlaying ? ' is-playing' : ''}`}
        style={{ '--vt-accent': activeAccent } as React.CSSProperties}
      >
        {/* Always-Visible Glowing Interactive Scrub Bar */}
        <div className="kl3d-scrub-row">
          <span ref={elapsedRef} className="kl3d-time is-right">
            {isControlled ? formatTime(initialLiveSec) : `${activeIndex + 1}`}
          </span>
          <div className="kl3d-scrub-track-wrap">
            <div className="kl3d-scrub-track">
              <div
                ref={scrubFillRef}
                className="kl3d-scrub-fill"
                style={{
                  width: `${progressPct}%`,
                  background: `linear-gradient(90deg, ${activeAccent}, #ffffff)`,
                  boxShadow: `0 0 14px ${activeAccent}`,
                }}
              />
            </div>
            <input
              ref={scrubInputRef}
              type="range"
              min={0}
              max={100}
              step={0.1}
              defaultValue={progressPct}
              onPointerDown={() => { isScrubbingRef.current = true; }}
              onPointerUp={() => { isScrubbingRef.current = false; }}
              onPointerCancel={() => { isScrubbingRef.current = false; }}
              onChange={handleScrub}
              aria-label="Seek track"
              className="kl3d-range"
            />
          </div>
          <span className="kl3d-time">
            {isControlled && externalDuration && externalDuration > 0 ? formatTime(externalDuration) : `${words.length}`}
          </span>
        </div>

        {/* 3-Zone Controls Row: Mini Track | Transport | Utility */}
        <div className="kl3d-transport">
          <div className="kl3d-dock-meta">
            {artworkUrl ? (
              <img src={artworkUrl} alt="" className="kl3d-dock-art" />
            ) : (
              <div
                className="kl3d-dock-art kl3d-dock-eq"
                style={{ background: `linear-gradient(135deg, ${activeAccent}66, rgba(255,255,255,0.08))` }}
                aria-hidden="true"
              >
                {[0, 0.22, 0.44].map((delay, idx) => (
                  <span
                    key={idx}
                    style={{
                      animation: isPlaying ? `kl3d-eqBar 0.85s ease-in-out ${delay}s infinite` : 'none',
                      transform: isPlaying ? undefined : 'scaleY(0.35)',
                    }}
                  />
                ))}
              </div>
            )}
            <div className="kl3d-dock-copy">
              <div className="kl3d-dock-title">{title || 'Now Playing'}</div>
              <div className="kl3d-dock-artist">
                {artist || 'ValoTune'}
                {sourceLabel && (
                  <>
                    {' · '}
                    {sourceUrl ? (
                      <a href={sourceUrl} target="_blank" rel="noreferrer" style={{ color: 'inherit', textDecoration: 'underline', opacity: 0.85 }}>
                        {sourceLabel}
                      </a>
                    ) : (
                      <span style={{ opacity: 0.78 }}>{sourceLabel}</span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="kl3d-transport-center">
            <button
              type="button"
              onClick={() => (onPrevTrack ? onPrevTrack() : jumpToWord((activeIndex - 1 + words.length) % words.length))}
              className="kl3d-transport-btn"
              title="Previous"
              aria-label="Previous"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
              </svg>
            </button>

            <button
              type="button"
              onClick={handleTogglePlay}
              className={`kl3d-play-btn${isPlaying ? ' is-playing' : ''}`}
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="6" y="5" width="4" height="14" rx="1.2" />
                  <rect x="14" y="5" width="4" height="14" rx="1.2" />
                </svg>
              ) : (
                <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5.14v14l11-7-11-7z" />
                </svg>
              )}
            </button>

            <button
              type="button"
              onClick={() => (onNextTrack ? onNextTrack() : jumpToWord((activeIndex + 1) % words.length))}
              className="kl3d-transport-btn"
              title="Next"
              aria-label="Next"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
              </svg>
            </button>
          </div>

          <div className="kl3d-dock-utils">
            <button
              type="button"
              onClick={() => (isControlled && onSeek ? onSeek(0) : jumpToWord(0))}
              className="kl3d-transport-btn is-small"
              title="Restart track"
              aria-label="Restart track"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M3 3v5h5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {onVolumeChange && (
              <div className="kl3d-dock-vol">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="kl3d-transport-btn is-small"
                  title={volume === 0 ? 'Unmute' : 'Mute'}
                  aria-label={volume === 0 ? 'Unmute' : 'Mute'}
                >
                  {volume === 0 ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                      <path d="M11 5L6 9H2v6h4l5 4V5z" strokeLinejoin="round" />
                      <path d="M23 9l-6 6M17 9l6 6" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                      <path d="M11 5L6 9H2v6h4l5 4V5z" strokeLinejoin="round" />
                      <path d="M15.5 8.5a5 5 0 0 1 0 7" strokeLinecap="round" />
                    </svg>
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  aria-label="Volume"
                  className="kl3d-vol-range"
                  style={{ '--vol-pct': `${Math.max(0, Math.min(100, volume))}%` } as React.CSSProperties}
                />
              </div>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};

export default KineticLyrics3D;
