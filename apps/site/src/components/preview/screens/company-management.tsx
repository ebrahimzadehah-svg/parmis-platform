import { Target } from 'lucide-react';
import { Badge, Panel, Progress, Sparkline, type Tone } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { moneyM, num, pct } from '../fmt';

/* Company management: executive dashboard at company level — KPIs by legal entity, business units against budget
   and the year's objectives with progress. Projects are not needed here. Synthetic data (group cash = the cash
   position on the home screen; group headcount = the HR payroll run). */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Company management', 'Executive dashboard'],
  fa: ['مدیریت شرکت', 'داشبورد مدیریت'],
  fr: ['Pilotage de l’entreprise', 'Tableau de bord de direction'],
};

const ENTITIES = [
  { revenue: 1840000, margin: 22.4, cash: 1920000, heads: 14, trend: [12, 14, 13, 15, 16, 15] },
  { revenue: 14600000, margin: 8.9, cash: 1120000, heads: 31, trend: [21, 22, 24, 23, 25, 27] },
  { revenue: 9300000, margin: 14.2, cash: 860000, heads: 42, trend: [30, 31, 31, 33, 34, 36] },
  { revenue: 21800000, margin: 6.1, cash: 920000, heads: 25, trend: [40, 37, 39, 36, 35, 34] },
];
const UNITS = [
  { actual: 21800000, budget: 23000000, backlog: 38400000 },
  { actual: 9300000, budget: 8800000, backlog: 12100000 },
  { actual: 14600000, budget: 15200000, backlog: 3200000 },
];
const OBJ: { progress: number; tone: Tone; st: number }[] = [
  { progress: 74, tone: 'success', st: 0 },
  { progress: 94, tone: 'warning', st: 1 },
  { progress: 100, tone: 'success', st: 2 },
  { progress: 92, tone: 'success', st: 0 },
  { progress: 75, tone: 'info', st: 0 },
];
const ENT_TOTAL = {
  revenue: ENTITIES.reduce((a, e) => a + e.revenue, 0),
  cash: ENTITIES.reduce((a, e) => a + e.cash, 0),
  heads: ENTITIES.reduce((a, e) => a + e.heads, 0),
};

const en = {
  title: 'Executive dashboard',
  period: 'FY 2026 · year to date (Nov)',
  scope: 'Group · 4 legal entities',
  entities: 'By legal entity',
  ecols: ['Entity', 'Revenue', 'EBITDA margin', 'Cash', 'Headcount', 'Trend'],
  names: ['Demo Holding (parent)', 'Demo Trading Ltd.', 'Demo Services GmbH', 'Demo Contracting SAS'],
  total: 'Group, before eliminations',
  units: 'Business units',
  ucols: ['Unit', 'Revenue vs budget', 'Variance', 'Order backlog'],
  unitNames: ['Contracting', 'Facility services', 'Trading'],
  objectives: 'Objectives 2026',
  objs: [
    { t: 'Grow group revenue by 12%', m: '+8.9% year to date' },
    { t: 'Gross margin of at least 18%', m: '16.9% year to date' },
    { t: 'Days sales outstanding ≤ 60', m: '58 days' },
    { t: 'No lost-time incidents', m: '0 this year · 11 of 12 months' },
    { t: 'One platform in every entity', m: '3 of 4 entities live' },
  ],
  st: ['On track', 'At risk', 'Achieved'],
};
type Str = typeof en;

