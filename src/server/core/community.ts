// Community prompts: players propose, moderators approve, the queue runs them.

import { redis } from '@devvit/web/server';
import { checkProposal, LIMITS } from '../../shared/filter';
import { builtInPrompt, type Prompt } from '../../shared/prompts';
import { arrayOf, num, object, oneOf, parseJson, str } from '../../shared/schema';
import { KEYS } from './keys';

const isStoredProposal = object({
  id: str,
  question: str,
  ends: arrayOf(str),
  items: arrayOf(object({ label: str, icon: str })),
  author: str,
  authorId: str,
  createdAt: num,
  status: oneOf('pending', 'approved'),
});

export type Proposal = {
  id: string;
  question: string;
  ends: [string, string];
  items: Prompt['items'];
  author: string;
  authorId: string;
  createdAt: number;
  status: 'pending' | 'approved';
};

const readProposal = (raw: string | undefined): Proposal | null => {
  const stored = parseJson(raw, isStoredProposal);
  if (!stored) return null;
  const [top, bottom] = stored.ends;
  if (top === undefined || bottom === undefined) return null;
  return { ...stored, ends: [top, bottom] };
};

export const getProposal = async (id: string): Promise<Proposal | null> =>
  readProposal(await redis.hGet(KEYS.community, id));

const saveProposal = async (proposal: Proposal): Promise<void> => {
  await redis.hSet(KEYS.community, { [proposal.id]: JSON.stringify(proposal) });
};

/** Resolves a queued prompt id to a prompt, built-in or community. */
export const resolvePrompt = async (id: string): Promise<Prompt | null> => {
  const builtIn = builtInPrompt(id);
  if (builtIn) return builtIn;
  const proposal = await getProposal(id);
  if (!proposal) return null;
  return {
    id: proposal.id,
    question: proposal.question,
    ends: proposal.ends,
    items: proposal.items,
    author: proposal.author,
  };
};

export type SubmitResult =
  | { ok: true; id: string }
  | { ok: false; message: string };

export const submitProposal = async (
  userId: string,
  username: string,
  question: string,
  items: readonly string[],
  now: number
): Promise<SubmitResult> => {
  const check = checkProposal(question, items);
  if (!check.ok) return { ok: false, message: check.error };
  const pending = await redis.zCard(KEYS.proposalsBy(userId));
  if (pending >= LIMITS.pendingPerUser) {
    return {
      ok: false,
      message: `You already have ${pending} prompts waiting for the mods. Give them a day!`,
    };
  }
  const id = `c${await redis.incrBy(KEYS.communitySeq, 1)}`;
  await saveProposal({
    id,
    question: check.value.question,
    ends: check.value.ends,
    items: check.value.items,
    author: username,
    authorId: userId,
    createdAt: now,
    status: 'pending',
  });
  await redis.zAdd(KEYS.review, { member: id, score: now });
  await redis.zAdd(KEYS.proposalsBy(userId), { member: id, score: now });
  return { ok: true, id };
};

export const pendingForUser = async (
  userId: string
): Promise<{ id: string; question: string }[]> => {
  const ids = await redis.zRange(KEYS.proposalsBy(userId), 0, -1, { by: 'rank' });
  const result: { id: string; question: string }[] = [];
  for (const { member } of ids) {
    const proposal = await getProposal(member);
    if (proposal?.status === 'pending') {
      result.push({ id: proposal.id, question: proposal.question });
    }
  }
  return result;
};

/** Deletes a proposal and every index entry for it. */
const forget = async (proposal: Proposal): Promise<void> => {
  await redis.hDel(KEYS.community, [proposal.id]);
  await redis.zRem(KEYS.review, [proposal.id]);
  await redis.zRem(KEYS.proposalsBy(proposal.authorId), [proposal.id]);
};

/** A player withdraws their own pending proposal. */
export const withdrawProposal = async (userId: string, id: string): Promise<boolean> => {
  const proposal = await getProposal(id);
  if (!proposal || proposal.authorId !== userId || proposal.status !== 'pending') {
    return false;
  }
  await forget(proposal);
  return true;
};

export const reviewCount = async (): Promise<number> => redis.zCard(KEYS.review);

/** The oldest proposal waiting for review, if any. */
export const nextForReview = async (): Promise<Proposal | null> => {
  const first = await redis.zRange(KEYS.review, 0, 0, { by: 'rank' });
  const id = first[0]?.member;
  if (!id) return null;
  const proposal = await getProposal(id);
  if (!proposal) {
    // A dangling index entry; drop it so review never gets stuck.
    await redis.zRem(KEYS.review, [id]);
    return nextForReview();
  }
  return proposal;
};

export type Decision = 'next' | 'end' | 'reject';

export type DecideResult =
  | { ok: true; proposal: Proposal; decision: Decision }
  | { ok: false; message: string };

/**
 * Applies a moderator's decision. Approving re-checks the (possibly edited)
 * text and returns the stored proposal; the caller queues it. Rejecting
 * deletes the proposal entirely.
 */
export const decideProposal = async (
  id: string,
  decision: Decision,
  edits: { question: string; items: readonly string[] }
): Promise<DecideResult> => {
  const proposal = await getProposal(id);
  if (!proposal || proposal.status !== 'pending') {
    return { ok: false, message: 'That prompt was already handled.' };
  }
  if (decision === 'reject') {
    await forget(proposal);
    return { ok: true, proposal, decision };
  }
  const check = checkProposal(edits.question, edits.items);
  if (!check.ok) return { ok: false, message: check.error };
  const approved: Proposal = {
    ...proposal,
    question: check.value.question,
    ends: check.value.ends,
    items: check.value.items,
    status: 'approved',
  };
  await saveProposal(approved);
  await redis.zRem(KEYS.review, [id]);
  await redis.zRem(KEYS.proposalsBy(proposal.authorId), [id]);
  return { ok: true, proposal: approved, decision };
};

/** Once a community prompt has run, the line keeps its own copy. */
export const retireProposal = async (id: string): Promise<void> => {
  const proposal = await getProposal(id);
  if (proposal) await forget(proposal);
};

/** Item text as a moderator sees it in the review form: "🍕 Pizza". */
export const itemText = (item: Prompt['items'][number]): string =>
  item.icon ? `${item.icon} ${item.label}` : item.label;
