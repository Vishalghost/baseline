import type { LucideIcon } from 'lucide-react';

export type Tone = 'primary' | 'landlord' | 'tenant' | 'danger' | 'warn' | 'ok';

interface Props {
  icon: LucideIcon;
  tone?: Tone;
  size?: 'md' | 'lg';
}

/** A feature icon in a tinted rounded square. Decorative: the text beside it carries the meaning. */
export function IconTile({ icon: Icon, tone = 'primary', size = 'md' }: Props) {
  return (
    <span className={`tile tile--${tone} tile--${size}`} aria-hidden="true">
      <Icon size={size === 'lg' ? 28 : 20} strokeWidth={1.75} />
    </span>
  );
}
