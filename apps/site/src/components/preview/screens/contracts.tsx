import { FileCheck2 } from 'lucide-react';
import { ApprovalTimeline, Badge, Code, Panel, Progress, type StepState } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { day, money, moneyM, num, pct } from '../fmt';

/* Contracts: a client progress-billing statement — contract items with % complete, previous, this period and
   cumulative amounts, then retention, advance recovery and the net amount, and the statement status.
   All amounts are derived from the item table so the totals add up. Synthetic data. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Contracts', 'Client statements'],
  fa: ['قراردادها', 'صورت‌وضعیت‌های کارفرما'],
  fr: ['Contrats', 'Situations client'],
};

const ITEMS = [
  { code: '1.0', value: 420000, prev: 80, cum: 85 },
  { code: '2.0', value: 610000, prev: 100, cum: 100 },
  { code: '3.0', value: 1180000, prev: 92, cum: 100 },
  { code: '4.0', value: 2340000, prev: 54, cum: 66 },
  { code: '5.0', value: 1260000, prev: 12, cum: 21 },
  { code: '6.0', value: 1890000, prev: 18, cum: 27 },
].map((r) => ({ ...r, prevA: (r.value * r.prev) / 100, cumA: (r.value * r.cum) / 100, thisA: (r.value * (r.cum - r.prev)) / 100 }));
const SUM = (k: 'value' | 'prevA' | 'cumA' | 'thisA') => ITEMS.reduce((a, r) => a + r[k], 0);
const VALUE = SUM('value');
const THIS = SUM('thisA');
const RET = THIS * 0.05;
const ADV = THIS * 0.1;
const NET = THIS - RET - ADV;
const STATES: StepState[] = ['done', 'done', 'done', 'current', 'upcoming'];
const WHEN = ['2026-11-21', '2026-11-23', '2026-11-24'];

const en = {
  title: 'Client statement No. 11',
  period: 'November 2026',
  contract: 'C-2026-004 · Sample Client Ltd.',
  status: 'Submitted to client',
  cols: ['Item', 'Contract value', '% complete', 'Previous', 'This period', 'Cumulative'],
  items: ['Preliminaries and site set-up', 'Earthworks', 'Substructure', 'Superstructure, steel frame', 'Building envelope', 'MEP services'],
  total: 'Total',
  summary: 'This statement',
  lines: ['Work done this period', 'Retention (5%)', 'Advance recovery (10%)', 'Net amount due'],
  exVat: 'Excluding VAT · cumulative to date',
  steps: [
    { title: 'Prepared', actor: 'Ali S. · Quantity surveyor' },
    { title: 'Internal approval', actor: 'Nadia F. · Commercial manager' },
    { title: 'Submitted to client', actor: 'Sample Client Ltd.' },
    { title: 'Client certification', actor: 'Client’s engineer' },
    { title: 'Invoice', actor: 'Created in Finance on certification' },
  ],
  due: (d: string) => `Due ${d}`,
  next: 'Next',
  flow: 'Status',
};
type Str = typeof en;

const fa: Str = {
  title: 'صورت‌وضعیت شماره‌ی ۱۱ کارفرما',
  period: 'آبان ۱۴۰۵',
  contract: 'C-2026-004 · شرکت نمونه‌ی کارفرما',
  status: 'ارسال‌شده به کارفرما',
  cols: ['ردیف', 'مبلغ قرارداد', 'درصد پیشرفت', 'قبلی', 'این دوره', 'تجمعی'],
  items: ['تجهیز و برچیدن کارگاه', 'عملیات خاکی', 'زیرسازه و فونداسیون', 'اسکلت فلزی', 'پوسته‌ی ساختمان', 'تأسیسات مکانیکی و برقی'],
  total: 'جمع',
  summary: 'این صورت‌وضعیت',
  lines: ['کار انجام‌شده در این دوره', 'سپرده‌ی حسن انجام کار (۵٪)', 'کسر پیش‌پرداخت (۱۰٪)', 'خالص قابل دریافت'],
  exVat: 'بدون مالیات بر ارزش افزوده · تجمعی تا امروز',
  steps: [
    { title: 'تهیه', actor: 'علی س. · متره و برآورد' },
    { title: 'تأیید داخلی', actor: 'نادیا ف. · مدیر بازرگانی' },
    { title: 'ارسال به کارفرما', actor: 'شرکت نمونه‌ی کارفرما' },
    { title: 'تأیید کارفرما', actor: 'دستگاه نظارت' },
    { title: 'صورت‌حساب', actor: 'پس از تأیید در مالی صادر می‌شود' },
  ],
  due: (d) => `مهلت ${d}`,
  next: 'بعدی',
  flow: 'وضعیت',
};

const fr: Str = {
  title: 'Situation client n° 11',
  period: 'novembre 2026',
  contract: 'C-2026-004 · Sample Client Ltd.',
  status: 'Envoyée au client',
  cols: ['Poste', 'Montant du marché', 'Avancement', 'Précédent', 'Période', 'Cumul'],
  items: ['Installations de chantier', 'Terrassements', 'Infrastructure', 'Superstructure, charpente', 'Enveloppe du bâtiment', 'Lots techniques'],
  total: 'Total',
  summary: 'Cette situation',
  lines: ['Travaux de la période', 'Retenue de garantie (5 %)', 'Remboursement de l’avance (10 %)', 'Net à payer'],
  exVat: 'Hors TVA · cumul à date',
  steps: [
    { title: 'Établie', actor: 'Ali S. · Économiste' },
    { title: 'Validation interne', actor: 'Nadia F. · Responsable commerciale' },
    { title: 'Envoyée au client', actor: 'Sample Client Ltd.' },
    { title: 'Visa du client', actor: 'Maître d’œuvre' },
    { title: 'Facture', actor: 'Créée en Finance après visa' },
  ],
  due: (d) => `Échéance ${d}`,
  next: 'Suivant',
  flow: 'Statut',
};

const S: Record<Lang, Str> = { en, fa, fr };

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  const cumPct = (SUM('cumA') / VALUE) * 100;
  const when = [...WHEN.map((d) => day(d, lang)), s.due(day('2026-12-08', lang)), s.next];
  const ledger = [THIS, -RET, -ADV, NET];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="contracts" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <span className="text-sm text-fg-2">{s.period}</span>
        <Badge tone="info" className="ms-auto">{s.status}</Badge>
        <p className="flex w-full min-w-0 items-center gap-2 text-xs text-fg-2">
          <Code>CS-011</Code><span className="truncate">{s.contract}</span>
          <span className="num ms-auto hidden whitespace-nowrap sm:inline">{moneyM(VALUE, lang)} · {pct(cumPct, lang, 0)}</span>
        </p>
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_270px]">
        <Panel flush>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                <th className="px-2 sm:px-3 text-start font-medium">{s.cols[0]}</th>
                <th className="hidden px-2 sm:px-3 text-end font-medium md:table-cell">{s.cols[1]}</th>
                <th className="px-2 sm:px-3 text-start font-medium">{s.cols[2]}</th>
                <th className="hidden px-2 sm:px-3 text-end font-medium lg:table-cell">{s.cols[3]}</th>
                <th className="px-2 sm:px-3 text-end font-medium">{s.cols[4]}</th>
                <th className="hidden px-2 sm:px-3 text-end font-medium sm:table-cell">{s.cols[5]}</th>
              </tr>
            </thead>
            <tbody>
              {ITEMS.map((r, i) => (
                <tr key={r.code} className="h-10 border-b border-line">
                  <td className="w-[40%] max-w-0 truncate px-2 sm:w-[32%] sm:px-3"><span className="num me-1.5 text-fg-2">{num(i + 1, lang)}</span>{s.items[i]}</td>
                  <td className="num hidden whitespace-nowrap px-2 sm:px-3 text-end text-fg-2 md:table-cell">{money(r.value, lang)}</td>
                  <td className="px-2 sm:px-3">
                    <span className="flex items-center gap-2">
                      <Progress value={r.cum} marker={r.prev} tone={r.cum === 100 ? 'success' : 'accent'} className="hidden w-14 sm:block" />
                      <span className="num w-9 text-xs">{pct(r.cum, lang, 0)}</span>
                    </span>
                  </td>
                  <td className="num hidden whitespace-nowrap px-2 sm:px-3 text-end text-fg-2 lg:table-cell">{money(r.prevA, lang)}</td>
                  <td className={`num whitespace-nowrap px-2 sm:px-3 text-end ${r.thisA ? 'font-medium' : 'text-fg-3'}`}>{money(r.thisA, lang)}</td>
                  <td className="num hidden whitespace-nowrap px-2 sm:px-3 text-end sm:table-cell">{money(r.cumA, lang)}</td>
                </tr>
              ))}
              <tr className="h-9 bg-surface-2 text-sm font-semibold">
                <td className="px-2 sm:px-3">{s.total}</td>
                <td className="num hidden whitespace-nowrap px-2 sm:px-3 text-end md:table-cell">{money(VALUE, lang)}</td>
                <td className="num px-2 sm:px-3 text-xs">{pct(cumPct, lang, 0)}</td>
                <td className="num hidden whitespace-nowrap px-2 sm:px-3 text-end lg:table-cell">{money(SUM('prevA'), lang)}</td>
                <td className="num whitespace-nowrap px-2 sm:px-3 text-end">{money(THIS, lang)}</td>
                <td className="num hidden whitespace-nowrap px-2 sm:px-3 text-end sm:table-cell">{money(SUM('cumA'), lang)}</td>
              </tr>
            </tbody>
          </table>
        </Panel>
        <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:flex xl:flex-col">
          <Panel title={s.summary} icon={<FileCheck2 />}>
            <dl className="flex flex-col text-[13px]">
              {s.lines.map((l, i) => (
                <div key={l} className={`flex items-baseline gap-2 py-1 ${i === 3 ? 'mt-1 border-t border-line pt-2 text-sm font-semibold' : ''}`}>
                  <dt className={`min-w-0 flex-1 truncate ${i === 1 || i === 2 ? 'text-fg-2' : ''}`}>{l}</dt>
                  <dd className="num whitespace-nowrap"><span dir="ltr">{ledger[i] < 0 ? `−${money(-ledger[i], lang)}` : money(ledger[i], lang)}</span></dd>
                </div>
              ))}
            </dl>
            <p className="mt-1 text-2xs text-fg-2">{s.exVat}</p>
          </Panel>
          <Panel title={s.flow} className="hidden md:flex">
            <ApprovalTimeline steps={s.steps.map((st, i) => ({ ...st, state: STATES[i], when: when[i] }))} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