const fa: Str = {
  title: 'داشبورد مدیریت',
  period: 'سال مالی ۱۴۰۵ · تا پایان آبان',
  scope: 'گروه · ۴ شخصیت حقوقی',
  entities: 'به تفکیک شخصیت حقوقی',
  ecols: ['شرکت', 'درآمد', 'حاشیه‌ی EBITDA', 'نقد', 'کارکنان', 'روند'],
  names: ['هلدینگ نمونه (مادر)', 'بازرگانی نمونه', 'خدمات نمونه', 'پیمانکاری نمونه'],
  total: 'گروه، پیش از حذف معاملات درون‌گروهی',
  units: 'واحدهای کسب‌وکار',
  ucols: ['واحد', 'درآمد در برابر بودجه', 'انحراف', 'کار در دست'],
  unitNames: ['پیمانکاری', 'خدمات تأسیسات', 'بازرگانی'],
  objectives: 'اهداف ۱۴۰۵',
  objs: [
    { t: 'رشد ۱۲ درصدی درآمد گروه', m: '۸٫۹٪ رشد تا امروز' },
    { t: 'حاشیه‌ی سود ناخالص دست‌کم ۱۸٪', m: '۱۶٫۹٪ تا امروز' },
    { t: 'دوره‌ی وصول مطالبات حداکثر ۶۰ روز', m: '۵۸ روز' },
    { t: 'بدون حادثه‌ی منجر به از کارافتادگی', m: 'صفر در امسال · ۱۱ از ۱۲ ماه' },
    { t: 'یک سامانه در همه‌ی شرکت‌ها', m: '۳ از ۴ شرکت راه‌اندازی شده' },
  ],
  st: ['طبق برنامه', 'در معرض خطر', 'محقق شد'],
};

const fr: Str = {
  title: 'Tableau de bord de direction',
  period: 'Exercice 2026 · cumul à fin novembre',
  scope: 'Groupe · 4 entités juridiques',
  entities: 'Par entité juridique',
  ecols: ['Entité', 'Chiffre d’affaires', 'Marge d’EBITDA', 'Trésorerie', 'Effectif', 'Tendance'],
  names: ['Demo Holding (société mère)', 'Demo Trading Ltd.', 'Demo Services GmbH', 'Demo Contracting SAS'],
  total: 'Groupe, avant éliminations',
  units: 'Unités opérationnelles',
  ucols: ['Unité', 'CA vs budget', 'Écart', 'Carnet de commandes'],
  unitNames: ['Travaux', 'Services aux bâtiments', 'Négoce'],
  objectives: 'Objectifs 2026',
  objs: [
    { t: 'Croissance du CA groupe de 12 %', m: '+8,9 % en cumul' },
    { t: 'Marge brute d’au moins 18 %', m: '16,9 % en cumul' },
    { t: 'Délai de paiement clients ≤ 60 jours', m: '58 jours' },
    { t: 'Aucun accident avec arrêt', m: '0 cette année · 11 mois sur 12' },
    { t: 'Une seule plateforme dans chaque entité', m: '3 entités sur 4 en service' },
  ],
  st: ['En bonne voie', 'À risque', 'Atteint'],
};

