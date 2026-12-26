import React, { useEffect, useMemo, useRef } from 'react';

export interface TextPressureProps {
  text: string;
  textColor?: string;
  strokeColor?: string;
  stroke?: boolean;
  width?: boolean;
  weight?: boolean;
  italic?: boolean;
  alpha?: boolean;
  flex?: boolean;
  idle?: 'wave' | 'none';
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Lightweight React Bits <TextPressure /> component.
 * Uses direct DOM transform/weight/slant updates inside a throttled rAF (no React setState per frame
 * and no getBoundingClientRect thrashing during animation).
 */
export default function TextPressure({
  text,
  textColor = '#ffffff',
  strokeColor = '#a855f7',
  stroke = false,
  width = true,
  weight = true,
  italic = true,
  alpha = false,
  flex = false,
  idle = 'wave',
  className = '',
  style,
}: TextPressureProps) {
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const spanRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const chars = useMemo(() => Array.from(text || ''), [text]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !chars.length) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || idle === 'none') {
      spanRefs.current.forEach((el) => {
        if (!el) return;
        el.style.transform = '';
        el.style.opacity = '';
        el.style.fontWeight = '';
      });
      return;
    }

    let rafId = 0;
    let lastTick = 0;
    let pointerX = -9999;
    let pointerY = -9999;
    let pointerActive = false;
    let centers: Array<{ x: number; y: number }> = [];

    const measure = () => {
      centers = spanRefs.current.map((el) => {
        if (!el) return { x: 0, y: 0 };
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
    };

    const onPointerMove = (e: PointerEvent) => {
      pointerActive = true;
      pointerX = e.clientX;
      pointerY = e.clientY;
    };
    const onPointerLeave = () => {
      pointerActive = false;
    };

    root.addEventListener('pointermove', onPointerMove, { passive: true });
    root.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('resize', measure, { passive: true });

    const count = chars.length;
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastTick < 32) return; // ~30fps cap for silky low CPU usage
      lastTick = now;

      const t = now * 0.0042;
      if (pointerActive && !centers.length) measure();

      for (let i = 0; i < count; i++) {
        const el = spanRefs.current[i];
        if (!el) continue;

        let pressure = 0.5 + 0.5 * Math.sin(t + i * 0.72);
        if (pointerActive && centers[i]) {
          const dx = pointerX - centers[i].x;
          const dy = pointerY - centers[i].y;
          const dist = Math.hypot(dx, dy);
          const prox = Math.max(0, 1 - dist / 260);
          pressure = Math.max(pressure * 0.55, prox);
        }

        const scaleX = width ? 0.84 + pressure * 0.34 : 1;
        const scaleY = 0.88 + pressure * 0.28;
        const skewX = italic ? -10 * pressure : 0;
        const wght = weight ? Math.round(420 + pressure * 480) : 800;

        el.style.transform = `scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)}) skewX(${skewX.toFixed(1)}deg)`;
        if (weight) el.style.fontWeight = String(wght);
        if (alpha) el.style.opacity = (0.55 + pressure * 0.45).toFixed(2);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', measure);
    };
  }, [chars, idle, width, weight, italic, alpha]);

  return (
    <span
      ref={rootRef}
      className={`rb-text-pressure${flex ? ' is-flex' : ''}${className ? ` ${className}` : ''}`}
      style={{
        display: 'inline-flex',
        alignItems: 'baseline',
        justifyContent: flex ? 'space-between' : 'center',
        color: textColor,
        textShadow: stroke ? `0 0 18px ${strokeColor}88` : undefined,
        WebkitTextStroke: stroke ? `2px ${strokeColor}` : undefined,
        ...style,
      }}
      aria-label={text}
    >
      {chars.map((char, i) => (
        <span
          key={`${char}-${i}`}
          ref={(el) => {
            spanRefs.current[i] = el;
          }}
          style={{
            display: 'inline-block',
            transformOrigin: 'center bottom',
            whiteSpace: char === ' ' ? 'pre' : undefined,
          }}
        >
          {char}
        </span>
      ))}
    </span>
  );
}
