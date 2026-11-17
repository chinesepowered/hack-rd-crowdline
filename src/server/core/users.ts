// Player records: streaks, recent syncs, and the optional streak flair.

import { context, redis, reddit, settings } from '@devvit/web/server';
import { arrayOf, num, object, parseJson } from '../../shared/schema';
import {
  afterPlaying,
  FLAIR_MARK,
  flairText,
  recentAverage,
  rememberSync,
  type StreakStats,
  type SyncEntry,
} from '../../shared/streaks';
import { KEYS, USER_RETENTION_SECONDS } from './keys';

export type PlayerRecord = StreakStats & {
  subscribed: boolean;
  syncs: SyncEntry[];
  flair: string;
};

const isSyncs = arrayOf(object({ n: num, sync: num }));

const int = (raw: string | undefined): number => {
  const value = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

export const getPlayer = async (userId: string): Promise<PlayerRecord> => {
  const hash = await redis.hGetAll(KEYS.user(userId));
  return {
    lastLine: int(hash.lastLine),
    streak: int(hash.streak),
    best: int(hash.best),
    played: int(hash.played),
    subscribed: hash.subscribed === '1',
    syncs: parseJson(hash.syncs, isSyncs) ?? [],
    flair: hash.flair ?? '',
  };
};

const touch = async (userId: string): Promise<void> => {
  await redis.expire(KEYS.user(userId), USER_RETENTION_SECONDS);
};

/** Records a vote on line `n` and returns the new streak stats. */
export const recordPlay = async (userId: string, n: number): Promise<PlayerRecord> => {
  const player = await getPlayer(userId);
  const next = afterPlaying(player, n);
  if (next !== player) {
    await redis.hSet(KEYS.user(userId), {
      lastLine: String(next.lastLine),
      streak: String(next.streak),
      best: String(next.best),
      played: String(next.played),
    });
  }
  await touch(userId);
  return { ...player, ...next };
};

/** Remembers the latest sync seen for a line (feeds the whisperer flair). */
export const recordSync = async (
  userId: string,
  player: PlayerRecord,
  n: number,
  sync: number
): Promise<PlayerRecord> => {
  const existing = player.syncs.find((e) => e.n === n);
  if (existing?.sync === sync) return player;
  const syncs = rememberSync(player.syncs, n, sync);
  await redis.hSet(KEYS.user(userId), { syncs: JSON.stringify(syncs) });
  return { ...player, syncs };
};

export const markSubscribed = async (userId: string): Promise<void> => {
  await redis.hSet(KEYS.user(userId), { subscribed: '1' });
  await touch(userId);
};

const flairEnabled = async (): Promise<boolean> => {
  try {
    return (await settings.get<boolean>('streakFlair')) !== false;
  } catch {
    return true;
  }
};

/**
 * Sets "📏 9-day streak" or "📏 Crowd whisperer" as user flair. Never
 * replaces flair the player chose themselves, and only calls Reddit when the
 * text changes. Failures (flair disabled, missing permission) are logged and
 * ignored: the in-app streak is the source of truth.
 */
export const updateFlair = async (
  userId: string,
  username: string,
  player: PlayerRecord,
  currentLine: number
): Promise<void> => {
  const text = flairText(player.streak, recentAverage(player.syncs, currentLine));
  if (!text || text === player.flair) return;
  if (!(await flairEnabled())) return;
  const subredditName = context.subredditName;
  if (!subredditName) return;
  try {
    const subreddit = await reddit.getCurrentSubreddit();
    const current = await subreddit.getUserFlair({ usernames: [username] });
    const existing = current.users[0]?.flairText ?? '';
    if (existing && !existing.startsWith(FLAIR_MARK)) return;
    await reddit.setUserFlair({ subredditName, username, text });
    await redis.hSet(KEYS.user(userId), { flair: text });
  } catch (error) {
    console.warn('Could not set streak flair', error);
  }
};
