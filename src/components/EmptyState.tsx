import type { LucideIcon } from 'lucide-react';
import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconTile } from './IconTile';

interface Props {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: LucideIcon;
  /** Use 1 when the state is the whole page and nothing else supplies the h1. */
  headingLevel?: 1 | 2;
}

export function EmptyState({ title, description, action, icon = Inbox, headingLevel = 2 }: Props) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  return (
    <div className="state">
      <IconTile icon={icon} size="lg" />
      <Heading>{title}</Heading>
      {description && <p className="muted">{description}</p>}
      {action}
    </div>
  );
}
