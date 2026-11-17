// Daily lines: one post per UTC day. Opening a line closes the one before it.

import { redis, reddit } from '@devvit/web/server';
import type { T3 } from '@devvit/web/shared';
import type { CrowdView, LinePostData, LineView } from '../../shared/api';
import { isCrowdView } from '../../shared/api';
import { utcDay } from '../../shared/dates';
import type { Prompt } from '../../shared/prompts';
import { arrayOf, object, parseJson, str } from '../../shared/schema';
import {
  crowdStats,
  mostDivisive,
  splitShares,
  type CrowdStats,
  tallyFromHash,
} from '../../shared/scoring';
import type { Item } from '../../shared/text';
import { retireProposal } from './community';
import { KEYS, VOTE_RETENTION_SECONDS } from './keys';
import { dequeue, peekNext } from './queue';

export type LineStatus = 'open' | 'closed' | 'deleted';

export type LineRecord = {
  number: number;
  day: string;
  postId: string;
  permalink: string;
  promptId: string;
  question: string;
  ends: [string, string];
  items: Item[];
  author: string | null;
  status: LineStatus;
  openedAt: number;
  closedAt: number | null;
  pinnedCommentId: string | null;
  final: CrowdView | null;
};

const isItems = arrayOf(object({ label: str, icon: str }));
const isEnds = arrayOf(str);

const toHash = (line: LineRecord): Record<string, string> => ({
  number: String(line.number),
  day: line.day,
  postId: line.postId,
  permalink: line.permalink,
  promptId: line.promptId,
  question: line.question,
  ends: JSON.stringify(line.ends),
  items: JSON.stringify(line.items),
  author: line.author ?? '',
  status: line.status,
  openedAt: String(line.openedAt),
  closedAt: line.closedAt === null ? '' : String(line.closedAt),
  pinnedCommentId: line.pinnedCommentId ?? '',
  final: line.final ? JSON.stringify(line.final) : '',
});

const fromHash = (hash: Record<string, string>): LineRecord | null => {
  const number = Number(hash.number);
  const ends = parseJson(hash.ends, isEnds);
  const items = parseJson(hash.items, isItems);
  const status = hash.status;
  if (!Number.isInteger(number) || number < 1 || !ends || !items) return null;
  const [top, bottom] = ends;
  if (top === undefined || bottom === undefined) return null;
  if (status !== 'open' && status !== 'closed' && status !== 'deleted') return null;
  return {
    number,
    day: hash.day ?? '',
    postId: hash.postId ?? '',
    permalink: hash.permalink ?? '',
    promptId: hash.promptId ?? '',
    question: hash.question ?? '',
    ends: [top, bottom],
    items,
    author: hash.author ? hash.author : null,
    status,
    openedAt: Number(hash.openedAt) || 0,
    closedAt: hash.closedAt ? Number(hash.closedAt) : null,
    pinnedCommentId: hash.pinnedCommentId ? hash.pinnedCommentId : null,
    final: parseJson(hash.final, isCrowdView),
  };
};

export const getLine = async (n: number): Promise<LineRecord | null> => {
  if (!Number.isInteger(n) || n < 1) return null;
  const hash = await redis.hGetAll(KEYS.line(n));
  return Object.keys(hash).length > 0 ? fromHash(hash) : null;
};

const saveLine = async (line: LineRecord): Promise<void> => {
  await redis.hSet(KEYS.line(line.number), toHash(line));
};

export const latestLineNumber = async (): Promise<number> =>
  Number((await redis.hGet(KEYS.meta, 'lines')) ?? 0) || 0;

/** The line that takes votes today, if there is one. */
export const currentLine = async (): Promise<LineRecord | null> => {
  const line = await getLine(await latestLineNumber());
  return line?.status === 'open' ? line : null;
};

export const lineForPost = async (postId: string): Promise<LineRecord | null> => {
  const n = Number((await redis.hGet(KEYS.linesByPost, postId)) ?? 0);
  return getLine(n);
};

export const postUrl = (line: LineRecord): string =>
  `https://www.reddit.com${line.permalink}`;

export const toLineView = (line: LineRecord): LineView => ({
  number: line.number,
  day: line.day,
  postId: line.postId,
  question: line.question,
  ends: line.ends,
  items: line.items,
  author: line.author,
  status: line.status === 'open' ? 'open' : 'closed',
});

export const toCrowdView = (stats: CrowdStats): CrowdView => {
  const divisive = mostDivisive(stats);
  return {
    voters: stats.voters,
    order: stats.order,
    dist: stats.dist,
    divisive,
    split: divisive === null ? null : splitShares(stats, divisive),
  };
};

export const readTally = async (n: number): Promise<Map<string, number>> =>
  tallyFromHash(await redis.hGetAll(KEYS.tally(n)));

