/* Log-only mailer: until the owner decides the sending service (PHASE3_PLAN OA-1) no real email leaves the server.
   Messages, including one-time links, go to ~/sites/<env>/logs/mail.log (mode 600), never to the application log. */
import { appendFileSync, chmodSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { envHome } from './env';
import type { Mailer, MailMessage, MailResult } from './tokens';

export class LogMailer implements Mailer {
  constructor(private readonly file = process.env.PAX_MAIL_LOG || resolve(envHome(), 'logs/mail.log')) {}
  async send(m: MailMessage): Promise<MailResult> {
    if (!existsSync(dirname(this.file))) mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    /* attachments are logged by name and size, never their bytes */
    const { attachments, ...rest } = m;
    appendFileSync(this.file, `${JSON.stringify({ at: new Date().toISOString(), ...rest, ...(attachments ? { attachments: attachments.map((a) => ({ filename: a.filename, bytes: a.content.length })) } : {}) })}\n`, { mode: 0o600 });
    chmodSync(this.file, 0o600);
    return { delivered: false, messageId: null };
  }
}

/* For tests */
export class MemoryMailer implements Mailer {
  readonly sent: MailMessage[] = [];
  async send(m: MailMessage): Promise<MailResult> { this.sent.push(m); return { delivered: true, messageId: `<memory-${this.sent.length}@pax>` }; }
}

/* SMTP delivery (ADR-024): authenticated TLS to the domain's own mail server, sender notifications@pax-parmis.fr.
   Outside production a recipient must be on PAX_MAIL_ALLOWLIST (comma-separated addresses or @domains);
   everything else, and every message when the list is empty, goes only to the log mailer. The application never
   logs message bodies of real sends (they can hold one-time links). */
export interface SmtpSettings { host: string; port: number; user: string; password: string; from: string; allowlist: string[]; production: boolean }

export function smtpFromEnv(env: NodeJS.ProcessEnv = process.env): SmtpSettings | null {
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASSWORD) return null;
  return {
    host: env.SMTP_HOST, port: Number(env.SMTP_PORT ?? 465), user: env.SMTP_USER, password: env.SMTP_PASSWORD,
    from: env.MAIL_FROM ?? env.SMTP_USER, production: env.PAX_ENV === 'production',
    allowlist: (env.PAX_MAIL_ALLOWLIST ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  };
}

export const allowedRecipient = (to: string, s: Pick<SmtpSettings, 'allowlist' | 'production'>) => {
  if (s.production) return true;
  const addr = to.trim().toLowerCase();
  return s.allowlist.some((a) => (a.startsWith('@') ? addr.endsWith(a) : addr === a));
};

type Transport = { sendMail(m: { from: string; to: string; subject: string; text: string; cc?: string[]; replyTo?: string; attachments?: { filename: string; content: Buffer; contentType: string }[] }): Promise<{ messageId?: string; response?: string; accepted?: unknown[]; rejected?: unknown[] }>; verify?(): Promise<unknown> };

export class SmtpMailer implements Mailer {
  private transport?: Transport;
  constructor(private readonly s: SmtpSettings, private readonly fallback: Mailer = new LogMailer(), private readonly makeTransport?: () => Transport) {}

  private async connect(): Promise<Transport> {
    this.transport ??= this.makeTransport?.() ?? (await import('nodemailer')).createTransport({
      host: this.s.host, port: this.s.port, secure: this.s.port === 465, auth: { user: this.s.user, pass: this.s.password },
      requireTLS: true, tls: { minVersion: 'TLSv1.2' }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
    }) as Transport;
    return this.transport;
  }

  /* Connection and login check without sending anything (operations: after an upgrade or a password change) */
  async verify(): Promise<void> { await (await this.connect()).verify?.(); }

  async send(m: MailMessage): Promise<MailResult> {
    /* every recipient must be allowed, or nothing leaves the server */
    if (![m.to, ...(m.cc ?? [])].every((x) => allowedRecipient(x, this.s))) { await this.fallback.send(m); return { delivered: false, messageId: null }; }
    const from = m.fromName ? `"${m.fromName.replace(/["\\\r\n<>]/g, ' ').trim()}" <${this.s.from}>` : this.s.from;
    const r = await (await this.connect()).sendMail({ from, to: m.to, subject: m.subject, text: m.text, ...(m.cc?.length ? { cc: m.cc } : {}), ...(m.replyTo ? { replyTo: m.replyTo } : {}),
      ...(m.attachments?.length ? { attachments: m.attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.content), contentType: a.contentType })) } : {}) });
    /* the server's answer (queue id, accepted or rejected) makes a lost message traceable; never the body */
    const answer = `${String(r.response ?? '').slice(0, 160)}${r.rejected?.length ? ' (rejected)' : ''}`;
    await this.fallback.send({ ...m, text: `[sent by SMTP; body not logged] id=${r.messageId ?? '-'} answer=${answer}` });
    return { delivered: true, messageId: r.messageId ?? null };
  }
}

export function mailerFromEnv(env: NodeJS.ProcessEnv = process.env): Mailer {
  const s = smtpFromEnv(env);
  return s ? new SmtpMailer(s) : new LogMailer();
}
