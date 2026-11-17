// The harness shell: plays the part of the Reddit app around Crowd Line's
// web views. It hosts the inline (feed) view in a post, opens the expanded
// view, draws toasts, forms and the login prompt the fake client asks for,
// lists the comments the app posted, and drives the fake platform.

import './shell.css';
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BRIDGE,
  type FormFieldSpec,
  type FormSpec,
  isViewMessage,
  type ToastSpec,
} from './bridge';
import { isRecord } from '../../src/shared/schema';

type Post = {
  id: string;
  title: string;
  permalink: string;
  postData: unknown;
  createdAt: number;
};
type Comment = {
  id: string;
  postId: string;
  parentId: string;
  body: string;
  authorName: string;
  stickied: boolean;
  createdAt: number;
};
type Journey = { type: string; journeyId: string; detail: string; at: number };
type HarnessState = {
  now: string;
  offsetMs: number;
  posts: Post[];
  comments: Comment[];
  flair: Record<string, string>;
  subscribers: string[];
  journeys: Journey[];
};
type MenuItem = { label: string; endpoint: string; forUserType: string };
type AppConfig = {
  menu: MenuItem[];
  forms: Record<string, string>;
  entries: Record<string, string>;
};

const text = (v: unknown, fallback = ''): string =>
  typeof v === 'string' ? v : fallback;
const number = (v: unknown): number => (typeof v === 'number' ? v : 0);
const list = <T,>(
  v: unknown,
  parse: (item: Record<string, unknown>) => T
): T[] => (Array.isArray(v) ? v.filter(isRecord).map(parse) : []);

const parseState = (raw: unknown): HarnessState | null => {
  if (!isRecord(raw)) return null;
  const flair: Record<string, string> = {};
  if (isRecord(raw.flair))
    for (const [k, v] of Object.entries(raw.flair)) flair[k] = text(v);
  return {
    now: text(raw.now),
    offsetMs: number(raw.offsetMs),
    posts: list(raw.posts, (p) => ({
      id: text(p.id),
      title: text(p.title),
      permalink: text(p.permalink),
      postData: p.postData,
      createdAt: number(p.createdAt),
    })),
    comments: list(raw.comments, (c) => ({
      id: text(c.id),
      postId: text(c.postId),
      parentId: text(c.parentId),
      body: text(c.body),
      authorName: text(c.authorName),
      stickied: c.stickied === true,
      createdAt: number(c.createdAt),
    })),
    flair,
    subscribers: Array.isArray(raw.subscribers)
      ? raw.subscribers.map((s) => text(s))
      : [],
    journeys: list(raw.journeys, (j) => ({
      type: text(j.type),
      journeyId: text(j.journeyId),
      detail: JSON.stringify(j.detail ?? {}),
      at: number(j.at),
    })),
  };
};

const parseConfig = (raw: unknown): AppConfig => {
  const c = isRecord(raw) ? raw : {};
  const menu = isRecord(c.menu) ? c.menu : {};
  const forms: Record<string, string> = {};
  if (isRecord(c.forms))
    for (const [k, v] of Object.entries(c.forms)) forms[k] = text(v);
  const entries: Record<string, string> = {};
  const post = isRecord(c.post) ? c.post : {};
  if (isRecord(post.entrypoints)) {
    for (const [k, v] of Object.entries(post.entrypoints)) {
      if (isRecord(v)) entries[k] = text(v.entry);
    }
  }
  return {
    menu: list(menu.items, (m) => ({
      label: text(m.label),
      endpoint: text(m.endpoint),
      forUserType: text(m.forUserType, 'moderator'),
    })),
    forms,
    entries,
  };
};

const fieldSpec = (raw: Record<string, unknown>): FormFieldSpec => ({
  type: text(raw.type, 'string'),
  name: text(raw.name),
  label: text(raw.label),
  helpText: text(raw.helpText),
  placeholder: text(raw.placeholder),
  required: raw.required === true,
  defaultValue: raw.defaultValue,
  options: list(raw.options, (o) => ({
    label: text(o.label),
    value: text(o.value),
  })),
  fields: list(raw.fields, fieldSpec),
});

const parseForm = (raw: unknown): FormSpec => {
  const f = isRecord(raw) ? raw : {};
  return {
    title: text(f.title),
    description: text(f.description),
    acceptLabel: text(f.acceptLabel, 'Submit'),
    cancelLabel: text(f.cancelLabel, 'Cancel'),
    fields: list(f.fields, fieldSpec),
  };
};

const PLAYERS = ['alice', 'bob', 'carol', 'dan', 'erin', 'mod_mia'];

