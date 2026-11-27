/* Project workspace dashboard for RF-2041 (project context). Header with identity, health, people and key dates plus
   quick-create; in-context tabs (Overview here, Schedule opens the schedule screen); then KPIs, S-curve, milestone
   strip with baseline vs forecast, critical activities, cost by CBS, 5x5 risk heat-map, latest daily report, documents
   awaiting the client and the team. All numbers are synthetic. */
import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle, ArrowDownUp, ArrowRight, Camera, ClipboardList, CloudSun, Eye, FileQuestion, FileText, Flag, GitPullRequestArrow,
  HardHat, MessageSquare, MoreHorizontal, Plus, ShieldAlert, Users, Wind, X,
} from 'lucide-react';
import { BarChart, Button, cn, Dialog, DialogContent, Legend, LineChart, SERIES, Tooltip } from '@pax/ui';
import { Shell } from '../shell/shell';
import { useL, useFmt } from '../lib/i18n';
import { usePrefs } from '../lib/prefs';
import { person, project, SCURVE } from '../data/core';
import { CBS, CRITICAL, DAILY, daysBetween, DOCS_WAITING, MILESTONES, RISKS, TEAM, TODAY, type CritAct } from '../data/work';
import { Av, Card, Concept, Empty, HealthDot, Kpi, Pill, Progress, Seg } from '../ui/kit';

type Tab = 'overview' | 'schedule' | 'progress' | 'site' | 'documents' | 'procurement' | 'cost' | 'risks' | 'team';
type Create = 'daily' | 'rfi' | 'obs' | 'change';

function useDec2() {
  const { lang } = useL();
  const nf = new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : lang === 'fr' ? 'fr-FR' : 'en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (v: number) => nf.format(v);
}

export function ProjectScreen() {
  const { t } = useL();
  const { go } = usePrefs();
  const p = project('p1');
  const [tab, setTab] = useState<Tab>('overview');
  const [create, setCreate] = useState<Create | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const tabs: { k: Tab; l: string; n?: number }[] = [
    { k: 'overview', l: t('نمای کلی', 'Overview', 'Vue d’ensemble') },
    { k: 'schedule', l: t('برنامه‌ی زمانی', 'Schedule', 'Planning') },
    { k: 'progress', l: t('پیشرفت', 'Progress', 'Avancement') },
    { k: 'site', l: t('کارگاه', 'Site', 'Chantier') },
    { k: 'documents', l: t('مدارک', 'Documents', 'Documents'), n: DOCS_WAITING.length },
    { k: 'procurement', l: t('خرید', 'Procurement', 'Achats') },
    { k: 'cost', l: t('هزینه', 'Cost', 'Coûts') },
    { k: 'risks', l: t('ریسک‌ها', 'Risks', 'Risques'), n: p.openRisks },
    { k: 'team', l: t('تیم', 'Team', 'Équipe') },
  ];

  return (
    <Shell projectId="p1" crumbs={[{ label: t('پروژه‌ها', 'Projects', 'Projets'), screen: 'home' }, { label: <span className="ltr">{p.code}</span> }, { label: t('داشبورد', 'Dashboard', 'Tableau de bord') }]}>
      <div className="border-b border-line bg-surface">
        <div className="mx-auto w-full max-w-[1480px] px-[var(--page-pad)] pt-5">
          <Header onCreate={setCreate} />
          <nav aria-label={t('بخش‌های پروژه', 'Project sections', 'Sections du projet')} className="thin-scroll -mb-px mt-4 flex gap-4 overflow-x-auto">
            {tabs.map((x) => (
              <button key={x.k} type="button" aria-current={tab === x.k ? 'page' : undefined} onClick={() => (x.k === 'schedule' ? go('schedule') : setTab(x.k))}
                className={cn('inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-sm font-medium transition-colors', tab === x.k ? 'border-fg text-fg' : 'border-transparent text-fg-2 hover:text-fg')}>
                {x.l}{x.n !== undefined && <span className="num rounded bg-surface-2 px-1 text-[10px] text-fg-2">{x.n}</span>}
                {x.k === 'schedule' && <ArrowRight className="size-3 text-fg-3 rtl:-scale-x-100" />}
              </button>
            ))}
          </nav>
        </div>
      </div>
      <div className="mx-auto w-full max-w-[1480px] px-[var(--page-pad)] py-5">
        {tab === 'overview' ? <Overview /> : (
          <Card><Empty icon={<ClipboardList />} title={tabs.find((x) => x.k === tab)!.l}
            body={t('در این پیش‌نمایش فقط «نمای کلی» و «برنامه‌ی زمانی» ساخته شده است. این زبانه همان ساختار را با داده‌ی همین بخش دارد.', 'Only Overview and Schedule are built in this preview. This tab follows the same structure with its own data.', 'Seuls Vue d’ensemble et Planning sont construits dans cet aperçu. Cet onglet suit la même structure.')}
            actions={<><Concept /><Button size="sm" onClick={() => setTab('overview')}>{t('بازگشت به نمای کلی', 'Back to overview', 'Retour à la vue d’ensemble')}</Button></>} /></Card>
        )}
      </div>
      <CreateDialog kind={create} onClose={() => setCreate(null)} onCreated={(s) => { setCreate(null); setToast(s); setTimeout(() => setToast(null), 3000); }} />
      {toast && <div role="status" className="fixed inset-x-0 bottom-20 z-50 mx-auto w-fit rounded-lg bg-fg px-3 py-2 text-sm text-surface shadow-float md:bottom-6">{toast}</div>}
    </Shell>
  );
}

