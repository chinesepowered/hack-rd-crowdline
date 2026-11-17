// Streaks count consecutive daily lines played. Lines open once per UTC day,
// so consecutive line numbers are consecutive days. Only the day's own line
// takes votes, so archive posts can never extend a streak.

export type StreakStats = {
  /** Number of the last line this player voted on, 0 if never. */
  lastLine: number;
  streak: number;
  best: number;
  played: number;
};

export const EMPTY_STATS: StreakStats = { lastLine: 0, streak: 0, best: 0, played: 0 };

/** Stats after voting on line `n`. Voting twice on one line changes nothing. */
export const afterPlaying = (stats: StreakStats, n: number): StreakStats => {
  if (n <= stats.lastLine) return stats;
  const streak = stats.lastLine === n - 1 ? stats.streak + 1 : 1;
  return {
    lastLine: n,
    streak,
    best: Math.max(stats.best, streak),
    played: stats.played + 1,
  };
};

/**
 * The streak as of today's line `current`: still alive if the player played
 * today or yesterday, otherwise broken (0).
 */
export const liveStreak = (stats: StreakStats, current: number): number =>
  stats.lastLine >= current - 1 ? stats.streak : 0;

export type SyncEntry = { n: number; sync: number };

/** Keeps the latest sync per line, newest seven lines only. */
export const rememberSync = (
  entries: readonly SyncEntry[],
  n: number,
  sync: number
): SyncEntry[] =>
  [...entries.filter((e) => e.n !== n), { n, sync }]
    .sort((a, b) => b.n - a.n)
    .slice(0, 7);

/** Average sync over the last 7 lines, once there are at least 3 scores. */
export const recentAverage = (
  entries: readonly SyncEntry[],
  current: number
): number | null => {
  const recent = entries.filter((e) => e.n > current - 7 && e.n <= current);
  if (recent.length < 3) return null;
  return recent.reduce((sum, e) => sum + e.sync, 0) / recent.length;
};

export const FLAIR_MARK = '📏';
export const WHISPERER_AVERAGE = 80;

/** Flair text for a player, or null when there is nothing worth showing. */
export const flairText = (streak: number, average: number | null): string | null => {
  if (average !== null && average > WHISPERER_AVERAGE) {
    return `${FLAIR_MARK} Crowd whisperer`;
  }
  if (streak >= 2) return `${FLAIR_MARK} ${streak}-day streak`;
  return null;
};
