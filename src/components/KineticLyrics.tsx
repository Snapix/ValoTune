import { useEffect, useMemo, useRef, type CSSProperties } from 'react';

type KineticWord = { text: string; start: number | null; end: number | null; lineIndex: number };
export type KineticLine = { time: number | null; text: string; words?: Array<{ text: string; start: number; end: number }> };

const PALETTE = ['#a78bfa', '#38bdf8', '#f472b6', '#34d399', '#fbbf24', '#fb7185', '#22d3ee'];
const seeded = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
function buildWords(lines: KineticLine[]): KineticWord[] {
  const result: KineticWord[] = [];
  lines.forEach((line, lineIndex) => {
    if (line.words?.length) {
      line.words.forEach(word => result.push({
        text: word.text,
        start: Number.isFinite(word.start) ? word.start : null,
        end: Number.isFinite(word.end) ? word.end : null,
        lineIndex,
      }));
      return;
    }
    const tokens = line.text.trim().split(/\s+/u).filter(Boolean);
    if (!tokens.length) return;
    const nextTime = lines.slice(lineIndex + 1).find(item => item.time !== null)?.time;
    const duration = line.time === null ? null : Math.max(1.2, Math.min(7, (nextTime ?? line.time + 3.2) - line.time));
    const step = duration === null ? null : duration / tokens.length;
    tokens.forEach((text, index) => result.push({
      text,
      start: line.time === null || step === null ? null : line.time + step * index,
      end: line.time === null || step === null ? null : line.time + step * (index + 1),
      lineIndex,
    }));
  });
  return result;
}

