// The Hono app with every route. `index.ts` serves it on Devvit; the local
// harness imports it directly with fake platform modules.

import { Hono } from 'hono';
import { api } from './routes/api';
import { internal } from './routes/internal';
import { telemetryRoutes } from './routes/telemetry';

export const app = new Hono();

app.route('/api/telemetry', telemetryRoutes);
app.route('/api', api);
app.route('/internal', internal);

app.onError((error, c) => {
  console.error('Unhandled server error', error);
  return c.json({ type: 'error', code: 'failed', message: 'Something went wrong on our side.' }, 500);
});
