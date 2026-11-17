// Votes and the views built from them.

import { redis } from '@devvit/web/server';
import type {
  InlineResponse,
  MeView,
  PreviewResponse,
  ResultView,
  StateResponse,
  VerdictView,
} from '../../shared/api';
import { nextRollover } from '../../shared/dates';
import { arrayOf, num, object, parseJson } from '../../shared/schema';
import {
  crowdStats,
  isOrder,
  permKey,
  scoreAgainstCrowd,
  type ScoreCard,
  totalVotes,
} from '../../shared/scoring';
import { liveStreak } from '../../shared/streaks';
import { shareLine } from '../../shared/text';
import { pendingForUser } from './community';
import { KEYS } from './keys';
import {
  currentLine,
  getLine,
  type LineRecord,
  postUrl,
  readTally,
  toCrowdView,
  toLineView,
} from './lines';
import { getPlayer, type PlayerRecord, recordPlay, recordSync, updateFlair } from './users';

export type Viewer = {
  userId: string | null;
  username: string | null;
};

const isStoredVote = object({ order: arrayOf(num), at: num });

export const getVote = async (n: number, userId: string): Promise<number[] | null> => {
  const stored = parseJson(await redis.hGet(KEYS.votes(n), userId), isStoredVote);
  return stored && isOrder(stored.order) ? stored.order : null;
};

const toResultView = (card: ScoreCard): ResultView => ({
  sync: card.sync,
  pairsMatched: card.pairsMatched,
  win: card.win,
  early: card.early,
  crowdSize: card.crowdSize,
  percentile: card.percentile,
  hotTake: card.hotTake,
  crowd: toCrowdView(card.crowd),
});

export type VoteOutcome =
  | { kind: 'counted'; order: number[] }
  | { kind: 'already_voted'; order: number[] }
  | { kind: 'closed' };

/**
 * One vote per player per line. `hSetNX` is atomic, so two tabs (or two
 * quick taps) can never both count: exactly one request creates the vote
 * and the other reads it back.
 */
export const castVote = async (
  line: LineRecord,
  userId: string,
  username: string,
  order: readonly number[],
  now: number
): Promise<VoteOutcome> => {
  const today = await currentLine();
  if (!today || today.number !== line.number) return { kind: 'closed' };
  const record = JSON.stringify({ order, at: now });
  const created = await redis.hSetNX(KEYS.votes(line.number), userId, record);
  if (created === 0) {
    const existing = await getVote(line.number, userId);
    return existing ? { kind: 'already_voted', order: existing } : { kind: 'closed' };
  }
  try {
    await redis.hIncrBy(KEYS.tally(line.number), permKey(order), 1);
  } catch (error) {
    // Undo the gate so the player can try again; never keep an uncounted vote.
    await redis.hDel(KEYS.votes(line.number), [userId]);
    throw error;
  }
  const player = await recordPlay(userId, line.number);
  await updateFlair(userId, username, player, line.number);
  return { kind: 'counted', order: [...order] };
};

const meView = async (
  viewer: Viewer,
  player: PlayerRecord | null,
  line: LineRecord,
  current: number
): Promise<MeView> => {
  if (!viewer.userId || !player) {
    return {
      loggedIn: false,
      username: null,
      streak: 0,
      best: 0,
      played: 0,
      subscribed: false,
      isAuthor: false,
      pendingProposals: [],
    };
  }
  return {
    loggedIn: true,
    username: viewer.username,
    streak: liveStreak(player, current),
    best: player.best,
    played: player.played,
    subscribed: player.subscribed,
    isAuthor: line.author !== null && line.author === viewer.username,
    pendingProposals: await pendingForUser(viewer.userId),
  };
};

