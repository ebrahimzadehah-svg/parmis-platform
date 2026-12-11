import { Body, Controller, Get, Post } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { RequestContext } from '@pax/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { Authenticated, Public, StepUp } from '../src/kernel/access';
import { csrfTokenFor } from '../src/kernel/crypto';
import { Database } from '../src/kernel/db';
import { Ctx } from '../src/kernel/request-context';
import type { ResolvedSession } from '../src/kernel/tokens';
import { platformModule } from '../src/modules/platform';

@Controller('v1/company-core/self')
class SelfController {
  @Get() @Authenticated({ self: true }) me(@Ctx() ctx: RequestContext) { return { actor: ctx.actor, tenantId: ctx.tenantId ?? null }; }
  @Post() @Authenticated({ self: true }) change(@Body() b: unknown) { return { ok: true, b }; }
  @Post('second-factor') @Authenticated({ allowMfaPending: true, self: true }) second() { return { ok: true }; }
  @Post('sensitive') @Authenticated({ self: true }) @StepUp() sensitive() { return { ok: true }; }
  @Post('open') @Public() open() { return { ok: true }; }
}

const T = { full: 'A'.repeat(43), pending: 'B'.repeat(43), stale: 'C'.repeat(43) };
const base: ResolvedSession = { sessionId: 's1', userId: 'u1', tenantId: null, aal: 2, mfaPending: false, lastAuthAt: new Date() };
const sessions: Record<string, ResolvedSession> = {
  [T.full]: { ...base, tenantId: '0190f5a2-0000-7000-8000-00000000000a' },
  [T.pending]: { ...base, aal: 1, mfaPending: true },
  [T.stale]: { ...base, lastAuthAt: new Date(Date.now() - 11 * 60_000) },
};
const probe = { manifest: { id: 'company-core', version: '0.0.0', kind: 'platform', tablePrefix: 'core_', entitlement: null }, controllers: [SelfController] } as const;

let app: NestFastifyApplication;
beforeAll(async () => {
  ({ app } = await createApp({
    modules: [platformModule, probe as never], database: new Database(() => { throw new Error('no db'); }), logError: () => {},
    sessionResolver: { resolve: async (t) => sessions[t] ?? null },
  }));
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => { await app?.close(); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const inject = (o: any) => app.getHttpAdapter().getInstance().inject({ ...o, headers: { host: 'staging.pax-parmis.fr', ...o.headers } });
const cookie = (t: string) => ({ cookie: `__Host-pax_sid=${t}` });
const same = { origin: 'https://staging.pax-parmis.fr' };

describe('session cookie and context', () => {
  it('no cookie: 401 problem on an authenticated route', async () => {
    const r = await inject({ method: 'GET', url: '/v1/company-core/self' });
    expect(r.statusCode).toBe(401);
    expect(r.json().type).toContain('unauthenticated');
  });
  it('a valid cookie makes the request a user request with the session tenant', async () => {
    const r = await inject({ method: 'GET', url: '/v1/company-core/self', headers: cookie(T.full) });
    expect(r.json()).toEqual({ actor: { kind: 'user', userId: 'u1', channel: 'ui' }, tenantId: '0190f5a2-0000-7000-8000-00000000000a' });
  });
  it('an unknown cookie is treated as signed out', async () => {
    expect((await inject({ method: 'GET', url: '/v1/company-core/self', headers: cookie('Z'.repeat(43)) })).statusCode).toBe(401);
  });
  it('the tenant cannot be chosen by a header', async () => {
    const r = await inject({ method: 'GET', url: '/v1/company-core/self', headers: { ...cookie(T.pending.replace(/B/g, 'A')), 'x-tenant-id': 'evil' } });
    expect(r.json().tenantId).toBe('0190f5a2-0000-7000-8000-00000000000a');
  });
});

describe('CSRF and origin (7-2)', () => {
  it('refuses a foreign Origin and cross-site fetches even on public routes', async () => {
    expect((await inject({ method: 'POST', url: '/v1/company-core/self/open', headers: { origin: 'https://evil.example' } })).statusCode).toBe(403);
    expect((await inject({ method: 'POST', url: '/v1/company-core/self/open', headers: { 'sec-fetch-site': 'cross-site' } })).statusCode).toBe(403);
    expect((await inject({ method: 'POST', url: '/v1/company-core/self/open', headers: same })).statusCode).toBe(201);
  });
  it('with a session: needs the CSRF token bound to it, and an Origin or Referer', async () => {
    const r1 = await inject({ method: 'POST', url: '/v1/company-core/self', headers: { ...cookie(T.full), ...same }, payload: {} });
    expect(r1.statusCode).toBe(403);
    expect(r1.json().type).toContain('csrf');
    const wrong = await inject({ method: 'POST', url: '/v1/company-core/self', headers: { ...cookie(T.full), ...same, 'x-csrf-token': csrfTokenFor(T.stale) }, payload: {} });
    expect(wrong.statusCode).toBe(403);
    const ok = await inject({ method: 'POST', url: '/v1/company-core/self', headers: { ...cookie(T.full), ...same, 'x-csrf-token': csrfTokenFor(T.full) }, payload: {} });
    expect(ok.statusCode).toBe(201);
    const viaReferer = await inject({ method: 'POST', url: '/v1/company-core/self', headers: { ...cookie(T.full), referer: 'https://staging.pax-parmis.fr/app', 'x-csrf-token': csrfTokenFor(T.full) }, payload: {} });
    expect(viaReferer.statusCode).toBe(201);
    const noOrigin = await inject({ method: 'POST', url: '/v1/company-core/self', headers: { ...cookie(T.full), 'x-csrf-token': csrfTokenFor(T.full) }, payload: {} });
    expect(noOrigin.statusCode).toBe(403);
  });
});

describe('second factor and step-up', () => {
  const post = (url: string, t: string) => inject({ method: 'POST', url, headers: { ...cookie(t), ...same, 'x-csrf-token': csrfTokenFor(t) }, payload: {} });
  it('a session waiting for its second factor reaches only the second-factor routes', async () => {
    expect((await post('/v1/company-core/self', T.pending)).json().type).toContain('mfa-required');
    expect((await post('/v1/company-core/self/second-factor', T.pending)).statusCode).toBe(201);
  });
  it('step-up routes need an authentication within 10 minutes', async () => {
    const r = await post('/v1/company-core/self/sensitive', T.stale);
    expect(r.statusCode).toBe(401);
    expect(r.json().type).toContain('reauthentication-required');
    expect((await post('/v1/company-core/self/sensitive', T.full)).statusCode).toBe(201);
  });
});
