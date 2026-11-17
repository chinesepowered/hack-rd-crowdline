import { describe, expect, it } from 'vitest';
import {
  crowdStats,
  hottestTake,
  isOrder,
  kendallDistance,
  meanPositions,
  mostDivisive,
  parsePermKey,
  percentileOf,
  permKey,
  scoreAgainstCrowd,
  splitShares,
  syncScore,
  syncSpread,
  totalVotes,
  withoutVote,
  withVote,
} from '../../src/shared/scoring';

const tallyOf = (...orders: number[][]): Map<string, number> => {
  let tally = new Map<string, number>();
  for (const order of orders) tally = withVote(tally, order);
  return tally;
};

describe('orders and keys', () => {
  it('accepts only permutations of 0..4', () => {
    expect(isOrder([0, 1, 2, 3, 4])).toBe(true);
    expect(isOrder([4, 3, 2, 1, 0])).toBe(true);
    expect(isOrder([0, 1, 2, 3])).toBe(false);
    expect(isOrder([0, 1, 2, 3, 3])).toBe(false);
    expect(isOrder([0, 1, 2, 3, 5])).toBe(false);
    expect(isOrder([0, 1, 2, 3, 1.5])).toBe(false);
    expect(isOrder('01234')).toBe(false);
  });

  it('round-trips perm keys', () => {
    expect(permKey([3, 1, 4, 0, 2])).toBe('31402');
    expect(parsePermKey('31402')).toEqual([3, 1, 4, 0, 2]);
    expect(parsePermKey('31403')).toBeNull();
    expect(parsePermKey('3140')).toBeNull();
    expect(parsePermKey('31x02')).toBeNull();
  });
});

describe('Kendall tau distance and Crowd Sync', () => {
  it('is 0 for identical orders and 100% in sync', () => {
    expect(kendallDistance([0, 1, 2, 3, 4], [0, 1, 2, 3, 4])).toBe(0);
    expect(syncScore([2, 0, 4, 1, 3], [2, 0, 4, 1, 3])).toBe(100);
  });

  it('is 10 for reversed orders and 0% in sync', () => {
    expect(kendallDistance([0, 1, 2, 3, 4], [4, 3, 2, 1, 0])).toBe(10);
    expect(syncScore([0, 1, 2, 3, 4], [4, 3, 2, 1, 0])).toBe(0);
  });

  it('counts one adjacent swap as one pair', () => {
    expect(kendallDistance([0, 1, 2, 3, 4], [1, 0, 2, 3, 4])).toBe(1);
    expect(syncScore([0, 1, 2, 3, 4], [1, 0, 2, 3, 4])).toBe(90);
  });

  it('counts every discordant pair', () => {
    // Moving the top item to the bottom breaks its 4 pairs.
    expect(kendallDistance([0, 1, 2, 3, 4], [1, 2, 3, 4, 0])).toBe(4);
    // A hand-checked example: pairs (0,3) (1,3) (2,3) and (1,4) disagree.
    expect(kendallDistance([0, 1, 2, 3, 4], [3, 0, 2, 4, 1])).toBe(5);
  });

  it('is symmetric', () => {
    const a = [4, 0, 3, 1, 2];
    const b = [1, 3, 0, 2, 4];
    expect(kendallDistance(a, b)).toBe(kendallDistance(b, a));
  });
});

