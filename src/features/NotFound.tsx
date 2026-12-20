import { Link } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';

export function NotFound() {
  return (
    <EmptyState
      headingLevel={1}
      title="Page not found"
      description="That page does not exist or you cannot see it."
      action={<Link className="btn" to="/">Go home</Link>}
    />
  );
}