/* ------------------------------------------------------------------ header */

function Header({ onCreate }: { onCreate: (c: Create) => void }) {
  const { t, L } = useL();
  const f = useFmt();
  const p = project('p1');
  const forecast = MILESTONES[MILESTONES.length - 1]!.forecast;
  const slip = daysBetween(p.finish, forecast);
  const creates: { k: Create; l: string; I: typeof Plus }[] = [
    { k: 'daily', l: t('گزارش روزانه', 'Daily report', 'Rapport journalier'), I: HardHat },
    { k: 'rfi', l: t('درخواست اطلاعات (RFI)', 'RFI', 'Demande d’info (RFI)'), I: FileQuestion },
    { k: 'obs', l: t('مشاهده‌ی ایمنی', 'Observation', 'Observation'), I: Eye },
    { k: 'change', l: t('درخواست تغییر', 'Change request', 'Demande de modification'), I: GitPullRequestArrow },
  ];
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
          <span className="ltr rounded bg-surface-2 px-1.5 py-0.5 font-semibold text-fg-2">{p.code}</span>
          <HealthDot h={p.health} />
          <span className="text-fg-3">·</span>
          <span className="text-fg-2">{L(p.client)}</span>
        </div>
        <h1 className="text-[length:var(--h1)] font-semibold tracking-tight text-fg">{L(p.name)}</h1>
        <dl className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
          <div className="flex items-center gap-1.5"><dt className="text-fg-2">{t('مدیران', 'Managers', 'Responsables')}</dt><dd className="flex -space-x-1.5 rtl:space-x-reverse"><Av id="u1" size={22} /><Av id="u3" size={22} /></dd></div>
          <div className="flex gap-1"><dt className="text-fg-2">{t('شروع', 'Start', 'Début')}</dt><dd className="num text-fg">{f.date(p.start)}</dd></div>
          <div className="flex gap-1"><dt className="text-fg-2">{t('پایان مبنا', 'Baseline finish', 'Fin de référence')}</dt><dd className="num text-fg">{f.date(p.finish)}</dd></div>
          <div className="flex items-center gap-1"><dt className="text-fg-2">{t('پایان پیش‌بینی', 'Forecast finish', 'Fin prévisionnelle')}</dt><dd className="num font-medium text-warning">{f.date(forecast)}</dd><Pill tone="warning" className="num">+{f.num(slip)} {t('روز', 'd', 'j')}</Pill></div>
          <div className="flex gap-1"><dt className="text-fg-2">{t('بودجه', 'Budget', 'Budget')}</dt><dd className="num text-fg">{f.compactMoney(p.budget)}</dd></div>
        </dl>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {creates.map(({ k, l, I }) => <Button key={k} size="sm" variant={k === 'daily' ? 'primary' : 'secondary'} onClick={() => onCreate(k)}><I className="size-3.5" /><span className={k === 'daily' ? '' : 'hidden xl:inline'}>{l}</span></Button>)}
        <Tooltip content={t('بیشتر', 'More', 'Plus')}><Button size="icon-sm" variant="ghost" aria-label={t('بیشتر', 'More', 'Plus')}><MoreHorizontal className="size-4" /></Button></Tooltip>
      </div>
    </div>
  );
}

