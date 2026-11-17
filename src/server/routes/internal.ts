// Endpoints only Reddit calls: the scheduler, triggers, menu items and the
// forms those menu items open. Every path here is registered in devvit.json.

import { context, reddit } from '@devvit/web/server';
import type {
  OnCommentDeleteRequest,
  OnPostDeleteRequest,
  UiResponse,
} from '@devvit/web/shared';
import { type Context, Hono } from 'hono';
import { isRecord } from '../../shared/schema';
import {
  decideProposal,
  type Decision,
  nextForReview,
  reviewCount,
  submitProposal,
} from '../core/community';
import { proposeForm, queueForm, reviewForm } from '../core/forms';
import { forgetComment, forgetPost, openLine, postUrl } from '../core/lines';
import { enqueue, ensureSeeded, listQueue, type Move, moveInQueue } from '../core/queue';

export const internal = new Hono();

/** The cron task fires at 00:00 UTC; looking ten minutes ahead absorbs early firing. */
const CRON_LOOKAHEAD_MS = 10 * 60 * 1000;

const readJson = async (c: Context): Promise<Record<string, unknown>> => {
  try {
    const body: unknown = await c.req.json();
    return isRecord(body) ? body : {};
  } catch {
    return {};
  }
};

const firstString = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return '';
};

const itemsFrom = (values: Record<string, unknown>): string[] =>
  [1, 2, 3, 4, 5].map((n) => firstString(values[`item${n}`]));


const toast = (c: Context, text: string, success = false) =>
  c.json<UiResponse>({ showToast: { text, appearance: success ? 'success' : 'neutral' } });

/**
 * Menu items are moderator-only in devvit.json, and Reddit only lets the
 * moderator who opened a form submit it, so this is a second check. It
 * denies a clear "not a moderator" answer, but if Reddit cannot answer it
 * trusts the platform's own gate rather than locking moderators out.
 */
const isModerator = async (): Promise<boolean> => {
  const subredditName = context.subredditName;
  if (!subredditName || !context.userId) return false;
  try {
    const user = await reddit.getCurrentUser();
    if (!user) return false;
    const permissions = await user.getModPermissionsForSubreddit(subredditName);
    return permissions.some((p) => p === 'all' || p === 'posts' || p === 'config');
  } catch (error) {
    console.warn('Could not read moderator permissions; relying on the menu gate', error);
    return true;
  }
};

// Scheduler

internal.post('/scheduler/daily-line', async (c) => {
  await ensureSeeded();
  const result = await openLine(new Date(Date.now() + CRON_LOOKAHEAD_MS));
  console.log(
    result?.created ? `Opened Crowd Line #${result.line.number}` : 'Daily line already open'
  );
  return c.json({ status: 'ok' });
});

// Triggers

internal.post('/triggers/on-app-install', async (c) => {
  await ensureSeeded();
  const result = await openLine(new Date());
  return c.json({ status: 'ok', line: result?.line.number ?? null });
});

internal.post('/triggers/on-app-upgrade', async (c) => {
  await ensureSeeded();
  return c.json({ status: 'ok' });
});

internal.post('/triggers/on-post-delete', async (c) => {
  const body: Partial<OnPostDeleteRequest> = await readJson(c);
  if (typeof body.postId === 'string') await forgetPost(body.postId);
  return c.json({ status: 'ok' });
});

internal.post('/triggers/on-comment-delete', async (c) => {
  const body: Partial<OnCommentDeleteRequest> = await readJson(c);
  if (typeof body.postId === 'string' && typeof body.commentId === 'string') {
    await forgetComment(body.postId, body.commentId);
  }
  return c.json({ status: 'ok' });
});

// Menu items

internal.post('/menu/post-now', async (c) => {
  try {
    await ensureSeeded();
    const result = await openLine(new Date());
    if (!result) return toast(c, 'Another request is opening today\'s line. Try again in a minute.');
    return c.json<UiResponse>({
      showToast: {
        text: result.created
          ? `Crowd Line #${result.line.number} is up`
          : `Today's line (#${result.line.number}) is already up`,
        appearance: 'success',
      },
      navigateTo: postUrl(result.line),
    });
  } catch (error) {
    console.error('post-now failed', error);
    return toast(c, 'Could not open today\'s line. Check the app logs.');
  }
});

const showQueue = async (c: Context, note: string) => {
  const entries = await listQueue(15);
  if (entries.length === 0) return toast(c, 'The queue is empty. It refills from the built-in prompts.');
  return c.json<UiResponse>({ showForm: { name: 'queueForm', form: queueForm(entries, note) } });
};

internal.post('/menu/queue', async (c) => {
  await ensureSeeded();
  return showQueue(c, 'The first prompt runs at the next 00:00 UTC. Pick one and move it.');
});

const MOVES: readonly Move[] = ['up', 'down', 'top', 'remove'];
const isMove = (value: string): value is Move => MOVES.some((m) => m === value);

internal.post('/form/queue', async (c) => {
  if (!(await isModerator())) return toast(c, 'Only moderators can reorder the queue.');
  const values = await readJson(c);
  const id = firstString(values.prompt);
  const move = firstString(values.move);
  if (!id || !isMove(move)) return toast(c, 'Pick a prompt and a move.');
  const moved = await moveInQueue(id, move);
  return showQueue(c, moved ? 'Done. Keep going, or press Done.' : 'That prompt cannot move that way.');
});

const showReview = async (c: Context, note: string | null) => {
  const proposal = await nextForReview();
  if (!proposal) return toast(c, note ?? 'No community prompts are waiting.', note !== null);
  const form = reviewForm(proposal, await reviewCount());
  if (note) form.description = `${note} ${form.description ?? ''}`;
  return c.json<UiResponse>({ showForm: { name: 'reviewForm', form } });
};

internal.post('/menu/review', async (c) => showReview(c, null));

const DECISIONS: readonly Decision[] = ['next', 'end', 'reject'];
const isDecision = (value: string): value is Decision => DECISIONS.some((d) => d === value);

internal.post('/form/review', async (c) => {
  if (!(await isModerator())) return toast(c, 'Only moderators can review prompts.');
  const values = await readJson(c);
  const [decision = '', id = ''] = firstString(values.decision).split(':');
  if (!isDecision(decision) || !id) return toast(c, 'Pick a decision.');
  const result = await decideProposal(id, decision, {
    question: firstString(values.question),
    items: itemsFrom(values),
  });
  if (!result.ok) return toast(c, result.message);
  if (decision !== 'reject') await enqueue(id, decision);
  const note =
    decision === 'reject'
      ? 'Rejected and deleted.'
      : `Approved: "${result.proposal.question}" ${decision === 'next' ? 'runs next' : 'joined the queue'}.`;
  return showReview(c, note);
});

internal.post('/menu/propose', async (c) =>
  c.json<UiResponse>({ showForm: { name: 'proposeForm', form: proposeForm() } })
);

internal.post('/form/propose', async (c) => {
  const userId = context.userId;
  const username = context.username ?? (await reddit.getCurrentUsername());
  if (!userId || !username) return toast(c, 'Log in to propose a prompt.');
  const values = await readJson(c);
  const result = await submitProposal(
    userId,
    username,
    firstString(values.question),
    itemsFrom(values),
    Date.now()
  );
  if (!result.ok) return toast(c, result.message);
  return toast(c, 'Sent to the mods. If approved, it runs with your name on it.', true);
});
