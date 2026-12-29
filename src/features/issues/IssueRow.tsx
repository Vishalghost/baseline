import { Link } from 'react-router-dom';
import type { Country, Issue } from '../../lib/api';
import { CategoryChip, StatusChip, UrgencyBadge, when } from './IssueBits';

/** One compact line for an issue, used on the dashboard and the tenancy page. */
export function IssueRow({ issue, landlord, where, market }: { issue: Issue; landlord: boolean; where?: string; market?: Country }) {
  return (
    <li className="issue-row">
      <div className="issue-row__main">
        {landlord && !issue.readByLandlord && <span className="unread-dot" role="img" aria-label="Unread" />}
        <Link to={`/issues/${issue.id}`}>{issue.title}</Link>
        <span className="muted small">{[issue.room, where, when(issue.createdAt, market)].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="chip-row">
        {landlord ? <UrgencyBadge urgency={issue.triage.urgency} /> : <CategoryChip category={issue.triage.category} />}
        <StatusChip status={issue.status} />
      </div>
    </li>
  );
}
