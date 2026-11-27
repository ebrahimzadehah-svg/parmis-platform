/* PAX Visualization Lab (ADR-045; amendment "Global Data Visualization", 16): the gallery of the shared chart
   components for the owner and the team, with the palette, the semantic roles, light and dark, right-to-left and
   left-to-right, the three languages, tooltips, legends, drill-down and missing data. Every figure here is demo data
   and says so: this page is not a product feature and is not sold. */
import { useMemo, useState, type ReactNode } from 'react';
import {
  BarChart, BulletChart, CATEGORICAL, ChartInsight, DonutChart, HBars, HeatGrid, KpiStrip, LineChart, Panel, ProgressBar, ROLES, Segmented, Sparkline,
  VIZ_PALETTES, WaterfallChart, cn, ordinal, viz, type VizRole, type VizTokens,
} from '@pax/ui';
import { useT } from '@/lib/i18n';
import { Shell } from '@/shell';

type L = 'fa' | 'en' | 'fr';
const LOC: Record<L, string> = { fa: 'fa-IR', en: 'en-GB', fr: 'fr-FR' };
/* the words of the demo charts, in the three languages (the console's own words are in its dictionaries) */
const W = {
  en: {
    categorical: 'Categories', ramps: { primary: 'Mineral Sage', neutral: 'Warm Stone', secondary: 'Slate Blue' }, semantic: 'Semantic', ordinal: 'Safety severity, most severe first', source: 'Categories and series: the owner’s muted palette. Severity: Paul Tol, Colour Schemes, SRON/EPS/TN/09-002 issue 3.2 (2021), YlOrBr, colour-blind safe.',
    demo: 'Demo data — concept preview', palette: 'Palette', roles: 'Semantic roles', fin: 'Finance', pc: 'Project controls', mfg: 'Manufacturing', energy: 'Energy', com: 'Commercial', risk: 'Risk and safety', interaction: 'Interaction and data integrity',
    budget: 'Budget', actual: 'Actual', committed: 'Committed', planned: 'Planned', baseline: 'Baseline', forecast: 'Forecast', pv: 'Planned value', ev: 'Earned value', ac: 'Actual cost', capacity: 'Capacity',
    budgetVsActual: 'Budget versus actual by month', insightCost: 'Spending ran 6% over budget in the last quarter, driven by subcontracts.', accounts: 'Cost accounts: actual against budget',
    bridge: 'From budget to forecast at completion', breakdown: 'Spending by category', cash: 'Cash in and out by month', sCurve: 'Progress S-curve', insightProgress: 'Actual progress is 4 points behind plan at the data date.', evm: 'Earned value', histogram: 'Manpower by trade',
    oee: 'OEE by line against target', output: 'Output against plan', gen: 'Generation: forecast and actual (MWh)', plants: 'Performance ratio by plant', revenue: 'Revenue and gross margin', products: 'Revenue by product', pipeline: 'Pipeline by stage',
    matrix: 'Risk matrix (likelihood × consequence)', incidents: 'Incidents by category', clicked: 'Drill-down: {x}', clickHint: 'Click a bar, a point or a part of a donut: the page would open the records behind it (subject to permissions).',
    gap: 'A missing month is a gap, never a zero', items: { labour: 'Labour', materials: 'Materials', subcontracts: 'Subcontracts', equipment: 'Equipment', overheads: 'Overheads' },
    trades: { civil: 'Civil', mech: 'Mechanical', elec: 'Electrical' }, lines: { a: 'Line A', b: 'Line B', c: 'Line C' }, likelihood: 'Likelihood', consequence: 'Consequence',
    lvl: { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' }, cats: ['Cat. 1–2', 'Cat. 3', 'Cat. 4', 'Near misses'], stages: ['Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won'],
    spi: 'SPI', cpi: 'CPI', eac: 'Forecast at completion', overdue: 'Overdue actions', margin: 'Gross margin',
  },
  fa: {
    categorical: 'دسته‌ها', ramps: { primary: 'سبز معدنی', neutral: 'سنگ گرم', secondary: 'آبی خاکستری' }, semantic: 'معنایی', ordinal: 'شدت ایمنی، شدیدترین اول', source: 'دسته‌ها و سری‌ها: پالت کم‌اشباع مالک. شدت: Paul Tol، Colour Schemes، SRON/EPS/TN/09-002 نسخه‌ی ۳٫۲ (۲۰۲۱)، YlOrBr، مناسب کوررنگی.',
    demo: 'داده‌ی نمونه — پیش‌نمایش مفهومی', palette: 'پالت رنگ', roles: 'نقش‌های معنایی', fin: 'مالی', pc: 'کنترل پروژه', mfg: 'تولید', energy: 'انرژی', com: 'بازرگانی', risk: 'ریسک و ایمنی', interaction: 'تعامل و درستی داده',
    budget: 'بودجه', actual: 'واقعی', committed: 'تعهدشده', planned: 'برنامه‌ای', baseline: 'مبنا', forecast: 'پیش‌بینی', pv: 'ارزش برنامه‌ای', ev: 'ارزش کسب‌شده', ac: 'هزینه‌ی واقعی', capacity: 'ظرفیت',
    budgetVsActual: 'بودجه در برابر واقعی، ماه به ماه', insightCost: 'هزینه در سه ماه اخیر ۶٪ بالاتر از بودجه بود، بیشتر به‌خاطر پیمانکاران.', accounts: 'حساب‌های هزینه: واقعی در برابر بودجه',
    bridge: 'از بودجه تا پیش‌بینی پایان کار', breakdown: 'هزینه بر حسب دسته', cash: 'ورود و خروج نقدی هر ماه', sCurve: 'منحنی S پیشرفت', insightProgress: 'پیشرفت واقعی در تاریخ وضعیت ۴ واحد عقب‌تر از برنامه است.', evm: 'ارزش کسب‌شده', histogram: 'نیروی انسانی بر حسب رشته',
    oee: 'OEE هر خط در برابر هدف', output: 'تولید در برابر برنامه', gen: 'تولید برق: پیش‌بینی و واقعی (مگاوات‌ساعت)', plants: 'نسبت عملکرد هر نیروگاه', revenue: 'درآمد و سود ناخالص', products: 'درآمد بر حسب محصول', pipeline: 'فرصت‌های فروش بر حسب مرحله',
    matrix: 'ماتریس ریسک (احتمال × پیامد)', incidents: 'حوادث بر حسب رده', clicked: 'جزئیات: {x}', clickHint: 'روی یک ستون، یک نقطه یا بخشی از دونات کلیک کنید: صفحه رکوردهای پشت آن را باز می‌کند (با رعایت دسترسی).',
    gap: 'ماهِ بی‌داده خالی می‌ماند، هرگز صفر نمی‌شود', items: { labour: 'نیروی انسانی', materials: 'مصالح', subcontracts: 'پیمانکاران', equipment: 'ماشین‌آلات', overheads: 'بالاسری' },
    trades: { civil: 'سیویل', mech: 'مکانیک', elec: 'برق' }, lines: { a: 'خط الف', b: 'خط ب', c: 'خط ج' }, likelihood: 'احتمال', consequence: 'پیامد',
    lvl: { low: 'کم', medium: 'متوسط', high: 'زیاد', critical: 'بحرانی' }, cats: ['رده‌ی ۱–۲', 'رده‌ی ۳', 'رده‌ی ۴', 'شبه‌حادثه'], stages: ['سرنخ', 'واجد شرایط', 'پیشنهاد', 'مذاکره', 'برنده'],
    spi: 'SPI', cpi: 'CPI', eac: 'پیش‌بینی پایان کار', overdue: 'اقدام عقب‌افتاده', margin: 'سود ناخالص',
  },
  fr: {
    categorical: 'Catégories', ramps: { primary: 'Sauge minérale', neutral: 'Pierre chaude', secondary: 'Bleu ardoise' }, semantic: 'Sémantique', ordinal: 'Gravité sécurité, la plus grave d’abord', source: 'Catégories et séries : palette atténuée du propriétaire. Gravité : Paul Tol, Colour Schemes, SRON/EPS/TN/09-002 version 3.2 (2021), YlOrBr, adaptée au daltonisme.',
    demo: 'Données de démonstration — aperçu', palette: 'Palette', roles: 'Rôles sémantiques', fin: 'Finance', pc: 'Pilotage de projet', mfg: 'Production', energy: 'Énergie', com: 'Commerce', risk: 'Risques et sécurité', interaction: 'Interaction et intégrité des données',
    budget: 'Budget', actual: 'Réel', committed: 'Engagé', planned: 'Prévu', baseline: 'Référence', forecast: 'Prévision', pv: 'Valeur planifiée', ev: 'Valeur acquise', ac: 'Coût réel', capacity: 'Capacité',
    budgetVsActual: 'Budget et réel par mois', insightCost: 'Les dépenses ont dépassé le budget de 6 % au dernier trimestre, surtout en sous-traitance.', accounts: 'Comptes de coût : réel et budget',
    bridge: 'Du budget à la prévision à terminaison', breakdown: 'Dépenses par catégorie', cash: 'Encaissements et décaissements par mois', sCurve: 'Courbe en S', insightProgress: "L'avancement réel est en retard de 4 points sur le prévu à la date d'état.", evm: 'Valeur acquise', histogram: 'Effectifs par métier',
    oee: 'TRS par ligne et objectif', output: 'Production et plan', gen: 'Production : prévision et réel (MWh)', plants: 'Ratio de performance par centrale', revenue: 'Chiffre d’affaires et marge brute', products: 'Chiffre d’affaires par produit', pipeline: 'Opportunités par étape',
    matrix: 'Matrice des risques (probabilité × gravité)', incidents: 'Incidents par catégorie', clicked: 'Détail : {x}', clickHint: 'Cliquez une barre, un point ou une part : la page ouvrirait les enregistrements correspondants (selon les droits).',
    gap: 'Un mois manquant reste vide, jamais zéro', items: { labour: 'Main-d’œuvre', materials: 'Matériaux', subcontracts: 'Sous-traitance', equipment: 'Matériel', overheads: 'Frais généraux' },
    trades: { civil: 'Génie civil', mech: 'Mécanique', elec: 'Électricité' }, lines: { a: 'Ligne A', b: 'Ligne B', c: 'Ligne C' }, likelihood: 'Probabilité', consequence: 'Gravité',
    lvl: { low: 'Faible', medium: 'Moyen', high: 'Élevé', critical: 'Critique' }, cats: ['Cat. 1–2', 'Cat. 3', 'Cat. 4', 'Presque-accidents'], stages: ['Piste', 'Qualifiée', 'Offre', 'Négociation', 'Gagnée'],
    spi: 'SPI', cpi: 'CPI', eac: 'Prévision à terminaison', overdue: 'Actions en retard', margin: 'Marge brute',
  },
} as const;

/* twelve months ending in November 2026 (demo) */
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2025, 11 + i, 15)).toISOString().slice(0, 10));
const series = (base: number, k: number, wobble: number) => MONTHS.map((_, i) => Math.round(base + k * i + wobble * Math.sin(i * 1.3)));

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="flex flex-col gap-3"><h2 className="text-sm font-semibold text-fg">{title}</h2><div className="grid gap-4 xl:grid-cols-2">{children}</div></section>;
}

