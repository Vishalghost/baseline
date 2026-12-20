import { Check } from 'lucide-react';
import type { Tenancy } from '../../lib/api';

const STEPS = ['Move-in', 'Move-out', 'Review', 'Report'] as const;

/** How many of the four steps are done, and so which one is current. */
export function stepsDone(t: Tenancy): number {
  const sealed = (kind: 'MOVE_IN' | 'MOVE_OUT') => t.inspections.some((i) => i.kind === kind && i.capturedAt);
  if (t.status === 'REPORT_ISSUED') return 4;
  if (!sealed('MOVE_IN')) return 0;
  if (!sealed('MOVE_OUT')) return 1;
  return 2;
}

export function Stepper({ tenancy }: { tenancy: Tenancy }) {
  const done = stepsDone(tenancy);
  return (
    <ol className="stepper" aria-label="Progress">
      {STEPS.map((label, n) => {
        const state = n < done ? 'done' : n === done ? 'current' : 'todo';
        return (
          <li key={label} className={`stepper__step stepper__step--${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="stepper__dot" aria-hidden="true">{state === 'done' && <Check size={12} strokeWidth={3} />}</span>
            <span className="stepper__label">
              {label}
              <span className="sr-only">{state === 'done' ? ' (done)' : state === 'current' ? ' (current)' : ''}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
