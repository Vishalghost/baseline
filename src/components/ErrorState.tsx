import { TriangleAlert } from 'lucide-react';
import { IconTile } from './IconTile';

interface Props {
  message: string;
  onRetry?: () => void;
  title?: string;
}

export function ErrorState({ message, onRetry, title = 'Something went wrong' }: Props) {
  return (
    <div className="state state--error" role="alert">
      <IconTile icon={TriangleAlert} tone="danger" size="lg" />
      <h2>{title}</h2>
      <p>{message}</p>
      {onRetry && (
        <button type="button" className="btn" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
