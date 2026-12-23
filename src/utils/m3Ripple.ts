const RIPPLE_SELECTOR = [
  '.m3-btn',
  '.btn',
  '.search button',
  '.notice button',
  '.chip-row button',
  '.recent-terms button',
  '.discover-empty button',
  '.filter-tabs button',
  '.fs-close',
  '.m3p-close',
  '.m3p-tabs button',
  '.onboard-actions button',
  '.onboard-buddy-actions button',
  '.download-action',
  '.settings-mobile-back',
  '.settings-stepper button',
  '.lyrics-retry',
  '.play-btn',
  '.settings-rail > button',
  '.playlist-picker-list > button',
  '.discover-search-submit',
  '.discover-tonal-btn',
  '.discover-chip-label',
  '.discover-dropdown-row',
  '.discover-genre-tile',
  '.discover-artist-card',
  '.buddy-commands-btn',
  '.buddy-quick-btn',
  '.buddy-category-tabs button',
  '.buddy-catalog-item',
  '.buddy-icon-btn',
  '.buddy-ai-action',
  '.buddy-wake-btn',
].join(',');

/**
 * Installs a lightweight delegated radial ripple listener for M3 Expressive buttons.
 * Skips controls that manage their own ripples (e.g. `.m3p-rbtn`) and respects reduced motion.
 */
export function installM3Ripple(): () => void {
  if (typeof document === 'undefined') return () => {};

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (document.querySelector('.app[data-reduce-motion="true"]')) return;

    const target = event.target as HTMLElement | null;
    const btn = target?.closest<HTMLElement>(RIPPLE_SELECTOR);
    if (!btn || btn.classList.contains('m3p-rbtn') || (btn as HTMLButtonElement).disabled) return;

    const rect = btn.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const size = Math.max(rect.width, rect.height);
    const ripple = document.createElement('span');
    ripple.className = 'm3-ripple';
    ripple.setAttribute('aria-hidden', 'true');
    ripple.style.width = `${size}px`;
    ripple.style.height = `${size}px`;
    ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
    ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
    btn.appendChild(ripple);
    window.setTimeout(() => ripple.remove(), 520);
  };

  document.addEventListener('pointerdown', onPointerDown, { passive: true });
  return () => document.removeEventListener('pointerdown', onPointerDown);
}
