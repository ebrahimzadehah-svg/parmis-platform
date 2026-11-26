/* E-mail copies of notifications, in the recipient's language (fa, en, fr; PHASE3_PLAN 3.8). Pure: the service passes the
   stored notification and the link. Only the kinds listed here are e-mailed; others stay in-app. The text never carries
   data beyond what the in-app notification already shows (title = subject of the request). */
export type MailLang = 'fa' | 'en' | 'fr';

const STATUS: Record<MailLang, Record<string, string>> = {
  fa: { approved: 'تأیید شد', rejected: 'رد شد', returned: 'برای اصلاح برگشت', withdrawn: 'پس گرفته شد', cancelled: 'لغو شد' },
  en: { approved: 'approved', rejected: 'rejected', returned: 'returned for changes', withdrawn: 'withdrawn', cancelled: 'cancelled' },
  fr: { approved: 'approuvée', rejected: 'rejetée', returned: 'renvoyée pour correction', withdrawn: 'retirée', cancelled: 'annulée' },
};

const T: Record<MailLang, { kinds: Record<string, { subject: string; line: string }>; open: string; footer: string }> = {
  fa: { kinds: {
    'workflow.task': { subject: 'PAX: نیاز به تأیید شما: {s}', line: 'درخواست «{s}» منتظر تصمیم شماست.' },
    'workflow.overdue': { subject: 'PAX: مهلت گذشته: {s}', line: 'مهلت تصمیم درباره‌ی «{s}» گذشته است.' },
    'workflow.decided': { subject: 'PAX: {s}: {st}', line: 'درخواست شما «{s}» {st}.' },
    'workflow.notify': { subject: 'PAX: برای اطلاع: {s}', line: 'درخواست «{s}» برای اطلاع شما فرستاده شد.' }, },
    open: 'مشاهده در PAX:', footer: 'این ایمیل را PAX فرستاده است. ارسال ایمیل را در صفحه‌ی «اعلان‌ها» خاموش کنید.',
  },
  en: { kinds: {
    'workflow.task': { subject: 'PAX: Approval needed: {s}', line: 'The request "{s}" is waiting for your decision.' },
    'workflow.overdue': { subject: 'PAX: Overdue: {s}', line: 'The decision on "{s}" is overdue.' },
    'workflow.decided': { subject: 'PAX: {s}: {st}', line: 'Your request "{s}" was {st}.' },
    'workflow.notify': { subject: 'PAX: For information: {s}', line: 'The request "{s}" was shared with you for information.' }, },
    open: 'Open in PAX:', footer: 'Sent by PAX. You can turn these e-mails off on the Notifications page.',
  },
  fr: { kinds: {
    'workflow.task': { subject: 'PAX : approbation requise : {s}', line: 'La demande « {s} » attend votre décision.' },
    'workflow.overdue': { subject: 'PAX : en retard : {s}', line: 'La décision sur « {s} » est en retard.' },
    'workflow.decided': { subject: 'PAX : {s} : {st}', line: 'Votre demande « {s} » a été {st}.' },
    'workflow.notify': { subject: 'PAX : pour information : {s}', line: 'La demande « {s} » vous a été transmise pour information.' }, },
    open: 'Ouvrir dans PAX :', footer: 'Envoyé par PAX. Vous pouvez désactiver ces e-mails sur la page Notifications.',
  },
};

export const EMAIL_KINDS: ReadonlySet<string> = new Set(['workflow.task', 'workflow.overdue', 'workflow.decided', 'workflow.notify']);

export const mailLang = (locale: string | null | undefined): MailLang => {
  const l = (locale ?? '').slice(0, 2).toLowerCase();
  return l === 'fa' || l === 'fr' ? l : 'en';
};

/* Subjects are one line: the request title cannot inject headers */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim().slice(0, 200);

export function renderNotificationEmail(n: { kind: string; title: string; body: string | null }, lang: MailLang, url: string | null): { subject: string; text: string } | null {
  const tpl = T[lang].kinds[n.kind];
  if (!tpl || !EMAIL_KINDS.has(n.kind)) return null;
  const s = oneLine(n.title);
  const st = n.body ? STATUS[lang][n.body] ?? n.body : '';
  const fill = (x: string) => x.replace('{s}', s).replace('{st}', st);
  return { subject: oneLine(fill(tpl.subject)), text: [fill(tpl.line), url ? `\n${T[lang].open} ${url}` : '', `\n\n${T[lang].footer}`].join('') };
}
