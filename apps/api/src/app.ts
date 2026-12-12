/* Builds the Nest application from the module registry. Shared by main.ts and the tests. */
import { sessionCookieName } from './kernel/request-context';
import 'reflect-metadata';
import { Module, type Provider, type Type } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR, NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { assertRoutesDeclareAccess, DenyByDefaultGuard } from './kernel/access';
import { BOOT_INFO, type BootInfo } from './kernel/boot-info';
import { Database } from './kernel/db';
import type { PaxModule } from './kernel/module';
import { buildRegistry, type Registry } from './kernel/module-registry';
import { IdempotencyInterceptor } from './kernel/idempotency';
import { mailerFromEnv } from './kernel/mailer';
import { storageFromEnv, type FileStorage } from './kernel/storage';
import { ProblemFilter, toProblem, type ErrorLogger } from './kernel/problem';
import type { Logger } from './kernel/logger';
import { attachContext, contextOf } from './kernel/request-context';
import { rateLimitHook, SharedWindows, type RateLimitConfig } from './kernel/rate-limit';
import { CONTROLLER_ENTITLEMENTS, ENTITLEMENT_SOURCE, FILE_STORAGE, MAILER, MODULE_REQUIREMENTS, PERMISSION_CATALOGUE, PERMISSION_ENGINE, REGISTRY, SESSION_RESOLVER, type Mailer, type SessionResolver } from './kernel/tokens';

export interface AppOptions {
  modules: readonly PaxModule[];
  database?: Database;
  logError: ErrorLogger;
  release?: string;
  mailer?: Mailer;
  /* Tests: files in memory instead of ~/sites/<env>/storage */
  storage?: FileStorage;
  /* Structured log (kernel/logger); without it only errors go to logError */
  logger?: Logger;
  /* Tests only: replaces the identity module's session lookup */
  sessionResolver?: SessionResolver;
  /* Requests per client address (kernel/rate-limit); main.ts turns it on, tests and the selftest pass their own */
  rateLimit?: RateLimitConfig | false;
  /* false: the strict limit counts in memory only (tests without a database) */
  rateLimitShared?: boolean;
  /* Which X-Forwarded-For hops to believe for the client address: true = all (default), a number = that many proxies */
  trustProxy?: boolean | number;
}

/* The Nest module of this build; used by the HTTP app and by Cron (application context, no HTTP) */
export function buildAppModule(opts: AppOptions): { AppModule: Type<unknown>; registry: Registry } {
  const registry = buildRegistry(opts.modules);
  const controllers = registry.modules.flatMap((m) => m.controllers ?? []) as Type<unknown>[];
  assertRoutesDeclareAccess(controllers, registry.permissions);

  const boot: BootInfo = {
    release: opts.release ?? process.env.PAX_RELEASE ?? 'dev',
    bootAt: new Date().toISOString(),
    modules: registry.modules.map((m) => `${m.manifest.id}@${m.manifest.version}`),
  };
  const moduleProviders = registry.modules.flatMap((m) => m.providers ?? []);
  const provided = (token: symbol) => moduleProviders.some((p) => typeof p === 'object' && 'provide' in p && p.provide === token);
  const providers: Provider[] = [
    { provide: Database, useValue: opts.database ?? new Database() },
    { provide: BOOT_INFO, useValue: boot },
    { provide: REGISTRY, useValue: registry },
    { provide: MAILER, useValue: opts.mailer ?? mailerFromEnv() },
    { provide: FILE_STORAGE, useValue: opts.storage ?? storageFromEnv() },
    { provide: APP_GUARD, useClass: DenyByDefaultGuard },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: MODULE_REQUIREMENTS, useValue: new Map(registry.modules.map((m) => [m.manifest.id, m.manifest.dependsOn.required])) },
    {
      provide: CONTROLLER_ENTITLEMENTS,
      useValue: new Map(registry.modules.flatMap((m) => (m.controllers ?? []).map((c) => [c, m.manifest.entitlement?.split(':')[0] ?? null] as const))),
    },
    /* Without a platform module nothing is entitled (fail closed) */
    ...(provided(ENTITLEMENT_SOURCE) ? [] : [{ provide: ENTITLEMENT_SOURCE, useValue: { snapshot: async () => null } }]),
    { provide: PERMISSION_CATALOGUE, useValue: { all: registry.permissions, sensitive: registry.sensitivePermissions } },
    /* Without company-core nobody holds any permission (deny by default) */
    ...(provided(PERMISSION_ENGINE) ? [] : [{ provide: PERMISSION_ENGINE, useValue: { authorize: async () => 'no-membership' } }]),
    /* Without an identity module there are no sessions */
    ...(provided(SESSION_RESOLVER) && !opts.sessionResolver ? [] : [{ provide: SESSION_RESOLVER, useValue: opts.sessionResolver ?? { resolve: async () => null } }]),
    ...moduleProviders.filter((p) => !(opts.sessionResolver && typeof p === 'object' && 'provide' in p && p.provide === SESSION_RESOLVER)),
  ];

  @Module({ controllers, providers })
  class AppModule {}
  return { AppModule, registry };
}

