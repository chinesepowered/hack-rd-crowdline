// Form definitions shown through menu responses (moderator tools) and the
// player's "propose a prompt" form. The client builds the same propose form
// with showForm(), so both entry points share these limits.

import type { Form } from '@devvit/web/shared';
import { LIMITS } from '../../shared/filter';
import { itemText, type Proposal } from './community';
import type { QueueEntry } from './queue';

export const proposeForm = (): Form => ({
  title: 'Propose a Crowd Line',
  description:
    'One question and five things to rank. Ask for opinions, not facts: there are no right answers in Crowd Line. Moderators review every prompt.',
  acceptLabel: 'Send to the mods',
  fields: [
    {
      type: 'string',
      name: 'question',
      label: 'Question',
      placeholder: 'Rank these dinners, best to worst',
      helpText: `${LIMITS.questionMin} to ${LIMITS.questionMax} characters. Say which way the line runs, e.g. "best to worst".`,
      required: true,
    },
    ...[1, 2, 3, 4, 5].map((n) => ({
      type: 'string' as const,
      name: `item${n}`,
      label: `Thing ${n}`,
      helpText: n === 1 ? `Up to ${LIMITS.itemMax} characters. Start with an emoji to give it an icon.` : undefined,
      required: true,
    })),
  ],
});

export const queueForm = (entries: readonly QueueEntry[], note: string): Form => ({
  title: 'Upcoming Crowd Lines',
  description: note,
  acceptLabel: 'Move it',
  cancelLabel: 'Done',
  fields: [
    {
      type: 'select',
      name: 'prompt',
      label: 'Prompt',
      required: true,
      options: entries.map((entry, index) => ({
        label: `${index + 1}. ${entry.prompt.question}${entry.prompt.author ? ` (u/${entry.prompt.author})` : ''}`,
        value: entry.id,
      })),
      defaultValue: entries[0] ? [entries[0].id] : [],
    },
    {
      type: 'select',
      name: 'move',
      label: 'Move',
      required: true,
      options: [
        { label: 'Up one day', value: 'up' },
        { label: 'Down one day', value: 'down' },
        { label: 'Run it next', value: 'top' },
        { label: 'Remove from the queue', value: 'remove' },
      ],
      defaultValue: ['up'],
    },
  ],
});

export const reviewForm = (proposal: Proposal, waiting: number): Form => ({
  title: `Review prompt by u/${proposal.author}`,
  description: `${waiting} waiting. Edit anything before approving. Approved prompts run as a daily line credited to the author.`,
  acceptLabel: 'Save decision',
  cancelLabel: 'Later',
  fields: [
    {
      type: 'select',
      name: 'decision',
      label: 'Decision',
      required: true,
      options: [
        { label: 'Approve: run it next', value: `next:${proposal.id}` },
        { label: 'Approve: add to the end of the queue', value: `end:${proposal.id}` },
        { label: 'Reject and delete', value: `reject:${proposal.id}` },
      ],
      defaultValue: [`next:${proposal.id}`],
    },
    {
      type: 'string',
      name: 'question',
      label: 'Question',
      defaultValue: proposal.question,
      required: true,
    },
    ...proposal.items.map((item, index) => ({
      type: 'string' as const,
      name: `item${index + 1}`,
      label: `Thing ${index + 1}`,
      defaultValue: itemText(item),
      required: true,
    })),
  ],
});
