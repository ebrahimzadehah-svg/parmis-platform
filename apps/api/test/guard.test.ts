import 'reflect-metadata';
import { Controller, Get, Post, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { resolveEntitlements, type EntitlementSnapshot, type RequestContext } from '@pax/shared';
import { describe, expect, it } from 'vitest';
import { Authenticated, DenyByDefaultGuard, Op, Public, RequirePermission } from '../src/kernel/access';
import { ProblemException } from '../src/kernel/problem';

@Controller('x') class FinanceController {
  @Get() @RequirePermission('finance.voucher.view') list() {}
  @Post() @RequirePermission('finance.voucher.create') create() {}
  @Post('users') @Op('expand') @RequirePermission('finance.voucher.create') invite() {}
  @Get('open') @Public() open() {}
  @Get('mine') @Authenticated() mine() {}
  @Post('mine') @Authenticated() writeMine() {}
  @Post('me') @Authenticated({ self: true }) self() {}
}
@Controller('y') class CoreController { @Get() @RequirePermission('company-core.profile.view') view() {} }

const TENANT = '0190f5a2-0000-7000-8000-00000000000a';
const base = resolveEntitlements({
  tenantStatus: 'active', subscriptionStatus: 'active', overrides: [], features: [], enabledFlags: [], now: new Date(),
  modules: [
    { key: 'company-core', kind: 'platform', availability: 'ga', requires: [], sold: false },
    { key: 'finance', kind: 'business', availability: 'ga', requires: ['company-core'], sold: true },
  ],
  items: [{ code: 'fin', kind: 'module', content: { modules: ['finance'] }, quantity: 1, effectiveFrom: new Date(0), effectiveTo: null }],
});

function run(controller: Function, handler: string, method: string, ctx: Partial<RequestContext>, snapshot: EntitlementSnapshot | null) {
  const guard = new DenyByDefaultGuard(new Reflector(), { snapshot: async () => snapshot },
    new Map<Function, string | null>([[FinanceController, 'finance'], [CoreController, null]]),
    { authorize: async (_c, p) => (p === 'finance.voucher.view' ? 'allowed' : p === 'company-core.profile.view' ? 'no-membership' : 'denied') });
  const actor = { kind: 'user', userId: 'u', channel: 'ui' as const, ...ctx.actor };
  const req = {
    method,
    [Symbol.for('pax.requestContext')]: { requestId: 'r', locale: 'en', startedAt: 0, ...ctx, actor },
    ...(actor.kind === 'user' ? { [Symbol.for('pax.session')]: { sessionId: 's', userId: 'u', tenantId: ctx.tenantId ?? null, aal: 1, mfaPending: false, lastAuthAt: new Date(), token: 't' } } : {}),
  };
  const ec = {
    getHandler: () => (controller.prototype as Record<string, unknown>)[handler],
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return guard.canActivate(ec);
}
const slugOf = async (p: Promise<boolean>) => { try { await p; return 'passed'; } catch (e) { return e instanceof ProblemException ? e.slug : (e as Error).name; } };

describe('global guard: entitlement steps', () => {
  it('public routes need nothing', async () => {
    expect(await run(FinanceController, 'open', 'GET', { actor: { kind: 'anonymous', channel: 'api' } }, null)).toBe(true);
  });
  it('no session: 401 before anything else', async () => {
    expect(await slugOf(run(FinanceController, 'list', 'GET', { actor: { kind: 'anonymous', channel: 'api' }, tenantId: TENANT }, base))).toBe('unauthenticated');
  });
  it('no snapshot: fail closed', async () => {
    expect(await slugOf(run(FinanceController, 'list', 'GET', { tenantId: TENANT }, null))).toBe('tenant-suspended');
  });
  it('module not bought: module-not-entitled; a core route is not module-gated', async () => {
    const noFinance = { ...base, modules: { 'company-core': base.modules['company-core']! } };
    expect(await slugOf(run(FinanceController, 'list', 'GET', { tenantId: TENANT }, noFinance))).toBe('module-not-entitled');
    /* passes the entitlement step; then the membership step answers */
    expect(await slugOf(run(CoreController, 'view', 'GET', { tenantId: TENANT }, noFinance))).toBe('membership-inactive');
  });
  it('subscription mode is checked per operation, with @Op for expand', async () => {
    expect(await slugOf(run(FinanceController, 'list', 'GET', { tenantId: TENANT }, { ...base, accessMode: 'read_only' }))).toBe('passed');
    expect(await slugOf(run(FinanceController, 'list', 'GET', {}, base))).toBe('company-required');
    expect(await slugOf(run(FinanceController, 'create', 'POST', { tenantId: TENANT }, { ...base, accessMode: 'read_only' }))).toBe('subscription-read-only');
    expect(await slugOf(run(FinanceController, 'invite', 'POST', { tenantId: TENANT }, { ...base, accessMode: 'restricted' }))).toBe('subscription-restricted');
    expect(await slugOf(run(FinanceController, 'list', 'GET', { tenantId: TENANT }, { ...base, accessMode: 'none' }))).toBe('tenant-suspended');
  });
  it('steps 5 and 6: permission in some scope allows; otherwise 403 permission-denied', async () => {
    expect(await run(FinanceController, 'list', 'GET', { tenantId: TENANT }, base)).toBe(true);
    expect(await slugOf(run(FinanceController, 'create', 'POST', { tenantId: TENANT }, base))).toBe('permission-denied');
  });
  it('AU-P1: an @Authenticated route on company data obeys the subscription; a self-service one does not', async () => {
    expect(await slugOf(run(FinanceController, 'mine', 'GET', { tenantId: TENANT }, { ...base, accessMode: 'read_only' }))).toBe('passed');
    expect(await slugOf(run(FinanceController, 'writeMine', 'POST', { tenantId: TENANT }, { ...base, accessMode: 'read_only' }))).toBe('subscription-read-only');
    expect(await slugOf(run(FinanceController, 'mine', 'GET', { tenantId: TENANT }, { ...base, accessMode: 'export_only' }))).toBe('subscription-inactive');
    expect(await slugOf(run(FinanceController, 'mine', 'GET', { tenantId: TENANT }, { ...base, modules: { 'company-core': base.modules['company-core']! } }))).toBe('module-not-entitled');
    expect(await slugOf(run(FinanceController, 'mine', 'GET', {}, base))).toBe('company-required');
    expect(await slugOf(run(FinanceController, 'self', 'POST', { tenantId: TENANT }, { ...base, accessMode: 'export_only' }))).toBe('passed');
    expect(await slugOf(run(FinanceController, 'self', 'POST', {}, null))).toBe('passed');
  });
});
