import { ArrowRight } from 'lucide-react';
import { DEMO_PROFILES } from '../domain/actor';
import { ROLE_LABEL, type Role } from '../domain/roles';
import { Avatar, RoleBadge } from './Avatar';

/** One-click demo account. The whole card is the button, so its name is the sentence a person would say. */
export function DemoCard({ role, onPick }: { role: Role; onPick: (role: Role) => void }) {
  const p = DEMO_PROFILES[role];
  return (
    <button type="button" className={`demo-card demo-card--${role}`} onClick={() => onPick(role)}>
      <Avatar initials={p.initials} role={role} size="lg" />
      <span className="demo-card__body">
        <span className="demo-card__title">Continue as {p.name.split(' ')[0]} — {ROLE_LABEL[role]}</span>
        <span className="demo-card__blurb">{p.blurb}</span>
        <RoleBadge role={role} />
      </span>
      <ArrowRight size={20} strokeWidth={1.75} aria-hidden="true" className="demo-card__go" />
    </button>
  );
}
