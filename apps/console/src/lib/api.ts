/* API client (API_STRATEGY): same origin, console session cookie (__Host-pax_console, HttpOnly), CSRF token in X-CSRF-Token on every
   unsafe request (SECURITY_ARCHITECTURE 7-2). Errors are RFC 9457 problem details; `code` is the last path segment of
   the problem type (e.g. permission-denied). The token is kept in memory only, refreshed from every answer that carries one. */

export interface FieldIssue { path: string; message: string }

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly errors: FieldIssue[] = [], readonly retryAfterS?: number) {
    super(message);
  }
}

let csrf: string | null = null;
export const setCsrf = (t: string | null | undefined) => { if (t !== undefined) csrf = t; };

/* Base path of the console API, relative to the origin */
export const API_BASE = '/api/v1';

type Listener = (e: ApiError) => void;
const listeners = new Set<Listener>();
/* The session layer listens for 401 unauthenticated / membership-inactive to send the user back to sign-in */
export function onApiError(l: Listener): () => void { listeners.add(l); return () => listeners.delete(l); }

export interface RequestOptions { body?: unknown; idempotencyKey?: string; signal?: AbortSignal; quiet?: boolean }

export async function api<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json, application/problem+json' };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET' && csrf) headers['x-csrf-token'] = csrf;
  if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method, headers, credentials: 'same-origin', cache: 'no-store', signal: opts.signal,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'network', 'network');
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) { try { data = JSON.parse(text); } catch { data = null; } }
  if (!res.ok) {
    const p = (data ?? {}) as { type?: string; title?: string; errors?: FieldIssue[] };
    /* a 429 comes without a body (DEF-021: the host's HTTP/2 proxy holds a 429 that has one); its code is in a header */
    const code = String(p.type ?? '').split('/').pop() || res.headers.get('x-problem-code') || `http-${res.status}`;
    const retry = Number(res.headers.get('retry-after'));
    const err = new ApiError(res.status, code, p.title ?? res.statusText, p.errors ?? [], Number.isFinite(retry) && retry > 0 ? retry : undefined);
    if (!opts.quiet) listeners.forEach((l) => l(err));
    throw err;
  }
  const token = (data as { csrfToken?: string } | null)?.csrfToken;
  if (token) csrf = token;
  return data as T;
}

/* A fresh key per user intention (API_STRATEGY 6-2): the same click retried reuses it */
export const newIdempotencyKey = (): string => crypto.randomUUID();
