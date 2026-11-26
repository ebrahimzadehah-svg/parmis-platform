import { Badge, Code, KpiTile, Panel, type Tone } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { money, num } from '../fmt';

/* Procurement: purchase requests and orders with their stage (Request → Approval → Order → Received → Invoiced),
   commitments recorded in Finance on order approval, and the count per stage. Synthetic data. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Procurement', 'Requests & orders'],
  fa: ['خرید', 'درخواست‌ها و سفارش‌ها'],
  fr: ['Achats', 'Demandes et commandes'],
};

const ROWS: { no: string; sup: number; amount: number; stage: number; tone: Tone }[] = [
  { no: 'PR-0415', sup: -1, amount: 9600, stage: 1, tone: 'neutral' },
  { no: 'PR-0412', sup: -1, amount: 18400, stage: 2, tone: 'info' },
  { no: 'PO-0388', sup: 0, amount: 12750, stage: 3, tone: 'accent' },
  { no: 'PO-0371', sup: 1, amount: 8930, stage: 4, tone: 'success' },
  { no: 'PO-0365', sup: 2, amount: 21600, stage: 5, tone: 'purple' },
];
const BY_STAGE = [9, 6, 23, 14, 12];

const en = {
  title: 'Requests & orders',
  add: 'New request',
  cols: ['No.', 'Item', 'Supplier', 'Amount', 'Stage'],
  items: ['Office cleaning, annual contract', 'Laptops (12)', 'Safety equipment', 'Spare parts', 'Office furniture'],
  suppliers: ['Sample Safety Co.', 'Sample Parts Co.', 'Sample Interiors Ltd.'],
  stages: ['Request', 'Approval', 'Order', 'Received', 'Invoiced'],
  labels: ['Draft request', 'In approval', 'Ordered · committed', 'Goods received', 'Invoice matched'],
  commit: 'Commitments this month',
  commitSub: 'Recorded in Finance on PO approval',
  byStage: 'By stage',
};
type Str = typeof en;

const fa: Str = {
  title: 'درخواست‌ها و سفارش‌ها',
  add: 'درخواست جدید',
  cols: ['شماره', 'قلم', 'تأمین‌کننده', 'مبلغ', 'مرحله'],
  items: ['نظافت دفتر، قرارداد سالانه', 'لپ‌تاپ (۱۲ عدد)', 'تجهیزات ایمنی', 'قطعات یدکی', 'مبلمان اداری'],
  suppliers: ['شرکت نمونه‌ی ایمنی', 'شرکت نمونه‌ی قطعات', 'شرکت نمونه‌ی دکوراسیون'],
  stages: ['درخواست', 'تأیید', 'سفارش', 'رسید', 'فاکتور'],
  labels: ['پیش‌نویس درخواست', 'در تأیید', 'سفارش شد · تعهد ثبت شد', 'کالا رسید شد', 'فاکتور تطبیق شد'],
  commit: 'تعهدهای این ماه',
  commitSub: 'با تأیید سفارش در مالی ثبت می‌شود',
  byStage: 'بر اساس مرحله',
};

const fr: Str = {
  title: 'Demandes et commandes',
  add: 'Nouvelle demande',
  cols: ['N°', 'Article', 'Fournisseur', 'Montant', 'Étape'],
  items: ['Nettoyage des bureaux, contrat annuel', 'Ordinateurs portables (12)', 'Équipements de sécurité', 'Pièces détachées', 'Mobilier de bureau'],
  suppliers: ['Sample Safety Co.', 'Sample Parts Co.', 'Sample Interiors Ltd.'],
  stages: ['Demande', 'Approbation', 'Commande', 'Réception', 'Facture'],
  labels: ['Demande en brouillon', 'En approbation', 'Commandée · engagée', 'Marchandises reçues', 'Facture rapprochée'],
  commit: 'Engagements du mois',
  commitSub: 'Enregistrés en Finance à l’approbation de la commande',
  byStage: 'Par étape',
};

const S: Record<Lang, Str> = { en, fa, fr };

function Stages({ stage, tone, names }: { stage: number; tone: Tone; names: string[] }) {
  const fill: Record<Tone, string> = {
    neutral: 'bg-neutral', info: 'bg-info', accent: 'bg-accent', success: 'bg-success', purple: 'bg-purple', warning: 'bg-warning', danger: 'bg-danger',
  };
  return (
    <span className="flex w-16 shrink-0 gap-0.5 sm:w-24" aria-label={names.slice(0, stage).join(' → ')}>
      {names.map((n, i) => <span key={n} className={`h-1.5 flex-1 rounded-full ${i < stage ? fill[tone] : 'bg-surface-3'}`} />)}
    </span>
  );
}

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  const commit = 146200;
  const maxStage = Math.max(...BY_STAGE);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="procurement" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <span className="num text-sm text-fg-2">{num(BY_STAGE.reduce((a, b) => a + b, 0), lang)}</span>
        <span className="ms-auto inline-flex h-7 items-center rounded-md bg-accent px-2.5 text-xs font-medium text-on-accent">+ {s.add}</span>
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_220px]">
        <Panel flush>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                {s.cols.map((c, i) => (
                  <th key={c} className={`px-2 sm:px-3 font-medium ${i === 3 ? 'text-end' : 'text-start'} ${i === 2 ? 'hidden lg:table-cell' : ''} ${i === 3 ? 'hidden sm:table-cell' : ''}`}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r, i) => (
                <tr key={r.no} className="h-12 border-b border-line last:border-0">
                  <td className="px-2 sm:px-3"><Code className="font-medium">{r.no}</Code></td>
                  <td className="w-[40%] max-w-0 truncate px-2 sm:w-[28%] sm:px-3">{s.items[i]}</td>
                  <td className="hidden max-w-0 truncate px-2 sm:px-3 text-fg-2 lg:table-cell">{r.sup < 0 ? '—' : s.suppliers[r.sup]}</td>
                  <td className="num hidden whitespace-nowrap px-2 sm:px-3 text-end font-medium sm:table-cell">{money(r.amount, lang)}</td>
                  <td className="px-2 sm:px-3 sm:w-[36%]">
                    <div className="flex items-center gap-2">
                      <Stages stage={r.stage} tone={r.tone} names={s.stages} />
                      <Badge tone={r.tone} variant="plain" className="min-w-0 max-sm:hidden">{s.labels[i]}</Badge>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <div className="hidden min-w-0 flex-col gap-3 xl:flex">
          <KpiTile label={s.commit} value={money(commit, lang)} sub={s.commitSub} />
          <Panel title={s.byStage}>
            <ul className="flex flex-col gap-2">
              {s.stages.map((st, i) => (
                <li key={st} className="grid grid-cols-[16px_1fr_auto] items-center gap-2 text-xs">
                  <span className="num flex size-4 items-center justify-center rounded-full bg-surface-2 text-2xs text-fg-2">{num(i + 1, lang)}</span>
                  <span className="min-w-0">
                    <span className="block truncate">{st}</span>
                    <span className="mt-0.5 block h-1 rounded-full bg-accent" style={{ width: `${(BY_STAGE[i] / maxStage) * 100}%`, opacity: i === 2 ? 1 : 0.5 }} />
                  </span>
                  <span className="num font-medium">{num(BY_STAGE[i], lang)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
