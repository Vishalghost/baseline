import type { ReactNode } from 'react';
import { ForbiddenError, NotFoundError } from '../lib/errors';
import type { AsyncState } from '../lib/useAsync';
import { ErrorState } from './ErrorState';
import { Spinner } from './Spinner';

interface Props<T> {
  state: AsyncState<T>;
  retry: () => void;
  children: (data: T) => ReactNode;
}

export function AsyncView<T>({ state, retry, children }: Props<T>) {
  if (state.status === 'loading') return <Spinner />;
  if (state.status === 'error') {
    const { error } = state;
    // Retrying cannot fix a permission or missing-item error, so no retry button for those.
    if (error instanceof ForbiddenError) return <ErrorState title="Not available" message={error.message} />;
    if (error instanceof NotFoundError) return <ErrorState title="Not found" message={error.message} />;
    return <ErrorState message={error.message} onRetry={retry} />;
  }
  return <>{children(state.data)}</>;
}
