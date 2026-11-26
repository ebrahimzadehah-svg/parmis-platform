import { Check, Clock } from 'lucide-react';
import { Avatar, Badge, Code, KpiTile, Panel, type Tone } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { day, money, num, pct } from '../fmt';

/* HR: payroll run summary (headcount, gross, net, employer charges) with its steps, leave requests, and an
   attendance heat-strip for the month (left to right in every language; weekends follow the locale: Friday in
   Persian, Saturday–Sunday otherwise; the Persian strip shows Aban, the Solar Hijri month just closed).
   Synthetic data, reference date 2026-11-26. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['HR', 'Payroll'],
  fa: ['منابع انسانی', 'حقوق و دستمزد'],
  fr: ['RH', 'Paie'],
};

const TODAY = '2026-11-26';
const GROSS = 391600;
const NET = 284310;
const CHARGES = 118240;
type LvSt = 'pending' | 'approved' | 'returned';
const LV_TONE: Record<LvSt, Tone> = { pending: 'info', approved: 'success', returned: 'warning' };
const LEAVES: { name: string; from: string; to: string; days: number; type: number; st: LvSt }[] = [
  { name: 'Sara M.', from: '2026-12-15', to: '2026-12-19', days: 5, type: 0, st: 'pending' },
  { name: 'Julie R.', from: '2026-12-22', to: '2027-01-02', days: 8, type: 0, st: 'pending' },
  { name: 'Omid R.', from: '2026-11-24', to: '2026-11-25', days: 2, type: 1, st: 'approved' },
  { name: 'Karim S.', from: '2026-12-03', to: '2026-12-03', days: 1, type: 2, st: 'approved' },
  { name: 'Mina H.', from: '2027-01-12', to: '2027-01-14', days: 3, type: 3, st: 'returned' },
];
const MONTH_START: Record<'greg' | 'fa', string> = { greg: '2026-11-01', fa: '2026-10-23' }; // 1 November · 1 Aban 1405
const DIPS: Record<string, number> = { '1-9': 0.78, '2-16': 0.81, '0-20': 0.84 };

const en = {
  title: 'Payroll run',
  period: 'November 2026',
  steps: ['Calculated', 'Reviewed', 'Approved', 'Posted to Finance', 'Bank transfer'],
  kHead: 'Headcount',
  kHeadSub: (n: string) => `+${n} new hires`,
  kGross: 'Gross pay',
  kGrossSub: (p: string) => `+${p} vs October`,
  kNet: 'Net pay',
  kNetSub: (d: string) => `Paid on ${d}`,
  kCharges: 'Employer charges',
  kChargesSub: (p: string) => `${p} of gross`,
  voucher: 'Voucher',
  people: ['Sara M.', 'Julie R.', 'Omid R.', 'Karim S.', 'Mina H.'],
  leave: 'Leave requests',
  types: ['Annual leave', 'Sick leave', 'Training', 'Unpaid leave'],
  days: (n: string) => `${n} d`,
  st: { pending: 'Pending', approved: 'Approved', returned: 'Returned' } as Record<LvSt, string>,
  att: 'Attendance',
  attMonth: 'November',
  units: ['Head office', 'Logistics centre', 'Field teams'],
  low: 'Lower',
  high: 'Higher',
  weekend: 'Weekend',
  upcoming: 'Upcoming',
};
type Str = typeof en;

const fa: Str = {
  title: 'اجرای حقوق و دستمزد',
  period: 'آبان ۱۴۰۵',
  steps: ['محاسبه', 'بازبینی', 'تأیید', 'ثبت در مالی', 'انتقال بانکی'],
  kHead: 'تعداد کارکنان',
  kHeadSub: (n) => `${n} استخدام جدید`,
  kGross: 'حقوق ناخالص',
  kGrossSub: (p) => `${p} افزایش نسبت به مهر`,
  kNet: 'حقوق خالص',
  kNetSub: (d) => `پرداخت در ${d}`,
  kCharges: 'سهم کارفرما',
  kChargesSub: (p) => `${p} از ناخالص`,
  voucher: 'سند',
  people: ['سارا م.', 'ژولی ر.', 'امید ر.', 'کریم س.', 'مینا ه.'],
  leave: 'درخواست‌های مرخصی',
  types: ['مرخصی استحقاقی', 'مرخصی استعلاجی', 'آموزش', 'مرخصی بدون حقوق'],
  days: (n) => `${n} روز`,
  st: { pending: 'در انتظار', approved: 'تأییدشده', returned: 'برگشتی' },
  att: 'حضور و غیاب',
  attMonth: 'آبان',
  units: ['دفتر مرکزی', 'مرکز لجستیک', 'تیم‌های میدانی'],
  low: 'کمتر',
  high: 'بیشتر',
  weekend: 'تعطیل',
  upcoming: 'آینده',
};

const fr: Str = {
  title: 'Campagne de paie',
  period: 'novembre 2026',
  steps: ['Calculée', 'Contrôlée', 'Approuvée', 'Comptabilisée', 'Virement'],
  kHead: 'Effectif',
  kHeadSub: (n) => `+${n} arrivées`,
  kGross: 'Salaires bruts',
  kGrossSub: (p) => `+${p} vs octobre`,
  kNet: 'Net à payer',
  kNetSub: (d) => `Versé le ${d}`,
  kCharges: 'Charges patronales',
  kChargesSub: (p) => `${p} du brut`,
  voucher: 'Pièce',
  people: ['Sara M.', 'Julie R.', 'Omid R.', 'Karim S.', 'Mina H.'],
  leave: 'Demandes d’absence',
  types: ['Congés payés', 'Arrêt maladie', 'Formation', 'Congé sans solde'],
  days: (n) => `${n} j`,
  st: { pending: 'En attente', approved: 'Approuvée', returned: 'Renvoyée' },
  att: 'Présence',
  attMonth: 'novembre',
  units: ['Siège', 'Plateforme logistique', 'Équipes terrain'],
  low: 'Plus faible',
  high: 'Plus élevée',
  weekend: 'Week-end',
  upcoming: 'À venir',
};

const S: Record<Lang, Str> = { en, fa, fr };

function HeatStrip({ s, lang }: { s: Str; lang: Lang }) {
  const start = Date.parse(`${MONTH_START[lang === 'fa' ? 'fa' : 'greg']}T12:00:00Z`);
  const today = Date.parse(`${TODAY}T12:00:00Z`);
  const days = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(start + i * 864e5);
    const wd = d.getUTCDay();
    return { weekend: lang === 'fa' ? wd === 5 : wd === 0 || wd === 6, future: d.getTime() > today };
  });
  return (
    <div className="flex flex-col gap-1.5">
      {s.units.map((u, r) => (
        <div key={u} className="grid grid-cols-[minmax(0,6.5rem)_1fr] items-center gap-2">
          <span className="truncate text-xs text-fg-2">{u}</span>
          <div dir="ltr" className="flex h-5 gap-px">
            {days.map((d, i) => {
              if (d.future) return <span key={i} className="flex-1 rounded-[2px] border border-dashed border-line" />;
              if (d.weekend) return <span key={i} className="flex-1 rounded-[2px] bg-surface-2" />;
              const rate = DIPS[`${r}-${i}`] ?? 0.9 + ((i * 7 + r * 5) % 9) / 100;
              return <span key={i} className="flex-1 rounded-[2px]" style={{ background: 'var(--chart-1)', opacity: Math.max(0.15, (rate - 0.75) / 0.23) }} />;
            })}
          </div>
        </div>
      ))}
      <div className="grid grid-cols-[minmax(0,6.5rem)_1fr] gap-2">
        <span />
        <div dir="ltr" className="flex gap-px text-2xs text-fg-2">
          {days.map((_, i) => <span key={i} className="flex-1 text-center">{i % 7 === 0 ? num(i + 1, lang) : ''}</span>)}
        </div>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg-2">
        <span className="inline-flex items-center gap-1">{s.low}<span dir="ltr" className="flex gap-px">{[0.2, 0.45, 0.7, 1].map((o) => <span key={o} className="size-2.5 rounded-[2px]" style={{ background: 'var(--chart-1)', opacity: o }} />)}</span>{s.high}</span>
        <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[2px] bg-surface-2" />{s.weekend}</span>
        {lang !== 'fa' && <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[2px] border border-dashed border-line" />{s.upcoming}</span>}
      </div>
    </div>
  );
}

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="hr" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <span className="text-sm text-fg-2">{s.period}</span>
        <ol className="ms-auto hidden items-center gap-1 text-xs sm:flex">
          {s.steps.map((st, i) => (
            <li key={st} className="flex items-center gap-1">
              {i > 0 && <span className="h-px w-2.5 bg-line-strong" />}
              <span className={`inline-flex h-5 items-center gap-1 rounded-sm px-1.5 font-medium ${i < 4 ? 'bg-success-soft text-success' : 'border border-dashed border-line text-fg-2'}`}>
                {i < 4 ? <Check className="size-3" strokeWidth={2.5} /> : <Clock className="size-3" />}{st}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiTile label={s.kHead} value={num(112, lang)} sub={s.kHeadSub(num(4, lang))} tone="success" />
        <KpiTile label={s.kGross} value={money(GROSS, lang)} sub={s.kGrossSub(pct(2.4, lang))} />
        <KpiTile
          label={s.kNet}
          value={money(NET, lang)}
          sub={s.kNetSub(day('2026-11-28', lang))}
          trailing={<span className="hidden items-center gap-1 text-2xs text-fg-2 xl:inline-flex"><Glyph slug="finance" className="size-3" /><Code>V-1184</Code></span>}
        />
        <KpiTile label={s.kCharges} value={money(CHARGES, lang)} sub={s.kChargesSub(pct((CHARGES / GROSS) * 100, lang))} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_1.1fr]">
        <Panel title={s.leave} meta={num(LEAVES.length, lang)} flush>
          <ul>
            {LEAVES.map((l, i) => (
              <li key={l.name} className="flex min-h-11 items-center gap-2.5 border-b border-line px-3 py-1.5 last:border-0">
                <Avatar name={s.people[i]} seed={l.name} size={24} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{s.people[i]} · <span className="font-normal text-fg-2">{s.types[l.type]}</span></span>
                  <span className="num block truncate text-xs text-fg-2">
                    {l.from === l.to ? day(l.from, lang) : `${day(l.from, lang)} – ${day(l.to, lang)}`} · {s.days(num(l.days, lang))}
                  </span>
                </span>
                <Badge tone={LV_TONE[l.st]}>{s.st[l.st]}</Badge>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={s.att} meta={s.attMonth}>
          <HeatStrip s={s} lang={lang} />
        </Panel>
      </div>
    </div>
  );
}
