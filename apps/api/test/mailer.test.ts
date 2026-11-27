import { describe, expect, it } from 'vitest';
import { allowedRecipient, MemoryMailer, SmtpMailer, smtpFromEnv } from '../src/kernel/mailer';

const base = { host: 'mail.example', port: 465, user: 'n@example', password: 'x', from: 'PAX <n@example>', production: false };

describe('SMTP mailer (ADR-024)', () => {
  it('is configured only when host, user and password exist', () => {
    expect(smtpFromEnv({})).toBeNull();
    expect(smtpFromEnv({ SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASSWORD: 'p', PAX_MAIL_ALLOWLIST: 'A@x.fr, @team.fr' })?.allowlist).toEqual(['a@x.fr', '@team.fr']);
  });
  it('outside production sends only to allow-listed recipients; an empty list sends nothing', () => {
    expect(allowedRecipient('someone@x.fr', { ...base, allowlist: [] })).toBe(false);
    expect(allowedRecipient('A@X.fr', { ...base, allowlist: ['a@x.fr'] })).toBe(true);
    expect(allowedRecipient('b@team.fr', { ...base, allowlist: ['@team.fr'] })).toBe(true);
    expect(allowedRecipient('b@evilteam.fr.example', { ...base, allowlist: ['@team.fr'] })).toBe(false);
    expect(allowedRecipient('anyone@x.fr', { ...base, production: true, allowlist: [] })).toBe(true);
  });
  it('sends allowed mail through the transport and logs no body; others go to the log only', async () => {
    const sent: unknown[] = []; const log = new MemoryMailer();
    const m = new SmtpMailer({ ...base, allowlist: ['ok@x.fr'] }, log, () => ({ sendMail: async (x) => { sent.push(x); return {}; } }));
    await m.send({ to: 'ok@x.fr', subject: 's', text: 'link #token=secret', kind: 'password-reset' });
    await m.send({ to: 'other@x.fr', subject: 's', text: 'link #token=secret2', kind: 'password-reset' });
    expect(sent).toHaveLength(1);
    expect(log.sent[0]!.text).toMatch(/^\[sent by SMTP; body not logged\] id=/);
    expect(log.sent[0]!.text).not.toContain('secret');
    expect(log.sent[1]!.text).toContain('secret2');
  });
});
