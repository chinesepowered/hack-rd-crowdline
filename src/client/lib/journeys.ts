// Devvit Journeys instrumentation. Events only flow once Reddit approves the
// journey map; until then the receipts say "not allowlisted". Telemetry must
// never break the game, so every call swallows its own errors.

import { telemetry } from '@devvit/analytics/client/reddit';

let started = false;
let bestProgress = 0;
let ready = false;

const quietly = (run: () => Promise<unknown>): void => {
  run().catch(() => undefined);
};

/** App.Ready: the game finished loading and is interactive. */
export const journeyReady = (): void => {
  if (ready) return;
  ready = true;
  quietly(() => telemetry.appReady());
};

/** Journey.Start: the player committed their first move (not page load). */
export const journeyStart = (): void => {
  if (started) return;
  started = true;
  quietly(() => telemetry.startJourney());
};

/** Journey.Progress: share of the five cards the player has placed. */
export const journeyProgress = (placed: number): void => {
  const progress = Math.min(1, Math.max(0, placed / 5));
  if (progress <= bestProgress) return;
  bestProgress = progress;
  journeyStart();
  quietly(() => telemetry.progress({ progress, action: 'card_placed', actionDetails: `${placed}_of_5` }));
};

/** Journey.Interaction: a committed swap, by drag, tap or keyboard. */
export const journeySwap = (how: 'drag' | 'tap' | 'keyboard'): void => {
  journeyStart();
  quietly(() => telemetry.interaction({ action: 'swap', actionDetails: how }));
};

/** Journey.End: the reveal finished. A win is a Crowd Sync of 70 or more. */
export const journeyEnd = (score: number | null, win: boolean): void => {
  journeyStart();
  quietly(() =>
    telemetry.endJourney(score === null ? { complete: true } : { complete: true, game: { win, score } })
  );
  started = false;
  bestProgress = 0;
};
