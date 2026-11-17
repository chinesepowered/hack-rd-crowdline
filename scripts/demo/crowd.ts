// Builds a crowd for screenshots and the demo video by having Playwright
// play the real game as many test accounts. Nothing is written to Redis
// directly: every vote goes through the game UI and the real server routes.
// Each account has a taste (a preference per item plus personal noise), so
// crowds look like opinions rather than random shuffles.

import type { Browser, Frame, Keyboard, Page } from '@playwright/test';

export type Taste = Record<string, number>;

/** Rough tastes per prompt, keyed by item label. Missing labels score 0. */
export const TASTES: Record<string, { taste: Taste; spread: Taste }> = {
  breakfasts: {
    taste: { Pancakes: 1.7, Waffles: 1.3, 'Eggs and toast': 1.4, Cereal: -0.4, Croissant: 0.7 },
    spread: { Cereal: 1.6, Croissant: 1.2 },
  },
  pizza: {
    taste: { Pepperoni: 1.9, 'Extra cheese': 1.5, Mushrooms: 0.7, Pineapple: -0.2, 'Jalapeños': 0.3 },
    // Pineapple splits the room: big personal swings either way.
    spread: { Pineapple: 2.6, 'Jalapeños': 1.2 },
  },
};

/** Small seeded generator so the same seed gives the same crowd. */
export const seeded = (seed: number) => {
  let state = seed >>> 0 || 1;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  const gaussian = () => {
    const u = Math.max(1e-9, next());
    const v = next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  return { next, gaussian };
};

export const labelsTopToBottom = async (frame: Frame): Promise<string[]> =>
  frame.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('.card'))
      .map((card) => ({
        label: card.querySelector('.card-label')?.textContent?.trim() ?? '',
        y: card.getBoundingClientRect().top,
      }))
      .sort((a, b) => a.y - b.y)
      .map((row) => row.label)
  );

/** Moves cards with the keyboard until the board shows `target`. */
export const arrange = async (
  frame: Frame,
  keyboard: Keyboard,
  target: readonly string[],
  pause = 0
): Promise<void> => {
  for (let position = 0; position < target.length; position++) {
    const label = target[position] ?? '';
    const current = await labelsTopToBottom(frame);
    const from = current.indexOf(label);
    if (from === position || from === -1) continue;
    await frame.locator('.card').filter({ hasText: label }).focus();
    await keyboard.press('Space');
    for (let i = 0; i < from - position; i++) {
      await keyboard.press('ArrowUp');
      if (pause) await new Promise((resolve) => setTimeout(resolve, pause));
    }
    await keyboard.press('Space');
    if (pause) await new Promise((resolve) => setTimeout(resolve, pause * 2));
  }
};

/** The order a test account would pick, from its taste plus noise. */
export const pickOrder = (labels: readonly string[], prompt: string, random: ReturnType<typeof seeded>): string[] => {
  const profile = TASTES[prompt];
  const scored = labels.map((label) => {
    const base = profile?.taste[label] ?? 0;
    const spread = profile?.spread[label] ?? 0.9;
    return { label, score: base + random.gaussian() * spread };
  });
  return scored.sort((a, b) => b.score - a.score).map((row) => row.label);
};

/** Plays one game as `user` on `postId` and locks in `order` (or a taste pick). */
export const playAs = async (
  page: Page,
  base: string,
  user: string,
  postId: string,
  choose: (labels: string[]) => string[]
): Promise<void> => {
  await page.goto(`${base}/src/client/game.html?user=${encodeURIComponent(user)}&postId=${postId}&mode=expanded`);
  const rankToday = page.getByRole('button', { name: "Rank today's line" });
  const lock = page.getByRole('button', { name: 'Lock it in' });
  await Promise.race([rankToday.waitFor(), lock.waitFor()]);
  if (await rankToday.isVisible()) await rankToday.click();
  await lock.waitFor();
  const labels = await labelsTopToBottom(page.mainFrame());
  await arrange(page.mainFrame(), page.keyboard, choose(labels));
  await lock.click();
  await page.locator('.score-digits, .set-line').first().waitFor();
};

const NAMES = [
  'ada', 'bo', 'cyd', 'dee', 'eli', 'fox', 'gus', 'hal', 'ivy', 'jo', 'kit', 'lux', 'max', 'nia', 'oz',
  'pip', 'quin', 'ray', 'sol', 'tam', 'uma', 'vic', 'wren', 'xan', 'yuki', 'zed', 'arlo', 'bea', 'cole', 'dax',
];

/** Plays `count` games as test accounts named test_ada, test_bo, ... */
export const buildCrowd = async (
  browser: Browser,
  base: string,
  postId: string,
  prompt: string,
  count: number,
  seed: number
): Promise<string[]> => {
  const random = seeded(seed);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const users: string[] = [];
  for (let i = 0; i < count; i++) {
    const user = `test_${NAMES[i % NAMES.length]}${i >= NAMES.length ? i : ''}`;
    await playAs(page, base, user, postId, (labels) => pickOrder(labels, prompt, random));
    users.push(user);
  }
  await context.close();
  return users;
};
