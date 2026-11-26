import type { ReactNode } from 'react';
import { CalendarClock } from 'lucide-react';
import { Badge, KpiTile, Panel, type Tone } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { day, money, num, pct } from '../fmt';

/* Project controls: earned-value tiles, a cumulative S-curve (planned vs actual, inline SVG) and a compact Gantt of
   critical activities with float and a "today" line. Time axes always run left to right (also in Persian);
   Persian ticks sit on Solar Hijri month starts. Synthetic data, reference date 2026-11-26. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Project controls', 'Performance'],
  fa: ['کنترل پروژه', 'عملکرد'],
  fr: ['Contrôle de projet', 'Performance'],
};

const TODAY = '2026-11-26';
const DAY_MS = 864e5;
const t = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
const LOC: Record<Lang, string> = { en: 'en-GB', fr: 'fr-FR', fa: 'fa-IR-u-ca-persian' };
const month = (iso: string, lang: Lang) => new Intl.DateTimeFormat(LOC[lang], { month: 'short', timeZone: 'UTC' }).format(new Date(t(iso)));
/** signed amount, kept in LTR order so the sign stays in front of the figure */
const signed = (n: number, lang: Lang): ReactNode => <span dir="ltr">{`${n < 0 ? '−' : '+'}${money(Math.abs(n), lang)}`}</span>;

/* ---- S-curve: cumulative progress (%) by day of year 2026 */
const DOY = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
const PLANNED = [0, 2, 6, 12, 21, 32, 44, 56, 66, 75, 82, 88, 93];
const ACTUAL: [number, number][] = [...DOY.slice(0, 11).map((d, i): [number, number] => [d, [0, 2, 5, 11, 19, 29, 40, 51, 61, 70, 77][i]]), [329, 82]];
const YEAR_TICKS: Record<'greg' | 'fa', string[]> = {
  greg: ['2026-01-01', '2026-03-01', '2026-05-01', '2026-07-01', '2026-09-01', '2026-11-01'],
  fa: ['2026-01-21', '2026-03-21', '2026-05-22', '2026-07-23', '2026-09-23', '2026-11-22'], // 1 Bahman, Farvardin, Khordad, Mordad, Mehr, Azar
};

/* ---- Gantt window */
const WIN_START = '2026-10-01';
const WIN_DAYS = (t('2027-03-01') - t(WIN_START)) / DAY_MS;
const WIN_TICKS: Record<'greg' | 'fa', string[]> = {
  greg: ['2026-10-01', '2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01'],
  fa: ['2026-10-23', '2026-11-22', '2026-12-22', '2027-01-21', '2027-02-20'], // 1 Aban … 1 Esfand
};
const ACTS = [
  { start: '2026-10-12', end: '2026-12-18', done: 68, float: 0 },
  { start: '2026-11-02', end: '2027-01-15', done: 31, float: 4 },
  { start: '2026-12-10', end: '2027-01-22', done: 0, float: 0 },
  { start: '2027-01-05', end: '2027-02-20', done: 0, float: 9 },
  { start: '2027-02-01', end: '2027-02-26', done: 0, float: 0 },
];
const winPct = (iso: string) => ((t(iso) - t(WIN_START)) / DAY_MS / WIN_DAYS) * 100;

const en = {
  title: 'Project performance',
  project: 'North Depot Extension (demo)',
  dataDate: 'Data date',
  spi: 'Schedule performance (SPI)',
  spiSub: 'Behind plan',
  cpi: 'Cost performance (CPI)',
  cpiSub: 'Under budget',
  sv: 'Schedule variance (EV − PV)',
  svSub: '≈ 9 working days',
  eac: 'Forecast finish',
  eacSub: (n: string) => `+${n} days vs baseline`,
  curve: 'Progress S-curve',
  curveMeta: 'cumulative, % of budget',
  planned: 'Planned',
  actual: 'Actual',
  today: 'Today',
  critical: 'Critical activities',
  criticalMeta: 'next 90 days',
  acts: ['Steel erection, zone B', 'MEP first fix, levels 1–2', 'Roof cladding', 'Façade panels', 'Testing and commissioning'],
  float: (n: string) => `Float ${n} d`,
  isCritical: 'Critical',
  finish: 'Finish',
};
type Str = typeof en;

