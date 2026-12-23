import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { Capacitor } from '@capacitor/core';

export interface MagnetProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padding?: number;
  disabled?: boolean;
  magnetStrength?: number;
  maxOffset?: number;
  activeTransition?: string;
  inactiveTransition?: string;
  wrapperClassName?: string;
  innerClassName?: string;
}

/**
 * Returns true when pointer hover magnet effects should be disabled
 * (native mobile apps, coarse/touch-only pointers, mobile viewports, or reduced motion).
 */
export function isMobileMagnetEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return true;

  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return true;
    if (window.matchMedia('(pointer: coarse)').matches && window.innerWidth <= 1024) return true;
    if (window.matchMedia('(max-width: 768px)').matches) return true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  } else if (window.innerWidth <= 768) {
    return true;
  }

  if (typeof document !== 'undefined' && document.querySelector('.app[data-reduce-motion="true"]')) {
    return true;
  }

  return false;
}

export default function Magnet({
  children,
  padding = 56,
  disabled = false,
  magnetStrength = 4.8,
  maxOffset = 10,
  activeTransition = 'transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)',
  inactiveTransition = 'transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1)',
  wrapperClassName = '',
  innerClassName = '',
  style,
  ...props
}: MagnetProps) {
  const [isActive, setIsActive] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [envDisabled, setEnvDisabled] = useState(() => isMobileMagnetEnvironment());
  const magnetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateEnv = () => setEnvDisabled(isMobileMagnetEnvironment());
    updateEnv();

    const queries =
      typeof window.matchMedia === 'function'
        ? [
            window.matchMedia('(hover: none) and (pointer: coarse)'),
            window.matchMedia('(pointer: coarse)'),
            window.matchMedia('(max-width: 768px)'),
            window.matchMedia('(prefers-reduced-motion: reduce)'),
          ]
        : [];

    window.addEventListener('resize', updateEnv, { passive: true });
    queries.forEach((mq) => mq.addEventListener?.('change', updateEnv));

    const appEl = document.querySelector('.app');
    let observer: MutationObserver | null = null;
    if (appEl && typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(updateEnv);
      observer.observe(appEl, { attributes: true, attributeFilter: ['data-reduce-motion'] });
    }

    return () => {
      window.removeEventListener('resize', updateEnv);
      queries.forEach((mq) => mq.removeEventListener?.('change', updateEnv));
      observer?.disconnect();
    };
  }, []);

  const effectivelyDisabled = disabled || envDisabled;

  useEffect(() => {
    if (effectivelyDisabled) {
      setIsActive(false);
      setPosition({ x: 0, y: 0 });
      return;
    }

    const strength = Math.max(1, magnetStrength);
    const limit = Math.max(2, maxOffset);

    const reset = () => {
      setIsActive(false);
      setPosition({ x: 0, y: 0 });
    };

    const handleMouseMove = (e: MouseEvent) => {
      const node = magnetRef.current;
      if (!node) return;
      const { left, top, width, height } = node.getBoundingClientRect();
      if (!width || !height) return;

      const centerX = left + width / 2;
      const centerY = top + height / 2;
      const distX = Math.abs(centerX - e.clientX);
      const distY = Math.abs(centerY - e.clientY);

      if (distX < width / 2 + padding && distY < height / 2 + padding) {
        setIsActive(true);
        const rawX = (e.clientX - centerX) / strength;
        const rawY = (e.clientY - centerY) / strength;
        setPosition({
          x: Math.max(-limit, Math.min(limit, rawX)),
          y: Math.max(-limit, Math.min(limit, rawY)),
        });
      } else {
        setIsActive(false);
        setPosition({ x: 0, y: 0 });
      }
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('blur', reset);
    document.addEventListener('mouseleave', reset);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('blur', reset);
      document.removeEventListener('mouseleave', reset);
    };
  }, [padding, effectivelyDisabled, magnetStrength, maxOffset]);

  const outerStyle: CSSProperties = {
    position: 'relative',
    display: 'inline-flex',
    flexShrink: 0,
    ...style,
  };

  const innerStyle: CSSProperties = effectivelyDisabled
    ? {
        display: 'inline-flex',
        width: '100%',
        height: '100%',
      }
    : {
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
        transition: isActive ? activeTransition : inactiveTransition,
        willChange: 'transform',
        display: 'inline-flex',
        width: '100%',
        height: '100%',
      };

  return (
    <div
      ref={magnetRef}
      className={wrapperClassName}
      data-magnet={effectivelyDisabled ? 'disabled' : isActive ? 'active' : 'idle'}
      style={outerStyle}
      {...props}
    >
      <div className={innerClassName} style={innerStyle}>
        {children}
      </div>
    </div>
  );
}
