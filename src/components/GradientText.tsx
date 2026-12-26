import React, { useEffect, useRef } from 'react';
import './GradientText.css';

export type GradientTextVariant = 'linear' | 'flow' | 'conic';

export interface GradientTextProps {
  children: React.ReactNode;
  colors?: string[];
  animationSpeed?: number;
  variant?: GradientTextVariant;
  angle?: number;
  scale?: number;
  yoyo?: boolean;
  glow?: number;
  showBorder?: boolean;
  borderWidth?: number;
  pauseOnHover?: boolean;
  followPointer?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export default function GradientText({
  children,
  colors = ['#5227FF', '#FF9FFC', '#B497CF'],
  animationSpeed = 8,
  variant = 'flow',
  angle = 90,
  scale = 3,
  yoyo = true,
  glow = 0.35,
  showBorder = false,
  borderWidth = 1.5,
  pauseOnHover = false,
  followPointer = false,
  className = '',
  style,
}: GradientTextProps) {
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const palette = colors.length > 1 ? colors : [colors[0] || '#a855f7', '#38bdf8', '#ec4899'];
  const safeVariant: GradientTextVariant =
    variant === 'linear' || variant === 'conic' || variant === 'flow' ? variant : 'flow';
  const safeScale = clamp(scale, 1.5, 6);
  const safeGlow = clamp(glow, 0, 1);
  const safeSpeed = Math.max(1.2, animationSpeed);
  const loopStops = [...palette, palette[0]].join(', ');

  useEffect(() => {
    const el = rootRef.current;
    if (!el || !followPointer) return;
    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = clamp(((e.clientX - rect.left) / rect.width) * 100, 0, 100);
      const py = clamp(((e.clientY - rect.top) / rect.height) * 100, 0, 100);
      el.style.setProperty('--gt-px', `${px.toFixed(1)}%`);
      el.style.setProperty('--gt-py', `${py.toFixed(1)}%`);
    };
    const onLeave = () => {
      el.style.removeProperty('--gt-px');
      el.style.removeProperty('--gt-py');
    };
    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, [followPointer]);

  const vars = {
    '--gt-colors': loopStops,
    '--gt-c1': palette[0],
    '--gt-c2': palette[1] ?? palette[0],
    '--gt-c3': palette[2] ?? palette[0],
    '--gt-angle': `${angle}deg`,
    '--gt-scale': `${Math.round(safeScale * 100)}%`,
    '--gt-speed': `${safeSpeed}s`,
    '--gt-glow': safeGlow.toFixed(2),
    '--gt-border-w': `${clamp(borderWidth, 1, 4)}px`,
    '--gt-dir': yoyo ? 'alternate' : 'normal',
    ...style,
  } as React.CSSProperties;

  return (
    <span
      ref={rootRef}
      className={`rb-gradient-text is-${safeVariant}${showBorder ? ' has-border' : ''}${pauseOnHover ? ' pause-on-hover' : ''}${className ? ` ${className}` : ''}`}
      style={vars}
    >
      {safeGlow > 0.02 && (
        <span className="rb-gradient-text__glow" aria-hidden="true">
          {children}
        </span>
      )}
      <span className="rb-gradient-text__fill">{children}</span>
    </span>
  );
}
