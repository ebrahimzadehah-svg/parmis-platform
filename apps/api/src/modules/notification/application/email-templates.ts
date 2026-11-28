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
    'workflow.notify': { subject: 'PAX: برای اطلاع: {s}', line: 'درخواست «{s}» برای اطلاع شما فرستاده شد.' },
    'procedure.task': { subject: 'PAX: کار تازه: {s}', line: 'مرحله‌ی «{st}» از «{s}» به شما سپرده شد.' },
    'procedure.warning': { subject: 'PAX: مهلت نزدیک است: {s}', line: 'مهلت «{st}» در «{s}» نزدیک است.' },
    'procedure.breach': { subject: 'PAX: مهلت گذشت: {s}', line: 'مهلت «{st}» در «{s}» گذشت.' },
    'procedure.escalation': { subject: 'PAX: ارجاع به شما: {s}', line: 'مهلت «{st}» در «{s}» گذشته و به شما ارجاع شد.' },
    'hse.incident': { subject: 'PAX: حادثه‌ی تازه: {s}', line: 'حادثه‌ی «{s}» گزارش شد. {st}' },
    'hse.action': { subject: 'PAX: اقدام به شما سپرده شد: {s}', line: 'اقدام «{s}» به شما سپرده شد. {st}' },
    'hse.alert': { subject: 'PAX: هشدار ایمنی: {s}', line: 'هشدار ایمنی «{s}» برای شما فرستاده شد. لطفاً آن را بخوانید و «خواندم» را بزنید. {st}' },
    'hse.lesson': { subject: 'PAX: درس‌آموخته: {s}', line: 'درس‌آموخته‌ی «{s}» برای شما فرستاده شد. {st}' },
    'hse.lesson-reminder': { subject: 'PAX: یادآوری: {s}', line: 'هنوز خواندن «{s}» را تأیید نکرده‌اید. {st}' },
    'capa.reminder': { subject: 'PAX: مهلت اقدام نزدیک است: {s}', line: 'مهلت اقدام «{s}» نزدیک است: {st}' },
    'capa.overdue': { subject: 'PAX: مهلت اقدام گذشت: {s}', line: 'مهلت اقدام «{s}» گذشته است: {st}' },
    'capa.escalation': { subject: 'PAX: اقدام عقب‌افتاده: {s}', line: 'اقدام «{s}» بیش از یک هفته از مهلتش گذشته است: {st}' },
    'capa.review': { subject: 'PAX: بازبینی اثربخشی: {s}', line: 'زمان بازبینی اثربخشی اقدام «{s}» رسیده است: {st}' }, },
    open: 'مشاهده در PAX:', footer: 'این ایمیل را PAX فرستاده است. ارسال ایمیل را در صفحه‌ی «اعلان‌ها» خاموش کنید.',
  },
  en: { kinds: {
    'workflow.task': { subject: 'PAX: Approval needed: {s}', line: 'The request "{s}" is waiting for your decision.' },
    'workflow.overdue': { subject: 'PAX: Overdue: {s}', line: 'The decision on "{s}" is overdue.' },
    'workflow.decided': { subject: 'PAX: {s}: {st}', line: 'Your request "{s}" was {st}.' },
    'workflow.notify': { subject: 'PAX: For information: {s}', line: 'The request "{s}" was shared with you for information.' },
    'procedure.task': { subject: 'PAX: New task: {s}', line: 'The step "{st}" of "{s}" is yours.' },
    'procedure.warning': { subject: 'PAX: Deadline close: {s}', line: 'The deadline of "{st}" in "{s}" is close.' },
    'procedure.breach': { subject: 'PAX: Deadline missed: {s}', line: 'The deadline of "{st}" in "{s}" has passed.' },
    'procedure.escalation': { subject: 'PAX: Escalated to you: {s}', line: 'The deadline of "{st}" in "{s}" has passed and was escalated to you.' },
    'hse.incident': { subject: 'PAX: New incident: {s}', line: 'The incident "{s}" was reported. {st}' },
    'hse.action': { subject: 'PAX: Action assigned to you: {s}', line: 'The action "{s}" was assigned to you. {st}' },
    'hse.alert': { subject: 'PAX: Safety alert: {s}', line: 'The safety alert "{s}" was sent to you. Please read it and confirm. {st}' },
    'hse.lesson': { subject: 'PAX: Lesson learned: {s}', line: 'The lesson learned "{s}" was shared with you. {st}' },
    'hse.lesson-reminder': { subject: 'PAX: Reminder: {s}', line: 'You have not yet confirmed reading "{s}". {st}' },
    'capa.reminder': { subject: 'PAX: Action due soon: {s}', line: 'The action "{s}" is due soon: {st}' },
    'capa.overdue': { subject: 'PAX: Action overdue: {s}', line: 'The action "{s}" is overdue: {st}' },
    'capa.escalation': { subject: 'PAX: Action late: {s}', line: 'The action "{s}" is more than a week late: {st}' },
    'capa.review': { subject: 'PAX: Effectiveness review: {s}', line: 'The effectiveness review of the action "{s}" is due: {st}' }, },
    open: 'Open in PAX:', footer: 'Sent by PAX. You can turn these e-mails off on the Notifications page.',
  },
  fr: { kinds: {
    'workflow.task': { subject: 'PAX : approbation requise : {s}', line: 'La demande « {s} » attend votre décision.' },
    'workflow.overdue': { subject: 'PAX : en retard : {s}', line: 'La décision sur « {s} » est en retard.' },
    'workflow.decided': { subject: 'PAX : {s} : {st}', line: 'Votre demande « {s} » a été {st}.' },
    'workflow.notify': { subject: 'PAX : pour information : {s}', line: 'La demande « {s} » vous a été transmise pour information.' },
    'procedure.task': { subject: 'PAX : nouvelle tâche : {s}', line: 'L’étape « {st} » de « {s} » vous est confiée.' },
    'procedure.warning': { subject: 'PAX : échéance proche : {s}', line: 'L’échéance de « {st} » dans « {s} » approche.' },
    'procedure.breach': { subject: 'PAX : échéance dépassée : {s}', line: 'L’échéance de « {st} » dans « {s} » est dépassée.' },
    'procedure.escalation': { subject: 'PAX : escalade : {s}', line: 'L’échéance de « {st} » dans « {s} » est dépassée et vous a été remontée.' },
    'hse.incident': { subject: 'PAX : nouvel incident : {s}', line: 'L’incident « {s} » a été déclaré. {st}' },
    'hse.action': { subject: 'PAX : action confiée : {s}', line: 'L’action « {s} » vous a été confiée. {st}' },
    'hse.alert': { subject: 'PAX : alerte sécurité : {s}', line: 'L’alerte sécurité « {s} » vous a été envoyée. Merci de la lire et de confirmer. {st}' },
    'hse.lesson': { subject: 'PAX : retour d’expérience : {s}', line: 'Le retour d’expérience « {s} » vous a été partagé. {st}' },
    'hse.lesson-reminder': { subject: 'PAX : rappel : {s}', line: 'Vous n’avez pas encore confirmé la lecture de « {s} ». {st}' },
    'capa.reminder': { subject: 'PAX : action bientôt due : {s}', line: 'L’action « {s} » arrive à échéance : {st}' },
    'capa.overdue': { subject: 'PAX : action en retard : {s}', line: 'L’action « {s} » est en retard : {st}' },
    'capa.escalation': { subject: 'PAX : action en retard : {s}', line: 'L’action « {s} » a plus d’une semaine de retard : {st}' },
    'capa.review': { subject: 'PAX : revue d’efficacité : {s}', line: 'La revue d’efficacité de l’action « {s} » est due : {st}' }, },
    open: 'Ouvrir dans PAX :', footer: 'Envoyé par PAX. Vous pouvez désactiver ces e-mails sur la page Notifications.',
  },
};

/* ADR-047 phase 5b: procedure steps, safety alerts and lessons, and the follow-up of actions are e-mailed too */
export const EMAIL_KINDS: ReadonlySet<string> = new Set(['workflow.task', 'workflow.overdue', 'workflow.decided', 'workflow.notify',
  'procedure.task', 'procedure.warning', 'procedure.breach', 'procedure.escalation', 'hse.incident', 'hse.action', 'hse.alert', 'hse.lesson', 'hse.lesson-reminder',
  'capa.reminder', 'capa.overdue', 'capa.escalation', 'capa.review']);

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
  return { subject: oneLine(fill(tpl.subject)), text: [fill(tpl.line).trim(), url ? `\n${T[lang].open} ${url}` : '', `\n\n${T[lang].footer}`].join('') };
}
