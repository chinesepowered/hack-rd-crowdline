import { expect, test } from '@playwright/test';
import {
  castVote,
  expectAccessible,
  expectNoScroll,
  gameView,
  harnessState,
  inlineView,
  nextDay,
  openGame,
  openShell,
  rankedLabels,
  resetAndInstall,
  submitForm,
  toast,
} from './harness';

const CROWD: number[][] = [
  [0, 1, 2, 3, 4],
  [1, 0, 2, 3, 4],
  [0, 2, 1, 4, 3],
  [1, 0, 2, 4, 3],
  [0, 1, 3, 2, 4],
  [2, 0, 1, 3, 4],
  [0, 1, 2, 4, 3],
  [4, 0, 1, 2, 3],
  [0, 3, 1, 2, 4],
];

test('the feed view shows the question, five chips, players so far and one button', async ({ page, request }) => {
  await resetAndInstall(request);
  await openShell(page, 'alice');
  const inline = inlineView(page);
  await expect(inline.locator('.feed-q')).toHaveText('Rank these breakfasts, best to worst');
  await expect(inline.locator('.chip')).toHaveCount(5);
  await expect(inline.locator('.feed-count')).toHaveText('Be the first to set the line');
  await expect(inline.getByRole('button')).toHaveCount(1);
  await expect(inline.getByRole('button')).toHaveText(/Rank them/);
  await expectNoScroll(page, 'inline.html');
  await expectAccessible(page, 'iframe.h-inline');
});

test('the feed view still fits a 288px-wide post (the narrowest Reddit uses)', async ({ page, request }) => {
  await page.setViewportSize({ width: 288, height: 844 });
  const postId = await resetAndInstall(request);
  await openShell(page, 'alice');
  await expectNoScroll(page, 'inline.html');
  await castVote(request, 'alice', postId, [0, 1, 2, 3, 4]);
  await castVote(request, 'bob', postId, [1, 0, 2, 3, 4]);
  await page.reload();
  await expect(inlineView(page).locator('.sync-num')).toBeVisible();
  await expectNoScroll(page, 'inline.html');
});

test('first visit: one hint at a time, drag, tap-to-swap, and the first player sets the line', async ({ page, request }) => {
  await resetAndInstall(request);
  await openShell(page, 'alice');
  const game = await openGame(page);

  // Hint 1, then nothing else until the first move.
  await expect(game.locator('.hint')).toHaveCount(1);
  await expect(game.locator('.hint')).toHaveText(/Drag to order/);
  await expectNoScroll(page, 'game.html');
  await expectAccessible(page, 'iframe.h-game');

  // Drag the bottom card to the top.
  const before = await rankedLabels(game);
  const last = game.locator('.card').filter({ hasText: before[4] ?? '' });
  const first = game.locator('.card').filter({ hasText: before[0] ?? '' });
  const from = await last.boundingBox();
  const to = await first.boundingBox();
  if (!from || !to) throw new Error('cards not laid out');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + ((to.y - from.y) * i) / 12);
  }
  await page.mouse.up();
  await expect.poll(() => rankedLabels(game)).toEqual([before[4], before[0], before[1], before[2], before[3]]);

  // Hint 2 replaces hint 1.
  await expect(game.locator('.hint')).toHaveCount(1);
  await expect(game.locator('.hint')).toHaveText(/Lock it in/);

  // Tap two cards to swap them.
  const now = await rankedLabels(game);
  await game.locator('.card').filter({ hasText: now[1] ?? '' }).click();
  await game.locator('.card').filter({ hasText: now[3] ?? '' }).click();
  await expect.poll(() => rankedLabels(game)).toEqual([now[0], now[3], now[2], now[1], now[4]]);

  await game.getByRole('button', { name: 'Lock it in' }).click();
  await expect(game.locator('.set-line')).toHaveText('You set the line.');
  await expect(game.locator('.share-line')).toHaveText('📏 Crowd Line #1 · I set the line');
  await expectNoScroll(page, 'game.html');

  // The feed view tells them their score comes later.
  await page.getByRole('button', { name: 'Close expanded view' }).click();
  await expect(inlineView(page).locator('.set-line')).toHaveText('You set the line.');
  await expect(inlineView(page).locator('.feed-sub')).toContainText('once others play');

  // Someone else plays; when alice comes back her score is revealed once.
  const postId = (await harnessState(request)).posts.at(-1)?.id ?? '';
  await castVote(request, 'bob', postId, [0, 1, 2, 3, 4]);
  await page.reload();
  await expect(inlineView(page).locator('.sync-num')).toBeVisible();
  const back = await openGame(page);
  await expect(back.locator('.crowd-label')).toContainText('Early crowd: 1 player so far');
  await back.getByRole('button', { name: 'See your card' }).click();
  await expect(back.locator('.ticket-num')).toBeVisible();
  await page.getByRole('button', { name: 'Close expanded view' }).click();
  const again = await openGame(page);
  await expect(again.locator('.ticket-num')).toBeVisible();
});

