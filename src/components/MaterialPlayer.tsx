import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  ArrowDown02Icon,
  ArrowLeft02Icon,
  ArrowRight02Icon,
  ArrowUp02Icon,
  NextIcon,
  PreviousIcon,
  VolumeMinusIcon,
  VolumeUpIcon,
} from '@hugeicons/core-free-icons';
import Magnet from './Magnet';
import SlingButton, { type SlingAimState, type SlingDirection, type SlingSendPayload } from './SlingButton';
import { stepSlingVolume } from './slingMath';
import { formatMaterialTime, type MaterialArtType, type MaterialPalette } from './materialPalette';
import {
  buildPosterCandidates,
  markPosterFailed,
  markPosterLoaded,
  resolvePosterUrl,
  setCachedPosterUrl,
  songPosterKey,
} from '../utils/posterCache';
import './MaterialPlayer.css';

/* ── Inline Lucide-style icons (zero extra dependencies) ── */
const iconProps = (size = 20) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
});

const PlayIcon = () => (
  <svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ marginLeft: 3 }}>
    <polygon points="6 4 20 12 6 20 6 4" />
  </svg>
);
const PauseIcon = () => (
  <svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="4" width="4.5" height="16" rx="1.2" />
    <rect x="13.5" y="4" width="4.5" height="16" rx="1.2" />
  </svg>
);
const SkipBackIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polygon points="19 20 9 12 19 4 19 20" />
    <line x1="5" y1="19" x2="5" y2="5" strokeWidth="2.4" />
  </svg>
);
const SkipForwardIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polygon points="5 4 15 12 5 20 5 4" />
    <line x1="19" y1="5" x2="19" y2="19" strokeWidth="2.4" />
  </svg>
);
const ShuffleIcon = () => (
  <svg {...iconProps(20)}>
    <polyline points="16 3 21 3 21 8" />
    <line x1="4" y1="20" x2="21" y2="3" />
    <polyline points="21 16 21 21 16 21" />
    <line x1="15" y1="15" x2="21" y2="21" />
    <line x1="4" y1="4" x2="9" y2="9" />
  </svg>
);
const HeartIcon = ({ filled }: { filled: boolean }) => (
  <svg {...iconProps(20)} fill={filled ? 'currentColor' : 'none'}>
    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
  </svg>
);
const ListPlusIcon = () => (
  <svg {...iconProps(20)}>
    <path d="M11 12H3" />
    <path d="M16 6H3" />
    <path d="M16 18H3" />
    <path d="M18 9v6" />
    <path d="M21 12h-6" />
  </svg>
);
const ListCheckIcon = () => (
  <svg {...iconProps(20)}>
    <path d="M11 18H3" />
    <path d="m15 18 2 2 4-4" />
    <path d="M16 12H3" />
    <path d="M16 6H3" />
  </svg>
);
const ShareIcon = () => (
  <svg {...iconProps(20)}>
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
  </svg>
);
const Volume2Icon = () => (
  <svg {...iconProps(20)}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
  </svg>
);
const Volume1Icon = () => (
  <svg {...iconProps(20)}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
  </svg>
);
const VolumeXIcon = () => (
  <svg {...iconProps(20)}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <line x1="22" y1="9" x2="16" y2="15" />
    <line x1="16" y1="9" x2="22" y2="15" />
  </svg>
);
const CheckIcon = () => (
  <svg {...iconProps(16)} strokeWidth={2.5}>
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

/* ── Material 3 Radial Ripple Button ── */
type Ripple = { id: number; x: number; y: number; size: number };

function M3RippleButton({
  children,
  onClick,
  className = '',
  style,
  rippleColor = 'currentColor',
  ariaLabel,
  ariaPressed,
  title,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
  rippleColor?: string;
  ariaLabel: string;
  ariaPressed?: boolean;
  title?: string;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerUp?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerLeave?: (e: React.PointerEvent<HTMLButtonElement>) => void;
}) {
  const [ripples, setRipples] = useState<Ripple[]>([]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2.2;
    const x = e.clientX - rect.left - size / 2;
    const y = e.clientY - rect.top - size / 2;
    const id = Date.now() + Math.random();
    setRipples((prev) => [...prev, { id, x, y, size }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 520);
    onPointerDown?.(e);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={handlePointerDown}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerLeave}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      title={title}
      className={`m3p-rbtn ${className}`}
      style={style}
    >
      {ripples.map((r) => (
        <span
          key={r.id}
          className="m3p-ripple"
          style={{
            left: r.x,
            top: r.y,
            width: r.size,
            height: r.size,
            backgroundColor: rippleColor,
          }}
        />
      ))}
      <span className="m3p-rbtn-inner">{children}</span>
    </button>
  );
}

/* ── Procedural SVG Fallback Artwork inside M3 Super-Squircle ── */
function ProceduralArt({ artType, colors }: { artType: MaterialArtType; colors: MaterialPalette }) {
  switch (artType) {
    case 'plum-orbit':
      return (
        <g>
          <rect width="400" height="400" fill={colors.primaryContainer} />
          <circle cx="315" cy="92" r="148" fill={colors.primary} opacity="0.86" />
          <circle cx="105" cy="312" r="158" fill={colors.tertiary} opacity="0.68" />
          <ellipse cx="200" cy="200" rx="152" ry="60" transform="rotate(-28 200 200)" fill="none" stroke={colors.onPrimaryContainer} strokeWidth="12" opacity="0.72" />
          <circle cx="200" cy="200" r="56" fill={colors.card} />
          <circle cx="200" cy="200" r="24" fill={colors.primary} />
          <circle cx="305" cy="140" r="13" fill={colors.onPrimaryContainer} />
        </g>
      );
    case 'terracotta-dunes':
      return (
        <g>
          <rect width="400" height="400" fill={colors.primaryContainer} />
          <circle cx="268" cy="122" r="72" fill={colors.tertiary} opacity="0.85" />
          <path d="M -20,250 Q 110,150 230,235 T 430,210 L 430,420 L -20,420 Z" fill={colors.primary} opacity="0.9" />
          <path d="M -20,312 Q 140,248 270,318 T 430,295 L 430,420 L -20,420 Z" fill={colors.card} opacity="0.72" />
          <circle cx="92" cy="96" r="26" fill={colors.onPrimaryContainer} opacity="0.82" />
        </g>
      );
    case 'sage-botanical':
      return (
        <g>
          <rect width="400" height="400" fill={colors.primaryContainer} />
          <path d="M 200,382 C 88,320 55,188 135,95 C 215,175 235,280 200,382 Z" fill={colors.primary} opacity="0.88" />
          <path d="M 200,382 C 312,320 345,188 265,95 C 185,175 165,280 200,382 Z" fill={colors.tertiary} opacity="0.72" />
          <circle cx="200" cy="112" r="46" fill={colors.card} opacity="0.92" />
          <circle cx="200" cy="112" r="20" fill={colors.primary} />
          <path d="M 200,158 L 200,375" stroke={colors.onPrimaryContainer} strokeWidth="6" strokeLinecap="round" opacity="0.65" />
        </g>
      );
    case 'cobalt-prism':
      return (
        <g>
          <rect width="400" height="400" fill={colors.primaryContainer} />
          <rect x="44" y="44" width="172" height="172" rx="48" fill={colors.primary} opacity="0.88" />
          <rect x="184" y="184" width="172" height="172" rx="48" fill={colors.tertiary} opacity="0.82" />
          <circle cx="200" cy="200" r="86" fill={colors.card} opacity="0.94" />
          <polygon points="200,136 256,234 144,234" fill={colors.primary} />
          <circle cx="102" cy="300" r="28" fill={colors.onPrimaryContainer} opacity="0.65" />
        </g>
      );
    case 'amber-sun':
      return (
        <g>
          <rect width="400" height="400" fill={colors.primaryContainer} />
          <circle cx="200" cy="200" r="144" fill={colors.primary} opacity="0.25" />
          <circle cx="200" cy="200" r="102" fill={colors.primary} opacity="0.58" />
          <circle cx="200" cy="200" r="62" fill={colors.primary} />
          <path d="M 42,282 L 358,282" stroke={colors.onPrimaryContainer} strokeWidth="10" strokeLinecap="round" opacity="0.72" />
          <path d="M 88,318 L 312,318" stroke={colors.tertiary} strokeWidth="10" strokeLinecap="round" opacity="0.82" />
          <circle cx="200" cy="200" r="22" fill={colors.card} />
        </g>
      );
    case 'rose-bloom':
    default:
      return (
        <g>
          <rect width="400" height="400" fill={colors.primaryContainer} />
          <circle cx="148" cy="148" r="96" fill={colors.primary} opacity="0.78" />
          <circle cx="256" cy="154" r="92" fill={colors.tertiary} opacity="0.68" />
          <circle cx="200" cy="256" r="98" fill={colors.primary} opacity="0.92" />
          <circle cx="200" cy="200" r="46" fill={colors.card} />
          <circle cx="200" cy="200" r="18" fill={colors.onPrimaryContainer} />
        </g>
      );
  }
}

function ActionBurst({ triggerKey, color = 'var(--m3-primary)', count = 8 }: { triggerKey: number; color?: string; count?: number }) {
  const dots = useMemo(() => {
    if (!triggerKey) return [];
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const dist = 20 + Math.random() * 14;
      const size = 3 + Math.random() * 2.5;
      return {
        id: `${triggerKey}-${i}`,
        tx: Math.cos(angle) * dist,
        ty: Math.sin(angle) * dist,
        size,
      };
    });
  }, [triggerKey, count]);

  if (!dots.length) return null;
  return (
    <span className="m3p-action-burst" aria-hidden="true">
      {dots.map((d) => (
        <span
          key={d.id}
          className="m3p-action-spark"
          style={
            {
              width: d.size,
              height: d.size,
              backgroundColor: color,
              '--spark-x': `${d.tx.toFixed(1)}px`,
              '--spark-y': `${d.ty.toFixed(1)}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}

const ART_MOTES = [
  { x: '12%', y: '18%', size: 4, dur: '6.2s', delay: '0s', dx: '12px', dy: '-18px' },
  { x: '88%', y: '22%', size: 3.5, dur: '5.4s', delay: '0.8s', dx: '-10px', dy: '-16px' },
  { x: '8%', y: '72%', size: 3, dur: '7.1s', delay: '1.4s', dx: '10px', dy: '-20px' },
  { x: '92%', y: '76%', size: 4.5, dur: '6.6s', delay: '0.4s', dx: '-14px', dy: '-18px' },
  { x: '26%', y: '6%', size: 3, dur: '5.8s', delay: '1.9s', dx: '6px', dy: '-14px' },
  { x: '76%', y: '92%', size: 3.5, dur: '6.4s', delay: '1.1s', dx: '-8px', dy: '-16px' },
];

function ExpressiveAlbumArt({
  trackKey,
  title,
  artist,
  artworkUrl,
  alt,
  colors,
  isPlaying,
}: {
  trackKey: string;
  title?: string;
  artist?: string;
  artworkUrl?: string;
  alt: string;
  colors: MaterialPalette;
  isPlaying: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `m3p-squircle-${uid}`;
  const [resolvedUrl, setResolvedUrl] = useState('');
  const [candIdx, setCandIdx] = useState(0);

  const candidates = useMemo(
    () =>
      buildPosterCandidates({
        src: resolvedUrl || artworkUrl,
        videoId: trackKey,
        artistName: artist,
        size: 800,
      }),
    [resolvedUrl, artworkUrl, trackKey, artist]
  );

  const activeUrl = candidates[candIdx] || '';

  useEffect(() => {
    setResolvedUrl('');
    setCandIdx(0);
  }, [artworkUrl, trackKey]);

  useEffect(() => {
    if (artworkUrl || resolvedUrl || !trackKey) return;
    const ctrl = new AbortController();
    resolvePosterUrl({ videoId: trackKey, title, artist, kind: 'song', signal: ctrl.signal })
      .then((url) => {
        if (!ctrl.signal.aborted && url) {
          setCandIdx(0);
          setResolvedUrl(url);
        }
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [artworkUrl, resolvedUrl, trackKey, title, artist]);

  const showRealImage = Boolean(activeUrl);

  return (
    <div key={trackKey} className={`m3p-art-outer${isPlaying ? ' is-playing' : ''}`}>
      <div className="m3p-art-glow" aria-hidden="true" />
      <div className="m3p-art-motes" aria-hidden="true">
        {ART_MOTES.map((m, i) => (
          <span
            key={i}
            className="m3p-art-mote"
            style={
              {
                left: m.x,
                top: m.y,
                width: m.size,
                height: m.size,
                animationDuration: m.dur,
                animationDelay: m.delay,
                '--mote-x': m.dx,
                '--mote-y': m.dy,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <div className="m3p-art-scale" style={{ transform: isPlaying ? 'scale(1)' : 'scale(0.93)' }}>
        <svg viewBox="0 0 400 400" className={`m3p-art-svg${isPlaying ? ' is-playing' : ''}`} role="img" aria-label={alt}>
          <defs>
            <clipPath id={clipId} clipPathUnits="objectBoundingBox">
              <path d="M 0.5,0.015 C 0.86,0.015 0.985,0.14 0.985,0.5 C 0.985,0.86 0.86,0.985 0.5,0.985 C 0.14,0.985 0.015,0.86 0.015,0.5 C 0.015,0.14 0.14,0.015 0.5,0.015 Z" />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            {showRealImage ? (
              <image
                href={activeUrl}
                x="0"
                y="0"
                width="400"
                height="400"
                preserveAspectRatio="xMidYMid slice"
                onLoad={() => {
                  markPosterLoaded(activeUrl);
                  if (trackKey) setCachedPosterUrl(songPosterKey(trackKey), activeUrl);
                }}
                onError={() => {
                  markPosterFailed(activeUrl);
                  setCandIdx((i) => i + 1);
                }}
              />
            ) : (
              <ProceduralArt artType={colors.artType} colors={colors} />
            )}
          </g>
        </svg>
      </div>
    </div>
  );
}

/* ── Particle-Powered Animated Wavy Progress Scrubber ── */
interface SliderSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
}

function WavyProgressScrubber({
  currentTime,
  getTime,
  duration,
  isPlaying,
  onSeek,
  colors,
}: {
  currentTime: number;
  getTime?: () => number;
  duration: number;
  isPlaying: boolean;
  onSeek: (sec: number) => void;
  colors: MaterialPalette;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const activePathRef = useRef<SVGPathElement>(null);
  const glowPathRef = useRef<SVGPathElement>(null);
  const inactiveLineRef = useRef<SVGLineElement>(null);
  const thumbAnchorRef = useRef<HTMLDivElement>(null);
  const elapsedRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const isDraggingRef = useRef(false);
  const dragProgressRef = useRef<number | null>(null);
  const currentTimeRef = useRef(currentTime);
  const getTimeRef = useRef(getTime);
  const durationRef = useRef(duration);
  const isPlayingRef = useRef(isPlaying);
  const colorRef = useRef(colors.primary);
  const sparksRef = useRef<SliderSpark[]>([]);

  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [ariaTime, setAriaTime] = useState(Math.floor(currentTime));

  useEffect(() => { currentTimeRef.current = currentTime; }, [currentTime]);
  useEffect(() => { getTimeRef.current = getTime; }, [getTime]);
  useEffect(() => { durationRef.current = duration; }, [duration]);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { colorRef.current = colors.primary; }, [colors.primary]);

  useEffect(() => {
    let frameId = 0;
    let lastTime = performance.now();
    let phase = 0;
    let amplitude = isPlayingRef.current ? 4.8 : 0;
    let lastAriaSec = -1;
    let emitAcc = 0;

    const width = 400;
    const centerY = 12;
    const thumbGap = 9;
    const step = 3;
    const freq = 0.22;
    const reduceMotion = () =>
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      document.querySelector('.app')?.getAttribute('data-reduce-motion') === 'true';

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const reduced = reduceMotion();
      const playing = isPlayingRef.current;
      const dragging = isDraggingRef.current;
      const targetAmp = !reduced && (playing || dragging) ? (dragging ? 6.2 : 4.8) : 0;
      const diff = targetAmp - amplitude;
      amplitude = Math.abs(diff) < 0.05 ? targetAmp : amplitude + diff * Math.min(1, dt * 8);
      if (playing || dragging) phase = (phase + dt * (dragging ? 7.2 : 5.2)) % (Math.PI * 2);

      const dur = durationRef.current;
      const liveTime = getTimeRef.current ? getTimeRef.current() : currentTimeRef.current;
      const ratio =
        dragProgressRef.current !== null
          ? dragProgressRef.current
          : dur > 0
            ? liveTime / dur
            : 0;
      const clamped = Math.max(0, Math.min(1, ratio));
      const activeX = clamped * width;
      const displaySec = dragProgressRef.current !== null ? clamped * dur : liveTime;

      const buildWave = (endX: number) => {
        let d = `M 0 ${(centerY + Math.sin(phase) * amplitude).toFixed(2)}`;
        for (let x = step; x <= endX; x += step) {
          const harmonic = Math.sin(x * freq + phase) * 0.8 + Math.sin(x * 0.41 - phase * 1.4) * 0.2;
          d += ` L ${x.toFixed(1)} ${(centerY + harmonic * amplitude).toFixed(2)}`;
        }
        const endHarmonic = Math.sin(endX * freq + phase) * 0.8 + Math.sin(endX * 0.41 - phase * 1.4) * 0.2;
        d += ` L ${endX.toFixed(1)} ${(centerY + endHarmonic * amplitude).toFixed(2)}`;
        return d;
      };

      const endX = Math.max(0, activeX - thumbGap);
      if (endX <= 1) {
        activePathRef.current?.setAttribute('d', '');
        glowPathRef.current?.setAttribute('d', '');
      } else {
        const d = buildWave(endX);
        activePathRef.current?.setAttribute('d', d);
        glowPathRef.current?.setAttribute('d', d);
      }

      if (inactiveLineRef.current) {
        if (activeX + thumbGap < width) {
          inactiveLineRef.current.setAttribute('x1', String(Math.min(width, activeX + thumbGap)));
          inactiveLineRef.current.style.opacity = '1';
        } else {
          inactiveLineRef.current.style.opacity = '0';
        }
      }

      if (thumbAnchorRef.current) {
        thumbAnchorRef.current.style.left = `${(clamped * 100).toFixed(3)}%`;
      }

      if (elapsedRef.current) {
        elapsedRef.current.textContent = formatMaterialTime(displaySec);
      }

      // Render lightweight spark particles riding the scrubber thumb
      const canvas = canvasRef.current;
      if (canvas) {
        const cw = canvas.width;
        const ch = canvas.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, cw, ch);
          if (!reduced && (playing || dragging || sparksRef.current.length)) {
            const thumbPx = clamped * cw;
            const cy = ch / 2;
            const rate = dragging ? 56 : playing ? 16 : 0;
            emitAcc += dt * rate;
            while (emitAcc >= 1) {
              emitAcc -= 1;
              if (sparksRef.current.length < 44) {
                const spreadAngle = -Math.PI / 2 + (Math.random() * 2 - 1) * (dragging ? 1.45 : 1.15);
                const spd = dragging ? 28 + Math.random() * 44 : 14 + Math.random() * 22;
                sparksRef.current.push({
                  x: thumbPx + (Math.random() - 0.5) * 4,
                  y: cy + (Math.random() - 0.5) * 8,
                  vx: Math.cos(spreadAngle) * spd - (playing ? 12 : 0),
                  vy: Math.sin(spreadAngle) * spd,
                  life: 0,
                  maxLife: dragging ? 0.36 + Math.random() * 0.28 : 0.45 + Math.random() * 0.35,
                  r: dragging ? 1.8 + Math.random() * 2.2 : 1.3 + Math.random() * 1.5,
                });
              }
            }

            ctx.fillStyle = colorRef.current;
            const alive: SliderSpark[] = [];
            for (const sp of sparksRef.current) {
              sp.life += dt;
              if (sp.life >= sp.maxLife) continue;
              sp.x += sp.vx * dt;
              sp.y += sp.vy * dt;
              sp.vy += 26 * dt;
              const alpha = Math.max(0, 1 - sp.life / sp.maxLife);
              ctx.globalAlpha = alpha * (dragging ? 0.95 : 0.72);
              ctx.beginPath();
              ctx.arc(sp.x, sp.y, sp.r * (0.45 + 0.55 * alpha), 0, Math.PI * 2);
              ctx.fill();
              alive.push(sp);
            }
            ctx.globalAlpha = 1;
            sparksRef.current = alive;
          } else {
            sparksRef.current = [];
          }
        }
      }

      const floored = Math.floor(displaySec);
      if (floored !== lastAriaSec) {
        lastAriaSec = floored;
        setAriaTime(floored);
      }

      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, []);

  const getRatio = useCallback((clientX: number) => {
    if (!trackRef.current) return 0;
    const rect = trackRef.current.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  const spawnSeekBurst = useCallback((ratio: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const thumbPx = ratio * canvas.width;
    const cy = canvas.height / 2;
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 28 + Math.random() * 40;
      sparksRef.current.push({
        x: thumbPx,
        y: cy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.22,
        r: 1.9 + Math.random() * 1.8,
      });
    }
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const ratio = getRatio(e.clientX);
    isDraggingRef.current = true;
    dragProgressRef.current = ratio;
    setIsDragging(true);
    spawnSeekBurst(ratio);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    dragProgressRef.current = getRatio(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const ratio = getRatio(e.clientX);
    isDraggingRef.current = false;
    dragProgressRef.current = null;
    setIsDragging(false);
    spawnSeekBurst(ratio);
    if (duration > 0) onSeek(ratio * duration);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!duration) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const next = Math.min(duration, currentTime + 5);
      spawnSeekBurst(next / duration);
      onSeek(next);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      const next = Math.max(0, currentTime - 5);
      spawnSeekBurst(next / duration);
      onSeek(next);
    }
  };

  const initialPct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

  return (
    <div className={`m3p-scrubber${isPlaying ? ' is-playing' : ''}${isDragging ? ' is-dragging' : ''}`}>
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        role="slider"
        aria-label="Track progress"
        aria-valuemin={0}
        aria-valuemax={Math.max(1, Math.floor(duration))}
        aria-valuenow={ariaTime}
        tabIndex={0}
        className="m3p-scrubber-hit"
      >
        <canvas ref={canvasRef} width={360} height={64} className="m3p-scrubber-particles" aria-hidden="true" />
        <svg viewBox="0 0 400 24" preserveAspectRatio="none" className="m3p-scrubber-svg">
          <line
            ref={inactiveLineRef}
            x1="9"
            y1="12"
            x2="400"
            y2="12"
            stroke={colors.outlineVariant}
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <path
            ref={glowPathRef}
            fill="none"
            stroke={colors.primary}
            strokeOpacity="0.28"
            strokeWidth="10"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="m3p-scrubber-glow"
          />
          <path
            ref={activePathRef}
            fill="none"
            stroke={colors.primary}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <div ref={thumbAnchorRef} className="m3p-thumb-anchor" style={{ left: `${initialPct}%` }}>
          <span className="m3p-thumb-halo" aria-hidden="true" />
          <div
            className="m3p-thumb-pill"
            style={{
              width: isDragging ? '7.5px' : isHovered ? '6px' : '5px',
              height: isDragging ? '29px' : isHovered ? '24px' : '20px',
            }}
          />
        </div>
      </div>

      <div className="m3p-times">
        <span ref={elapsedRef}>{formatMaterialTime(currentTime)}</span>
        <span>{formatMaterialTime(duration)}</span>
      </div>
    </div>
  );
}

/* ── Thick Pill Expressive Volume Slider ── */
function ExpressiveVolumeSlider({
  volume,
  isMuted,
  onChange,
  onToggleMute,
  colors,
}: {
  volume: number;
  isMuted: boolean;
  onChange: (value: number) => void;
  onToggleMute: () => void;
  colors: MaterialPalette;
}) {
  const sliderRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const effectiveVolume = isMuted ? 0 : Math.max(0, Math.min(100, Math.round(volume)));

  const updateFromClientX = useCallback(
    (clientX: number) => {
      if (!sliderRef.current) return;
      const rect = sliderRef.current.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onChange(Math.round(ratio * 100));
    },
    [onChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    updateFromClientX(e.clientX);
    setIsDragging(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      onChange(Math.min(100, effectiveVolume + 5));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      onChange(Math.max(0, effectiveVolume - 5));
    }
  };

  return (
    <div className="m3p-vol-bar">
      <M3RippleButton
        onClick={onToggleMute}
        ariaLabel={effectiveVolume === 0 ? 'Unmute' : 'Mute'}
        className="m3p-vol-btn m3p-spring"
        style={{ color: effectiveVolume === 0 ? colors.onSurfaceVariant : colors.primary }}
      >
        {effectiveVolume === 0 ? (
          <VolumeXIcon />
        ) : effectiveVolume < 50 ? (
          <Volume1Icon />
        ) : (
          <Volume2Icon />
        )}
      </M3RippleButton>

      <div
        ref={sliderRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        role="slider"
        aria-label="Volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={effectiveVolume}
        tabIndex={0}
        className="m3p-vol-track-hit"
      >
        <div className="m3p-vol-track">
          <div
            className="m3p-vol-fill"
            style={{
              width: `${effectiveVolume}%`,
              minWidth: effectiveVolume > 0 ? '4px' : '0px',
            }}
          />
          <div className="m3p-vol-rest">
            {effectiveVolume < 96 && (
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  right: 5,
                  top: '50%',
                  width: 4,
                  height: 4,
                  borderRadius: '50%',
                  background: colors.primary,
                  transform: 'translateY(-50%)',
                }}
              />
            )}
          </div>
        </div>

        <div className="m3p-thumb-anchor" style={{ left: `${effectiveVolume}%` }}>
          <div
            className="m3p-thumb-pill"
            style={{
              width: isDragging ? '7px' : isHovered ? '6px' : '4.5px',
              height: isDragging ? '26px' : isHovered ? '22px' : '18px',
            }}
          />
        </div>
      </div>

      <span className="m3p-vol-pct">{effectiveVolume}%</span>
    </div>
  );
}

/* ── Main Exported Material 3 Expressive Player Card ── */
export interface MaterialPlayerProps {
  videoId: string;
  title: string;
  artist: string;
  artworkUrl?: string;
  palette: MaterialPalette;
  isPlaying: boolean;
  currentTime: number;
  getTime?: () => number;
  duration: number;
  volume: number;
  isLiked: boolean;
  isInPlaylist: boolean;
  isShuffled: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleLike: () => void;
  onOpenPlaylist: () => void;
  onToggleShuffle: () => void;
  onOpenArtist?: () => void;
  controlMode?: 'sling' | 'material';
}

export default function MaterialPlayer({
  videoId,
  title,
  artist,
  artworkUrl,
  palette,
  isPlaying,
  currentTime,
  getTime,
  duration,
  volume,
  isLiked,
  isInPlaylist,
  isShuffled,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleLike,
  onOpenPlaylist,
  onToggleShuffle,
  onOpenArtist,
  controlMode = 'sling',
}: MaterialPlayerProps) {
  const [playPressed, setPlayPressed] = useState(false);
  const [prevNudge, setPrevNudge] = useState(false);
  const [nextNudge, setNextNudge] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const [shufflePop, setShufflePop] = useState(0);
  const [likePop, setLikePop] = useState(0);
  const [playlistPop, setPlaylistPop] = useState(0);
  const [sharePop, setSharePop] = useState(0);
  const [cuePop, setCuePop] = useState<{ dir: SlingDirection; seq: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [slingAim, setSlingAim] = useState<SlingAimState | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);
  const cuePopTimerRef = useRef<number | undefined>(undefined);
  const lastAudibleRef = useRef(volume > 0 ? volume : 70);

  useEffect(() => {
    if (volume > 0) lastAudibleRef.current = volume;
  }, [volume]);

  useEffect(() => {
    return () => {
      window.clearTimeout(toastTimerRef.current);
      window.clearTimeout(cuePopTimerRef.current);
    };
  }, []);

  const showToast = useCallback((message: string) => {
    window.clearTimeout(toastTimerRef.current);
    setToast(message);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  const triggerCuePop = useCallback((dir: SlingDirection) => {
    if (dir === 'none') return;
    window.clearTimeout(cuePopTimerRef.current);
    setCuePop({ dir, seq: Date.now() + Math.random() });
    cuePopTimerRef.current = window.setTimeout(() => setCuePop(null), 480);
  }, []);

  const handlePrev = () => {
    setPrevNudge(true);
    window.setTimeout(() => setPrevNudge(false), 260);
    onPrev();
  };

  const handleNext = () => {
    setNextNudge(true);
    window.setTimeout(() => setNextNudge(false), 260);
    onNext();
  };

  const handleLike = () => {
    const willLike = !isLiked;
    onToggleLike();
    if (willLike) {
      setHeartBurst(true);
      setLikePop((n) => n + 1);
      window.setTimeout(() => setHeartBurst(false), 520);
    }
  };

  const handleShuffle = () => {
    setShufflePop((n) => n + 1);
    onToggleShuffle();
    showToast(!isShuffled ? 'Shuffle on' : 'Shuffle off');
  };

  const handlePlaylist = () => {
    setPlaylistPop((n) => n + 1);
    onOpenPlaylist();
  };

  const handleShare = () => {
    setSharePop((n) => n + 1);
    const shareUrl = videoId ? `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}` : '';
    const shareText = shareUrl ? `${title} — ${artist}\n${shareUrl}` : `${title} — ${artist}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareText).catch(() => {});
    }
    showToast('Track link copied');
  };

  const handleToggleMute = () => {
    if (volume > 0) {
      lastAudibleRef.current = volume;
      onVolumeChange(0);
    } else {
      onVolumeChange(lastAudibleRef.current || 70);
    }
  };

  const handleSlingSend = useCallback(
    (payload: SlingSendPayload) => {
      if (payload.kind === 'tap') {
        onTogglePlay();
        return;
      }
      triggerCuePop(payload.direction);
      if (payload.direction === 'left') {
        onPrev();
        showToast('Previous track');
      } else if (payload.direction === 'right') {
        onNext();
        showToast('Next track');
      } else if (payload.direction === 'up') {
        const nextVol = stepSlingVolume(volume, 'up');
        onVolumeChange(nextVol);
        showToast(`Volume ${nextVol}%`);
      } else if (payload.direction === 'down') {
        const nextVol = stepSlingVolume(volume, 'down');
        onVolumeChange(nextVol);
        showToast(`Volume ${nextVol}%`);
      }
    },
    [onNext, onPrev, onTogglePlay, onVolumeChange, showToast, triggerCuePop, volume]
  );

  const slingAimDir = slingAim && slingAim.direction !== 'none' ? slingAim.direction : null;
  const slingArmed = Boolean(slingAim?.armed);

  const slingPadIcon = (() => {
    if (slingAimDir === 'left') return <HugeiconsIcon icon={ArrowLeft02Icon} size={30} strokeWidth={2.3} />;
    if (slingAimDir === 'right') return <HugeiconsIcon icon={ArrowRight02Icon} size={30} strokeWidth={2.3} />;
    if (slingAimDir === 'up') return <HugeiconsIcon icon={ArrowUp02Icon} size={30} strokeWidth={2.3} />;
    if (slingAimDir === 'down') return <HugeiconsIcon icon={ArrowDown02Icon} size={30} strokeWidth={2.3} />;
    return isPlaying ? <PauseIcon /> : <PlayIcon />;
  })();

  const playButtonRadius = playPressed
    ? isPlaying
      ? '20px'
      : '32px'
    : isPlaying
      ? '26px'
      : '9999px';
  const playButtonWidth = isPlaying ? '92px' : '78px';

  return (
    <>
      <div
        className="m3p-card"
        data-material-player="true"
        data-palette={palette.id}
        data-has-sling={controlMode === 'sling' ? 'true' : undefined}
      >
        {/* 1. Album Artwork + Title & Artist */}
        <div className="m3p-hero">
          <ExpressiveAlbumArt
            trackKey={videoId}
            title={title}
            artist={artist}
            artworkUrl={artworkUrl}
            alt={title ? `Artwork for ${title}` : 'Track artwork'}
            colors={palette}
            isPlaying={isPlaying}
          />
          <div className="m3p-copy">
            <h1 className="m3p-title">{title || 'Unknown track'}</h1>
            {onOpenArtist && artist ? (
              <button type="button" className="m3p-artist m3p-artist-link" onClick={onOpenArtist}>
                {artist}
              </button>
            ) : (
              <p className="m3p-artist">{artist || 'Unknown artist'}</p>
            )}
          </div>
        </div>

        {/* 2. Expressive Wavy Progress Scrubber */}
        <WavyProgressScrubber
          currentTime={currentTime}
          getTime={getTime}
          duration={duration}
          isPlaying={isPlaying}
          onSeek={onSeek}
          colors={palette}
        />

        {/* 3. Primary Controls: Slingshot (default) or Material transport buttons */}
        {controlMode === 'sling' ? (
          <div className="m3p-sling-section" data-player-controls="sling" data-aiming={slingAimDir ? 'true' : undefined}>
            <div className="m3p-sling-deck" role="group" aria-label="Slingshot playback controls">
              <span
                className={`m3p-sling-cue m3p-sling-cue-up${slingAimDir === 'up' ? ' is-aim' : ''}${slingAimDir === 'up' && slingArmed ? ' is-armed' : ''}${cuePop?.dir === 'up' ? ' is-fired' : ''}`}
                aria-hidden="true"
              >
                <HugeiconsIcon icon={VolumeUpIcon} size={15} strokeWidth={2.2} />
                {cuePop?.dir === 'up' && <ActionBurst triggerKey={cuePop.seq} count={7} />}
              </span>

              <div className="m3p-sling-mid">
                <span
                  className={`m3p-sling-cue m3p-sling-cue-left${slingAimDir === 'left' ? ' is-aim' : ''}${slingAimDir === 'left' && slingArmed ? ' is-armed' : ''}${cuePop?.dir === 'left' ? ' is-fired' : ''}`}
                  aria-hidden="true"
                >
                  <HugeiconsIcon icon={PreviousIcon} size={15} strokeWidth={2.2} />
                  {cuePop?.dir === 'left' && <ActionBurst triggerKey={cuePop.seq} count={7} />}
                </span>

                <SlingButton
                  onSend={handleSlingSend}
                  onAimChange={setSlingAim}
                  padColor="var(--m3-primary)"
                  iconColor="var(--m3-on-primary)"
                  accentColor="var(--m3-primary)"
                  wellColor="var(--m3-surface-container-high)"
                  bandColor="var(--m3-outline)"
                  size={66}
                  strokeWidth={3}
                  armAt={32}
                  maxPull={64}
                  launchSpeed={2400}
                  recoil={0.25}
                  flight={94}
                  particles={22}
                  spread={68}
                  axis="any"
                  tapSends
                  ariaLabel={`${isPlaying ? 'Pause' : 'Play'} — pull left for previous, right for next, up for volume up, down for volume down`}
                >
                  {slingPadIcon}
                </SlingButton>

                <span
                  className={`m3p-sling-cue m3p-sling-cue-right${slingAimDir === 'right' ? ' is-aim' : ''}${slingAimDir === 'right' && slingArmed ? ' is-armed' : ''}${cuePop?.dir === 'right' ? ' is-fired' : ''}`}
                  aria-hidden="true"
                >
                  <HugeiconsIcon icon={NextIcon} size={15} strokeWidth={2.2} />
                  {cuePop?.dir === 'right' && <ActionBurst triggerKey={cuePop.seq} count={7} />}
                </span>
              </div>

              <span
                className={`m3p-sling-cue m3p-sling-cue-down${slingAimDir === 'down' ? ' is-aim' : ''}${slingAimDir === 'down' && slingArmed ? ' is-armed' : ''}${cuePop?.dir === 'down' ? ' is-fired' : ''}`}
                aria-hidden="true"
              >
                <HugeiconsIcon icon={VolumeMinusIcon} size={15} strokeWidth={2.2} />
                {cuePop?.dir === 'down' && <ActionBurst triggerKey={cuePop.seq} count={7} />}
              </span>
            </div>
          </div>
        ) : (
          <div className="m3p-transport" data-player-controls="material">
            <M3RippleButton
              onClick={handlePrev}
              ariaLabel="Previous track"
              className="m3p-skip-btn m3p-spring"
              style={{
                borderRadius: prevNudge ? '18px' : '9999px',
                transform: prevNudge ? 'translateX(-5px) scale(0.94)' : 'translateX(0) scale(1)',
              }}
            >
              <SkipBackIcon />
            </M3RippleButton>

            <Magnet padding={52} magnetStrength={5} maxOffset={8}>
              <M3RippleButton
                onClick={onTogglePlay}
                onPointerDown={() => setPlayPressed(true)}
                onPointerUp={() => setPlayPressed(false)}
                onPointerLeave={() => setPlayPressed(false)}
                ariaLabel={isPlaying ? 'Pause' : 'Play'}
                rippleColor="currentColor"
                className="m3p-play-btn m3p-spring"
                style={{
                  width: playButtonWidth,
                  borderRadius: playButtonRadius,
                  transform: playPressed ? 'scale(0.91)' : 'scale(1)',
                }}
              >
                {isPlaying ? <PauseIcon /> : <PlayIcon />}
              </M3RippleButton>
            </Magnet>

            <M3RippleButton
              onClick={handleNext}
              ariaLabel="Next track"
              className="m3p-skip-btn m3p-spring"
              style={{
                borderRadius: nextNudge ? '18px' : '9999px',
                transform: nextNudge ? 'translateX(5px) scale(0.94)' : 'translateX(0) scale(1)',
              }}
            >
              <SkipForwardIcon />
            </M3RippleButton>
          </div>
        )}

        {/* 4. Secondary Action Controls Row */}
        <div className="m3p-actions">
          <div className="m3p-action-wrap">
            <ActionBurst triggerKey={shufflePop} color="var(--m3-primary)" count={7} />
            <M3RippleButton
              onClick={handleShuffle}
              ariaLabel="Toggle shuffle"
              ariaPressed={isShuffled}
              title="Shuffle"
              className={`m3p-action-btn m3p-spring${isShuffled ? ' is-active' : ''}`}
            >
              <ShuffleIcon />
            </M3RippleButton>
          </div>

          <div className="m3p-action-wrap m3p-like-wrap">
            {heartBurst && <span className="m3p-burst-ring" aria-hidden="true" />}
            <ActionBurst triggerKey={likePop} color="var(--m3-tertiary)" count={10} />
            <M3RippleButton
              onClick={handleLike}
              ariaLabel={isLiked ? 'Unlike track' : 'Like track'}
              ariaPressed={isLiked}
              title={isLiked ? 'Liked' : 'Like'}
              className={`m3p-action-btn m3p-spring${isLiked ? ' is-liked' : ''}`}
            >
              <span className={heartBurst ? 'm3p-heart-pop' : undefined} style={{ display: 'inline-flex' }}>
                <HeartIcon filled={isLiked} />
              </span>
            </M3RippleButton>
          </div>

          <div className="m3p-action-wrap">
            <ActionBurst triggerKey={playlistPop} color="var(--m3-secondary)" count={7} />
            <M3RippleButton
              onClick={handlePlaylist}
              ariaLabel={isInPlaylist ? 'Add or manage playlists' : 'Add to playlist'}
              title={isInPlaylist ? 'In playlist' : 'Add to playlist'}
              className={`m3p-action-btn m3p-spring${isInPlaylist ? ' is-saved' : ''}`}
            >
              {isInPlaylist ? <ListCheckIcon /> : <ListPlusIcon />}
            </M3RippleButton>
          </div>

          <div className="m3p-action-wrap">
            <ActionBurst triggerKey={sharePop} color="var(--m3-primary)" count={7} />
            <M3RippleButton
              onClick={handleShare}
              ariaLabel="Share track"
              title="Share"
              className="m3p-action-btn m3p-spring"
            >
              <ShareIcon />
            </M3RippleButton>
          </div>
        </div>

        {/* 5. Expressive Volume Slider Row (Material mode only) */}
        {controlMode === 'material' && (
          <ExpressiveVolumeSlider
            volume={volume}
            isMuted={volume === 0}
            onChange={onVolumeChange}
            onToggleMute={handleToggleMute}
            colors={palette}
          />
        )}
      </div>

      {/* Floating Material 3 Snackbar / Toast */}
      {toast && (
        <div role="status" aria-live="polite" className="m3p-toast">
          <CheckIcon />
          <span>{toast}</span>
        </div>
      )}
    </>
  );
}
