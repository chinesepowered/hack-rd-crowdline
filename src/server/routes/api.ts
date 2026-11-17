// Endpoints called by the web views. Devvit fills `context` with the post,
// subreddit and (when logged in) the user for every request.

import { context, reddit, redis } from '@devvit/web/server';
import type { T1, T3 } from '@devvit/web/shared';
import { type Context, Hono } from 'hono';
import {
  type ErrorCode,
  type ErrorResponse,
  isCommentRequest,
  isProposeRequest,
  isVoteRequest,
  isWithdrawRequest,
  type OkResponse,
} from '../../shared/api';
import type { Guard } from '../../shared/schema';
import { isOrder } from '../../shared/scoring';
import { submitProposal, withdrawProposal } from '../core/community';
import { buildInline, buildPreview, buildState, castVote, getVote, type Viewer } from '../core/game';
import { KEYS } from '../core/keys';
import { lineForPost, type LineRecord } from '../core/lines';
import { markSubscribed } from '../core/users';

export const api = new Hono();

type Status = 400 | 401 | 403 | 404 | 409 | 429 | 500;

const fail = (c: Context, code: ErrorCode, message: string, status: Status) =>
  c.json<ErrorResponse>({ type: 'error', code, message }, status);

const ok = (c: Context, message: string) => c.json<OkResponse>({ type: 'ok', message });

const readBody = async <T>(c: Context, guard: Guard<T>): Promise<T | null> => {
  try {
    const body: unknown = await c.req.json();
    return guard(body) ? body : null;
  } catch {
    return null;
  }
};

const viewer = async (): Promise<Viewer> => {
  const userId = context.userId ?? null;
  if (!userId) return { userId: null, username: null };
  const username = context.username ?? (await reddit.getCurrentUsername()) ?? null;
  return { userId, username };
};

const thisLine = async (): Promise<LineRecord | null> => {
  const postId = context.postId;
  if (!postId) return null;
  const line = await lineForPost(postId);
  return line && line.status !== 'deleted' ? line : null;
};

const NOT_A_LINE = 'This post is not a Crowd Line day.';

api.get('/state', async (c) => {
  const line = await thisLine();
  if (!line) return fail(c, 'not_found', NOT_A_LINE, 404);
  return c.json(await buildState(line, await viewer(), new Date()));
});

api.get('/inline', async (c) => {
  const line = await thisLine();
  if (!line) return fail(c, 'not_found', NOT_A_LINE, 404);
  return c.json(await buildInline(line, await viewer()));
});

api.post('/vote', async (c) => {
  const body = await readBody(c, isVoteRequest);
  if (!body || !isOrder(body.order)) {
    return fail(c, 'bad_request', 'A vote is all five items, each once.', 400);
  }
  const who = await viewer();
  if (!who.userId) return fail(c, 'logged_out', 'Log in to count your vote.', 401);
  const line = await thisLine();
  if (!line) return fail(c, 'not_found', NOT_A_LINE, 404);
  const outcome = await castVote(line, who.userId, who.username ?? 'player', body.order, Date.now());
  if (outcome.kind === 'closed') {
    return fail(c, 'closed', 'Voting closed when the next line opened.', 409);
  }
  return c.json(await buildState(line, who, new Date()));
});

api.post('/preview', async (c) => {
  const body = await readBody(c, isVoteRequest);
  if (!body || !isOrder(body.order)) {
    return fail(c, 'bad_request', 'A ranking is all five items, each once.', 400);
  }
  if (context.userId) {
    // Logged-in players see the crowd only after their vote counts.
    return fail(c, 'invalid', 'Lock in your vote to see the crowd.', 403);
  }
  const line = await thisLine();
  if (!line) return fail(c, 'not_found', NOT_A_LINE, 404);
  return c.json(await buildPreview(line, body.order));
});

const MAX_COMMENTS_PER_LINE = 3;
const MAX_COMMENT_TEXT = 500;

