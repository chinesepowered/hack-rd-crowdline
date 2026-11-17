// Crowd Line scoring. Pure functions shared by the server (which owns the
// numbers) and the client (which only displays them).
//
// Vocabulary:
// - item: index 0..4 into a prompt's items, in the order the prompt lists them.
// - order: an array of the 5 items from top (position 0) to bottom (position 4).
// - tally: how many votes each distinct order received. There are only
//   5! = 120 possible orders, so every crowd statistic is computed from at most
//   120 numbers no matter how many people play.

export const ITEM_COUNT = 5;
/** Number of item pairs, and so the largest possible Kendall tau distance. */
export const PAIR_COUNT = (ITEM_COUNT * (ITEM_COUNT - 1)) / 2;
/** A sync of 70 or more counts as a win for Devvit Journeys. */
export const WIN_SYNC = 70;
/** Below this many crowd votes the crowd is labelled "Early crowd". */
export const EARLY_CROWD = 10;

export type Order = readonly number[];
export type Tally = ReadonlyMap<string, number>;

export const isOrder = (value: unknown): value is number[] => {
  if (!Array.isArray(value) || value.length !== ITEM_COUNT) return false;
  const seen = new Set<number>();
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item)) return false;
    if (item < 0 || item >= ITEM_COUNT || seen.has(item)) return false;
    seen.add(item);
  }
  return true;
};

/** "31402" style key for an order, used as the Redis hash field. */
export const permKey = (order: Order): string => order.join('');

export const parsePermKey = (key: string): number[] | null => {
  if (!/^[0-4]{5}$/.test(key)) return null;
  const order = Array.from(key, (ch) => Number(ch));
  return isOrder(order) ? order : null;
};

/** Builds a tally from a Redis hash of perm key to count. Bad rows are ignored. */
export const tallyFromHash = (
  hash: Readonly<Record<string, string>>
): Map<string, number> => {
  const tally = new Map<string, number>();
  for (const [key, raw] of Object.entries(hash)) {
    const count = Number.parseInt(raw, 10);
    if (parsePermKey(key) && Number.isFinite(count) && count > 0) {
      tally.set(key, count);
    }
  }
  return tally;
};

export const totalVotes = (tally: Tally): number => {
  let total = 0;
  for (const count of tally.values()) total += count;
  return total;
};

/** A copy of the tally with one vote for `order` removed (if it is there). */
export const withoutVote = (tally: Tally, order: Order): Map<string, number> => {
  const copy = new Map(tally);
  const key = permKey(order);
  const count = copy.get(key) ?? 0;
  if (count <= 1) copy.delete(key);
  else copy.set(key, count - 1);
  return copy;
};

/** A copy of the tally with one more vote for `order`. */
export const withVote = (tally: Tally, order: Order): Map<string, number> => {
  const copy = new Map(tally);
  const key = permKey(order);
  copy.set(key, (copy.get(key) ?? 0) + 1);
  return copy;
};

/** positions[item] = the position (0 = top) of that item in the order. */
export const positionsOf = (order: Order): number[] => {
  const positions = new Array<number>(ITEM_COUNT).fill(0);
  order.forEach((item, position) => {
    positions[item] = position;
  });
  return positions;
};

const at = (values: readonly number[], index: number): number =>
  values[index] ?? 0;

/** Kendall tau distance: how many of the 10 item pairs two orders disagree on. */
export const kendallDistance = (a: Order, b: Order): number => {
  const pa = positionsOf(a);
  const pb = positionsOf(b);
  let distance = 0;
  for (let i = 0; i < ITEM_COUNT; i++) {
    for (let j = i + 1; j < ITEM_COUNT; j++) {
      const da = Math.sign(at(pa, i) - at(pa, j));
      const db = Math.sign(at(pb, i) - at(pb, j));
      if (da !== db) distance++;
    }
  }
  return distance;
};

/** Crowd Sync, 0 to 100: each of the 10 pairs you order like the crowd is worth 10. */
export const syncScore = (mine: Order, crowd: Order): number =>
  Math.round(100 * (1 - kendallDistance(mine, crowd) / PAIR_COUNT));

export type CrowdStats = {
  voters: number;
  /** Borda points per item: 4 for a first place down to 0 for a last place. */
  borda: number[];
  /** First places per item, the Borda tiebreak. */
  firsts: number[];
  /** dist[item][position] = votes that put the item at that position. */
  dist: number[][];
  /** The crowd's order: Borda, then first places, then the prompt's listing order. */
  order: number[];
};

const zeros = (): number[] => new Array<number>(ITEM_COUNT).fill(0);

export const crowdStats = (tally: Tally): CrowdStats => {
  const borda = zeros();
  const firsts = zeros();
  const dist = Array.from({ length: ITEM_COUNT }, zeros);
  let voters = 0;
  for (const [key, count] of tally) {
    const order = parsePermKey(key);
    if (!order || count <= 0) continue;
    voters += count;
    order.forEach((item, position) => {
      borda[item] = at(borda, item) + count * (ITEM_COUNT - 1 - position);
      const row = dist[item];
      if (row) row[position] = at(row, position) + count;
      if (position === 0) firsts[item] = at(firsts, item) + count;
    });
  }
  const order = Array.from({ length: ITEM_COUNT }, (_, item) => item).sort(
    (x, y) =>
      at(borda, y) - at(borda, x) || at(firsts, y) - at(firsts, x) || x - y
  );
  return { voters, borda, firsts, dist, order };
};

/** Average position (0 = top) of each item. NaN-free: 2 (the middle) with no votes. */
export const meanPositions = (stats: CrowdStats): number[] =>
  stats.dist.map((row) => {
    if (stats.voters === 0) return (ITEM_COUNT - 1) / 2;
    let sum = 0;
    row.forEach((count, position) => {
      sum += count * position;
    });
    return sum / stats.voters;
  });