const verdictFor = async (
  line: LineRecord,
  viewer: Viewer
): Promise<VerdictView | null> => {
  const previous = await getLine(line.number - 1);
  if (!previous || previous.status !== 'closed') return null;
  const tally = await readTally(previous.number);
  const crowd = previous.final ?? toCrowdView(crowdStats(tally));
  if (crowd.voters === 0) return null;
  let mine: VerdictView['mine'] = null;
  if (viewer.userId) {
    const order = await getVote(previous.number, viewer.userId);
    if (order) {
      const card = scoreAgainstCrowd(order, tally, true);
      mine = { order, result: card ? toResultView(card) : null };
    }
  }
  return { line: toLineView(previous), crowd, mine };
};

const hotTakeLabel = (line: LineRecord, card: ScoreCard | null) =>
  card?.hotTake
    ? { label: line.items[card.hotTake.item]?.label ?? '', mine: card.hotTake.mine }
    : null;

/** Everything the expanded view needs for one post. */
export const buildState = async (
  line: LineRecord,
  viewer: Viewer,
  now: Date
): Promise<StateResponse> => {
  const today = await currentLine();
  const isToday = today?.number === line.number;
  const tally = await readTally(line.number);
  const player = viewer.userId ? await getPlayer(viewer.userId) : null;
  const vote = viewer.userId ? await getVote(line.number, viewer.userId) : null;
  const card = vote ? scoreAgainstCrowd(vote, tally, true) : null;
  if (viewer.userId && player && card && isToday) {
    const updated = await recordSync(viewer.userId, player, line.number, card.sync);
    if (viewer.username) {
      await updateFlair(viewer.userId, viewer.username, updated, line.number);
    }
  }
  const closed = line.status !== 'open';
  return {
    type: 'state',
    line: toLineView(line),
    today: !isToday && today ? { number: today.number, postId: today.postId, url: postUrl(today) } : null,
    me: await meView(viewer, player, line, today?.number ?? line.number),
    players: totalVotes(tally),
    vote,
    result: card ? toResultView(card) : null,
    final: closed ? (line.final ?? toCrowdView(crowdStats(tally))) : null,
    verdict: isToday ? await verdictFor(line, viewer) : null,
    shareLine: vote
      ? shareLine({
          lineNumber: line.number,
          sync: card?.sync ?? null,
          hotTake: hotTakeLabel(line, card),
        })
      : null,
    nextLineAt: nextRollover(now).toISOString(),
  };
};

/** The small payload behind the feed view. */
export const buildInline = async (line: LineRecord, viewer: Viewer): Promise<InlineResponse> => {
  const today = await currentLine();
  const isToday = today?.number === line.number;
  const tally = await readTally(line.number);
  const vote = viewer.userId ? await getVote(line.number, viewer.userId) : null;
  const card = vote ? scoreAgainstCrowd(vote, tally, true) : null;
  const closed = line.status !== 'open';
  const crowdTop =
    vote || closed
      ? (closed ? (line.final?.order[0] ?? null) : (card?.crowd.order[0] ?? null))
      : null;
  let verdict: InlineResponse['verdict'] = null;
  if (isToday) {
    const previous = await getLine(line.number - 1);
    const winner = previous?.final?.order[0];
    if (previous?.final && previous.final.voters > 0 && winner !== undefined) {
      const item = previous.items[winner];
      if (item) {
        verdict = {
          number: previous.number,
          question: previous.question,
          winner: item,
          voters: previous.final.voters,
        };
      }
    }
  }
  return {
    type: 'inline',
    line: toLineView(line),
    players: totalVotes(tally),
    loggedIn: viewer.userId !== null,
    voted: vote !== null,
    sync: card?.sync ?? null,
    crowdTop,
    today: !isToday && today ? { number: today.number, postId: today.postId, url: postUrl(today) } : null,
    verdict,
  };
};

/** A logged-out ranking scored against the crowd but never stored. */
export const buildPreview = async (
  line: LineRecord,
  order: readonly number[]
): Promise<PreviewResponse> => {
  const tally = await readTally(line.number);
  const card = scoreAgainstCrowd(order, tally, false);
  return {
    type: 'preview',
    players: totalVotes(tally),
    result: card ? toResultView(card) : null,
  };
};
