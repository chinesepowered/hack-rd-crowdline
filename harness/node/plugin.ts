// Vite plugin behind `pnpm harness`. It runs the real Hono app (src/server/app.ts)
// inside the dev server with the platform modules swapped for fakes, and adds
// /__harness/* endpoints the shell uses to play Reddit: run the 00:00 UTC
// cron, open menu items, submit forms, change the clock, reset.
//
// The app and the fakes are loaded through Vite's SSR loader so the shell
// endpoints and the app share one instance of the fake Redis and Reddit.

import { getRequestListener } from '@hono/node-server';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin, ViteDevServer } from 'vite';

type Json = Record<string, unknown>;

const readBody = (req: IncomingMessage): Promise<Json> =>
  new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      try {
        const value: unknown = JSON.parse(raw || '{}');
        resolve(typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {});
      } catch {
        resolve({});
      }
    });
  });

const sendJson = (res: ServerResponse, status: number, body: unknown): void => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
};

const userFrom = (name: unknown) => {
  if (typeof name !== 'string' || name.trim() === '') return null;
  const username = name.trim();
  // Harness convention: names starting with mod_ moderate r/CrowdLine.
  return { id: `t2_${username}`, username, moderator: username.startsWith('mod_') };
};

const load = async (server: ViteDevServer) => {
  const platform = await server.ssrLoadModule('/harness/node/fake-server.ts');
  const analytics = await server.ssrLoadModule('/harness/node/fake-analytics.ts');
  const clock = await server.ssrLoadModule('/harness/node/clock.ts');
  const appModule = await server.ssrLoadModule('/src/server/app.ts');
  clock.installClock();
  return { platform, analytics, clock, app: appModule.app };
};

export const harnessPlugin = (): Plugin => ({
  name: 'crowd-line-harness',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const url = req.url ?? '';
      const isApp = url.startsWith('/api/') || url.startsWith('/internal/');
      const isHarness = url.startsWith('/__harness/');
      if (!isApp && !isHarness) {
        next();
        return;
      }
      void (async () => {
        const { platform, analytics, clock, app } = await load(server);

        // Calls the app the way Reddit would, as `user` on `postId`.
        const callApp = async (path: string, user: unknown, body: unknown, postId: unknown = null) => {
          const scope = { user: userFrom(user), postId: typeof postId === 'string' ? postId : null };
          return platform.withScope(scope, async () => {
            const response = await app.fetch(
              new Request(`http://harness${path}`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(body ?? {}),
              })
            );
            return { status: response.status, body: await response.json() };
          });
        };

        if (isApp) {
          // A web view request: scope it to the harness user and post headers.
          const user = req.headers['x-harness-user'];
          const postId = req.headers['x-harness-post'];
          const scope = {
            user: userFrom(Array.isArray(user) ? user[0] : user),
            postId: typeof postId === 'string' && postId ? postId : null,
          };
          const listener = getRequestListener((request: Request) =>
            platform.withScope(scope, () => app.fetch(request))
          );
          await listener(req, res);
          return;
        }

        const route = url.replace(/\?.*$/, '');
        const body = req.method === 'POST' ? await readBody(req) : {};
        switch (route) {
          case '/__harness/state': {
            const log = platform.redditLog;
            sendJson(res, 200, {
              now: new Date().toISOString(),
              offsetMs: clock.clockOffset(),
              posts: log.posts,
              comments: log.comments,
              flair: log.flair,
              subscribers: log.subscribers,
              journeys: analytics.journeyEvents.slice(-80),
              redisKeys: platform.memoryRedis.keys(),
            });
            return;
          }
          case '/__harness/reset': {
            platform.resetPlatform();
            analytics.resetJourneys();
            clock.setClockOffset(0);
            sendJson(res, 200, { ok: true });
            return;
          }
          case '/__harness/install': {
            sendJson(res, 200, await callApp('/internal/triggers/on-app-install', null, { type: 'AppInstall' }));
            return;
          }
          case '/__harness/cron': {
            sendJson(res, 200, await callApp('/internal/scheduler/daily-line', null, { name: 'daily-line', data: {} }));
            return;
          }
          case '/__harness/next-day': {
            clock.advanceToNextDay();
            sendJson(res, 200, await callApp('/internal/scheduler/daily-line', null, { name: 'daily-line', data: {} }));
            return;
          }
          case '/__harness/clock': {
            if (typeof body.offsetMs === 'number') clock.setClockOffset(body.offsetMs);
            sendJson(res, 200, { offsetMs: clock.clockOffset() });
            return;
          }
          case '/__harness/menu':
          case '/__harness/form': {
            const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
            if (!endpoint.startsWith('/internal/')) {
              sendJson(res, 400, { error: 'endpoint must start with /internal/' });
              return;
            }
            const payload = route === '/__harness/menu' ? { location: 'subreddit', targetId: 't5_harness' } : body.values;
            sendJson(res, 200, await callApp(endpoint, body.user, payload, body.postId));
            return;
          }
          default:
            sendJson(res, 404, { error: `Unknown harness route ${route}` });
        }
      })().catch((error: unknown) => {
        console.error('[harness]', error);
        sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
      });
    });
  },
});
