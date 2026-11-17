// The one end screen: a result card with a meaningful next step (comment,
// share, join the community, come back tomorrow, propose a line).

import { context } from '@devvit/web/client';
import { useEffect, useState } from 'react';
import type { LineView, MeView, ResultView } from '../../shared/api';
import { formatCountdown, formatDay, ordinalShort } from '../../shared/dates';
import { PAIR_COUNT } from '../../shared/scoring';
import { logIn, postComment, proposePrompt, share, subscribe, withdrawPrompt } from './actions';
import { ItemIcon } from './parts';

const useCountdown = (targetIso: string): string => {
  const target = Date.parse(targetIso);
  const [left, setLeft] = useState(() => target - Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setLeft(target - Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [target]);
  return formatCountdown(left);
};

/**
 * Where today's score sits among the other players. The upper half reads
 * "Top 10%"; the lower half reads "Boldest 20%" (few players strayed further
 * from the crowd), which is just as true and fits a game about hot takes.
 */
const percentileText = (percentile: number | null): string => {
  if (percentile === null) return 'First of the day';
  if (percentile >= 50) return `Top ${Math.max(1, 100 - percentile)}%`;
  return `Boldest ${Math.max(1, percentile)}%`;
};

export type ResultCardProps = {
  line: LineView;
  me: MeView;
  mine: number[];
  result: ResultView | null;
  playersSoFar: number;
  shareLine: string | null;
  nextLineAt: string;
  counted: boolean;
  isToday: boolean;
  onSeeLine: (() => void) | null;
  onChanged: () => void;
};

export const ResultCard = ({
  line,
  me,
  mine,
  result,
  playersSoFar,
  shareLine,
  nextLineAt,
  counted,
  isToday,
  onSeeLine,
  onChanged,
}: ResultCardProps) => {
  const countdown = useCountdown(nextLineAt);
  const [subscribed, setSubscribed] = useState(me.subscribed);
  const [commented, setCommented] = useState(false);
  const hot = result?.hotTake ?? null;
  const subreddit = context.subredditName ?? 'CrowdLine';
  const setTheLine = counted && result === null;

  return (
    <section className="result" aria-labelledby="card-title">
      <article className="ticket">
        <header className="ticket-head">
          <span>
            Crowd Line #{line.number} · {formatDay(line.day)}
          </span>
          {me.username ? (
            <span className="player">
              <span className="avatar" aria-hidden="true">
                {context.snoovatar ? <img src={context.snoovatar} alt="" /> : me.username.charAt(0).toUpperCase()}
              </span>
              <span className="player-name">u/{me.username}</span>
            </span>
          ) : null}
        </header>
        <div className="ticket-body">
          <h1 id="card-title" className="ticket-q">
            {line.question}
          </h1>

          {setTheLine ? (
            <div className="ticket-score">
              <p className="set-line">You set the line.</p>
              <p className="ticket-note">You were first today. Your Crowd Sync appears here once others play.</p>
            </div>
          ) : result ? (
            <div className="ticket-score">
              <p className="ticket-num">
                {result.sync}
                <span>%</span>
              </p>
              <p className="ticket-num-label">
                in sync
                <span>
                  {result.pairsMatched} of {PAIR_COUNT} pairs
                </span>
              </p>
            </div>
          ) : null}

          {result || setTheLine ? (
            <dl className="stats">
              <div>
                <dt>Today</dt>
                <dd>{result ? percentileText(result.percentile) : 'First in'}</dd>
              </div>
              <div>
                <dt>Streak</dt>
                <dd>{counted ? `${me.streak} ${me.streak === 1 ? 'day' : 'days'}` : 'Log in'}</dd>
              </div>
              <div>
                <dt>Players</dt>
                <dd>{playersSoFar}</dd>
              </div>
            </dl>
          ) : null}

          {hot ? (
            <p className="ticket-take">
              <span aria-hidden="true">🔥</span> Hottest take: <b>{line.items[hot.item]?.label}</b> {ordinalShort(hot.mine)}{' '}
              (crowd: {ordinalShort(hot.crowd)})
            </p>
          ) : result ? (
            <p className="ticket-take">
              <span aria-hidden="true">🤝</span> No hot takes: you matched the crowd.
            </p>
          ) : (
            <ol className="mini-order" aria-label="Your order">
              {mine.map((item, i) => {
                const it = line.items[item];
                return it ? (
                  <li key={item}>
                    <span className="mini-num">{i + 1}</span>
                    <ItemIcon item={it} />
                    <span className="sr-only">{it.label}</span>
                  </li>
                ) : null;
              })}
            </ol>
          )}

          {me.isAuthor ? <p className="maker">Prompt maker: you wrote today's line</p> : null}
          {!me.isAuthor && line.author ? <p className="credit">Prompt by u/{line.author}</p> : null}

          {counted && shareLine ? <p className="share-line">{shareLine}</p> : null}
        </div>
        <div className="ruler-edge" aria-hidden="true" />
      </article>

      {counted && shareLine ? (
        <div className="actions">
          <button
            type="button"
            className="go"
            disabled={commented}
            onClick={() =>
              void postComment(shareLine).then((ok) => {
                if (ok) setCommented(true);
              })
            }
          >
            {commented ? 'Posted to the thread' : 'Post it as a comment'}
          </button>
          <div className="action-row">
            <button type="button" className="ghost" onClick={() => void share(shareLine)}>
              Share
            </button>
            {onSeeLine ? (
              <button type="button" className="ghost" onClick={onSeeLine}>
                See the line
              </button>
            ) : null}
          </div>
        </div>
      ) : !counted ? (
        <div className="actions">
          <p className="login-pitch">
            <b>Your vote did not count.</b> Log in to count your vote and keep a streak. We will keep this ranking for you.
          </p>
          <button type="button" className="go" onClick={logIn}>
            Log in to count it
          </button>
          {onSeeLine ? (
            <div className="action-row">
              <button type="button" className="ghost" onClick={onSeeLine}>
                See the line
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {counted && !subscribed ? (
        <div className="join">
          <p>
            <b>Get tomorrow's line in your feed.</b>
          </p>
          <button
            type="button"
            className="ghost ghost-strong"
            onClick={() =>
              void subscribe().then((ok) => {
                if (ok) setSubscribed(true);
              })
            }
          >
            Join r/{subreddit}
          </button>
        </div>
      ) : null}

      <footer className="result-foot">
        {isToday ? (
          <p className="countdown">
            Next line in <b>{countdown}</b>
          </p>
        ) : null}
        {counted ? (
          <p className="propose">
            Got a better question?{' '}
            <button type="button" className="text-link" onClick={() => void proposePrompt().then((ok) => ok && onChanged())}>
              Propose a line
            </button>
          </p>
        ) : null}
        {me.pendingProposals.map((p) => (
          <p key={p.id} className="pending">
            Waiting for the mods: "{p.question}"{' '}
            <button type="button" className="text-link" onClick={() => void withdrawPrompt(p.id, p.question).then((ok) => ok && onChanged())}>
              Withdraw
            </button>
          </p>
        ))}
      </footer>
    </section>
  );
};
