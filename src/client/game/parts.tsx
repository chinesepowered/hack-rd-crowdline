import { useState } from 'react';
import type { LineView } from '../../shared/api';
import { formatDay, ordinalShort } from '../../shared/dates';
import { monogram, type Item } from '../../shared/text';
import { setSound, soundOn } from '../lib/sound';

export const ItemIcon = ({ item }: { item: Item }) =>
  item.icon ? (
    <span className="icon" aria-hidden="true">
      {item.icon}
    </span>
  ) : (
    <span className="monogram" aria-hidden="true">
      {monogram(item.label)}
    </span>
  );

/**
 * Where the crowd put one item: five bars for positions 1 to 5. `mine`
 * marks the player's own position with a dot (shape, not just colour).
 */
export const Histogram = ({
  counts,
  mine,
  grow = 1,
}: {
  counts: readonly number[];
  mine: number | null;
  grow?: number;
}) => {
  const total = counts.reduce((sum, n) => sum + n, 0);
  const peak = Math.max(1, ...counts);
  const label =
    total === 0
      ? 'No placements yet'
      : counts.map((n, i) => `${Math.round((100 * n) / total)}% put it ${ordinalShort(i)}`).join(', ');
  return (
    <span className="histo" role="img" aria-label={label}>
      {counts.map((n, i) => (
        <span key={i} className={i === mine ? 'histo-col is-mine' : 'histo-col'}>
          <span className="histo-bar" style={{ height: `${Math.max(8, (n / peak) * 100 * grow)}%` }} />
          <span className="histo-dot" />
        </span>
      ))}
    </span>
  );
};

const SpeakerIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
    {on ? (
      <>
        <path d="M15.2 9.2a4 4 0 0 1 0 5.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <path d="M17.8 6.6a7.6 7.6 0 0 1 0 10.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </>
    ) : (
      <path d="M15.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    )}
  </svg>
);

export const SoundToggle = () => {
  const [on, setOn] = useState(soundOn());
  return (
    <button
      type="button"
      className="sound"
      aria-pressed={on}
      aria-label={on ? 'Sound is on. Turn it off' : 'Sound is off. Turn it on'}
      onClick={() => {
        setSound(!on);
        setOn(!on);
      }}
    >
      <SpeakerIcon on={on} />
    </button>
  );
};

export const Header = ({ line, final = false }: { line: LineView; final?: boolean }) => (
  <header className="bar">
    <span className="badge">
      Crowd Line <b>#{line.number}</b>
    </span>
    <span className="bar-date">
      {formatDay(line.day)}
      {final ? ' · Final' : ''}
    </span>
    <SoundToggle />
  </header>
);

export const Spinner = ({ label }: { label: string }) => (
  <div className="loading" role="status">
    <span className="loading-ruler" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} style={{ animationDelay: `${i * 90}ms` }} />
      ))}
    </span>
    <span className="sr-only">{label}</span>
  </div>
);
