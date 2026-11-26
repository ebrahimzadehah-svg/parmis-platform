/* Run by Cron every minute (no persistent worker on this host, ADR-007, INFRASTRUCTURE_STRATEGY 4):
   boots the application context without HTTP, runs the cron tasks due this minute (outbox dispatch, job queue, audit
   seals, clean-up) within a 50-second budget, then exits. Overlapping runs are safe: claims and seals are conditional. */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildAppModule } from './app';
import { envHome, loadEnv, releaseId } from './kernel/env';
import type { Get } from './kernel/module';
import { MODULES } from './modules';

loadEnv();
const BUDGET_MS = 50_000;

function log(line: string) {
  try { appendFileSync(process.env.PARMIS_CRON_LOG || resolve(envHome(), 'logs/cron.log'), `${new Date().toISOString()} ${line}\n`); } catch { /* ignore */ }
}

(async () => {
  const started = Date.now();
  const { AppModule, registry } = buildAppModule({ modules: MODULES, release: releaseId(), logError: (id, e) => log(`ERROR ${id} ${String(e)}`) });
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const get: Get = <T>(token: unknown) => app.get(token as never) as T;
  const minute = Math.floor(started / 60_000);
  const ran: string[] = [];
  try {
    for (const task of registry.cronTasks) {
      if (minute % task.everyMinutes !== 0) continue;
      if (Date.now() - started > BUDGET_MS) { log(`budget exhausted before ${task.name}`); break; }
      try { await task.run(get); ran.push(task.name); }
      catch (e) { log(`FAILED ${task.name}: ${(e as Error).stack ?? String(e)}`); }
    }
  } finally {
    await app.close();
  }
  if (process.env.PAX_CRON_VERBOSE) console.log(`cron: ${ran.join(', ')} in ${Date.now() - started} ms`);
  process.exit(0);
})().catch((e) => { log(`FATAL ${(e as Error).stack ?? String(e)}`); process.exit(1); });
