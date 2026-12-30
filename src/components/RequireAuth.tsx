import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useRole } from '../lib/role';
import { ErrorState } from './ErrorState';
import { Spinner } from './Spinner';

/**
 * Sends signed-out visitors to /sign-in, remembering where they were headed. On the real backend, someone
 * signed in without a profile goes to /complete-profile first.
 */
export function RequireAuth() {
  const { signedIn, account } = useRole();
  const location = useLocation();
  if (account?.state.status === 'loading') return <Spinner />;
  if (account?.state.status === 'error') return <ErrorState message={account.state.message} onRetry={() => void account.refresh()} />;
  if (account?.state.status === 'needs-profile') return <Navigate to="/complete-profile" replace />;
  if (!signedIn) return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search + location.hash }} />;
  return <Outlet />;
}