export type HotTake = {
  item: number;
  /** Your position for the item, 0 = top. */
  mine: number;
  /** The crowd's position for the item. */
  crowd: number;
};

/**
 * The item you and the crowd disagree on most: the largest gap between your
 * position and the crowd's position, then the largest gap from the crowd's
 * average position, then the listing order. Null when you match the crowd.
 */
export const hottestTake = (mine: Order, stats: CrowdStats): HotTake | null => {
  if (stats.voters === 0) return null;
  const myPos = positionsOf(mine);
  const crowdPos = positionsOf(stats.order);
  const means = meanPositions(stats);
  let best: { item: number; gap: number; meanGap: number } | null = null;
  for (let item = 0; item < ITEM_COUNT; item++) {
    const gap = Math.abs(at(myPos, item) - at(crowdPos, item));
    const meanGap = Math.abs(at(myPos, item) - at(means, item));
    if (
      best === null ||
      gap > best.gap ||
      (gap === best.gap && meanGap > best.meanGap + 1e-9)
    ) {
      best = { item, gap, meanGap };
    }
  }
  if (!best || best.gap === 0) return null;
  return {
    item: best.item,
    mine: at(myPos, best.item),
    crowd: at(crowdPos, best.item),
  };
};

/**
 * The most divisive item: the one the crowd both loves and hates. Score is
 * (share placing it in the top two) x (share placing it in the bottom two),
 * so a 50/50 split scores highest and an item everyone puts last scores 0.
 * Ties go to the wider spread of positions (variance), then listing order.
 * Needs at least two voters.
 */
export const mostDivisive = (stats: CrowdStats): number | null => {
  if (stats.voters < 2) return null;
  const means = meanPositions(stats);
  let bestItem = 0;
  let bestSplit = -1;
  let bestVariance = -1;
  for (let item = 0; item < ITEM_COUNT; item++) {
    const row = stats.dist[item] ?? [];
    const { top, bottom } = splitShares(stats, item);
    const split = top * bottom;
    let variance = 0;
    for (let position = 0; position < ITEM_COUNT; position++) {
      variance += at(row, position) * (position - at(means, item)) ** 2;
    }
    variance /= stats.voters;
    if (
      split > bestSplit + 1e-9 ||
      (Math.abs(split - bestSplit) <= 1e-9 && variance > bestVariance + 1e-9)
    ) {
      bestSplit = split;
      bestVariance = variance;
      bestItem = item;
    }
  }
  return bestItem;
};

/** Share (0 to 1) of voters who put an item in the top two and the bottom two. */
export const splitShares = (
  stats: CrowdStats,
  item: number
): { top: number; bottom: number } => {
  const row = stats.dist[item] ?? [];
  if (stats.voters === 0) return { top: 0, bottom: 0 };
  return {
    top: (at(row, 0) + at(row, 1)) / stats.voters,
    bottom: (at(row, ITEM_COUNT - 2) + at(row, ITEM_COUNT - 1)) / stats.voters,
  };
};

/**
 * Each voter's sync against everyone else, for every distinct order in the
 * tally. Used for percentiles. At most 120 entries.
 */
export const syncSpread = (
  tally: Tally
): { sync: number; count: number }[] => {
  const spread: { sync: number; count: number }[] = [];
  for (const [key, count] of tally) {
    const order = parsePermKey(key);
    if (!order || count <= 0) continue;
    const others = crowdStats(withoutVote(tally, order));
    if (others.voters === 0) continue;
    spread.push({ sync: syncScore(order, others.order), count });
  }
  return spread;
};

/**
 * Percentile rank (0 to 100) of a sync among today's players: the share of
 * other players who scored lower, counting ties as half. `includesMe` says
 * whether the player's own vote is already inside the tally.
 */
export const percentileOf = (
  mySync: number,
  tally: Tally,
  includesMe: boolean
): number | null => {
  let below = 0;
  let equal = 0;
  let scored = 0;
  for (const { sync, count } of syncSpread(tally)) {
    scored += count;
    if (sync < mySync) below += count;
    else if (sync === mySync) equal += count;
  }
  if (includesMe) {
    equal -= 1;
    scored -= 1;
  }
  if (scored <= 0) return null;
  return Math.round((100 * (below + equal / 2)) / scored);
};

export type ScoreCard = {
  sync: number;
  /** How many of the 10 pairs you ordered like the crowd. */
  pairsMatched: number;
  win: boolean;
  /** Number of players in the crowd you were scored against. */
  crowdSize: number;
  early: boolean;
  crowd: CrowdStats;
  hotTake: HotTake | null;
  percentile: number | null;
};

/**
 * Scores an order against the crowd. When `includesMe` is true the player's
 * vote is in the tally and is taken out first: nobody is scored against
 * themselves. Returns null when there is nobody else to compare with.
 */
export const scoreAgainstCrowd = (
  mine: Order,
  tally: Tally,
  includesMe: boolean
): ScoreCard | null => {
  const others = includesMe ? withoutVote(tally, mine) : new Map(tally);
  const crowd = crowdStats(others);
  if (crowd.voters === 0) return null;
  const distance = kendallDistance(mine, crowd.order);
  const sync = syncScore(mine, crowd.order);
  return {
    sync,
    pairsMatched: PAIR_COUNT - distance,
    win: sync >= WIN_SYNC,
    crowdSize: crowd.voters,
    early: crowd.voters < EARLY_CROWD,
    crowd,
    hotTake: hottestTake(mine, crowd),
    percentile: percentileOf(sync, tally, includesMe),
  };
};
