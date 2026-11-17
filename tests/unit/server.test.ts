import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isErrorResponse,
  isInlineResponse,
  isOkResponse,
  isStateResponse,
  type StateResponse,
} from '../../src/shared/api';
import { BUILT_IN_PROMPTS } from '../../src/shared/prompts';
import { memoryRedis, reddit, redditLog, setSetting } from '../../harness/node/fake-server';
import { KEYS } from '../../src/server/core/keys';
import { advanceDays, call, type Call, freshWorld, install, runCron, user } from './helpers';

const state = (c: Call): StateResponse => {
  if (!isStateResponse(c.json)) throw new Error(`Not a state: ${JSON.stringify(c.json)}`);
  return c.json;
};

const errorCode = (c: Call): string => (isErrorResponse(c.json) ? c.json.code : 'none');

const latestPost = (): string => {
  const post = redditLog.posts.at(-1);
  if (!post) throw new Error('no post');
  return post.id;
};

const alice = user('alice');
const bob = user('bob');
const carol = user('carol');
const mod = user('mod_mia', true);

const vote = (as: ReturnType<typeof user>, order: number[], post = latestPost()) =>
  call('/api/vote', { as, post, body: { order } });

beforeEach(() => freshWorld());
afterEach(() => vi.useRealTimers());

describe('daily rollover', () => {
  it('opens the first line on install with the first queued prompt', async () => {
    await install();
    expect(redditLog.posts).toHaveLength(1);
    const post = redditLog.posts[0];
    expect(post?.title).toBe(`Crowd Line #1: ${BUILT_IN_PROMPTS[0]?.question}`);
    const s = state(await call('/api/state', { as: alice, post: latestPost() }));
    expect(s.line.number).toBe(1);
    expect(s.line.status).toBe('open');
    expect(s.line.day).toBe('2026-12-01');
  });

  it('pins the discussion comment on every new line', async () => {
    await install();
    const pinned = redditLog.comments.find((c) => c.postId === latestPost());
    expect(pinned?.body).toContain('Where did the crowd get it wrong?');
    expect(pinned?.stickied).toBe(true);
  });

  it('is idempotent per UTC day', async () => {
    await install();
    await runCron();
    await call('/internal/menu/post-now', { as: mod, body: { location: 'subreddit', targetId: 't5_x' } });
    expect(redditLog.posts).toHaveLength(1);
  });

  it('opens the next line at 00:00 UTC and closes the previous one', async () => {
    await install();
    const first = latestPost();
    await vote(alice, [0, 1, 2, 3, 4], first);
    await vote(bob, [1, 0, 2, 3, 4], first);
    vi.setSystemTime(new Date('2026-12-01T23:59:58Z'));
    await runCron(); // fires two seconds early: the lookahead still opens Dec 2
    const second = latestPost();
    expect(second).not.toBe(first);
    const today = state(await call('/api/state', { as: alice, post: second }));
    expect(today.line.number).toBe(2);
    expect(today.line.day).toBe('2026-12-02');
    expect(today.line.question).toBe(BUILT_IN_PROMPTS[1]?.question);
    const yesterday = state(await call('/api/state', { as: alice, post: first }));
    expect(yesterday.line.status).toBe('closed');
    expect(yesterday.final?.voters).toBe(2);
    expect(yesterday.today?.number).toBe(2);
  });

  it('expires yesterday\'s votes after 30 days but keeps the anonymous tally', async () => {
    await install();
    await vote(alice, [0, 1, 2, 3, 4]);
    advanceDays(1);
    await runCron();
    expect(memoryRedis.ttlOf(KEYS.votes(1))).toBe(30 * 24 * 60 * 60);
    expect(memoryRedis.ttlOf(KEYS.tally(1))).toBeNull();
  });

  it('shows yesterday\'s verdict when today\'s post opens', async () => {
    await install();
    await vote(alice, [0, 1, 2, 3, 4]);
    await vote(bob, [0, 1, 2, 4, 3]);
    await vote(carol, [4, 1, 2, 3, 0]);
    advanceDays(1);
    await runCron();
    const s = state(await call('/api/state', { as: alice, post: latestPost() }));
    expect(s.verdict?.line.number).toBe(1);
    expect(s.verdict?.crowd.voters).toBe(3);
    // Item 1 is second on every ballot (9 Borda points) and beats item 0,
    // which is first twice and last once (8 points): the steady pick wins.
    expect(s.verdict?.crowd.order[0]).toBe(1);
    expect(s.verdict?.crowd.divisive).toBe(0);
    expect(s.verdict?.mine?.result?.sync).toBeGreaterThan(0);
    const inline = await call('/api/inline', { as: alice, post: latestPost() });
    expect(isInlineResponse(inline.json) && inline.json.verdict?.voters).toBe(3);
  });
});