function CreateDialog({ kind, onClose, onCreated }: { kind: Create | null; onClose: () => void; onCreated: (msg: string) => void }) {
  const { t } = useL();
  const f = useFmt();
  const [title, setTitle] = useState('');
  const titles: Record<Create, string> = {
    daily: t('گزارش روزانه‌ی تازه', 'New daily report', 'Nouveau rapport journalier'), rfi: t('درخواست اطلاعات تازه', 'New RFI', 'Nouvelle RFI'),
    obs: t('مشاهده‌ی ایمنی تازه', 'New safety observation', 'Nouvelle observation'), change: t('درخواست تغییر تازه', 'New change request', 'Nouvelle demande de modification'),
  };
  if (!kind) return null;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) { onClose(); setTitle(''); } }}>
      <DialogContent title={titles[kind]} closeLabel={t('بستن', 'Close', 'Fermer')}>
        <form className="flex flex-col gap-3 p-4" onSubmit={(e) => { e.preventDefault(); onCreated(t('پیش‌نویس ذخیره شد', 'Draft saved', 'Brouillon enregistré')); setTitle(''); }}>
          <div className="flex flex-wrap gap-2 text-xs text-fg-2"><span className="ltr rounded bg-surface-2 px-1.5 py-0.5">RF-2041</span><span className="num">{f.date(TODAY)}</span><span>{t('ثبت‌کننده: نگار رحیمی', 'By Negar Rahimi', 'Par Negar Rahimi')}</span></div>
          <label className="flex flex-col gap-1 text-sm"><span className="text-xs font-medium text-fg-2">{kind === 'daily' ? t('خلاصه‌ی کار امروز', 'Summary of today’s work', 'Résumé de la journée') : t('عنوان', 'Title', 'Titre')}</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus className="h-9 rounded-md border border-line bg-surface px-2.5 text-sm outline-none focus:border-accent" /></label>
          {kind === 'daily' && <div className="grid grid-cols-3 gap-2">{[t('نیروی کار', 'Manpower', 'Effectif'), t('تجهیزات', 'Equipment', 'Engins'), t('ساعت کار', 'Hours', 'Heures')].map((l) => <label key={l} className="flex flex-col gap-1 text-xs text-fg-2">{l}<input inputMode="numeric" className="num h-8 rounded-md border border-line bg-surface px-2 text-sm text-fg outline-none focus:border-accent" /></label>)}</div>}
          {kind === 'change' && <p className="rounded-md bg-info-soft px-3 py-2 text-xs text-info">{t('پس از ثبت، درخواست به گردش تأیید «دستور تغییر» با ۳ مرحله می‌رود.', 'Once submitted it enters the 3-stage change approval flow.', 'Une fois soumise, elle suit le circuit de modification en 3 étapes.')}</p>}
          <textarea rows={3} placeholder={t('توضیح…', 'Details…', 'Détails…')} className="rounded-md border border-line bg-surface px-2.5 py-2 text-sm outline-none focus:border-accent" />
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-fg-3">{t('فقط پیش‌نویس؛ در این پیش‌نمایش چیزی ذخیره نمی‌شود', 'Draft only; nothing is stored in this preview', 'Brouillon uniquement ; rien n’est enregistré')}</span>
            <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={onClose}>{t('انصراف', 'Cancel', 'Annuler')}</Button><Button size="sm" variant="primary" type="submit">{t('ذخیره‌ی پیش‌نویس', 'Save draft', 'Enregistrer')}</Button></div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ overview */

