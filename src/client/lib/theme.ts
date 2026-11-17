import { accentFor } from '../../shared/palette';

/** Paints the day's accent colour from the fixed palette. */
export const applyAccent = (lineNumber: number): void => {
  const accent = accentFor(lineNumber);
  const style = document.documentElement.style;
  style.setProperty('--accent-fill', accent.fill);
  style.setProperty('--accent-deep', accent.deep);
};

export const prefersReducedMotion = (): boolean =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
