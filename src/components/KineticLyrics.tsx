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
    const duration = line.time === null ? null : Math.max(0.25, Math.min(7, (nextTime ?? line.time + 3.2) - line.time));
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
  const fieldRef = useRef<HTMLDivElement>(null);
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
    const field = fieldRef.current;
    if (!field) return;

    const viewport = field.closest('.kinetic-viewport');
    const bounds = viewport?.getBoundingClientRect();
    const spreadX = Math.max(180, (bounds?.width ?? 900) * 0.72);
    const spreadY = Math.max(100, (bounds?.height ?? 420) * 0.62);
    const pointFor = (index: number) => ({
      x: (seeded(index + 41) * 2 - 1) * spreadX,
      y: (seeded(index + 97) * 2 - 1) * spreadY,
      z: -index * 150,
    });

    const activeWord = words[activeIndex];
    const wordDuration = activeWord?.start !== null && activeWord?.end !== null
      ? Math.max(0.08, activeWord.end - activeWord.start)
      : 0.32;
    // Motion must finish well before the next word on rapid vocals.
    const motionMs = Math.round(Math.max(55, Math.min(170, wordDuration * 300)));
    field.style.transitionDuration = motionMs + 'ms';

    wordRefs.current.forEach((element, index) => {
      if (!element) return;
      const word = visible[index];
      if (!word) return;
      const point = pointFor(word.index);
      const distance = word.index - activeIndex;
      const rotateY = distance === 0 ? 0 : (seeded(word.index + 17) * 2 - 1) * 30;
      const rotateX = distance === 0 ? 0 : (seeded(word.index + 53) * 2 - 1) * 20;

      // Keep the active lyric on the camera's optical centre.
      const x = distance === 0 ? 0 : point.x;
      const y = distance === 0 ? 0 : point.y;
      const z = distance === 0 ? 0 : point.z;
      element.style.transitionDuration = motionMs + 'ms';
      if (distance === 0) element.style.animationDuration = motionMs + 'ms';
      element.style.transform = 'translate(-50%,-50%) translate3d(' + x + 'px, ' + y + 'px, ' + z + 'px) rotateX(' + rotateX + 'deg) rotateY(' + rotateY + 'deg)';
      element.style.opacity = String(distance === 0 ? 1 : Math.max(.12, .72 - Math.abs(distance) * .055));
      element.style.zIndex = String(100 - Math.abs(distance));
    });

    const target = pointFor(activeIndex);
    field.style.transform = 'translate3d(' + (-target.x) + 'px, ' + (-target.y) + 'px, ' + (activeIndex * 150) + 'px) scale(1.25)';
  }, [visible, activeIndex, hasTiming, currentTime, words]);

  if (!words.length) {
    return <div className="kinetic-empty"><span>♫</span><b>No lyrics to animate</b><p>Choose another lyrics source or try again.</p></div>;
  }

  const active = words[activeIndex];
  const finalEnd = words[words.length - 1]?.end ?? null;
  const progress = hasTiming && finalEnd !== null && finalEnd > 0 ? Math.min(1, Math.max(0, currentTime / finalEnd)) : 0;

  return <section className="kinetic-stage" aria-label="3D kinetic lyrics">
    <div className="kinetic-ambient" aria-hidden="true" />
    <div className="kinetic-viewport">
      <div ref={fieldRef} className="kinetic-word-field">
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
    <div className="kinetic-progress" aria-hidden="true"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
  </section>;
}
