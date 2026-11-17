import { describe, expect, it } from 'vitest';
import {
  checkProposal,
  endsFromQuestion,
  hasBlockedWord,
  hasLink,
  splitIcon,
} from '../../src/shared/filter';
import {
  formatCountdown,
  formatDay,
  nextRollover,
  ordinalShort,
  ordinalWord,
  utcDay,
} from '../../src/shared/dates';
import { lowerLabel, monogram, shareLine } from '../../src/shared/text';

describe('share line', () => {
  it('matches the brief format', () => {
    expect(
      shareLine({ lineNumber: 8, sync: 82, hotTake: { label: 'Cereal', mine: 0 } })
    ).toBe('📏 Crowd Line #8 · 82% in sync · hot take: cereal first');
  });

  it('handles no hot take and the first player', () => {
    expect(shareLine({ lineNumber: 3, sync: 100, hotTake: null })).toBe(
      '📏 Crowd Line #3 · 100% in sync · no hot takes'
    );
    expect(shareLine({ lineNumber: 3, sync: null, hotTake: null })).toBe(
      '📏 Crowd Line #3 · I set the line'
    );
  });

  it('keeps acronyms and says "last" for the bottom', () => {
    expect(lowerLabel('BLT')).toBe('BLT');
    expect(lowerLabel('Mac and cheese')).toBe('mac and cheese');
    expect(
      shareLine({ lineNumber: 1, sync: 40, hotTake: { label: 'BLT', mine: 4 } })
    ).toBe('📏 Crowd Line #1 · 40% in sync · hot take: BLT last');
  });

  it('draws monograms from the first letter', () => {
    expect(monogram('pierogi')).toBe('P');
  });
});

describe('dates', () => {
  it('uses UTC days', () => {
    expect(utcDay(new Date('2026-12-08T23:59:59Z'))).toBe('2026-12-08');
    expect(utcDay(new Date('2026-12-09T00:00:00Z'))).toBe('2026-12-09');
  });

  it('finds the next 00:00 UTC', () => {
    expect(nextRollover(new Date('2026-12-08T15:30:00Z')).toISOString()).toBe(
      '2026-12-09T00:00:00.000Z'
    );
    expect(nextRollover(new Date('2026-12-31T00:00:00Z')).toISOString()).toBe(
      '2027-01-01T00:00:00.000Z'
    );
  });

  it('formats countdowns and days', () => {
    expect(formatCountdown(5 * 3600000 + 12 * 60000 + 30000)).toBe('5h 12m');
    expect(formatCountdown(9 * 60000)).toBe('9m');
    expect(formatCountdown(20000)).toBe('under a minute');
    expect(formatCountdown(-5)).toBe('under a minute');
    expect(formatDay('2026-12-08')).toBe('Tue, Dec 8');
    expect(formatDay('nonsense')).toBe('nonsense');
  });

  it('names positions', () => {
    expect(ordinalWord(0)).toBe('first');
    expect(ordinalWord(4)).toBe('last');
    expect(ordinalShort(2)).toBe('3rd');
  });
});

describe('community prompt checks', () => {
  const items = ['🍕 Pizza', 'Tacos', '🍣 Sushi', 'Pierogi', '🥗 Salad'];

  it('accepts a good proposal and splits off icons', () => {
    const result = checkProposal('Rank these dinners, best to worst', items);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.ends).toEqual(['Best', 'Worst']);
      expect(result.value.items[0]).toEqual({ icon: '🍕', label: 'Pizza' });
      expect(result.value.items[1]).toEqual({ icon: '', label: 'Tacos' });
    }
  });

  it('enforces length limits', () => {
    expect(checkProposal('Rank?', items).ok).toBe(false);
    expect(checkProposal('x'.repeat(81), items).ok).toBe(false);
    const long = [...items.slice(0, 4), 'A very long item name that goes on'];
    const result = checkProposal('Rank these dinners, best to worst', long);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.field).toBe('items');
  });

  it('needs five distinct items', () => {
    expect(checkProposal('Rank these dinners, best to worst', items.slice(0, 4)).ok).toBe(false);
    const dupes = ['Pizza', 'pizza', 'Sushi', 'Tacos', 'Salad'];
    expect(checkProposal('Rank these dinners, best to worst', dupes).ok).toBe(false);
    const empty = ['Pizza', '   ', 'Sushi', 'Tacos', 'Salad'];
    expect(checkProposal('Rank these dinners, best to worst', empty).ok).toBe(false);
  });

  it('blocks links, mentions and blocked words, including leetspeak', () => {
    expect(hasLink('see www.example.com')).toBe(true);
    expect(hasLink('ask r/pics')).toBe(true);
    expect(hasLink('Rank these hours/days')).toBe(false);
    expect(hasBlockedWord('what the sh1t')).toBe(true);
    expect(hasBlockedWord('Peacock')).toBe(false);
    expect(hasBlockedWord('Grapes')).toBe(false);
    expect(hasBlockedWord('Scunthorpe pudding')).toBe(false);
    expect(checkProposal('Rank these links: https://x.y', items).ok).toBe(false);
  });

  it('reads end labels from the question', () => {
    expect(endsFromQuestion('Rank these chores, most to least dreaded')).toEqual(['Most', 'Least']);
    expect(endsFromQuestion('What matters most in a friend?')).toEqual(['Top', 'Bottom']);
  });

  it('keeps multi-part emoji together', () => {
    expect(splitIcon('🏋️ Lifting')).toEqual({ icon: '🏋️', label: 'Lifting' });
    expect(splitIcon('  Plain  label ')).toEqual({ icon: '', label: 'Plain label' });
  });
});
