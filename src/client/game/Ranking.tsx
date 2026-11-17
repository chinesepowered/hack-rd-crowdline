// The ranking board: five cards on a numbered line. Three ways to order
// them: drag, tap two cards to swap, or the keyboard (Space picks a card
// up, arrows move it, Space drops it). One contextual hint at a time.

import { type KeyboardEvent, type MouseEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LineView } from '../../shared/api';
import { players } from '../../shared/text';
import { journeyProgress, journeySwap } from '../lib/journeys';
import { playSnap, playTick } from '../lib/sound';
import { load, save } from '../lib/storage';
import { ItemIcon } from './parts';

type How = 'drag' | 'tap' | 'keyboard';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

const moveItem = (order: readonly number[], item: number, to: number): number[] => {
  const next = order.filter((x) => x !== item);
  next.splice(to, 0, item);
  return next;
};

const swapItems = (order: readonly number[], a: number, b: number): number[] =>
  order.map((x) => (x === a ? b : x === b ? a : x));

type Hint = 'drag' | 'lock' | null;

export type RankingProps = {
  line: LineView;
  initialOrder: number[];
  playersSoFar: number;
  loggedIn: boolean;
  restored: boolean;
  locking: boolean;
  onLock: (order: number[]) => void;
};

export const Ranking = ({ line, initialOrder, playersSoFar, loggedIn, restored, locking, onLock }: RankingProps) => {
  const [order, setOrder] = useState(initialOrder);
  const [selected, setSelected] = useState<number | null>(null);
  const [grabbed, setGrabbed] = useState<number | null>(null);
  const [active, setActive] = useState<number>(initialOrder[0] ?? 0);
  const [drag, setDrag] = useState<{ item: number; y: number } | null>(null);
  const [message, setMessage] = useState('');
  const [hint, setHint] = useState<Hint>(load('hints') === 'done' ? null : 'drag');

  const orderRef = useRef(order);
  const pitch = useRef(64);
  const track = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<number, HTMLButtonElement>());
  const touched = useRef(new Set<number>());
  const grabBase = useRef<number[]>(order);
  const suppressClick = useRef(false);
  const dragState = useRef<{
    item: number;
    pointerId: number;
    startY: number;
    startIndex: number;
    base: number[];
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    orderRef.current = order;
  }, [order]);

  // Card spacing comes from CSS (it scales with the viewport); measure it.
  useLayoutEffect(() => {
    const node = track.current;
    if (!node) return;
    const measure = () => {
      const slots = node.querySelectorAll<HTMLElement>('.slot');
      const first = slots[0];
      const second = slots[1];
      if (first && second) pitch.current = second.offsetTop - first.offsetTop;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const labelOf = (item: number) => line.items[item]?.label ?? '';

  const commit = (next: number[], how: How, moved: number[]) => {
    setOrder(next);
    orderRef.current = next;
    for (const item of moved) touched.current.add(item);
    journeySwap(how);
    journeyProgress(touched.current.size);
    if (hint === 'drag') setHint('lock');
  };

  // Drag

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>, item: number) => {
    if (event.button !== 0 || locking) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragState.current = {
      item,
      pointerId: event.pointerId,
      startY: event.clientY,
      startIndex: orderRef.current.indexOf(item),
      base: orderRef.current,
      moved: false,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const d = dragState.current;
    if (!d || d.pointerId !== event.pointerId) return;
    const dy = event.clientY - d.startY;
    if (!d.moved && Math.abs(dy) < 6) return;
    if (!d.moved) {
      d.moved = true;
      setSelected(null);
    }
    const p = pitch.current;
    const y = clamp(d.startIndex * p + dy, -p * 0.35, 4.35 * p);
    const target = clamp(Math.round(y / p), 0, 4);
    const next = moveItem(d.base, d.item, target);
    if (next.join() !== orderRef.current.join()) {
      orderRef.current = next;
      setOrder(next);
      playTick(target);
    }
    setDrag({ item: d.item, y });
  };

  const endDrag = (event: PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const d = dragState.current;
    if (!d || d.pointerId !== event.pointerId) return;
    dragState.current = null;
    if (!d.moved) return;
    suppressClick.current = true;
    setDrag(null);
    if (cancelled) {
      setOrder(d.base);
      orderRef.current = d.base;
      return;
    }
    if (orderRef.current.join() !== d.base.join()) {
      commit(orderRef.current, 'drag', [d.item]);
      playSnap();
      setMessage(`${labelOf(d.item)} moved to position ${orderRef.current.indexOf(d.item) + 1} of 5.`);
    }
  };

  // Tap to swap

  const onClick = (event: MouseEvent<HTMLButtonElement>, item: number) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (event.detail === 0 || locking) return; // keyboard clicks are handled in onKeyDown
    setActive(item);
    if (selected === null) {
      setSelected(item);
      setMessage(`${labelOf(item)} selected. Tap another card to swap them.`);
      return;
    }
    if (selected === item) {
      setSelected(null);
      setMessage('Selection cleared.');
      return;
    }
    const next = swapItems(orderRef.current, selected, item);
    commit(next, 'tap', [selected, item]);
    playSnap();
    setMessage(`Swapped ${labelOf(selected)} and ${labelOf(item)}.`);
    setSelected(null);
  };

  // Keyboard

  const focusItem = (item: number) => {
    setActive(item);
    buttons.current.get(item)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, item: number) => {
    if (locking) return;
    const current = orderRef.current;
    const position = current.indexOf(item);
    const isGrabbed = grabbed === item;
    const step = (delta: number | 'top' | 'bottom') => {
      const target = delta === 'top' ? 0 : delta === 'bottom' ? 4 : clamp(position + delta, 0, 4);
      if (isGrabbed) {
        if (target !== position) {
          const next = moveItem(current, item, target);
          setOrder(next);
          orderRef.current = next;
          playTick(target);
          setMessage(`Position ${target + 1} of 5.`);
        }
      } else {
        const neighbour = current[target];
        if (neighbour !== undefined) focusItem(neighbour);
      }
    };
    switch (event.key) {
      case ' ':
      case 'Enter':
        event.preventDefault();
        if (isGrabbed) {
          setGrabbed(null);
          if (current.join() !== grabBase.current.join()) commit(current, 'keyboard', [item]);
          playSnap();
          setMessage(`${labelOf(item)} dropped at position ${position + 1} of 5.`);
        } else {
          grabBase.current = current;
          setGrabbed(item);
          setSelected(null);
          setMessage(`${labelOf(item)} picked up, position ${position + 1} of 5. Arrow keys move it, Space drops it.`);
        }
        break;
      case 'ArrowUp':
        event.preventDefault();
        step(-1);
        break;
      case 'ArrowDown':
        event.preventDefault();
        step(1);
        break;
      case 'Home':
        event.preventDefault();
        step('top');
        break;
      case 'End':
        event.preventDefault();
        step('bottom');
        break;
      case 'Escape':
        if (isGrabbed) {
          setOrder(grabBase.current);
          orderRef.current = grabBase.current;
          setGrabbed(null);
          setMessage('Move cancelled.');
        } else if (selected !== null) {
          setSelected(null);
        }
        break;
    }
  };

  const lock = () => {
    if (locking) return;
    setSelected(null);
    setGrabbed(null);
    save('hints', 'done');
    setHint(null);
    onLock(orderRef.current);
  };

  const [top, bottom] = line.ends;

  return (
    <section className="rank" aria-labelledby="question">
      <h1 id="question" className="question">
        {line.question}
      </h1>
      {line.author ? <p className="credit credit-top">Prompt by u/{line.author}</p> : null}
      {restored ? <p className="restored">We kept the ranking you made before logging in. Lock it in to count it.</p> : null}

      <div className="board">
        <p className="end end-top">
          <span aria-hidden="true">▲</span> {top}
        </p>
        <div className="track" ref={track}>
          <ol className="slots" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((n) => (
              <li key={n} className="slot">
                <span className="slot-num">{n}</span>
              </li>
            ))}
          </ol>
          <div className="cards" role="list" aria-label={`Your ranking, ${top.toLowerCase()} at the top`} aria-describedby="rank-help">
            {line.items.map((item, index) => {
              const position = order.indexOf(index);
              const dragging = drag?.item === index;
              const transform = dragging
                ? `translateY(${drag.y}px) rotate(-1.2deg) scale(1.02)`
                : `translateY(calc(${position} * var(--pitch)))`;
              const classes = [
                'card',
                dragging ? 'is-dragging' : '',
                selected === index ? 'is-selected' : '',
                grabbed === index ? 'is-grabbed' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <div key={index} role="listitem" className="card-slot" style={{ transform, zIndex: dragging || grabbed === index ? 3 : 1 }}>
                  <button
                    type="button"
                    ref={(node) => {
                      if (node) buttons.current.set(index, node);
                      else buttons.current.delete(index);
                    }}
                    className={classes}
                    tabIndex={active === index ? 0 : -1}
                    aria-label={`${item.label}, position ${position + 1} of 5`}
                    aria-pressed={selected === index || grabbed === index}
                    onPointerDown={(e) => onPointerDown(e, index)}
                    onPointerMove={onPointerMove}
                    onPointerUp={(e) => endDrag(e, false)}
                    onPointerCancel={(e) => endDrag(e, true)}
                    onClick={(e) => onClick(e, index)}
                    onKeyDown={(e) => onKeyDown(e, index)}
                    onFocus={() => setActive(index)}
                  >
                    <span className="card-icon">
                      <ItemIcon item={item} />
                    </span>
                    <span className="card-label">{item.label}</span>
                    <span className="grip" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          {hint === 'drag' ? (
            <p className="hint hint-drag" role="note">
              Drag to order. Or tap two cards to swap.
            </p>
          ) : null}
        </div>
        <p className="end end-bottom">
          <span aria-hidden="true">▼</span> {bottom}
        </p>
      </div>

      <p id="rank-help" className="sr-only">
        Tab to the list, then Space picks a card up, the arrow keys move it, and Space drops it.
      </p>
      <p className="sr-only" aria-live="polite">
        {message}
      </p>

      <div className="lock-area">
        {hint === 'lock' ? (
          <p className="hint hint-lock" role="note">
            Happy with your line? Lock it in.
          </p>
        ) : null}
        <button type="button" className="go" onClick={lock} disabled={locking}>
          {locking ? 'Locking…' : 'Lock it in'}
        </button>
        <p className="players-note">
          {!loggedIn
            ? 'Playing logged out: you will see the crowd, but your vote will not count.'
            : playersSoFar === 0
              ? 'Nobody has played yet. Be the one who sets the line.'
              : `${players(playersSoFar)} so far. One vote each, no take-backs.`}
        </p>
      </div>
    </section>
  );
};
