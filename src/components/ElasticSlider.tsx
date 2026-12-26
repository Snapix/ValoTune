import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import './ElasticSlider.css';

interface Props {
  value?: number;
  defaultValue?: number;
  startingValue?: number;
  maxValue?: number;
  onChange?: (value: number) => void;
  onChangeEnd?: (value: number) => void;
  /** Only call onChange when the user lets go (use for seeking, so dragging doesn't spam the player). */
  commitOnEnd?: boolean;
  /** Enable M3 Expressive wavy active track animation when playback is active. */
  wavy?: boolean;
  playing?: boolean;
  ariaLabel?: string;
  valuePosition?: 'top' | 'none';
  disabled?: boolean;
  style?: CSSProperties;
  className?: string;
}

export default function ElasticSlider({
  value,
  defaultValue = 50,
  startingValue = 0,
  maxValue = 100,
  onChange,
  onChangeEnd,
  commitOnEnd = false,
  wavy = false,
  playing = false,
  ariaLabel = 'Slider',
  valuePosition = 'none',
  disabled = false,
  style,
  className = '',
}: Props) {
  const internal = useRef(defaultValue);
  const [drag, setDrag] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<number | null>(null);

  const clamp = (v: number) => Math.max(startingValue, Math.min(maxValue, v));
  const current = clamp(drag ?? value ?? internal.current);
  const range = Math.max(1e-6, maxValue - startingValue);
  const pct = Math.min(100, Math.max(0, ((current - startingValue) / range) * 100));

  const commit = () => {
    const v = dragRef.current;
    setIsDragging(false);
    if (v === null) return;
    dragRef.current = null;
    setDrag(null);
    if (commitOnEnd) onChange?.(v);
    onChangeEnd?.(v);
  };

  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    if (!isDragging) return;
    const onEnd = () => commitRef.current();
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    window.addEventListener('touchend', onEnd);
    return () => {
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      window.removeEventListener('touchend', onEnd);
    };
  }, [isDragging]);

  const update = (raw: number) => {
    const next = clamp(raw);
    internal.current = next;
    dragRef.current = next;
    setDrag(next);
    if (!commitOnEnd) onChange?.(next);
  };

  const waveActive = wavy && playing;

  return (
    <label
      className={`elastic-slider${isDragging ? ' is-dragging' : ''}${waveActive ? ' is-wavy' : ''}${className ? ` ${className}` : ''}`}
      style={style}
    >
      {valuePosition === 'top' && <span className="elastic-slider__value">{Math.round(current)}</span>}
      <div className="m3-slider-shell" aria-hidden="true">
        <div className="m3-slider-active" style={{ width: `calc(${pct}% - ${pct > 1 ? 6 : 0}px)` }}>
          {wavy && (
            <svg className="m3-slider-wave" viewBox="0 0 64 12" preserveAspectRatio="none">
              <path d="M0 6 Q8 1 16 6 T32 6 T48 6 T64 6" />
            </svg>
          )}
        </div>
        <span className="m3-slider-thumb" />
        <div className="m3-slider-rest">
          {pct < 96 && <span className="m3-slider-stop" />}
        </div>
      </div>
      <input
        type="range"
        min={startingValue}
        max={maxValue}
        step="any"
        value={current}
        disabled={disabled}
        aria-label={ariaLabel}
        onPointerDown={() => setIsDragging(true)}
        onChange={(event) => update(Number(event.currentTarget.value))}
        onKeyUp={commit}
        onBlur={commit}
        style={{ '--slider-progress': `${pct}%` } as CSSProperties}
      />
    </label>
  );
}