describe('Borda crowd order', () => {
  it('ranks by Borda points', () => {
    const stats = crowdStats(
      tallyOf([0, 1, 2, 3, 4], [0, 2, 1, 3, 4], [1, 0, 2, 3, 4])
    );
    expect(stats.voters).toBe(3);
    expect(stats.borda).toEqual([11, 9, 7, 3, 0]);
    expect(stats.firsts).toEqual([2, 1, 0, 0, 0]);
    expect(stats.order).toEqual([0, 1, 2, 3, 4]);
  });

  it('breaks Borda ties by first places, then by listing order', () => {
    // Items 0, 1 and 3 all score 4 Borda points. Item 0 has a first place,
    // so it leads; items 1 and 3 have none, so the listing order decides.
    const stats = crowdStats(tallyOf([0, 2, 1, 3, 4], [2, 3, 1, 4, 0]));
    expect(stats.borda).toEqual([4, 4, 7, 4, 1]);
    expect(stats.firsts).toEqual([1, 0, 1, 0, 0]);
    expect(stats.order).toEqual([2, 0, 1, 3, 4]);
  });

  it('lets first places beat an equal Borda score even against listing order', () => {
    // Items 4, 0 and 2 tie on 4 Borda points. Item 4 (listed last) has the
    // only first place among them, so it still leads them.
    const stats = crowdStats(tallyOf([4, 1, 0, 2, 3], [1, 2, 0, 3, 4]));
    expect(stats.borda).toEqual([4, 7, 4, 1, 4]);
    expect(stats.order).toEqual([1, 4, 0, 2, 3]);
  });

  it('builds the position distribution', () => {
    const stats = crowdStats(tallyOf([0, 1, 2, 3, 4], [4, 1, 2, 3, 0]));
    expect(stats.dist[0]).toEqual([1, 0, 0, 0, 1]);
    expect(stats.dist[1]).toEqual([0, 2, 0, 0, 0]);
    expect(meanPositions(stats)[0]).toBe(2);
  });

  it('uses the listing order when nobody has voted', () => {
    const stats = crowdStats(new Map());
    expect(stats.voters).toBe(0);
    expect(stats.order).toEqual([0, 1, 2, 3, 4]);
  });

  it('removes and adds single votes without touching the original', () => {
    const tally = tallyOf([0, 1, 2, 3, 4], [0, 1, 2, 3, 4]);
    const less = withoutVote(tally, [0, 1, 2, 3, 4]);
    expect(totalVotes(tally)).toBe(2);
    expect(totalVotes(less)).toBe(1);
    expect(totalVotes(withoutVote(less, [0, 1, 2, 3, 4]))).toBe(0);
    expect(totalVotes(withoutVote(less, [4, 3, 2, 1, 0]))).toBe(1);
  });
});

describe('hottest take and most divisive', () => {
  it('marks the item furthest from the crowd', () => {
    const stats = crowdStats(tallyOf([0, 1, 2, 3, 4], [0, 1, 2, 3, 4]));
    // I put item 4 (the crowd's last) first.
    const take = hottestTake([4, 0, 1, 2, 3], stats);
    expect(take).toEqual({ item: 4, mine: 0, crowd: 4 });
  });

  it('has no hot take when you match the crowd', () => {
    const stats = crowdStats(tallyOf([2, 1, 0, 3, 4]));
    expect(hottestTake([2, 1, 0, 3, 4], stats)).toBeNull();
  });

  it('breaks equal gaps by distance from the crowd average', () => {
    // Crowd order 0..4, but one voter put item 1 last, so its average
    // position is 1.75 while item 0 sits at 0 every time.
    const stats = crowdStats(
      tallyOf(
        [0, 1, 2, 3, 4],
        [0, 1, 2, 3, 4],
        [0, 1, 2, 3, 4],
        [0, 2, 3, 4, 1]
      )
    );
    expect(stats.order).toEqual([0, 1, 2, 3, 4]);
    // Swapping items 0 and 1 gives both a gap of one place. Putting item 1
    // first is 1.75 from its average; putting item 0 second is only 1 away.
    const take = hottestTake([1, 0, 2, 3, 4], stats);
    expect(take).toEqual({ item: 1, mine: 0, crowd: 1 });
  });

  it('finds the most divisive item', () => {
    const stats = crowdStats(
      tallyOf([3, 0, 1, 2, 4], [0, 1, 2, 4, 3], [3, 1, 0, 2, 4], [0, 2, 1, 4, 3])
    );
    // Item 3 is placed first twice and last twice.
    expect(mostDivisive(stats)).toBe(3);
    const split = splitShares(stats, 3);
    expect(split.top).toBe(0.5);
    expect(split.bottom).toBe(0.5);
  });

  it('calls a love-it-or-hate-it item divisive, not one everybody puts last', () => {
    // Item 4 is last on three ballots and first on one: unpopular, not split.
    // Item 2 is top two on two ballots and bottom two on the other two.
    const stats = crowdStats(
      tallyOf([2, 0, 1, 3, 4], [0, 2, 1, 3, 4], [0, 1, 3, 2, 4], [4, 0, 1, 3, 2])
    );
    expect(mostDivisive(stats)).toBe(2);
    expect(splitShares(stats, 2)).toEqual({ top: 0.5, bottom: 0.5 });
  });

  it('needs two voters to call anything divisive', () => {
    expect(mostDivisive(crowdStats(tallyOf([0, 1, 2, 3, 4])))).toBeNull();
  });
});