function Overview() {
  const { t } = useL();
  const f = useFmt();
  const dec2 = useDec2();
  const p = project('p1');
  const eac = p.budget / p.cpi;
  const forecast = MILESTONES[MILESTONES.length - 1]!.forecast;
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label={t('پیشرفت واقعی / برنامه', 'Actual vs planned', 'Réel / prévu')} value={<>{f.pct(p.actual)}<span className="text-sm font-normal text-fg-2"> / {f.pct(p.planned)}</span></>} delta={f.pct(p.actual - p.planned)} good={false} />
        <Kpi label="SPI" value={dec2(p.spi)} delta={t('زیر ۱: عقب از برنامه', 'below 1: behind', 'sous 1 : en retard')} good={false} spark={[1.01, 0.99, 0.97, 0.95, 0.94, 0.92]} />
        <Kpi label="CPI" value={dec2(p.cpi)} delta={t('بالای ۱: زیر بودجه', 'above 1: under budget', 'sup. à 1 : sous budget')} good spark={[0.98, 1, 1.01, 1.02, 1.03, 1.03]} />
        <Kpi label={t('EAC در برابر بودجه', 'EAC vs budget', 'EAC / budget')} value={f.compactMoney(eac)} delta={f.compactMoney(eac - p.budget)} good={eac <= p.budget} hint={f.compactMoney(p.budget)} />
        <Kpi label={t('روز تا پایان', 'Days to finish', 'Jours restants')} value={f.num(daysBetween(TODAY, forecast))} hint={f.date(forecast)} />
        <Kpi label={t('ریسک باز', 'Open risks', 'Risques ouverts')} value={f.num(p.openRisks)} delta={t('۲ بالا', '2 high', '2 élevés')} good={false} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <SCurveCard />
        <RiskMap />
      </div>

      <MilestoneStrip />

      <div className="grid gap-5 lg:grid-cols-3">
        <CriticalTable />
        <DailyReport />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <CostByCbs />
        <DocsWaiting />
      </div>

      <TeamCard />
    </div>
  );
}

function SCurveCard() {
  const { t } = useL();
  const f = useFmt();
  const p = project('p1');
  const [unit, setUnit] = useState<'pct' | 'eur'>('pct');
  const k = unit === 'pct' ? 1 : p.budget;
  const earned = SCURVE.actual;
  const cost = earned.map((v) => (v === undefined ? undefined : v / p.cpi));
  const fmt = (v: number) => (unit === 'pct' ? f.pct(v) : f.compactMoney(v));
  const axis = (v: number) => (unit === 'pct' ? f.pct(v) : f.num(v / 1e6));
  const series = [
    { label: t('برنامه (PV)', 'Planned (PV)', 'Prévu (PV)'), values: SCURVE.plan.map((v) => v * k), dashed: true },
    { label: t('ارزش کسب‌شده (EV)', 'Earned (EV)', 'Acquis (EV)'), values: earned.map((v) => (v === undefined ? undefined : v * k)) },
    { label: t('هزینه‌ی واقعی (AC)', 'Actual cost (AC)', 'Coût réel (AC)'), values: cost.map((v) => (v === undefined ? undefined : v * k)) },
  ];
  return (
    <Card className="lg:col-span-2" title={t('منحنی S', 'S-curve', 'Courbe en S')} meta={unit === 'pct' ? t('تجمعی، ماهانه', 'Cumulative, monthly', 'Cumulé, mensuel') : t('تجمعی، میلیون یورو', 'Cumulative, € million', 'Cumulé, M€')}
      actions={<Seg label={t('واحد', 'Unit', 'Unité')} value={unit} onChange={setUnit} items={[{ v: 'pct', l: '%' }, { v: 'eur', l: '€' }]} />}>
      <Legend className="mb-2" items={series.map((s, i) => ({ label: s.label, color: SERIES[i]!, dashed: s.dashed }))} />
      <LineChart xs={SCURVE.months} series={series} height={240} xTickEvery={2} xLabel={(x) => f.month(`${x}-01`)} yFormat={axis} valueFormat={fmt}
        yMax={unit === 'pct' ? 1 : undefined} marker={{ index: 10, label: t('امروز', 'Today', 'Auj.') }} ariaLabel={t('منحنی S پروژه', 'Project S-curve', 'Courbe en S du projet')} />
    </Card>
  );
}

