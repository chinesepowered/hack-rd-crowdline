// Form definitions shown through menu responses (moderator tools). The
// propose form lives in shared code so the client's showForm uses it too.

import type { Form, FormField } from '@devvit/web/shared';
import { PROPOSE_FORM } from '../../shared/forms';
import { itemText, type Proposal } from './community';
import type { QueueEntry } from './queue';

export const proposeForm = (): Form => PROPOSE_FORM;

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
    ...proposal.items.map((item, index): FormField => ({
      type: 'string',
      name: `item${index + 1}`,
      label: `Thing ${index + 1}`,
      defaultValue: itemText(item),
      required: true,
    })),
  ],
});