const S: Record<Lang, Str> = { en, fa, fr };

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  const wMargin = ENTITIES.reduce((a, e) => a + e.revenue * e.margin, 0) / ENT_TOTAL.revenue;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="company-management" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <span className="text-sm text-fg-2">{s.period}</span>
        <span className="ms-auto hidden rounded-md border border-line px-2 py-0.5 text-xs text-fg-2 sm:inline">{s.scope}</span>
      </div>
      <div className="grid gap-3 xl:grid-cols-[1.4fr_1fr]">
        <div className="flex min-w-0 flex-col gap-3">
          <Panel title={s.entities} flush>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                  <th className="px-3 text-start font-medium">{s.ecols[0]}</th>
                  <th className="px-3 text-end font-medium">{s.ecols[1]}</th>
                  <th className="hidden px-3 text-end font-medium sm:table-cell">{s.ecols[2]}</th>
                  <th className="hidden px-3 text-end font-medium md:table-cell">{s.ecols[3]}</th>
                  <th className="hidden px-3 text-end font-medium xl:table-cell">{s.ecols[4]}</th>
                  <th className="hidden px-3 text-end font-medium sm:table-cell">{s.ecols[5]}</th>
                </tr>
              </thead>
              <tbody>
                {ENTITIES.map((e, i) => (
                  <tr key={i} className="h-10 border-b border-line">
                    <td className="w-[45%] max-w-0 truncate px-3 font-medium sm:w-[34%]">{s.names[i]}</td>
                    <td className="num whitespace-nowrap px-3 text-end">{moneyM(e.revenue, lang)}</td>
                    <td className={`num hidden px-3 text-end sm:table-cell ${e.margin < 8 ? 'text-warning' : ''}`}>{pct(e.margin, lang)}</td>
                    <td className="num hidden whitespace-nowrap px-3 text-end md:table-cell">{moneyM(e.cash, lang)}</td>
                    <td className="num hidden px-3 text-end xl:table-cell">{num(e.heads, lang)}</td>
                    <td className="hidden px-3 sm:table-cell">
                      <span dir="ltr" className="flex justify-end">
                        <Sparkline values={e.trend} width={56} height={18} color={e.trend[5] < e.trend[0] ? 'var(--chart-3)' : 'var(--chart-1)'} />
                      </span>
                    </td>
                  </tr>
                ))}
                <tr className="h-9 bg-surface-2 text-sm font-semibold">
                  <td className="max-w-0 truncate px-3">{s.total}</td>
                  <td className="num whitespace-nowrap px-3 text-end">{moneyM(ENT_TOTAL.revenue, lang)}</td>
                  <td className="num hidden px-3 text-end sm:table-cell">{pct(wMargin, lang)}</td>
                  <td className="num hidden whitespace-nowrap px-3 text-end md:table-cell">{moneyM(ENT_TOTAL.cash, lang)}</td>
                  <td className="num hidden px-3 text-end xl:table-cell">{num(ENT_TOTAL.heads, lang)}</td>
                  <td className="hidden sm:table-cell" />
                </tr>
              </tbody>
            </table>
          </Panel>
          <Panel title={s.units} flush className="hidden sm:flex">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                  <th className="px-3 text-start font-medium">{s.ucols[0]}</th>
                  <th className="px-3 text-start font-medium">{s.ucols[1]}</th>
                  <th className="px-3 text-end font-medium">{s.ucols[2]}</th>
                  <th className="hidden px-3 text-end font-medium md:table-cell">{s.ucols[3]}</th>
                </tr>
              </thead>
              <tbody>
                {UNITS.map((u, i) => {
                  const ratio = (u.actual / u.budget) * 100;
                  const v = ratio - 100;
                  return (
                    <tr key={i} className="h-10 border-b border-line last:border-0">
                      <td className="w-[30%] max-w-0 truncate px-3">{s.unitNames[i]}</td>
                      <td className="w-[40%] px-3">
                        <span className="flex items-center gap-2">
                          <Progress value={(ratio / 120) * 100} marker={(100 / 120) * 100} tone={v < 0 ? 'warning' : 'success'} className="w-full max-w-40" />
                          <span className="num hidden whitespace-nowrap text-xs text-fg-2 lg:inline">{moneyM(u.actual, lang)}</span>
                        </span>
                      </td>
                      <td className={`num whitespace-nowrap px-3 text-end font-medium ${v < 0 ? 'text-warning' : 'text-success'}`}>
                        <span dir="ltr">{`${v < 0 ? '−' : '+'}${pct(Math.abs(v), lang)}`}</span>
                      </td>
                      <td className="num hidden whitespace-nowrap px-3 text-end md:table-cell">{moneyM(u.backlog, lang)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        </div>
        <Panel title={s.objectives} icon={<Target />} flush>
          <ul>
            {OBJ.map((o, i) => (
              <li key={i} className="border-b border-line px-3 py-2.5 last:border-0">
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 text-[13px] font-medium">{s.objs[i].t}</span>
                  <Badge tone={o.tone === 'info' ? 'success' : o.tone}>{s.st[o.st]}</Badge>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <Progress value={o.progress} tone={o.tone} className="flex-1" />
                  <span className="num w-9 text-end text-xs text-fg-2">{pct(o.progress, lang, 0)}</span>
                </div>
                <p className="mt-1 text-xs text-fg-2">{s.objs[i].m}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