export function VizLabPage() {
  const { t } = useT();
  const [lang, setLang] = useState<L>('fa');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [dir, setDir] = useState<'rtl' | 'ltr'>('rtl');
  const [width, setWidth] = useState<'full' | 'phone'>('full');
  const [picked, setPicked] = useState<string | null>(null);
  const [palette, setPalette] = useState(VIZ_PALETTES[0]!.id);
  const pal = VIZ_PALETTES.find((p) => p.id === palette)!;
  const tok: VizTokens = theme === 'dark' ? pal.dark : pal.light;
  const w = W[lang];
  const nf = useMemo(() => new Intl.NumberFormat(LOC[lang], { maximumFractionDigits: 1 }), [lang]);
  const cf = useMemo(() => new Intl.NumberFormat(LOC[lang], { notation: 'compact', maximumFractionDigits: 1 }), [lang]);
  const pf = useMemo(() => new Intl.NumberFormat(LOC[lang], { style: 'percent', maximumFractionDigits: 0 }), [lang]);
  const mf = useMemo(() => new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR-u-ca-persian' : LOC[lang], { month: 'short', timeZone: 'UTC' }), [lang]);
  const month = (d: string) => mf.format(new Date(`${d}T12:00:00Z`));
  const n2 = useMemo(() => new Intl.NumberFormat(LOC[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 }), [lang]);
  const n = (v: number) => nf.format(v); const c = (v: number) => cf.format(v);
  const pick = (x: string) => setPicked(x);

  const budget = series(420, 6, 18); const actual = budget.map((b, i) => Math.round(b * (i < 9 ? 0.97 : 1.06) + 9 * Math.cos(i)));
  const planned = MONTHS.map((_, i) => Math.round(100 / (1 + Math.exp(-(i - 5.5) / 1.7))));
  const base = planned.map((p, i) => Math.min(100, Math.round(p * 1.04 + (i > 3 ? 2 : 0))));
  const act = planned.map((p, i) => (i <= 8 ? Math.max(0, p - 4) : null));
  const fc = planned.map((p, i) => (i >= 8 ? Math.min(100, p - 4 + (i - 8) * 1.3) : null));
  const gap = MONTHS.map((_, i) => (i === 4 ? null : 60 + i * 3 + (i % 3) * 4));
  return (
    <Shell crumbs={[{ label: t.nav.vizLab }]}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="me-auto text-lg font-semibold">{t.nav.vizLab}</h1>
        <Segmented ariaLabel="language" value={lang} onChange={(v) => { setLang(v); setDir(v === 'fa' ? 'rtl' : 'ltr'); }} options={[{ value: 'fa', label: 'فارسی' }, { value: 'en', label: 'English' }, { value: 'fr', label: 'Français' }]} />
        <Segmented ariaLabel="theme" value={theme} onChange={setTheme} options={[{ value: 'light', label: '☀' }, { value: 'dark', label: '☾' }]} />
        <Segmented ariaLabel="direction" value={dir} onChange={setDir} options={[{ value: 'rtl', label: 'RTL' }, { value: 'ltr', label: 'LTR' }]} />
        <Segmented ariaLabel="width" value={width} onChange={setWidth} options={[{ value: 'full', label: '▭' }, { value: 'phone', label: '▯' }]} />
        <Segmented ariaLabel="palette" value={palette} onChange={setPalette} options={VIZ_PALETTES.map((p) => ({ value: p.id, label: p.name[lang] }))} />
      </div>
      <div data-theme={theme} data-viz-palette={palette} dir={dir} lang={lang} className={cn('rounded-xl border border-line bg-canvas p-4 text-fg', width === 'phone' && 'mx-auto max-w-[390px]')}>
        <p className="mb-4 inline-flex rounded-full border border-line bg-surface px-3 py-1 text-xs text-fg-2">{w.demo}</p>
        <div className="flex flex-col gap-8">
          <Section title={w.palette}>
            <Panel>
              {(['primary', 'neutral', 'secondary'] as const).map((ramp) => (
                <div key={ramp} className="mb-3 flex flex-wrap items-end gap-1.5">
                  <span className="w-16 text-2xs text-fg-2">{w.ramps[ramp]}</span>
                  {(['900', '700', '500', '300', '100', '50'] as const).map((st) => {
                    const k = `${ramp}${st}` as keyof VizTokens;
                    return k in tok ? <div key={k} className="flex w-[64px] flex-col gap-1"><span className="h-9 rounded-md ring-1 ring-line/60 ring-inset" style={{ background: viz(k) }} /><span className="num text-2xs text-fg-3">{st} · {tok[k]}</span></div> : null;
                  })}
                </div>
              ))}
              <div className="mb-3 flex flex-wrap items-end gap-1.5">
                <span className="w-16 text-2xs text-fg-2">{w.semantic}</span>
                {(['positive', 'warning', 'critical', 'info'] as const).map((k) => <div key={k} className="flex w-[64px] flex-col gap-1"><span className="h-9 rounded-md" style={{ background: viz(k) }} /><span className="text-2xs text-fg-3">{k}</span></div>)}
              </div>
              <div className="mb-3 flex flex-wrap items-end gap-1.5">
                <span className="w-16 text-2xs text-fg-2">{w.categorical}</span>
                {CATEGORICAL.map((c, i) => <div key={c} className="flex w-[40px] flex-col gap-1"><span className="h-7 rounded-md" style={{ background: c }} /><span className="num text-2xs text-fg-3">{i + 1}</span></div>)}
              </div>
              <div className="flex flex-wrap items-end gap-1.5">
                <span className="w-16 text-2xs text-fg-2">{w.ordinal}</span>
                {ordinal(4).map((c, i) => <div key={c} className="flex w-[64px] flex-col gap-1"><span className="h-7 rounded-md" style={{ background: c }} /><span className="num text-2xs text-fg-3">{w.cats[i]}</span></div>)}
              </div>
              <p className="mt-3 text-2xs text-fg-3">{pal.source}</p>
            </Panel>
            <Panel title={w.roles}>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                {(Object.keys(ROLES) as VizRole[]).map((r) => (
                  <li key={r} className="flex items-center gap-2">
                    <svg width="34" height="10" aria-hidden><line x1="1" x2="33" y1="5" y2="5" stroke={ROLES[r].color} strokeWidth={ROLES[r].width ?? 2.5} strokeDasharray={ROLES[r].dash} strokeLinecap="round" /></svg>
                    <span className="num text-fg-2">{r}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          </Section>

          <Section title={w.fin}>
            <Panel title={w.budgetVsActual}>
              <ChartInsight>{w.insightCost}</ChartInsight>
              <BarChart mode="overlap" data={MONTHS.map((m, i) => ({ x: m, values: [budget[i]!, actual[i]!] }))} series={[{ label: w.budget, role: 'budget' }, { label: w.actual, role: 'actual' }]}
                xLabel={month} yFormat={c} valueFormat={(v) => `${n(v)}k €`} ariaLabel={w.budgetVsActual} onSelect={(x) => pick(month(x))} height={200} />
            </Panel>
            <Panel title={w.accounts}>
              <BulletChart valueFormat={(v) => `${n(v)}k`} rows={[
                { label: w.items.labour, actual: 1180, reference: 1250, target: 1200 }, { label: w.items.materials, actual: 2140, reference: 2000, target: 2000 },
                { label: w.items.subcontracts, actual: 1630, reference: 1400, target: 1400 }, { label: w.items.equipment, actual: 610, reference: 700 }, { label: w.items.overheads, actual: 380, reference: 420 }]} />
            </Panel>
            <Panel title={w.bridge}>
              <WaterfallChart ariaLabel={w.bridge} higherIsBetter={false} valueFormat={(v) => c(v * 1000)} yFormat={(v) => c(v * 1000)} steps={[
                { label: w.budget, value: 3200, kind: 'total' }, { label: w.items.labour, value: -380 }, { label: w.items.materials, value: 640 }, { label: w.items.subcontracts, value: 910 }, { label: w.items.equipment, value: -260 }, { label: w.forecast, value: 4110, kind: 'total' }]} />
            </Panel>
            <Panel title={w.breakdown}>
              <DonutChart ariaLabel={w.breakdown} valueFormat={(v) => `${n(v)}k`} pctFormat={(s) => pf.format(s)} center={{ value: c(6010000), label: w.actual }} onSelect={(i) => pick([w.items.labour, w.items.materials, w.items.subcontracts, w.items.equipment][i]!)}
                slices={[{ label: w.items.materials, value: 2140 }, { label: w.items.subcontracts, value: 1630 }, { label: w.items.labour, value: 1180 }, { label: w.items.equipment, value: 610 }]} />
            </Panel>
            <Panel title={w.cash}>
              <BarChart data={MONTHS.map((m, i) => ({ x: m, values: [380 + 40 * Math.sin(i), -(340 + 50 * Math.cos(i * 0.8))] }))} series={[{ label: '+', role: 'actual' }, { label: '−', role: 'historical' }]}
                xLabel={month} yFormat={c} valueFormat={(v) => `${n(Math.round(v))}k`} ariaLabel={w.cash} height={180} />
            </Panel>
          </Section>

          <Section title={w.pc}>
            <Panel title={w.sCurve}>
              <ChartInsight>{w.insightProgress}</ChartInsight>
              <LineChart xs={MONTHS} xLabel={month} yFormat={(v) => `${n(v)}%`} valueFormat={(v) => `${n(v)}%`} ariaLabel={w.sCurve} marker={{ index: 8, label: '▼' }} onSelect={(x) => pick(month(x))} yMax={100}
                series={[{ label: w.baseline, values: base, role: 'baseline' }, { label: w.planned, values: planned, role: 'planned' }, { label: w.actual, values: act, role: 'actual', area: true }, { label: w.forecast, values: fc, role: 'forecast' }]} />
            </Panel>
            <Panel title={w.evm}>
              <KpiStrip className="mb-3" items={[
                { label: w.spi, value: n2.format(0.93), delta: { text: '−0.03', role: 'negative' }, spark: [0.99, 0.98, 0.97, 0.96, 0.96, 0.95, 0.93] },
                { label: w.cpi, value: n2.format(1.02), delta: { text: '+0.01', role: 'positive' }, spark: [0.98, 1, 1.01, 1, 1.01, 1.01, 1.02] },
                { label: w.eac, value: c(6010000), sub: `${w.budget} ${c(5800000)}` }]} />
              <LineChart xs={MONTHS} xLabel={month} yFormat={c} valueFormat={(v) => `${n(v)}k`} ariaLabel={w.evm} height={180}
                series={[{ label: w.pv, values: planned.map((p) => p * 58), role: 'planned' }, { label: w.ev, values: act.map((p) => (p === null ? null : p * 58)), role: 'actual' }, { label: w.ac, values: act.map((p, i) => (p === null ? null : p * 58 * (1 - 0.015 * Math.sin(i)))), role: 'committed' }]} />
            </Panel>
            <Panel title={w.histogram}>
              <BarChart mode="stacked" data={MONTHS.map((m, i) => ({ x: m, values: [40 + 6 * i, 12 + 3 * i, 5 + 2 * i] }))} series={[w.trades.civil, w.trades.mech, w.trades.elec]}
                xLabel={month} yFormat={n} valueFormat={n} ariaLabel={w.histogram} target={{ value: 120, label: w.capacity }} />
            </Panel>
          </Section>

          <Section title={w.mfg}>
            <Panel title={w.oee}>
              <BulletChart higherIsBetter valueFormat={(v) => pf.format(v / 100)} rows={[{ label: w.lines.a, actual: 78, reference: 85, target: 85 }, { label: w.lines.b, actual: 88, reference: 85, target: 85 }, { label: w.lines.c, actual: 64, reference: 85, target: 85 }]} />
              <div className="mt-4 flex flex-col gap-2 text-xs">{[[w.lines.a, 0.78], [w.lines.b, 0.88], [w.lines.c, 0.64]].map(([l, v]) => <div key={l as string} className="grid grid-cols-[80px_1fr_40px] items-center gap-2"><span className="text-fg-2">{l}</span><ProgressBar value={v as number} role={(v as number) < 0.7 ? 'warning' : 'actual'} /><span className="num text-end">{pf.format(v as number)}</span></div>)}</div>
            </Panel>
            <Panel title={w.output}>
              <BarChart data={[...MONTHS.slice(-6), '2026-12-15', '2027-01-15'].map((m, i) => ({ x: m, values: [1200, i < 6 ? 1100 + i * 30 : null, i >= 6 ? 1260 + (i - 6) * 25 : null] }))}
                series={[{ label: w.planned, role: 'planned' }, { label: w.actual, role: 'actual' }, { label: w.forecast, role: 'forecast' }]} xLabel={month} yFormat={c} valueFormat={(v) => `${n(v)} t`} ariaLabel={w.output} />
            </Panel>
          </Section>

          <Section title={w.energy}>
            <Panel title={w.gen}>
              <LineChart xs={MONTHS} xLabel={month} yFormat={c} valueFormat={(v) => `${n(v)} MWh`} ariaLabel={w.gen}
                series={[{ label: w.forecast, values: MONTHS.map((_, i) => 5200 + 1800 * Math.sin((i - 3) / 2)), role: 'forecast' }, { label: w.actual, values: MONTHS.map((_, i) => (i < 11 ? 5000 + 1900 * Math.sin((i - 3) / 2) + 120 * Math.cos(i) : null)), role: 'actual', area: true }]} />
            </Panel>
            <Panel title={w.plants}>
              <HBars valueFormat={(v) => pf.format(v / 100)} onSelect={(i) => pick(['Kerman PV', 'Yazd PV', 'Tabas PV', 'Semnan Wind'][i]!)} rows={[{ label: 'Kerman PV', value: 82, reference: 80 }, { label: 'Yazd PV', value: 79, reference: 80 }, { label: 'Tabas PV', value: 84, reference: 80 }, { label: 'Semnan Wind', value: 71, reference: 80, role: 'warning' }]} />
            </Panel>
          </Section>

          <Section title={w.com}>
            <Panel title={w.revenue}>
              <BarChart data={MONTHS.slice(-8).map((m, i) => ({ x: m, values: [900 + i * 40, 260 + i * 14] }))} series={[{ label: w.revenue.split(' ')[0] ?? w.revenue, role: 'actual' }, { label: w.margin, role: 'committed' }]} xLabel={month} yFormat={c} valueFormat={(v) => `${n(v)}k €`} ariaLabel={w.revenue} />
            </Panel>
            <Panel title={w.pipeline}>
              <HBars valueFormat={(v) => `${n(v)}k €`} rows={w.stages.map((s, i) => ({ label: s, value: [2400, 1600, 1100, 640, 420][i]!, emphasis: i === 4 ? true : undefined }))} />
              <div className="mt-4"><DonutChart ariaLabel={w.products} size={120} thickness={14} valueFormat={(v) => `${n(v)}k`} pctFormat={(s) => pf.format(s)} center={{ value: c(4200000), label: w.products }}
                slices={[{ label: 'A', value: 1900 }, { label: 'B', value: 1200 }, { label: 'C', value: 700 }, { label: 'D', value: 400 }]} /></div>
            </Panel>
          </Section>

          <Section title={w.risk}>
            <Panel title={w.matrix}>
              <HeatGrid ariaLabel={w.matrix} rowTitle={w.likelihood} colTitle={w.consequence} rows={['5', '4', '3', '2', '1']} cols={['1', '2', '3', '4', '5']}
                cell={(r, col) => { const s = (5 - r) * (col + 1); const level = s >= 15 ? 'critical' : s >= 10 ? 'high' : s >= 5 ? 'medium' : 'low'; const count = (r * 7 + col * 3) % 5; return { level, text: w.lvl[level], count: count || undefined, onClick: count ? () => pick(`${5 - r} × ${col + 1}`) : undefined }; }} />
            </Panel>
            <Panel title={w.incidents}>
              <BarChart mode="stacked" data={MONTHS.map((m, i) => ({ x: m, values: [i === 7 ? 1 : 0, (i * 3) % 4 === 0 ? 1 : 0, 1 + (i % 3), 2 + ((i * 5) % 4)] }))}
                series={w.cats.map((label, i) => ({ label, color: ordinal(4)[i] }))} xLabel={month} yFormat={n} valueFormat={n} ariaLabel={w.incidents} />
              <KpiStrip className="mt-3" items={[{ label: w.overdue, value: n(3), tone: 'critical', spark: [1, 2, 2, 4, 3, 3] }, { label: 'TRIR', value: n2.format(0.42), delta: { text: '−0.08', role: 'positive' } }, { label: 'LTIFR', value: n(1.6) }]} />
            </Panel>
          </Section>

          <Section title={w.interaction}>
            <Panel>
              <p className="text-sm text-fg-2">{w.clickHint}</p>
              <p className="mt-2 min-h-6 text-sm font-medium" role="status">{picked ? w.clicked.replace('{x}', picked) : ''}</p>
              <div className="mt-3 flex items-center gap-3 text-xs text-fg-2"><Sparkline values={gap} ariaLabel={w.gap} width={120} height={28} />{w.gap}</div>
            </Panel>
            <Panel title={w.gap}>
              <LineChart xs={MONTHS} xLabel={month} yFormat={n} valueFormat={n} ariaLabel={w.gap} height={160} series={[{ label: w.actual, values: gap, role: 'actual' }]} />
              <BarChart data={MONTHS.map((m, i) => ({ x: m, values: [gap[i] ?? null] }))} series={[{ label: w.actual, role: 'actual' }]} xLabel={month} yFormat={n} valueFormat={n} ariaLabel={w.gap} height={140} />
            </Panel>
          </Section>
        </div>
      </div>
    </Shell>
  );
}
