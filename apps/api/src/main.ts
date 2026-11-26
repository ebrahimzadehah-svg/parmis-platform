/* HTTP entry point (Passenger on the host, plain listen elsewhere). */
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from './app';
import { envHome, loadEnv, releaseId } from './kernel/env';
import { MODULES } from './modules';

process.on('uncaughtException', (e) => { logFatal(e); process.exit(1); });
loadEnv();

async function bootstrap() {
  const { app } = await createApp({ modules: MODULES, release: releaseId(), logError: (id, err) => logLine(`ERROR request ${id}`, err) });
  const fastify = app.getHttpAdapter().getInstance();
  if (typeof (globalThis as { PhusionPassenger?: unknown }).PhusionPassenger !== 'undefined') {
    /* Passenger allows exactly one listen() and supplies the socket itself.
       Fastify's own listen() on 'localhost' opens one socket per address (IPv4 + IPv6), which Passenger rejects. */
    await fastify.ready();
    fastify.server.listen('passenger');
  } else {
    await app.listen(Number(process.env.PORT) || 3000, process.env.HOST || '127.0.0.1');
  }
}

/* On shared hosting the Passenger log is not readable by the account, so errors go to our own log folder.
   Structured logging with redaction replaces this in package 3.9. */
function logLine(prefix: string, err: unknown) {
  const line = `${new Date().toISOString()} pid ${process.pid} ${prefix} ${err instanceof Error ? err.stack : String(err)}\n`;
  try { appendFileSync(process.env.PARMIS_LOG_FILE || resolve(envHome(), 'logs/api-error.log'), line); } catch { /* ignore */ }
  process.stderr.write(line);
}
function logFatal(err: unknown) { logLine('FATAL', err); }
bootstrap().catch((e) => { logFatal(e); process.exit(1); });
