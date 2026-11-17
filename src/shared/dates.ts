// Calendar helpers. Every Crowd Line day runs on UTC: a new line opens at
// 00:00 UTC and the previous one closes.

const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-12-08" for the UTC calendar day of a moment. */
export const utcDay = (moment: Date): string => moment.toISOString().slice(0, 10);

/** The next 00:00 UTC strictly after a moment. */
export const nextRollover = (moment: Date): Date => {
  const start = Date.UTC(
    moment.getUTCFullYear(),
    moment.getUTCMonth(),
    moment.getUTCDate()
  );
  return new Date(start + DAY_MS);
};

/** "5h 12m", "12m", "under a minute". Never negative. */
export const formatCountdown = (ms: number): string => {
  const minutes = Math.floor(Math.max(0, ms) / 60000);
  if (minutes < 1) return 'under a minute';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return `${hours}h ${String(rest).padStart(2, '0')}m`;
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** "Tue, Dec 8" from "2026-12-08". Falls back to the input when it is malformed. */
export const formatDay = (day: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  if (Number.isNaN(date.getTime())) return day;
  return `${WEEKDAYS[date.getUTCDay()] ?? ''}, ${MONTHS[date.getUTCMonth()] ?? ''} ${date.getUTCDate()}`;
};

const ORDINAL_WORDS = ['first', 'second', 'third', 'fourth', 'last'];
const ORDINAL_SHORT = ['1st', '2nd', '3rd', '4th', '5th'];

/** 0 -> "first" ... 4 -> "last". */
export const ordinalWord = (position: number): string =>
  ORDINAL_WORDS[position] ?? `#${position + 1}`;

/** 0 -> "1st" ... 4 -> "5th". */
export const ordinalShort = (position: number): string =>
  ORDINAL_SHORT[position] ?? `#${position + 1}`;
