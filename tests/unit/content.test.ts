import { describe, expect, it } from 'vitest';
import rawPrompts from '../../src/shared/prompts.json';
import { BUILT_IN_PROMPTS } from '../../src/shared/prompts';
import { hasBlockedWord, hasLink } from '../../src/shared/filter';
import { ACCENTS, THEME, contrast } from '../../src/shared/palette';

const EM_DASH = String.fromCharCode(0x2014);
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
// Emoji newer than Unicode 12 (2019) may not render on older phones.
const NEWER_THAN_12 = (cp: number): boolean =>
  (cp >= 0x1fa70 && cp <= 0x1faff) || // Symbols and Pictographs Extended-A
  cp === 0x1f9cb || // bubble tea
  cp === 0x1f9cc || // troll
  (cp >= 0x1f972 && cp <= 0x1f978) || // faces added in 13.0
  cp === 0x1f6dd ||
  cp === 0x1f6de ||
  cp === 0x1f6df;

describe('the hand-written prompts', () => {
  it('all load and validate', () => {
    expect(BUILT_IN_PROMPTS.length).toBe(rawPrompts.length);
  });

  it('cover Dec 2026 through Feb 2027 (90 days) with spares', () => {
    expect(BUILT_IN_PROMPTS.length).toBeGreaterThanOrEqual(100);
  });

  it('have unique ids and questions', () => {
    const ids = new Set(BUILT_IN_PROMPTS.map((p) => p.id));
    const questions = new Set(BUILT_IN_PROMPTS.map((p) => p.question.toLowerCase()));
    expect(ids.size).toBe(BUILT_IN_PROMPTS.length);
    expect(questions.size).toBe(BUILT_IN_PROMPTS.length);
  });

  it('have five distinct, short items with one emoji icon each', () => {
    for (const prompt of BUILT_IN_PROMPTS) {
      const labels = new Set(prompt.items.map((i) => i.label.toLowerCase()));
      expect(labels.size, prompt.id).toBe(5);
      for (const item of prompt.items) {
        expect(item.label.length, `${prompt.id} ${item.label}`).toBeLessThanOrEqual(22);
        expect(PICTOGRAPHIC.test(item.icon), `${prompt.id} ${item.label}`).toBe(true);
        const codePoints = Array.from(item.icon).map((ch) => ch.codePointAt(0) ?? 0);
        // One pictograph plus at most a variation selector.
        expect(codePoints.length, `${prompt.id} icon`).toBeLessThanOrEqual(2);
        expect(codePoints.some(NEWER_THAN_12), `${prompt.id} ${item.icon}`).toBe(false);
      }
    }
  });

  it('fit the layout', () => {
    for (const prompt of BUILT_IN_PROMPTS) {
      expect(prompt.question.length, prompt.id).toBeLessThanOrEqual(56);
      for (const end of prompt.ends) expect(end.length, prompt.id).toBeLessThanOrEqual(15);
    }
  });

  it('stay clean: no blocked words, links or em dashes', () => {
    for (const prompt of BUILT_IN_PROMPTS) {
      const text = [prompt.question, ...prompt.ends, ...prompt.items.map((i) => i.label)];
      for (const part of text) {
        expect(hasBlockedWord(part), `${prompt.id}: ${part}`).toBe(false);
        expect(hasLink(part), `${prompt.id}: ${part}`).toBe(false);
        expect(part.includes(EM_DASH), `${prompt.id}: ${part}`).toBe(false);
      }
    }
  });

  it('never ask for a factual order', () => {
    const factual = /\b(by year|oldest|newest|largest|smallest|tallest|heaviest|fastest|in order of|chronolog)/i;
    for (const prompt of BUILT_IN_PROMPTS) {
      expect(factual.test(prompt.question), prompt.question).toBe(false);
    }
  });
});

describe('the palette', () => {
  it('keeps ink text on every accent fill at WCAG AA', () => {
    for (const accent of ACCENTS) {
      expect(contrast(accent.fill, THEME.light.ink), accent.name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the deep accent readable on light paper and cards', () => {
    for (const accent of ACCENTS) {
      expect(contrast(accent.deep, THEME.light.paper), accent.name).toBeGreaterThanOrEqual(4.5);
      expect(contrast(accent.deep, THEME.light.card), accent.name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the accent fill readable on dark paper and cards', () => {
    for (const accent of ACCENTS) {
      expect(contrast(accent.fill, THEME.dark.paper), accent.name).toBeGreaterThanOrEqual(4.5);
      expect(contrast(accent.fill, THEME.dark.card), accent.name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps muted text at AA in both themes', () => {
    expect(contrast(THEME.light.muted, THEME.light.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(THEME.light.muted, THEME.light.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(THEME.dark.muted, THEME.dark.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(THEME.dark.muted, THEME.dark.card)).toBeGreaterThanOrEqual(4.5);
  });
});
