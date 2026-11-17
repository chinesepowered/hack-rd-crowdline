// The contract between the web views and the server. Each guard doubles as
// the type (via Infer) so the client validates every response it reads.

import {
  arrayOf,
  bool,
  type Guard,
  type Infer,
  isRecord,
  literal,
  nullable,
  num,
  object,
  oneOf,
  str,
} from './schema';

const pair =
  <T>(inner: Guard<T>): Guard<[T, T]> =>
  (v): v is [T, T] =>
    Array.isArray(v) && v.length === 2 && v.every((x) => inner(x));

export const isItem = object({ label: str, icon: str });

export const isLineView = object({
  number: num,
  day: str,
  postId: str,
  question: str,
  ends: pair(str),
  items: arrayOf(isItem),
  author: nullable(str),
  status: oneOf('open', 'closed'),
});
export type LineView = Infer<typeof isLineView>;

export const isCrowdView = object({
  voters: num,
  order: arrayOf(num),
  /** dist[item][position] = votes. */
  dist: arrayOf(arrayOf(num)),
  divisive: nullable(num),
  /** For the divisive item: share of voters with it in the top two / bottom two. */
  split: nullable(object({ top: num, bottom: num })),
});
export type CrowdView = Infer<typeof isCrowdView>;

export const isHotTakeView = object({ item: num, mine: num, crowd: num });

export const isResultView = object({
  sync: num,
  pairsMatched: num,
  win: bool,
  early: bool,
  crowdSize: num,
  percentile: nullable(num),
  hotTake: nullable(isHotTakeView),
  /** The crowd you were scored against: everyone except you. */
  crowd: isCrowdView,
});
export type ResultView = Infer<typeof isResultView>;

export const isMeView = object({
  loggedIn: bool,
  username: nullable(str),
  streak: num,
  best: num,
  played: num,
  subscribed: bool,
  /** True when this player proposed the prompt running on this line. */
  isAuthor: bool,
  pendingProposals: arrayOf(object({ id: str, question: str })),
});
export type MeView = Infer<typeof isMeView>;

export const isTodayLink = object({ number: num, postId: str, url: str });
export type TodayLink = Infer<typeof isTodayLink>;

export const isVerdictView = object({
  line: isLineView,
  /** Final crowd, every voter. */
  crowd: isCrowdView,
  /** Your final sync against everyone else, if you played that day. */
  mine: nullable(object({ order: arrayOf(num), result: nullable(isResultView) })),
});
export type VerdictView = Infer<typeof isVerdictView>;

export const isStateResponse = object({
  type: literal('state'),
  line: isLineView,
  /** The line that is open today, when the viewer is on an older post. */
  today: nullable(isTodayLink),
  me: isMeView,
  players: num,
  vote: nullable(arrayOf(num)),
  /** Your score; null before voting and while nobody else has played. */
  result: nullable(isResultView),
  /** Final crowd for a closed line. Never sent for an open line. */
  final: nullable(isCrowdView),
  /** Yesterday's verdict, shown when today's post opens. */
  verdict: nullable(isVerdictView),
  shareLine: nullable(str),
  nextLineAt: str,
});
export type StateResponse = Infer<typeof isStateResponse>;

export const isInlineResponse = object({
  type: literal('inline'),
  line: isLineView,
  players: num,
  loggedIn: bool,
  voted: bool,
  sync: nullable(num),
  /** Crowd's current number one, only after you voted or once closed. */
  crowdTop: nullable(num),
  today: nullable(isTodayLink),
  verdict: nullable(
    object({ number: num, question: str, winner: isItem, voters: num })
  ),
});
export type InlineResponse = Infer<typeof isInlineResponse>;

export const isPreviewResponse = object({
  type: literal('preview'),
  players: num,
  result: nullable(isResultView),
});
export type PreviewResponse = Infer<typeof isPreviewResponse>;

export const isOkResponse = object({ type: literal('ok'), message: str });
export type OkResponse = Infer<typeof isOkResponse>;

export const ERROR_CODES = [
  'logged_out',
  'already_voted',
  'closed',
  'bad_request',
  'not_found',
  'invalid',
  'rate_limited',
  'failed',
] as const;

export const isErrorResponse = object({
  type: literal('error'),
  code: oneOf(...ERROR_CODES),
  message: str,
});
export type ErrorResponse = Infer<typeof isErrorResponse>;
export type ErrorCode = ErrorResponse['code'];

// Request bodies (validated on the server).

export const isVoteRequest = object({ order: arrayOf(num) });
export const isCommentRequest = object({ text: str });
export const isProposeRequest = object({ question: str, items: arrayOf(str) });
export const isWithdrawRequest = object({ id: str });

/** Post data stored on every daily post so the feed view can paint instantly. */
export const isLinePostData = object({
  kind: literal('crowd-line'),
  number: num,
  day: str,
  question: str,
  ends: pair(str),
  items: arrayOf(isItem),
  author: nullable(str),
});
export type LinePostData = Infer<typeof isLinePostData>;

export { isRecord };
