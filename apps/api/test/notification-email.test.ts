import { describe, expect, it } from 'vitest';
import { EMAIL_KINDS, mailLang, renderNotificationEmail } from '../src/modules/notification/application/email-templates';

describe('notification e-mails', () => {
  it('speak the recipient\'s language, with the request title and a link', () => {
    const fa = renderNotificationEmail({ kind: 'workflow.task', title: 'خرید هارنس', body: null }, 'fa', 'https://x/app/#/requests/1')!;
    expect(fa.subject).toBe('PAX: نیاز به تأیید شما: خرید هارنس');
    expect(fa.text).toContain('https://x/app/#/requests/1');
    expect(renderNotificationEmail({ kind: 'workflow.decided', title: 'Laptops', body: 'approved' }, 'en', null)!.text).toContain('Your request "Laptops" was approved.');
    expect(renderNotificationEmail({ kind: 'workflow.decided', title: 'Laptops', body: 'returned' }, 'fr', null)!.subject).toBe('PAX : Laptops : renvoyée pour correction');
  });
  it('only known kinds are e-mailed', () => {
    expect(renderNotificationEmail({ kind: 'something.else', title: 'x', body: null }, 'en', null)).toBeNull();
    expect([...EMAIL_KINDS].sort()).toEqual(['capa.escalation', 'capa.overdue', 'capa.reminder', 'capa.review', 'hse.action', 'hse.alert', 'hse.incident', 'hse.lesson', 'hse.lesson-reminder',
      'procedure.breach', 'procedure.escalation', 'procedure.task', 'procedure.warning', 'workflow.decided', 'workflow.notify', 'workflow.overdue', 'workflow.task']);
    /* DEF-005: every kind that is e-mailed has its template in the three languages */
    for (const kind of EMAIL_KINDS) for (const lang of ['fa', 'en', 'fr'] as const) expect(renderNotificationEmail({ kind, title: 'x', body: null }, lang, null), `${kind}/${lang}`).not.toBeNull();
  });
  it('a title cannot add lines to the subject', () => {
    expect(renderNotificationEmail({ kind: 'workflow.task', title: 'a\r\nBcc: x@y', body: null }, 'en', null)!.subject).not.toMatch(/[\r\n]/);
  });
  it('language from the account locale, English otherwise', () => {
    expect(mailLang('fa-IR')).toBe('fa'); expect(mailLang('fr')).toBe('fr'); expect(mailLang(null)).toBe('en'); expect(mailLang('de')).toBe('en');
  });
});