export async function createApp(opts: AppOptions): Promise<{ app: NestFastifyApplication; registry: Registry }> {
  const { AppModule, registry } = buildAppModule(opts);

  /* Passenger mounts the app under /api; strip the prefix so routes are the same everywhere */
  const adapter = new FastifyAdapter({
    /* A number of proxies becomes "believe that many hops": the socket and the entries our own proxies appended */
    trustProxy: typeof opts.trustProxy === 'number' ? ((_addr: string, hop: number) => hop < (opts.trustProxy as number)) : (opts.trustProxy ?? true),
    bodyLimit: 1_048_576,
    rewriteUrl: (req: { url?: string }) => ((req.url || '/').replace(/^\/api(?=\/|\?|$)/, '') || '/'),
  });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, { logger: ['error', 'warn'] });
  const fastify = app.getHttpAdapter().getInstance();
  /* File uploads (documents): the raw bytes, never parsed; the service checks size, type and quota (SECURITY_ARCHITECTURE 7-5) */
  /* internal audit R-02: a raw body (up to 50 MB) is read only on the upload route; any other route refuses it before a
     byte is read, so no anonymous request can make the server read 50 MB */
  const RAW_ROUTES = /^\/(api\/)?v1\/documents\/uploads(\?|$)/;
  fastify.addContentTypeParser('application/octet-stream', (req, payload, done) => {
    if (!RAW_ROUTES.test(req.url)) { done(Object.assign(new Error('A raw body is accepted only for uploads'), { statusCode: 415 }), undefined); return; }
    /* audit recheck of R-02: no session cookie and no Authorization header: answered 401 before a byte of the upload is read */
    const h = req.headers as Record<string, string | undefined>;
    if (!h.authorization && !(h.cookie ?? '').split(';').some((c) => c.trim().startsWith(`${sessionCookieName()}=`))) { done(Object.assign(new Error('Sign-in required'), { statusCode: 401 }), undefined); return; }
    const chunks: Buffer[] = []; let size = 0; let failed = false;
    payload.on('data', (c: Buffer) => {
      if (failed) return;
      size += c.length;
      if (size > 52_428_800) { failed = true; done(Object.assign(new Error('The file is larger than 50 MB'), { statusCode: 413 }), undefined); payload.destroy(); return; }
      chunks.push(c);
    });
    payload.on('end', () => { if (!failed) done(null, Buffer.concat(chunks)); });
    payload.on('error', (e: Error) => { if (!failed) { failed = true; done(e, undefined); } });
  });
  /* A flood of one address is answered before any controller or guard runs (after the body is read: see kernel/rate-limit) */
  if (opts.rateLimit) {
    const database = app.get(Database);
    const shared = opts.rateLimitShared === false ? undefined : new SharedWindows(() => database.platform(), opts.rateLimit);
    fastify.addHook('preValidation', rateLimitHook(opts.rateLimit, (rule) => opts.logger?.warn({ rule }, rule === 'shared-store-down' ? 'rate limit store unavailable' : 'rate limited'), undefined, shared) as never);
  }
  const sessions = app.get<SessionResolver>(SESSION_RESOLVER);
  /* Errors here happen before Nest's filters run, so the hook answers with the problem itself */
  fastify.addHook('onRequest', async (req, reply) => {
    try { await attachContext(req as never, reply, sessions); }
    catch (err) {
      let requestId = 'unknown';
      try { requestId = contextOf(req).requestId; } catch { /* not reached */ }
      const problem = toProblem(err, requestId);
      if (problem.status >= 500) opts.logError(requestId, err);
      return reply.status(problem.status).header('content-type', 'application/problem+json').send(JSON.stringify(problem));
    }
  });
  /* API responses are data, never pages: not cached, not framed, no content of their own to run (API_STRATEGY; ST-11) */
  fastify.addHook('onSend', async (_req, reply, payload) => {
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
    if (!reply.hasHeader('content-security-policy')) reply.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    reply.header('x-content-type-options', 'nosniff');
    reply.header('cross-origin-resource-policy', 'same-origin');
    /* DEF-021: the host's front proxy holds a 429 that carries a body over HTTP/2, so the client waits for nothing. A 429
       goes out without a body; its problem code is in a header and Retry-After stays, so the apps still say why and
       how long to wait */
    if (reply.statusCode === 429 && payload !== null && payload !== undefined && payload !== '') {
      let code = 'rate-limited';
      try { code = String((JSON.parse(String(payload)) as { type?: string }).type ?? '').split('/').pop() || code; } catch { /* not a problem body */ }
      reply.header('x-problem-code', code).removeHeader('content-type');
      return '';
    }
    return payload;
  });
  /* One line per request: id, method, path without query, status, duration, company and user ids; never a body or an IP */
  if (opts.logger) {
    const log = opts.logger;
    fastify.addHook('onResponse', async (req, reply) => {
      let c: ReturnType<typeof contextOf> | undefined;
      try { c = contextOf(req); } catch { /* the context hook did not run */ }
      log.info({
        requestId: c?.requestId, method: req.method, path: (req.url ?? '').split('?')[0], status: reply.statusCode, ms: Math.round(reply.elapsedTime),
        tenantId: c?.tenantId ?? undefined, userId: c?.actor.kind === 'user' ? c.actor.userId : undefined,
      }, 'request');
    });
  }
  app.useGlobalFilters(new ProblemFilter(opts.logError));
  /* Unknown routes: Nest's 404 goes through the filter as a problem response */
  await app.init();
  return { app, registry };
}
