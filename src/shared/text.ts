import { ordinalWord } from './dates';

export type Item = {
  label: string;
  /** One emoji, or an empty string for a drawn monogram badge. */
  icon: string;
};

/** "Cereal" -> "cereal", but acronyms such as "BLT" keep their capitals. */
export const lowerLabel = (label: string): string => {
  const firstWord = label.split(/\s+/)[0] ?? '';
  if (firstWord.length > 1 && firstWord === firstWord.toUpperCase()) {
    return label;
  }
  return label.charAt(0).toLowerCase() + label.slice(1);
};

/** The letter shown in the monogram badge for items without an emoji. */
export const monogram = (label: string): string => {
  const letter = Array.from(label.trim())[0] ?? '?';
  return letter.toUpperCase();
};

export type ShareInput = {
  lineNumber: number;
  sync: number | null;
  hotTake: { label: string; mine: number } | null;
};

/**
 * The one-line result players can post as a comment, for example
 * "📏 Crowd Line #8 · 82% in sync · hot take: cereal first".
 */
export const shareLine = ({ lineNumber, sync, hotTake }: ShareInput): string => {
  const head = `📏 Crowd Line #${lineNumber}`;
  if (sync === null) return `${head} · I set the line`;
  const take = hotTake
    ? `hot take: ${lowerLabel(hotTake.label)} ${ordinalWord(hotTake.mine)}`
    : 'no hot takes';
  return `${head} · ${sync}% in sync · ${take}`;
};

/** "1 player" / "23 players". */
export const players = (count: number): string =>
  `${count} ${count === 1 ? 'player' : 'players'}`;
