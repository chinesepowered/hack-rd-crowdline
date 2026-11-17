// Six stills for the README and Devpost, taken from the harness inside the
// stage frame. The crowd is built first by test accounts playing the game.
// Run: node scripts/demo/screenshots.ts

import { mkdirSync } from 'node:fs';
import { chromium, type Frame, type Page } from '@playwright/test';
import { arrange, buildCrowd } from './crowd.ts';
import { startHarness } from './server.ts';

const OUT = 'docs/screenshots';
const YESTERDAY = 24;
const TODAY = 17;
const MINT = '#3ED38F';

const frameWith = async (page: Page, part: string): Promise<Frame> => {
  for (let i = 0; i < 50; i++) {
    const frame = page.frames().find((f) => f.url().includes(part));
    if (frame) return frame;
    await page.waitForTimeout(100);
  }
  throw new Error(`No frame ${part}`);
};

const caption = async (page: Page, kicker: string, headline: string, body: string) => {
  await page.evaluate(
    ([k, h, b]) => {
      const fn: unknown = Reflect.get(window, 'stageCaption');
      if (typeof fn === 'function') fn(k, h, b);
    },
    [kicker, headline, body]
  );
  await page.waitForTimeout(600);
};

const shot = async (page: Page, name: string) => {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log(`Saved ${OUT}/${name}.png`);
};

const harness = await startHarness(7476);
const browser = await chromium.launch();
try {
  mkdirSync(OUT, { recursive: true });
  await harness.post('/__harness/reset');
  await harness.post('/__harness/install');
  const day1 = await harness.latestPost();
  console.log(`Day 1: ${YESTERDAY} test accounts play`);
  await buildCrowd(browser, harness.base, day1, 'breakfasts', YESTERDAY, 11);
  await harness.post('/__harness/next-day');
  const day2 = await harness.latestPost();
  console.log(`Day 2: ${TODAY} test accounts play`);
  await buildCrowd(browser, harness.base, day2, 'pizza', TODAY, 29);

  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(`${harness.base}/harness/web/stage.html?user=alice&accent=${encodeURIComponent(MINT)}`);
  await page.evaluate(() => {
    const fn: unknown = Reflect.get(window, 'stageFootnote');
    if (typeof fn === 'function') fn('Local test harness. Every vote shown was cast by a test account playing the game.');
  });
  const shell = page.frameLocator('#screen');
  const inline = shell.frameLocator('iframe.h-inline');
  await inline.locator('.feed-count').filter({ hasText: 'players' }).waitFor();

  await caption(
    page,
    'In the feed',
    'One question a day. Five things to rank.',
    'The post shows the question, the five items, how many have played, and one button.'
  );
  await shot(page, '01-feed-view');

  await inline.getByRole('button').click();
  const game = shell.frameLocator('iframe.h-game');
  await game.locator('.verdict-eyebrow').waitFor();
  await caption(
    page,
    "Yesterday's verdict",
    'Each new post opens with the final word on yesterday.',
    "The crowd's final order, the most divisive pick, and how many played."
  );
  await shot(page, '02-yesterdays-verdict');

  await game.getByRole('button', { name: "Rank today's line" }).click();
  await game.locator('.hint').waitFor();
  await caption(
    page,
    'Rank',
    'Drag, tap two to swap, or use the keyboard.',
    'First-timers get one hint at a time. No rules screen.'
  );
  await shot(page, '03-ranking');

  const gameFrame = await frameWith(page, 'game.html');
  await arrange(gameFrame, page.keyboard, ['Pineapple', 'Pepperoni', 'Extra cheese', 'Jalapeños', 'Mushrooms']);
  await game.getByRole('button', { name: 'Lock it in' }).click();
  await game.locator('.take.is-in').waitFor({ timeout: 10000 });
  await caption(
    page,
    'The reveal',
    "The crowd's order slides in beside yours.",
    'Crowd Sync counts the pairs you ordered like the crowd. The bars show where everyone put each item.'
  );
  await shot(page, '04-reveal');

  await game.getByRole('button', { name: 'See your card' }).click();
  await game.locator('.ticket').waitFor();
  await caption(
    page,
    'Your card',
    'Post it, argue about it, come back tomorrow.',
    'Sync, rank for the day, streak and your hottest take, with a share line for the comments.'
  );
  await shot(page, '05-result-card');

  await game.getByRole('button', { name: 'Propose a line' }).click();
  const dialog = shell.locator('.h-dialog');
  await dialog.waitFor();
  await dialog.getByLabel('Question').fill('Rank these road trip snacks, best to worst');
  await dialog.getByLabel('Thing 1').fill('🥨 Pretzels');
  await dialog.getByLabel('Thing 2').fill('🍫 Chocolate');
  await dialog.getByLabel('Thing 3').fill('🍇 Grapes');
  await dialog.getByLabel('Thing 4').fill('🥜 Trail mix');
  await dialog.getByLabel('Thing 5').fill('🍬 Gummies');
  await caption(
    page,
    'Community prompts',
    'Players write the questions.',
    'Moderators approve them from the subreddit menu. Approved prompts run as a daily line with the author credited.'
  );
  await shot(page, '06-propose-a-prompt');
  await context.close();
} finally {
  await browser.close();
  harness.stop();
}
