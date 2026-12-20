import { ArrowRight } from 'lucide-react';
import { DEMO_REGION_PROFILES, type DemoRegion } from '../../domain/actor';
import { ROLE_LABEL, type Role } from '../../domain/roles';
import { Avatar, RoleBadge } from '../../components/Avatar';

/** A demo account for a given market. Same look as DemoCard, which is India-only; the US card names its market. */
export function RegionDemoCard({ role, region, onPick }: { role: Role; region: DemoRegion; onPick: (role: Role, region: DemoRegion) => void }) {
  const p = DEMO_REGION_PROFILES[region][role];
  const marketLabel = region === 'US' ? `US ${ROLE_LABEL[role].toLowerCase()}` : ROLE_LABEL[role];
  return (
    <button type="button" className={`demo-card demo-card--${role}`} onClick={() => onPick(role, region)}>
      <Avatar initials={p.initials} role={role} size="lg" />
      <span className="demo-card__body">
        <span className="demo-card__title">Continue as {p.name.split(' ')[0]} — {marketLabel}</span>
        <span className="demo-card__blurb">{p.blurb}</span>
        <RoleBadge role={role} />
      </span>
      <ArrowRight size={20} strokeWidth={1.75} aria-hidden="true" className="demo-card__go" />
    </button>
  );
}
