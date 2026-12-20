import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ROLE_LABEL, type Role } from '../domain/roles';
import { useRole } from '../lib/role';

interface Props {
  role: Role;
  /** The page's h1, kept so the page still has a heading when access is refused. */
  title: string;
  /** Where the "back" link goes. */
  backTo?: string;
  children: ReactNode;
}

/**
 * Route guard for pages only one role may use. The data layer enforces the same rule; this
 * keeps the other role from seeing a page full of buttons that cannot work.
 */
export function RequireRole({ role, title, backTo = '/dashboard', children }: Props) {
  const { role: current } = useRole();
  if (current === role) return <>{children}</>;
  return (
    <div className="stack">
      <h1>{title}</h1>
      <div className="state state--error" role="alert">
        <h2>Not available for {ROLE_LABEL[current].toLowerCase()}s</h2>
        <p>This page is only for the {ROLE_LABEL[role].toLowerCase()}.</p>
        <Link className="btn" to={backTo}>Go back</Link>
      </div>
    </div>
  );
}
