// The expanded game view: loads the post's state and moves between the
// screens. One focused flow: (yesterday's verdict) -> rank -> reveal -> card.

import { context, showToast } from '@devvit/web/client';
import { useCallback, useEffect, useState } from 'react';
import type { ResultView, StateResponse } from '../../shared/api';
import { isOrder } from '../../shared/scoring';
import { arrayOf, num, parseJson } from '../../shared/schema';
import { api } from '../lib/api';
import { journeyEnd, journeyReady, journeyStart } from '../lib/journeys';
import { seededOrder } from '../lib/shuffle';
import { playLock } from '../lib/sound';
import { load, save } from '../lib/storage';
import { applyAccent } from '../lib/theme';
import { Header, Spinner } from './parts';
import { Ranking } from './Ranking';
import { ResultCard } from './ResultCard';
import { Reveal } from './Reveal';
import { Verdict } from './Verdict';

type Screen = 'loading' | 'error' | 'verdict' | 'rank' | 'reveal' | 'card' | 'archive';
type Preview = { order: number[]; result: ResultView | null; players: number };

const pendingKey = (postId: string) => `pending:${postId}`;

const savedOrder = (postId: string): number[] | null => {
  const order = parseJson(load(pendingKey(postId)), arrayOf(num));
  return order && isOrder(order) ? order : null;
};

const revealedKey = (state: StateResponse) => `revealed:${state.line.postId}`;

const firstScreen = (state: StateResponse): Screen => {
  if (state.line.status === 'closed') return 'archive';
  // A first player coming back to a score that now exists gets the reveal once.
  if (state.vote && state.result && load(revealedKey(state)) !== '1') return 'reveal';
  if (state.vote) return 'card';
  if (state.verdict && load('verdict-seen') !== String(state.line.number)) return 'verdict';
  return 'rank';
};

export const App = () => {
  const [state, setState] = useState<StateResponse | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [error, setError] = useState('');
  const [locking, setLocking] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [replay, setReplay] = useState({ animate: true, report: false });

  const refresh = useCallback(async (pickScreen: boolean) => {
    const result = await api.state();
    if (!result.ok) {
      setError(result.error.message);
      setScreen('error');
      return;
    }
    applyAccent(result.data.line.number);
    setState(result.data);
    if (pickScreen) {
      const next = firstScreen(result.data);
      if (next === 'reveal') save(revealedKey(result.data), '1');
      setScreen(next);
    }
    journeyReady();
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => void refresh(true), 0);
    return () => window.clearTimeout(first);
  }, [refresh]);

  if (screen === 'loading' || (!state && screen !== 'error')) {
    return (
      <div className="app">
        <main className="stage">
          <Spinner label="Loading today's line" />
        </main>
      </div>
    );
  }

  if (screen === 'error' || !state) {
    return (
      <div className="app">
        <main className="stage stage-center">
          <p className="error-text">{error || 'Something went wrong.'}</p>
          <button type="button" className="go" onClick={() => void refresh(true)}>
            Try again
          </button>
        </main>
      </div>
    );
  }

  const postId = state.line.postId || context.postId || '';
  const loggedIn = state.me.loggedIn;
  const restoredOrder = loggedIn && !state.vote ? savedOrder(postId) : null;
  const startOrder =
    state.vote ?? restoredOrder ?? seededOrder(`${postId}:${state.me.username ?? context.loid ?? 'guest'}`);

  const lockIn = async (order: number[]) => {
    setLocking(true);
    playLock();
    journeyStart();
    if (!loggedIn) {
      const result = await api.preview(order);
      setLocking(false);
      if (!result.ok) {
        showToast(result.error.message);
        return;
      }
      save(pendingKey(postId), JSON.stringify(order));
      setPreview({ order, result: result.data.result, players: result.data.players });
      setReplay({ animate: true, report: true });
      if (result.data.result) setScreen('reveal');
      else {
        journeyEnd(null, false);
        setScreen('card');
      }
      return;
    }
    const result = await api.vote(order);
    setLocking(false);
    if (!result.ok) {
      showToast(result.error.message);
      if (result.error.code === 'closed') await refresh(true);
      return;
    }
    save(pendingKey(postId), null);
    if (result.data.result) save(revealedKey(result.data), '1');
    setState(result.data);
    setReplay({ animate: true, report: true });
    if (result.data.result) setScreen('reveal');
    else {
      journeyEnd(null, false); // first player: their score comes later
      setScreen('card');
    }
  };

  const closed = state.line.status === 'closed';
  const mine = preview?.order ?? state.vote ?? startOrder;
  const result = preview ? preview.result : state.result;
  const counted = !preview;
  const seeLine = result
    ? () => {
        setReplay({ animate: true, report: false });
        setScreen('reveal');
      }
    : null;

  return (
    <div className="app">
      <Header line={state.line} final={closed} />
      <main className={`stage stage-${screen}`}>
        {screen === 'verdict' && state.verdict ? (
          <Verdict
            line={state.verdict.line}
            crowd={state.verdict.crowd}
            mine={state.verdict.mine}
            mode="yesterday"
            today={null}
            onContinue={() => {
              save('verdict-seen', String(state.line.number));
              setScreen('rank');
            }}
          />
        ) : null}

        {screen === 'archive' && state.final ? (
          <Verdict
            line={state.line}
            crowd={state.final}
            mine={state.vote ? { order: state.vote, result: state.result } : null}
            mode="archive"
            today={state.today}
            onContinue={null}
          />
        ) : null}

        {screen === 'rank' ? (
          <Ranking
            line={state.line}
            initialOrder={startOrder}
            playersSoFar={state.players}
            loggedIn={loggedIn}
            restored={restoredOrder !== null}
            locking={locking}
            onLock={(order) => void lockIn(order)}
          />
        ) : null}

        {screen === 'reveal' && result ? (
          <Reveal
            key={`${replay.animate}-${replay.report}`}
            line={state.line}
            mine={mine}
            result={result}
            animate={replay.animate}
            report={replay.report}
            counted={counted}
            onNext={() => setScreen('card')}
          />
        ) : null}

        {screen === 'card' ? (
          <ResultCard
            line={state.line}
            me={state.me}
            mine={mine}
            result={result}
            playersSoFar={preview ? preview.players : state.players}
            shareLine={state.shareLine}
            nextLineAt={state.nextLineAt}
            counted={counted}
            isToday={!closed}
            onSeeLine={seeLine}
            onChanged={() => void refresh(false)}
          />
        ) : null}
      </main>
    </div>
  );
};
