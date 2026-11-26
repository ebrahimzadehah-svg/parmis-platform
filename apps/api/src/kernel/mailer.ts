/* Log-only mailer: until the owner decides the sending service (PHASE3_PLAN OA-1) no real email leaves the server.
   Messages, including one-time links, go to ~/sites/<env>/logs/mail.log (mode 600), never to the application log. */
import { appendFileSync, chmodSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { envHome } from './env';
import type { Mailer, MailMessage } from './tokens';

export class LogMailer implements Mailer {
  constructor(private readonly file = process.env.PAX_MAIL_LOG || resolve(envHome(), 'logs/mail.log')) {}
  async send(m: MailMessage): Promise<void> {
    if (!existsSync(dirname(this.file))) mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    appendFileSync(this.file, `${JSON.stringify({ at: new Date().toISOString(), ...m })}\n`, { mode: 0o600 });
    chmodSync(this.file, 0o600);
  }
}

/* For tests */
export class MemoryMailer implements Mailer {
  readonly sent: MailMessage[] = [];
  async send(m: MailMessage): Promise<void> { this.sent.push(m); }
}
