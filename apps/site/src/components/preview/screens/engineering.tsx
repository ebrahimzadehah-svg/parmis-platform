import { MessageSquare, Send } from 'lucide-react';
import { Badge, Code, Panel, type Tone } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { day, num } from '../fmt';

/* Engineering: master document register (number, title, discipline, revision, issue status IFR/IFA/IFC, open
   comments), status mix of the register and outgoing transmittals. Synthetic data. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Engineering', 'Document register'],
  fa: ['مهندسی', 'فهرست مدارک'],
  fr: ['Ingénierie', 'Registre des documents'],
};

type Status = 'IFR' | 'IFA' | 'IFC';
type Disc = 'str' | 'arc' | 'mec' | 'ele' | 'civ';
const TONE: Record<Status, Tone> = { IFR: 'info', IFA: 'warning', IFC: 'success' };

const DOCS: { no: string; disc: Disc; rev: string; st: Status; comments: number }[] = [
  { no: 'NDX-STR-DWG-0142', disc: 'str', rev: 'D', st: 'IFC', comments: 0 },
  { no: 'NDX-ARC-DWG-0215', disc: 'arc', rev: 'C', st: 'IFA', comments: 3 },
  { no: 'NDX-MEC-SPC-0031', disc: 'mec', rev: 'B', st: 'IFR', comments: 7 },
  { no: 'NDX-ELE-SLD-0008', disc: 'ele', rev: 'C', st: 'IFA', comments: 2 },
  { no: 'NDX-CIV-DWG-0057', disc: 'civ', rev: 'A', st: 'IFR', comments: 5 },
  { no: 'NDX-STR-CAL-0019', disc: 'str', rev: 'B', st: 'IFC', comments: 0 },
];
const MIX: { key: Status | 'SUP'; n: number; color: string }[] = [
  { key: 'IFC', n: 812, color: 'var(--chart-1)' },
  { key: 'IFA', n: 96, color: 'var(--warning)' },
  { key: 'IFR', n: 214, color: 'var(--info)' },
  { key: 'SUP', n: 126, color: 'var(--line-strong)' },
];
const TRANS: { no: string; docs: number; sent: string; due: string; tone: Tone }[] = [
  { no: 'TR-0219', docs: 12, sent: '2026-11-20', due: '2026-12-04', tone: 'info' },
  { no: 'TR-0218', docs: 5, sent: '2026-11-18', due: '2026-11-25', tone: 'warning' },
  { no: 'TR-0216', docs: 8, sent: '2026-11-14', due: '2026-11-17', tone: 'success' },
];

const en = {
  title: 'Master document register',
  add: 'New transmittal',
  cols: ['Document no.', 'Title', 'Discipline', 'Rev.', 'Status', 'Comments'],
  titles: [
    'General arrangement, steel frame zone B',
    'Façade elevations, north and east',
    'HVAC ductwork specification',
    'Single-line diagram, main switchboard',
    'Drainage layout, external works',
    'Connection design calculations',
  ],
  disc: { str: 'Structural', arc: 'Architectural', mec: 'Mechanical', ele: 'Electrical', civ: 'Civil' } as Record<Disc, string>,
  mix: { IFC: 'Issued for construction', IFA: 'Issued for approval', IFR: 'Issued for review', SUP: 'Superseded' } as Record<Status | 'SUP', string>,
  trans: 'Transmittals',
  transTo: ['Sample Client Ltd.', 'Sample Design Consultants', 'Sample Steel Works'],
  purpose: ['For approval', 'For review', 'For construction'],
  state: ['Awaiting response', 'Returned · code B', 'Acknowledged'],
  docs: (n: string) => `${n} documents`,
  sent: 'sent',
  due: 'reply by',
  done: 'closed',
};
type Str = typeof en;

const fa: Str = {
  title: 'فهرست اصلی مدارک',
  add: 'ترانسمیتال جدید',
  cols: ['شماره‌ی مدرک', 'عنوان', 'رشته', 'ویرایش', 'وضعیت', 'نظرها'],
  titles: [
    'نقشه‌ی جانمایی کلی، اسکلت فلزی زون B',
    'نماهای شمالی و شرقی',
    'مشخصات فنی کانال‌کشی تهویه',
    'دیاگرام تک‌خطی، تابلوی اصلی',
    'نقشه‌ی زهکشی، محوطه‌سازی',
    'محاسبات طراحی اتصالات',
  ],
  disc: { str: 'سازه', arc: 'معماری', mec: 'مکانیک', ele: 'برق', civ: 'عمران' },
  mix: { IFC: 'صادرشده برای اجرا', IFA: 'صادرشده برای تأیید', IFR: 'صادرشده برای بررسی', SUP: 'منسوخ' },
  trans: 'ترانسمیتال‌ها',
  transTo: ['شرکت نمونه‌ی کارفرما', 'مهندسان مشاور نمونه', 'شرکت نمونه‌ی سازه‌ی فلزی'],
  purpose: ['برای تأیید', 'برای بررسی', 'برای اجرا'],
  state: ['در انتظار پاسخ', 'برگشتی · کد B', 'وصول تأیید شد'],
  docs: (n) => `${n} مدرک`,
  sent: 'ارسال',
  due: 'مهلت پاسخ',
  done: 'بسته شد',
};

const fr: Str = {
  title: 'Registre maître des documents',
  add: 'Nouveau bordereau',
  cols: ['N° de document', 'Titre', 'Discipline', 'Ind.', 'Statut', 'Commentaires'],
  titles: [
    'Plan d’ensemble, charpente zone B',
    'Élévations des façades nord et est',
    'Spécification des réseaux de ventilation',
    'Schéma unifilaire, TGBT',
    'Plan d’assainissement, VRD',
    'Note de calcul des assemblages',
  ],
  disc: { str: 'Structure', arc: 'Architecture', mec: 'CVC', ele: 'Électricité', civ: 'VRD' },
  mix: { IFC: 'Bon pour exécution', IFA: 'Pour approbation', IFR: 'Pour revue', SUP: 'Remplacé' },
  trans: 'Bordereaux d’envoi',
  transTo: ['Sample Client Ltd.', 'Sample Design Consultants', 'Sample Steel Works'],
  purpose: ['Pour approbation', 'Pour revue', 'Pour exécution'],
  state: ['En attente de réponse', 'Retourné · code B', 'Accusé de réception'],
  docs: (n) => `${n} documents`,
  sent: 'envoyé',
  due: 'réponse avant le',
  done: 'clos',
};

const S: Record<Lang, Str> = { en, fa, fr };

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  const total = MIX.reduce((a, m) => a + m.n, 0);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="engineering" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <span className="num text-sm text-fg-2">{num(total, lang)}</span>
        <span className="ms-auto hidden h-7 items-center gap-1.5 rounded-md bg-accent px-2.5 text-xs font-medium text-on-accent sm:inline-flex"><Send className="flip-rtl size-3.5" />{s.add}</span>
      </div>
      <div className="rounded-lg border border-line bg-surface p-3">
        <div className="flex h-2 gap-px overflow-hidden rounded-full">
          {MIX.map((m) => <span key={m.key} className="h-full" style={{ width: `${(m.n / total) * 100}%`, background: m.color }} />)}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {MIX.map((m) => (
            <li key={m.key} className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-[2px]" style={{ background: m.color }} />
              {m.key !== 'SUP' && <span className="font-medium">{m.key}</span>}
              <span className="text-fg-2">{s.mix[m.key]}</span>
              <span className="num font-medium">{num(m.n, lang)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_260px]">
        <Panel flush>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                <th className="px-2 sm:px-3 text-start font-medium">{s.cols[0]}</th>
                <th className="hidden px-2 sm:px-3 text-start font-medium md:table-cell">{s.cols[1]}</th>
                <th className="hidden px-2 sm:px-3 text-start font-medium xl:table-cell">{s.cols[2]}</th>
                <th className="px-2 text-center font-medium">{s.cols[3]}</th>
                <th className="px-2 sm:px-3 text-start font-medium">{s.cols[4]}</th>
                <th className="hidden px-2 sm:px-3 text-end font-medium sm:table-cell"><MessageSquare className="ms-auto size-3.5" aria-label={s.cols[5]} /></th>
              </tr>
            </thead>
            <tbody>
              {DOCS.map((d, i) => (
                <tr key={d.no} className="h-11 border-b border-line last:border-0">
                  <td className="max-w-0 px-2 sm:px-3">
                    <Code mono className="font-medium">{d.no}</Code>
                    <span className="block truncate text-xs text-fg-2 md:hidden">{s.titles[i]}</span>
                  </td>
                  <td className="hidden max-w-0 truncate px-2 sm:px-3 md:table-cell md:w-[38%]">{s.titles[i]}</td>
                  <td className="hidden whitespace-nowrap px-2 sm:px-3 text-fg-2 xl:table-cell">{s.disc[d.disc]}</td>
                  <td className="px-2 text-center">
                    <span className="inline-flex size-5 items-center justify-center rounded-sm border border-line font-mono text-xs font-semibold">{d.rev}</span>
                  </td>
                  <td className="px-2 sm:px-3"><Badge tone={TONE[d.st]}>{d.st}</Badge></td>
                  <td className="num hidden px-2 sm:px-3 text-end sm:table-cell">
                    {d.comments > 0 ? <span className="font-medium text-warning">{num(d.comments, lang)}</span> : <span className="text-fg-3">{num(0, lang)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title={s.trans} meta={num(TRANS.length, lang)} flush className="hidden md:flex">
          <ul>
            {TRANS.map((tr, i) => (
              <li key={tr.no} className="border-b border-line px-3 py-2 last:border-0">
                <div className="flex items-center gap-2">
                  <Code className="text-[13px] font-medium">{tr.no}</Code>
                  <Badge tone={tr.tone} className="ms-auto min-w-0">{s.state[i]}</Badge>
                </div>
                <p className="mt-1 truncate text-[13px]">{s.transTo[i]}</p>
                <p className="mt-0.5 truncate text-xs text-fg-2">{s.purpose[i]} · <span className="num">{s.docs(num(tr.docs, lang))}</span></p>
                <p className="num mt-0.5 truncate text-xs text-fg-2">
                  {s.sent} {day(tr.sent, lang)} · {i === 0 ? s.due : s.done} {day(tr.due, lang)}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
