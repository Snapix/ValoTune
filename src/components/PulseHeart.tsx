import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import './PulseHeart.css';

type IconName = 'heart' | 'star' | 'thumb';
const PATHS: Record<IconName, string> = {
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  star: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  thumb: 'M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z'
};

export interface PulseHeartProps {
  count?: number; defaultLiked?: boolean;
  /** Pass to control the button from outside (e.g. a global "liked songs" store). */
  liked?: boolean;
  onChange?: (liked: boolean, count: number) => void;
  showCount?: boolean; icon?: IconName; idleOutline?: boolean;
  size?: number; corner?: number;
  likedColor?: string; idleColor?: string; pillColor?: string; textColor?: string;
  /** Total length of the pop animation, ms. */
  duration?: number;
  /** Burst dot diameter as a fraction of the icon size. */
  dotSize?: number;
  /** How far the burst dots fly (icon sizes × 0.25 per step). */
  overshoot?: number;
  /** Heartbeat strength: peak scale = 1 + beat / 10. */
  beat?: number;
  /** Duration of the count roll, ms. */
  rollDuration?: number;
  ariaLabel?: string; className?: string;
}

export default function PulseHeart({
  count = 0, defaultLiked = false, liked: likedProp, onChange, showCount = false, icon = 'heart', idleOutline = true,
  size = 44, corner = 32, likedColor = '#ff4d6d', idleColor = '#8b8b93', pillColor = '#232326', textColor = '#f5f5f5',
  duration = 860, dotSize = 0.3, overshoot = 3, beat = 4, rollDuration = 600, ariaLabel, className = ''
}: PulseHeartProps) {
  const controlled = likedProp !== undefined;
  const [innerLiked, setInnerLiked] = useState(defaultLiked);
  const [innerCount, setInnerCount] = useState(count);
  const liked = controlled ? Boolean(likedProp) : innerLiked;
  const shown = controlled ? count : innerCount;
  const [pop, setPop] = useState(0);
  const [roll, setRoll] = useState<{ key: number; from: number; dir: 1 | -1 } | null>(null);
  const prevLiked = useRef(liked);
  const prevCount = useRef(shown);

  useEffect(() => {
    if (liked && !prevLiked.current) setPop(v => v + 1);
    prevLiked.current = liked;
  }, [liked]);
  useEffect(() => {
    if (shown !== prevCount.current) setRoll(r => ({ key: (r?.key ?? 0) + 1, from: prevCount.current, dir: shown > prevCount.current ? 1 : -1 }));
    prevCount.current = shown;
  }, [shown]);

  const click = () => {
    const next = !liked;
    const nextCount = Math.max(0, shown + (next ? 1 : -1));
    if (!controlled) { setInnerLiked(next); setInnerCount(nextCount); }
    onChange?.(next, nextCount);
  };
  const icon24 = size * 0.5;
  const style = {
    '--ph-size': `${size}px`, '--ph-corner': `${corner}px`, '--ph-icon': `${icon24}px`,
    '--ph-liked': likedColor, '--ph-idle': idleColor, '--ph-pill': pillColor, '--ph-text': textColor,
    '--ph-dur': `${duration}ms`, '--ph-roll': `${rollDuration}ms`,
    '--ph-dot': `${Math.max(2, icon24 * dotSize)}px`, '--ph-reach': `${icon24 * (0.9 + overshoot * 0.25)}px`,
    '--ph-peak': String(1 + beat / 10)
  } as CSSProperties;
  const fill = liked ? likedColor : idleOutline ? 'none' : idleColor;
  const stroke = liked ? likedColor : idleOutline ? idleColor : 'none';

  return (
    <button type="button" className={`pulse-heart${showCount ? ' has-count' : ''}${liked ? ' is-liked' : ''} ${className}`} style={style}
      aria-pressed={liked} aria-label={ariaLabel || (liked ? 'Unlike' : 'Like')} onClick={click}>
      <span className="ph-icon-wrap">
        {pop > 0 && <span key={`b${pop}`} className="ph-burst" aria-hidden="true">
          <i className="ph-ring" />
          {Array.from({ length: 8 }, (_, i) => <i key={i} className={`ph-dot${i % 2 ? ' alt' : ''}`} style={{ ['--a' as string]: `${i * 45}deg` }} />)}
        </span>}
        <svg key={`i${pop}`} className={`ph-icon${pop > 0 && liked ? ' pop' : ''}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d={PATHS[icon]} fill={fill} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
        </svg>
      </span>
      {showCount && <span className="ph-count" aria-live="polite">
        {roll
          ? <span key={roll.key} className={`ph-roll ${roll.dir > 0 ? 'up' : 'down'}`}>{roll.dir > 0 ? <><span>{roll.from}</span><span>{shown}</span></> : <><span>{shown}</span><span>{roll.from}</span></>}</span>
          : <span>{shown}</span>}
      </span>}
    </button>
  );
}
