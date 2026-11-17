// Every Redis key the app uses. Data is per subreddit installation.

export const KEYS = {
  /** Hash: lines (latest line number), seeded, schema. */
  meta: 'cl:meta',
  /** Hash: one daily line (prompt copy, post id, status, final verdict). */
  line: (n: number) => `cl:line:${n}`,
  /** Hash: UTC day ("2026-12-08") to line number. Also the creation lock. */
  linesByDay: 'cl:lines:day',
  /** Hash: post id to line number. */
  linesByPost: 'cl:lines:post',
  /** Hash: perm key ("31402") to vote count. Anonymous. Kept for the archive. */
  tally: (n: number) => `cl:tally:${n}`,
  /** Hash: user id to that user's vote. The one-vote gate. Expires after close. */
  votes: (n: number) => `cl:votes:${n}`,
  /** Hash: user id to number of score comments posted on a line. */
  comments: (n: number) => `cl:comments:${n}`,
  /** Hash: a player's streak and recent syncs. */
  user: (userId: string) => `cl:user:${userId}`,
  /** Sorted set: upcoming prompt ids, lowest score runs next. */
  queue: 'cl:queue',
  /** Hash: community prompt id to proposal JSON. */
  community: 'cl:community',
  /** Sorted set: proposals waiting for a moderator, oldest first. */
  review: 'cl:review',
  /** Sorted set: one player's pending proposals. */
  proposalsBy: (userId: string) => `cl:proposals:${userId}`,
  /** Counter for community prompt ids. */
  communitySeq: 'cl:community:seq',
} as const;

/** Votes and comment counts are deleted 30 days after a line closes. */
export const VOTE_RETENTION_SECONDS = 30 * 24 * 60 * 60;
/** Player stats expire 45 days after their last game. */
export const USER_RETENTION_SECONDS = 45 * 24 * 60 * 60;