const fa: Str = {
  title: 'عملکرد پروژه',
  project: 'توسعه‌ی انبار شمالی (نمونه)',
  dataDate: 'تاریخ داده',
  spi: 'شاخص عملکرد زمانی (SPI)',
  spiSub: 'عقب‌تر از برنامه',
  cpi: 'شاخص عملکرد هزینه (CPI)',
  cpiSub: 'کمتر از بودجه',
  sv: 'انحراف زمان‌بندی (EV − PV)',
  svSub: 'حدود ۹ روز کاری',
  eac: 'پایان پیش‌بینی‌شده',
  eacSub: (n) => `${n} روز دیرتر از برنامه‌ی مبنا`,
  curve: 'منحنی S پیشرفت',
  curveMeta: 'تجمعی، درصد از بودجه',
  planned: 'برنامه‌ای',
  actual: 'واقعی',
  today: 'امروز',
  critical: 'فعالیت‌های بحرانی',
  criticalMeta: '۹۰ روز آینده',
  acts: ['نصب اسکلت فلزی، زون B', 'لوله‌کشی و برق مرحله‌ی اول، طبقات ۱ و ۲', 'پوشش سقف', 'پنل‌های نما', 'آزمایش و راه‌اندازی'],
  float: (n) => `شناوری ${n} روز`,
  isCritical: 'بحرانی',
  finish: 'پایان',
};

const fr: Str = {
  title: 'Performance du projet',
  project: 'Extension dépôt Nord (démo)',
  dataDate: 'Date d’avancement',
  spi: 'Performance délais (SPI)',
  spiSub: 'En retard sur le planning',
  cpi: 'Performance coûts (CPI)',
  cpiSub: 'Sous le budget',
  sv: 'Écart de délais (EV − PV)',
  svSub: '≈ 9 jours ouvrés',
  eac: 'Fin prévisionnelle',
  eacSub: (n) => `+${n} jours vs référence`,
  curve: 'Courbe en S d’avancement',
  curveMeta: 'cumulé, % du budget',
  planned: 'Prévu',
  actual: 'Réel',
  today: 'Aujourd’hui',
  critical: 'Activités critiques',
  criticalMeta: '90 prochains jours',
  acts: ['Montage charpente, zone B', 'Lots techniques, 1re phase, niveaux 1–2', 'Couverture', 'Panneaux de façade', 'Essais et mise en service'],
  float: (n) => `Marge ${n} j`,
  isCritical: 'Critique',
  finish: 'Fin',
};

const S: Record<Lang, Str> = { en, fa, fr };

