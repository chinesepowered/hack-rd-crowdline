// Checks for community prompt proposals: length limits, a basic word filter
// and no links. Moderators still approve every prompt by hand; this only
// stops the obvious junk before it reaches them.

import { ITEM_COUNT } from './scoring';
import type { Item } from './text';

export const LIMITS = {
  questionMin: 10,
  questionMax: 80,
  itemMax: 24,
  pendingPerUser: 3,
} as const;

// The word list is stored ROT13-encoded so it does not show up in code search
// or in the repo's text. It is decoded once at startup.
const STRONG_ROT13 = ['shpx', 'fuvg', 'phag', 'avtt', 'snttbg', 'zbgures'];
const WORDS_ROT13 = [
  'ovgpu', 'qvpx', 'pbpx', 'chffl', 'nffubyr', 'onfgneq', 'fyhg', 'juber',
  'cvff', 'jnax', 'gjng', 'obyybpxf', 'cevpx', 'snt', 'ergneq', 'ergneqrq',
  'genaal', 'xvxr', 'fcvp', 'puvax', 'jrgonpx', 'qlxr', 'cbea', 'cbeab', 'frk',
  'frkl', 'ahqr', 'ahqrf', 'obbof', 'obbo', 'gvgf', 'cravf', 'intvan', 'qvyqb',
  'betnfz', 'phz', 'ubeal', 'zvys', 'encr', 'encvfg', 'anmv', 'uvgyre',
  'fhvpvqr', 'pbpnvar', 'urebva', 'zrgu',
];

const rot13 = (word: string): string =>
  word.replace(/[a-z]/g, (ch) =>
    String.fromCharCode(((ch.charCodeAt(0) - 97 + 13) % 26) + 97)
  );

/** Matched anywhere, even inside longer words. */
const STRONG = STRONG_ROT13.map(rot13);
/** Matched as whole words only, so "peacock" and "grape" stay fine. */
const WORDS = new Set(WORDS_ROT13.map(rot13));

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
};

const normalise = (text: string): string =>
  text.toLowerCase().replace(/[013457@$!]/g, (ch) => LEET[ch] ?? ch);

/** Words, plus runs of single letters joined up ("f u n" becomes "fun"). */
const candidates = (text: string): string[] => {
  const tokens = normalise(text).split(/[^a-z]+/).filter((t) => t.length > 0);
  const result = [...tokens];
  let run = '';
  for (const token of tokens) {
    if (token.length === 1) {
      run += token;
    } else {
      if (run.length > 1) result.push(run);
      run = '';
    }
  }
  if (run.length > 1) result.push(run);
  return result;
};

export const hasBlockedWord = (text: string): boolean =>
  candidates(text).some(
    (word) =>
      WORDS.has(word) ||
      // Strong words at either end of a word catch compounds without
      // flagging innocent words that merely contain them (Scunthorpe).
      STRONG.some((strong) => word.startsWith(strong) || word.endsWith(strong))
  );

export const hasLink = (text: string): boolean =>
  /(https?:|www\.|\.(com|net|org|io|gg|ly|co|me|tv)\b|\b[ru]\/\w)/i.test(text);

/** Collapses runs of whitespace and trims. */
export const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim();

const VARIATION_SELECTOR = 0xfe0f;
const ZERO_WIDTH_JOINER = 0x200d;
const isSkinTone = (cp: number): boolean => cp >= 0x1f3fb && cp <= 0x1f3ff;
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

/**
 * Splits a leading emoji off an item, so "🍕 Pizza" becomes an icon and a
 * label. Items without one get an empty icon (a drawn monogram badge).
 */
export const splitIcon = (raw: string): Item => {
  const text = tidy(raw);
  const chars = Array.from(text);
  let end = 0;
  while (end < chars.length) {
    const ch = chars[end] ?? '';
    const cp = ch.codePointAt(0) ?? 0;
    const isJoinerPart =
      cp === VARIATION_SELECTOR || cp === ZERO_WIDTH_JOINER || isSkinTone(cp);
    if (PICTOGRAPHIC.test(ch) || (end > 0 && isJoinerPart)) {
      end++;
    } else {
      break;
    }
  }
  return {
    icon: chars.slice(0, end).join(''),
    label: tidy(chars.slice(end).join('')),
  };
};

/** Top and bottom labels for the ranking line, read from the question. */
export const endsFromQuestion = (question: string): [string, string] => {
  const match = /\b([a-z]+)\s+to\s+([a-z]+)\b/i.exec(question);
  const capital = (word: string): string =>
    word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  if (match?.[1] && match[2]) return [capital(match[1]), capital(match[2])];
  return ['Top', 'Bottom'];
};

export type CleanProposal = {
  question: string;
  ends: [string, string];
  items: Item[];
};

export type ProposalField = 'question' | 'items';

export type ProposalCheck =
  | { ok: true; value: CleanProposal }
  | { ok: false; field: ProposalField; error: string };

const fail = (field: ProposalField, error: string): ProposalCheck => ({
  ok: false,
  field,
  error,
});

export const checkProposal = (
  rawQuestion: string,
  rawItems: readonly string[]
): ProposalCheck => {
  const question = tidy(rawQuestion);
  if (question.length < LIMITS.questionMin) {
    return fail('question', `The question needs at least ${LIMITS.questionMin} characters.`);
  }
  if (question.length > LIMITS.questionMax) {
    return fail('question', `Keep the question to ${LIMITS.questionMax} characters or fewer.`);
  }
  if (hasLink(question)) return fail('question', 'No links or mentions, please.');
  if (hasBlockedWord(question)) {
    return fail('question', 'That question has a word we cannot run. Try rephrasing it.');
  }
  if (rawItems.length !== ITEM_COUNT) {
    return fail('items', `Add exactly ${ITEM_COUNT} things to rank.`);
  }
  const items = rawItems.map(splitIcon);
  const seen = new Set<string>();
  for (const [index, item] of items.entries()) {
    const which = `Thing ${index + 1}`;
    if (item.label.length === 0) return fail('items', `${which} is empty.`);
    if (item.label.length > LIMITS.itemMax) {
      return fail('items', `${which} is too long: ${LIMITS.itemMax} characters at most.`);
    }
    if (hasLink(item.label)) return fail('items', `${which} has a link or a mention.`);
    if (hasBlockedWord(item.label)) {
      return fail('items', `${which} has a word we cannot run.`);
    }
    const key = item.label.toLowerCase();
    if (seen.has(key)) return fail('items', `${which} repeats an earlier one.`);
    seen.add(key);
  }
  return {
    ok: true,
    value: { question, ends: endsFromQuestion(question), items },
  };
};
