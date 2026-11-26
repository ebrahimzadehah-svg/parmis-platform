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
import { ProblemFilter, type ErrorLogger } from './kernel/problem';
import { attachContext } from './kernel/request-context';

export interface AppOptions {
  modules: readonly PaxModule[];
  database?: Database;
  logError: ErrorLogger;
  release?: string;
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
    { provide: APP_GUARD, useClass: DenyByDefaultGuard },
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
  fastify.addHook('onRequest', async (req, reply) => { attachContext(req as never, reply); });
  app.useGlobalFilters(new ProblemFilter(opts.logError));
  /* Unknown routes: Nest's 404 goes through the filter as a problem response */
  await app.init();
  return { app, registry };
}
