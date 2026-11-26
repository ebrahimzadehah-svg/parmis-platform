/* HTTP entry point (Passenger on the host, plain listen elsewhere). Logs: structured JSON, kernel/logger. */
import { resolve } from 'node:path';
import pino from 'pino';
import { createApp } from './app';
import { envHome, loadEnv, releaseId } from './kernel/env';
import { createLogger, DailyFileStream } from './kernel/logger';
import { CONSOLE_MODULES } from './console-modules';
import { MODULES } from './modules';

loadEnv();
/* On shared hosting the Passenger log is not readable by the account: our own folder; locally also stderr */
const file = new DailyFileStream(process.env.PARMIS_LOG_DIR || resolve(envHome(), 'logs'), 'api');
const passenger = typeof (globalThis as { PhusionPassenger?: unknown }).PhusionPassenger !== 'undefined';
const log = createLogger(passenger ? file : pino.multistream([{ stream: file }, { stream: process.stderr }]), { proc: process.env.PAX_APP === 'console' ? 'console' : 'api', release: releaseId() });
process.on('uncaughtException', (e) => { log.fatal({ err: e }, 'uncaught exception'); process.exit(1); });

async function bootstrap() {
  /* PAX_APP=console: the Platform Owner Console build on its own host (ADR-028) */
  const modules = process.env.PAX_APP === 'console' ? CONSOLE_MODULES : MODULES;
  const { app } = await createApp({ modules, release: releaseId(), logger: log, logError: (requestId, err) => log.error({ requestId, err }, 'request failed') });
  const fastify = app.getHttpAdapter().getInstance();
  if (passenger) {
    /* Passenger allows exactly one listen() and supplies the socket itself.
       Fastify's own listen() on 'localhost' opens one socket per address (IPv4 + IPv6), which Passenger rejects. */
    await fastify.ready();
    fastify.server.listen('passenger');
  } else {
    await app.listen(Number(process.env.PORT) || 3000, process.env.HOST || '127.0.0.1');
  }
  log.info({ passenger }, 'started');
}

bootstrap().catch((e) => { log.fatal({ err: e }, 'start failed'); process.exit(1); });
