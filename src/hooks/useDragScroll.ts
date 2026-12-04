import { useEffect, useRef } from 'react';

/**
 * Drag-to-scroll for horizontal shelves. Mouse wheel / trackpad scrolling is intentionally
 * NOT handled (the element is overflow:hidden), so the page scrolls normally and
 * shelves only move when you drag them (mouse, pen or touch) with a little momentum.
 */
export function useDragScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let down = false, moved = false, id = -1, startX = 0, startLeft = 0, lastX = 0, lastT = 0, vel = 0, raf = 0;
    const stop = () => cancelAnimationFrame(raf);
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      stop(); down = true; moved = false; id = e.pointerId;
      startX = lastX = e.clientX; startLeft = el.scrollLeft; lastT = performance.now(); vel = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (!down || e.pointerId !== id) return;
      const dx = e.clientX - startX;
      if (!moved) {
        if (Math.abs(dx) < 5) return;
        moved = true; el.classList.add('is-dragging');
        try { el.setPointerCapture(id); } catch { /* ignore */ }
      }
      el.scrollLeft = startLeft - dx;
      const now = performance.now(), dt = now - lastT;
      if (dt > 0) vel = vel * 0.75 + ((lastX - e.clientX) / dt) * 0.25;
      lastX = e.clientX; lastT = now;
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== id) return;
      down = false; el.classList.remove('is-dragging');
      if (!moved) return;
      let v = vel * 16;
      const tick = () => { el.scrollLeft += v; v *= 0.94; if (Math.abs(v) > 0.3) raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
    };
    const onClick = (e: MouseEvent) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } };
    const noDrag = (e: Event) => e.preventDefault();
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('click', onClick, true);
    el.addEventListener('dragstart', noDrag);
    return () => {
      stop();
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('click', onClick, true);
      el.removeEventListener('dragstart', noDrag);
    };
  }, []);
  return ref;
}