const postData = (n: number, day: string, prompt: Prompt): LinePostData => ({
  kind: 'crowd-line',
  number: n,
  day,
  question: prompt.question,
  ends: prompt.ends,
  items: prompt.items,
  author: prompt.author,
});

const textFallback = (n: number, prompt: Prompt): string =>
  [
    `**Crowd Line #${n}: ${prompt.question}**`,
    '',
    prompt.items.map((item) => item.label).join(' · '),
    '',
    'Rank all five in the post on new Reddit or in the Reddit app. You score by thinking like the crowd, not by being right.',
    ...(prompt.author ? ['', `Prompt by u/${prompt.author}`] : []),
  ].join('\n');

export const PINNED_COMMENT = [
  '**Where did the crowd get it wrong?**',
  '',
  'Make your case below. Score posts from the game go in the replies to this comment, so the main thread stays free for the arguments.',
].join('\n');

/** Closes a line and stores its final verdict. Idempotent. */
export const closeLine = async (n: number, now: number): Promise<void> => {
  const line = await getLine(n);
  if (!line || line.status !== 'open') return;
  const stats = crowdStats(await readTally(n));
  await saveLine({ ...line, status: 'closed', closedAt: now, final: toCrowdView(stats) });
  await redis.expire(KEYS.votes(n), VOTE_RETENTION_SECONDS);
  await redis.expire(KEYS.comments(n), VOTE_RETENTION_SECONDS);
};

export type OpenResult = { line: LineRecord; created: boolean };

/**
 * Opens the line for the UTC day of `moment` unless it already exists.
 * Safe to call from the cron task, a menu item and the install trigger at
 * once: a per-day claim in Redis lets exactly one caller create the post.
 */
export const openLine = async (moment: Date): Promise<OpenResult | null> => {
  const day = utcDay(moment);
  const claimed = await redis.hSetNX(KEYS.linesByDay, day, 'pending');
  if (claimed === 0) {
    const existing = Number(await redis.hGet(KEYS.linesByDay, day));
    const line = await getLine(existing);
    return line ? { line, created: false } : null;
  }
  try {
    const previous = await latestLineNumber();
    const n = previous + 1;
    const prompt = await peekNext();
    const post = await reddit.submitCustomPost({
      title: `Crowd Line #${n}: ${prompt.question}`,
      entry: 'default',
      postData: postData(n, day, prompt),
      textFallback: { text: textFallback(n, prompt) },
    });
    const line: LineRecord = {
      number: n,
      day,
      postId: post.id,
      permalink: post.permalink,
      promptId: prompt.id,
      question: prompt.question,
      ends: prompt.ends,
      items: prompt.items,
      author: prompt.author,
      status: 'open',
      openedAt: moment.getTime(),
      closedAt: null,
      pinnedCommentId: null,
      final: null,
    };
    await saveLine(line);
    await redis.hSet(KEYS.linesByPost, { [post.id]: String(n) });
    await redis.hSet(KEYS.linesByDay, { [day]: String(n) });
    await redis.hSet(KEYS.meta, { lines: String(n) });
    await dequeue(prompt.id);
    if (prompt.author) await retireProposal(prompt.id);
    if (previous > 0) await closeLine(previous, moment.getTime());
    const pinned = await pinDiscussion(post.id);
    if (pinned) {
      line.pinnedCommentId = pinned;
      await redis.hSet(KEYS.line(n), { pinnedCommentId: pinned });
    }
    return { line, created: true };
  } catch (error) {
    // Release the claim so the next attempt (cron retry or a moderator) works.
    await redis.hDel(KEYS.linesByDay, [day]);
    throw error;
  }
};

/** The app's own sticky comment that starts the day's argument. */
const pinDiscussion = async (postId: T3): Promise<string | null> => {
  try {
    const comment = await reddit.submitComment({ id: postId, text: PINNED_COMMENT });
    try {
      await comment.distinguish(true);
    } catch (error) {
      console.warn('Could not sticky the discussion comment (needs mod permissions)', error);
    }
    return comment.id;
  } catch (error) {
    console.error('Could not post the discussion comment', error);
    return null;
  }
};

/** A moderator or Reddit removed a daily post: forget its content. */
export const forgetPost = async (postId: string): Promise<boolean> => {
  const line = await lineForPost(postId);
  if (!line) return false;
  await saveLine({
    ...line,
    status: 'deleted',
    question: '',
    items: line.items.map(() => ({ label: '', icon: '' })),
    author: null,
    final: null,
  });
  await redis.del(KEYS.tally(line.number), KEYS.votes(line.number), KEYS.comments(line.number));
  return true;
};

/** The pinned comment was deleted: stop replying to it. */
export const forgetComment = async (postId: string, commentId: string): Promise<void> => {
  const line = await lineForPost(postId);
  if (line?.pinnedCommentId === commentId) {
    await redis.hSet(KEYS.line(line.number), { pinnedCommentId: '' });
  }
};
