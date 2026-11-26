import { Controller, Get, Post, Body } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app';
import { Public, RequirePermission, assertRoutesDeclareAccess } from '../src/kernel/access';
import { Database } from '../src/kernel/db';
import { Ctx } from '../src/kernel/request-context';
import { ZodPipe } from '../src/kernel/validation';
import { MODULES } from '../src/modules';
import type { RequestContext } from '@pax/shared';

const echoBody = z.object({ name: z.string().min(1) });

@Controller('v1/search/probe')
class ProbeController {
  @Get('public') @Public()
  pub(@Ctx() ctx: RequestContext) { return { channel: ctx.actor.channel, locale: ctx.locale, hasId: ctx.requestId.length > 0 }; }

  @Get('secret') @RequirePermission('search.probe.view')
  secret() { return { leaked: true }; }

  @Post('echo') @Public()
  echo(@Body(new ZodPipe(echoBody)) body: z.infer<typeof echoBody>) { return body; }

  @Get('boom') @Public()
  boom(): never { throw new Error('SELECT * FROM secret_table'); }
}

@Controller('v1/search/undeclared')
class UndeclaredController { @Get() handler() { return 1; } }

const probeModule = {
  manifest: { id: 'search', version: '0.0.0', kind: 'shared-service', tablePrefix: 'srch_', entitlement: null, permissions: ['search.probe.view'] },
  controllers: [ProbeController],
} as const;

/* Database that always fails: health must still answer */
const offline = new Database(() => { throw new Error('no database in tests'); });
const logged: string[] = [];

let app: NestFastifyApplication;
beforeAll(async () => {
  ({ app } = await createApp({ modules: [...MODULES, probeModule as never], database: offline, logError: (id) => logged.push(id), release: 'test' }));
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => { await app?.close(); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const inject = (opts: any) => app.getHttpAdapter().getInstance().inject(opts);

describe('HTTP kernel', () => {
  it('health answers without a database and reports modules and release', async () => {
    const r = await inject({ method: 'GET', url: '/api/v1/platform/health' });
    expect(r.statusCode).toBe(200);
    const body = r.json();
    expect(body).toMatchObject({ ok: false, release: 'test', db: { ok: false } });
    expect(body.modules).toContain('platform@0.1.0');
    expect(JSON.stringify(body)).not.toMatch(/password|DB_|secret/i);
  });

  it('strips the /api prefix so routes are identical under Passenger and locally', async () => {
    expect((await inject({ method: 'GET', url: '/v1/platform/health' })).statusCode).toBe(200);
  });

  it('builds a request context with a server-generated id, echoed in x-request-id', async () => {
    const r = await inject({ method: 'GET', url: '/v1/search/probe/public', headers: { 'accept-language': 'fr-FR,fa;q=0.8', 'x-request-id': 'attacker' } });
    expect(r.json()).toEqual({ channel: 'api', locale: 'fr', hasId: true });
    expect(r.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('denies by default: a permission route without a session is 401 problem+json', async () => {
    const r = await inject({ method: 'GET', url: '/v1/search/probe/secret' });
    expect(r.statusCode).toBe(401);
    expect(r.headers['content-type']).toContain('application/problem+json');
    expect(r.json()).toMatchObject({ status: 401, type: expect.stringContaining('unauthenticated') });
    expect(r.body).not.toContain('leaked');
  });

  it('unknown routes are 404 problem+json', async () => {
    const r = await inject({ method: 'GET', url: '/v1/nothing-here' });
    expect(r.statusCode).toBe(404);
    expect(r.headers['content-type']).toContain('application/problem+json');
  });

  it('validation errors are 400 with field issues', async () => {
    const r = await inject({ method: 'POST', url: '/v1/search/probe/echo', payload: { name: '' } });
    expect(r.statusCode).toBe(400);
    expect(r.json().errors[0].path).toBe('name');
    const ok = await inject({ method: 'POST', url: '/v1/search/probe/echo', payload: { name: 'PAX' } });
    expect(ok.json()).toEqual({ name: 'PAX' });
  });

  it('internal errors leak nothing and are logged with the request id', async () => {
    const r = await inject({ method: 'GET', url: '/v1/search/probe/boom' });
    expect(r.statusCode).toBe(500);
    expect(r.body).not.toContain('secret_table');
    expect(logged).toContain(r.json().requestId);
  });
});

describe('route access boot check', () => {
  it('refuses a route without @Public or @RequirePermission', () => {
    expect(() => assertRoutesDeclareAccess([UndeclaredController], [])).toThrow(/UndeclaredController.handler: no @Public/);
  });
  it('refuses a permission no manifest declares', () => {
    expect(() => assertRoutesDeclareAccess([ProbeController], [])).toThrow(/search.probe.view is not declared/);
  });
  it('refuses to boot the app when a route is undeclared', async () => {
    const bad = { ...probeModule, controllers: [UndeclaredController] };
    await expect(createApp({ modules: [...MODULES, bad as never], database: offline, logError: () => {} })).rejects.toThrow(/route access check failed/);
  });

});

describe('security headers on every API answer (ST-11)', () => {
  it('no-store, a deny-all CSP, nosniff and same-origin resources, also on errors', async () => {
    for (const url of ['/v1/search/probe/public', '/v1/does-not-exist']) {
      const r = await app.getHttpAdapter().getInstance().inject({ method: 'GET', url });
      expect(r.headers['cache-control']).toBe('no-store');
      expect(r.headers['content-security-policy']).toContain("default-src 'none'");
      expect(r.headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      expect(r.headers['cross-origin-resource-policy']).toBe('same-origin');
    }
  });
});
