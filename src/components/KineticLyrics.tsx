import { useEffect, useMemo, useRef, type CSSProperties } from 'react';

type KineticWord = { text: string; start: number | null; end: number | null; lineIndex: number; index: number };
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
      line.words.forEach(word => {
        const start = Number.isFinite(word.start) ? Math.max(0, word.start) : null;
        const end = Number.isFinite(word.end) && word.end >= (start ?? 0) ? word.end : null;
        result.push({ text: word.text, start, end, lineIndex, index: 0 });
      });
      return;
    }
    const tokens = line.text.trim().split(/\s+/u).filter(Boolean);
    if (!tokens.length) return;
    const nextTime = lines.slice(lineIndex + 1).find(item => item.time !== null)?.time;
    const duration = line.time === null ? null : Math.max(0.25, Math.min(7, (nextTime ?? line.time + 3.2) - line.time));
    const step = duration === null ? null : duration / tokens.length;
    tokens.forEach((text, index) => result.push({
      text,
      start: line.time === null || step === null ? null : line.time + step * index,
      end: line.time === null || step === null ? null : line.time + step * (index + 1),
      lineIndex,
      index: 0,
    }));
  });

  // Providers can return overlapping or slightly out-of-order word timings.
  // A sorted timeline makes the active-word lookup deterministic.
  result.sort((a, b) => {
    if (a.start === null && b.start === null) return a.lineIndex - b.lineIndex;
    if (a.start === null) return 1;
    if (b.start === null) return -1;
    return a.start - b.start || a.lineIndex - b.lineIndex;
  });
  return result.map((word, index) => ({ ...word, index }));
}

export default function KineticLyrics({ lines, time, syncOffset = 0, onSeek }: {
  lines: KineticLine[];
  time: number;
  syncOffset?: number;
  onSeek: (seconds: number) => void;
}) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const wordRefs = useRef(new Map<number, HTMLButtonElement>());
  const words = useMemo(() => buildWords(lines), [lines]);
  const currentTime = Math.max(0, time + syncOffset / 1000);
  const hasTiming = words.some(word => word.start !== null);

  const activeIndex = useMemo(() => {
    if (!words.length || !hasTiming) return 0;
    let low = 0, high = words.length - 1, result = 0;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (words[mid].start !== null && words[mid].start! <= currentTime) {
        result = mid;
        low = mid + 1;
      } else high = mid - 1;
    }
    return result;
  }, [words, hasTiming, currentTime]);

  const activeWord = words[activeIndex];
  const visible = useMemo(() => {
    const start = Math.max(0, activeIndex - 8);
    const end = Math.min(words.length, activeIndex + 9);
    return words.slice(start, end);
  }, [words, activeIndex]);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;

    const active = words[activeIndex];
    const duration = active && active.start !== null && active.end !== null
      ? Math.max(0.08, active.end - active.start)
      : 0.3;
    // The camera follows the lyric at a tempo-aware rate; the lyric coordinates never change.
    const motionMs = Math.round(Math.max(65, Math.min(145, duration * 260)));
    const viewport = field.parentElement;
    const bounds = viewport?.getBoundingClientRect();
    const spreadX = Math.max(240, (bounds?.width ?? 900) * 0.72);
    const spreadY = Math.max(130, (bounds?.height ?? 420) * 0.62);
    const pointFor = (index: number) => ({
      x: (seeded(index + 41) * 2 - 1) * spreadX,
      y: (seeded(index + 97) * 2 - 1) * spreadY,
      z: -index * 155,
    });

    // Fixed world-space positions: these values depend only on the word index.
    visible.forEach(word => {
      const element = wordRefs.current.get(word.index);
      if (!element) return;
      const point = pointFor(word.index);
      const rotateY = (seeded(word.index + 17) * 2 - 1) * 24;
      const rotateX = (seeded(word.index + 53) * 2 - 1) * 16;
      element.style.transitionDuration = '0ms';
      element.style.transform = 'translate(-50%,-50%) translate3d(' + point.x + 'px,' + point.y + 'px,' + point.z + 'px) rotateX(' + rotateX + 'deg) rotateY(' + rotateY + 'deg) scale(' + Math.max(.58, 1 - Math.abs(word.index - activeIndex) * .035) + ')';
      element.style.opacity = String(Math.max(.08, .68 - Math.abs(word.index - activeIndex) * .065));
      element.style.zIndex = String(100 - Math.abs(word.index - activeIndex));
      element.style.pointerEvents = Math.abs(word.index - activeIndex) > 5 ? 'none' : 'auto';
    });

    // Move the camera rig, not the text, so the selected word arrives at screen centre.
    const target = pointFor(activeIndex);
    field.style.transitionDuration = motionMs + 'ms';
    field.style.transform = 'translate3d(' + (-target.x) + 'px,' + (-target.y) + 'px,' + (activeIndex * 155) + 'px)';
  }, [visible, activeIndex, words]);

  if (!words.length) {
    return <div className="kinetic-empty"><span>♫</span><b>No lyrics to animate</b><p>Choose another lyrics source or try again.</p></div>;
  }

  const finalEnd = words.reduce((end, word) => Math.max(end, word.end ?? 0), 0);
  const progress = hasTiming && finalEnd > 0 ? Math.min(1, Math.max(0, currentTime / finalEnd)) : 0;

  return <section className="kinetic-stage" aria-label="3D kinetic lyrics">
    <div className="kinetic-ambient" aria-hidden="true" />
    <div className="kinetic-viewport">
      <div ref={fieldRef} className="kinetic-word-field">
        {visible.map(word => {
          const distance = word.index - activeIndex;
          const color = PALETTE[word.index % PALETTE.length];
          return <button
            key={word.index}
            ref={element => {
              if (element) wordRefs.current.set(word.index, element);
              else wordRefs.current.delete(word.index);
            }}
            type="button"
            className={`kinetic-word${distance === 0 ? ' is-active' : ''}`}
            style={{ color, '--word-color': color } as CSSProperties}
            onClick={() => { if (word.start !== null) onSeek(word.start); }}
            disabled={word.start === null}
            aria-current={distance === 0 ? 'true' : undefined}
            aria-label={word.start === null ? word.text : `Seek to ${word.text}`}
          >{word.text}</button>;
        })}
      </div>
    </div>
    <div className="kinetic-progress" aria-hidden="true"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
  </section>;
}
