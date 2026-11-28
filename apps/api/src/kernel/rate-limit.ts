/* Request limit per client address (OA-5.2: the host's bot protection is off on the staging hosts, so the application
   protects itself, as o2switch advised). Two windows of one minute per address:
     - sign-in and the other public account steps (password, MFA, reset, invitation): few, because a person does them
       rarely; the per-account and per-address failure counters of identity still apply behind it;
     - every other request: many, so a company behind one shared address works normally.
   Answered before the session is read, so a flood never reaches the database. In memory, per process: on shared
   hosting one process serves the app; a restart forgets the counters, which only errs towards letting requests in.
   The address is never logged (kernel/logger rule). */
import { randomUUID } from 'node:crypto';
import { PROBLEM_TYPES } from '@pax/shared';

export interface RateLimitConfig {
  /** Sign-in and the other public account steps, per address per minute */
  auth: number;
  /** Every other request, per address per minute */
  general: number;
  /** Most addresses kept at once; past it the oldest windows are dropped */
  maxKeys?: number;
}

export const DEFAULT_RATE_LIMIT: RateLimitConfig = { auth: 30, general: 1200 };

/* The steps a stranger can call to try passwords, codes or tokens */
const AUTH_STEP = /^\/v1\/(identity\/(sessions(\/current\/(mfa|reauthenticate))?|password-resets(\/redeem)?|invitations\/accept|mfa\/totp\/confirm)|console\/auth\/(sessions(\/current\/mfa)?|setup|mfa\/totp\/confirm))\/?$/;

export function ruleOf(method: string, url: string): 'auth' | 'general' {
  const path = (url.split('?')[0] ?? '/').replace(/^\/api(?=\/|$)/, '') || '/';
  return method !== 'GET' && method !== 'HEAD' && AUTH_STEP.test(path) ? 'auth' : 'general';
}

interface Window { count: number; resetAt: number }

export class RateLimiter {
  private readonly windows = new Map<string, Window>();
  constructor(private readonly config: RateLimitConfig, private readonly now: () => number = Date.now, private readonly windowMs = 60_000) {}

  /** Counts one request; null when allowed, otherwise the seconds until the window opens again */
  hit(address: string, rule: 'auth' | 'general'): number | null {
    const key = `${rule}|${address}`;
    const t = this.now();
    let w = this.windows.get(key);
    if (!w || w.resetAt <= t) {
      if (w) this.windows.delete(key);
      w = { count: 0, resetAt: t + this.windowMs };
      this.windows.set(key, w);
      this.prune(t);
    }
    w.count += 1;
    return w.count > this.config[rule] ? Math.max(1, Math.ceil((w.resetAt - t) / 1000)) : null;
  }

  get size(): number { return this.windows.size; }

  /* Expired windows go; past the cap the oldest go first (Map keeps insertion order) */
  private prune(t: number): void {
    const max = this.config.maxKeys ?? 50_000;
    if (this.windows.size <= max) return;
    for (const [k, w] of this.windows) { if (w.resetAt <= t) this.windows.delete(k); }
    for (const k of this.windows.keys()) { if (this.windows.size <= max) break; this.windows.delete(k); }
  }
}

/** The limits of this process: PAX_RATE_LIMIT=off turns them off; PAX_RATE_LIMIT_AUTH / _GENERAL change them */
export function rateLimitFromEnv(env: NodeJS.ProcessEnv = process.env): RateLimitConfig | false {
  if ((env.PAX_RATE_LIMIT ?? '').toLowerCase() === 'off') return false;
  const n = (v: string | undefined, d: number) => { const x = Number(v); return Number.isInteger(x) && x > 0 ? x : d; };
  return { auth: n(env.PAX_RATE_LIMIT_AUTH, DEFAULT_RATE_LIMIT.auth), general: n(env.PAX_RATE_LIMIT_GENERAL, DEFAULT_RATE_LIMIT.general) };
}

type Req = { ip?: string; method: string; url: string };
type Reply = { status(code: number): Reply; header(name: string, value: string): Reply; send(body: string): unknown };

/** The Fastify onRequest hook: answers 429 (problem details, Retry-After) once an address passes its limit */
export function rateLimitHook(config: RateLimitConfig, onLimited?: (rule: 'auth' | 'general') => void, now?: () => number) {
  const limiter = new RateLimiter(config, now);
  const warned = new Set<string>();
  return async (req: Req, reply: Reply) => {
    const rule = ruleOf(req.method, req.url);
    const address = req.ip || 'unknown';
    const wait = limiter.hit(address, rule);
    if (wait === null) { warned.delete(`${rule}|${address}`); return; }
    /* One warning per address and burst, without the address */
    if (!warned.has(`${rule}|${address}`)) { warned.add(`${rule}|${address}`); onLimited?.(rule); if (warned.size > 10_000) warned.clear(); }
    const problem = { type: PROBLEM_TYPES.rateLimited, title: 'Too many requests', status: 429, detail: 'Too many requests from this address; try again shortly.', requestId: randomUUID() };
    return reply.status(429).header('retry-after', String(wait)).header('content-type', 'application/problem+json').send(JSON.stringify(problem));
  };
}
