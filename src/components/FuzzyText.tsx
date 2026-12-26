import React, { useEffect, useRef } from 'react';

export interface FuzzyTextProps {
  children: React.ReactNode;
  fontSize?: number | string;
  fontWeight?: number | string;
  fontFamily?: string;
  color?: string;
  accentColor?: string;
  colorSplit?: number;
  sliceSize?: number;
  baseIntensity?: number;
  hoverIntensity?: number;
  fps?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Lightweight React Bits <FuzzyText /> canvas slice-jitter & RGB split renderer.
 * Draws the glyph once to an offscreen canvas and slices horizontally at a capped fps (default 24)
 * so it stays super crisp and low-CPU even inside 3D lyric transitions.
 */
export default function FuzzyText({
  children,
  fontSize = 108,
  fontWeight = 800,
  fontFamily = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  color = '#ffffff',
  accentColor = '#38bdf8',
  colorSplit = 0.55,
  sliceSize = 3,
  baseIntensity = 0.18,
  hoverIntensity = 0.48,
  fps = 24,
  className = '',
  style,
}: FuzzyTextProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const text = typeof children === 'string' || typeof children === 'number' ? String(children) : '';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !text) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const numericFontSize =
      typeof fontSize === 'number' ? fontSize : Math.max(40, parseFloat(String(fontSize)) || 96);
    const padX = Math.round(numericFontSize * 0.42);
    const padY = Math.round(numericFontSize * 0.2);

    const off = document.createElement('canvas');
    const offCtx = off.getContext('2d');
    if (!offCtx) return;

    offCtx.font = `${fontWeight} ${numericFontSize}px ${fontFamily}`;
    const m = offCtx.measureText(text);
    const textW = Math.ceil(Math.max(40, m.width));
    const textH = Math.ceil(numericFontSize * 1.24);
    off.width = textW + padX * 2;
    off.height = textH + padY * 2;

    offCtx.font = `${fontWeight} ${numericFontSize}px ${fontFamily}`;
    offCtx.textAlign = 'center';
    offCtx.textBaseline = 'middle';
    offCtx.fillStyle = color;
    offCtx.fillText(text, off.width / 2, off.height / 2 + numericFontSize * 0.04);

    // Pre-tint a cyan/magenta chromatic layer only when colorSplit is active
    const splitAmount = Math.max(0, Math.min(1, colorSplit));
    let leftTint: HTMLCanvasElement | null = null;
    let rightTint: HTMLCanvasElement | null = null;
    if (splitAmount > 0.05) {
      leftTint = document.createElement('canvas');
      leftTint.width = off.width;
      leftTint.height = off.height;
      const lCtx = leftTint.getContext('2d');
      if (lCtx) {
        lCtx.drawImage(off, 0, 0);
        lCtx.globalCompositeOperation = 'source-in';
        lCtx.fillStyle = accentColor;
        lCtx.fillRect(0, 0, off.width, off.height);
      }
      rightTint = document.createElement('canvas');
      rightTint.width = off.width;
      rightTint.height = off.height;
      const rCtx = rightTint.getContext('2d');
      if (rCtx) {
        rCtx.drawImage(off, 0, 0);
        rCtx.globalCompositeOperation = 'source-in';
        rCtx.fillStyle = '#ff2a85';
        rCtx.fillRect(0, 0, off.width, off.height);
      }
    }

    canvas.width = off.width;
    canvas.height = off.height;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let hovered = false;
    const onEnter = () => { hovered = true; };
    const onLeave = () => { hovered = false; };
    canvas.addEventListener('pointerenter', onEnter);
    canvas.addEventListener('pointerleave', onLeave);

    const drawStatic = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(off, 0, 0);
    };

    if (reduced) {
      drawStatic();
      return () => {
        canvas.removeEventListener('pointerenter', onEnter);
        canvas.removeEventListener('pointerleave', onLeave);
      };
    }

    const slice = Math.max(2, Math.round(sliceSize));
    const frameInterval = 1000 / Math.max(10, Math.min(40, fps));
    let rafId = 0;
    let lastDraw = 0;

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      if (now - lastDraw < frameInterval) return;
      lastDraw = now;

      const intensity = hovered ? hoverIntensity : baseIntensity;
      const maxShift = Math.max(2, numericFontSize * 0.22 * intensity);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (leftTint && rightTint) {
        const chromaOffset = 3 + splitAmount * 6 * (0.4 + Math.random() * 0.7);
        ctx.globalAlpha = 0.42 * splitAmount;
        ctx.drawImage(leftTint, -chromaOffset, 0);
        ctx.drawImage(rightTint, chromaOffset, 0);
        ctx.globalAlpha = 1;
      }

      for (let y = 0; y < off.height; y += slice) {
        const h = Math.min(slice, off.height - y);
        const burst = Math.random() < 0.14 ? 1.85 : 0.7;
        const dx = (Math.random() - 0.5) * 2 * maxShift * burst;
        ctx.drawImage(off, 0, y, off.width, h, dx, y, off.width, h);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerenter', onEnter);
      canvas.removeEventListener('pointerleave', onLeave);
    };
  }, [text, fontSize, fontWeight, fontFamily, color, accentColor, colorSplit, sliceSize, baseIntensity, hoverIntensity, fps]);

  return (
    <canvas
      ref={canvasRef}
      className={`rb-fuzzy-text${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={text}
      style={{
        display: 'block',
        maxWidth: '92vw',
        height: 'auto',
        ...style,
      }}
    />
  );
}
