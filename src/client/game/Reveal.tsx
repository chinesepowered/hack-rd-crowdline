// The reveal, the moment the game is built around. Your order sits on the
// left; the crowd's cards start beside it in your order, then slide into the
// crowd's order while the lines between them bend. Crowd Sync counts up,
// the placement bars grow, and your hottest take lights up.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LineView, ResultView } from '../../shared/api';
import { ordinalShort } from '../../shared/dates';
import { PAIR_COUNT } from '../../shared/scoring';
import { players } from '../../shared/text';
import { journeyEnd } from '../lib/journeys';
import { playReveal, playTick } from '../lib/sound';
import { prefersReducedMotion } from '../lib/theme';
import { Histogram, ItemIcon } from './parts';

type Span = readonly [number, number];
const SLIDE: Span = [250, 1050];
const COUNT: Span = [900, 2200];
const GROW: Span = [1900, 2500];
const TOTAL = 2700;

const phase = (t: number, [from, to]: Span) =>
  Math.min(1, Math.max(0, (t - from) / (to - from)));
const ease = (x: number) => 1 - (1 - x) ** 3;

/** Milliseconds since the animation started, or TOTAL straight away. */
const useClock = (animate: boolean): number => {
  const [elapsed, setElapsed] = useState(animate ? 0 : TOTAL);
  useEffect(() => {
    if (!animate) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(TOTAL, now - start);
      setElapsed(t);
      if (t < TOTAL) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animate]);
  return elapsed;
};

export type RevealProps = {
  line: LineView;
  mine: number[];
  result: ResultView;
  animate: boolean;
  /** Report Journey.End when the animation finishes (first reveal only). */
  report: boolean;
  counted: boolean;
  onNext: () => void;
};

export const Reveal = ({ line, mine, result, animate, report, counted, onNext }: RevealProps) => {
  const play = animate && !prefersReducedMotion();
  const t = useClock(play);
  const slide = ease(phase(t, SLIDE));
  const count = Math.round(result.sync * ease(phase(t, COUNT)));
  const grow = ease(phase(t, GROW));
  const done = t >= TOTAL;

  const columns = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState({ width: 0, pitch: 60, card: 52, left: 64, right: 0 });

  useLayoutEffect(() => {
    const node = columns.current;
    if (!node) return;
    const measure = () => {
      const you = node.querySelector<HTMLElement>('.you-col');
      const crowd = node.querySelector<HTMLElement>('.crowd-col');
      const rows = node.querySelectorAll<HTMLElement>('.you-chip');
      const first = rows[0];
      const second = rows[1];
      if (!you || !crowd || !first || !second) return;
      setGeometry({
        width: node.clientWidth,
        pitch: second.offsetTop - first.offsetTop,
        card: first.offsetHeight,
        left: you.offsetLeft + you.offsetWidth,
        right: crowd.offsetLeft,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Ticks and the chord, once each.
  const lastTick = useRef(-1);
  useEffect(() => {
    if (!play) return;
    const step = Math.floor(count / 10);
    if (step !== lastTick.current && count > 0) {
      lastTick.current = step;
      playTick(step);
    }
  }, [count, play]);

  const ended = useRef(false);
  useEffect(() => {
    if (!done || ended.current) return;
    ended.current = true;
    if (play) playReveal(result.sync);
    if (report) journeyEnd(result.sync, result.win);
  }, [done, play, report, result.sync, result.win]);

  const crowdPos = (item: number) => result.crowd.order.indexOf(item);
  const minePos = (item: number) => mine.indexOf(item);
  const hot = result.hotTake;

  const { pitch, card, left, right } = geometry;
  const yAt = (position: number) => position * pitch + card / 2;

  return (
    <section className="reveal" aria-labelledby="reveal-title">
      <h1 id="reveal-title" className="question question-small">
        {line.question}
      </h1>

      <div className="score" aria-live="polite">
        <p className="score-num">
          <span className="score-digits">{count}</span>
          <span className="score-pct">%</span>
        </p>
        <div className="score-side">
          <p className="score-label">in sync</p>
          <p className="score-sub">
            You ordered {result.pairsMatched} of {PAIR_COUNT} pairs like the crowd.
          </p>
        </div>
        <span className="sr-only">{done ? `Crowd Sync ${result.sync} percent.` : ''}</span>
      </div>

      <p className="crowd-label">
        {result.early ? (
          <>
            <b>Early crowd:</b> {players(result.crowdSize)} so far
          </>
        ) : (
          <>
            <b>The crowd:</b> {players(result.crowdSize)}
          </>
        )}
        {!counted ? <span className="not-counted">Not counted</span> : null}
      </p>

      <div className="columns" ref={columns}>
        <div className="col-head you-head" aria-hidden="true">
          You
        </div>
        <div className="col-head crowd-head" aria-hidden="true">
          The crowd
        </div>
        <ol className="you-col" aria-label="Your order">
          {mine.map((item, position) => {
            const it = line.items[item];
            if (!it) return null;
            return (
              <li key={item} className={hot?.item === item && grow > 0 ? 'you-chip is-hot' : 'you-chip'}>
                <span className="you-num">{position + 1}</span>
                <ItemIcon item={it} />
                <span className="sr-only">{it.label}</span>
              </li>
            );
          })}
        </ol>

        <svg className="links" width={geometry.width} height={yAt(4) + card / 2} aria-hidden="true">
          {line.items.map((_, item) => {
            const from = yAt(minePos(item));
            const to = yAt(minePos(item) + (crowdPos(item) - minePos(item)) * slide);
            const x1 = left + 4;
            const x2 = right - 4;
            const mid = (x1 + x2) / 2;
            const isHot = hot?.item === item;
            return (
              <path
                key={item}
                d={`M ${x1} ${from} C ${mid} ${from}, ${mid} ${to}, ${x2} ${to}`}
                className={isHot && grow > 0 ? 'tie is-hot' : 'tie'}
              />
            );
          })}
        </svg>

        <ol className="crowd-col" aria-label="The crowd's order">
          {result.crowd.order.map((item) => {
              const it = line.items[item];
              if (!it) return null;
              const position = minePos(item) + (crowdPos(item) - minePos(item)) * slide;
              const isHot = hot?.item === item && grow > 0;
              return (
                <li
                  key={item}
                  className={isHot ? 'crowd-card is-hot' : 'crowd-card'}
                  style={{ transform: `translateY(${(position - crowdPos(item)) * pitch}px)` }}
                >
                  <span className="crowd-num">{crowdPos(item) + 1}</span>
                  <ItemIcon item={it} />
                  <span className="crowd-name">
                    {it.label}
                    {isHot ? <span className="hot-tag">Hot take</span> : null}
                  </span>
                  <Histogram counts={result.crowd.dist[item] ?? []} mine={minePos(item)} grow={grow} />
                </li>
              );
            })}
        </ol>
      </div>

      <p className={done ? 'take is-in' : 'take'}>
        {hot ? (
          <>
            <span className="take-icon" aria-hidden="true">
              🔥
            </span>
            <span>
              <b>Your hottest take:</b> {line.items[hot.item]?.label}. You said {ordinalShort(hot.mine)}, the crowd says{' '}
              {ordinalShort(hot.crowd)}.
            </span>
          </>
        ) : (
          <>
            <span className="take-icon" aria-hidden="true">
              🤝
            </span>
            <span>
              <b>No hot takes.</b> You and the crowd agree on every place.
            </span>
          </>
        )}
      </p>

      <button type="button" className="go" onClick={onNext}>
        {counted ? 'See your card' : 'See how you did'}
      </button>
    </section>
  );
};
