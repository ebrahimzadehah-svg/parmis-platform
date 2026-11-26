/* Run by Cron every minute (no persistent worker on this host, ADR-007, INFRASTRUCTURE_STRATEGY 4):
   boots the application context without HTTP, runs the cron tasks due this minute (outbox dispatch, job queue, audit
   seals, clean-up) within a 50-second budget, then exits. Overlapping runs are safe: claims and seals are conditional. */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { resolve } from 'node:path';
import { buildAppModule } from './app';
import { envHome, loadEnv, releaseId } from './kernel/env';
import { createLogger, DailyFileStream, pruneLogs } from './kernel/logger';
import type { Get } from './kernel/module';
import { MODULES } from './modules';

loadEnv();
const BUDGET_MS = 50_000;
const LOG_DIR = process.env.PARMIS_LOG_DIR || resolve(envHome(), 'logs');
const logger = createLogger(new DailyFileStream(LOG_DIR, 'cron'), { proc: 'cron', release: releaseId() });

(async () => {
  const started = Date.now();
  const { AppModule, registry } = buildAppModule({ modules: MODULES, release: releaseId(), logError: (requestId, err) => logger.error({ requestId, err }, 'error') });
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const get: Get = <T>(token: unknown) => app.get(token as never) as T;
  const minute = Math.floor(started / 60_000);
  const ran: string[] = [];
  try {
    for (const task of registry.cronTasks) {
      if (minute % task.everyMinutes !== 0) continue;
      if (Date.now() - started > BUDGET_MS) { logger.warn({ task: task.name }, 'budget exhausted'); break; }
      try { await task.run(get); ran.push(task.name); }
      catch (e) { logger.error({ task: task.name, err: e }, 'task failed'); }
    }
    /* once an hour: remove log files older than the retention */
    if (minute % 60 === 0) { const removed = pruneLogs(LOG_DIR); if (removed.length) logger.info({ removed }, 'old logs removed'); }
  } finally {
    await app.close();
  }
  /* quiet minutes stay out of the log; set PAX_CRON_VERBOSE to see every run */
  if (process.env.PAX_CRON_VERBOSE) logger.info({ ran, ms: Date.now() - started }, 'cron run');
  process.exit(0);
})().catch((e) => { logger.fatal({ err: e }, 'cron failed'); process.exit(1); });
