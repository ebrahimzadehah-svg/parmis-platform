/* Company workspace "My day" (benchmark: Ramp, Stripe, Plane): a task feed first (what waits for me, my projects, this
   week, exceptions, team activity), widgets second. Widgets follow the company's modules: a widget of a module the
   company does not subscribe to never appears. Customisation is local to the preview. */
import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle, ArrowDown, ArrowRight, ArrowUp, CalendarClock, CalendarDays, Check, CheckCheck, ClipboardCheck, Clock, FileClock, Flag,
  HardHat, Info, Landmark, LayoutDashboard, Search, Settings2, ShieldAlert, ShieldCheck, ShoppingCart, Sparkles, Undo2, Users, Wallet, X,
} from 'lucide-react';
import {
  BarChart, Button, cn, Dialog, HBars, Legend, LineChart, SERIES, SheetContent, Sparkline, Switch, Tooltip,
} from '@pax/ui';
import { Shell, useShell } from '../shell/shell';
import { useL, useFmt, type Tri } from '../lib/i18n';
import { usePrefs } from '../lib/prefs';
import { ACTIVITY, APPROVALS, ENTITLED, MODULE_NAMES, PROJECTS, project, type ModuleKey } from '../data/core';
import { addDays, ALERTS, KIND_LABEL, PORTFOLIO, TODAY, WEEK, type AlertKind, type WeekItem } from '../data/work';
import { Av, Card, Concept, HealthDot, Kpi, Page, Pill, Progress, Seg } from '../ui/kit';

type Period = 'week' | 'month' | 'quarter';
type WidgetKey = 'kpis' | 'scurve' | 'cash' | 'hse' | 'procurement' | 'docs' | 'inventory' | 'maintenance' | 'production' | 'sales';
type Industry = 'epc' | 'manufacturing' | 'trading' | 'services' | 'oilgas' | 'hse';

const WIDGETS: { key: WidgetKey; module: ModuleKey | null; title: Tri }[] = [
  { key: 'kpis', module: null, title: { fa: 'شاخص‌های کلیدی', en: 'Key figures', fr: 'Indicateurs clés' } },
  { key: 'scurve', module: 'project-controls', title: { fa: 'منحنی S سبد پروژه‌ها', en: 'Portfolio S-curve', fr: 'Courbe en S du portefeuille' } },
  { key: 'cash', module: 'finance', title: { fa: 'جریان نقد', en: 'Cash flow', fr: 'Trésorerie' } },
  { key: 'hse', module: 'hse-quality', title: { fa: 'ایمنی و کیفیت', en: 'Safety and quality', fr: 'Sécurité et qualité' } },
  { key: 'procurement', module: 'procurement', title: { fa: 'وضعیت خرید', en: 'Procurement status', fr: 'État des achats' } },
  { key: 'docs', module: 'engineering', title: { fa: 'بازبینی مدارک', en: 'Document reviews', fr: 'Revues documentaires' } },
  { key: 'inventory', module: 'inventory', title: { fa: 'موجودی انبار', en: 'Stock levels', fr: 'Niveaux de stock' } },
  { key: 'maintenance', module: 'equipment', title: { fa: 'دستور کارهای نگهداری', en: 'Maintenance work orders', fr: 'Ordres de maintenance' } },
  { key: 'production', module: 'manufacturing', title: { fa: 'بازده تولید (OEE)', en: 'Production OEE', fr: 'TRS production' } },
  { key: 'sales', module: 'sales', title: { fa: 'قیف فروش', en: 'Sales pipeline', fr: 'Pipeline commercial' } },
];
const available = (w: { module: ModuleKey | null }) => w.module === null || ENTITLED.includes(w.module);

const INDUSTRIES: { key: Industry; label: Tri; suggest: WidgetKey[] }[] = [
  { key: 'epc', label: { fa: 'EPC', en: 'EPC', fr: 'EPC' }, suggest: ['kpis', 'scurve', 'procurement', 'docs', 'hse', 'cash'] },
  { key: 'manufacturing', label: { fa: 'تولیدی', en: 'Manufacturing', fr: 'Industrie' }, suggest: ['kpis', 'production', 'inventory', 'maintenance', 'hse', 'cash'] },
  { key: 'trading', label: { fa: 'بازرگانی', en: 'Trading', fr: 'Négoce' }, suggest: ['kpis', 'sales', 'inventory', 'procurement', 'cash'] },
  { key: 'services', label: { fa: 'خدمات', en: 'Services', fr: 'Services' }, suggest: ['kpis', 'cash', 'sales', 'scurve'] },
  { key: 'oilgas', label: { fa: 'نفت و گاز', en: 'Oil and gas', fr: 'Pétrole et gaz' }, suggest: ['kpis', 'scurve', 'hse', 'maintenance', 'procurement', 'docs'] },
  { key: 'hse', label: { fa: 'مشاوره‌ی HSE', en: 'HSE consulting', fr: 'Conseil HSE' }, suggest: ['kpis', 'hse', 'docs', 'cash'] },
];

