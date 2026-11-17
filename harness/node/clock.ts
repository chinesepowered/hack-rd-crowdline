// A controllable clock for the harness process. The app reads time with
// Date.now() and new Date() like any server code; the harness shifts both
// by an offset so a test can jump to tomorrow's 00:00 UTC.

const RealDate = Date;
let offsetMs = 0;

class HarnessDate extends RealDate {
  constructor(...args: [] | [string | number | Date]) {
    if (args.length === 0) super(RealDate.now() + offsetMs);
    else super(args[0]);
  }

  static override now(): number {
    return RealDate.now() + offsetMs;
  }
}

let installed = false;

export const installClock = (): void => {
  if (installed) return;
  installed = true;
  // A subclass is not a full DateConstructor (no call signature), so set it
  // reflectively; every `new Date()` and `Date.now()` then sees the offset.
  Reflect.set(globalThis, 'Date', HarnessDate);
};

export const clockOffset = (): number => offsetMs;

export const setClockOffset = (ms: number): void => {
  offsetMs = ms;
};

/** Jumps to just after the next 00:00 UTC (plus `extraMs`). */
export const advanceToNextDay = (extraMs = 60_000): number => {
  const now = RealDate.now() + offsetMs;
  const midnight = new RealDate(now);
  midnight.setUTCHours(24, 0, 0, 0);
  offsetMs += midnight.getTime() - now + extraMs;
  return offsetMs;
};
