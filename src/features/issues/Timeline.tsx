import { Check, CircleDot, Flag, MessageSquare, ThumbsUp, Wrench, type LucideIcon } from 'lucide-react';
import type { Country, IssueEvent, IssueStatus } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { useNow } from '../../lib/useLive';
import { STATUS_LABEL, StatusChip, fixerLine, relativeTime } from './IssueBits';

const STATUS_ICON: Record<IssueStatus, LucideIcon> = {
  NEW: CircleDot,
  ACKNOWLEDGED: ThumbsUp,
  FIXER_CALLED: Wrench,
  RESOLVED: Check,
};

function iconFor(e: IssueEvent): LucideIcon {
  if (e.kind === 'REPORTED') return Flag;
  if (e.kind === 'MESSAGE') return MessageSquare;
  return STATUS_ICON[e.status];
}

/**
 * The issue's history, oldest first: the report, each status change (with the note and the named fixer) and
 * the messages between landlord and tenant. Messages are chat bubbles; the viewer's own sit on the right.
 */
export function Timeline({ events, viewer, market }: { events: IssueEvent[]; viewer: 'landlord' | 'tenant'; market?: Country }) {
  const now = useNow();
  return (
    <ol className="timeline" aria-label="Activity timeline" aria-live="polite" aria-relevant="additions">
      {events.map((e) => {
        const Icon = iconFor(e);
        const own = e.by === viewer;
        const who = own ? 'You' : e.byName;
        return (
          <li key={e.id} className={`timeline__item timeline__item--${e.kind.toLowerCase()}${own ? ' timeline__item--own' : ''}`}>
            <span className={`timeline__marker timeline__marker--${e.by}`} aria-hidden="true">
              <Icon size={16} strokeWidth={2} />
            </span>
            <div className="timeline__body">
              <p className="timeline__meta">
                <strong>{who}</strong>
                <span className="muted">
                  {' · '}
                  <time dateTime={e.at} title={formatDateTime(e.at, market)}>{relativeTime(e.at, now, market)}</time>
                </span>
              </p>
              {e.kind === 'REPORTED' && <p className="timeline__text">Reported the problem.</p>}
              {e.kind === 'STATUS' && (
                <div className="timeline__text stack stack--tight">
                  <p className="timeline__status">
                    <span className="sr-only">Status changed to </span>
                    <StatusChip status={e.status} />
                  </p>
                  {e.fixer && <p className="timeline__fixer"><Wrench size={16} strokeWidth={1.75} aria-hidden="true" /> {fixerLine(e.fixer)}</p>}
                  {e.note && <p className="timeline__note prewrap">{e.note}</p>}
                  {!e.fixer && !e.note && <p className="muted small">{STATUS_LABEL[e.status]} by {e.byName}.</p>}
                </div>
              )}
              {e.kind === 'MESSAGE' && <p className="bubble prewrap">{e.text}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
