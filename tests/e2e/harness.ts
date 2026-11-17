// Helpers for driving the harness from Playwright: reset the fake platform,
// run the 00:00 UTC cron, cast votes as other harness users, and reach into
// the web view iframes the shell hosts.

import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext, expect, type FrameLocator, type Page } from '@playwright/test';

type HarnessState = {
  posts: { id: string; title: string }[];
  comments: { id: string; postId: string; parentId: string; body: string; authorName: string; stickied: boolean }[];
  flair: Record<string, string>;
  subscribers: string[];
  journeys: { type: string; detail: Record<string, unknown> | string }[];
};

const isState = (value: unknown): value is HarnessState =>
  typeof value === 'object' && value !== null && 'posts' in value && 'comments' in value;

export const harnessState = async (request: APIRequestContext): Promise<HarnessState> => {
  const value: unknown = await (await request.get('/__harness/state')).json();
  if (!isState(value)) throw new Error('Unexpected harness state');
  return value;
};

export const resetAndInstall = async (request: APIRequestContext): Promise<string> => {
  await request.post('/__harness/reset');
  await request.post('/__harness/install');
  return latestPost(request);
};

export const nextDay = async (request: APIRequestContext): Promise<string> => {
  await request.post('/__harness/next-day');
  return latestPost(request);
};

export const latestPost = async (request: APIRequestContext): Promise<string> => {
  const state = await harnessState(request);
  const post = state.posts.at(-1);
  if (!post) throw new Error('No post yet');
  return post.id;
};

/** A vote cast through the real API as another harness user. */
export const castVote = async (
  request: APIRequestContext,
  user: string,
  postId: string,
  order: number[]
): Promise<void> => {
  const res = await request.post('/api/vote', {
    headers: { 'x-harness-user': user, 'x-harness-post': postId },
    data: { order },
  });
  expect(res.status()).toBe(200);
};

/** Opens the shell as `user` ('' = logged out). */
export const openShell = async (page: Page, user: string): Promise<void> => {
  await page.goto(`/harness/web/index.html?user=${encodeURIComponent(user)}&chrome=clean`);
  await expect(inlineView(page).locator('.feed-q')).toBeVisible();
};

export const inlineView = (page: Page): FrameLocator => page.frameLocator('iframe.h-inline');
export const gameView = (page: Page): FrameLocator => page.frameLocator('iframe.h-game');

/** Presses the feed view's one button and waits for the expanded game. */
export const openGame = async (page: Page): Promise<FrameLocator> => {
  await inlineView(page).getByRole('button').click();
  const game = gameView(page);
  await expect(game.locator('.bar .badge')).toBeVisible();
  return game;
};

/** The labels of the ranking cards, top to bottom. */
export const rankedLabels = async (game: FrameLocator): Promise<string[]> => {
  const cards = game.locator('.card');
  const count = await cards.count();
  const rows: { label: string; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    const box = await card.boundingBox();
    rows.push({ label: (await card.locator('.card-label').innerText()).trim(), y: box?.y ?? 0 });
  }
  return rows.sort((a, b) => a.y - b.y).map((r) => r.label);
};

/** The web view must fit its viewport: no scrolling during play. */
export const expectNoScroll = async (page: Page, frameUrlPart: string): Promise<void> => {
  const frame = page.frames().find((f) => f.url().includes(frameUrlPart));
  if (!frame) throw new Error(`No frame ${frameUrlPart}`);
  const sizes = await frame.evaluate(() => {
    const stage = document.querySelector('.stage') ?? document.querySelector('.feed');
    const doc = document.documentElement;
    return {
      stage: stage ? stage.scrollHeight - stage.clientHeight : 0,
      doc: doc.scrollHeight - doc.clientHeight,
    };
  });
  expect(sizes.stage, 'web view content overflows').toBeLessThanOrEqual(1);
  expect(sizes.doc, 'page scrolls').toBeLessThanOrEqual(1);
};

/** Runs axe on one web view frame; serious or critical issues fail the test. */
export const expectAccessible = async (page: Page, frameSelector: string): Promise<void> => {
  const results = await new AxeBuilder({ page }).include(frameSelector).withTags(['wcag2a', 'wcag2aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
};

/** Fills and submits the shell's form dialog (what Reddit draws for showForm). */
export const submitForm = async (page: Page, values: Record<string, string>): Promise<void> => {
  const dialog = page.locator('.h-dialog');
  await expect(dialog).toBeVisible();
  for (const [label, value] of Object.entries(values)) {
    const field = dialog.getByLabel(label, { exact: false });
    if ((await field.evaluate((el) => el.tagName)) === 'SELECT') await field.selectOption(value);
    else await field.fill(value);
  }
  await dialog.locator('.h-primary').click();
};

export const toast = (page: Page) => page.locator('.h-toast');