const PERIOD_K: Record<Period, number> = { week: 1, month: 4.2, quarter: 12.6 };

export function HomeScreen() {
  const { t, L } = useL();
  const [period, setPeriod] = useState<Period>('week');
  const [banner, setBanner] = useState(true);
  const [custom, setCustom] = useState(false);
  const [industry, setIndustry] = useState<Industry>('epc');
  const [order, setOrder] = useState<WidgetKey[]>(WIDGETS.filter(available).map((w) => w.key));
  const [hidden, setHidden] = useState<Set<WidgetKey>>(new Set(['docs']));
  const shown = order.filter((k) => !hidden.has(k));

  return (
    <Shell crumbs={[{ label: L({ fa: 'امروز من', en: 'My day', fr: 'Ma journée' }) }]}>
      <Page>
        <Greeting period={period} setPeriod={setPeriod} onCustomise={() => setCustom(true)} />
        <AskBox />
        {banner && (
          <div role="status" className="mb-5 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-warning/40 bg-warning-soft px-4 py-3">
            <CalendarClock className="size-5 shrink-0 text-warning" />
            <div className="min-w-[min(100%,16rem)] flex-1 text-sm">
              <span className="font-semibold text-fg">{t('ضمانت‌نامه‌ی بانکی G-114 تا ۹ روز دیگر منقضی می‌شود', 'Bank guarantee G-114 expires in 9 days', 'La garantie bancaire G-114 expire dans 9 jours')}</span>
              <span className="ms-2 text-fg-2">{t('حسن انجام کار RF-2041 · ۲٫۴ میلیون یورو · بانک نمونه', 'Performance bond for RF-2041 · €2.4M · Sample Bank', 'Garantie de bonne exécution RF-2041 · 2,4 M€ · Banque exemple')}</span>
            </div>
            <Button size="sm" variant="primary">{t('شروع تمدید', 'Start renewal', 'Lancer le renouvellement')}</Button>
            <Button size="sm" variant="ghost">{t('یادآوری فردا', 'Remind me tomorrow', 'Me rappeler demain')}</Button>
            <button type="button" onClick={() => setBanner(false)} className="rounded-md p-1 text-fg-2 hover:bg-surface hover:text-fg" aria-label={t('بستن هشدار', 'Dismiss', 'Fermer')}><X className="size-4" /></button>
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
            <WaitingForYou />
            <MyProjects />
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <ThisWeek />
            <Exceptions />
            <TeamActivity />
          </div>
        </div>

        <div className="mb-3 mt-8 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <LayoutDashboard className="size-4 text-fg-2" />
            <h2 className="text-sm font-semibold text-fg">{t('ویجت‌ها', 'Widgets', 'Widgets')}</h2>
            <span className="text-xs text-fg-2">{t('فقط ماژول‌های فعال شرکت', 'Active modules only', 'Modules actifs uniquement')}</span>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setCustom(true)}><Settings2 className="size-3.5" />{t('شخصی‌سازی', 'Customise', 'Personnaliser')}</Button>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          {shown.map((k) => <Widget key={k} k={k} period={period} />)}
        </div>
        {shown.length === 0 && <p className="rounded-[var(--radius-card)] border border-dashed border-line p-6 text-center text-sm text-fg-2">{t('همه‌ی ویجت‌ها پنهان است.', 'All widgets are hidden.', 'Tous les widgets sont masqués.')}</p>}
        <p className="mt-3 flex items-center gap-1.5 text-xs text-fg-2"><Info className="size-3.5" />{t('ویجت‌های ماژول‌هایی که شرکت شما فعال نکرده نمایش داده نمی‌شود.', 'Widgets of modules your company has not activated are not shown.', 'Les widgets des modules non activés par votre entreprise ne sont pas affichés.')}</p>

        <Dialog open={custom} onOpenChange={setCustom}>
          <SheetContent title={t('شخصی‌سازی صفحه', 'Customise page', 'Personnaliser la page')} width={420}>
            <CustomisePanel {...{ order, setOrder, hidden, setHidden, period, setPeriod, industry, setIndustry }} onClose={() => setCustom(false)} />
          </SheetContent>
        </Dialog>
      </Page>
    </Shell>
  );
}

/* ------------------------------------------------------------------ header and Ask */

function Greeting({ period, setPeriod, onCustomise }: { period: Period; setPeriod: (p: Period) => void; onCustomise: () => void }) {
  const { t, lang } = useL();
  const cal = lang === 'fa' ? 'fa-IR-u-ca-persian' : lang === 'fr' ? 'fr-FR' : 'en-GB';
  const today = new Intl.DateTimeFormat(cal, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${TODAY}T00:00:00Z`));
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-fg-2"><CalendarDays className="size-3.5" />{today}</div>
        <h1 className="text-[length:var(--h1)] font-semibold tracking-tight text-fg">{t('صبح بخیر، نگار', 'Good morning, Negar', 'Bonjour, Negar')}</h1>
        <p className="mt-1 text-sm text-fg-2">{t('۸ کار منتظر شماست، ۲ مورد امروز سررسید دارد و ۱ مورد گذشته است.', '8 items are waiting for you: 2 due today and 1 overdue.', '8 éléments vous attendent : 2 pour aujourd’hui et 1 en retard.')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Seg label={t('دوره', 'Period', 'Période')} value={period} onChange={setPeriod} items={[
          { v: 'week', l: t('این هفته', 'This week', 'Semaine') }, { v: 'month', l: t('ماه', 'Month', 'Mois') }, { v: 'quarter', l: t('فصل', 'Quarter', 'Trimestre') },
        ]} />
        <Button size="sm" onClick={onCustomise}><Settings2 className="size-3.5" />{t('شخصی‌سازی', 'Customise', 'Personnaliser')}</Button>
      </div>
    </div>
  );
}

function AskBox() {
  const { t } = useL();
  const { setAsk } = useShell();
  const [q, setQ] = useState('');
  const chips = [
    t('چه چیزی امروز منتظر من است؟', 'What is waiting for me today?', 'Qu’est-ce qui m’attend ?'),
    t('چرا PC-0907 عقب است؟', 'Why is PC-0907 late?', 'Pourquoi PC-0907 est en retard ?'),
    t('خلاصه‌ی هفته برای مدیرعامل', 'Weekly summary for the MD', 'Synthèse hebdo pour le DG'),
  ];
  return (
    <form onSubmit={(e) => { e.preventDefault(); setAsk(true); setQ(''); }} className="mb-4 rounded-[var(--radius-card)] border border-line bg-surface p-2 shadow-[0_1px_0_rgb(0_0_0/0.02)] focus-within:border-accent">
      <div className="flex items-center gap-2 px-1">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent-text"><Sparkles className="size-4" /></span>
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Ask PAX" placeholder={t('از PAX بپرسید، یا بنویسید چه می‌خواهید انجام دهید…', 'Ask PAX, or describe what you want to do…', 'Demandez à PAX ou décrivez ce que vous voulez faire…')} className="h-9 min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-3" />
        <kbd className="ltr hidden rounded border border-line px-1.5 text-[10px] text-fg-2 sm:inline">⌘J</kbd>
        <Button size="sm" variant="primary" type="submit">{t('بپرس', 'Ask', 'Demander')}</Button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 px-1">
        {chips.map((c) => <button key={c} type="button" onClick={() => setAsk(true)} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-fg-2 hover:border-accent hover:text-fg">{c}</button>)}
        <span className="ms-auto hidden text-[11px] text-fg-3 md:inline">{t('پیشنهاد می‌دهد، شما تأیید می‌کنید · فقط داده‌ای که می‌بینید', 'Proposes, you confirm · only data you can see', 'Propose, vous confirmez · vos données uniquement')}</span>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ task feed */

function dueTone(due: number): { tone: 'danger' | 'warning' | 'neutral'; label: (t: (a: string, b: string, c: string) => string, n: (v: number) => string) => string } {
  if (due < 0) return { tone: 'danger', label: (t, n) => t(`${n(-due)} روز گذشته`, `${n(-due)} d overdue`, `${n(-due)} j de retard`) };
  if (due === 0) return { tone: 'warning', label: (t) => t('امروز', 'Due today', 'Aujourd’hui') };
  return { tone: 'neutral', label: (t, n) => t(`${n(due)} روز مانده`, `Due in ${n(due)} d`, `Dans ${n(due)} j`) };
}

function WaitingForYou() {
  const { t, L } = useL();
  const f = useFmt();
  const { go } = usePrefs();
  const [done, setDone] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<'all' | 'urgent'>('all');
  const list = [...APPROVALS].sort((a, b) => a.due - b.due).filter((a) => filter === 'all' || a.due <= 1);
  return (
    <Card flush title={t('منتظر شما', 'Waiting for you', 'En attente de vous')} meta={<span className="num">{f.num(APPROVALS.length - done.size)}</span>}
      actions={<>
        <Seg label={t('صافی', 'Filter', 'Filtre')} value={filter} onChange={setFilter} items={[{ v: 'all', l: t('همه', 'All', 'Tout') }, { v: 'urgent', l: t('فوری', 'Urgent', 'Urgent') }]} />
        <Button size="sm" variant="ghost" onClick={() => go('approvals')}>{t('همه', 'Open all', 'Tout ouvrir')}<ArrowRight className="size-3.5 rtl:-scale-x-100" /></Button>
      </>}>
      <ul className="divide-y divide-line">
        {list.map((a) => {
          const d = dueTone(a.due);
          const p = a.project ? project(a.project) : null;
          const ok = done.has(a.id);
          return (
            <li key={a.id} className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 sm:flex-nowrap', ok && 'bg-success-soft/40')}>
              <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-md', ok ? 'bg-success-soft text-success' : 'bg-surface-2 text-fg-2')}>{ok ? <Check className="size-4" /> : <ClipboardCheck className="size-4" />}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className={cn('truncate text-sm font-medium', ok ? 'text-fg-2 line-through' : 'text-fg')}>{L(a.title)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-fg-2">
                  <span>{L(KIND_LABEL[a.kind])}</span>
                  <span className="ltr">{a.ref}</span>
                  {p && <span className="ltr">{p.code}</span>}
                  <span className="num">{t('مرحله', 'Stage', 'Étape')} {f.num(a.stage)}/{f.num(a.stages)}</span>
                </div>
              </div>
              {a.amount !== null && <span className="num shrink-0 text-sm font-medium text-fg">{f.money(a.amount)}</span>}
              {ok ? (
                <span className="flex shrink-0 items-center gap-2 text-xs text-success"><Check className="size-3.5" />{t('تأیید شد', 'Approved', 'Approuvé')}
                  <button type="button" onClick={() => setDone((s) => { const n = new Set(s); n.delete(a.id); return n; })} className="inline-flex items-center gap-1 text-fg-2 hover:text-fg"><Undo2 className="size-3.5" />{t('برگرداندن', 'Undo', 'Annuler')}</button>
                </span>
              ) : (
                <>
                  <Pill tone={d.tone} className="shrink-0">{d.tone === 'danger' ? <AlertTriangle className="size-3" /> : <Clock className="size-3" />}<span className="num">{d.label(t, f.num)}</span></Pill>
                  <div className="flex shrink-0 gap-1">
                    <Button size="xs" variant="subtle" onClick={() => setDone((s) => new Set(s).add(a.id))} disabled={a.kind === 'change'} title={a.kind === 'change' ? t('دستور تغییر بررسی کامل لازم دارد', 'Changes need a full review', 'Revue complète requise') : undefined}>{t('تأیید', 'Approve', 'Approuver')}</Button>
                    <Button size="xs" variant="ghost" onClick={() => go('approvals')}>{t('باز کردن', 'Open', 'Ouvrir')}</Button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function MyProjects() {
  const { t, L } = useL();
  const f = useFmt();
  const { go } = usePrefs();
  const [mine, setMine] = useState<'mine' | 'all'>('mine');
  const list = PROJECTS.filter((p) => mine === 'all' || p.manager === 'u1');
  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-fg">{t('پروژه‌های من', 'My projects', 'Mes projets')}</h2>
        <Seg label={t('پروژه‌ها', 'Projects', 'Projets')} value={mine} onChange={setMine} items={[{ v: 'mine', l: t('مدیریت من', 'I manage', 'Je pilote') }, { v: 'all', l: t('همه‌ی قابل‌دید', 'All visible', 'Tous') }]} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((p) => {
          const behind = p.actual < p.planned;
          const days = Math.round((new Date(p.nextDate).getTime() - new Date(TODAY).getTime()) / 86_400_000);
          return (
            <button key={p.id} type="button" onClick={() => go('project')} className="group flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4 text-start transition-colors hover:border-line-strong">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="ltr text-[11px] font-medium text-fg-2">{p.code}</div>
                  <div className="truncate text-sm font-semibold text-fg">{L(p.name)}</div>
                  <div className="truncate text-xs text-fg-2">{L(p.client)}</div>
                </div>
                <HealthDot h={p.health} />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs text-fg-2">
                  <span>{t('واقعی', 'Actual', 'Réel')} <span className="num font-semibold text-fg">{f.pct(p.actual)}</span></span>
                  <span>{t('برنامه', 'Planned', 'Prévu')} <span className="num">{f.pct(p.planned)}</span></span>
                </div>
                <Progress value={p.actual} plan={p.planned} tone={p.health === 'late' ? 'danger' : behind ? 'warning' : 'accent'} />
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <Metric label="SPI" v={p.spi} />
                <Metric label="CPI" v={p.cpi} />
                <div><div className="text-fg-2">{t('ریسک باز', 'Open risks', 'Risques')}</div><div className="num font-semibold text-fg">{f.num(p.openRisks)}</div></div>
              </div>
              <div className="flex items-center gap-2 border-t border-line pt-2 text-xs">
                <Flag className="size-3.5 shrink-0 text-fg-2" />
                <span className="min-w-0 flex-1 truncate text-fg">{L(p.nextMilestone)}</span>
                <span className="num shrink-0 text-fg-2">{f.dateShort(p.nextDate)} · {t(`${f.num(days)} روز`, `${f.num(days)} d`, `${f.num(days)} j`)}</span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function useDec2() {
  const { lang } = useL();
  const nf = new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : lang === 'fr' ? 'fr-FR' : 'en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (v: number) => nf.format(v);
}

function Metric({ label, v }: { label: string; v: number }) {
  const dec2 = useDec2();
  const good = v >= 1;
  return (
    <div>
      <div className="text-fg-2">{label}</div>
      <div className={cn('num inline-flex items-center gap-0.5 font-semibold', good ? 'text-success' : v >= 0.95 ? 'text-warning' : 'text-danger')}>
        {good ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}{dec2(v)}
      </div>
    </div>
  );
}

const WEEK_ICON: Record<WeekItem['kind'], typeof Flag> = { milestone: Flag, activity: HardHat, meeting: Users, inspection: ShieldCheck };

function ThisWeek() {
  const { t, L } = useL();
  const f = useFmt();
  const { lang } = useL();
  const cal = lang === 'fa' ? 'fa-IR-u-ca-persian' : lang === 'fr' ? 'fr-FR' : 'en-GB';
  const wd = new Intl.DateTimeFormat(cal, { weekday: 'short', timeZone: 'UTC' });
  const days = [...new Set(WEEK.map((w) => w.day))];
  return (
    <Card title={t('این هفته', 'This week', 'Cette semaine')} meta={t('نقاط عطف و فعالیت‌ها', 'Milestones and activities', 'Jalons et activités')}>
      <ol className="relative flex flex-col gap-3 border-s border-line ps-4">
        {days.map((d) => {
          const iso = addDays(TODAY, d);
          return (
            <li key={d} className="relative">
              <span className={cn('absolute -start-[21px] top-1 size-2.5 rounded-full border-2 border-surface', d === 0 ? 'bg-accent' : 'bg-line-strong')} aria-hidden />
              <div className="mb-1 text-[11px] font-medium text-fg-2">{d === 0 ? t('امروز', 'Today', 'Aujourd’hui') : wd.format(new Date(`${iso}T00:00:00Z`))} · <span className="num">{f.dateShort(iso)}</span></div>
              <ul className="flex flex-col gap-1">
                {WEEK.filter((w) => w.day === d).map((w) => {
                  const I = WEEK_ICON[w.kind];
                  return (
                    <li key={w.id} className="flex items-center gap-2 text-sm">
                      <I className={cn('size-3.5 shrink-0', w.kind === 'milestone' ? 'text-accent' : 'text-fg-2')} />
                      <span className="min-w-0 flex-1 truncate text-fg">{L(w.title)}</span>
                      {w.critical && <Pill tone="danger">{t('بحرانی', 'Critical', 'Critique')}</Pill>}
                      <span className="ltr shrink-0 text-[11px] text-fg-2">{project(w.project).code}</span>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

const ALERT_ICON: Record<AlertKind, typeof Flag> = { late: Clock, ncr: ShieldAlert, docs: FileClock, budget: Wallet };

function Exceptions() {
  const { t, L } = useL();
  const f = useFmt();
  const { go } = usePrefs();
  const list = ALERTS.filter((a) => ENTITLED.includes(a.module));
  return (
    <Card title={t('استثناها', 'Exceptions', 'Exceptions')} meta={<span className="num">{f.num(list.reduce((s, a) => s + a.count, 0))}</span>} flush>
      <ul className="divide-y divide-line">
        {list.map((a) => {
          const I = ALERT_ICON[a.kind];
          const tone = a.kind === 'late' || a.kind === 'budget' ? 'text-danger bg-danger-soft' : 'text-warning bg-warning-soft';
          return (
            <li key={a.id}>
              <button type="button" onClick={() => go(a.kind === 'late' ? 'schedule' : 'project')} className="flex w-full items-center gap-3 px-4 py-2.5 text-start hover:bg-surface-2">
                <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-md', tone)}><I className="size-3.5" /></span>
                <span className="min-w-0 flex-1 text-sm"><span className="num font-semibold text-fg">{f.num(a.count)}</span> <span className="text-fg">{L(a.title)}</span><span className="block text-xs text-fg-2"><span className="ltr">{project(a.project).code}</span> · {L(MODULE_NAMES[a.module])}</span></span>
                <ArrowRight className="size-3.5 shrink-0 text-fg-3 rtl:-scale-x-100" />
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function TeamActivity() {
  const { t, L } = useL();
  const f = useFmt();
  return (
    <Card title={t('فعالیت تیم', 'Team activity', 'Activité de l’équipe')}>
      <ul className="flex flex-col gap-3">
        {ACTIVITY.map((a, i) => (
          <li key={i} className="flex gap-2.5 text-sm">
            <Av id={a.who} size={24} />
            <div className="min-w-0 flex-1">
              <span className="text-fg">{L(a.what)}</span>
              <span className="num block text-xs text-fg-2">{a.when < 60 ? t(`${f.num(a.when)} دقیقه پیش`, `${f.num(a.when)} min ago`, `il y a ${f.num(a.when)} min`) : t(`${f.num(Math.round(a.when / 60))} ساعت پیش`, `${f.num(Math.round(a.when / 60))} h ago`, `il y a ${f.num(Math.round(a.when / 60))} h`)}</span>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ------------------------------------------------------------------ widgets */

function Widget({ k, period }: { k: WidgetKey; period: Period }) {
  const { t, L } = useL();
  const f = useFmt();
  const dec2 = useDec2();
  const def = WIDGETS.find((w) => w.key === k)!;
  const m = PERIOD_K[period];
  const periodLabel = period === 'week' ? t('این هفته', 'this week', 'cette semaine') : period === 'month' ? t('این ماه', 'this month', 'ce mois') : t('این فصل', 'this quarter', 'ce trimestre');
  let body: ReactNode = null;
  let span = '';
  switch (k) {
    case 'kpis':
      span = 'md:col-span-2';
      body = (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label={t('ارزش کسب‌شده', 'Earned value', 'Valeur acquise')} value={f.compactMoney(2_850_000 * m)} delta={f.pct(0.042)} good spark={[3, 4, 3.6, 4.4, 4.9, 5.1, 5.6]} hint={periodLabel} />
          <Kpi label={t('SPI میانگین سبد', 'Portfolio SPI', 'SPI portefeuille')} value={dec2(0.95)} delta={dec2(-0.02)} good={false} spark={[0.99, 0.98, 0.97, 0.97, 0.96, 0.95]} />
          <Kpi label={t('پرداخت‌های تأییدشده', 'Payments approved', 'Paiements approuvés')} value={f.compactMoney(1_180_000 * m)} hint={periodLabel} good={null} />
          <Kpi label={t('روز بدون حادثه‌ی منجر به غیبت', 'Days without LTI', 'Jours sans accident')} value={f.num(214)} delta="+7" good />
        </div>
      );
      break;
    case 'scurve':
      span = 'md:col-span-2';
      body = (
        <>
          <Legend className="mb-2" items={[{ label: t('برنامه', 'Planned', 'Prévu'), color: SERIES[0], dashed: true }, { label: t('کسب‌شده', 'Earned', 'Acquis'), color: SERIES[1] }]} />
          <LineChart xs={PORTFOLIO.months} xLabel={(x) => f.month(`${x}-01`)} xTickEvery={2} height={220}
            series={[{ label: t('برنامه', 'Planned', 'Prévu'), values: PORTFOLIO.plan, dashed: true }, { label: t('کسب‌شده', 'Earned', 'Acquis'), values: PORTFOLIO.actual }]}
            yFormat={(v) => f.num(v)} valueFormat={(v) => f.compactMoney(v * 1e6)} marker={{ index: 10, label: t('امروز', 'Today', 'Auj.') }}
            ariaLabel={t('منحنی S تجمعی سبد پروژه‌ها', 'Cumulative portfolio S-curve', 'Courbe en S cumulée')} />
        </>
      );
      break;
    case 'cash': {
      const months = ['2026-09', '2026-10', '2026-11', '2026-12'];
      body = (
        <>
          <Legend className="mb-2" items={[{ label: t('دریافت', 'In', 'Entrées'), color: SERIES[0] }, { label: t('پرداخت', 'Out', 'Sorties'), color: SERIES[1] }]} />
          <BarChart data={months.map((x, i) => ({ x, values: [[6.1, 7.4, 5.2, 8.8][i]!, [5.4, 6.9, 6.3, 7.1][i]!] }))} series={[t('دریافت', 'In', 'Entrées'), t('پرداخت', 'Out', 'Sorties')]} height={170}
            xLabel={(x) => f.month(`${x}-01`)} yFormat={(v) => f.num(v)} valueFormat={(v) => f.compactMoney(v * 1e6)} ariaLabel={t('جریان نقد ماهانه', 'Monthly cash flow', 'Trésorerie mensuelle')} />
        </>
      );
      break;
    }
    case 'hse':
      body = (
        <div className="grid grid-cols-2 gap-3">
          {[
            { l: t('مشاهده‌ی ایمنی', 'Safety observations', 'Observations'), v: Math.round(46 * m), s: [8, 11, 9, 14, 12, 16] },
            { l: t('نزدیک‌به‌حادثه', 'Near misses', 'Presque-accidents'), v: Math.round(3 * m), s: [2, 4, 3, 1, 3, 3] },
            { l: t('NCR باز', 'Open NCRs', 'NC ouvertes'), v: 11, s: [14, 13, 12, 12, 11, 11] },
            { l: t('مجوز کار فعال', 'Active permits', 'Permis actifs'), v: 27, s: [22, 25, 24, 28, 26, 27] },
          ].map((x) => (
            <div key={x.l} className="rounded-lg bg-surface-2 p-3">
              <div className="text-xs text-fg-2">{x.l}</div>
              <div className="flex items-end justify-between"><span className="num text-xl font-semibold text-fg">{f.num(x.v)}</span><span className="text-accent"><Sparkline values={x.s} width={56} height={20} /></span></div>
            </div>
          ))}
        </div>
      );
      break;
    case 'procurement':
      body = <HBars valueFormat={(v) => f.num(v)} rows={[
        { label: t('منتظر تأیید', 'Awaiting approval', 'À approuver'), value: 6, emphasis: true },
        { label: t('سفارش‌شده', 'Ordered', 'Commandé'), value: 38 },
        { label: t('در حمل', 'In transit', 'En transit'), value: 14 },
        { label: t('تأخیر تحویل', 'Late delivery', 'Livraison en retard'), value: 5, emphasis: true },
        { label: t('دریافت‌شده', 'Received', 'Reçu'), value: 61 },
      ]} />;
      break;
    case 'docs':
      body = <HBars valueFormat={(v) => f.num(v)} color={SERIES[1]} rows={[
        { label: t('در بررسی داخلی', 'Internal review', 'Revue interne'), value: 17 },
        { label: t('نزد کارفرما', 'With client', 'Chez le client'), value: 23, emphasis: true },
        { label: t('با نظر برگشته', 'Returned with comments', 'Retour commenté'), value: 8 },
        { label: t('تأییدشده', 'Approved', 'Approuvé'), value: 142 },
      ]} />;
      break;
    default:
      body = null;
  }
  const I = k === 'cash' ? Landmark : k === 'procurement' ? ShoppingCart : k === 'hse' ? ShieldCheck : k === 'docs' ? FileClock : k === 'kpis' ? CheckCheck : LayoutDashboard;
  return (
    <Card className={span} title={<span className="inline-flex items-center gap-1.5"><I className="size-3.5 text-fg-2" />{L(def.title)}</span>} meta={<>{def.module ? L(MODULE_NAMES[def.module]) : periodLabel}{(k === 'scurve' || k === 'cash') && <> · {t('میلیون یورو', '€ million', 'M€')}</>}</>}>
      {body}
    </Card>
  );
}

/* ------------------------------------------------------------------ customise panel */

function CustomisePanel({ order, setOrder, hidden, setHidden, period, setPeriod, industry, setIndustry, onClose }: {
  order: WidgetKey[]; setOrder: (o: WidgetKey[]) => void; hidden: Set<WidgetKey>; setHidden: (h: Set<WidgetKey>) => void;
  period: Period; setPeriod: (p: Period) => void; industry: Industry; setIndustry: (i: Industry) => void; onClose: () => void;
}) {
  const { t, L } = useL();
  const [q, setQ] = useState('');
  const ind = INDUSTRIES.find((i) => i.key === industry)!;
  const unavailable = WIDGETS.filter((w) => !available(w));
  const move = (k: WidgetKey, d: -1 | 1) => {
    const i = order.indexOf(k); const j = i + d;
    if (j < 0 || j >= order.length) return;
    const n = [...order]; [n[i], n[j]] = [n[j]!, n[i]!]; setOrder(n);
  };
  const toggle = (k: WidgetKey) => { const n = new Set(hidden); if (n.has(k)) n.delete(k); else n.add(k); setHidden(n); };
  const applySuggested = () => {
    const sug = ind.suggest.filter((k) => order.includes(k));
    setOrder([...sug, ...order.filter((k) => !sug.includes(k))]);
    setHidden(new Set(order.filter((k) => !sug.includes(k))));
  };
  const list = useMemo(() => order.filter((k) => L(WIDGETS.find((w) => w.key === k)!.title).toLowerCase().includes(q.toLowerCase())), [order, q, L]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
        <Settings2 className="size-4 text-fg-2" />
        <h2 className="flex-1 text-sm font-semibold">{t('شخصی‌سازی صفحه‌ی امروز من', 'Customise My day', 'Personnaliser Ma journée')}</h2>
        <button type="button" onClick={onClose} className="rounded-md p-1.5 hover:bg-surface-2" aria-label={t('بستن', 'Close', 'Fermer')}><X className="size-4" /></button>
      </header>
      <div className="thin-scroll flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        <section>
          <h3 className="mb-2 text-xs font-semibold text-fg-2">{t('دوره‌ی پیش‌فرض', 'Default period', 'Période par défaut')}</h3>
          <Seg label={t('دوره', 'Period', 'Période')} value={period} onChange={setPeriod} items={[
            { v: 'week', l: t('این هفته', 'This week', 'Semaine') }, { v: 'month', l: t('ماه', 'Month', 'Mois') }, { v: 'quarter', l: t('فصل', 'Quarter', 'Trimestre') },
          ]} />
        </section>
        <section className="concept-stripe rounded-lg border border-dashed border-line p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-fg-2">{t('الگوی صنعت', 'Industry template', 'Modèle sectoriel')}</h3>
            <Concept>{t('مفهومی', 'Concept', 'Concept')}</Concept>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {INDUSTRIES.map((i) => (
              <button key={i.key} type="button" aria-pressed={industry === i.key} onClick={() => setIndustry(i.key)}
                className={cn('rounded-full border px-2.5 py-1 text-xs', industry === i.key ? 'border-accent bg-accent-soft text-accent-text' : 'border-line bg-surface text-fg-2 hover:text-fg')}>{L(i.label)}</button>
            ))}
          </div>
          <p className="mt-2 text-xs text-fg-2">{t('پیشنهاد برای این صنعت:', 'Suggested for this industry:', 'Suggéré pour ce secteur :')}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {ind.suggest.map((k) => {
              const w = WIDGETS.find((x) => x.key === k)!;
              const ok = available(w);
              return <Pill key={k} tone={ok ? 'accent' : 'neutral'} className={cn(!ok && 'line-through')}>{L(w.title)}</Pill>;
            })}
          </div>
          <Button size="sm" className="mt-2" onClick={applySuggested}>{t('اعمال پیشنهادها', 'Apply suggestions', 'Appliquer')}</Button>
        </section>
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-fg-2">{t('ویجت‌ها و ترتیب', 'Widgets and order', 'Widgets et ordre')}</h3>
            <span className="text-[11px] text-fg-3">{t('فقط برای شما', 'Only for you', 'Pour vous seulement')}</span>
          </div>
          <label className="relative mb-2 flex items-center">
            <Search className="pointer-events-none absolute start-2 size-3.5 text-fg-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('جست‌وجوی ویجت', 'Find a widget', 'Chercher un widget')} className="h-8 w-full rounded-md border border-line bg-surface ps-7 pe-2 text-sm outline-none focus:border-accent" />
          </label>
          <ul className="flex flex-col gap-1">
            {list.map((k) => {
              const w = WIDGETS.find((x) => x.key === k)!;
              const i = order.indexOf(k);
              return (
                <li key={k} className="flex items-center gap-2 rounded-md border border-line bg-surface px-2 py-1.5">
                  <Switch checked={!hidden.has(k)} onCheckedChange={() => toggle(k)} aria-label={L(w.title)} />
                  <span className="min-w-0 flex-1"><span className={cn('block truncate text-sm', hidden.has(k) ? 'text-fg-2' : 'text-fg')}>{L(w.title)}</span><span className="block truncate text-[11px] text-fg-3">{w.module ? L(MODULE_NAMES[w.module]) : t('عمومی', 'General', 'Général')}</span></span>
                  <Tooltip content={t('بالا', 'Move up', 'Monter')}><button type="button" disabled={i === 0} onClick={() => move(k, -1)} className="rounded p-1 text-fg-2 hover:bg-surface-2 disabled:opacity-30" aria-label={t('بالا', 'Move up', 'Monter')}><ArrowUp className="size-3.5" /></button></Tooltip>
                  <Tooltip content={t('پایین', 'Move down', 'Descendre')}><button type="button" disabled={i === order.length - 1} onClick={() => move(k, 1)} className="rounded p-1 text-fg-2 hover:bg-surface-2 disabled:opacity-30" aria-label={t('پایین', 'Move down', 'Descendre')}><ArrowDown className="size-3.5" /></button></Tooltip>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="rounded-lg bg-surface-2 p-3">
          <h3 className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-fg-2"><Info className="size-3.5" />{t('ویجت‌های ماژول‌های غیرفعال', 'Widgets of inactive modules', 'Widgets des modules inactifs')}</h3>
          <p className="mb-2 text-xs text-fg-2">{t('این ویجت‌ها نمایش داده نمی‌شوند چون شرکت شما این ماژول‌ها را فعال نکرده است. مدیر سامانه می‌تواند آن‌ها را از کاتالوگ اضافه کند.', 'These are not shown because your company has not activated their modules. An administrator can add them from the catalogue.', 'Ils ne sont pas affichés car votre entreprise n’a pas activé ces modules. Un administrateur peut les ajouter.')}</p>
          <ul className="flex flex-col gap-1 text-xs">
            {unavailable.map((w) => <li key={w.key} className="flex items-center justify-between gap-2 text-fg-2"><span>{L(w.title)}</span><span className="text-fg-3">{L(MODULE_NAMES[w.module!])}</span></li>)}
          </ul>
        </section>
      </div>
      <footer className="flex shrink-0 justify-between gap-2 border-t border-line p-3">
        <Button size="sm" variant="ghost" onClick={() => { setOrder(WIDGETS.filter(available).map((w) => w.key)); setHidden(new Set()); }}>{t('بازنشانی', 'Reset', 'Réinitialiser')}</Button>
        <Button size="sm" variant="primary" onClick={onClose}>{t('انجام شد', 'Done', 'Terminé')}</Button>
      </footer>
    </div>
  );
}