test('the tenth player gets the reveal, the result card, a comment and a subscription', async ({ page, request }) => {
  const postId = await resetAndInstall(request);
  for (const [i, order] of CROWD.entries()) await castVote(request, `crowd${i}`, postId, order);

  await openShell(page, 'alice');
  await expect(inlineView(page).locator('.feed-count')).toHaveText('9 players so far');
  const game = await openGame(page);
  // One keyboard move, so the journey has progress and an interaction.
  await game.locator('.card').first().focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await game.getByRole('button', { name: 'Lock it in' }).click();

  // The reveal: early crowd of the nine players before alice.
  await expect(game.locator('.crowd-label')).toContainText('Early crowd: 9 players so far');
  await expect(game.locator('.crowd-card')).toHaveCount(5);
  await expect(game.locator('.histo')).toHaveCount(5);
  await expect(game.locator('.take')).toHaveClass(/is-in/, { timeout: 8000 });
  const sync = Number(await game.locator('.score-digits').innerText());
  expect(sync % 10).toBe(0);
  await expectNoScroll(page, 'game.html');
  await expectAccessible(page, 'iframe.h-game');

  await game.getByRole('button', { name: 'See your card' }).click();
  await expect(game.locator('.ticket-num')).toContainText(String(sync));
  await expect(game.locator('.stats')).toContainText('1 day');
  await expect(game.locator('.share-line')).toHaveText(new RegExp(`^📏 Crowd Line #1 · ${sync}% in sync · `));
  await expect(game.locator('.countdown')).toContainText('Next line in');
  await expectNoScroll(page, 'game.html');
  await expectAccessible(page, 'iframe.h-game');

  // Post it as a comment (no take: it replies to the pinned comment).
  await game.getByRole('button', { name: 'Post it as a comment' }).click();
  await submitForm(page, {});
  await expect(toast(page)).toContainText('pinned comment');
  const state = await harnessState(request);
  const pinned = state.comments.find((c) => c.stickied);
  const mine = state.comments.find((c) => c.authorName === 'alice');
  expect(mine?.parentId).toBe(pinned?.id);
  expect(mine?.body).toMatch(/^📏 Crowd Line #1/);

  // Join the subreddit; the prompt goes away.
  await game.getByRole('button', { name: 'Join r/CrowdLine' }).click();
  await expect(toast(page).last()).toContainText('Joined r/CrowdLine');
  await expect(game.getByRole('button', { name: 'Join r/CrowdLine' })).toHaveCount(0);
  expect((await harnessState(request)).subscribers).toContain('alice');

  // The feed view now shows alice's sync and the crowd's number one.
  await page.getByRole('button', { name: 'Close expanded view' }).click();
  await expect(inlineView(page).locator('.sync-num')).toHaveText(`${sync}%`);
  await expect(inlineView(page).locator('.top-item')).toBeVisible();

  // Journeys: every event type the brief asks for was sent, and the end
  // carries the game result (a win is a sync of 70 or more).
  const journeys = (await harnessState(request)).journeys;
  const types = new Set(journeys.map((j) => j.type));
  for (const type of ['App.Ready', 'Journey.Start', 'Journey.Progress', 'Journey.Interaction', 'Journey.End']) {
    expect(types.has(type), type).toBe(true);
  }
  const end = journeys.find((j) => j.type === 'Journey.End');
  expect(JSON.stringify(end?.detail)).toContain(`"score":${sync}`);
  expect(JSON.stringify(end?.detail)).toContain(`"win":${sync >= 70}`);
});

test('the next day opens with yesterday\'s verdict, keeps the streak, and archives the old post', async ({ page, request }) => {
  const first = await resetAndInstall(request);
  for (const [i, order] of CROWD.slice(0, 4).entries()) await castVote(request, `crowd${i}`, first, order);
  await castVote(request, 'alice', first, [0, 1, 2, 3, 4]);
  await nextDay(request);

  await openShell(page, 'alice');
  await expect(inlineView(page).locator('.feed-note')).toContainText('Yesterday: 🥞 Pancakes topped #1');
  const game = await openGame(page);
  await expect(game.locator('.verdict-eyebrow')).toContainText("Yesterday's verdict");
  await expect(game.locator('.final-row')).toHaveCount(5);
  await expect(game.locator('.verdict-stats')).toContainText('5 players');
  await expect(game.locator('.verdict-stats')).toContainText('Most divisive');
  await expect(game.locator('.verdict-stats')).toContainText('% in sync');
  await expectNoScroll(page, 'game.html');
  await expectAccessible(page, 'iframe.h-game');

  await game.getByRole('button', { name: "Rank today's line" }).click();
  await expect(game.locator('.question')).toHaveText('Rank these pizza toppings, best to worst');
  await game.getByRole('button', { name: 'Lock it in' }).click();
  await expect(game.locator('.stats')).toContainText('2 days');
  expect((await harnessState(request)).flair.alice).toBe('📏 2-day streak');

  // Yesterday's post is read-only with its final results.
  await page.getByRole('button', { name: 'Close expanded view' }).click();
  await page.goto(`/harness/web/index.html?user=alice&post=${first}`);
  await expect(inlineView(page).getByRole('button')).toHaveText(/See the verdict/);
  const old = await openGame(page);
  await expect(old.locator('.verdict-eyebrow')).toContainText('The final verdict');
  await expect(old.getByRole('button', { name: /Play today's line/ })).toBeVisible();
  await expect(old.getByRole('button', { name: 'Lock it in' })).toHaveCount(0);
});

test('a player proposes a prompt, a moderator approves it, and it runs credited to them', async ({ page, request }) => {
  const postId = await resetAndInstall(request);
  await castVote(request, 'carol', postId, [0, 1, 2, 3, 4]);

  // Carol proposes from her result card.
  await openShell(page, 'carol');
  const game = await openGame(page);
  await game.getByRole('button', { name: 'Propose a line' }).click();
  await submitForm(page, {
    Question: 'Rank these dinners, best to worst',
    'Thing 1': '🍕 Pizza',
    'Thing 2': '🌮 Tacos',
    'Thing 3': '🍣 Sushi',
    'Thing 4': 'Pierogi',
    'Thing 5': '🥗 Salad',
  });
  await expect(toast(page)).toContainText('Sent to the mods');
  await expect(game.locator('.pending')).toContainText('Rank these dinners');

  // A moderator reviews it from the subreddit menu and runs it next.
  await page.goto('/harness/web/index.html?user=mod_mia');
  await page.getByRole('button', { name: 'Crowd Line: review community prompts' }).click();
  await expect(page.locator('.h-dialog')).toContainText('Review prompt by u/carol');
  await submitForm(page, { 'Thing 4': '🥟 Pierogi' });
  await expect(toast(page)).toContainText('Approved');

  await nextDay(request);
  await openShell(page, 'carol');
  await expect(inlineView(page).locator('.feed-q')).toHaveText('Rank these dinners, best to worst');
  await expect(inlineView(page).locator('.chip').nth(3)).toContainText('Pierogi');
  const day2 = await openGame(page);
  await day2.getByRole('button', { name: "Rank today's line" }).click();
  await day2.getByRole('button', { name: 'Lock it in' }).click();
  await expect(day2.locator('.maker')).toHaveText("Prompt maker: you wrote today's line");
});

test('a logged-out visitor can play and see the crowd, then log in to count it', async ({ page, request }) => {
  const postId = await resetAndInstall(request);
  for (const [i, order] of CROWD.slice(0, 3).entries()) await castVote(request, `crowd${i}`, postId, order);

  await openShell(page, '');
  const game = await openGame(page);
  await expect(game.locator('.players-note')).toContainText('your vote will not count');
  const order = await rankedLabels(game);
  await game.getByRole('button', { name: 'Lock it in' }).click();
  await expect(game.locator('.not-counted')).toHaveText('Not counted');
  await game.getByRole('button', { name: 'See how you did' }).click();
  await expect(game.locator('.login-pitch')).toContainText('Log in to count your vote and keep a streak');
  expect((await harnessState(request)).journeys.length).toBeGreaterThan(0);

  // Reddit's login prompt; afterwards the ranking is waiting for them.
  await game.getByRole('button', { name: 'Log in to count it' }).click();
  await page.locator('.h-dialog').getByRole('button', { name: 'u/dan' }).click();
  const back = gameView(page);
  await expect(back.locator('.restored')).toContainText('We kept the ranking');
  expect(await rankedLabels(back)).toEqual(order);
  await back.getByRole('button', { name: 'Lock it in' }).click();
  await expect(back.locator('.crowd-label')).toContainText('3 players so far');
  await expect(back.locator('.not-counted')).toHaveCount(0);
});

test('keyboard only: pick up, move, drop, and lock in', async ({ page, request }) => {
  const postId = await resetAndInstall(request);
  await castVote(request, 'crowd0', postId, [0, 1, 2, 3, 4]);
  await openShell(page, 'erin');
  const game = await openGame(page);
  const before = await rankedLabels(game);
  await game.locator('.card').filter({ hasText: before[0] ?? '' }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect.poll(() => rankedLabels(game)).toEqual([before[1], before[2], before[0], before[3], before[4]]);
  await expect(game.locator('[aria-live="polite"]').first()).toContainText('dropped at position 3');
  await page.keyboard.press('Tab');
  await expect(game.getByRole('button', { name: 'Lock it in' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(game.locator('.score-digits')).toBeVisible();
});

test('reduced motion shows the final reveal at once', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const postId = await resetAndInstall(request);
  await castVote(request, 'crowd0', postId, [4, 3, 2, 1, 0]);
  await openShell(page, 'alice');
  const game = await openGame(page);
  await game.getByRole('button', { name: 'Lock it in' }).click();
  await expect(game.locator('.take')).toHaveClass(/is-in/, { timeout: 1500 });
});

test('dark mode stays accessible', async ({ page, request }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const postId = await resetAndInstall(request);
  for (const [i, order] of CROWD.slice(0, 5).entries()) await castVote(request, `crowd${i}`, postId, order);
  await openShell(page, 'alice');
  await expectAccessible(page, 'iframe.h-inline');
  const game = await openGame(page);
  await expectAccessible(page, 'iframe.h-game');
  await game.getByRole('button', { name: 'Lock it in' }).click();
  await expect(game.locator('.take')).toHaveClass(/is-in/, { timeout: 8000 });
  await expectAccessible(page, 'iframe.h-game');
  await game.getByRole('button', { name: 'See your card' }).click();
  await expectAccessible(page, 'iframe.h-game');
});

test('older posts show their final results to someone who never played', async ({ page, request }) => {
  const first = await resetAndInstall(request);
  for (const [i, order] of CROWD.slice(0, 3).entries()) await castVote(request, `crowd${i}`, first, order);
  await nextDay(request);
  await page.goto(`/harness/web/index.html?user=bob&post=${first}`);
  await expect(inlineView(page).locator('.feed-date')).toContainText('Final');
  const game = await openGame(page);
  await expect(game.locator('.final-row').first()).toContainText('Pancakes');
  await expect(gameView(page).locator('.verdict-stats')).toContainText('3 players');
});
