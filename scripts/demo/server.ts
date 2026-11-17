// Starts a private harness (Vite dev server with the fake platform) for the
// screenshot and video scripts, and offers small control helpers.

import { type ChildProcess, spawn } from 'node:child_process';

export type Harness = {
  base: string;
  stop: () => void;
  post: (path: string, body?: unknown) => Promise<unknown>;
  latestPost: () => Promise<string>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const startHarness = async (port: number): Promise<Harness> => {
  const base = `http://127.0.0.1:${port}`;
  const child: ChildProcess = spawn('node_modules/.bin/vite', ['--config', 'harness/node/vite.config.ts'], {
    env: { ...process.env, HARNESS_PORT: String(port) },
    stdio: 'ignore',
  });
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`${base}/__harness/state`);
      if (res.ok) break;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const post = async (path: string, body: unknown = {}): Promise<unknown> => {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.json();
  };
  const latestPost = async (): Promise<string> => {
    const state: unknown = await (await fetch(`${base}/__harness/state`)).json();
    const posts = isRecord(state) && Array.isArray(state.posts) ? state.posts : [];
    const last: unknown = posts.at(-1);
    if (!isRecord(last) || typeof last.id !== 'string') throw new Error('No post yet');
    return last.id;
  };
  return { base, stop: () => child.kill('SIGTERM'), post, latestPost };
};
