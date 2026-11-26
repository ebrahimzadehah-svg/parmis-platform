import { Badge, Code, KpiTile, Panel, type Tone } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { money, moneyM, num, pct } from '../fmt';

/* Company home: KPIs, my approval queue, cash in/out (inline SVG, LTR time axis), recent activity. Synthetic data. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Home', 'Overview'],
  fa: ['خانه', 'نمای کلی'],
  fr: ['Accueil', 'Vue d’ensemble'],
};

const QUEUE = [
  { code: 'PR-0412', mod: 'procurement', amount: 18400, kind: 'approve' },
  { code: 'INV-2291', mod: 'finance', amount: 42900, kind: 'review' },
  { code: 'LV-0087', mod: 'hr', amount: 0, kind: 'approve' },
  { code: 'NCR-031', mod: 'hse-quality', amount: 0, kind: 'approve' },
] as const;

const ACTS = [
  { mod: 'hr', time: [9, 12] },
  { mod: 'procurement', time: [8, 47] },
  { mod: 'procurement', time: null },
  { mod: 'hse-quality', time: null },
] as const;

const CASH_IN = [62, 70, 58, 74, 81, 77];
const CASH_OUT = [55, 61, 60, 63, 69, 64];

const en = {
  greeting: 'Good morning, Lena',
  date: 'Thursday 26 November',
  kpis: [
    { label: 'Cash position', value: (l: Lang) => moneyM(4820000, l), sub: (l: Lang) => `+${pct(3.1, l)} vs last month`, tone: 'success' as Tone | undefined },
    { label: 'Pending approvals', value: (l: Lang) => num(6, l), sub: () => '2 due today', tone: 'warning' as Tone | undefined },
    { label: 'Open purchase orders', value: (l: Lang) => num(23, l), sub: (l: Lang) => `${money(612400, l)} committed`, tone: undefined as Tone | undefined },
    { label: 'HSE observations (month)', value: (l: Lang) => num(14, l), sub: () => '3 open actions', tone: undefined as Tone | undefined },
  ],
  waiting: 'Waiting for your approval',
  approve: 'Approve',
  review: 'Review',
  queue: ['Laptops for new hires', 'Supplier invoice, office services', 'Leave request, 5 days', 'Non-conformity close-out'],
  steps: ['Step 2 of 3', 'Review', 'Waiting', 'Waiting'],
  cash: 'Cash in and out',
  cashMeta: 'last 6 months',
  cashIn: 'In',
  cashOut: 'Out',
  months: ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'],
  activity: 'Activity',
  acts: [
    'Voucher V-1184 created from November payroll',
    'PO-0388 approved · commitment recorded in Finance',
    'Goods received for PO-0371',
    'Inspection IN-219 completed',
  ],
  yesterday: 'Yesterday',
};
type Str = typeof en;

const fa: Str = {
  greeting: 'صبح بخیر، لنا',
  date: 'پنج‌شنبه ۵ آذر',
  kpis: [
    { label: 'موجودی نقد', value: (l) => moneyM(4820000, l), sub: (l) => `${pct(3.1, l)} افزایش نسبت به ماه قبل`, tone: 'success' },
    { label: 'تأییدهای در انتظار', value: (l) => num(6, l), sub: () => '۲ مورد مهلتش امروز است', tone: 'warning' },
    { label: 'سفارش‌های خرید باز', value: (l) => num(23, l), sub: (l) => `${money(612400, l)} تعهد`, tone: undefined },
    { label: 'مشاهدات HSE (این ماه)', value: (l) => num(14, l), sub: () => '۳ اقدام باز', tone: undefined },
  ],
  waiting: 'در انتظار تأیید شما',
  approve: 'تأیید',
  review: 'بررسی',
  queue: ['لپ‌تاپ برای کارکنان جدید', 'فاکتور خرید، خدمات اداری', 'درخواست مرخصی، ۵ روز', 'بستن عدم‌انطباق'],
  steps: ['گام ۲ از ۳', 'بررسی', 'در انتظار', 'در انتظار'],
  cash: 'ورود و خروج نقد',
  cashMeta: '۶ ماه اخیر',
  cashIn: 'ورود',
  cashOut: 'خروج',
  months: ['خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان'],
  activity: 'فعالیت‌ها',
  acts: [
    'سند V-1184 از حقوق آبان ساخته شد',
    'سفارش PO-0388 تأیید شد · تعهد در مالی ثبت شد',
    'رسید کالای سفارش PO-0371',
    'بازرسی IN-219 انجام شد',
  ],
  yesterday: 'دیروز',
};

const fr: Str = {
  greeting: 'Bonjour, Lena',
  date: 'jeudi 26 novembre',
  kpis: [
    { label: 'Trésorerie', value: (l) => moneyM(4820000, l), sub: (l) => `+${pct(3.1, l)} vs mois précédent`, tone: 'success' },
    { label: 'Approbations en attente', value: (l) => num(6, l), sub: () => '2 à traiter aujourd’hui', tone: 'warning' },
    { label: 'Commandes ouvertes', value: (l) => num(23, l), sub: (l) => `${money(612400, l)} engagés`, tone: undefined },
    { label: 'Observations HSE (mois)', value: (l) => num(14, l), sub: () => '3 actions ouvertes', tone: undefined },
  ],
  waiting: 'En attente de votre approbation',
  approve: 'Approuver',
  review: 'Examiner',
  queue: ['Ordinateurs pour les nouvelles recrues', 'Facture fournisseur, services généraux', 'Demande de congé, 5 jours', 'Clôture d’une non-conformité'],
  steps: ['Étape 2 sur 3', 'Examen', 'En attente', 'En attente'],
  cash: 'Encaissements et décaissements',
  cashMeta: '6 derniers mois',
  cashIn: 'Entrées',
  cashOut: 'Sorties',
  months: ['juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.'],
  activity: 'Activité',
  acts: [
    'Pièce V-1184 créée depuis la paie de novembre',
    'PO-0388 approuvée · engagement enregistré en Finance',
    'Réception des marchandises de la PO-0371',
    'Inspection IN-219 terminée',
  ],
  yesterday: 'Hier',
};

const S: Record<Lang, Str> = { en, fa, fr };

function CashBars({ s }: { s: Str }) {
  return (
    <div>
      <div dir="ltr">
      <svg viewBox="0 0 300 120" className="h-auto w-full" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <line key={i} x1="0" x2="300" y1={10 + i * 30} y2={10 + i * 30} stroke="var(--line)" />)}
        {CASH_IN.map((v, i) => (
          <g key={i}>
            <rect x={14 + i * 48} y={100 - v} width="14" height={v} rx="2" fill="var(--chart-1)" />
            <rect x={30 + i * 48} y={100 - CASH_OUT[i]} width="14" height={CASH_OUT[i]} rx="2" fill="var(--chart-2)" opacity=".8" />
            <text x={29 + i * 48} y="116" textAnchor="middle" fontSize="9" fill="var(--fg-2)">{s.months[i]}</text>
          </g>
        ))}
      </svg>
      </div>
      <div className="mt-1 flex gap-3 text-xs text-fg-2">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2.5 rounded-[2px] bg-chart-1" />{s.cashIn}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2.5 rounded-[2px] bg-chart-2" />{s.cashOut}</span>
      </div>
    </div>
  );
}

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  const time = (t: readonly [number, number] | null) =>
    t ? `${num(t[0], lang).padStart(2, lang === 'fa' ? '۰' : '0')}:${num(t[1], lang).padStart(2, lang === 'fa' ? '۰' : '0')}` : s.yesterday;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.greeting}</h3>
        <span className="text-xs text-fg-2">{s.date}</span>
      </div>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {s.kpis.map((k) => <KpiTile key={k.label} label={k.label} value={k.value(lang)} sub={k.sub(lang)} tone={k.tone} />)}
      </div>
      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <Panel title={s.waiting} meta={num(QUEUE.length, lang)} flush>
          <ul>
            {QUEUE.map((q, i) => (
              <li key={q.code} className="flex min-h-11 items-center gap-2.5 border-b border-line px-3 py-1.5 last:border-0">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug={q.mod} className="size-3.5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{s.queue[i]}</span>
                  <span className="flex items-center gap-2 text-xs text-fg-2"><Code>{q.code}</Code>{q.amount > 0 && <span className="num whitespace-nowrap">{money(q.amount, lang)}</span>}</span>
                </span>
                <Badge tone="info" className="max-sm:hidden">{s.steps[i]}</Badge>
                <span className="inline-flex h-7 shrink-0 items-center rounded-md bg-accent px-2.5 text-xs font-medium text-on-accent">{q.kind === 'review' ? s.review : s.approve}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="flex min-w-0 flex-col gap-3">
          <Panel title={s.cash} meta={s.cashMeta}><CashBars s={s} /></Panel>
          <Panel title={s.activity} flush className="hidden lg:flex">
            <ul className="py-1">
              {ACTS.slice(0, 3).map((a, i) => (
                <li key={i} className="flex items-start gap-2 px-3 py-1.5 text-xs">
                  <Glyph slug={a.mod} className="mt-0.5 size-3.5 shrink-0 text-fg-2" />
                  <span className="min-w-0 flex-1 text-fg">{s.acts[i]}</span>
                  <span className="num shrink-0 text-fg-2">{time(a.time)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
