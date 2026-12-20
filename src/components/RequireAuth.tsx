import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useRole } from '../lib/role';

/** Sends signed-out visitors to /sign-in, remembering where they were headed. */
export function RequireAuth() {
  const { signedIn } = useRole();
  const location = useLocation();
  if (!signedIn) return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search + location.hash }} />;
  return <Outlet />;
}
