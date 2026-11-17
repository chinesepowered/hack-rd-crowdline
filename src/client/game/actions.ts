// Player actions that go through Reddit: each is a separate, explicit choice
// (Devvit's user-action rules), never bundled with playing.

import { showForm, showLoginPrompt, showShareSheet, showToast } from '@devvit/web/client';
import { PROPOSE_FORM, proposalFromValues } from '../../shared/forms';
import { api } from '../lib/api';

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Success toasts are green; problems use the neutral style. */
const report = (result: { ok: true; data: { message: string } } | { ok: false; error: { message: string } }): void => {
  if (result.ok) showToast({ text: result.data.message, appearance: 'success' });
  else showToast(result.error.message);
};

/** Post the score as a comment, optionally with the player's own take. */
export const postComment = async (shareLine: string): Promise<boolean> => {
  const answer = await showForm({
    title: 'Post your score',
    description: `${shareLine}\n\nAdd a take and it goes top level for the argument. Leave it empty and your score joins the thread under the pinned comment.`,
    acceptLabel: 'Post comment',
    cancelLabel: 'Cancel',
    fields: [
      {
        type: 'paragraph',
        name: 'take',
        label: 'Your take (optional)',
        placeholder: 'Waffles are just pancakes with abs.',
      },
    ],
  });
  if (answer.action !== 'SUBMITTED') return false;
  const result = await api.comment(text(answer.values.take));
  report(result);
  return result.ok;
};

export const share = async (shareLine: string): Promise<void> => {
  try {
    await showShareSheet({ title: 'Crowd Line', text: shareLine });
  } catch {
    showToast('Sharing is not available here.');
  }
};

export const subscribe = async (): Promise<boolean> => {
  const result = await api.subscribe();
  report(result);
  return result.ok;
};

/** Opens the proposal form; re-opens it with the same text if a check fails. */
export const proposePrompt = async (): Promise<boolean> => {
  let defaults: Record<string, string> = {};
  for (let attempt = 0; attempt < 3; attempt++) {
    const answer = await showForm({
      ...PROPOSE_FORM,
      fields: PROPOSE_FORM.fields.map((field) =>
        'name' in field && defaults[field.name] !== undefined && field.type === 'string'
          ? { ...field, defaultValue: defaults[field.name] }
          : field
      ),
    });
    if (answer.action !== 'SUBMITTED') return false;
    const { question, items } = proposalFromValues(answer.values);
    const result = await api.propose(question, items);
    if (result.ok) {
      showToast({ text: result.data.message, appearance: 'success' });
      return true;
    }
    showToast(result.error.message);
    defaults = { question, item1: items[0] ?? '', item2: items[1] ?? '', item3: items[2] ?? '', item4: items[3] ?? '', item5: items[4] ?? '' };
  }
  return false;
};

export const withdrawPrompt = async (id: string, question: string): Promise<boolean> => {
  const answer = await showForm({
    title: 'Withdraw your prompt?',
    description: `"${question}" will be deleted and the mods will not see it.`,
    acceptLabel: 'Withdraw and delete',
    cancelLabel: 'Keep it',
    fields: [],
  });
  if (answer.action !== 'SUBMITTED') return false;
  const result = await api.withdraw(id);
  report(result);
  return result.ok;
};

export const logIn = (): void => {
  showLoginPrompt();
};
