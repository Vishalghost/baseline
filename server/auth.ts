// Session handling for every /api route.
//
// The browser client (src/lib/gen3Api.ts) keeps its session in a cookie on the app's own host
// (`sessionStore: 'cookie'`), so the /api server sees it on each request. `createServerAuth` forwards that
// cookie to the backend's /auth service, which answers with the signed-in user or nothing. We never decode a
// token ourselves and never trust a user id from the request body.
import { createServerAuth } from '@aws-amplifygen3/auth-js/server';
import { createMiddleware } from 'hono/factory';
import { HttpError, forbidden, unauthorized } from './errors';
import type { AppEnv } from './http';
import type { Authenticator, Caller, Deps, SessionUser } from './types';

export function createAuthenticator(config: { AMPLIFY_BACKEND_URL: string; AMPLIFY_BACKEND_PUBLISHABLE_KEY: string }): Authenticator {
  return async (request: Request): Promise<SessionUser | null> => {
    const auth = createServerAuth({
      baseUrl: `${config.AMPLIFY_BACKEND_URL}/auth`,
      publishableKey: config.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
      headers: request.headers,
      // The browser's session cookie is `__Host-` prefixed on https; plain http (local dev) writes it without.
      secureCookies: new URL(request.url).protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https',
    });
    const { data, error } = await auth.getUser();
    if (error || !data.user) return null;
    return { userId: data.user.id, email: data.user.email ?? undefined, name: data.user.name ?? undefined };
  };
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * First middleware on /api/*:
 *   1. a state-changing request must be same-origin (Origin header, when present, matches the Host) and JSON,
 *      which, with a SameSite=Lax session cookie, closes cross-site request forgery;
 *   2. the session must be valid (401);
 *   3. the user must have a profile, because the role comes from the profile (403 NO_PROFILE).
 */
export const requireCaller = (deps: Pick<Deps, 'authenticate' | 'store' | 'config'>) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (MUTATING.has(c.req.method)) {
      const origin = c.req.header('origin');
      if (origin && !isSameOrigin(origin, c.req.header('host') ?? new URL(c.req.url).host, deps.config)) {
        throw forbidden('Cross-site requests are not allowed.');
      }
      // A cross-site form or text/plain fetch cannot set application/json without a CORS preflight.
      const type = c.req.header('content-type');
      if (type && !type.toLowerCase().startsWith('application/json')) {
        throw new HttpError('VALIDATION', 'Send application/json.');
      }
    }
    const session = await deps.authenticate(c.req.raw);
    if (!session) throw unauthorized();
    const profile = await deps.store.getProfile(session.userId);
    if (!profile) throw new HttpError('NO_PROFILE', 'Finish setting up your account first.');
    const caller: Caller = {
      userId: session.userId,
      role: profile.role,
      name: profile.display_name,
      country: profile.country,
      phone: profile.phone,
    };
    c.set('caller', caller);
    await next();
  });

function isSameOrigin(origin: string, host: string, config: { APP_URL?: string; AMPLIFY_APP_URL?: string }): boolean {
  try {
    const o = new URL(origin);
    if (o.host === host) return true;
    return [config.APP_URL, config.AMPLIFY_APP_URL].some((u) => u && new URL(u).origin === o.origin);
  } catch {
    return false;
  }
}
