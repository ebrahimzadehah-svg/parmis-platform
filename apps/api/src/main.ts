import 'reflect-metadata';
import { Controller, Get, Inject, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql, type Kysely } from 'kysely';
import { compute, dn2iso, iso2dn } from '@parmis/domain';
import { loadEnv } from './env';
import { createDb, migrator } from './db';
import { demoProject } from './demo-project';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';

process.on('uncaughtException', (e) => { logFatal(e); process.exit(1); });
loadEnv();
const BOOT = { at: new Date().toISOString(), readyMs: 0 };
const DB = Symbol('DB');

@Controller()
class SpikeController {
  constructor(@Inject(DB) private readonly db: Kysely<any>) {}

  @Get('health')
  async health() {
    const [row] = (await sql<{ v: string; cs: string; mode: string }>`SELECT VERSION() v, @@character_set_database cs, @@SESSION.sql_mode mode`.execute(this.db)).rows;
    const done = (await migrator(this.db).getMigrations()).filter(m => m.executedAt).map(m => m.name);
    return { ok: true, node: process.version, pid: process.pid, bootAt: BOOT.at, bootReadyMs: BOOT.readyMs, uptimeS: Math.round(process.uptime()),
      memMB: Math.round(process.memoryUsage().rss / 1048576), db: { version: row.v, charset: row.cs, sqlMode: row.mode }, migrations: done };
  }

  /* domain package running in the server: same code as the golden-master tests */
  @Get('cpm')
  cpm() {
    const t0 = performance.now(); const R = compute(demoProject() as any, iso2dn('2026-01-03'));
    return { ms: Math.round((performance.now() - t0) * 100) / 100, projEnd: dn2iso(R.projEnd),
      critical: R.T.filter((_t: any, i: number) => { const c: any = R.C[i]; return !c.sum && c.crit; }).map((t: any) => t.id) };
  }

  /* ADR-011 layer 3: a row of tenant B must not be able to reference a row of tenant A */
  @Get('tenancy-check')
  async tenancy() {
    let rejected = false, code = '';
    await this.db.transaction().execute(async trx => {
      const a = crypto.randomUUID(), b = crypto.randomUUID(), pa = crypto.randomUUID();
      await trx.insertInto('spike_tenants').values([{ id: a, name: 'A' }, { id: b, name: 'B' }]).execute();
      await trx.insertInto('spike_items').values({ tenant_id: a, id: pa, parent_id: null, title: 'parent in A' }).execute();
      try { await trx.insertInto('spike_items').values({ tenant_id: b, id: crypto.randomUUID(), parent_id: pa, title: 'child in B -> parent in A' }).execute(); }
      catch (e: any) { rejected = true; code = e && e.code; }
      throw Object.assign(new Error('rollback'), { rollback: true });
    }).catch((e: any) => { if (!e.rollback) throw e; });
    return { crossTenantReferenceRejected: rejected, code };
  }

  @Get('jobs')
  async jobs() {
    return this.db.selectFrom('spike_jobs').select(['id', 'kind', 'status', 'result', 'created_at', 'done_at']).orderBy('id', 'desc').limit(5).execute();
  }
}

@Module({ controllers: [SpikeController], providers: [{ provide: DB, useFactory: () => createDb() }] })
class AppModule {}

async function bootstrap() {
  /* Passenger mounts the app under /api; strip the prefix so routes are the same everywhere */
  const adapter = new FastifyAdapter({ trustProxy: true, rewriteUrl: (req: { url?: string }) => ((req.url || '/').replace(/^\/api(?=\/|\?|$)/, '') || '/') });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, { logger: ['error', 'warn'] });
  if (typeof (globalThis as any).PhusionPassenger !== 'undefined') {
    /* Passenger allows exactly one listen() and supplies the socket itself.
       Fastify's own listen() on 'localhost' opens one socket per address (IPv4 + IPv6), which Passenger rejects. */
    await app.init();
    const fastify = app.getHttpAdapter().getInstance();
    await fastify.ready();
    fastify.server.listen('passenger');
  } else {
    await app.listen(Number(process.env.PORT) || 3000, process.env.HOST || '127.0.0.1');
  }
  BOOT.readyMs = Math.round(process.uptime() * 1000);
}

/* On shared hosting the Passenger log is not readable by the account, so startup failures go to our own log folder */
function logFatal(err: unknown) {
  const line = `${new Date().toISOString()} pid ${process.pid} FATAL ${err instanceof Error ? err.stack : String(err)}\n`;
  try { appendFileSync(process.env.PARMIS_LOG_FILE || resolve(__dirname, '../../logs/api-error.log'), line); } catch { /* ignore */ }
  process.stderr.write(line);
}
bootstrap().catch((e) => { logFatal(e); process.exit(1); });
