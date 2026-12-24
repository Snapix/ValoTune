import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
} from 'motion/react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowUp02Icon } from '@hugeicons/core-free-icons';
import {
  applyRubberPull,
  resolveThrowDirection,
  type SlingAimState,
  type SlingAxis,
  type SlingSendPayload,
} from './slingMath';
import './SlingButton.css';

export type { SlingAimState, SlingAxis, SlingDirection, SlingSendPayload } from './slingMath';

export interface SlingButtonProps {
  /** Pad content. Defaults to an upward arrow icon. */
  children?: React.ReactNode;
  /** Called on a loaded throw release, on a tap when tapSends is true, and on Enter/Space. */
  onSend?: (payload: SlingSendPayload) => void;
  /** Live aim callback while pulling so surrounding cues can highlight. */
  onAimChange?: (aim: SlingAimState | null) => void;
  padColor?: string;
  iconColor?: string;
  accentColor?: string;
  wellColor?: string;
  bandColor?: string;
  size?: number;
  strokeWidth?: number;
  armAt?: number;
  maxPull?: number;
  launchSpeed?: number;
  recoil?: number;
  flight?: number;
  particles?: number;
  spread?: number;
  axis?: SlingAxis;
  tapSends?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

interface BurstParticle {
  id: number;
  angle: number;
  reach: number;
  width: number;
  height: number;
  drift: number;
  duration: number;
  delay: number;
  rotateDeg: number;
  isStreak: boolean;
}

interface PulseRing {
  id: number;
  kind: 'launch' | 'tap';
}

const SVG_HALF = 180;
const TAP_SLOP_PX = 8;

export default function SlingButton({
  children,
  onSend,
  onAimChange,
  padColor = '#f5f5f5',
  iconColor = '#18181b',
  accentColor = '#f5f5f5',
  wellColor = '#27272a',
  bandColor = '#52525b',
  size = 56,
  strokeWidth = 3,
  armAt = 48,
  maxPull = 160,
  launchSpeed = 2600,
  recoil = 0.2,
  flight = 120,
  particles = 20,
  spread = 64,
  axis = 'any',
  tapSends = true,
  disabled = false,
  ariaLabel = 'Slingshot control',
  className = '',
}: SlingButtonProps) {
  const prefersReduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const padScale = useMotionValue(1);

  const [dragging, setDragging] = useState(false);
  const [armed, setArmed] = useState(false);
  const [bursts, setBursts] = useState<BurstParticle[]>([]);
  const [rings, setRings] = useState<PulseRing[]>([]);

  const leftBandRef = useRef<SVGLineElement>(null);
  const rightBandRef = useRef<SVGLineElement>(null);
  const progressArcRef = useRef<SVGCircleElement>(null);
  const aimDotRef = useRef<HTMLSpanElement>(null);
  const seqRef = useRef(0);
  const burstTimerRef = useRef<number | undefined>(undefined);
  const ringTimerRef = useRef<number | undefined>(undefined);
  const chargeTimerRef = useRef<number | undefined>(undefined);
  const activePointerRef = useRef<number | null>(null);
  const gestureRef = useRef({
    startX: 0,
    startY: 0,
    dx: 0,
    dy: 0,
    dist: 0,
    ux: 0,
    uy: 1,
    moved: false,
    armed: false,
  });

  const onSendRef = useRef(onSend);
  const onAimChangeRef = useRef(onAimChange);
  useEffect(() => { onSendRef.current = onSend; }, [onSend]);
  useEffect(() => { onAimChangeRef.current = onAimChange; }, [onAimChange]);

  const arcRadius = (size + 18) / 2;
  const arcCirc = 2 * Math.PI * arcRadius;

  const paintVisuals = useCallback(
    (dx: number, dy: number, dist: number, ux: number, uy: number, isArmed: boolean, showBands: boolean) => {
      const progress = Math.max(0, Math.min(1, armAt > 0 ? dist / armAt : 0));
      const anchorRadius = (size + 6) * 0.42;
      const strokeColor = isArmed ? accentColor : bandColor;
      const thinnedWidth = Math.max(1.25, strokeWidth * (1 - Math.min(0.42, (dist / Math.max(1, maxPull)) * 0.42)));

      const len = Math.hypot(ux, uy) || 1;
      const px = -uy / len;
      const py = ux / len;

      const axL = SVG_HALF + px * anchorRadius;
      const ayL = SVG_HALF + py * anchorRadius;
      const axR = SVG_HALF - px * anchorRadius;
      const ayR = SVG_HALF - py * anchorRadius;

      const padEdgeScale = size * 0.28;
      const txL = SVG_HALF + dx + px * padEdgeScale;
      const tyL = SVG_HALF + dy + py * padEdgeScale;
      const txR = SVG_HALF + dx - px * padEdgeScale;
      const tyR = SVG_HALF + dy - py * padEdgeScale;

      const bandOpacity = showBands && dist > 1 ? String(Math.min(1, dist / 12)) : '0';

      if (leftBandRef.current) {
        leftBandRef.current.setAttribute('x1', String(axL));
        leftBandRef.current.setAttribute('y1', String(ayL));
        leftBandRef.current.setAttribute('x2', String(txL));
        leftBandRef.current.setAttribute('y2', String(tyL));
        leftBandRef.current.setAttribute('stroke', strokeColor);
        leftBandRef.current.setAttribute('stroke-width', thinnedWidth.toFixed(2));
        leftBandRef.current.style.opacity = bandOpacity;
      }
      if (rightBandRef.current) {
        rightBandRef.current.setAttribute('x1', String(axR));
        rightBandRef.current.setAttribute('y1', String(ayR));
        rightBandRef.current.setAttribute('x2', String(txR));
        rightBandRef.current.setAttribute('y2', String(tyR));
        rightBandRef.current.setAttribute('stroke', strokeColor);
        rightBandRef.current.setAttribute('stroke-width', thinnedWidth.toFixed(2));
        rightBandRef.current.style.opacity = bandOpacity;
      }

      if (progressArcRef.current) {
        progressArcRef.current.style.strokeDashoffset = String(arcCirc * (1 - progress));
        progressArcRef.current.style.opacity = progress > 0.02 ? '1' : '0';
        progressArcRef.current.setAttribute('stroke', accentColor);
      }

      if (aimDotRef.current) {
        if (dist > 6) {
          const aimDist = arcRadius;
          const ax = ux * aimDist;
          const ay = uy * aimDist;
          aimDotRef.current.style.transform = `translate(${ax.toFixed(1)}px, ${ay.toFixed(1)}px) scale(${isArmed ? 1.25 : 0.75})`;
          aimDotRef.current.style.opacity = isArmed ? '1' : String((progress * 0.68).toFixed(2));
        } else {
          aimDotRef.current.style.opacity = '0';
        }
      }
    },
    [accentColor, arcCirc, arcRadius, armAt, bandColor, maxPull, size, strokeWidth]
  );

  const resetVisuals = useCallback(() => {
    paintVisuals(0, 0, 0, 0, 1, false, false);
  }, [paintVisuals]);

  const spawnBurst = useCallback(
    (launchUx: number, launchUy: number, radial = false) => {
      if (prefersReduced || particles <= 0) return;
      const baseAngle = Math.atan2(launchUy, launchUx);
      const halfSpread = radial ? Math.PI : ((spread * Math.PI) / 180) * 0.5;
      const count = radial ? Math.max(10, Math.round(particles * 0.65)) : particles;
      const next: BurstParticle[] = [];
      for (let i = 0; i < count; i++) {
        const isLead = !radial && i === 0;
        const angle = radial
          ? (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25
          : baseAngle + (isLead ? 0 : (Math.random() * 2 - 1) * halfSpread);
        const reach = radial
          ? flight * (0.42 + Math.random() * 0.34)
          : isLead
            ? flight * 1.12
            : flight * (0.42 + Math.random() * 0.8);
        const isStreak = !radial && (isLead || Math.random() > 0.42);
        const width = isStreak ? (isLead ? 16 : 9 + Math.random() * 8) : (isLead ? 7 : 3 + Math.random() * 4.5);
        const height = isStreak ? (isLead ? 3.5 : 2 + Math.random() * 2) : width;
        next.push({
          id: ++seqRef.current,
          angle,
          reach,
          width,
          height,
          drift: isLead ? 0 : (Math.random() * 2 - 1) * (radial ? 6 : 16),
          duration: radial ? 0.46 + Math.random() * 0.16 : isLead ? 0.44 : 0.3 + Math.random() * 0.32,
          delay: isLead ? 0 : Math.random() * (radial ? 0.04 : 0.08),
          rotateDeg: (angle * 180) / Math.PI,
          isStreak,
        });
      }
      setBursts((prev) => [...prev.slice(-24), ...next]);
      window.clearTimeout(burstTimerRef.current);
      burstTimerRef.current = window.setTimeout(() => setBursts([]), 880);
    },
    [flight, particles, prefersReduced, spread]
  );

  const spawnRing = useCallback(
    (kind: 'launch' | 'tap') => {
      if (prefersReduced) return;
      const id = ++seqRef.current;
      setRings((prev) => [...prev.slice(-3), { id, kind }]);
      window.clearTimeout(ringTimerRef.current);
      ringTimerRef.current = window.setTimeout(() => setRings([]), 720);
    },
    [prefersReduced]
  );

  // Subtle charge sparks emitting toward launch side while armed
  useEffect(() => {
    if (!armed || prefersReduced) {
      window.clearInterval(chargeTimerRef.current);
      return;
    }
    chargeTimerRef.current = window.setInterval(() => {
      const g = gestureRef.current;
      if (!g.armed) return;
      const baseAngle = Math.atan2(g.uy, g.ux);
      const sparkAngle = baseAngle + (Math.random() * 2 - 1) * 0.55;
      const spark: BurstParticle = {
        id: ++seqRef.current,
        angle: sparkAngle,
        reach: size * 0.72 + Math.random() * 22,
        width: 3 + Math.random() * 2.5,
        height: 3 + Math.random() * 2.5,
        drift: (Math.random() * 2 - 1) * 6,
        duration: 0.42,
        delay: 0,
        rotateDeg: 0,
        isStreak: false,
      };
      setBursts((prev) => [...prev.slice(-20), spark]);
    }, 110);
    return () => window.clearInterval(chargeTimerRef.current);
  }, [armed, prefersReduced, size]);

  useEffect(() => {
    resetVisuals();
  }, [resetVisuals]);

  useEffect(() => {
    return () => {
      window.clearTimeout(burstTimerRef.current);
      window.clearTimeout(ringTimerRef.current);
      window.clearInterval(chargeTimerRef.current);
      onAimChangeRef.current?.(null);
    };
  }, []);

  const springReturn = useCallback(
    (velX = 0, velY = 0) => {
      if (prefersReduced) {
        x.set(0);
        y.set(0);
        padScale.set(1);
        resetVisuals();
        return;
      }
      const bounce = Math.max(0, Math.min(0.65, recoil));
      const damping = Math.round(26 - bounce * 26);
      animate(x, 0, {
        type: 'spring',
        stiffness: 500,
        damping: Math.max(10, damping),
        mass: 0.7,
        velocity: velX,
      });
      animate(y, 0, {
        type: 'spring',
        stiffness: 500,
        damping: Math.max(10, damping),
        mass: 0.7,
        velocity: velY,
      });
      animate(padScale, [0.9, 1.09, 1], {
        duration: 0.36,
        ease: [0.22, 1, 0.36, 1],
      });
      resetVisuals();
    },
    [padScale, prefersReduced, recoil, resetVisuals, x, y]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || (e.button !== 0 && e.pointerType === 'mouse')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerRef.current = e.pointerId;
    gestureRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
      dist: 0,
      ux: 0,
      uy: 1,
      moved: false,
      armed: false,
    };
    setDragging(true);
    setArmed(false);
    x.stop();
    y.stop();
    if (!prefersReduced) animate(padScale, 0.94, { duration: 0.14 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    const rawDx = e.clientX - gestureRef.current.startX;
    const rawDy = e.clientY - gestureRef.current.startY;
    const rawDist = Math.hypot(rawDx, rawDy);

    if (rawDist > TAP_SLOP_PX) {
      gestureRef.current.moved = true;
    }

    const pulled = applyRubberPull(rawDx, rawDy, maxPull, axis);
    const isArmed = pulled.dist >= armAt;

    gestureRef.current.dx = pulled.dx;
    gestureRef.current.dy = pulled.dy;
    gestureRef.current.dist = pulled.dist;
    gestureRef.current.ux = pulled.ux;
    gestureRef.current.uy = pulled.uy;
    gestureRef.current.armed = isArmed;

    x.set(pulled.dx);
    y.set(pulled.dy);
    paintVisuals(pulled.dx, pulled.dy, pulled.dist, pulled.ux, pulled.uy, isArmed, true);

    if (isArmed !== armed) {
      setArmed(isArmed);
      if (isArmed && !prefersReduced) {
        animate(padScale, [0.94, 1.07, 1.02], { duration: 0.24 });
      }
    }

    if (gestureRef.current.moved && pulled.dist > 6) {
      onAimChangeRef.current?.({
        direction: resolveThrowDirection(pulled.ux, pulled.uy),
        armed: isArmed,
        progress: armAt > 0 ? pulled.dist / armAt : 0,
      });
    } else {
      onAimChangeRef.current?.(null);
    }
  };

  const finishGesture = (e: React.PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    if (activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const g = { ...gestureRef.current };
    setDragging(false);
    setArmed(false);
    onAimChangeRef.current?.(null);

    if (cancelled) {
      springReturn(0, 0);
      return;
    }

    if (!g.moved) {
      springReturn(0, 0);
      if (tapSends) {
        spawnRing('tap');
        spawnBurst(0, -1, true);
        onSendRef.current?.({
          kind: 'tap',
          direction: 'none',
          ux: 0,
          uy: 1,
          power: 0,
        });
      }
      return;
    }

    if (g.armed) {
      const power = Math.max(0, Math.min(1, maxPull > 0 ? g.dist / maxPull : 1));
      const returnUx = -g.ux;
      const returnUy = -g.uy;
      const speed = launchSpeed * (0.48 + 0.52 * power);
      spawnRing('launch');
      spawnBurst(g.ux, g.uy, false);
      springReturn(returnUx * speed * 0.45, returnUy * speed * 0.45);
      onSendRef.current?.({
        kind: 'throw',
        direction: resolveThrowDirection(g.ux, g.uy),
        ux: g.ux,
        uy: g.uy,
        power,
      });
    } else {
      springReturn(0, 0);
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled || e.detail !== 0) return;
    spawnRing('tap');
    spawnBurst(0, -1, true);
    onSendRef.current?.({
      kind: 'tap',
      direction: 'none',
      ux: 0,
      uy: 1,
      power: 0,
    });
  };

  const rootStyle = {
    '--sling-size': `${size}px`,
    '--sling-pad': padColor,
    '--sling-icon': iconColor,
    '--sling-accent': accentColor,
    '--sling-well': wellColor,
    '--sling-band': bandColor,
  } as React.CSSProperties;

  return (
    <div
      className={`sling-root${dragging ? ' is-dragging' : ''}${armed ? ' is-armed' : ''}${disabled ? ' is-disabled' : ''}${className ? ` ${className}` : ''}`}
      style={rootStyle}
      data-sling-armed={armed ? 'true' : 'false'}
      data-sling-dragging={dragging ? 'true' : 'false'}
    >
      <div className="sling-well" aria-hidden="true" />

      {rings.map((ring) => (
        <motion.span
          key={ring.id}
          className={`sling-shockwave${ring.kind === 'launch' ? ' is-launch' : ''}`}
          aria-hidden="true"
          initial={{ scale: 0.72, opacity: ring.kind === 'launch' ? 0.92 : 0.65 }}
          animate={{ scale: ring.kind === 'launch' ? 2.35 : 1.75, opacity: 0 }}
          transition={{ duration: ring.kind === 'launch' ? 0.54 : 0.42, ease: [0.16, 1, 0.3, 1] }}
        />
      ))}

      <svg
        className="sling-arc-svg"
        viewBox={`0 0 ${size + 24} ${size + 24}`}
        aria-hidden="true"
      >
        <circle
          ref={progressArcRef}
          cx={(size + 24) / 2}
          cy={(size + 24) / 2}
          r={arcRadius}
          fill="none"
          stroke={accentColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={arcCirc}
          strokeDashoffset={arcCirc}
          transform={`rotate(-90 ${(size + 24) / 2} ${(size + 24) / 2})`}
          style={{ opacity: 0 }}
        />
      </svg>

      <svg
        className="sling-svg"
        viewBox={`0 0 ${SVG_HALF * 2} ${SVG_HALF * 2}`}
        aria-hidden="true"
      >
        <line ref={leftBandRef} strokeLinecap="round" style={{ opacity: 0 }} />
        <line ref={rightBandRef} strokeLinecap="round" style={{ opacity: 0 }} />
      </svg>

      <span ref={aimDotRef} className="sling-aim-dot" aria-hidden="true" />

      <div className="sling-particles" aria-hidden="true">
        {bursts.map((p) => {
          const tx = Math.cos(p.angle) * p.reach - Math.sin(p.angle) * p.drift;
          const ty = Math.sin(p.angle) * p.reach + Math.cos(p.angle) * p.drift;
          return (
            <motion.span
              key={p.id}
              className={`sling-particle${p.isStreak ? ' is-streak' : ''}`}
              style={{
                width: p.width,
                height: p.height,
                rotate: p.rotateDeg,
              }}
              initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
              animate={{ x: tx, y: ty, scale: p.isStreak ? 0.25 : 0.1, opacity: 0 }}
              transition={{ duration: p.duration, delay: p.delay, ease: [0.16, 1, 0.3, 1] }}
            />
          );
        })}
      </div>

      <motion.button
        type="button"
        className="sling-pad"
        style={{ x, y, scale: padScale }}
        disabled={disabled}
        aria-label={ariaLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishGesture(e, false)}
        onPointerCancel={(e) => finishGesture(e, true)}
        onClick={handleClick}
      >
        <span className="sling-pad-inner">
          {children ?? <HugeiconsIcon icon={ArrowUp02Icon} size={Math.round(size * 0.42)} strokeWidth={2.2} />}
        </span>
      </motion.button>
    </div>
  );
}
