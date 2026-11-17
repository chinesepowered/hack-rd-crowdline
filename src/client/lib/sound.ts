// Every sound is synthesised with Web Audio: no audio files. Sound is off
// until the player turns it on, and it goes quiet when the tab is hidden.

import { load, save } from './storage';

let enabled = load('sound') === 'on';
let ctx: AudioContext | null = null;

const context = (): AudioContext | null => {
  if (!enabled) return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

export const soundOn = (): boolean => enabled;

export const setSound = (on: boolean): void => {
  enabled = on;
  save('sound', on ? 'on' : 'off');
  if (on) context();
  else void ctx?.suspend();
};

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void ctx?.suspend();
  else if (enabled) void ctx?.resume();
});

const tone = (frequency: number, duration: number, volume: number, type: OscillatorType = 'sine', delay = 0) => {
  const audio = context();
  if (!audio) return;
  const start = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
};

/** A short woody click when a card lands in a slot. */
export const playSnap = (): void => {
  const audio = context();
  if (!audio) return;
  tone(880, 0.05, 0.14, 'triangle');
  tone(220, 0.07, 0.08, 'sine', 0.005);
};

/** A faint tick for each step of the Crowd Sync count-up. */
export const playTick = (step: number): void => {
  tone(1200 + step * 12, 0.025, 0.05, 'square');
};

/** Lock it in. */
export const playLock = (): void => {
  tone(196, 0.16, 0.16, 'sine');
  tone(392, 0.12, 0.06, 'triangle', 0.02);
};

/** The reveal: a rising pair of notes, brighter for a better score. */
export const playReveal = (sync: number): void => {
  const base = sync >= 70 ? 523.25 : sync >= 40 ? 440 : 392;
  tone(base, 0.22, 0.1, 'triangle');
  tone(base * 1.25, 0.26, 0.09, 'triangle', 0.09);
  tone(base * 1.5, 0.34, 0.08, 'triangle', 0.18);
};
