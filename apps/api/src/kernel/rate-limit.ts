/* Request limit per client address (OA-5.2: the host's bot protection is off on the staging hosts, so the application
   protects itself, as o2switch advised). Two windows of one minute per address:
     - sign-in and the other public account steps (password, MFA, reset, invitation): few, because a person does them
       rarely; the per-account and per-address failure counters of identity still apply behind it;
     - every other request: many, so a company behind one shared address works normally.
   Answered once the request body is read (preValidation) and before any controller, guard or service runs: on the
   host, a 429 sent over HTTP/2 while the body was still unread hung at the front proxy (staging 1405/09/09); after
   the body is read it does not. The sign-in steps are counted in the database (plat_rate_windows), because on
   shared hosting Passenger runs and recycles several processes and a counter in memory is split and forgotten (found on
   staging 1405/09/08); the address is kept there only inside a SHA-256 key. The general limit stays in memory per
   process: it is loose, and a database write for every request would cost more than it protects. If the database
   cannot be reached the strict limit falls back to memory instead of refusing everyone. The address is never logged
   (kernel/logger rule). */
import { createHash, randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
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

/* internal audit L-04: the path is decoded and normalised before it is matched (/session%73 is /sessions, //v1 is /v1,
   case is ignored as the router ignores it), so an encoded path never escapes the strict limit; anything that cannot
   be decoded counts as an auth step */
export function ruleOf(method: string, url: string): 'auth' | 'general' {
  if (method === 'GET' || method === 'HEAD') return 'general';
  let raw = url.split('?')[0] ?? '/';
  try { for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(raw); i++) raw = decodeURIComponent(raw); } catch { return 'auth'; }
  if (raw.includes('%')) return 'auth';
  const path = raw.toLowerCase().replace(/\/{2,}/g, '/').replace(/^\/api(?=\/|$)/, '') || '/';
  return AUTH_STEP.test(path) ? 'auth' : 'general';
}

/* internal audit L-04: an IPv6 client usually holds a whole /64; it is counted as one address */
export function addressKey(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1]!;
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : []; const t = tail !== undefined ? (tail ? tail.split(':') : []) : [];
  const full = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return `${full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':')}::/64`;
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

/** Windows shared by all processes: one row per limit, address and minute (plat_rate_windows) */
export class SharedWindows {
  constructor(private readonly db: () => Kysely<any>, private readonly config: RateLimitConfig, private readonly now: () => number = Date.now) {}

  /** Same answer as RateLimiter.hit, counted in the database */
  async hit(address: string, rule: 'auth' | 'general'): Promise<number | null> {
    const t = this.now(); const start = Math.floor(t / 60_000) * 60_000; const end = start + 60_000;
    const key = createHash('sha256').update(`${rule}|${address}|${start}`).digest();
    const db = this.db();
    await db.insertInto('plat_rate_windows').values({ key_hash: key, hits: 1, expires_at: instantOf(end) })
      .onDuplicateKeyUpdate({ hits: sql`hits + 1` }).execute();
    const row = await db.selectFrom('plat_rate_windows').select('hits').where('key_hash', '=', key).executeTakeFirst();
    /* Now and then, windows ended more than five minutes ago go */
    if (Math.random() < 0.02) await db.deleteFrom('plat_rate_windows').where('expires_at', '<', instantOf(t - 300_000)).execute();
    return Number(row?.hits ?? 0) > this.config[rule] ? Math.max(1, Math.ceil((end - t) / 1000)) : null;
  }
}
const instantOf = (ms: number) => new Date(ms).toISOString().slice(0, 23).replace('T', ' ');

/** The Fastify preValidation hook: answers 429 (problem details, Retry-After) once an address passes its limit.
    With `shared`, the strict limit is counted across processes; without it (tests), in memory. */
export function rateLimitHook(config: RateLimitConfig, onLimited?: (rule: 'auth' | 'general' | 'shared-store-down') => void, now?: () => number, shared?: SharedWindows) {
  const limiter = new RateLimiter(config, now);
  const warned = new Set<string>();
  return async (req: Req, reply: Reply) => {
    const rule = ruleOf(req.method, req.url);
    const address = addressKey(req.ip);
    let wait: number | null;
    if (rule === 'auth' && shared) {
      try { wait = await shared.hit(address, rule); }
      catch { onLimited?.('shared-store-down'); wait = limiter.hit(address, rule); }
    } else wait = limiter.hit(address, rule);
    if (wait === null) { warned.delete(`${rule}|${address}`); return; }
    /* One warning per address and burst, without the address */
    if (!warned.has(`${rule}|${address}`)) { warned.add(`${rule}|${address}`); onLimited?.(rule); if (warned.size > 10_000) warned.clear(); }
    const problem = { type: PROBLEM_TYPES.rateLimited, title: 'Too many requests', status: 429, detail: 'Too many requests from this address; try again shortly.', requestId: randomUUID() };
    return reply.status(429).header('retry-after', String(wait)).header('content-type', 'application/problem+json').send(JSON.stringify(problem));
  };
}