/* 5x5 probability x impact; colour comes from the score band, the count is written in the cell */
function RiskMap() {
  const { t, L } = useL();
  const f = useFmt();
  const [sel, setSel] = useState<{ p: number; i: number } | null>(null);
  const band = (s: number) => (s >= 15 ? 'var(--danger)' : s >= 8 ? 'var(--warning)' : 'var(--success)');
  const list = RISKS.filter((r) => !sel || (r.p === sel.p && r.i === sel.i)).sort((a, b) => b.p * b.i - a.p * a.i);
  return (
    <Card title={t('نقشه‌ی ریسک', 'Risk heat-map', 'Carte des risques')} meta={<span className="num">{f.num(RISKS.length)}</span>}
      actions={sel && <Button size="xs" variant="ghost" onClick={() => setSel(null)}><X className="size-3" />{t('همه', 'All', 'Tous')}</Button>}>
      <div className="flex gap-2" dir="ltr">
        <div className="flex w-4 items-center justify-center"><span className="-rotate-90 whitespace-nowrap text-[10px] text-fg-2">{t('احتمال', 'Probability', 'Probabilité')}</span></div>
        <div className="flex-1">
          <div className="mx-auto grid max-w-[230px] grid-cols-5 gap-1" role="grid" aria-label={t('احتمال در برابر اثر', 'Probability by impact', 'Probabilité × impact')}>
            {[5, 4, 3, 2, 1].map((pp) => [1, 2, 3, 4, 5].map((ii) => {
              const n = RISKS.filter((r) => r.p === pp && r.i === ii).length;
              const active = sel?.p === pp && sel?.i === ii;
              return (
                <button key={`${pp}-${ii}`} type="button" role="gridcell" disabled={!n} onClick={() => setSel(active ? null : { p: pp, i: ii })}
                  aria-label={`P${pp} × I${ii}: ${n}`}
                  className={cn('num flex aspect-square items-center justify-center rounded text-xs font-semibold transition-shadow', n ? 'text-fg' : 'text-transparent', active && 'ring-2 ring-fg ring-offset-1 ring-offset-surface')}
                  style={{ background: `color-mix(in srgb, ${band(pp * ii)} ${n ? 34 : 12}%, transparent)` }}>
                  {n ? f.num(n) : '·'}
                </button>
              );
            }))}
          </div>
          <div className="mx-auto mt-1 max-w-[230px] text-center text-[10px] text-fg-2">{t('اثر', 'Impact', 'Impact')} →</div>
        </div>
      </div>
      <ul className="mt-3 flex flex-col gap-1.5 border-t border-line pt-3">
        {list.slice(0, 4).map((r) => (
          <li key={r.id} className="flex items-center gap-2 text-xs">
            <span className="num w-7 shrink-0 rounded px-1 text-center font-semibold" style={{ background: `color-mix(in srgb, ${band(r.p * r.i)} 30%, transparent)` }}>{f.num(r.p * r.i)}</span>
            <span className="ltr shrink-0 text-fg-2">{r.id}</span>
            <span className="min-w-0 flex-1 truncate text-fg">{L(r.title)}</span>
            <Av id={r.owner} size={18} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function MilestoneStrip() {
  const { t, L } = useL();
  const f = useFmt();
  const p = project('p1');
  const start = p.start; const end = '2027-06-30';
  const span = daysBetween(start, end);
  const pos = (d: string) => `${(daysBetween(start, d) / span) * 100}%`;
  const [sel, setSel] = useState(MILESTONES.find((m) => !m.done)!.id);
  const m = MILESTONES.find((x) => x.id === sel)!;
  const slip = daysBetween(m.baseline, m.forecast);
  return (
    <Card title={t('نقاط عطف', 'Milestones', 'Jalons')} meta={t('مبنا در برابر پیش‌بینی', 'Baseline vs forecast', 'Référence / prévision')}
      actions={<Legend items={[{ label: t('مبنا', 'Baseline', 'Référence'), color: 'var(--fg-3)' }, { label: t('پیش‌بینی', 'Forecast', 'Prévision'), color: 'var(--chart-1)' }]} />}>
      <div className="thin-scroll overflow-x-auto">
        <div dir="ltr" className="relative mx-3 h-24 min-w-[720px]">
          <div className="absolute inset-x-0 top-12 h-px bg-line-strong" />
          {['2026-01-01', '2026-04-01', '2026-07-01', '2026-10-01', '2027-01-01', '2027-04-01'].map((d) => (
            <div key={d} className="absolute top-14 -translate-x-1/2 text-[10px] text-fg-3" style={{ insetInlineStart: pos(d) }}>{f.month(d)}</div>
          ))}
          <div className="absolute inset-y-0 w-px bg-accent" style={{ insetInlineStart: pos(TODAY) }}><span className="absolute -top-0.5 -translate-x-1/2 whitespace-nowrap rounded bg-accent px-1 text-[9px] font-semibold text-on-accent">{t('امروز', 'Today', 'Auj.')}</span></div>
          {MILESTONES.map((x, i) => {
            const late = daysBetween(x.baseline, x.forecast) > 0;
            const active = x.id === sel;
            return (
              <div key={x.id}>
                {late && <div className="absolute top-[47px] h-0.5 bg-warning/60" style={{ insetInlineStart: pos(x.baseline), width: `calc(${pos(x.forecast)} - ${pos(x.baseline)})` }} />}
                <span aria-hidden className="absolute top-[44px] size-2.5 -translate-x-1/2 rotate-45 border-2 border-fg-3 bg-surface" style={{ insetInlineStart: pos(x.baseline) }} />
                <button type="button" onClick={() => setSel(x.id)} aria-pressed={active}
                  className={cn('absolute top-[42px] size-3.5 -translate-x-1/2 rotate-45 rounded-[2px] border-2', x.done ? 'border-success bg-success' : late ? 'border-warning bg-warning' : 'border-[var(--chart-1)] bg-[var(--chart-1)]', active && 'ring-2 ring-fg ring-offset-2 ring-offset-surface')}
                  style={{ insetInlineStart: pos(x.forecast) }} aria-label={L(x.name)} />
                <span className={cn('absolute max-w-[110px] -translate-x-1/2 truncate text-center text-[10px]', i % 2 ? 'top-[72px]' : 'top-5', active ? 'font-semibold text-fg' : 'text-fg-2')} style={{ insetInlineStart: pos(x.forecast) }}>{L(x.name)}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg bg-surface-2 px-3 py-2 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-fg"><Flag className="size-3.5" />{L(m.name)}</span>
        <span className="text-fg-2">{t('مبنا', 'Baseline', 'Référence')} <span className="num text-fg">{f.date(m.baseline)}</span></span>
        <span className="text-fg-2">{t('پیش‌بینی', 'Forecast', 'Prévision')} <span className="num text-fg">{f.date(m.forecast)}</span></span>
        {m.done ? <Pill tone="success">{t('انجام شد', 'Achieved', 'Atteint')}</Pill> : slip > 0 ? <Pill tone="warning"><AlertTriangle className="size-3" /><span className="num">+{f.num(slip)} {t('روز', 'd', 'j')}</span></Pill> : <Pill tone="success">{t('طبق مبنا', 'On baseline', 'Conforme')}</Pill>}
      </div>
    </Card>
  );
}

function CriticalTable() {
  const { t, L } = useL();
  const f = useFmt();
  const { go } = usePrefs();
  const [sort, setSort] = useState<'slip' | 'float' | 'finish'>('slip');
  const slip = (a: CritAct) => daysBetween(a.finish, a.forecast);
  const rows = useMemo(() => [...CRITICAL].sort((a, b) => (sort === 'slip' ? slip(b) - slip(a) : sort === 'float' ? a.float - b.float : a.forecast.localeCompare(b.forecast))), [sort]);
  const Th = ({ k, children, className }: { k?: typeof sort; children: ReactNode; className?: string }) => (
    <th scope="col" className={cn('h-8 px-[var(--cell-px)] text-start text-[11px] font-medium text-fg-2', className)}>
      {k ? <button type="button" onClick={() => setSort(k)} className={cn('inline-flex items-center gap-1 hover:text-fg', sort === k && 'text-fg')}>{children}<ArrowDownUp className="size-3" /></button> : children}
    </th>
  );
  return (
    <Card flush className="lg:col-span-2" title={t('فعالیت‌های بحرانی و دارای تأخیر', 'Critical and late activities', 'Activités critiques et en retard')} meta={<span className="num">{f.num(CRITICAL.length)}</span>}
      actions={<Button size="sm" variant="ghost" onClick={() => go('schedule')}>{t('در برنامه‌ی زمانی', 'In schedule', 'Dans le planning')}<ArrowRight className="size-3.5 rtl:-scale-x-100" /></Button>}>
      <div className="thin-scroll overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-line bg-surface-2/60">
            <tr><Th>{t('کد', 'Code', 'Code')}</Th><Th>{t('فعالیت', 'Activity', 'Activité')}</Th><Th k="float">{t('شناوری', 'Float', 'Marge')}</Th><Th k="finish">{t('پایان پیش‌بینی', 'Forecast finish', 'Fin prév.')}</Th><Th k="slip">{t('تأخیر', 'Slip', 'Glissement')}</Th><Th className="w-28">{t('پیشرفت', 'Progress', 'Avancement')}</Th><Th className="hidden md:table-cell">{t('مسئول', 'Owner', 'Resp.')}</Th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((a) => {
              const s = slip(a);
              return (
                <tr key={a.code} className="h-[var(--row-h)] hover:bg-surface-2">
                  <td className="ltr px-[var(--cell-px)] text-xs text-fg-2">{a.code}</td>
                  <td className="max-w-[260px] px-[var(--cell-px)]"><span className="block truncate text-fg">{L(a.name)}</span><span className="ltr block text-[11px] text-fg-3">WBS {a.wbs}</span></td>
                  <td className="px-[var(--cell-px)]">{a.float === 0 ? <Pill tone="danger">{t('صفر', '0 d', '0 j')}</Pill> : <span className="num text-fg-2">{f.num(a.float)} {t('روز', 'd', 'j')}</span>}</td>
                  <td className="num px-[var(--cell-px)] text-fg">{f.dateShort(a.forecast)}<span className="block text-[11px] text-fg-3">{t('مبنا', 'base', 'réf.')} {f.dateShort(a.finish)}</span></td>
                  <td className="px-[var(--cell-px)]"><span className={cn('num inline-flex items-center gap-1 font-medium', s > 3 ? 'text-danger' : s > 0 ? 'text-warning' : 'text-success')}>{s > 0 && <AlertTriangle className="size-3" />}+{f.num(s)} {t('روز', 'd', 'j')}</span></td>
                  <td className="px-[var(--cell-px)]"><div className="flex items-center gap-2"><Progress value={a.progress} /><span className="num w-9 text-end text-xs text-fg-2">{f.pct(a.progress)}</span></div></td>
                  <td className="hidden px-[var(--cell-px)] md:table-cell"><span className="inline-flex items-center gap-1.5"><Av id={a.owner} size={20} /><span className="truncate text-xs text-fg-2">{person(a.owner).name}</span></span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function DailyReport() {
  const { t, L } = useL();
  const f = useFmt();
  const total = DAILY.manpower.reduce((s, m) => s + m.n, 0);
  const max = Math.max(...DAILY.manpower.map((m) => m.n));
  return (
    <Card title={t('آخرین گزارش روزانه', 'Latest daily report', 'Dernier rapport journalier')} meta={<span className="num">{f.date(DAILY.date)}</span>}
      actions={<Pill tone="success">{t('تأییدشده', 'Approved', 'Approuvé')}</Pill>}>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-surface-2 p-2"><CloudSun className="mx-auto size-5 text-fg-2" /><div className="num mt-1 text-sm font-semibold text-fg">{f.num(DAILY.weather.temp)}°C</div><div className="truncate text-[10px] text-fg-2">{L(DAILY.weather.cond)}</div></div>
        <div className="rounded-lg bg-surface-2 p-2"><Wind className="mx-auto size-5 text-fg-2" /><div className="num mt-1 text-sm font-semibold text-fg">{f.num(DAILY.weather.wind)} km/h</div><div className="text-[10px] text-fg-2">{t('باد', 'Wind', 'Vent')}</div></div>
        <div className="rounded-lg bg-surface-2 p-2"><ShieldAlert className="mx-auto size-5 text-success" /><div className="num mt-1 text-sm font-semibold text-fg">{f.num(DAILY.incidents)}</div><div className="text-[10px] text-fg-2">{t('رویداد', 'Incidents', 'Incidents')}</div></div>
      </div>
      <div className="mt-3">
        <div className="mb-1.5 flex items-baseline justify-between text-xs"><span className="font-medium text-fg-2">{t('نیروی کار', 'Manpower', 'Effectif')}</span><span className="num text-fg"><span className="font-semibold">{f.num(total)}</span> · {f.num(DAILY.hours)} {t('ساعت', 'h', 'h')}</span></div>
        <ul className="flex flex-col gap-1">
          {DAILY.manpower.map((m) => (
            <li key={m.trade.en} className="grid grid-cols-[96px_1fr_28px] items-center gap-2 text-xs">
              <span className="truncate text-fg-2">{L(m.trade)}</span>
              <span className="h-2 rounded-full bg-surface-3"><span className="block h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${(m.n / max) * 100}%` }} /></span>
              <span className="num text-end text-fg">{f.num(m.n)}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-fg-2">{L(DAILY.note)}</p>
      <div className="mt-3 grid grid-cols-4 gap-1.5">
        {[0, 1, 2].map((i) => <div key={i} className="flex aspect-[4/3] items-center justify-center rounded-md bg-surface-2 text-fg-3"><Camera className="size-4" /></div>)}
        <div className="num flex aspect-[4/3] items-center justify-center rounded-md bg-surface-2 text-xs font-medium text-fg-2">+{f.num(DAILY.photos - 3)}</div>
      </div>
      <div className="mt-3 flex items-center gap-2 border-t border-line pt-2 text-[11px] text-fg-2"><Av id={DAILY.by} size={18} />{person(DAILY.by).name}<span className="text-fg-3">→</span><Av id={DAILY.approvedBy} size={18} />{person(DAILY.approvedBy).name}</div>
    </Card>
  );
}

function CostByCbs() {
  const { t, L } = useL();
  const f = useFmt();
  const tot = CBS.reduce((s, r) => ({ b: s.b + r.budget, c: s.c + r.committed, a: s.a + r.actual }), { b: 0, c: 0, a: 0 });
  const series = [t('بودجه', 'Budget', 'Budget'), t('تعهدشده', 'Committed', 'Engagé'), t('واقعی', 'Actual', 'Réel')];
  return (
    <Card className="lg:col-span-2" title={t('هزینه بر اساس CBS', 'Cost by CBS', 'Coûts par CBS')}
      meta={<span className="num">{t('میلیون یورو', '€ million', 'M€')} · {t('تعهد', 'Committed', 'Engagé')} {f.pct(tot.c / tot.b)} · {t('واقعی', 'Actual', 'Réel')} {f.pct(tot.a / tot.b)}</span>}>
      <Legend className="mb-2" items={series.map((s, i) => ({ label: s, color: SERIES[i]! }))} />
      <BarChart height={200} series={series} data={CBS.map((r) => ({ x: r.code, values: [r.budget, r.committed, r.actual] }))}
        xLabel={(x) => `${x} ${L(CBS.find((r) => r.code === x)!.name)}`.slice(0, 16)} yFormat={(v) => f.num(v / 1e6)} valueFormat={(v) => f.money(v)}
        ariaLabel={t('بودجه، تعهد و هزینه‌ی واقعی بر اساس CBS', 'Budget, committed and actual by CBS', 'Budget, engagé et réel par CBS')} />
    </Card>
  );
}

function DocsWaiting() {
  const { t, L } = useL();
  const f = useFmt();
  return (
    <Card flush title={t('مدارک منتظر پاسخ کارفرما', 'Documents awaiting client', 'Documents en attente client')} meta={<span className="num">{f.num(DOCS_WAITING.length)}</span>}>
      <ul className="divide-y divide-line">
        {DOCS_WAITING.map((d) => {
          const late = daysBetween(d.due, TODAY);
          return (
            <li key={d.ref} className="flex items-start gap-2.5 px-4 py-2.5">
              <FileText className="mt-0.5 size-4 shrink-0 text-fg-2" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-fg">{L(d.title)}</div>
                <div className="flex flex-wrap gap-x-2 text-[11px] text-fg-2"><span className="ltr">{d.ref} · Rev {d.rev}</span><span>{L(d.discipline)}</span></div>
              </div>
              {late > 0 ? <Pill tone="danger" className="num">{f.num(late)} {t('روز گذشته', 'd late', 'j retard')}</Pill> : <Pill tone="neutral" className="num">{f.dateShort(d.due)}</Pill>}
            </li>
          );
        })}
      </ul>
      <div className="border-t border-line px-4 py-2"><Button size="xs" variant="ghost"><MessageSquare className="size-3" />{t('یادآوری به کارفرما', 'Remind client', 'Relancer le client')}</Button><Concept className="ms-2">{t('مفهومی', 'Concept', 'Concept')}</Concept></div>
    </Card>
  );
}

function TeamCard() {
  const { t, L } = useL();
  return (
    <Card title={t('تیم پروژه', 'Project team', 'Équipe projet')} meta={<span className="num">{TEAM.length}</span>} actions={<Button size="xs" variant="ghost"><Users className="size-3" />{t('مدیریت', 'Manage', 'Gérer')}</Button>}>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {TEAM.map((m) => (
          <li key={m.id} className="flex items-center gap-2 rounded-lg border border-line p-2">
            <Av id={m.id} size={30} />
            <div className="min-w-0"><div className="truncate text-sm font-medium text-fg">{person(m.id).name}</div><div className="flex items-center gap-1 truncate text-[11px] text-fg-2">{L(m.role)}{m.site && <HardHat className="size-3 text-fg-3" aria-label={t('در کارگاه', 'On site', 'Sur site')} />}</div></div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

