// Messages between the app's web views (through the fake client) and the
// harness shell that plays the part of the Reddit app around them.

import { isRecord } from '../../src/shared/schema';

export const BRIDGE = 'crowd-line-harness';

export type FormFieldSpec = {
  type: string;
  name?: string;
  label?: string;
  helpText?: string;
  placeholder?: string;
  required?: boolean;
  defaultValue?: unknown;
  options?: { label: string; value: string }[];
  fields?: FormFieldSpec[];
};

export type FormSpec = {
  title?: string;
  description?: string;
  acceptLabel?: string;
  cancelLabel?: string;
  fields: FormFieldSpec[];
};

export type ToastSpec = { text: string; appearance: 'neutral' | 'success' };

export type ViewMessage =
  | { type: 'toast'; toast: ToastSpec }
  | { type: 'form'; id: string; form: FormSpec; data: Record<string, unknown> }
  | { type: 'navigate'; url: string }
  | { type: 'expand'; entry: string; title: string }
  | { type: 'collapse' }
  | { type: 'login' }
  | { type: 'share'; text: string; title: string };

export type ShellMessage = {
  type: 'form-result';
  id: string;
  values: Record<string, unknown> | null;
};

export const isViewMessage = (data: unknown): data is { source: string } & ViewMessage =>
  isRecord(data) && data.source === BRIDGE && typeof data.type === 'string';

export const isShellMessage = (data: unknown): data is { source: string } & ShellMessage =>
  isRecord(data) && data.source === BRIDGE && data.type === 'form-result';
