import { Inbox, Send, Square, SquareCheck, Users } from 'lucide-react';
import { Avatar, Badge, Code, Panel, type Tone } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { day, num } from '../fmt';

/* Correspondence: letter register (incoming and outgoing numbers, date, subject, counterparty, action due,
   status) and the minutes of a meeting with its open action items. Synthetic data, reference date 2026-11-26. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Correspondence', 'Letter register'],
  fa: ['مکاتبات', 'دفتر نامه‌ها'],
  fr: ['Correspondance', 'Registre du courrier'],
};

const TODAY = '2026-11-26';
type St = 'action' | 'sent' | 'review' | 'acknowledged';
const TONE: Record<St, Tone> = { action: 'warning', sent: 'success', review: 'info', acknowledged: 'neutral' };
const LETTERS: { no: string; dir: 'in' | 'out'; date: string; party: number; due: string | null; st: St }[] = [
  { no: 'IN-2026-0418', dir: 'in', date: '2026-11-25', party: 0, due: '2026-12-02', st: 'action' },
  { no: 'OUT-2026-0233', dir: 'out', date: '2026-11-25', party: 1, due: null, st: 'sent' },
  { no: 'IN-2026-0417', dir: 'in', date: '2026-11-24', party: 2, due: '2026-11-28', st: 'action' },
  { no: 'IN-2026-0415', dir: 'in', date: '2026-11-21', party: 3, due: '2026-11-24', st: 'action' },
  { no: 'OUT-2026-0232', dir: 'out', date: '2026-11-21', party: 4, due: null, st: 'acknowledged' },
  { no: 'IN-2026-0414', dir: 'in', date: '2026-11-20', party: 5, due: '2026-12-15', st: 'review' },
];
const ACTIONS: { owner: string; due: string; done: boolean }[] = [
  { owner: 'Omid R.', due: '2026-11-27', done: false },
  { owner: 'Nadia F.', due: '2026-12-01', done: false },
  { owner: 'Paul D.', due: '2026-12-10', done: false },
  { owner: 'Sara M.', due: '2026-11-20', done: true },
];
const ATTENDEES = ['Lena A.', 'Omid R.', 'Nadia F.', 'Paul D.', 'Sara M.'];

const en = {
  title: 'Letter register',
  add: 'Register letter',
  cols: ['No.', 'Date', 'Subject', 'From / to', 'Action due', 'Status'],
  subjects: [
    'Renewal of office lease, proposed terms',
    'Reply: updated insurance certificates',
    'Notice of tax audit, financial year 2025',
    'Change of bank details',
    'Monthly progress report, November',
    'Invitation to tender, maintenance services',
  ],
  parties: ['Sample Property Management', 'Sample Insurance Co.', 'Tax office (sample)', 'Sample Parts Co.', 'Sample Client Ltd.', 'Sample City Council'],
  st: { action: 'Action required', sent: 'Sent', review: 'Under review', acknowledged: 'Acknowledged' } as Record<St, string>,
  overdue: 'overdue',
  dirIn: 'Incoming',
  dirOut: 'Outgoing',
  mom: 'Minutes',
  momTitle: 'Monthly management meeting',
  more: (n: string) => `+${n}`,
  people: ['Lena A.', 'Omid R.', 'Nadia F.', 'Paul D.', 'Sara M.'],
  openActions: 'Open actions',
  actions: [
    'Prepare documents for the tax audit',
    'Confirm the lease renewal position',
    'Update the supplier bank-detail procedure (call-back check)',
    'Circulate the Q1 hiring plan',
  ],
};
type Str = typeof en;

const fa: Str = {
  title: 'دفتر نامه‌ها',
  add: 'ثبت نامه',
  cols: ['شماره', 'تاریخ', 'موضوع', 'فرستنده / گیرنده', 'مهلت اقدام', 'وضعیت'],
  subjects: [
    'تمدید اجاره‌ی دفتر، شرایط پیشنهادی',
    'پاسخ: گواهی‌های به‌روز بیمه',
    'اعلام حسابرسی مالیاتی، سال مالی ۱۴۰۴',
    'تغییر مشخصات حساب بانکی',
    'گزارش پیشرفت ماهانه، آبان',
    'دعوت به مناقصه، خدمات نگهداری',
  ],
  parties: ['شرکت نمونه‌ی مدیریت املاک', 'شرکت نمونه‌ی بیمه', 'اداره‌ی مالیات (نمونه)', 'شرکت نمونه‌ی قطعات', 'شرکت نمونه‌ی کارفرما', 'شهرداری نمونه'],
  st: { action: 'نیازمند اقدام', sent: 'ارسال‌شده', review: 'در حال بررسی', acknowledged: 'رسید گرفته شد' },
  overdue: 'گذشته',
  dirIn: 'وارده',
  dirOut: 'صادره',
  mom: 'صورت‌جلسه',
  momTitle: 'جلسه‌ی ماهانه‌ی مدیریت',
  more: (n) => `${n}+`,
  people: ['لنا آ.', 'امید ر.', 'نادیا ف.', 'پل د.', 'سارا م.'],
  openActions: 'اقدام‌های باز',
  actions: [
    'آماده‌سازی مدارک حسابرسی مالیاتی',
    'نهایی‌کردن موضع شرکت درباره‌ی تمدید اجاره',
    'به‌روزرسانی روال تغییر حساب بانکی تأمین‌کنندگان (تأیید تلفنی)',
    'ارسال برنامه‌ی جذب نیروی زمستان',
  ],
};

const fr: Str = {
  title: 'Registre du courrier',
  add: 'Enregistrer un courrier',
  cols: ['N°', 'Date', 'Objet', 'Expéditeur / destinataire', 'Action avant le', 'Statut'],
  subjects: [
    'Renouvellement du bail des bureaux, conditions proposées',
    'Réponse : attestations d’assurance à jour',
    'Avis de vérification fiscale, exercice 2025',
    'Changement de coordonnées bancaires',
    'Rapport d’avancement mensuel, novembre',
    'Appel d’offres, prestations de maintenance',
  ],
  parties: ['Sample Property Management', 'Sample Insurance Co.', 'Service des impôts (exemple)', 'Sample Parts Co.', 'Sample Client Ltd.', 'Sample City Council'],
  st: { action: 'Action requise', sent: 'Envoyé', review: 'En cours d’examen', acknowledged: 'Accusé de réception' },
  overdue: 'en retard',
  dirIn: 'Arrivée',
  dirOut: 'Départ',
  mom: 'Compte rendu',
  momTitle: 'Comité de direction mensuel',
  more: (n) => `+${n}`,
  people: ['Lena A.', 'Omid R.', 'Nadia F.', 'Paul D.', 'Sara M.'],
  openActions: 'Actions ouvertes',
  actions: [
    'Préparer les pièces pour la vérification fiscale',
    'Arrêter la position sur le renouvellement du bail',
    'Mettre à jour la procédure de changement de RIB fournisseur (contre-appel)',
    'Diffuser le plan de recrutement du T1',
  ],
};

const S: Record<Lang, Str> = { en, fa, fr };

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="correspondence" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <span className="num text-sm text-fg-2">{num(651, lang)}</span>
        <span className="ms-auto hidden h-7 items-center rounded-md bg-accent px-2.5 text-xs font-medium text-on-accent sm:inline-flex">+ {s.add}</span>
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_300px]">
        <Panel flush>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                <th className="px-2 sm:px-3 text-start font-medium">{s.cols[0]}</th>
                <th className="hidden px-2 sm:px-3 text-start font-medium lg:table-cell">{s.cols[1]}</th>
                <th className="hidden px-2 sm:px-3 text-start font-medium md:table-cell">{s.cols[2]}</th>
                <th className="hidden px-2 sm:px-3 text-start font-medium lg:table-cell">{s.cols[3]}</th>
                <th className="hidden px-2 sm:px-3 text-start font-medium sm:table-cell">{s.cols[4]}</th>
                <th className="px-2 sm:px-3 text-start font-medium">{s.cols[5]}</th>
              </tr>
            </thead>
            <tbody>
              {LETTERS.map((l, i) => {
                const late = l.due !== null && l.st === 'action' && l.due < TODAY;
                const DirIcon = l.dir === 'in' ? Inbox : Send;
                return (
                  <tr key={l.no} className="h-11 border-b border-line last:border-0">
                    <td className="max-w-0 px-2 sm:px-3 md:w-[18%]">
                      <span className="flex items-center gap-1.5">
                        <DirIcon className={`size-3.5 shrink-0 ${l.dir === 'in' ? 'text-info' : 'text-accent-text'} ${l.dir === 'out' ? 'flip-rtl' : ''}`} aria-label={l.dir === 'in' ? s.dirIn : s.dirOut} />
                        <Code className="font-medium">{l.no}</Code>
                      </span>
                      <span className="block truncate text-xs text-fg-2 md:hidden">{s.subjects[i]}</span>
                    </td>
                    <td className="num hidden whitespace-nowrap px-2 sm:px-3 text-fg-2 lg:table-cell">{day(l.date, lang)}</td>
                    <td className="hidden max-w-0 truncate px-2 sm:px-3 md:table-cell md:w-[40%]">{s.subjects[i]}</td>
                    <td className="hidden max-w-0 truncate px-2 sm:px-3 text-fg-2 lg:table-cell lg:w-[22%]">{s.parties[l.party]}</td>
                    <td className={`num hidden whitespace-nowrap px-2 sm:px-3 sm:table-cell ${late ? 'font-medium text-danger' : ''}`}>
                      {l.due ? day(l.due, lang) : <span className="text-fg-3">—</span>}{late && <span className="ms-1 text-2xs">{s.overdue}</span>}
                    </td>
                    <td className="px-2 sm:px-3"><Badge tone={late ? 'danger' : TONE[l.st]}>{s.st[l.st]}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
        <Panel title={s.mom} icon={<Users />} meta={<Code>MOM-0057</Code>} flush className="hidden md:flex">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{s.momTitle}</span>
              <span className="num block text-xs text-fg-2">{day('2026-11-24', lang)}</span>
            </span>
            <span className="flex shrink-0 items-center -space-x-1.5">
              {ATTENDEES.map((a, i) => <Avatar key={a} name={s.people[i]} seed={a} size={20} className="ring-2 ring-surface" />)}
            </span>
            <span className="num text-2xs text-fg-2">{s.more(num(2, lang))}</span>
          </div>
          <p className="px-3 pt-2 text-2xs font-medium text-fg-2">{s.openActions} · <span className="num">{num(ACTIONS.filter((a) => !a.done).length, lang)}</span></p>
          <ul className="px-3 pb-2 pt-1">
            {ACTIONS.map((a, i) => (
              <li key={i} className="flex items-start gap-2 py-1.5 text-[13px]">
                {a.done ? <SquareCheck className="mt-0.5 size-4 shrink-0 text-success" /> : <Square className="mt-0.5 size-4 shrink-0 text-fg-3" />}
                <span className={`min-w-0 flex-1 ${a.done ? 'text-fg-2 line-through' : ''}`}>{s.actions[i]}</span>
                <span className="flex shrink-0 items-center gap-1.5 text-xs text-fg-2">
                  <Avatar name={s.people[ATTENDEES.indexOf(a.owner)]} seed={a.owner} size={18} />
                  <span className="num">{day(a.due, lang)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
