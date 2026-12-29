// Entry point. Amplify's Node.js adapter requires the server to start listening when the entrypoint loads,
// on process.env.HOST and process.env.PORT. `npm run build:server` bundles this file to dist-server/server.mjs.
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { createDeps } from './deps';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 8787);

const app = createApp(createDeps());
serve({ fetch: app.fetch, hostname: host, port }, (info) => {
  console.log(`[api] listening on http://${info.address}:${info.port}`);
});
