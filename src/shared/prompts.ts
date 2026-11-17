import rawPrompts from './prompts.json';
import { arrayOf, isRecord, object, str } from './schema';
import { ITEM_COUNT } from './scoring';
import type { Item } from './text';

export type Prompt = {
  id: string;
  question: string;
  /** Labels for the top and bottom of the ranking line, e.g. Best / Worst. */
  ends: [string, string];
  items: Item[];
  /** Reddit username of the player who proposed it, for community prompts. */
  author: string | null;
};

const isItem = object({ label: str, icon: str });
const isEnds = (value: unknown): value is [string, string] =>
  Array.isArray(value) && value.length === 2 && value.every((v) => typeof v === 'string');

export const isPrompt = (value: unknown): value is Prompt =>
  isRecord(value) &&
  str(value.id) &&
  str(value.question) &&
  isEnds(value.ends) &&
  arrayOf(isItem)(value.items) &&
  value.items.length === ITEM_COUNT &&
  (value.author === null || str(value.author));

const loadBuiltIns = (): Prompt[] => {
  const prompts: Prompt[] = [];
  for (const raw of rawPrompts) {
    const prompt = { ...raw, author: null };
    if (isPrompt(prompt)) prompts.push(prompt);
  }
  return prompts;
};

/** The hand-written prompts, in the order they first run. */
export const BUILT_IN_PROMPTS: readonly Prompt[] = loadBuiltIns();

const BY_ID = new Map(BUILT_IN_PROMPTS.map((prompt) => [prompt.id, prompt]));

export const builtInPrompt = (id: string): Prompt | null => BY_ID.get(id) ?? null;