describe('scoring against the crowd', () => {
  it('returns nothing for the first player: they set the line', () => {
    const tally = tallyOf([0, 1, 2, 3, 4]);
    expect(scoreAgainstCrowd([0, 1, 2, 3, 4], tally, true)).toBeNull();
  });

  it('scores the second player against the first only', () => {
    const tally = tallyOf([0, 1, 2, 3, 4], [1, 0, 2, 3, 4]);
    const card = scoreAgainstCrowd([1, 0, 2, 3, 4], tally, true);
    expect(card?.crowdSize).toBe(1);
    expect(card?.sync).toBe(90);
    expect(card?.pairsMatched).toBe(9);
    expect(card?.early).toBe(true);
    expect(card?.win).toBe(true);
  });

  it('never scores a player against their own vote', () => {
    // Two identical voters and one dissenter. The dissenter is compared with
    // the two others only, so the sync does not include their own order.
    const tally = tallyOf([0, 1, 2, 3, 4], [0, 1, 2, 3, 4], [4, 3, 2, 1, 0]);
    expect(scoreAgainstCrowd([4, 3, 2, 1, 0], tally, true)?.sync).toBe(0);
  });

  it('scores a logged-out preview against everyone', () => {
    const tally = tallyOf([0, 1, 2, 3, 4]);
    const card = scoreAgainstCrowd([0, 1, 2, 3, 4], tally, false);
    expect(card?.sync).toBe(100);
    expect(card?.crowdSize).toBe(1);
  });

  it('drops the early label at ten other players', () => {
    let tally = new Map<string, number>();
    for (let i = 0; i < 10; i++) tally = withVote(tally, [0, 1, 2, 3, 4]);
    expect(scoreAgainstCrowd([0, 1, 2, 3, 4], tally, false)?.early).toBe(false);
    expect(scoreAgainstCrowd([0, 1, 2, 3, 4], tally, true)?.early).toBe(true);
  });
});

describe('percentiles', () => {
  it('ranks players against each other, ties counting half', () => {
    // Three voters agree, one is reversed.
    const tally = tallyOf(
      [0, 1, 2, 3, 4],
      [0, 1, 2, 3, 4],
      [0, 1, 2, 3, 4],
      [4, 3, 2, 1, 0]
    );
    const spread = syncSpread(tally);
    expect(spread).toContainEqual({ sync: 100, count: 3 });
    expect(spread).toContainEqual({ sync: 0, count: 1 });
    // An agreeing player beat the dissenter and tied the other two.
    expect(percentileOf(100, tally, true)).toBe(67);
    // The dissenter beat nobody.
    expect(percentileOf(0, tally, true)).toBe(0);
  });

  it('has no percentile without anyone to compare to', () => {
    expect(percentileOf(100, tallyOf([0, 1, 2, 3, 4]), true)).toBeNull();
  });
});
