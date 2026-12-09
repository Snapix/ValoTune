import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import gsap from 'gsap';
import PosterImage from './PosterImage';
import './AccordionGallery.css';

export interface AccordionGalleryItem { image: string; label: string; sublabel?: string; link?: string }
export interface AccordionGalleryProps {
  items: AccordionGalleryItem[];
  defaultIndex?: number;
  /** Share of the row the open panel takes (0–1). */
  expandRatio?: number;
  /** 'hover' opens on mouse hover (touch / keyboard still open on tap / focus); 'click' only opens on click. */
  trigger?: 'hover' | 'click';
  grayscale?: boolean; duration?: number; ease?: string;
  height?: number; gap?: number; radius?: number;
  /** Fired when the already-open panel is clicked. */
  onSelect?: (index: number) => void;
  className?: string;
}

export default function AccordionGallery({
  items, defaultIndex = 2, expandRatio = 0.52, trigger = 'hover', grayscale = false,
  duration = 0.75, ease = 'back.out', height = 370, gap = 9, radius = 39, onSelect, className = ''
}: AccordionGalleryProps) {
  const n = items.length;
  const [active, setActive] = useState(Math.min(Math.max(0, defaultIndex), Math.max(0, n - 1)));
  const panels = useRef<Array<HTMLDivElement | null>>([]);
  const first = useRef(true);

  useLayoutEffect(() => {
    const rest = (1 - expandRatio) / Math.max(1, n - 1);
    panels.current.forEach((el, i) => {
      if (!el) return;
      const grow = i === active ? expandRatio : rest;
      const img = el.querySelector('img');
      const gray = `grayscale(${grayscale && i !== active ? 1 : 0})`;
      if (first.current) { gsap.set(el, { flexGrow: grow }); if (img) gsap.set(img, { filter: gray }); }
      else {
        gsap.to(el, { flexGrow: grow, duration, ease, overwrite: true });
        if (img) gsap.to(img, { filter: gray, duration: duration * 0.7, overwrite: true });
      }
    });
    first.current = false;
  }, [active, n, expandRatio, duration, ease, grayscale]);

  const activate = (i: number) => {
    if (i !== active) { setActive(i); return; }
    const link = items[i].link;
    if (onSelect) onSelect(i);
    else if (link && link !== '#') window.open(link, '_blank', 'noopener');
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(i); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); setActive(Math.min(n - 1, i + 1)); (e.currentTarget.nextElementSibling as HTMLElement | null)?.focus(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setActive(Math.max(0, i - 1)); (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus(); }
  };

  return (
    <div className={`accordion-gallery ${className}`} role="list"
      style={{ height: `min(${height}px, max(270px, 64vw))`, gap, ['--ag-radius' as string]: `min(${radius}px, 9vw)` }}>
      {items.map((item, i) => (
        <div key={i} ref={el => { panels.current[i] = el; }} role="listitem button" tabIndex={0}
          className={`ag-panel${i === active ? ' is-active' : ''}`} aria-label={item.label} aria-expanded={i === active}
          style={{ flex: '1 1 0', borderRadius: 'var(--ag-radius)' }}
          onPointerEnter={e => { if (trigger === 'hover' && e.pointerType === 'mouse') setActive(i); }}
          onFocus={() => setActive(i)}
          onClick={() => activate(i)} onKeyDown={e => onKey(e, i)}>
          <PosterImage src={item.image} alt="" draggable={false} loading="lazy" />
          <div className="ag-shade" />
          <span className="ag-vlabel" aria-hidden="true">{item.label}</span>
          <div className="ag-label"><b>{item.label}</b>{item.sublabel && <span>{item.sublabel}</span>}</div>
          <span className="ag-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5.14v13.72c0 .78.85 1.26 1.52.85l10.3-6.86a1.02 1.02 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" /></svg></span>
        </div>
      ))}
    </div>
  );
}
