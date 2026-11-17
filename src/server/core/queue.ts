// The prompt queue: a sorted set of prompt ids, lowest score runs next.

import { redis } from '@devvit/web/server';
import { BUILT_IN_PROMPTS, type Prompt } from '../../shared/prompts';
import { resolvePrompt } from './community';
import { KEYS } from './keys';

const addBuiltIns = async (): Promise<void> => {
  await redis.zAdd(
    KEYS.queue,
    ...BUILT_IN_PROMPTS.map((prompt, index) => ({
      member: prompt.id,
      score: index + 1,
    }))
  );
};

/** Fills the queue with the built-in prompts once per installation. */
export const ensureSeeded = async (): Promise<boolean> => {
  const claimed = await redis.hSetNX(KEYS.meta, 'seeded', '1');
  if (claimed === 0) return false;
  await addBuiltIns();
  return true;
};

export type QueueEntry = { id: string; score: number; prompt: Prompt };

export const listQueue = async (limit: number): Promise<QueueEntry[]> => {
  const rows = await redis.zRange(KEYS.queue, 0, limit - 1, { by: 'rank' });
  const entries: QueueEntry[] = [];
  for (const row of rows) {
    const prompt = await resolvePrompt(row.member);
    if (prompt) entries.push({ id: row.member, score: row.score, prompt });
    else await redis.zRem(KEYS.queue, [row.member]); // stale id
  }
  return entries;
};

/** The prompt that runs next. Starts a new cycle of built-ins when empty. */
export const peekNext = async (): Promise<Prompt> => {
  await ensureSeeded();
  const [first] = await listQueue(1);
  if (first) return first.prompt;
  await addBuiltIns();
  const [again] = await listQueue(1);
  if (again) return again.prompt;
  throw new Error('The prompt queue is empty');
};

export const dequeue = async (id: string): Promise<void> => {
  await redis.zRem(KEYS.queue, [id]);
};

const edgeScore = async (which: 'first' | 'last'): Promise<number | null> => {
  const rows = await redis.zRange(KEYS.queue, 0, 0, {
    by: 'rank',
    reverse: which === 'last',
  });
  return rows[0]?.score ?? null;
};

/** Queues a prompt to run next, or after everything already waiting. */
export const enqueue = async (id: string, where: 'next' | 'end'): Promise<void> => {
  const score =
    where === 'next'
      ? ((await edgeScore('first')) ?? 1) - 1
      : ((await edgeScore('last')) ?? 0) + 1;
  await redis.zAdd(KEYS.queue, { member: id, score });
};

export type Move = 'up' | 'down' | 'top' | 'remove';

/** Moves one queued prompt. Returns false when the move is impossible. */
export const moveInQueue = async (id: string, move: Move): Promise<boolean> => {
  const rank = await redis.zRank(KEYS.queue, id);
  const score = await redis.zScore(KEYS.queue, id);
  if (rank === undefined || score === undefined) return false;
  if (move === 'remove') {
    await dequeue(id);
    return true;
  }
  if (move === 'top') {
    if (rank === 0) return false;
    await enqueue(id, 'next');
    return true;
  }
  const neighbourRank = move === 'up' ? rank - 1 : rank + 1;
  if (neighbourRank < 0) return false;
  const [neighbour] = await redis.zRange(KEYS.queue, neighbourRank, neighbourRank, {
    by: 'rank',
  });
  if (!neighbour) return false;
  // Swap scores. Equal scores would leave the order to member names, so nudge.
  const swapped = neighbour.score === score ? score + (move === 'up' ? -0.5 : 0.5) : neighbour.score;
  await redis.zAdd(
    KEYS.queue,
    { member: id, score: swapped },
    { member: neighbour.member, score }
  );
  return true;
};
