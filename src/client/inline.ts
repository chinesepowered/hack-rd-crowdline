// The feed (inline) view. Plain TypeScript, no framework, so it paints fast:
// the question and items come from the post's data immediately, and the
// small /api/inline call fills in the crowd numbers.

import './styles/inline.css';
import { context, requestExpandedMode } from '@devvit/web/client';
import { isLinePostData, type InlineResponse, type LineView } from '../shared/api';
import { formatDay } from '../shared/dates';
import type { Item } from '../shared/text';
import { monogram, players } from '../shared/text';
import { api } from './lib/api';
import { applyAccent } from './lib/theme';

type Child = Node | string | null | false;

const el = (tag: string, className: string, ...children: Child[]): HTMLElement => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const child of children) {
    if (child === null || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
};

const iconFor = (item: Item): HTMLElement =>
  item.icon ? el('span', 'icon', item.icon) : el('span', 'monogram', monogram(item.label));

const chip = (item: Item): HTMLElement => el('li', 'chip', iconFor(item), el('span', 'chip-label', item.label));

const root = document.getElementById('root');

type View = {
  line: Pick<LineView, 'number' | 'day' | 'question' | 'items' | 'status' | 'author'>;
  data: InlineResponse | null;
  error: string | null;
};

const openGame = (event: MouseEvent, lineNumber: number) => {
  requestExpandedMode(event, 'game', { title: `Crowd Line #${lineNumber}` });
};

const render = ({ line, data, error }: View): void => {
  if (!root) return;
  applyAccent(line.number);
  const closed = (data?.line.status ?? line.status) === 'closed';
  const head = el(
    'header',
    'feed-top',
    el('span', 'badge', 'Crowd Line', el('b', '', `#${line.number}`)),
    el('span', 'feed-date', closed ? `${formatDay(line.day)} · Final` : formatDay(line.day))
  );
  const question = el('h1', 'feed-q', line.question);
  const credit = line.author ? el('p', 'feed-credit', `Prompt by u/${line.author}`) : null;

  let body: HTMLElement;
  let count: string;
  let label = 'Rank them';

  if (closed && data) {
    const top = data.crowdTop === null ? null : line.items[data.crowdTop];
    body = el(
      'div',
      'feed-result',
      top
        ? el('p', 'feed-top-item', el('span', 'eyebrow', "The crowd's #1"), el('span', 'top-item', iconFor(top), ' ', top.label))
        : el('p', 'feed-sub', 'Nobody ranked this one.'),
      data.voted && data.sync !== null ? el('p', 'feed-sub', `You finished ${data.sync}% in sync.`) : null
    );
    count = players(data.players) + ' ranked it';
    label = 'See the verdict';
  } else if (data && data.voted && data.sync !== null) {
    const top = data.crowdTop === null ? null : line.items[data.crowdTop];
    body = el(
      'div',
      'feed-result',
      el('div', 'sync', el('span', 'sync-num', `${data.sync}%`), el('span', 'sync-label', 'in sync with the crowd')),
      top
        ? el('p', 'feed-top-item', el('span', 'eyebrow', "Crowd's #1 right now"), el('span', 'top-item', iconFor(top), ' ', top.label))
        : null
    );
    count = players(data.players) + ' so far';
    label = 'See your card';
  } else if (data && data.voted) {
    body = el(
      'div',
      'feed-result',
      el('p', 'set-line', 'You set the line.'),
      el('p', 'feed-sub', 'You were first today. Your Crowd Sync appears once others play, so check back later.')
    );
    count = data.players === 1 ? 'Waiting for the crowd' : players(data.players) + ' so far';
    label = 'See your line';
  } else {
    body = el(
      'div',
      'feed-play',
      el('ul', 'chips', ...line.items.map(chip)),
      el('p', 'feed-rule', 'No right answers. You score by thinking like the crowd.')
    );
    if (data) count = data.players === 0 ? 'Be the first to set the line' : players(data.players) + ' so far';
    else count = error ? '' : ' ';
  }

  const button = el('button', 'go', label, el('span', 'go-arrow', '→'));
  button.setAttribute('type', 'button');
  button.addEventListener('click', (event) => openGame(event, line.number));

  const note = data?.verdict
    ? el(
        'p',
        'feed-note',
        `Yesterday: ${data.verdict.winner.icon ? `${data.verdict.winner.icon} ` : ''}${data.verdict.winner.label} topped #${data.verdict.number} · ${players(data.verdict.voters)}`
      )
    : null;

  const foot = el(
    'div',
    'feed-bottom',
    error ? el('p', 'feed-count feed-error', error) : el('p', 'feed-count', count),
    button,
    note
  );

  root.replaceChildren(el('main', 'feed', head, question, credit, body, foot, el('div', 'ruler-edge')));
};

const fromPostData = (): View['line'] | null => {
  const data = context.postData;
  if (!isLinePostData(data)) return null;
  return {
    number: data.number,
    day: data.day,
    question: data.question,
    items: data.items,
    status: 'open',
    author: data.author,
  };
};

let current: View['line'] | null = fromPostData();

const refresh = async (): Promise<void> => {
  const result = await api.inline();
  if (result.ok) {
    current = result.data.line;
    render({ line: result.data.line, data: result.data, error: null });
  } else if (current) {
    render({ line: current, data: null, error: result.error.message });
  } else if (root) {
    root.replaceChildren(el('main', 'feed feed-empty', el('p', 'feed-sub', result.error.message)));
  }
};

if (current) render({ line: current, data: null, error: null });
void refresh();

// Coming back from the expanded game: show the fresh score.
window.addEventListener('focus', () => void refresh());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void refresh();
});
