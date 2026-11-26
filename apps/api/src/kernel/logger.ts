/* Structured application log (SECURITY_ARCHITECTURE 8-3; D-33, TD-14): JSON lines (pino) in ~/sites/<env>/logs/, one file
   per day (<name>-YYYY-MM-DD.log, mode 600), request id on every request line, no request bodies, no full IP address
   (the security log keeps those), and redaction of secrets (section 6; PR-13 adds AI prompt fields). Files older than
   RETENTION_DAYS are removed by Cron. */
import { appendFileSync, chmodSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import pino, { type DestinationStream, type Logger } from 'pino';

export type { Logger };
export const RETENTION_DAYS = 30;

/* Keys whose values never reach the log, at any depth up to three levels (pino paths) */
const SECRET_KEYS = [
  'password', 'newPassword', 'currentPassword', 'token', 'csrfToken', 'secret', 'authorization', 'cookie', 'set-cookie', 'x-csrf-token',
  'code', 'recoveryCode', 'recoveryCodes', 'otpauthUri', 'apiKey', 'privateKey', 'smtpPassword',
  /* PR-13: assistant traffic (AI layer, ADR-019) */
  'prompt', 'completion', 'messages',
];
export const REDACT_PATHS = SECRET_KEYS.flatMap((k) => {
  const key = /^[A-Za-z_$][\w$]*$/.test(k) ? `.${k}` : `["${k}"]`;
  return [key.slice(key.startsWith('.') ? 1 : 0), `*${key}`, `*.*${key}`];
});

/* IPv4 a.b.c.d -> a.b.c.0; IPv6 keeps the first three groups */
export function scrubIp(ip: string | undefined | null): string | undefined {
  if (!ip) return undefined;
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.\d+$/.exec(ip);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0`;
  const parts = ip.split(':').filter(Boolean);
  return parts.length ? `${parts.slice(0, 3).join(':')}::` : undefined;
}

/* Errors: message, code and stack; database errors lose the statement and bound values (they can hold personal data) */
export function serializeError(e: unknown): Record<string, unknown> {
  if (!(e instanceof Error)) return { message: String(e).slice(0, 500) };
  const x = e as Error & { code?: unknown; errno?: unknown; sqlMessage?: string; status?: unknown };
  const msg = x.sqlMessage ? x.sqlMessage.replace(/'[^']*'/g, "'?'") : x.message;
  return { type: x.name, message: msg.slice(0, 1000), code: x.code ?? undefined, errno: x.errno ?? undefined, status: x.status ?? undefined, stack: x.stack?.split('\n').slice(1, 12).join('\n') };
}

/* One file per day; a new file is started at midnight UTC. Synchronous appends: low volume on shared hosting, and a
   crash never loses the last lines. */
export class DailyFileStream extends Writable {
  constructor(private readonly dir: string, private readonly name: string) {
    super();
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  file(day = new Date().toISOString().slice(0, 10)) { return join(this.dir, `${this.name}-${day}.log`); }
  override _write(chunk: Buffer, _enc: BufferEncoding, done: (e?: Error | null) => void) {
    const f = this.file();
    try {
      const fresh = !existsSync(f);
      appendFileSync(f, chunk);
      if (fresh) chmodSync(f, 0o600);
      done();
    } catch (e) { done(e as Error); }
  }
}

export function pruneLogs(dir: string, now = Date.now(), days = RETENTION_DAYS): string[] {
  if (!existsSync(dir)) return [];
  const removed: string[] = [];
  for (const f of readdirSync(dir)) {
    if (!/-\d{4}-\d{2}-\d{2}\.log$/.test(f)) continue;
    const p = join(dir, f);
    if (now - statSync(p).mtimeMs > days * 86_400_000) { unlinkSync(p); removed.push(f); }
  }
  return removed;
}

export function createLogger(stream: DestinationStream | NodeJS.WritableStream, base: Record<string, unknown> = {}, level = 'info'): Logger {
  return pino({
    level, base: { pid: process.pid, ...base }, timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    serializers: { err: serializeError },
    formatters: { level: (label) => ({ level: label }) },
  }, stream as DestinationStream);
}
