// The "propose a prompt" form, shown from the result card (client showForm)
// and from the subreddit menu (server UiResponse). One definition for both.

import type { Form } from '@devvit/web/shared';
import { LIMITS } from './filter';

export const PROPOSE_FORM: Form = {
  title: 'Propose a Crowd Line',
  description:
    'One question and five things to rank. Ask for opinions, not facts: there are no right answers here. Moderators review every prompt, and approved ones run as a daily line with your name on it.',
  acceptLabel: 'Send to the mods',
  cancelLabel: 'Not now',
  fields: [
    {
      type: 'string',
      name: 'question',
      label: 'Question',
      placeholder: 'Rank these dinners, best to worst',
      helpText: `${LIMITS.questionMin} to ${LIMITS.questionMax} characters. Say which way the line runs, like "best to worst".`,
      required: true,
    },
    {
      type: 'string',
      name: 'item1',
      label: 'Thing 1',
      helpText: `Up to ${LIMITS.itemMax} characters each. Start one with an emoji to give it an icon.`,
      required: true,
    },
    { type: 'string', name: 'item2', label: 'Thing 2', required: true },
    { type: 'string', name: 'item3', label: 'Thing 3', required: true },
    { type: 'string', name: 'item4', label: 'Thing 4', required: true },
    { type: 'string', name: 'item5', label: 'Thing 5', required: true },
  ],
};

/** Reads the five item fields back out of submitted form values. */
export const proposalFromValues = (values: Record<string, unknown>): { question: string; items: string[] } => {
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  return {
    question: text(values.question),
    items: [1, 2, 3, 4, 5].map((n) => text(values[`item${n}`])),
  };
};
