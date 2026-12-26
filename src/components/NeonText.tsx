import React, { useMemo } from 'react';
import './NeonText.css';

export interface NeonTextProps {
  text?: string;
  colors?: string | string[];
  fontFamily?: string;
  fontWeight?: number | string;
  fontStyle?: string;
  letterSpacing?: number;
  tubes?: 'single' | 'outline';
  thickness?: number;
  brightness?: number;
  core?: number;
  glow?: number;
  spread?: number;
  flicker?: number;
  intro?: boolean;
  on?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * High-performance React Bits <NeonText /> tube sign renderer.
 * Renders realistic multi-tube neon gas lighting (outer bloom tube, colored glass wall,
 * white-hot core, subtle organic flicker, and strike-on intro) with zero WebGL context churn.
 */
export default function NeonText({
  text = 'Neon',
  colors = '#b14dff',
  fontFamily = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  fontWeight = 800,
  fontStyle = 'normal',
  letterSpacing = -0.02,
  tubes = 'outline',
  thickness = 0.055,
  brightness = 1,
  core = 0.92,
  glow = 1,
  spread = 1,
  flicker = 0.25,
  intro = true,
  on = true,
  className = '',
  style,
}: NeonTextProps) {
  const palette = useMemo(
    () => (Array.isArray(colors) && colors.length ? colors : [typeof colors === 'string' ? colors : '#b14dff']),
    [colors]
  );
  const chars = useMemo(() => Array.from(text || ''), [text]);

  const rootVars = {
    '--nt-font-family': fontFamily,
    '--nt-font-weight': String(fontWeight),
    '--nt-font-style': fontStyle,
    '--nt-tracking': `${letterSpacing}em`,
    '--nt-stroke-w': `${Math.max(0.025, Math.min(0.09, thickness)).toFixed(3)}em`,
    '--nt-brightness': String(Math.max(0.4, Math.min(1.6, brightness))),
    '--nt-core': String(Math.max(0.2, Math.min(1, core))),
    '--nt-glow': String(Math.max(0, Math.min(1.8, glow))),
    '--nt-spread': String(Math.max(0.5, Math.min(1.8, spread))),
    '--nt-flicker': flicker > 0.02 && on ? '1' : '0',
    ...style,
  } as React.CSSProperties;

  return (
    <span
      className={`rb-neon-text is-${tubes}${on ? ' is-on' : ' is-off'}${intro && on ? ' has-intro' : ''}${flicker > 0.05 && on ? ' has-flicker' : ''}${className ? ` ${className}` : ''}`}
      style={rootVars}
      aria-label={text}
    >
      {chars.map((char, idx) => {
        const tubeColor = palette[idx % palette.length];
        const flickerDelay = `${((idx * 0.37) % 1.8).toFixed(2)}s`;
        const introDelay = `${Math.min(0.45, idx * 0.045).toFixed(3)}s`;
        return (
          <span
            key={`${char}-${idx}`}
            className="rb-neon-char"
            style={
              {
                '--nt-color': tubeColor,
                '--nt-flicker-delay': flickerDelay,
                '--nt-intro-delay': introDelay,
                whiteSpace: char === ' ' ? 'pre' : undefined,
              } as React.CSSProperties
            }
          >
            <span className="rb-neon-layer rb-neon-halo" aria-hidden="true">
              {char}
            </span>
            <span className="rb-neon-layer rb-neon-gas" aria-hidden="true">
              {char}
            </span>
            <span className="rb-neon-layer rb-neon-core">{char}</span>
          </span>
        );
      })}
    </span>
  );
}
