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
  const [envDisabled, setEnvDisabled] = useState(() => isMobileMagnetEnvironment());
  const magnetRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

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
    const outer = magnetRef.current;
    const inner = innerRef.current;
    if (!inner || !outer) return;

    if (effectivelyDisabled) {
      inner.style.transform = '';
      inner.style.transition = '';
      outer.dataset.magnet = 'disabled';
      return;
    }

    outer.dataset.magnet = 'idle';
    const strength = Math.max(1, magnetStrength);
    const limit = Math.max(2, maxOffset);
    let active = false;
    let raf = 0;
    let lastX = 0;
    let lastY = 0;

    const reset = () => {
      if (!active) return;
      active = false;
      outer.dataset.magnet = 'idle';
      inner.style.transition = inactiveTransition;
      inner.style.transform = 'translate3d(0px, 0px, 0px)';
    };

    const apply = () => {
      raf = 0;
      const { left, top, width, height } = outer.getBoundingClientRect();
      if (!width || !height) return;

      const centerX = left + width / 2;
      const centerY = top + height / 2;
      const distX = Math.abs(centerX - lastX);
      const distY = Math.abs(centerY - lastY);

      if (distX < width / 2 + padding && distY < height / 2 + padding) {
        if (!active) {
          active = true;
          outer.dataset.magnet = 'active';
          inner.style.transition = activeTransition;
        }
        const rawX = (lastX - centerX) / strength;
        const rawY = (lastY - centerY) / strength;
        const x = Math.max(-limit, Math.min(limit, rawX));
        const y = Math.max(-limit, Math.min(limit, rawY));
        inner.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      } else {
        reset();
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (!raf) raf = requestAnimationFrame(apply);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('blur', reset);
    document.addEventListener('mouseleave', reset);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('blur', reset);
      document.removeEventListener('mouseleave', reset);
    };
  }, [padding, effectivelyDisabled, magnetStrength, maxOffset, activeTransition, inactiveTransition]);

  const outerStyle: CSSProperties = {
    position: 'relative',
    display: 'inline-flex',
    flexShrink: 0,
    ...style,
  };

  const innerStyle: CSSProperties = {
    display: 'inline-flex',
    width: '100%',
    height: '100%',
  };

  return (
    <div
      ref={magnetRef}
      className={wrapperClassName}
      data-magnet={effectivelyDisabled ? 'disabled' : 'idle'}
      style={outerStyle}
      {...props}
    >
      <div ref={innerRef} className={innerClassName} style={innerStyle}>
        {children}
      </div>
    </div>
  );
}
