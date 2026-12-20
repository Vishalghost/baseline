import type { Role } from '../domain/roles';
import { ROLE_LABEL } from '../domain/roles';

export function Avatar({ initials, role, size = 'md' }: { initials: string; role: Role; size?: 'md' | 'lg' }) {
  return (
    <span className={`avatar avatar--${role} avatar--${size}`} aria-hidden="true">
      {initials}
    </span>
  );
}

/** The role is always written out; colour only reinforces it. */
export function RoleBadge({ role }: { role: Role }) {
  return <span className={`role-badge role-badge--${role}`}>{ROLE_LABEL[role]}</span>;
}
