import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';

interface Props {
  before: ReactNode;
  after: ReactNode;
  /** Initial position, 0 to 100: the share of the picture that shows the before frame. */
  initial?: number;
}

const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n)));

/**
 * Before/after reveal. A native range input sits invisibly over the picture, so pointer drag,
 * touch and focus all work without custom event code; arrow keys, Page keys, Home and End are
 * handled explicitly so the step sizes are predictable.
 */
export function RevealSlider({ before, after, initial = 50 }: Props) {
  const [pos, setPos] = useState(clamp(initial));
  const hintId = useId();

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const step = e.shiftKey ? 1 : 5;
    let next: number | null = null;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = pos - step;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = pos + step;
    else if (e.key === 'PageDown') next = pos - 20;
    else if (e.key === 'PageUp') next = pos + 20;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 100;
    if (next === null) return;
    e.preventDefault();
    setPos(clamp(next));
  };

  return (
    <div className="reveal" style={{ ['--pos' as string]: `${pos}%` }}>
      <div className="reveal__layer">{before}</div>
      <div className="reveal__layer reveal__after">{after}</div>
      <span className="reveal__tag reveal__tag--before" aria-hidden="true">Before</span>
      <span className="reveal__tag reveal__tag--after" aria-hidden="true">After</span>
      <span className="reveal__handle" aria-hidden="true"><span className="reveal__grip" /></span>
      <input
        type="range"
        className="reveal__input"
        min={0}
        max={100}
        step={1}
        value={pos}
        aria-label="Reveal before / after"
        aria-valuetext={`${pos}% before, ${100 - pos}% after`}
        aria-describedby={hintId}
        onChange={(e) => setPos(clamp(Number(e.target.value)))}
        onKeyDown={onKeyDown}
      />
      <span id={hintId} className="sr-only">Drag, or use the arrow keys, to move the divider between the move-in and move-out frame.</span>
    </div>
  );
}
