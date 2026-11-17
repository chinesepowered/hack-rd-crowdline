// A finished line: yesterday's verdict when today's post opens, or the
// final results on an older post. It stands on its own: the final order,
// how split the crowd was, how many played, and how you did.

import { navigateTo } from '@devvit/web/client';
import type { CrowdView, LineView, ResultView, TodayLink } from '../../shared/api';
import { formatDay } from '../../shared/dates';
import { players } from '../../shared/text';
import { Histogram, ItemIcon } from './parts';

export type VerdictProps = {
  line: LineView;
  crowd: CrowdView;
  mine: { order: number[]; result: ResultView | null } | null;
  mode: 'yesterday' | 'archive';
  today: TodayLink | null;
  onContinue: (() => void) | null;
};

const pct = (share: number) => `${Math.round(share * 100)}%`;

export const Verdict = ({ line, crowd, mine, mode, today, onContinue }: VerdictProps) => {
  const divisive = crowd.divisive === null ? null : line.items[crowd.divisive];
  return (
    <section className="verdict" aria-labelledby="verdict-title">
      <p className="eyebrow verdict-eyebrow">
        {mode === 'yesterday' ? "Yesterday's verdict" : 'The final verdict'} · #{line.number} · {formatDay(line.day)}
      </p>
      <h1 id="verdict-title" className="question question-mid">
        {line.question}
      </h1>

      {crowd.voters === 0 ? (
        <p className="verdict-empty">Nobody ranked this one, so there is no verdict.</p>
      ) : (
        <ol className="final-list" aria-label="The crowd's final order">
          {crowd.order.map((item, position) => {
            const it = line.items[item];
            if (!it) return null;
            return (
              <li key={item} className={position === 0 ? 'final-row is-first' : 'final-row'}>
                <span className="final-num">{position + 1}</span>
                <ItemIcon item={it} />
                <span className="final-name">{it.label}</span>
                <Histogram counts={crowd.dist[item] ?? []} mine={mine ? mine.order.indexOf(item) : null} />
              </li>
            );
          })}
        </ol>
      )}

      <dl className="verdict-stats">
        <div className={mine ? undefined : 'verdict-wide'}>
          <dt>Played</dt>
          <dd>{players(crowd.voters)}</dd>
        </div>
        {mine ? (
          <div>
            <dt>You</dt>
            <dd>{mine.result ? `${mine.result.sync}% in sync` : 'You set the line'}</dd>
          </div>
        ) : null}
        {divisive && crowd.split ? (
          <div className="verdict-wide">
            <dt>Most divisive</dt>
            <dd>
              <ItemIcon item={divisive} /> {divisive.label}
              <span className="split-note">
                {pct(crowd.split.top)} put it top two, {pct(crowd.split.bottom)} bottom two
              </span>
            </dd>
          </div>
        ) : null}
      </dl>

      {onContinue ? (
        <button type="button" className="go" onClick={onContinue}>
          Rank today's line
        </button>
      ) : today ? (
        <button type="button" className="go" onClick={() => navigateTo(today.url)}>
          Play today's line (#{today.number})
        </button>
      ) : null}
    </section>
  );
};
