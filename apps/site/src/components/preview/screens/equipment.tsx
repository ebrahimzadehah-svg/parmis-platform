import { Wrench } from 'lucide-react';
import { Badge, Code, HBars, KpiTile, Panel, Progress, type Tone } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { day, money, num, pct } from '../fmt';

/* Equipment: company asset list — category, location (company site or, optionally, a project), utilisation,
   hours this month, internal rate and the next maintenance — with utilisation by category. Synthetic data. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Equipment', 'Assets'],
  fa: ['تجهیزات', 'دارایی‌ها'],
  fr: ['Équipements', 'Parc'],
};

type Maint = { kind: 'service-h'; n: number } | { kind: 'overdue'; n: number } | { kind: 'due'; date: string } | { kind: 'ok'; date: string };
const ASSETS: { code: string; cat: number; loc: number; project: boolean; util: number; hours: number; rate: number | null; per: 'h' | 'd'; maint: Maint }[] = [
  { code: 'FL-03', cat: 0, loc: 0, project: false, util: 82, hours: 146, rate: 18, per: 'h', maint: { kind: 'service-h', n: 12 } },
  { code: 'VN-11', cat: 1, loc: 1, project: false, util: 64, hours: 118, rate: 42, per: 'd', maint: { kind: 'ok', date: '2026-12-14' } },
  { code: 'GN-02', cat: 2, loc: 2, project: true, util: 91, hours: 212, rate: 24, per: 'h', maint: { kind: 'overdue', n: 2 } },
  { code: 'CR-01', cat: 3, loc: 2, project: true, util: 47, hours: 74, rate: 135, per: 'h', maint: { kind: 'due', date: '2026-12-03' } },
  { code: 'CP-07', cat: 4, loc: 3, project: false, util: 38, hours: 52, rate: 9, per: 'h', maint: { kind: 'ok', date: '2027-01-09' } },
  { code: 'UP-04', cat: 5, loc: 1, project: false, util: 100, hours: 624, rate: null, per: 'h', maint: { kind: 'due', date: '2026-11-30' } },
];
const BY_CAT = [74, 61, 88, 52, 41, 97];

const en = {
  title: 'Assets',
  views: ['All', 'Vehicles', 'Plant and power', 'IT and office', 'Tools'],
  cols: ['Asset', 'Category', 'Location', 'Utilisation', 'Hours (Nov)', 'Internal rate', 'Maintenance'],
  names: ['Forklift 2.5 t', 'Delivery van', 'Generator 100 kVA', 'Mobile crane 50 t', 'Air compressor', 'UPS, server room'],
  cats: ['Material handling', 'Vehicles', 'Power', 'Lifting', 'Workshop tools', 'IT and office'],
  locs: ['Logistics centre', 'Head office', 'North Depot Extension (demo)', 'Workshop'],
  project: 'Project',
  per: { h: '/h', d: '/day' },
  notCharged: 'Not charged',
  maint: {
    'service-h': (n: string) => `Service in ${n} h`,
    overdue: (n: string) => `Overdue ${n} d`,
    due: (d: string) => `Due ${d}`,
    ok: (d: string) => `Next ${d}`,
  },
  fleet: 'Average utilisation',
  fleetSub: 'Assets charged to projects and cost centres',
  byCat: 'Utilisation by category',
};
type Str = typeof en;

const fa: Str = {
  title: 'دارایی‌ها',
  views: ['همه', 'خودروها', 'ماشین‌آلات و برق', 'فناوری و اداری', 'ابزار'],
  cols: ['دارایی', 'دسته', 'محل', 'بهره‌برداری', 'ساعت کار (آبان)', 'نرخ داخلی', 'نگهداری'],
  names: ['لیفتراک ۲٫۵ تن', 'ون توزیع', 'ژنراتور ۱۰۰ کیلوولت‌آمپر', 'جرثقیل سیار ۵۰ تن', 'کمپرسور هوا', 'یو‌پی‌اس اتاق سرور'],
  cats: ['جابه‌جایی مواد', 'خودروها', 'برق', 'بالابری', 'ابزار کارگاهی', 'فناوری و اداری'],
  locs: ['مرکز لجستیک', 'دفتر مرکزی', 'توسعه‌ی انبار شمالی (نمونه)', 'کارگاه تعمیرات'],
  project: 'پروژه',
  per: { h: '/ساعت', d: '/روز' },
  notCharged: 'بدون نرخ',
  maint: {
    'service-h': (n) => `سرویس ${n} ساعت دیگر`,
    overdue: (n) => `${n} روز تأخیر`,
    due: (d) => `سررسید ${d}`,
    ok: (d) => `بعدی ${d}`,
  },
  fleet: 'میانگین بهره‌برداری',
  fleetSub: 'تخصیص به پروژه‌ها و مراکز هزینه',
  byCat: 'بهره‌برداری بر اساس دسته',
};

const fr: Str = {
  title: 'Parc d’équipements',
  views: ['Tous', 'Véhicules', 'Matériel et énergie', 'Informatique et bureau', 'Outillage'],
  cols: ['Équipement', 'Catégorie', 'Localisation', 'Utilisation', 'Heures (nov.)', 'Taux interne', 'Maintenance'],
  names: ['Chariot élévateur 2,5 t', 'Fourgon de livraison', 'Groupe électrogène 100 kVA', 'Grue mobile 50 t', 'Compresseur d’air', 'Onduleur, salle serveurs'],
  cats: ['Manutention', 'Véhicules', 'Énergie', 'Levage', 'Outillage d’atelier', 'Informatique et bureau'],
  locs: ['Plateforme logistique', 'Siège', 'Extension dépôt Nord (démo)', 'Atelier'],
  project: 'Projet',
  per: { h: '/h', d: '/jour' },
  notCharged: 'Non refacturé',
  maint: {
    'service-h': (n) => `Entretien ${n} h`,
    overdue: (n) => `Retard ${n} j`,
    due: (d) => `Le ${d}`,
    ok: (d) => `Proch. ${d}`,
  },
  fleet: 'Utilisation moyenne',
  fleetSub: 'Imputée aux projets et centres de coût',
  byCat: 'Utilisation par catégorie',
};

const S: Record<Lang, Str> = { en, fa, fr };

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  const maint = (m: Maint): [string, Tone] => {
    if (m.kind === 'service-h') return [s.maint['service-h'](num(m.n, lang)), 'warning'];
    if (m.kind === 'overdue') return [s.maint.overdue(num(m.n, lang)), 'danger'];
    if (m.kind === 'due') return [s.maint.due(day(m.date, lang)), 'warning'];
    return [s.maint.ok(day(m.date, lang)), 'neutral'];
  };
  const avg = ASSETS.reduce((a, r) => a + r.util, 0) / ASSETS.length;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="equipment" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <span className="num text-sm text-fg-2">{num(148, lang)}</span>
      </div>
      <div className="flex gap-4 overflow-hidden border-b border-line text-sm">
        {s.views.map((v, i) => <span key={v} className={`-mb-px whitespace-nowrap pb-2 ${i === 0 ? 'border-b-2 border-fg font-medium' : 'text-fg-2'} ${i > 2 ? 'hidden sm:inline' : ''}`}>{v}</span>)}
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_230px]">
        <Panel flush>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                <th className="max-w-0 truncate px-2 text-start font-medium sm:px-3">{s.cols[0]}</th>
                <th className="hidden px-2 sm:px-3 text-start font-medium xl:table-cell">{s.cols[1]}</th>
                <th className="hidden px-2 sm:px-3 text-start font-medium md:table-cell">{s.cols[2]}</th>
                <th className="px-2 sm:px-3 text-start font-medium">{s.cols[3]}</th>
                <th className="hidden px-2 sm:px-3 text-end font-medium sm:table-cell">{s.cols[4]}</th>
                <th className="hidden px-2 sm:px-3 text-end font-medium xl:table-cell">{s.cols[5]}</th>
                <th className="px-2 sm:px-3 text-start font-medium">{s.cols[6]}</th>
              </tr>
            </thead>
            <tbody>
              {ASSETS.map((a, i) => {
                const [label, tone] = maint(a.maint);
                return (
                  <tr key={a.code} className="h-11 border-b border-line last:border-0">
                    <td className="w-[40%] max-w-0 px-2 sm:w-[30%] sm:px-3">
                      <span className="block truncate font-medium">{s.names[i]}</span>
                      <Code className="text-xs text-fg-2">{a.code}</Code>
                    </td>
                    <td className="hidden max-w-0 truncate px-2 sm:px-3 text-fg-2 xl:table-cell">{s.cats[a.cat]}</td>
                    <td className="hidden max-w-0 px-2 sm:px-3 md:table-cell md:w-[20%]">
                      <span className="flex min-w-0 items-center gap-1.5">
                        {a.project && <span className="shrink-0 rounded-sm bg-purple-soft px-1 text-2xs font-medium text-purple">{s.project}</span>}
                        <span className="truncate text-fg-2">{s.locs[a.loc]}</span>
                      </span>
                    </td>
                    <td className="px-2 sm:px-3">
                      <span className="flex items-center gap-2">
                        <Progress value={a.util} tone={a.util >= 90 ? 'warning' : 'accent'} className="hidden w-14 sm:block" />
                        <span className="num text-xs">{pct(a.util, lang, 0)}</span>
                      </span>
                    </td>
                    <td className="num hidden px-2 sm:px-3 text-end sm:table-cell">{num(a.hours, lang)}</td>
                    <td className="num hidden whitespace-nowrap px-2 sm:px-3 text-end xl:table-cell">
                      {a.rate === null ? <span className="text-xs text-fg-3">{s.notCharged}</span> : <>{money(a.rate, lang)}<span className="text-xs text-fg-2">{s.per[a.per]}</span></>}
                    </td>
                    <td className="px-2 sm:px-3"><Badge tone={tone} icon={tone === 'neutral' ? undefined : <Wrench />}>{label}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
        <div className="hidden min-w-0 gap-3 md:grid md:grid-cols-2 xl:flex xl:flex-col">
          <KpiTile label={s.fleet} value={pct(avg, lang, 0)} sub={s.fleetSub} />
          <Panel title={s.byCat}>
            <HBars rows={BY_CAT.map((value, i) => ({ label: s.cats[i], value, emphasis: value >= 85 }))} valueFormat={(v) => pct(v, lang, 0)} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
