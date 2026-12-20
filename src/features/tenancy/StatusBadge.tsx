import type { Tenancy } from '../../lib/api';

const MAP: Record<Tenancy['status'], [string, string]> = {
  ACTIVE: ['Move-out pending', 'badge--neutral'],
  MOVE_OUT_REVIEW: ['Review needed', 'badge--warn'],
  REPORT_ISSUED: ['Report issued', 'badge--ok'],
};

export function StatusBadge({ status }: { status: Tenancy['status'] }) {
  const [label, cls] = MAP[status];
  return <span className={`badge ${cls}`}>{label}</span>;
}