/** Comments are Reddit markdown; the shell only needs **bold**. */
const Markdown = ({ text: source }: { text: string }) => (
  <>
    {source.split('**').map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : <span key={i}>{part}</span>))}
  </>
);

const params = new URLSearchParams(window.location.search);
const cleanChrome = params.get('chrome') === 'clean';

const post = async (path: string, body: unknown = {}): Promise<unknown> => {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
};

const ago = (createdAt: number, now: string): string => {
  const minutes = Math.max(
    0,
    Math.round((Date.parse(now) - createdAt) / 60000)
  );
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
};

type OpenForm = {
  spec: FormSpec;
  data: Record<string, unknown>;
  done: (values: Record<string, unknown> | null) => void;
};

function FormDialog({ open }: { open: OpenForm }) {
  const initial = () => {
    const values: Record<string, unknown> = {};
    const visit = (fields: FormFieldSpec[]) => {
      for (const field of fields) {
        if (field.type === 'group' && field.fields) visit(field.fields);
        else if (field.name)
          values[field.name] =
            open.data[field.name] ??
            field.defaultValue ??
            (field.type === 'select'
              ? []
              : field.type === 'boolean'
                ? false
                : '');
      }
    };
    visit(open.spec.fields);
    return values;
  };
  const [values, setValues] = useState<Record<string, unknown>>(initial);
  const [error, setError] = useState('');
  const set = (name: string, value: unknown) =>
    setValues((v) => ({ ...v, [name]: value }));

  const renderField = (field: FormFieldSpec) => {
    if (field.type === 'group') {
      return (
        <fieldset key={field.label} className="h-group">
          <legend>{field.label}</legend>
          {(field.fields ?? []).map(renderField)}
        </fieldset>
      );
    }
    const name = field.name ?? '';
    const value = values[name];
    const id = `field-${name}`;
    return (
      <label key={name} className="h-field" htmlFor={id}>
        <span className="h-field-label">
          {field.label}
          {field.required ? ' *' : ''}
        </span>
        {field.type === 'select' ? (
          <select
            id={id}
            name={name}
            value={Array.isArray(value) ? text(value[0]) : ''}
            onChange={(e) => set(name, [e.target.value])}
          >
            {(field.options ?? []).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ) : field.type === 'paragraph' ? (
          <textarea
            id={id}
            name={name}
            rows={4}
            value={text(value)}
            onChange={(e) => set(name, e.target.value)}
          />
        ) : field.type === 'boolean' ? (
          <input
            id={id}
            name={name}
            type="checkbox"
            checked={value === true}
            onChange={(e) => set(name, e.target.checked)}
          />
        ) : (
          <input
            id={id}
            name={name}
            type={field.type === 'number' ? 'number' : 'text'}
            placeholder={field.placeholder}
            value={text(value, typeof value === 'number' ? String(value) : '')}
            onChange={(e) =>
              set(
                name,
                field.type === 'number'
                  ? Number(e.target.value)
                  : e.target.value
              )
            }
          />
        )}
        {field.helpText ? (
          <span className="h-help">{field.helpText}</span>
        ) : null}
      </label>
    );
  };

  const submit = () => {
    const missing: string[] = [];
    const check = (fields: FormFieldSpec[]) => {
      for (const field of fields) {
        if (field.type === 'group') check(field.fields ?? []);
        else if (field.required && field.name) {
          const v = values[field.name];
          if (
            v === '' ||
            v === undefined ||
            (Array.isArray(v) && v.length === 0)
          )
            missing.push(field.label ?? field.name);
        }
      }
    };
    check(open.spec.fields);
    if (missing.length > 0) {
      setError(`Required: ${missing.join(', ')}`);
      return;
    }
    open.done(values);
  };

  return (
    <div className="h-scrim" role="presentation">
      <div
        className="h-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={open.spec.title || 'Form'}
      >
        {open.spec.title ? <h2>{open.spec.title}</h2> : null}
        {open.spec.description ? (
          <p className="h-desc">{open.spec.description}</p>
        ) : null}
        <div className="h-fields">{open.spec.fields.map(renderField)}</div>
        {error ? <p className="h-error">{error}</p> : null}
        <div className="h-actions">
          <button
            type="button"
            className="h-btn"
            onClick={() => open.done(null)}
          >
            {open.spec.cancelLabel || 'Cancel'}
          </button>
          <button type="button" className="h-btn h-primary" onClick={submit}>
            {open.spec.acceptLabel || 'Submit'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Shell() {
  const [user, setUser] = useState(params.get('user') ?? 'alice');
  const [state, setState] = useState<HarnessState | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [selected, setSelected] = useState<string | null>(params.get('post'));
  const [expanded, setExpanded] = useState<{
    entry: string;
    title: string;
  } | null>(
    params.get('view') === 'expanded' ? { entry: 'game', title: '' } : null
  );
  const [toasts, setToasts] = useState<(ToastSpec & { id: number })[]>([]);
  const [form, setForm] = useState<OpenForm | null>(null);
  const [login, setLogin] = useState(false);
  const [share, setShare] = useState<{ text: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const toastId = useRef(0);

  const refresh = useCallback(async () => {
    const res = await fetch('/__harness/state');
    const next = parseState(await res.json());
    if (next) setState(next);
    return next;
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => {
      void refresh();
      void fetch('/devvit.json')
        .then((r) => r.json())
        .then((raw: unknown) => setConfig(parseConfig(raw)));
    }, 0);
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const posts = state ? [...state.posts].reverse() : [];
  const current = posts.find((p) => p.id === selected) ?? posts[0] ?? null;

  const toast = useCallback((spec: ToastSpec) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { ...spec, id }]);
    window.setTimeout(
      () => setToasts((t) => t.filter((x) => x.id !== id)),
      3200
    );
  }, []);

  const navigate = useCallback(
    (url: string) => {
      const target = url.startsWith('post:')
        ? state?.posts.find((p) => p.id === url.slice(5))
        : state?.posts.find((p) => url.includes(p.permalink));
      if (target) {
        setSelected(target.id);
        setExpanded(null);
        toast({ text: `Opened ${target.title}`, appearance: 'neutral' });
      } else {
        toast({ text: `Would open ${url}`, appearance: 'neutral' });
      }
    },
    [state, toast]
  );

  // Form submissions can answer with another form, so applyUi calls itself
  // through a ref (a callback cannot name itself before it is declared).
  const applyUiRef = useRef<(ui: unknown) => Promise<void>>(
    async () => undefined
  );

  const applyUi = async (ui: unknown): Promise<void> => {
    if (!isRecord(ui)) return;
    const t = ui.showToast;
    if (typeof t === 'string') toast({ text: t, appearance: 'neutral' });
    else if (isRecord(t))
      toast({
        text: text(t.text),
        appearance: t.appearance === 'success' ? 'success' : 'neutral',
      });
    if (typeof ui.navigateTo === 'string') navigate(ui.navigateTo);
    if (isRecord(ui.showForm)) {
      const name = text(ui.showForm.name);
      const spec = parseForm(ui.showForm.form);
      const data = isRecord(ui.showForm.data) ? ui.showForm.data : {};
      setForm({
        spec,
        data,
        done: (values) => {
          setForm(null);
          if (!values || !config) return;
          void post('/__harness/form', {
            endpoint: config.forms[name] ?? '',
            values,
            user,
            postId: current?.id,
          }).then((res) =>
            applyUiRef
              .current(isRecord(res) ? res.body : null)
              .then(() => refresh())
          );
        },
      });
    }
    await refresh();
  };

  useEffect(() => {
    applyUiRef.current = applyUi;
  });

  // Messages from the app's web views (sent by the fake @devvit/web/client).
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const message: unknown = event.data;
      if (!isViewMessage(message)) return;
      const source = event.source;
      switch (message.type) {
        case 'toast':
          toast(message.toast);
          void refresh();
          break;
        case 'form':
          setForm({
            spec: message.form,
            data: message.data,
            done: (values) => {
              setForm(null);
              source?.postMessage(
                { source: BRIDGE, type: 'form-result', id: message.id, values },
                { targetOrigin: '*' }
              );
            },
          });
          break;
        case 'navigate':
          navigate(message.url);
          break;
        case 'expand':
          setExpanded({ entry: message.entry, title: message.title });
          break;
        case 'collapse':
          setExpanded(null);
          setReloadKey((k) => k + 1);
          break;
        case 'login':
          setLogin(true);
          break;
        case 'share':
          setShare({ text: message.text });
          break;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [navigate, refresh, toast]);

  const closeExpanded = () => {
    setExpanded(null);
    setReloadKey((k) => k + 1);
    void refresh();
  };

  const frameUrl = (file: string, mode: 'inline' | 'expanded') => {
    const q = new URLSearchParams({
      user,
      postId: current?.id ?? '',
      mode,
      offset: String(state?.offsetMs ?? 0),
      postData: JSON.stringify(current?.postData ?? null),
    });
    const theme = params.get('theme');
    if (theme) q.set('theme', theme);
    return `/src/client/${file}?${q.toString()}`;
  };

  const action = async (path: string) => {
    const res = await post(path);
    const next = await refresh();
    if (path !== '/__harness/reset' && next?.posts.length)
      setSelected(next.posts[next.posts.length - 1]?.id ?? null);
    if (path === '/__harness/reset') setSelected(null);
    setReloadKey((k) => k + 1);
    return res;
  };

  const isMod = user.startsWith('mod_');
  const menu = (config?.menu ?? []).filter((m) =>
    m.forUserType === 'user' ? user !== '' : isMod
  );
  const thread = state?.comments.filter((c) => c.postId === current?.id) ?? [];
  const topLevel = thread
    .filter((c) => c.parentId === current?.id)
    .sort((a, b) => Number(b.stickied) - Number(a.stickied));
  const gameFile = config?.entries[expanded?.entry ?? 'game'] ?? 'game.html';

  return (
    <div className={`h-app${cleanChrome ? ' h-clean' : ''}`}>
      {!cleanChrome ? (
        <header className="h-bar">
          <strong className="h-brand">Crowd Line harness</strong>
          <label className="h-user">
            <span>Playing as</span>
            <select
              value={user}
              onChange={(e) => setUser(e.target.value)}
              aria-label="Harness user"
            >
              {PLAYERS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
              <option value="">logged out</option>
            </select>
          </label>
          <span className="h-clock">
            {state
              ? new Date(state.now).toUTCString().replace(' GMT', ' UTC')
              : ''}
          </span>
          <div className="h-controls">
            <button
              type="button"
              className="h-btn"
              onClick={() => void action('/__harness/install')}
            >
              Install app
            </button>
            <button
              type="button"
              className="h-btn h-primary"
              onClick={() => void action('/__harness/next-day')}
            >
              Next day (00:00 UTC cron)
            </button>
            <button
              type="button"
              className="h-btn"
              onClick={() => void action('/__harness/reset')}
            >
              Reset
            </button>
          </div>
        </header>
      ) : null}

      <div className="h-layout">
        {!cleanChrome ? (
          <aside className="h-side">
            <h3>r/CrowdLine posts</h3>
            {posts.length === 0 ? (
              <p className="h-muted">No posts yet. Press "Install app".</p>
            ) : null}
            <ul className="h-posts">
              {posts.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className={p.id === current?.id ? 'h-link h-on' : 'h-link'}
                    onClick={() => setSelected(p.id)}
                  >
                    {p.title}
                  </button>
                </li>
              ))}
            </ul>
            <h3>Subreddit menu {isMod ? '(moderator)' : ''}</h3>
            <div className="h-menu">
              {menu.map((m) => (
                <button
                  type="button"
                  key={m.endpoint}
                  className="h-btn"
                  onClick={() =>
                    void post('/__harness/menu', {
                      endpoint: m.endpoint,
                      user,
                      postId: current?.id,
                    }).then((res) => applyUi(isRecord(res) ? res.body : null))
                  }
                >
                  {m.label}
                </button>
              ))}
              {menu.length === 0 ? (
                <p className="h-muted">Log in to see menu items.</p>
              ) : null}
            </div>
          </aside>
        ) : null}

        <main className="h-feed">
          <div className="h-subbar" aria-hidden={cleanChrome ? undefined : true}>
            <span className="h-subicon" />
            <span>r/CrowdLine</span>
            {cleanChrome ? (
              <div className="h-more">
                <button
                  type="button"
                  className="h-more-btn"
                  aria-label="Community menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((open) => !open)}
                >
                  ⋯
                </button>
                {menuOpen ? (
                  <div className="h-more-list" role="menu">
                    {menu.map((m) => (
                      <button
                        type="button"
                        role="menuitem"
                        key={m.endpoint}
                        className="h-more-item"
                        onClick={() => {
                          setMenuOpen(false);
                          void post('/__harness/menu', { endpoint: m.endpoint, user, postId: current?.id }).then((res) =>
                            applyUi(isRecord(res) ? res.body : null)
                          );
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          {current ? (
            <article className="h-post" aria-label={current.title}>
              <div className="h-post-meta">
                <span className="h-subicon h-small" />
                <span>r/CrowdLine</span>
                <span>·</span>
                <span>{state ? ago(current.createdAt, state.now) : ''}</span>
              </div>
              <h1 className="h-post-title">{current.title}</h1>
              <iframe
                key={`inline-${current.id}-${user}-${reloadKey}`}
                className="h-inline"
                title="Crowd Line inline view"
                src={frameUrl(
                  config?.entries.default ?? 'inline.html',
                  'inline'
                )}
              />
              <div className="h-post-foot">
                <span>💬 {thread.length} {thread.length === 1 ? 'comment' : 'comments'}</span>
                <span>Share</span>
              </div>
            </article>
          ) : (
            <p className="h-muted h-empty">Nothing in the feed yet.</p>
          )}

          {current ? (
            <section className="h-comments" aria-label="Comments">
              {topLevel.map((c) => (
                <div
                  key={c.id}
                  className={c.stickied ? 'h-comment h-pinned' : 'h-comment'}
                >
                  <div className="h-comment-meta">
                    <strong>u/{c.authorName}</strong>
                    {c.stickied ? (
                      <span className="h-badge">Pinned</span>
                    ) : null}
                    {state?.flair[c.authorName] ? (
                      <span className="h-flair">
                        {state.flair[c.authorName]}
                      </span>
                    ) : null}
                  </div>
                  <p className="h-comment-body">
                    <Markdown text={c.body} />
                  </p>
                  {thread
                    .filter((r) => r.parentId === c.id)
                    .map((r) => (
                      <div key={r.id} className="h-comment h-reply">
                        <div className="h-comment-meta">
                          <strong>u/{r.authorName}</strong>
                          {state?.flair[r.authorName] ? (
                            <span className="h-flair">
                              {state.flair[r.authorName]}
                            </span>
                          ) : null}
                        </div>
                        <p className="h-comment-body">
                          <Markdown text={r.body} />
                        </p>
                      </div>
                    ))}
                </div>
              ))}
            </section>
          ) : null}
        </main>

        {!cleanChrome ? (
          <aside className="h-side h-log">
            <h3>Devvit Journeys (recorded locally)</h3>
            <ol className="h-journeys">
              {(state?.journeys ?? []).slice(-14).map((j, i) => (
                <li key={`${j.at}-${i}`}>
                  <code>{j.type}</code>{' '}
                  <span className="h-muted">
                    {j.detail === '{}' ? '' : j.detail}
                  </span>
                </li>
              ))}
            </ol>
            <h3>User flair</h3>
            <ul className="h-plain">
              {Object.entries(state?.flair ?? {}).map(([name, flair]) => (
                <li key={name}>
                  u/{name}: {flair}
                </li>
              ))}
            </ul>
            <h3>Joined via the app</h3>
            <p className="h-muted">
              {state?.subscribers.join(', ') || 'Nobody yet'}
            </p>
          </aside>
        ) : null}
      </div>

      {expanded && current ? (
        <div
          className="h-expanded"
          role="dialog"
          aria-modal="true"
          aria-label="Crowd Line expanded view"
        >
          <div className="h-expanded-card">
            <div className="h-expanded-bar">
              <button
                type="button"
                className="h-close"
                aria-label="Close expanded view"
                onClick={closeExpanded}
              >
                ✕
              </button>
              <span>{expanded.title || 'Crowd Line'}</span>
            </div>
            <iframe
              key={`game-${current.id}-${user}-${reloadKey}`}
              className="h-game"
              title="Crowd Line game"
              src={frameUrl(gameFile, 'expanded')}
            />
          </div>
        </div>
      ) : null}

      {form ? <FormDialog open={form} key={form.spec.title ?? 'form'} /> : null}

      {login ? (
        <div className="h-scrim">
          <div
            className="h-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Log in"
          >
            <h2>Log in (harness)</h2>
            <p className="h-desc">
              On Reddit this is the real login and sign-up flow. Pick a harness
              account.
            </p>
            <div className="h-menu">
              {PLAYERS.map((p) => (
                <button
                  type="button"
                  key={p}
                  className="h-btn"
                  onClick={() => {
                    setUser(p);
                    setLogin(false);
                  }}
                >
                  u/{p}
                </button>
              ))}
            </div>
            <div className="h-actions">
              <button
                type="button"
                className="h-btn"
                onClick={() => setLogin(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {share ? (
        <div className="h-scrim">
          <div
            className="h-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Share"
          >
            <h2>Share</h2>
            <p className="h-share">{share.text}</p>
            <div className="h-actions">
              <button
                type="button"
                className="h-btn"
                onClick={() => setShare(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="h-btn h-primary"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(share.text)
                    .catch(() => undefined);
                  setShare(null);
                  toast({ text: 'Link copied', appearance: 'success' });
                }}
              >
                Copy link
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="h-toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={t.appearance === 'success' ? 'h-toast h-ok' : 'h-toast'}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Shell />
    </StrictMode>
  );
}