api.post('/comment', async (c) => {
  const body = await readBody(c, isCommentRequest);
  if (!body) return fail(c, 'bad_request', 'Bad comment request.', 400);
  const who = await viewer();
  if (!who.userId) return fail(c, 'logged_out', 'Log in to comment.', 401);
  const line = await thisLine();
  if (!line) return fail(c, 'not_found', NOT_A_LINE, 404);
  if (!(await getVote(line.number, who.userId))) {
    return fail(c, 'invalid', 'Lock in your ranking first.', 403);
  }
  const extra = body.text.trim().slice(0, MAX_COMMENT_TEXT);
  const count = await redis.hIncrBy(KEYS.comments(line.number), who.userId, 1);
  if (count > MAX_COMMENTS_PER_LINE) {
    await redis.hIncrBy(KEYS.comments(line.number), who.userId, -1);
    return fail(c, 'rate_limited', 'That is plenty of comments for one day.', 429);
  }
  // The score text is built on the server from the stored vote, never from the client.
  const state = await buildState(line, who, new Date());
  const share = state.shareLine ?? `📏 Crowd Line #${line.number}`;
  try {
    if (extra) {
      // A score with the player's own argument goes top level.
      await reddit.submitComment({ id: postId(line), text: `${share}\n\n${extra}`, runAs: 'USER' });
    } else {
      // A bare score replies to the pinned comment, as Reddit's guidelines ask.
      const parent: T1 | T3 = line.pinnedCommentId ? commentId(line.pinnedCommentId) : postId(line);
      await reddit.submitComment({ id: parent, text: share, runAs: 'USER' });
    }
  } catch (error) {
    await redis.hIncrBy(KEYS.comments(line.number), who.userId, -1);
    console.error('Comment failed', error);
    return fail(c, 'failed', 'Reddit did not accept the comment. Try again in a moment.', 500);
  }
  return ok(c, extra ? 'Posted your take to the thread' : 'Posted your score under the pinned comment');
});

api.post('/subscribe', async (c) => {
  const who = await viewer();
  if (!who.userId) return fail(c, 'logged_out', 'Log in to join.', 401);
  try {
    await reddit.subscribeToCurrentSubreddit();
  } catch (error) {
    console.error('Subscribe failed', error);
    return fail(c, 'failed', 'Could not join right now. Try again later.', 500);
  }
  await markSubscribed(who.userId);
  return ok(c, `Joined r/${context.subredditName ?? 'the community'}. See you tomorrow!`);
});

api.post('/propose', async (c) => {
  const body = await readBody(c, isProposeRequest);
  if (!body) return fail(c, 'bad_request', 'Bad proposal request.', 400);
  const who = await viewer();
  if (!who.userId || !who.username) {
    return fail(c, 'logged_out', 'Log in to propose a prompt.', 401);
  }
  const result = await submitProposal(who.userId, who.username, body.question, body.items, Date.now());
  if (!result.ok) return fail(c, 'invalid', result.message, 400);
  return ok(c, 'Sent to the mods. If they approve it, it runs as a daily line with your name on it.');
});

api.post('/proposals/withdraw', async (c) => {
  const body = await readBody(c, isWithdrawRequest);
  if (!body) return fail(c, 'bad_request', 'Bad request.', 400);
  const who = await viewer();
  if (!who.userId) return fail(c, 'logged_out', 'Log in first.', 401);
  const done = await withdrawProposal(who.userId, body.id);
  if (!done) return fail(c, 'not_found', 'That prompt is no longer waiting.', 404);
  return ok(c, 'Withdrawn and deleted.');
});

const postId = (line: LineRecord): T3 => {
  const id = line.postId;
  return id.startsWith('t3_') ? `t3_${id.slice(3)}` : `t3_${id}`;
};

const commentId = (id: string): T1 => (id.startsWith('t1_') ? `t1_${id.slice(3)}` : `t1_${id}`);
