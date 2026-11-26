import { Badge, Code, HBars, Panel, type Tone } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { day, money, num } from '../fmt';

/* Finance: voucher list with the source module of each voucher ("Auto" = created by another module's event),
   a totals row, and payables by age. Synthetic data. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Finance', 'Vouchers'],
  fa: ['مالی', 'اسناد حسابداری'],
  fr: ['Finance', 'Pièces comptables'],
};

type Src = 'hr' | 'finance' | 'procurement' | 'contracts' | 'subcontracts';
type St = 'posted' | 'approval' | 'draft';

const ROWS: { no: string; date: string; src: Src; auto: boolean; amount: number; st: St }[] = [
  { no: 'V-1184', date: '2026-11-26', src: 'hr', auto: true, amount: 284310, st: 'posted' },
  { no: 'V-1183', date: '2026-11-26', src: 'finance', auto: false, amount: 42900, st: 'approval' },
  { no: 'V-1182', date: '2026-11-25', src: 'procurement', auto: true, amount: 12750, st: 'posted' },
  { no: 'V-1181', date: '2026-11-25', src: 'contracts', auto: true, amount: 212500, st: 'posted' },
  { no: 'V-1180', date: '2026-11-24', src: 'finance', auto: false, amount: 1800, st: 'draft' },
  { no: 'V-1179', date: '2026-11-24', src: 'subcontracts', auto: true, amount: 64200, st: 'approval' },
];
const TOTAL = ROWS.reduce((a, r) => a + r.amount, 0);
const AGING = [412, 236, 88, 31, 12]; // k€
const TONE: Record<St, Tone> = { posted: 'accent', approval: 'info', draft: 'neutral' };

const en = {
  title: 'Vouchers',
  add: 'New voucher',
  views: ['All', 'Draft', 'In approval', 'Posted'],
  cols: ['No.', 'Date', 'Description', 'Source', 'Amount', 'Status'],
  desc: ['November payroll accrual', 'Supplier invoice INV-2291, office services', 'Commitment for PO-0388', 'Customer invoice CI-0207', 'Petty cash replenishment', 'Subcontract statement SC-0087'],
  total: (n: string) => `Total (${n})`,
  auto: 'Auto',
  status: { posted: 'Posted', approval: 'In approval', draft: 'Draft' } as Record<St, string>,
  src: { hr: 'HR', finance: 'Finance', procurement: 'Procurement', contracts: 'Contracts', subcontracts: 'Subcontracts' } as Record<Src, string>,
  aging: 'Payables by age',
  agingRows: ['Current', '1–30 days', '31–60 days', '61–90 days', '90+ days'],
  k: (v: string) => `€${v}k`,
};
type Str = typeof en;

const fa: Str = {
  title: 'اسناد حسابداری',
  add: 'سند جدید',
  views: ['همه', 'پیش‌نویس', 'در تأیید', 'ثبت‌شده'],
  cols: ['شماره', 'تاریخ', 'شرح', 'منبع', 'مبلغ', 'وضعیت'],
  desc: ['سند تعهدی حقوق آبان', 'فاکتور خرید INV-2291، خدمات اداری', 'تعهد سفارش PO-0388', 'فاکتور فروش CI-0207', 'شارژ تنخواه‌گردان', 'صورت‌وضعیت پیمانکار جزء SC-0087'],
  total: (n) => `جمع (${n})`,
  auto: 'خودکار',
  status: { posted: 'ثبت‌شده', approval: 'در تأیید', draft: 'پیش‌نویس' },
  src: { hr: 'منابع انسانی', finance: 'مالی', procurement: 'خرید', contracts: 'قراردادها', subcontracts: 'پیمانکاران جزء' },
  aging: 'پرداختنی‌ها بر اساس سن',
  agingRows: ['جاری', '۱ تا ۳۰ روز', '۳۱ تا ۶۰ روز', '۶۱ تا ۹۰ روز', 'بیش از ۹۰ روز'],
  k: (v) => `${v} هزار €`,
};

const fr: Str = {
  title: 'Pièces comptables',
  add: 'Nouvelle pièce',
  views: ['Toutes', 'Brouillon', 'En approbation', 'Comptabilisées'],
  cols: ['N°', 'Date', 'Libellé', 'Origine', 'Montant', 'Statut'],
  desc: ['Provision paie de novembre', 'Facture fournisseur INV-2291, services généraux', 'Engagement de la PO-0388', 'Facture client CI-0207', 'Réapprovisionnement de la caisse', 'Situation sous-traitant SC-0087'],
  total: (n) => `Total (${n})`,
  auto: 'Auto',
  status: { posted: 'Comptabilisée', approval: 'À approuver', draft: 'Brouillon' },
  src: { hr: 'RH', finance: 'Finance', procurement: 'Achats', contracts: 'Contrats', subcontracts: 'Sous-traitance' },
  aging: 'Dettes fournisseurs par ancienneté',
  agingRows: ['Non échu', '1 à 30 j', '31 à 60 j', '61 à 90 j', '+ de 90 j'],
  k: (v) => `${v} k€`,
};

const S: Record<Lang, Str> = { en, fa, fr };

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="finance" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <span className="num text-sm text-fg-2">{num(1184, lang)}</span>
        <span className="ms-auto inline-flex h-7 items-center rounded-md bg-accent px-2.5 text-xs font-medium text-on-accent">+ {s.add}</span>
      </div>
      <div className="flex gap-4 overflow-hidden border-b border-line text-sm">
        {s.views.map((v, i) => <span key={v} className={`-mb-px whitespace-nowrap pb-2 ${i === 0 ? 'border-b-2 border-fg font-medium' : 'text-fg-2'}`}>{v}</span>)}
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_240px]">
        <Panel flush>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                {s.cols.map((c, i) => (
                  <th key={c} className={`px-2 sm:px-3 font-medium ${i === 4 ? 'text-end' : 'text-start'} ${i === 1 || i === 3 ? 'hidden sm:table-cell' : ''} ${i === 2 ? 'hidden md:table-cell' : ''}`}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r, i) => (
                <tr key={r.no} className="h-9 border-b border-line">
                  <td className="px-2 sm:px-3"><Code className="font-medium">{r.no}</Code></td>
                  <td className="num hidden whitespace-nowrap px-2 sm:px-3 text-fg-2 sm:table-cell">{day(r.date, lang)}</td>
                  <td className="hidden max-w-0 truncate px-2 sm:px-3 md:table-cell md:w-[36%]">{s.desc[i]}</td>
                  <td className="hidden px-2 sm:px-3 sm:table-cell">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs">
                      <Glyph slug={r.src} className="size-3.5 text-fg-2" />{s.src[r.src]}
                      {r.auto && <span className="rounded-sm bg-accent-soft px-1 text-2xs font-medium text-accent-text">{s.auto}</span>}
                    </span>
                  </td>
                  <td className="num whitespace-nowrap px-2 sm:px-3 text-end font-medium">{money(r.amount, lang)}</td>
                  <td className="px-2 sm:px-3"><Badge tone={TONE[r.st]}>{s.status[r.st]}</Badge></td>
                </tr>
              ))}
              <tr className="h-9 bg-surface-2 text-sm font-semibold">
                <td className="whitespace-nowrap px-2 sm:px-3">{s.total(num(ROWS.length, lang))}</td>
                <td className="hidden sm:table-cell" /><td className="hidden md:table-cell" /><td className="hidden sm:table-cell" />
                <td className="num whitespace-nowrap px-2 sm:px-3 text-end">{money(TOTAL, lang)}</td><td />
              </tr>
            </tbody>
          </table>
        </Panel>
        <Panel title={s.aging} className="hidden md:flex">
          <HBars rows={AGING.map((value, i) => ({ label: s.agingRows[i], value, emphasis: i === 0 }))} valueFormat={(v) => s.k(num(v, lang))} />
        </Panel>
      </div>
    </div>
  );
}
