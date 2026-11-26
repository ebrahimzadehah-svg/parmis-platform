/* PHASE4_PLAN 4.1 / ADR-028: the console and the customer application are separate builds of the same code. */
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { CONSOLE_MODULES } from '../src/console-modules';
import { Database } from '../src/kernel/db';
import { SESSION_RESOLVER } from '../src/kernel/tokens';
import { MODULES } from '../src/modules';
import { StaffService } from '../src/modules/platform/public-api';
import type { Type } from '@nestjs/common';

/* Full route paths from Nest's metadata (controller prefix + handler path) */
const pathsOf = (mods: typeof MODULES) => mods.flatMap((m) => ((m.controllers ?? []) as Type<unknown>[]).flatMap((c) => {
  const prefix = String(Reflect.getMetadata('path', c) ?? '');
  return Object.getOwnPropertyNames(c.prototype).filter((k) => k !== 'constructor').flatMap((k) => {
    const h = (c.prototype as Record<string, unknown>)[k];
    const sub = typeof h === 'function' ? Reflect.getMetadata('path', h) as string | undefined : undefined;
    return sub === undefined ? [] : [`/${prefix}/${sub}`.replace(/\/+/g, '/').replace(/\/$/, '')];
  });
}));
const resolvers = (mods: typeof MODULES) => mods.flatMap((m) => (m.providers ?? []).filter((p) => typeof p === 'object' && 'provide' in p && p.provide === SESSION_RESOLVER));

describe('console build separation', () => {
  it('the console exposes only its own routes and the health probe', () => {
    const paths = pathsOf(CONSOLE_MODULES);
    expect(paths.length).toBeGreaterThan(5);
    expect(paths.filter((p) => !p.startsWith('/v1/console/') && p !== '/v1/platform/health')).toEqual([]);
  });
  it('the customer application has no console route', () => {
    expect(pathsOf(MODULES).filter((p) => p.startsWith('/v1/console'))).toEqual([]);
  });
  it('console sessions come only from staff accounts', () => {
    const r = resolvers(CONSOLE_MODULES);
    expect(r).toHaveLength(1);
    expect((r[0] as { useExisting?: unknown }).useExisting).toBe(StaffService);
  });
  it('the console app answers 404 for customer routes and 401 without a staff session', async () => {
    const { app } = await createApp({ modules: CONSOLE_MODULES, database: new Database(() => { throw new Error('no db'); }), logError: () => undefined, release: 'test' });
    const http = app.getHttpAdapter().getInstance();
    await http.ready();
    expect((await http.inject({ method: 'GET', url: '/v1/identity/sessions/current' })).statusCode).toBe(404);
    expect((await http.inject({ method: 'GET', url: '/v1/company-core/projects' })).statusCode).toBe(404);
    expect((await http.inject({ method: 'GET', url: '/v1/console/me' })).statusCode).toBe(401);
    await app.close();
  });
});
