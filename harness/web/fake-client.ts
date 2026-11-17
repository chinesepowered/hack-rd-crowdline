// Stand-in for `@devvit/web/client` inside the harness. The app's web views
// import it in place of the real module. Context comes from the iframe URL
// the shell builds; effects (toasts, forms, navigation, expanded mode) are
// posted to the shell, which draws them the way the Reddit app would.

import { BRIDGE, type FormSpec, isShellMessage, type ViewMessage } from './bridge';
import { isRecord } from '../../src/shared/schema';

const params = new URLSearchParams(window.location.search);
const user = params.get('user') ?? '';
const postId = params.get('postId') ?? '';
const mode = params.get('mode') === 'expanded' ? 'expanded' : 'inline';

// Reddit picks light or dark for the web view; the harness lets the shell
// force one so both themes can be checked (the app follows the media query).
const theme = params.get('theme');
if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme;

// The shell shares its fake clock so countdowns match the harness day.
const offsetMs = Number(params.get('offset') ?? 0) || 0;
if (offsetMs !== 0) {
  const RealDate = Date;
  class HarnessDate extends RealDate {
    constructor(...args: [] | [string | number | Date]) {
      if (args.length === 0) super(RealDate.now() + offsetMs);
      else super(args[0]);
    }

    static override now(): number {
      return RealDate.now() + offsetMs;
    }
  }
  Reflect.set(window, 'Date', HarnessDate);
}

const parsePostData = (): Record<string, unknown> | undefined => {
  try {
    const value: unknown = JSON.parse(params.get('postData') ?? 'null');
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
};

export const context = {
  postId: postId || undefined,
  userId: user ? `t2_${user}` : undefined,
  username: user || undefined,
  subredditName: 'CrowdLine',
  subredditId: 't5_harness',
  appName: 'crowd-line',
  appSlug: 'crowd-line',
  appVersion: '0.0.0-harness',
  postData: parsePostData(),
  snoovatar: undefined,
  commentId: undefined,
  loid: undefined,
  client: undefined,
  postAuthorId: 't2_crowd-line',
};

// Devvit attaches the user and post to every /api call; the harness uses headers.
const realFetch = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const path = new URL(url, window.location.href).pathname;
  if (!path.startsWith('/api/')) return realFetch(input, init);
  const headers = new Headers(init?.headers);
  headers.set('x-harness-user', user);
  headers.set('x-harness-post', postId);
  return realFetch(input, { ...init, headers });
};

const send = (message: ViewMessage): void => {
  window.parent.postMessage({ source: BRIDGE, ...message }, '*');
};

export const showToast = (toast: string | { text: string; appearance?: 'neutral' | 'success' }): void => {
  send({
    type: 'toast',
    toast: typeof toast === 'string' ? { text: toast, appearance: 'neutral' } : { text: toast.text, appearance: toast.appearance ?? 'neutral' },
  });
};

let formSeq = 0;

type FormResult = { action: 'CANCELED' } | { action: 'SUBMITTED'; values: Record<string, unknown> };

// Mirrors @devvit/client 0.15.4: showForm takes the form itself (initial
// values go in each field's defaultValue) and resolves to { action, values }.
export const showForm = (form: FormSpec): Promise<FormResult> =>
  new Promise((resolve) => {
    if (!Array.isArray(form.fields)) throw new Error('showForm needs a form with fields');
    const id = `form-${++formSeq}`;
    const listener = (event: MessageEvent) => {
      if (!isShellMessage(event.data) || event.data.id !== id) return;
      window.removeEventListener('message', listener);
      resolve(event.data.values ? { action: 'SUBMITTED', values: event.data.values } : { action: 'CANCELED' });
    };
    window.addEventListener('message', listener);
    send({ type: 'form', id, form, data: {} });
  });

export const navigateTo = (target: string | { url: string }): void => {
  send({ type: 'navigate', url: typeof target === 'string' ? target : target.url });
};

export const navigateToPost = (id: string): void => {
  send({ type: 'navigate', url: `post:${id}` });
};

export const requestExpandedMode = (event: MouseEvent, entry: string, options?: { title?: string }): void => {
  if (!event.isTrusted) throw new Error('requestExpandedMode needs a trusted click');
  send({ type: 'expand', entry, title: options?.title ?? '' });
};

export const exitExpandedMode = (_event: MouseEvent): void => {
  send({ type: 'collapse' });
};

export const getWebViewMode = (): 'inline' | 'expanded' => mode;

export const showLoginPrompt = (): void => {
  send({ type: 'login' });
};

export const showShareSheet = async (opts: { text?: string; title?: string }): Promise<void> => {
  send({ type: 'share', text: opts.text ?? '', title: opts.title ?? '' });
};

export const getShareData = (): string | undefined => undefined;

export const canRunAsUser = async (): Promise<boolean> => true;
