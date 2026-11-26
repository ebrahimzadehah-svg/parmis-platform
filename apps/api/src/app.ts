/* Builds the Nest application from the module registry. Shared by main.ts and the tests. */
import 'reflect-metadata';
import { Module, type Provider, type Type } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { assertRoutesDeclareAccess, DenyByDefaultGuard } from './kernel/access';
import { BOOT_INFO, type BootInfo } from './kernel/boot-info';
import { Database } from './kernel/db';
import type { PaxModule } from './kernel/module';
import { buildRegistry, type Registry } from './kernel/module-registry';
import { mailerFromEnv } from './kernel/mailer';
import { ProblemFilter, toProblem, type ErrorLogger } from './kernel/problem';
import { attachContext, contextOf } from './kernel/request-context';
import { CONTROLLER_ENTITLEMENTS, ENTITLEMENT_SOURCE, MAILER, MODULE_REQUIREMENTS, SESSION_RESOLVER, type Mailer, type SessionResolver } from './kernel/tokens';

export interface AppOptions {
  modules: readonly PaxModule[];
  database?: Database;
  logError: ErrorLogger;
  release?: string;
  mailer?: Mailer;
  /* Tests only: replaces the identity module's session lookup */
  sessionResolver?: SessionResolver;
}

export async function createApp(opts: AppOptions): Promise<{ app: NestFastifyApplication; registry: Registry }> {
  const registry = buildRegistry(opts.modules);
  const controllers = registry.modules.flatMap((m) => m.controllers ?? []) as Type<unknown>[];
  assertRoutesDeclareAccess(controllers, registry.permissions);

  const boot: BootInfo = {
    release: opts.release ?? process.env.PAX_RELEASE ?? 'dev',
    bootAt: new Date().toISOString(),
    modules: registry.modules.map((m) => `${m.manifest.id}@${m.manifest.version}`),
  };
  const providers: Provider[] = [
    { provide: Database, useValue: opts.database ?? new Database() },
    { provide: BOOT_INFO, useValue: boot },
    { provide: MAILER, useValue: opts.mailer ?? mailerFromEnv() },
    { provide: APP_GUARD, useClass: DenyByDefaultGuard },
    { provide: MODULE_REQUIREMENTS, useValue: new Map(registry.modules.map((m) => [m.manifest.id, m.manifest.dependsOn.required])) },
    {
      provide: CONTROLLER_ENTITLEMENTS,
      useValue: new Map(registry.modules.flatMap((m) => (m.controllers ?? []).map((c) => [c, m.manifest.entitlement?.split(':')[0] ?? null] as const))),
    },
    /* Without a platform module nothing is entitled (fail closed) */
    ...(registry.byId.has('platform') ? [] : [{ provide: ENTITLEMENT_SOURCE, useValue: { snapshot: async () => null } }]),
    /* Without an identity module there are no sessions */
    ...(registry.byId.has('identity') && !opts.sessionResolver ? [] : [{ provide: SESSION_RESOLVER, useValue: opts.sessionResolver ?? { resolve: async () => null } }]),
    ...registry.modules.flatMap((m) => m.providers ?? []),
  ];

  @Module({ controllers, providers })
  class AppModule {}

  /* Passenger mounts the app under /api; strip the prefix so routes are the same everywhere */
  const adapter = new FastifyAdapter({
    trustProxy: true,
    bodyLimit: 1_048_576,
    rewriteUrl: (req: { url?: string }) => ((req.url || '/').replace(/^\/api(?=\/|\?|$)/, '') || '/'),
  });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, { logger: ['error', 'warn'] });
  const fastify = app.getHttpAdapter().getInstance();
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
  app.useGlobalFilters(new ProblemFilter(opts.logError));
  /* Unknown routes: Nest's 404 goes through the filter as a problem response */
  await app.init();
  return { app, registry };
}
