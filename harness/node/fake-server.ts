// Stand-in for `@devvit/web/server` in the harness and unit tests. The real
// app code imports `redis`, `reddit`, `context` and `settings` from here
// without knowing it; the harness decides who is asking and which post.

import { AsyncLocalStorage } from 'node:async_hooks';
import { createServer as nodeCreateServer } from 'node:http';
import { MemoryRedis } from './memory-redis';
import { createFakeReddit, type HarnessUser, SUBREDDIT } from './fake-reddit';

export type RequestScope = {
  user: HarnessUser | null;
  postId: string | null;
};

const scopes = new AsyncLocalStorage<RequestScope>();

const scope = (): RequestScope => scopes.getStore() ?? { user: null, postId: null };

/** Runs `fn` as if Reddit sent the request for this user and post. */
export const withScope = <T>(next: RequestScope, fn: () => Promise<T>): Promise<T> =>
  scopes.run(next, fn);

export const memoryRedis = new MemoryRedis();
export const redis = memoryRedis;

const fakeReddit = createFakeReddit(() => scope().user);
export const reddit = fakeReddit.reddit;
export const redditLog = fakeReddit.log;

export const context = {
  get userId() {
    return scope().user?.id;
  },
  get username() {
    return scope().user?.username;
  },
  get postId() {
    return scope().postId ?? undefined;
  },
  get subredditName() {
    return SUBREDDIT;
  },
  get subredditId() {
    return 't5_harness';
  },
  get appName() {
    return 'crowd-line';
  },
  get appSlug() {
    return 'crowd-line';
  },
  get appVersion() {
    return '0.0.0-harness';
  },
  get postData() {
    const postId = scope().postId;
    return redditLog.posts.find((p) => p.id === postId)?.postData;
  },
  get commentId() {
    return undefined;
  },
  get loid() {
    return undefined;
  },
  get snoovatar() {
    return undefined;
  },
};

const settingValues = new Map<string, unknown>([['streakFlair', true]]);

export const settings = {
  // The app is type-checked against the real client; here the value is
  // simply whatever the harness stored.
  async get(name: string): Promise<unknown> {
    return settingValues.get(name);
  },
};

export const setSetting = (name: string, value: unknown): void => {
  settingValues.set(name, value);
};

export const createServer = nodeCreateServer;
export const getServerPort = (): number => Number(process.env.PORT ?? 7801);

/** Clears every fake store: Redis, posts, comments, flair. */
export const resetPlatform = (): void => {
  memoryRedis.reset();
  fakeReddit.reset();
  settingValues.clear();
  settingValues.set('streakFlair', true);
};
