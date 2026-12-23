import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as RKeyboardEvent, PointerEvent as RPointerEvent } from 'react';
import gsap from 'gsap';
import PosterImage from './PosterImage';
import './DepthCarousel.css';

export interface DepthCarouselItem { image: string; alt?: string; label?: string; sublabel?: string }
export interface DepthCarouselProps {
  items: DepthCarouselItem[];
  depth?: number; spread?: number; tilt?: number;
  /** 'center' = cover-flow (cards face the middle); 'left' / 'right' = every card leans the same way. */
  tiltDirection?: 'left' | 'right' | 'center';
  perspective?: number; visibleCards?: number; falloff?: number; blur?: number;
  autoplay?: boolean; autoplayDelay?: number; loop?: boolean;
  cardHeight?: number; radius?: number; ease?: string; defaultIndex?: number;
  /** Fired when the already-centred card is clicked / Enter is pressed. */
  onSelect?: (index: number) => void;
  onChange?: (index: number) => void;
  className?: string;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 3D depth carousel. Drag (mouse / touch / pen) to move — the mouse wheel is deliberately ignored. */
export default function DepthCarousel({
  items, depth = 220, spread = 220, tilt = 26, tiltDirection = 'center', perspective = 2400,
  visibleCards = 6, falloff = 0.17, blur = 8, autoplay = false, autoplayDelay = 3600, loop = true,
  cardHeight = 300, radius = 25, ease = 'back.out(1.4)', defaultIndex = 0, onSelect, onChange, className = ''
}: DepthCarouselProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cards = useRef<Array<HTMLDivElement | null>>([]);
  const pos = useRef({ v: defaultIndex });
  const [geo, setGeo] = useState({ w: 0, h: 0 });
  const [active, setActive] = useState(defaultIndex);
  const activeRef = useRef(defaultIndex);
  const drag = useRef({ on: false, moving: false, id: -1, x: 0, v0: 0, lastX: 0, lastT: 0, vel: 0 });
  const suppress = useRef(false);
  const lastTouch = useRef(0);
  const hovering = useRef(false);
  const inView = useRef(true);
  const n = items.length;
  const cfg = useRef({ depth, spread, tilt, tiltDirection, visibleCards, falloff, blur, loop, n, geo, ease });
  cfg.current = { depth, spread, tilt, tiltDirection, visibleCards, falloff, blur, loop, n, geo, ease };
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const scaleOf = () => clamp(cfg.current.geo.w / 1100, 0.42, 1);

  const render = useCallback(() => {
    const c = cfg.current;
    if (!c.n) return;
    const s = clamp(c.geo.w / 1100, 0.42, 1);
    const edge = c.loop ? Math.min(c.visibleCards / 2, c.n / 2) : c.visibleCards / 2;
    cards.current.forEach((el, i) => {
      if (!el) return;
      let o = i - pos.current.v;
      if (c.loop) o = mod(o + c.n / 2, c.n) - c.n / 2;
      const a = Math.abs(o);
      const fade = clamp((edge - a) * 2, 0, 1);
      const sc = Math.max(0.35, 1 - c.falloff * a);
      const rot = c.tiltDirection === 'center' ? -clamp(o, -1, 1) * c.tilt : (c.tiltDirection === 'right' ? 1 : -1) * c.tilt * Math.min(a, 1);
      el.style.transform = `translate3d(${o * c.spread * s}px,0,${-a * c.depth * s}px) rotateY(${rot}deg) scale(${sc})`;
      el.style.opacity = String(fade);
      el.style.filter = a < 0.02 ? 'none' : `blur(${((c.blur * Math.min(a, 3)) / 3).toFixed(2)}px) brightness(${(1 - Math.min(a, 3) * 0.1).toFixed(2)})`;
      el.style.zIndex = String(1000 - Math.round(a * 10));
      el.style.pointerEvents = fade > 0.05 ? 'auto' : 'none';
      el.dataset.active = a < 0.5 ? 'true' : 'false';
      el.tabIndex = a < 0.5 ? 0 : -1;
    });
    const act = c.loop ? mod(Math.round(pos.current.v), c.n) : clamp(Math.round(pos.current.v), 0, c.n - 1);
    if (act !== activeRef.current) { activeRef.current = act; setActive(act); onChangeRef.current?.(act); }
  }, []);

  const goTo = useCallback((target: number) => {
    const c = cfg.current;
    const t = c.loop ? target : clamp(target, 0, c.n - 1);
    gsap.killTweensOf(pos.current);
    gsap.to(pos.current, { v: t, duration: 0.85, ease: c.ease, onUpdate: render });
  }, [render]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setGeo({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const io = new IntersectionObserver(([entry]) => { inView.current = entry.isIntersecting; }, { threshold: 0.1 });
    io.observe(el);
    return () => { ro.disconnect(); io.disconnect(); gsap.killTweensOf(pos.current); };
  }, []);

  useEffect(() => { render(); }, [render, geo, n, depth, spread, tilt, tiltDirection, falloff, blur, visibleCards, loop]);

  useEffect(() => {
    if (!autoplay || n < 2) return;
    const id = window.setInterval(() => {
      if (hovering.current || drag.current.on || document.hidden || !inView.current || Date.now() - lastTouch.current < 5000) return;
      const base = Math.round(pos.current.v);
      goTo(cfg.current.loop || base < n - 1 ? base + 1 : 0);
    }, autoplayDelay);
    return () => window.clearInterval(id);
  }, [autoplay, autoplayDelay, n, goTo]);

  const onPointerDown = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const d = drag.current;
    d.on = true; d.moving = false; d.id = e.pointerId; d.x = d.lastX = e.clientX;
    d.lastT = performance.now(); d.v0 = pos.current.v; d.vel = 0; lastTouch.current = Date.now();
  };
  const onPointerMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d.on || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    if (!d.moving) {
      if (Math.abs(dx) < 6) return;
      d.moving = true; gsap.killTweensOf(pos.current);
      try { rootRef.current?.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      if (rootRef.current) rootRef.current.dataset.drag = 'true';
    }
    const unit = Math.max(60, cfg.current.spread * scaleOf() * 0.8);
    let v = d.v0 - dx / unit;
    if (!cfg.current.loop) v = clamp(v, -0.4, cfg.current.n - 0.6);
    const now = performance.now(), dt = now - d.lastT;
    if (dt > 0) d.vel = d.vel * 0.8 + ((-(e.clientX - d.lastX) / unit / dt) * 1000) * 0.2;
    d.lastX = e.clientX; d.lastT = now;
    pos.current.v = v; render();
  };
  const endDrag = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d.on || e.pointerId !== d.id) return;
    d.on = false;
    if (!d.moving) return;
    d.moving = false;
    if (rootRef.current) delete rootRef.current.dataset.drag;
    suppress.current = true;
    window.setTimeout(() => { suppress.current = false; }, 60);
    goTo(Math.round(pos.current.v + clamp(d.vel, -6, 6) * 0.25));
  };
  const clickCard = (i: number) => {
    if (suppress.current) return;
    lastTouch.current = Date.now();
    const base = Math.round(pos.current.v);
    const half = Math.floor(n / 2);
    const o = loop ? mod(i - base + half, n) - half : i - base;
    if (o === 0) onSelect?.(i); else goTo(base + o);
  };
  const onKeyDown = (e: RKeyboardEvent) => {
    const base = Math.round(pos.current.v);
    if (e.key === 'ArrowRight') { e.preventDefault(); lastTouch.current = Date.now(); goTo(base + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); lastTouch.current = Date.now(); goTo(base - 1); }
    else if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement).dataset.active === 'true') { e.preventDefault(); onSelect?.(activeRef.current); }
  };

  const widthScale = geo.w ? clamp(geo.w / 720, 0.78, 1) : 1;
  const rawH = Math.min(cardHeight * widthScale, geo.h ? geo.h * 0.93 : cardHeight);
  const cw = geo.w ? Math.min(rawH * 0.88, geo.w * 0.72) : rawH * 0.88;
  const ch = cw / 0.88;
  return (
    <div ref={rootRef} className={`depth-carousel ${className}`} role="region" aria-roledescription="carousel" aria-label="Song picker"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
      onPointerEnter={e => { if (e.pointerType === 'mouse') hovering.current = true; }}
      onPointerLeave={() => { hovering.current = false; }}
      onKeyDown={onKeyDown}
      style={{ '--dc-perspective': `${perspective}px` } as React.CSSProperties}>
      <div className="dc-stage">
        {items.map((item, i) => (
          <div key={i} ref={el => { cards.current[i] = el; }} className="dc-card" role="button" aria-label={item.alt || item.label || `Item ${i + 1}`}
            aria-current={i === active ? 'true' : undefined} onClick={() => clickCard(i)}
            style={{ width: cw, height: ch, marginLeft: -cw / 2, marginTop: -ch / 2, borderRadius: radius }}>
            <PosterImage src={item.image} alt="" draggable={false} loading={i < 4 ? 'eager' : 'lazy'} />
            {(item.label || item.sublabel) && <div className="dc-cap"><b>{item.label}</b>{item.sublabel && <span>{item.sublabel}</span>}</div>}
            <span className="dc-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 5.14v13.72c0 .78.85 1.26 1.52.85l10.3-6.86a1.02 1.02 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" /></svg></span>
          </div>
        ))}
      </div>
    </div>
  );
}
