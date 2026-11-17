// The fixed palette. Each day gets one accent, picked by its line number, so
// the whole subreddit cycles through the same seven colours.
//
// fill: a bright colour used behind ink text (buttons, the day badge, bars).
// deep: a darker shade of the same hue for text and thin lines on paper.

export type Accent = {
  name: string;
  fill: string;
  deep: string;
};

export const ACCENTS: readonly Accent[] = [
  { name: 'Tomato', fill: '#FF6B4F', deep: '#B0311B' },
  { name: 'Cobalt', fill: '#7D95FF', deep: '#2E44B0' },
  { name: 'Mint', fill: '#3ED38F', deep: '#126F44' },
  { name: 'Saffron', fill: '#FFC53D', deep: '#875600' },
  { name: 'Lilac', fill: '#BD95FF', deep: '#6134B4' },
  { name: 'Lagoon', fill: '#30C5D0', deep: '#09666E' },
  { name: 'Rose', fill: '#FF82B6', deep: '#A11D5B' },
];

export const accentFor = (lineNumber: number): Accent => {
  const index =
    ((Math.trunc(lineNumber) % ACCENTS.length) + ACCENTS.length) %
    ACCENTS.length;
  return ACCENTS[index] ?? { name: 'Tomato', fill: '#FF6B4F', deep: '#B0311B' };
};

/** The neutral theme colours, light and dark. */
export const THEME = {
  light: {
    paper: '#F4F0E6',
    card: '#FFFCF5',
    ink: '#15130F',
    muted: '#585046',
  },
  dark: {
    paper: '#15130F',
    card: '#221F1A',
    ink: '#F4F0E6',
    muted: '#B8B0A3',
  },
} as const;

const channel = (hex: string, start: number): number => {
  const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance of a #RRGGBB colour. */
export const luminance = (hex: string): number =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

/** WCAG contrast ratio between two #RRGGBB colours, from 1 to 21. */
export const contrast = (a: string, b: string): number => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