export default function KineticLyrics({ lines, time, syncOffset = 0, onSeek }: {
  lines: KineticLine[];
  time: number;
  syncOffset?: number;
  onSeek: (seconds: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wordRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const words = useMemo(() => buildWords(lines), [lines]);
  const currentTime = time + syncOffset / 1000;
  const hasTiming = words.some(word => word.start !== null);
  let activeIndex = 0;
  if (hasTiming) {
    let low = 0, high = words.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (words[mid].start !== null && words[mid].start! <= currentTime) {
        activeIndex = mid;
        low = mid + 1;
      } else high = mid - 1;
    }
  }
  const visible = useMemo(() => {
    const start = Math.max(0, activeIndex - 9);
    const end = Math.min(words.length, activeIndex + 10);
    return words.slice(start, end).map((word, offset) => ({ ...word, index: start + offset }));
  }, [words, activeIndex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const app = document.querySelector('.app');
    const reduced = () => media.matches || app?.getAttribute('data-reduce-motion') === 'true';
    let width = 0, height = 0, frame = 0, lastDraw = 0;
    const particles = Array.from({ length: 34 }, (_, index) => ({
      x: seeded(index + 1), y: seeded(index + 81), speed: 0.018 + seeded(index + 141) * 0.035,
      radius: 0.5 + seeded(index + 211) * 1.35, alpha: 0.16 + seeded(index + 301) * 0.36,
    }));
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = rect.width; height = rect.height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const draw = (now: number) => {
      if (reduced() || document.visibilityState !== 'visible') { frame = 0; return; }
      frame = requestAnimationFrame(draw);
      if (now - lastDraw < 40) return;
      lastDraw = now;
      context.clearRect(0, 0, width, height);
      for (const particle of particles) {
        particle.y += particle.speed;
        if (particle.y > 1.04) { particle.y = -0.04; particle.x = seeded(now + particle.radius * 1000); }
        context.globalAlpha = particle.alpha;
        context.fillStyle = '#dbeafe';
        context.beginPath();
        context.arc(particle.x * width, particle.y * height, particle.radius, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
    };
    const start = () => {
      if (!frame && !reduced() && document.visibilityState === 'visible') frame = requestAnimationFrame(draw);
    };
    const onPreferenceChange = () => { if (reduced()) stop(); else start(); };
    const onVisibilityChange = () => { if (document.visibilityState === 'visible') start(); else stop(); };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    const appObserver = app ? new MutationObserver(onPreferenceChange) : null;
    appObserver?.observe(app!, { attributes: true, attributeFilter: ['data-reduce-motion'] });
    media.addEventListener('change', onPreferenceChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    start();
    return () => {
      stop();
      observer.disconnect();
      appObserver?.disconnect();
      media.removeEventListener('change', onPreferenceChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    wordRefs.current.forEach((element, index) => {
      if (!element) return;
      const word = visible[index];
      if (!word) return;
      const distance = word.index - activeIndex;
      const viewport = element.closest('.kinetic-viewport');
      const bounds = viewport?.getBoundingClientRect();
      const spreadX = (bounds?.width ?? 900) * 0.43;
      const spreadY = (bounds?.height ?? 420) * 0.38;
      // Each lyric gets a stable point in the 3D volume; the active word
      // travels to the camera while surrounding words remain scattered in depth.
      const x = distance === 0 ? 0 : (seeded(word.index + 41) * 2 - 1) * spreadX;
      const y = distance === 0 ? 0 : (seeded(word.index + 97) * 2 - 1) * spreadY;
      const z = distance === 0 ? 0 : -Math.abs(distance) * 360;
      const rotateY = distance === 0 ? 0 : (seeded(word.index + 17) * 2 - 1) * 38;
      const rotateX = distance === 0 ? 0 : (seeded(word.index + 53) * 2 - 1) * 24;
      const scale = distance === 0 ? 1 : Math.max(.34, 1 - Math.abs(distance) * .045);
      element.style.transform = `translate(-50%,-50%) translate3d(${x}px, ${y}px, ${z}px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale(${scale})`;
      element.style.opacity = String(distance === 0 ? 1 : Math.max(.1, .82 - Math.abs(distance) * .065));
      element.style.zIndex = String(100 - Math.abs(distance));
    });
  }, [visible, activeIndex, hasTiming, currentTime, words]);

  if (!words.length) {
    return <div className="kinetic-empty"><span>♫</span><b>No lyrics to animate</b><p>Choose another lyrics source or try again.</p></div>;
  }

  const active = words[activeIndex];
  const finalEnd = words[words.length - 1]?.end ?? null;
  const progress = hasTiming && finalEnd !== null && finalEnd > 0 ? Math.min(1, Math.max(0, currentTime / finalEnd)) : 0;
  const activeLine = lines[active?.lineIndex ?? 0];

  return <section className="kinetic-stage" aria-label="3D kinetic lyrics">
    <canvas ref={canvasRef} className="kinetic-dust" aria-hidden="true" />
    <div className="kinetic-ambient" aria-hidden="true" />
    <div className="kinetic-topline"><span>VALOTUNE / KINETIC</span><span>{hasTiming ? 'SYNCED MOTION' : 'UNSYNCED LYRICS'}</span></div>
    <div className="kinetic-viewport">
      <div className="kinetic-word-field">
        {visible.map((word, index) => {
          const distance = word.index - activeIndex;
          const color = PALETTE[word.index % PALETTE.length];
          return <button
            key={`${word.lineIndex}-${word.index}-${word.text}`}
            ref={element => { wordRefs.current[index] = element; }}
            type="button"
            className={`kinetic-word${distance === 0 ? ' is-active' : ''}`}
            style={{ color, '--word-color': color } as CSSProperties}
            onClick={() => { if (word.start !== null) onSeek(word.start); }}
            disabled={word.start === null}
            aria-label={word.start === null ? word.text : `Seek to ${word.text}`}
          >{word.text}</button>;
        })}
      </div>
    </div>
    <div className="kinetic-caption">
      <span className="kinetic-caption-label">CURRENT LINE</span>
      <p>{activeLine?.text || active?.text || ''}</p>
      <small>{hasTiming ? 'Tap a word to jump to that moment' : 'Word timing is not available for this track'}</small>
    </div>
    <div className="kinetic-progress" aria-hidden="true"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
  </section>;
}
