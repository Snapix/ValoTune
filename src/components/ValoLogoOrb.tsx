import { useId } from 'react';

export type ValoOrbState = 'standby' | 'listening' | 'thinking' | 'executing' | 'confirming';

interface ValoLogoOrbProps {
  state: ValoOrbState;
  size?: number;
  className?: string;
}

/**
 * Animated Valo assistant emblem built directly from ValoTune's site logo SVG (/public/valotune-icon.svg).
 * Drives state-specific compositor animations for listening, thinking, executing, and confirming.
 */
export default function ValoLogoOrb({ state, size = 50, className = '' }: ValoLogoOrbProps) {
  const gradId = useId();

  return (
    <span
      className={`valo-orb-visual is-${state} ${className}`.trim()}
      data-orb-state={state}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="valo-ring valo-ring-outer" />
      <span className="valo-ring valo-ring-inner" />
      <span className="valo-ring valo-ring-orbit" />
      <svg
        className="valo-logo-svg"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="-125 -125 250 250"
        width={size}
        height={size}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="-1" x2="0.8" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#e9e9ed" />
          </linearGradient>
        </defs>
        <rect x="-125" y="-125" width="250" height="250" rx="54" fill="#0a0a0c" />
        <path
          className="valo-svg-shell"
          fill={`url(#${gradId})`}
          d="M103.46 .27c0 3.39-.31 6.83-.87 10.17-.55 3.34-1.37 6.69-2.45 9.88-1.09 3.2-2.49 6.33-4.08 9.29-1.58 2.96-3.4 5.83-5.43 8.48-2.02 2.64-4.32 5.12-6.71 7.38-2.4 2.26-4.99 4.35-7.67 6.18-2.68 1.83-5.55 3.43-8.44 4.79-2.89 1.36-5.9 2.48-8.89 3.37-2.99.89-6.05 1.54-9.05 1.96-3.01.43-6.1.49-8.98.59H-41.96c-2.88-.1-5.98-.16-8.98-.59-3.01-.42-6.07-1.07-9.06-1.96-2.99-.89-6-2.01-8.89-3.37-2.88-1.36-5.75-2.96-8.43-4.79-2.69-1.83-5.27-3.92-7.67-6.18-2.4-2.26-4.69-4.74-6.72-7.38-2.02-2.65-3.84-5.52-5.43-8.48-1.58-2.96-2.98-6.09-4.07-9.29-1.09-3.19-1.9-6.54-2.46-9.88-.55-3.34-.86-6.78-.86-10.17s.31-6.83.86-10.18c.56-3.34 1.37-6.68 2.46-9.88 1.09-3.19 2.49-6.33 4.07-9.29 1.59-2.96 3.41-5.83 5.43-8.47 2.03-2.65 4.32-5.13 6.72-7.39 2.4-2.26 4.98-4.35 7.67-6.17 2.68-1.83 5.55-3.44 8.43-4.8 2.89-1.36 5.9-2.48 8.89-3.37 2.99-.89 6.05-1.54 9.06-1.96 3-.42 6.1-.49 8.98-.58h83.92c2.88.09 5.97.16 8.98.58 3 .42 6.06 1.07 9.05 1.96 2.99.89 6 2.01 8.89 3.37 2.89 1.36 5.76 2.97 8.44 4.8 2.68 1.82 5.27 3.91 7.67 6.17 2.39 2.26 4.69 4.74 6.71 7.39 2.03 2.64 3.85 5.51 5.43 8.47 1.59 2.96 2.99 6.1 4.08 9.29 1.08 3.2 1.9 6.54 2.45 9.88.56 3.35.87 6.79.87 10.18Z"
        />
        <g className="valo-svg-eyes">
          <path
            d="M-46-5c0-12 9-22 20-22s20 10 20 22v14c0 12-9 22-20 22s-20-10-20-22z"
            fill="#0a0a0c"
            transform="rotate(-6 -26 3)"
          />
          <path
            d="M13-5c0-12 9-22 20-22s20 10 20 22v14c0 12-9 22-20 22S13 21 13 9z"
            fill="#0a0a0c"
            transform="rotate(4 33 7)"
          />
        </g>
      </svg>
    </span>
  );
}
