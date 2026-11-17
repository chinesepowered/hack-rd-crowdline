import { vi } from 'vitest';
import { app } from '../../src/server/app';
import { resetPlatform, withScope } from '../../harness/node/fake-server';
import type { HarnessUser } from '../../harness/node/fake-reddit';
import { resetJourneys } from '../../harness/node/fake-analytics';

export const user = (username: string, moderator = false): HarnessUser => ({
  id: `t2_${username}`,
  username,
  moderator,
});

export type Call = { status: number; json: unknown };

/** Sends a request to the real Hono app as `as` (null = logged out) on `post`. */
export const call = async (
  path: string,
  options: { as?: HarnessUser | null; post?: string | null; method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<Call> =>
  withScope({ user: options.as ?? null, postId: options.post ?? null }, async () => {
    const res = await app.request(path, {
      method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
      headers: { 'content-type': 'application/json' },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
    return { status: res.status, json: await res.json() };
  });

/** Fresh platform and a fixed clock for every test. */
export const freshWorld = (iso = '2026-12-01T00:05:00Z'): void => {
  resetPlatform();
  resetJourneys();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
};

export const advanceDays = (days: number): void => {
  vi.setSystemTime(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
};

/** Runs the 00:00 UTC scheduler task the way Devvit would. */
export const runCron = async (): Promise<Call> =>
  call('/internal/scheduler/daily-line', { body: { name: 'daily-line', data: {} } });

export const install = async (): Promise<Call> =>
  call('/internal/triggers/on-app-install', { body: { type: 'AppInstall' } });
