// Typed calls to the server. Every response is validated against the shared
// guards, so a bad payload becomes a friendly error instead of a crash.

import {
  isErrorResponse,
  isInlineResponse,
  isOkResponse,
  isPreviewResponse,
  isStateResponse,
  type InlineResponse,
  type OkResponse,
  type PreviewResponse,
  type StateResponse,
} from '../../shared/api';
import type { Guard } from '../../shared/schema';

export type ApiError = { code: string; message: string };
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

const OFFLINE: ApiError = {
  code: 'network',
  message: 'Could not reach Crowd Line. Check your connection and try again.',
};

const request = async <T>(path: string, guard: Guard<T>, body?: unknown): Promise<ApiResult<T>> => {
  try {
    const res = await fetch(
      path,
      body === undefined
        ? undefined
        : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    );
    const data: unknown = await res.json();
    if (guard(data)) return { ok: true, data };
    if (isErrorResponse(data)) return { ok: false, error: { code: data.code, message: data.message } };
    return { ok: false, error: { code: 'failed', message: 'Crowd Line sent something unexpected.' } };
  } catch {
    return { ok: false, error: OFFLINE };
  }
};

export const api = {
  state: (): Promise<ApiResult<StateResponse>> => request('/api/state', isStateResponse),
  inline: (): Promise<ApiResult<InlineResponse>> => request('/api/inline', isInlineResponse),
  vote: (order: readonly number[]): Promise<ApiResult<StateResponse>> =>
    request('/api/vote', isStateResponse, { order }),
  preview: (order: readonly number[]): Promise<ApiResult<PreviewResponse>> =>
    request('/api/preview', isPreviewResponse, { order }),
  comment: (text: string): Promise<ApiResult<OkResponse>> => request('/api/comment', isOkResponse, { text }),
  subscribe: (): Promise<ApiResult<OkResponse>> => request('/api/subscribe', isOkResponse, {}),
  propose: (question: string, items: string[]): Promise<ApiResult<OkResponse>> =>
    request('/api/propose', isOkResponse, { question, items }),
  withdraw: (id: string): Promise<ApiResult<OkResponse>> =>
    request('/api/proposals/withdraw', isOkResponse, { id }),
};
