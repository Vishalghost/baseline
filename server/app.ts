// The Hono app. Everything under /api requires a signed-in user with a profile; there is no public route.
// `createApp(deps)` takes its dependencies as arguments, so tests build it with fakes and main.ts with the real ones.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { requireCaller } from './auth';
import { HttpError } from './errors';
import type { AppEnv } from './http';
import { findingRoutes } from './routes/findings';
import { issueRoutes } from './routes/issues';
import { tenancyRoutes } from './routes/tenancies';
import { uploadRoutes } from './routes/uploads';
import type { Deps } from './types';

/**
 * JSON bodies here are small (a few kB). Photos go to S3 by presigned URL, never through this server, so the
 * platform's 6 MB request cap is never in play: we refuse anything over 64 kB ourselves.
 */
export const MAX_JSON_BYTES = 64 * 1024;

export function createApp(deps: Deps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use('*', secureHeaders());
  app.use(
    '/api/*',
    bodyLimit({
      maxSize: MAX_JSON_BYTES,
      onError: (c) => c.json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'That request is too large.' } }, 413),
    }),
  );
  app.use('/api/*', requireCaller(deps));

  const api = new Hono<AppEnv>();
  api.route('/', tenancyRoutes(deps));
  api.route('/', findingRoutes(deps));
  api.route('/', uploadRoutes(deps));
  api.route('/', issueRoutes(deps));
  app.route('/api', api);

  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'No such route.' } }, 404));
  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json({ error: { code: err.code, message: err.message } }, err.status);
    }
    // Never echo internals to the client; the log has the detail.
    console.error('[api] unhandled error', err);
    return c.json({ error: { code: 'INTERNAL', message: 'Something went wrong. Try again.' } }, 500);
  });
  return app;
}
