// Films the demo in the harness, scene by scene, with Chrome's screencast
// (sharp frames, real timing). Crowds come from test accounts playing the
// game before filming starts. Writes frames and scene marks to demo/work/;
// scripts/demo/render.ts turns them into demo/video.mp4.
//
// Run: node scripts/demo/record.ts

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chromium, type Frame, type Locator } from '@playwright/test';
import { buildCrowd, labelsTopToBottom } from './crowd.ts';
import { SCENES } from './script.ts';
import { startHarness } from './server.ts';

const WORK = 'demo/work';
const FRAMES = `${WORK}/frames`;
const YESTERDAY = 24;
const TODAY = 17;
const MINT = '#3ED38F';
const TARGET = ['Pineapple', 'Pepperoni', 'Extra cheese', 'Jalapeños', 'Mushrooms'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const narration = new Map<string, number>();
const manifest: unknown = JSON.parse(readFileSync(`${WORK}/narration.json`, 'utf8'));
if (Array.isArray(manifest)) {
  for (const entry of manifest) {
    if (isRecord(entry) && typeof entry.id === 'string' && typeof entry.seconds === 'number') {
      narration.set(entry.id, entry.seconds);
    }
  }
}

const now = () => Date.now() / 1000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const harness = await startHarness(7477);
const browser = await chromium.launch();
try {
  rmSync(FRAMES, { recursive: true, force: true });
  mkdirSync(FRAMES, { recursive: true });

  // Off camera: two days of test accounts playing.
  await harness.post('/__harness/reset');
  await harness.post('/__harness/install');
  await buildCrowd(browser, harness.base, await harness.latestPost(), 'breakfasts', YESTERDAY, 11);
  await harness.post('/__harness/next-day');
  await buildCrowd(browser, harness.base, await harness.latestPost(), 'pizza', TODAY, 29);

  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(`${harness.base}/harness/web/stage.html?user=alice&accent=${encodeURIComponent(MINT)}`);
  await page.evaluate(() => {
    const fn: unknown = Reflect.get(window, 'stageFootnote');
    if (typeof fn === 'function') fn('Local test harness. Every vote shown was cast by a test account playing the game.');
  });
  const shell = page.frameLocator('#screen');
  const inline = shell.frameLocator('iframe.h-inline');
  const game = shell.frameLocator('iframe.h-game');
  await inline.locator('.feed-count').filter({ hasText: 'players' }).waitFor();
  await sleep(800);

  // Helpers that also move the on-screen fingertip.
  const touch = (x: number, y: number, state: 'move' | 'down' | 'up') =>
    page.evaluate(
      (point: { x: number; y: number; state: string }) => {
        const fn: unknown = Reflect.get(window, 'stageTouch');
        if (typeof fn === 'function') fn(point.x, point.y, point.state);
      },
      { x, y, state }
    );
  const centre = async (locator: Locator) => {
    const box = await locator.boundingBox();
    if (!box) throw new Error('Nothing to tap');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const tap = async (locator: Locator) => {
    await locator.waitFor();
    const { x, y } = await centre(locator);
    await touch(x, y, 'move');
    await sleep(280);
    await touch(x, y, 'down');
    await page.mouse.click(x, y);
    await sleep(140);
    await touch(x, y, 'up');
    await sleep(160);
  };
  const drag = async (from: Locator, to: Locator) => {
    const a = await centre(from);
    const b = await centre(to);
    await touch(a.x, a.y, 'move');
    await sleep(250);
    await page.mouse.move(a.x, a.y);
    await touch(a.x, a.y, 'down');
    await page.mouse.down();
    const steps = 26;
    for (let i = 1; i <= steps; i++) {
      const y = a.y + ((b.y - a.y) * i) / steps;
      await page.mouse.move(a.x, y);
      await touch(a.x, y, 'down');
      await sleep(22);
    }
    await page.mouse.up();
    await touch(b.x, b.y, 'up');
    await sleep(400);
  };
  const caption = (kicker: string, headline: string, body: string) =>
    page.evaluate(
      ([k, h, b]) => {
        const fn: unknown = Reflect.get(window, 'stageCaption');
        if (typeof fn === 'function') fn(k, h, b);
      },
      [kicker, headline, body]
    );
  const gameFrame = (): Frame => {
    const frame = page.frames().find((f) => f.url().includes('game.html'));
    if (!frame) throw new Error('No game frame');
    return frame;
  };
  const switchUser = async (user: string) => {
    await page.evaluate((u) => {
      const screen = document.getElementById('screen');
      if (screen instanceof HTMLIFrameElement) {
        screen.src = `/harness/web/index.html?user=${encodeURIComponent(u)}&chrome=clean`;
      }
    }, user);
    await sleep(400);
    await inline.locator('.feed-q').waitFor();
    await sleep(500);
  };

  // Filming starts.
  const cdp = await context.newCDPSession(page);
  const frames: { file: string; t: number }[] = [];
  let count = 0;
  cdp.on('Page.screencastFrame', (event) => {
    const file = `${FRAMES}/f${String(++count).padStart(5, '0')}.jpg`;
    writeFileSync(file, Buffer.from(event.data, 'base64'));
    frames.push({ file, t: event.metadata.timestamp ?? now() });
    void cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => undefined);
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080 });
  const marks: { id: string; start: number }[] = [];
  const filmStart = now();

  const scene = async (id: string, action: (deadline: number) => Promise<void>) => {
    const spec = SCENES.find((s) => s.id === id);
    if (!spec) throw new Error(`Unknown scene ${id}`);
    const start = now();
    marks.push({ id, start });
    await caption(spec.kicker, spec.headline, spec.body);
    const deadline = start + (narration.get(id) ?? 6) + 0.5;
    await action(deadline);
    while (now() < deadline) await sleep(50);
  };
  const until = async (moment: number) => {
    while (now() < moment) await sleep(50);
  };

  await scene('s1-title', async () => undefined);

  await scene('s2-feed', async (deadline) => {
    await until(deadline - 1.2);
    await tap(inline.getByRole('button'));
    await game.locator('.verdict-eyebrow').waitFor();
  });

  await scene('s3-verdict', async (deadline) => {
    await until(deadline - 1.1);
    await tap(game.getByRole('button', { name: "Rank today's line" }));
    await game.locator('.card').first().waitFor();
  });

  await scene('s4-rank', async () => {
    await sleep(900);
    // Drag pineapple to the top, then tap pairs to swap the rest into place.
    let labels = await labelsTopToBottom(gameFrame());
    const first = TARGET[0] ?? '';
    if (labels[0] !== first) {
      await drag(game.locator('.card').filter({ hasText: first }), game.locator('.card').filter({ hasText: labels[0] ?? '' }));
    }
    for (let position = 1; position < TARGET.length; position++) {
      labels = await labelsTopToBottom(gameFrame());
      const want = TARGET[position] ?? '';
      if (labels[position] === want) continue;
      await tap(game.locator('.card').filter({ hasText: labels[position] ?? '' }));
      await tap(game.locator('.card').filter({ hasText: want }));
      await sleep(250);
    }
    await sleep(500);
    await tap(game.getByRole('button', { name: 'Lock it in' }));
  });

  await scene('s5-reveal', async (deadline) => {
    await game.locator('.take.is-in').waitFor({ timeout: 10000 });
    await until(deadline - 0.9);
    await tap(game.getByRole('button', { name: 'See your card' }));
  });

  await scene('s6-card', async () => {
    await game.locator('.ticket').waitFor();
    await sleep(2200);
    await tap(game.getByRole('button', { name: 'Post it as a comment' }));
    const dialog = shell.locator('.h-dialog');
    await dialog.waitFor();
    await dialog.getByLabel('Your take').pressSequentially('Pineapple belongs on pizza. Not taking questions.', {
      delay: 18,
    });
    await sleep(300);
    await tap(dialog.locator('.h-primary'));
    await sleep(1600);
    await tap(game.getByRole('button', { name: 'Join r/CrowdLine' }));
    await sleep(1200);
  });

  await scene('s7-community', async () => {
    await tap(game.getByRole('button', { name: 'Propose a line' }));
    const dialog = shell.locator('.h-dialog');
    await dialog.waitFor();
    await dialog.getByLabel('Question').pressSequentially('Rank these road trip snacks, best to worst', { delay: 14 });
    const items = ['🥨 Pretzels', '🍫 Chocolate', '🍇 Grapes', '🥜 Trail mix', '🍬 Gummies'];
    for (const [i, item] of items.entries()) await dialog.getByLabel(`Thing ${i + 1}`).fill(item);
    await sleep(400);
    await tap(dialog.locator('.h-primary'));
    await sleep(1500);
    // The moderator's view: the community menu, then the review form.
    await switchUser('mod_mia');
    await tap(shell.getByRole('button', { name: 'Community menu' }));
    await tap(shell.getByRole('menuitem', { name: 'Crowd Line: review community prompts' }));
    await shell.locator('.h-dialog').waitFor();
    await sleep(1600);
    await tap(shell.locator('.h-dialog .h-primary'));
    await sleep(1400);
  });

  await scene('s8-close', async () => {
    await harness.post('/__harness/next-day');
    await switchUser('alice');
    await inline.locator('.feed-credit').waitFor();
  });
  await sleep(1200);

  await cdp.send('Page.stopScreencast');
  const filmEnd = now();
  writeFileSync(`${WORK}/recording.json`, JSON.stringify({ filmStart, filmEnd, marks, frames }, null, 2));
  console.log(`Filmed ${(filmEnd - filmStart).toFixed(1)} s in ${frames.length} frames`);
  await context.close();
} finally {
  await browser.close();
  harness.stop();
}
