import type { ReactNode } from 'react';
import GlassSurface, { GlassLens, type GlassSurfaceProps } from './GlassSurface';

/**
 * Lightweight adaptive wrapper around the unmodified <GlassSurface /> component.
 * Renders real WebGL refraction only when `webgl` is true (e.g. Full quality mode),
 * and falls back to a zero-WebGL, single-pass GPU-composited CSS Liquid Glass pill
 * on Balanced / Lite tiers so scrolling and interactions stay silky smooth on low-end devices.
 */
export function SmartGlassSurface({
  webgl,
  children,
  className = '',
  width,
  height,
  borderRadius,
  style,
  ...rest
}: GlassSurfaceProps & { webgl: boolean }) {
  if (webgl) {
    return (
      <GlassSurface
        className={className}
        width={width}
        height={height}
        borderRadius={borderRadius}
        style={style}
        {...rest}
      >
        {children}
      </GlassSurface>
    );
  }

  return (
    <div
      className={`lg-css-surface ${className}`.trim()}
      data-glass-css="true"
      style={{
        width,
        height,
        borderRadius: borderRadius !== undefined ? borderRadius : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/**
 * Renders the real sliding <GlassLens /> only inside a live WebGL <GlassSurface />.
 * In CSS Liquid Glass mode, a pure transform-based sliding specular pill handles the transition at 60fps.
 */
export function SmartGlassLens({
  webgl,
  control = 'tabs',
  value,
  count,
  onChange,
  width,
  height,
  inset,
  children,
}: {
  webgl: boolean;
  control?: 'tabs' | 'segments' | 'slider' | 'switch';
  value: number;
  count?: number;
  onChange?: (value: number) => void;
  width?: number;
  height?: number;
  inset?: number;
  children?: ReactNode;
}) {
  if (webgl) {
    return (
      <GlassLens
        control={control}
        value={value}
        width={width}
        height={height}
        inset={inset}
        onChange={onChange}
      >
        {children}
      </GlassLens>
    );
  }

  if ((control === 'tabs' || control === 'segments') && count && count > 1) {
    const safeIdx = Math.max(0, Math.min(count - 1, Math.round(value)));
    return (
      <span
        className="lg-css-lens"
        aria-hidden="true"
        style={{
          width: `calc((100% - 8px) / ${count})`,
          transform: `translate3d(${safeIdx * 100}%, 0, 0)`,
        }}
      />
    );
  }

  return null;
}