describe('the one-vote rule', () => {
  it('counts a player once even if they vote twice', async () => {
    await install();
    const first = await vote(alice, [0, 1, 2, 3, 4]);
    const second = await vote(alice, [4, 3, 2, 1, 0]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(state(second).vote).toEqual([0, 1, 2, 3, 4]);
    expect(state(second).players).toBe(1);
  });

  it('counts exactly one of two simultaneous votes (two tabs)', async () => {
    await install();
    const [a, b] = await Promise.all([
      vote(alice, [0, 1, 2, 3, 4]),
      vote(alice, [4, 3, 2, 1, 0]),
    ]);
    const tally = await memoryRedis.hGetAll(KEYS.tally(1));
    const total = Object.values(tally).reduce((sum, n) => sum + Number(n), 0);
    expect(total).toBe(1);
    expect(state(a).vote).toEqual(state(b).vote);
  });

  it('refuses votes on a closed line', async () => {
    await install();
    const first = latestPost();
    advanceDays(1);
    await runCron();
    const late = await vote(alice, [0, 1, 2, 3, 4], first);
    expect(late.status).toBe(409);
    expect(errorCode(late)).toBe('closed');
  });

  it('refuses logged-out votes but lets them preview', async () => {
    await install();
    await vote(alice, [0, 1, 2, 3, 4]);
    const anon = await vote(user('x'), [0, 1, 2, 3, 4]);
    expect(anon.status).toBe(200); // sanity: a logged-in stranger is fine
    const out = await call('/api/vote', { as: null, post: latestPost(), body: { order: [0, 1, 2, 3, 4] } });
    expect(out.status).toBe(401);
    const preview = await call('/api/preview', { as: null, post: latestPost(), body: { order: [0, 1, 2, 3, 4] } });
    expect(preview.status).toBe(200);
    // The preview is never stored.
    expect(state(await call('/api/state', { as: alice, post: latestPost() })).players).toBe(2);
  });

  it('rejects malformed orders', async () => {
    await install();
    expect((await vote(alice, [0, 1, 2, 3])).status).toBe(400);
    expect((await vote(alice, [0, 1, 2, 3, 3])).status).toBe(400);
  });

  it('hides the crowd from logged-in players until they vote', async () => {
    await install();
    await vote(alice, [0, 1, 2, 3, 4]);
    const before = state(await call('/api/state', { as: bob, post: latestPost() }));
    expect(before.result).toBeNull();
    expect(before.final).toBeNull();
    const peek = await call('/api/preview', { as: bob, post: latestPost(), body: { order: [0, 1, 2, 3, 4] } });
    expect(peek.status).toBe(403);
  });
});

describe('small crowds', () => {
  it('lets the first player set the line with no invented score', async () => {
    await install();
    const s = state(await vote(alice, [2, 0, 1, 3, 4]));
    expect(s.players).toBe(1);
    expect(s.result).toBeNull();
    expect(s.shareLine).toBe('📏 Crowd Line #1 · I set the line');
  });

  it('scores the first player once someone else plays', async () => {
    await install();
    await vote(alice, [0, 1, 2, 3, 4]);
    await vote(bob, [1, 0, 2, 3, 4]);
    const s = state(await call('/api/state', { as: alice, post: latestPost() }));
    expect(s.result?.sync).toBe(90);
    expect(s.result?.crowdSize).toBe(1);
    expect(s.result?.early).toBe(true);
  });

  it('scores the tenth player against the nine before them', async () => {
    await install();
    for (let i = 0; i < 9; i++) await vote(user(`p${i}`), [0, 1, 2, 3, 4]);
    const tenth = state(await vote(user('p9'), [0, 1, 2, 4, 3]));
    expect(tenth.result?.crowdSize).toBe(9);
    expect(tenth.result?.early).toBe(true);
    expect(tenth.result?.sync).toBe(90);
    expect(tenth.result?.percentile).toBe(0);
    const eleventh = state(await vote(user('p10'), [0, 1, 2, 3, 4]));
    expect(eleventh.result?.crowdSize).toBe(10);
    expect(eleventh.result?.early).toBe(false);
  });
});

describe('streaks', () => {
  it('counts consecutive days and resets after a missed day', async () => {
    await install();
    await vote(alice, [0, 1, 2, 3, 4]);
    for (let day = 0; day < 2; day++) {
      advanceDays(1);
      await runCron();
      await vote(alice, [0, 1, 2, 3, 4]);
    }
    let s = state(await call('/api/state', { as: alice, post: latestPost() }));
    expect(s.me.streak).toBe(3);
    advanceDays(1);
    await runCron(); // alice skips line 4
    s = state(await call('/api/state', { as: alice, post: latestPost() }));
    expect(s.me.streak).toBe(3); // still alive: she can play today
    advanceDays(1);
    await runCron();
    s = state(await call('/api/state', { as: alice, post: latestPost() }));
    expect(s.me.streak).toBe(0); // broken
    s = state(await vote(alice, [0, 1, 2, 3, 4]));
    expect(s.me.streak).toBe(1);
    expect(s.me.best).toBe(3);
    expect(s.me.played).toBe(4);
  });

  it('sets streak flair without replacing flair the player chose', async () => {
    await install();
    redditLog.flair.bob = 'Pizza enjoyer';
    await vote(alice, [0, 1, 2, 3, 4]);
    await vote(bob, [0, 1, 2, 3, 4]);
    advanceDays(1);
    await runCron();
    await vote(alice, [0, 1, 2, 3, 4]);
    await vote(bob, [0, 1, 2, 3, 4]);
    expect(redditLog.flair.alice).toBe('📏 2-day streak');
    expect(redditLog.flair.bob).toBe('Pizza enjoyer');
  });

  it('respects the moderator setting that turns flair off', async () => {
    setSetting('streakFlair', false);
    await install();
    await vote(alice, [0, 1, 2, 3, 4]);
    advanceDays(1);
    await runCron();
    await vote(alice, [0, 1, 2, 3, 4]);
    expect(redditLog.flair.alice).toBeUndefined();
  });
});

describe('comments and subscribing', () => {
  it('replies to the pinned comment with the server-built share line', async () => {
    await install();
    await vote(alice, [0, 1, 2, 3, 4]);
    await vote(bob, [4, 1, 2, 3, 0]);
    const res = await call('/api/comment', { as: bob, post: latestPost(), body: { text: '' } });
    expect(isOkResponse(res.json)).toBe(true);
    const pinned = redditLog.comments.find((c) => c.stickied);
    const reply = redditLog.comments.at(-1);
    expect(reply?.parentId).toBe(pinned?.id);
    expect(reply?.authorName).toBe('bob');
    expect(reply?.body).toMatch(/^📏 Crowd Line #1 · \d+% in sync · hot take: /);
  });

  it('posts a top-level comment when the player adds their own take', async () => {
    await install();
    await vote(alice, [0, 1, 2, 3, 4]);
    await call('/api/comment', { as: alice, post: latestPost(), body: { text: 'Waffles are just pancakes with abs.' } });
    const comment = redditLog.comments.at(-1);
    expect(comment?.parentId).toBe(latestPost());
    expect(comment?.body).toContain('Waffles are just pancakes with abs.');
  });

  it('will not comment before the player has voted', async () => {
    await install();
    const res = await call('/api/comment', { as: alice, post: latestPost(), body: { text: '' } });
    expect(res.status).toBe(403);
  });

  it('subscribes only when asked and remembers it', async () => {
    await install();
    expect(state(await call('/api/state', { as: alice, post: latestPost() })).me.subscribed).toBe(false);
    await call('/api/subscribe', { as: alice, post: latestPost(), body: {} });
    expect(redditLog.subscribers).toEqual(['alice']);
    expect(state(await call('/api/state', { as: alice, post: latestPost() })).me.subscribed).toBe(true);
  });
});

describe('community prompts', () => {
  const proposal = {
    question: 'Rank these dinners, best to worst',
    items: ['🍕 Pizza', '🌮 Tacos', '🍣 Sushi', 'Pierogi', '🥗 Salad'],
  };

  it('runs an approved prompt next, credited to its author', async () => {
    await install();
    const sent = await call('/api/propose', { as: carol, post: latestPost(), body: proposal });
    expect(isOkResponse(sent.json)).toBe(true);
    expect(state(await call('/api/state', { as: carol, post: latestPost() })).me.pendingProposals).toHaveLength(1);

    const review = await call('/internal/menu/review', { as: mod, body: { location: 'subreddit', targetId: 't5_x' } });
    expect(JSON.stringify(review.json)).toContain('Rank these dinners');
    const decided = await call('/internal/form/review', {
      as: mod,
      body: {
        decision: ['next:c1'],
        question: proposal.question,
        item1: '🍕 Pizza',
        item2: '🌮 Tacos',
        item3: '🍣 Sushi',
        item4: '🥟 Pierogi',
        item5: '🥗 Salad',
      },
    });
    expect(JSON.stringify(decided.json)).toContain('Approved');

    advanceDays(1);
    await runCron();
    expect(redditLog.posts.at(-1)?.title).toBe('Crowd Line #2: Rank these dinners, best to worst');
    const s = state(await call('/api/state', { as: carol, post: latestPost() }));
    expect(s.line.author).toBe('carol');
    expect(s.line.items[3]).toEqual({ icon: '🥟', label: 'Pierogi' });
    expect(s.me.isAuthor).toBe(true);
    expect(s.me.pendingProposals).toHaveLength(0);
    // The proposal itself is deleted once the line has its own copy.
    expect(await memoryRedis.hGet(KEYS.community, 'c1')).toBeUndefined();
  });

  it('lets moderators reject (and so delete) a proposal', async () => {
    await install();
    await call('/api/propose', { as: carol, post: latestPost(), body: proposal });
    await call('/internal/form/review', {
      as: mod,
      body: { decision: ['reject:c1'], question: proposal.question, item1: 'a', item2: 'b', item3: 'c', item4: 'd', item5: 'e' },
    });
    expect(await memoryRedis.hGet(KEYS.community, 'c1')).toBeUndefined();
  });

  it('does not let a non-moderator submit the review form', async () => {
    await install();
    await call('/api/propose', { as: carol, post: latestPost(), body: proposal });
    await call('/internal/form/review', {
      as: carol,
      body: { decision: ['next:c1'], question: proposal.question, item1: 'a', item2: 'b', item3: 'c', item4: 'd', item5: 'e' },
    });
    expect(await memoryRedis.zCard(KEYS.review)).toBe(1);
  });

  it('trusts the moderator-only menu when Reddit cannot read permissions', async () => {
    await install();
    await call('/api/propose', { as: carol, post: latestPost(), body: proposal });
    const spy = vi.spyOn(reddit, 'getCurrentUser').mockRejectedValue(new Error('timeout'));
    await call('/internal/form/review', {
      as: mod,
      body: { decision: ['next:c1'], question: proposal.question, item1: 'a', item2: 'b', item3: 'c', item4: 'd', item5: 'e' },
    });
    spy.mockRestore();
    expect(await memoryRedis.zCard(KEYS.review)).toBe(0);
  });

  it('lets players withdraw their own pending prompt', async () => {
    await install();
    await call('/api/propose', { as: carol, post: latestPost(), body: proposal });
    const bobTry = await call('/api/proposals/withdraw', { as: bob, post: latestPost(), body: { id: 'c1' } });
    expect(bobTry.status).toBe(404);
    const mine = await call('/api/proposals/withdraw', { as: carol, post: latestPost(), body: { id: 'c1' } });
    expect(isOkResponse(mine.json)).toBe(true);
    expect(await memoryRedis.hGet(KEYS.community, 'c1')).toBeUndefined();
  });

  it('rejects junk and limits pending proposals per player', async () => {
    await install();
    const bad = await call('/api/propose', {
      as: carol,
      post: latestPost(),
      body: { question: 'Visit www.example.com', items: proposal.items },
    });
    expect(errorCode(bad)).toBe('invalid');
    for (let i = 0; i < 3; i++) {
      await call('/api/propose', { as: carol, post: latestPost(), body: { ...proposal, question: `${proposal.question} ${i}` } });
    }
    const fourth = await call('/api/propose', { as: carol, post: latestPost(), body: proposal });
    expect(errorCode(fourth)).toBe('invalid');
  });

  it('reorders the queue from the moderator form', async () => {
    await install();
    const second = BUILT_IN_PROMPTS[2]?.id ?? '';
    await call('/internal/form/queue', { as: mod, body: { prompt: [second], move: ['top'] } });
    advanceDays(1);
    await runCron();
    expect(redditLog.posts.at(-1)?.title).toContain(BUILT_IN_PROMPTS[2]?.question ?? '?');
  });
});

describe('moderation clean-up', () => {
  it('forgets a deleted daily post', async () => {
    await install();
    const post = latestPost();
    await vote(alice, [0, 1, 2, 3, 4]);
    await call('/internal/triggers/on-post-delete', { body: { type: 'PostDelete', postId: post } });
    expect((await call('/api/state', { as: alice, post })).status).toBe(404);
    expect(await memoryRedis.hGetAll(KEYS.votes(1))).toEqual({});
  });
});