function SCurve({ s, lang }: { s: Str; lang: Lang }) {
  const x = (d: number) => 36 + (d / 365) * 556;
  const y = (v: number) => 160 - v * 1.45;
  const doy = (iso: string) => (t(iso) - t('2026-01-01')) / DAY_MS;
  const planned = DOY.map((d, i) => `${x(d).toFixed(1)},${y(PLANNED[i]).toFixed(1)}`).join(' ');
  const actual = ACTUAL.map(([d, v]) => `${x(d).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const today = x(doy(TODAY));
  const ticks = YEAR_TICKS[lang === 'fa' ? 'fa' : 'greg'];
  return (
    <div>
      <div dir="ltr">
        <svg viewBox="0 0 600 182" className="h-auto w-full" aria-hidden="true">
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line x1="36" x2="592" y1={y(v)} y2={y(v)} stroke="var(--line)" />
              <text x="30" y={y(v) + 3} textAnchor="end" fontSize="10" fill="var(--fg-2)">{pct(v, lang, 0)}</text>
            </g>
          ))}
          {ticks.map((iso) => (
            <text key={iso} x={x(doy(iso))} y="176" textAnchor="middle" fontSize="10" fill="var(--fg-2)">{month(iso, lang)}</text>
          ))}
          <polygon points={`${x(0)},${y(0)} ${planned} ${x(365)},${y(0)}`} fill="var(--chart-2)" opacity=".08" />
          <polyline points={planned} fill="none" stroke="var(--chart-2)" strokeWidth="2" strokeDasharray="5 3" strokeLinejoin="round" />
          <polyline points={actual} fill="none" stroke="var(--chart-1)" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(329)} cy={y(82)} r="3.5" fill="var(--chart-1)" />
          <line x1={today} x2={today} y1="10" y2="160" stroke="var(--fg-2)" strokeDasharray="2 3" />
          <text x={today - 4} y="20" textAnchor="end" fontSize="10" fill="var(--fg-2)">{s.today} · {day(TODAY, lang)}</text>
        </svg>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-fg-2">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 rounded bg-chart-2" />{s.planned} <span className="num text-fg">{pct(87, lang, 0)}</span></span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 rounded bg-chart-1" />{s.actual} <span className="num text-fg">{pct(82, lang, 0)}</span></span>
      </div>
    </div>
  );
}

function Gantt({ s, lang }: { s: Str; lang: Lang }) {
  const today = winPct(TODAY);
  const ticks = WIN_TICKS[lang === 'fa' ? 'fa' : 'greg'];
  const row = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[minmax(0,11rem)_1fr_auto]';
  return (
    <div className="text-[13px]">
      <div className={`${row} h-7 border-b border-line bg-surface-2 px-3 text-2xs text-fg-2`}>
        <span />
        <div dir="ltr" className="relative hidden h-full overflow-hidden sm:block">
          {ticks.map((iso) => (
            <span key={iso} className="absolute top-0 flex h-full items-center whitespace-nowrap border-s border-line ps-1" style={{ insetInlineStart: `${winPct(iso)}%` }}>{month(iso, lang)}</span>
          ))}
        </div>
        <span />
      </div>
      {ACTS.map((a, i) => {
        const start = winPct(a.start);
        const width = winPct(a.end) - start;
        const crit = a.float === 0;
        const tone: Tone = crit ? 'danger' : a.float < 5 ? 'warning' : 'neutral';
        return (
          <div key={i} className={`${row} min-h-10 border-b border-line px-3 last:border-0`}>
            <span className="min-w-0 py-1.5">
              <span className="block truncate">{s.acts[i]}</span>
              <span className="num block text-xs text-fg-2 sm:hidden">{s.finish} {day(a.end, lang)}</span>
            </span>
            <div dir="ltr" className="relative hidden h-10 self-stretch sm:block">
              <span className="absolute top-1/2 h-2.5 -translate-y-1/2 overflow-hidden rounded-sm" style={{ insetInlineStart: `${start}%`, width: `${width}%`, background: crit ? 'var(--danger)' : 'var(--chart-1)', opacity: 0.3 }} />
              {a.done > 0 && (
                <span className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-s-sm" style={{ insetInlineStart: `${start}%`, width: `${(width * a.done) / 100}%`, background: crit ? 'var(--danger)' : 'var(--chart-1)' }} />
              )}
              <span className="absolute top-0 h-full w-px bg-fg-2" style={{ insetInlineStart: `${today}%` }} />
            </div>
            <Badge tone={tone}>{crit ? s.isCritical : s.float(num(a.float, lang))}</Badge>
          </div>
        );
      })}
    </div>
  );
}

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="project-controls" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <span className="hidden max-w-full truncate rounded-md border border-line px-2 py-0.5 text-xs text-fg-2 sm:inline">{s.project}</span>
        <span className="num ms-auto inline-flex items-center gap-1.5 text-xs text-fg-2"><CalendarClock className="size-3.5" />{s.dataDate} {day(TODAY, lang)}</span>
      </div>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiTile label={s.spi} value={num(0.94, lang, 2)} sub={s.spiSub} tone="warning" />
        <KpiTile label={s.cpi} value={num(1.03, lang, 2)} sub={s.cpiSub} tone="success" />
        <KpiTile label={s.sv} value={signed(-620000, lang)} sub={s.svSub} />
        <KpiTile label={s.eac} value={day('2027-03-06', lang)} sub={s.eacSub(num(6, lang))} tone="warning" />
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_1.15fr]">
        <Panel title={s.curve} meta={s.curveMeta}><SCurve s={s} lang={lang} /></Panel>
        <Panel title={s.critical} meta={s.criticalMeta} flush><Gantt s={s} lang={lang} /></Panel>
      </div>
    </div>
  );
}
