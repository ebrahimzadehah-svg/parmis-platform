/* Request limit per client address (kernel/rate-limit, OA-5.2) */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { Database } from '../src/kernel/db';
import { DEFAULT_RATE_LIMIT, RateLimiter, addressKey, rateLimitFromEnv, ruleOf } from '../src/kernel/rate-limit';
import { MODULES } from '../src/modules';

describe('which limit a request counts against', () => {
  it('sign-in and the other public account steps are the strict limit', () => {
    for (const p of ['/api/v1/identity/sessions', '/v1/identity/sessions/current/mfa', '/v1/identity/sessions/current/reauthenticate',
      '/v1/identity/password-resets', '/v1/identity/password-resets/redeem', '/v1/identity/invitations/accept', '/v1/identity/mfa/totp/confirm',
      '/api/v1/console/auth/sessions', '/v1/console/auth/sessions/current/mfa', '/v1/console/auth/setup', '/v1/console/auth/mfa/totp/confirm?x=1'])
      expect(ruleOf('POST', p), p).toBe('auth');
  });
  it('reading, signing out and everything else is the general limit', () => {
    expect(ruleOf('GET', '/api/v1/identity/sessions/current')).toBe('general');
    expect(ruleOf('DELETE', '/v1/identity/sessions/current')).toBe('general');
    expect(ruleOf('POST', '/v1/identity/sessions/current/company')).toBe('general');
    expect(ruleOf('GET', '/v1/identity/sessions')).toBe('general');
    expect(ruleOf('POST', '/v1/hse-quality/incidents')).toBe('general');
    expect(ruleOf('POST', '/v1/identity/sessionsx')).toBe('general');
  });
});

describe('the limiter', () => {
  it('allows up to the limit in a minute, then says how long to wait, then opens again', () => {
    let t = 0;
    const l = new RateLimiter({ auth: 3, general: 10 }, () => t);
    expect([l.hit('a', 'auth'), l.hit('a', 'auth'), l.hit('a', 'auth')]).toEqual([null, null, null]);
    t = 20_000;
    expect(l.hit('a', 'auth')).toBe(40);
    t = 60_000;
    expect(l.hit('a', 'auth')).toBeNull();
  });
  it('counts each address and each limit apart', () => {
    const l = new RateLimiter({ auth: 1, general: 1 }, () => 0);
    expect(l.hit('a', 'auth')).toBeNull();
    expect(l.hit('a', 'auth')).not.toBeNull();
    expect(l.hit('b', 'auth')).toBeNull();
    expect(l.hit('a', 'general')).toBeNull();
  });
  it('keeps at most maxKeys windows', () => {
    const l = new RateLimiter({ auth: 1, general: 1, maxKeys: 100 }, () => 0);
    for (let i = 0; i < 1000; i++) l.hit(`10.0.${i >> 8}.${i & 255}`, 'general');
    expect(l.size).toBeLessThanOrEqual(100);
  });
  it('is on by default, can be tuned and turned off by the environment', () => {
    expect(rateLimitFromEnv({})).toEqual(DEFAULT_RATE_LIMIT);
    expect(rateLimitFromEnv({ PAX_RATE_LIMIT_AUTH: '5', PAX_RATE_LIMIT_GENERAL: 'x' })).toEqual({ auth: 5, general: DEFAULT_RATE_LIMIT.general });
    expect(rateLimitFromEnv({ PAX_RATE_LIMIT: 'OFF' })).toBe(false);
  });
});

/* Database that always fails: the limit answers before any database work */
const offline = new Database(() => { throw new Error('no database in tests'); });

describe('HTTP: an address past its limit gets 429 before any controller runs', () => {
  let app: NestFastifyApplication;
  const warned: unknown[] = [];
  beforeAll(async () => {
    ({ app } = await createApp({
      modules: MODULES, database: offline, logError: () => {}, release: 'test', rateLimit: { auth: 3, general: 6 }, trustProxy: 1,
      logger: { warn: (o: unknown) => warned.push(o), info: () => {}, error: () => {} } as never,
    }));
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => { await app?.close(); });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const inject = (opts: any) => app.getHttpAdapter().getInstance().inject(opts);
  const signIn = (forwarded: string) => inject({ method: 'POST', url: '/api/v1/identity/sessions', headers: { 'x-forwarded-for': forwarded, 'content-type': 'application/json' }, payload: { email: 'nobody@example.invalid', password: 'x' } });

  it('the fourth sign-in of one address in a minute is refused with Retry-After, before any controller runs', async () => {
    for (let i = 0; i < 3; i++) expect((await signIn('198.51.100.1')).statusCode).not.toBe(429);
    const r = await signIn('198.51.100.1');
    expect(r.statusCode).toBe(429);
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    /* DEF-021: no body (the host's HTTP/2 proxy holds a 429 that has one); the code is in a header */
    expect(r.body).toBe('');
    expect(r.headers['x-problem-code']).toBe('rate-limited');
    expect(JSON.stringify(r.headers)).not.toContain('198.51.100.1');
  });
  it('another address is not affected', async () => {
    expect((await signIn('198.51.100.2')).statusCode).not.toBe(429);
  });
  it('a forged X-Forwarded-For before the proxy\'s own entry does not open a new window', async () => {
    expect((await signIn('203.0.113.9, 198.51.100.1')).statusCode).toBe(429);
    expect((await signIn('203.0.113.10, 198.51.100.1')).statusCode).toBe(429);
  });
  it('the general limit is separate and also ends in 429; the warning names the rule, never the address', async () => {
    const health = () => inject({ method: 'GET', url: '/api/v1/platform/health', headers: { 'x-forwarded-for': '198.51.100.3' } });
    for (let i = 0; i < 6; i++) expect((await health()).statusCode).not.toBe(429);
    expect((await health()).statusCode).toBe(429);
    expect(warned).toContainEqual({ rule: 'general' });
  });
  it('when the shared store (database) cannot be reached, the strict limit still holds in memory and says so', async () => {
    expect(warned).toContainEqual({ rule: 'shared-store-down' });
    expect(JSON.stringify(warned)).not.toMatch(/198\.51/);
  });
});

describe('internal audit L-04', () => {
  it('an encoded, doubled or upper-case path is still an auth step; a broken encoding counts as one', () => {
    for (const p of ['/api/v1/identity/session%73', '/api/v1/identity/%73essions', '/api/v1/identity/session%2573', '/api//v1/identity/sessions', '/api/V1/Identity/Sessions', '/api/v1/identity/password-resets%2Fredeem', '/api/v1/identity/sessions%'])
      expect(ruleOf('POST', p), p).toBe('auth');
    expect(ruleOf('POST', '/api/v1/finance/entities')).toBe('general');
  });
  it('an IPv6 /64 counts as one address; IPv4 and mapped IPv4 stay as they are', () => {
    expect(addressKey('2001:db8:1:2:aaaa::1')).toBe(addressKey('2001:db8:1:2:bbbb:cccc:dddd:2'));
    expect(addressKey('2001:db8:1:2::1')).not.toBe(addressKey('2001:db8:1:3::1'));
    expect(addressKey('203.0.113.9')).toBe('203.0.113.9');
    expect(addressKey('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(addressKey(undefined)).toBe('unknown');
  });
});
