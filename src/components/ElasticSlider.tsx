import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import './ElasticSlider.css';

interface Props {
  value?: number; defaultValue?: number; startingValue?: number; maxValue?: number;
  onChange?: (value: number) => void; onChangeEnd?: (value: number) => void;
  /** Only call onChange when the user lets go (use for seeking, so dragging doesn't spam the player). */
  commitOnEnd?: boolean;
  ariaLabel?: string; valuePosition?: 'top' | 'none'; disabled?: boolean;
  style?: CSSProperties; className?: string;
}
export default function ElasticSlider({ value, defaultValue = 50, startingValue = 0, maxValue = 100, onChange, onChangeEnd, commitOnEnd = false, ariaLabel = 'Slider', valuePosition = 'none', disabled = false, style, className = '' }: Props) {
  const internal = useRef(defaultValue);
  const [drag, setDrag] = useState<number | null>(null);
  const dragRef = useRef<number | null>(null);
  const clamp = (v: number) => Math.max(startingValue, Math.min(maxValue, v));
  const current = clamp(drag ?? value ?? internal.current);
  const commit = () => {
    const v = dragRef.current;
    if (v === null) return;
    dragRef.current = null; setDrag(null);
    if (commitOnEnd) onChange?.(v);
    onChangeEnd?.(v);
  };
  useEffect(() => {
    if (drag === null) return;
    window.addEventListener('pointerup', commit); window.addEventListener('pointercancel', commit); window.addEventListener('touchend', commit);
    return () => { window.removeEventListener('pointerup', commit); window.removeEventListener('pointercancel', commit); window.removeEventListener('touchend', commit); };
  });
  const update = (raw: number) => {
    const next = clamp(raw);
    internal.current = next;
    dragRef.current = next; setDrag(next);
    if (!commitOnEnd) onChange?.(next);
  };
  return <label className={`elastic-slider ${className}`} style={style}>
    {valuePosition === 'top' && <span className="elastic-slider__value">{Math.round(current)}</span>}
    <input type="range" min={startingValue} max={maxValue} step="any" value={current} disabled={disabled} aria-label={ariaLabel}
      onChange={event => update(Number(event.currentTarget.value))} onKeyUp={commit} onBlur={commit}
      style={{ '--slider-progress': `${((current - startingValue) / Math.max(1, maxValue - startingValue)) * 100}%` } as CSSProperties} />
  </label>;
}
