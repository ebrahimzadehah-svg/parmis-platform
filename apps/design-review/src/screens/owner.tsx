/* Owner console — platform overview (design review 2). Task feed first, widgets second (Ramp, Stripe, Plane):
   expiring-action banner, KPI row, "needs attention" feed, company breakdowns, module availability board, system
   health (sample), concept revenue widget (billing not built) and the staff activity log with reasons.
   All data is synthetic (src/data/owner.ts). */
import { useMemo, useState, type ReactNode } from 'react';
import {
  Activity, ArrowRight, Blocks, Building2, Check, CircleCheck, Clock, Database, Eye, Hourglass, ListChecks, Mail, Receipt, RotateCcw,
  Server, ShieldCheck, TriangleAlert, Undo2, Users, Wrench, HardDrive, LogOut, X,
} from 'lucide-react';
import { BarChart, Button, cn, HBars, Legend, LineChart, SERIES, Sparkline, Tooltip } from '@pax/ui';
import { Shell } from '../shell/shell';
import { Card, Concept, Kpi, Page, PageTitle, Pill, Seg } from '../ui/kit';
import { useFmt, useL } from '../lib/i18n';
import { usePrefs } from '../lib/prefs';
import {
  AUDIT, AVAIL_META, daysUntil, HEALTH_TILES, KIND_META, MONTHS, MRR_SAMPLE, NEW_TENANTS, OFFERS, PLAN_META, REGISTRY, SPARK, STAFF_ROLE,
  STATUS_META, TASKS, TENANTS, staff, tenant, type AuditKind, type Availability, type OwnerTask, type PlanTier, type TaskKind, type TenantStatus,
} from '../data/owner';

/* ---------------------------------------------------------------- small local helpers */

export function useAgo() {
  const { t } = useL();
  const { num } = useFmt();
  return (min: number) => {
    if (min < 1) return t('همین الان', 'just now', 'à l’instant');
    if (min < 60) return `${num(min)} ${t('دقیقه پیش', 'min ago', 'min')}`;
    if (min < 60 * 24) return `${num(Math.round(min / 60))} ${t('ساعت پیش', 'h ago', 'h')}`;
    return `${num(Math.round(min / 1440))} ${t('روز پیش', 'd ago', 'j')}`;
  };
}

export function tenantName(id: string, lang: string) {
  const x = tenant(id);
  return lang === 'fa' && x.nameFa ? x.nameFa : x.name;
}

export function StaffAvatar({ id, size = 24 }: { id: string; size?: number }) {
  const s = staff(id);
  const hue = (s.initials.charCodeAt(0) * 41 + s.initials.charCodeAt(1) * 13) % 360;
  return <span title={s.name} className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.4, background: `hsl(${hue} 38% 44%)` }}>{s.initials}</span>;
}

/* environment badge: the console always says where you are (Stripe, Vercel) */
export function EnvBadge({ env, onToggle }: { env: 'staging' | 'production'; onToggle?: () => void }) {
  const { t } = useL();
  const staging = env === 'staging';
  return (
    <Tooltip content={<span className="ltr">{staging ? 'admin.staging.pax-parmis.fr' : 'admin.pax-parmis.fr'}</span>}>
      <button type="button" onClick={onToggle} aria-label={t('محیط', 'Environment', 'Environnement')}
        className={cn('inline-flex h-6 items-center gap-1.5 rounded-md border px-2 align-middle text-[11px] font-semibold uppercase tracking-wide',
          staging ? 'border-warning bg-warning-soft text-warning' : 'border-danger bg-danger-soft text-danger')}>
        <span className={cn('size-1.5 rounded-full', staging ? 'bg-warning' : 'bg-danger')} aria-hidden />
        {staging ? t('آزمایشی (Staging)', 'Staging', 'Préproduction') : t('اصلی (Production)', 'Production', 'Production')}
      </button>
    </Tooltip>
  );
}

const TASK_ICON: Record<TaskKind, typeof Clock> = { trial: Hourglass, provisioning: Wrench, invoice: Receipt, seats: Users, mfa: ShieldCheck, offboarding: LogOut };
const AUDIT_ICON: Record<AuditKind, typeof Clock> = { subscription: Receipt, override: Blocks, flag: Activity, status: ShieldCheck, catalogue: ListChecks, staff: Users, support: Eye };

/* ---------------------------------------------------------------- screen */

export function OwnerScreen() {
  const { t, L, lang } = useL();
  const f = useFmt();
  const { go } = usePrefs();
  const ago = useAgo();
  const [env, setEnv] = useState<'staging' | 'production'>('staging');
  const [range, setRange] = useState<'4' | '12'>('12');
  const [banner, setBanner] = useState(true);

  const customers = TENANTS.filter((x) => x.kind === 'customer' || x.kind === 'trial');
  const active = TENANTS.filter((x) => x.status === 'active' && x.kind === 'customer').length;
  const trialsEnding = TENANTS.filter((x) => x.trialEnds && daysUntil(x.trialEnds) <= 14).length;
  const trialsSoon = TENANTS.filter((x) => x.trialEnds && daysUntil(x.trialEnds) <= 3);
  const seats = TENANTS.filter((x) => x.status === 'active' || x.status === 'trial').reduce((s, x) => s + x.seatsUsed, 0);
  const beta = REGISTRY.filter((m) => m.availability === 'beta').length;
  const sl = (xs: number[]) => (range === '4' ? xs.slice(-4) : xs);

  return (
    <Shell crumbs={[{ label: t('کنسول', 'Console', 'Console') }, { label: t('نمای کلی', 'Overview', 'Vue d’ensemble') }]}>
      <Page>
        <PageTitle
          eyebrow={t('کنسول مالک PAX · فقط کارکنان PAX', 'PAX owner console · PAX staff only', 'Console PAX · personnel PAX uniquement')}
          title={<span className="inline-flex flex-wrap items-center gap-2.5">{t('نمای کلی پلتفرم', 'Platform overview', 'Vue d’ensemble de la plateforme')}<EnvBadge env={env} onToggle={() => setEnv(env === 'staging' ? 'production' : 'staging')} /></span>}
          sub={t('کنسول فقط اشتراک و دسترسی شرکت‌ها را می‌بیند، نه اطلاعات کاری آن‌ها.', 'The console sees subscriptions and access only — never a company’s business data.', 'La console ne voit que les abonnements et accès, jamais les données métier.')}
          actions={<>
            <Seg label={t('بازه', 'Range', 'Période')} value={range} onChange={setRange} items={[{ v: '4', l: t('۴ هفته', '4 weeks', '4 sem.') }, { v: '12', l: t('۱۲ هفته', '12 weeks', '12 sem.') }]} />
            <Button size="sm" variant="secondary" onClick={() => go('companies')}><Building2 className="size-3.5" />{t('همه‌ی شرکت‌ها', 'All companies', 'Toutes les entreprises')}</Button>
            <Button size="sm" variant="primary" onClick={() => go('companies')}>{t('شرکت تازه', 'New company', 'Nouvelle entreprise')}</Button>
          </>}
        />

        {banner && trialsSoon.length > 0 && (
          <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-warning/40 bg-warning-soft px-4 py-2.5 text-sm">
            <Hourglass className="size-4 shrink-0 text-warning" />
            <span className="min-w-0 flex-1 text-fg">
              <b className="font-semibold">{t(`${f.num(trialsSoon.length)} دوره‌ی آزمایشی تا ۳ روز دیگر تمام می‌شود`, `${trialsSoon.length} trials end within 3 days`, `${trialsSoon.length} essais se terminent sous 3 jours`)}</b>
              <span className="text-fg-2"> · {trialsSoon.map((x) => tenantName(x.id, lang)).join('، ')}</span>
            </span>
            <Button size="xs" variant="secondary" onClick={() => go('companies')}>{t('بررسی', 'Review', 'Examiner')}<ArrowRight className="size-3 rtl:-scale-x-100" /></Button>
            <button type="button" onClick={() => setBanner(false)} aria-label={t('بستن', 'Dismiss', 'Fermer')} className="rounded p-1 text-fg-2 hover:bg-surface"><X className="size-3.5" /></button>
          </div>
        )}

        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label={t('شرکت‌های مشتری فعال', 'Active customer companies', 'Entreprises clientes actives')} value={f.num(active)} spark={sl(SPARK.active)} delta={`+${f.num(3)}`} good hint={t('نسبت به ماه پیش', 'vs last month', 'vs mois dernier')} onClick={() => go('companies')} />
          <Kpi label={t('آزمایشی‌های رو به پایان (۱۴ روز)', 'Trials ending in 14 days', 'Essais finissant sous 14 j')} value={f.num(trialsEnding)} spark={sl(SPARK.trialsEnding)} delta={t(`${f.num(trialsSoon.length)} در ۳ روز`, `${trialsSoon.length} within 3 days`, `${trialsSoon.length} sous 3 jours`)} good={false} onClick={() => go('companies')} />
          <Kpi label={t('صندلی‌های در حال استفاده', 'Active seats', 'Licences actives')} value={f.num(seats)} spark={sl(SPARK.seats)} delta={`+${f.pct(0.062)}`} good hint={t('در ۴ هفته', 'in 4 weeks', 'en 4 sem.')} />
          <Kpi label={t('ماژول‌های بتا', 'Modules in beta', 'Modules en bêta')} value={f.num(beta)} spark={sl(SPARK.beta)} delta={t('کارگاه تازه وارد شد', 'Site just joined', 'Chantier vient d’entrer')} good={null} />
        </div>

        <div className="mb-4 grid gap-4 xl:grid-cols-3">
          <TaskFeed className="xl:col-span-2" />
          <Breakdown total={customers.length} />
        </div>

        <div className="mb-4 grid gap-4 xl:grid-cols-3">
          <AvailabilityBoard className="xl:col-span-2" />
          <SystemHealth />
        </div>

        <div className="mb-4 grid gap-4 xl:grid-cols-3">
          <RevenueConcept className="xl:col-span-2" />
          <Card title={t('شرکت‌های تازه در ماه', 'New companies per month', 'Nouvelles entreprises par mois')} meta={t('۶ ماه اخیر · داده‌ی نمونه', 'last 6 months · sample data', '6 derniers mois · exemple')}>
            <BarChart data={NEW_TENANTS.slice(-6)} series={[t('مشتری', 'Customer', 'Client'), t('آزمایشی', 'Trial', 'Essai')]} height={200}
              xLabel={(x) => f.month(x).split(' ')[0] ?? x} yFormat={(v) => f.num(v)} valueFormat={(v) => f.num(v)} ariaLabel={t('شرکت‌های تازه', 'New companies', 'Nouvelles entreprises')} />
            <Legend className="mt-2" items={[{ label: t('مشتری', 'Customer', 'Client'), color: SERIES[0] }, { label: t('آزمایشی', 'Trial', 'Essai'), color: SERIES[1] }]} />
            <p className="mt-3 text-xs text-fg-2">{t('تبدیل آزمایشی به مشتری در ۹۰ روز: ', 'Trial-to-customer conversion, 90 days: ', 'Conversion essai → client, 90 j : ')}<b className="num text-fg">{f.pct(0.41)}</b></p>
          </Card>
        </div>

        <StaffActivity ago={ago} />
        <p className="mt-4 text-center text-xs text-fg-3">{t('همه‌ی شرکت‌ها، افراد و اعداد این صفحه ساختگی است.', 'Every company, person and number on this page is synthetic.', 'Toutes les entreprises, personnes et chiffres de cette page sont fictifs.')} · {L(STAFF_ROLE.owner)}: Mina Farahani</p>
      </Page>
    </Shell>
  );
}

/* ---------------------------------------------------------------- needs attention */

function TaskFeed({ className }: { className?: string }) {
  const { t, lang } = useL();
  const f = useFmt();
  const { go } = usePrefs();
  const [filter, setFilter] = useState<'all' | 'trial' | 'provisioning' | 'billing' | 'other'>('all');
  const [done, setDone] = useState<string[]>([]);
  const [snoozed, setSnoozed] = useState<string[]>([]);
  const [last, setLast] = useState<{ id: string; how: 'done' | 'snooze' } | null>(null);
  const match = (k: OwnerTask) => filter === 'all' || (filter === 'billing' ? k.kind === 'invoice' : filter === 'other' ? ['seats', 'mfa', 'offboarding'].includes(k.kind) : k.kind === filter);
  const open = TASKS.filter((k) => !done.includes(k.id) && !snoozed.includes(k.id));
  const list = open.filter(match).sort((a, b) => a.due - b.due);
  const count = (fn: (k: OwnerTask) => boolean) => open.filter(fn).length;
  const dueChip = (d: number) => d < 0
    ? <Pill tone="danger"><TriangleAlert className="size-3" />{t(`${f.num(-d)} روز عقب`, `${-d} d overdue`, `${-d} j de retard`)}</Pill>
    : d === 0 ? <Pill tone="warning"><Clock className="size-3" />{t('امروز', 'Today', 'Aujourd’hui')}</Pill>
      : <Pill tone={d <= 3 ? 'warning' : 'neutral'}><Clock className="size-3" />{t(`${f.num(d)} روز دیگر`, `in ${d} d`, `dans ${d} j`)}</Pill>;
  const act = (id: string, how: 'done' | 'snooze') => { (how === 'done' ? setDone : setSnoozed)((xs) => [...xs, id]); setLast({ id, how }); };
  const undo = () => { if (!last) return; (last.how === 'done' ? setDone : setSnoozed)((xs) => xs.filter((x) => x !== last.id)); setLast(null); };
  return (
    <Card className={className} flush title={t('نیازمند توجه', 'Needs attention', 'À traiter')} meta={t(`${f.num(open.length)} مورد باز`, `${open.length} open`, `${open.length} ouverts`)}
      actions={done.length > 0 && <span className="inline-flex items-center gap-1 text-xs text-success"><CircleCheck className="size-3.5" />{t(`${f.num(done.length)} انجام شد`, `${done.length} done`, `${done.length} faits`)}</span>}>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-2">
        {([
          ['all', t('همه', 'All', 'Tout'), open.length],
          ['trial', t('آزمایشی', 'Trials', 'Essais'), count((k) => k.kind === 'trial')],
          ['provisioning', t('ساخت', 'Provisioning', 'Création'), count((k) => k.kind === 'provisioning')],
          ['billing', t('صورتحساب', 'Billing', 'Facturation'), count((k) => k.kind === 'invoice')],
          ['other', t('دیگر', 'Other', 'Autre'), count((k) => ['seats', 'mfa', 'offboarding'].includes(k.kind))],
        ] as const).map(([k, l, n]) => (
          <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
            className={cn('inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium', filter === k ? 'border-fg bg-fg text-surface' : 'border-line text-fg-2 hover:border-line-strong hover:text-fg')}>
            {l}<span className="num opacity-70">{f.num(n)}</span>
          </button>
        ))}
        {filter === 'billing' && <Concept className="ms-auto">{t('صورتحساب هنوز ساخته نشده؛ نمونه', 'Billing not built — sample', 'Facturation non développée — exemple')}</Concept>}
      </div>
      {last && (
        <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-4 py-1.5 text-xs text-fg-2">
          <Check className="size-3.5 text-success" />
          {last.how === 'done' ? t('انجام‌شده علامت خورد و در گزارش فعالیت ثبت شد.', 'Marked done and written to the activity log.', 'Marqué fait et inscrit au journal.') : t('تا فردا پنهان شد.', 'Snoozed until tomorrow.', 'Reporté à demain.')}
          <button type="button" onClick={undo} className="ms-auto inline-flex items-center gap-1 font-medium text-accent-text hover:underline"><Undo2 className="size-3.5" />{t('برگرداندن', 'Undo', 'Annuler')}</button>
        </div>
      )}
      <ul className="divide-y divide-line">
        {list.map((k) => {
          const Icon = TASK_ICON[k.kind];
          const x = tenant(k.tenantId);
          return (
            <li key={k.id} className="group flex items-center gap-3 px-4 py-2.5">
              <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', k.due < 0 ? 'bg-danger-soft text-danger' : k.kind === 'invoice' ? 'bg-surface-2 text-fg-2' : 'bg-accent-soft text-accent-text')}><Icon className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <button type="button" onClick={() => go('companies')} className="truncate text-sm font-medium text-fg hover:underline">{tenantName(x.id, lang)}</button>
                  <span className="ltr text-[11px] text-fg-3">{x.slug}</span>
                  {k.concept && <Concept>{t('صورتحساب: طرح مفهومی', 'Billing: concept', 'Facturation : concept')}</Concept>}
                </div>
                <p className="truncate text-xs text-fg-2">{t(k.title.fa, k.title.en, k.title.fr)}</p>
              </div>
              <span className="hidden sm:inline-flex">{dueChip(k.due)}</span>
              <div className="flex shrink-0 items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                <Tooltip content={t('تا فردا پنهان کن', 'Snooze until tomorrow', 'Reporter à demain')}><Button size="icon-xs" variant="ghost" aria-label={t('تعویق', 'Snooze', 'Reporter')} onClick={() => act(k.id, 'snooze')}><Clock className="size-3.5" /></Button></Tooltip>
                <Tooltip content={t('انجام شد', 'Mark done', 'Marquer fait')}><Button size="icon-xs" variant="ghost" aria-label={t('انجام شد', 'Mark done', 'Marquer fait')} onClick={() => act(k.id, 'done')}><Check className="size-3.5" /></Button></Tooltip>
                <Button size="xs" variant="secondary" onClick={() => go('companies')}>{t('باز کردن', 'Open', 'Ouvrir')}</Button>
              </div>
            </li>
          );
        })}
        {list.length === 0 && (
          <li className="flex flex-col items-center gap-1 px-4 py-10 text-center">
            <CircleCheck className="size-6 text-success" />
            <span className="text-sm font-medium text-fg">{t('کاری در این دسته نمانده', 'Nothing left in this group', 'Plus rien dans ce groupe')}</span>
            {(done.length > 0 || snoozed.length > 0) && <button type="button" onClick={() => { setDone([]); setSnoozed([]); setLast(null); }} className="inline-flex items-center gap-1 text-xs text-accent-text hover:underline"><RotateCcw className="size-3" />{t('بازنشانی نمونه', 'Reset sample', 'Réinitialiser')}</button>}
          </li>
        )}
      </ul>
    </Card>
  );
}

/* ---------------------------------------------------------------- breakdowns */

const STATUS_COLOR: Record<TenantStatus, string> = { active: 'var(--success)', trial: 'var(--info)', provisioning: 'var(--warning)', suspended: 'var(--danger)', offboarding: 'var(--fg-3)' };

function Breakdown({ total }: { total: number }) {
  const { t, L } = useL();
  const f = useFmt();
  const [by, setBy] = useState<'plan' | 'offer' | 'kind'>('plan');
  const statuses = (Object.keys(STATUS_META) as TenantStatus[]).map((s) => ({ s, n: TENANTS.filter((x) => x.status === s).length }));
  const all = TENANTS.length;
  const rows = useMemo(() => {
    if (by === 'plan') return (Object.keys(PLAN_META) as PlanTier[]).map((p) => ({ label: L(PLAN_META[p].label), value: TENANTS.filter((x) => x.plan === p).length }));
    if (by === 'kind') return (Object.keys(KIND_META) as (keyof typeof KIND_META)[]).map((k) => ({ label: L(KIND_META[k].label), value: TENANTS.filter((x) => x.kind === k).length }));
    return (Object.keys(OFFERS) as (keyof typeof OFFERS)[]).map((o) => ({ label: OFFERS[o].name.replace('PAX ', ''), value: TENANTS.filter((x) => x.offer === o).length }));
  }, [by, L]);
  const maxRow = Math.max(...rows.map((r) => r.value));
  return (
    <Card title={t('شرکت‌ها', 'Companies', 'Entreprises')} meta={t(`${f.num(all)} شرکت؛ ${f.num(total)} مشتری یا آزمایشی`, `${all} total; ${total} customer or trial`, `${all} au total ; ${total} clients ou essais`)}>
      <div className="mb-1 text-xs font-medium text-fg-2">{t('بر اساس وضعیت', 'By status', 'Par statut')}</div>
      <div className="mb-2 flex h-2.5 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={t('توزیع وضعیت', 'Status distribution', 'Répartition des statuts')}>
        {statuses.map(({ s, n }) => n > 0 && <span key={s} style={{ width: `${(n / all) * 100}%`, background: STATUS_COLOR[s] }} className="h-full border-e border-surface last:border-e-0" />)}
      </div>
      <ul className="mb-4 grid grid-cols-2 gap-x-3 gap-y-1">
        {statuses.map(({ s, n }) => (
          <li key={s} className="flex items-center gap-1.5 text-xs">
            <span className="size-2 rounded-sm" style={{ background: STATUS_COLOR[s] }} aria-hidden />
            <span className="truncate text-fg-2">{L(STATUS_META[s].label)}</span>
            <span className="num ms-auto font-medium text-fg">{f.num(n)}</span>
          </li>
        ))}
      </ul>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-fg-2">{t('توزیع', 'Distribution', 'Répartition')}</span>
        <Seg label={t('گروه‌بندی', 'Group by', 'Grouper par')} value={by} onChange={setBy} items={[{ v: 'plan', l: t('پلن', 'Plan', 'Plan') }, { v: 'offer', l: t('بسته', 'Bundle', 'Offre') }, { v: 'kind', l: t('نوع', 'Kind', 'Type') }]} />
      </div>
      <HBars rows={rows.map((r) => ({ ...r, emphasis: r.value === maxRow }))} valueFormat={(v) => f.num(v)} />
      {by === 'plan' && <p className="mt-3 text-[11px] text-fg-3">{t('پلن‌های سطح خدمت هنوز تصمیم تجاری نشده‌اند؛ نام‌ها نمونه است.', 'Service-level plans are not decided yet; names are samples.', 'Les plans de service ne sont pas encore décidés ; noms d’exemple.')}</p>}
    </Card>
  );
}

/* ---------------------------------------------------------------- module availability board */

const AV_ORDER: Availability[] = ['ga', 'beta', 'coming-soon', 'planned', 'retired'];

function AvailabilityBoard({ className }: { className?: string }) {
  const { t, L } = useL();
  const f = useFmt();
  const [show, setShow] = useState<Availability | 'all'>('all');
  const entitled = (key: string) => key === 'company-core' ? TENANTS.length : key === 'legacy-archive' ? 7 : TENANTS.filter((x) => x.entitlements.some((e) => e.module === key)).length;
  const mods = REGISTRY.filter((m) => show === 'all' || m.availability === show).sort((a, b) => AV_ORDER.indexOf(a.availability) - AV_ORDER.indexOf(b.availability) || entitled(b.key) - entitled(a.key));
  const max = TENANTS.length;
  return (
    <Card className={className} flush title={t('وضعیت ماژول‌ها', 'Module availability', 'Disponibilité des modules')} meta={t('از ثبت ماژول‌ها', 'from the module registry', 'du registre des modules')}
      actions={<Button size="xs" variant="ghost">{t('ثبت ماژول‌ها', 'Module registry', 'Registre')}<ArrowRight className="size-3 rtl:-scale-x-100" /></Button>}>
      <div className="flex flex-wrap gap-1.5 border-b border-line px-4 py-2">
        <button type="button" onClick={() => setShow('all')} aria-pressed={show === 'all'} className={cn('h-6 rounded-full border px-2 text-[11px] font-medium', show === 'all' ? 'border-fg bg-fg text-surface' : 'border-line text-fg-2 hover:text-fg')}>{t('همه', 'All', 'Tout')} <span className="num opacity-70">{f.num(REGISTRY.length)}</span></button>
        {AV_ORDER.map((a) => (
          <button key={a} type="button" onClick={() => setShow(a)} aria-pressed={show === a} className={cn('h-6 rounded-full border px-2 text-[11px] font-medium', show === a ? 'border-fg bg-fg text-surface' : 'border-line text-fg-2 hover:text-fg')}>
            {L(AVAIL_META[a].label)} <span className="num opacity-70">{f.num(REGISTRY.filter((m) => m.availability === a).length)}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-px bg-line sm:grid-cols-2">
        {mods.map((m) => {
          const n = entitled(m.key);
          const meta = AVAIL_META[m.availability];
          const usable = m.availability === 'ga' || m.availability === 'beta' || m.availability === 'retired';
          return (
            <div key={m.key} className="flex items-center gap-3 bg-surface px-4 py-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-2"><Blocks className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-fg">{L(m.name)}</span>
                  {m.version && <span className="ltr num text-[11px] text-fg-3">v{m.version}</span>}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-fg-2">
                  <span className="ltr truncate">{m.family}</span>
                  <span className="text-fg-3">·</span>
                  <span className="num">{usable ? t(`${f.num(n)} شرکت`, `${n} companies`, `${n} entreprises`) : n > 0 ? t(`${f.num(n)} در انتظار انتشار`, `${n} waiting for release`, `${n} en attente`) : t('هنوز به کسی داده نشده', 'Not granted yet', 'Pas encore attribué')}</span>
                </div>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-3"><span className="block h-full rounded-full" style={{ width: `${(n / max) * 100}%`, background: usable ? 'var(--chart-1)' : 'var(--line-strong)' }} /></span>
              </div>
              <Tooltip content={L(meta.hint)}><span><Pill tone={meta.tone}>{L(meta.label)}</Pill></span></Tooltip>
            </div>
          );
        })}
      </div>
      <p className="border-t border-line px-4 py-2 text-[11px] text-fg-3">{t('ماژولی که نرم‌افزارش ساخته نشده نمی‌تواند «منتشرشده» شود؛ حق استفاده‌ی آن تا انتشار بی‌اثر است.', 'A module without software cannot be released; its entitlements wait until release.', 'Un module sans logiciel ne peut pas être publié ; ses droits attendent la publication.')}</p>
    </Card>
  );
}

/* ---------------------------------------------------------------- system health (sample) */

function SystemHealth() {
  const { t, L } = useL();
  const icon: Record<string, ReactNode> = { api: <Server className="size-4" />, db: <Database className="size-4" />, queue: <ListChecks className="size-4" />, backup: <HardDrive className="size-4" /> };
  const warn = HEALTH_TILES.filter((h) => h.state === 'warn').length;
  return (
    <Card title={t('سلامت سامانه', 'System health', 'Santé du système')}
      meta={<span className="inline-flex items-center gap-1">{warn ? <TriangleAlert className="size-3 text-warning" /> : <CircleCheck className="size-3 text-success" />}{warn ? t('یک هشدار', 'one warning', 'une alerte') : t('همه سالم', 'all healthy', 'tout va bien')}</span>}
      actions={<Pill tone="neutral">{t('نمونه', 'sample', 'exemple')}</Pill>}>
      <div className="grid grid-cols-2 gap-2">
        {HEALTH_TILES.map((h) => (
          <div key={h.key} className={cn('flex min-w-0 flex-col gap-1 rounded-lg border p-3', h.state === 'warn' ? 'border-warning/50 bg-warning-soft/40' : 'border-line')}>
            <div className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
              <span className={h.state === 'warn' ? 'text-warning' : 'text-success'}>{icon[h.key]}</span>{L(h.name)}
              <span className="ms-auto text-[10px]">{h.state === 'warn' ? <span className="inline-flex items-center gap-0.5 text-warning"><TriangleAlert className="size-3" />{t('هشدار', 'Warn', 'Alerte')}</span> : <span className="inline-flex items-center gap-0.5 text-success"><Check className="size-3" />OK</span>}</span>
            </div>
            <div className="flex items-end justify-between gap-2">
              <span className="ltr num text-lg font-semibold text-fg">{h.value}</span>
              <span className={h.state === 'warn' ? 'text-warning' : 'text-fg-3'}><Sparkline values={h.spark} width={56} height={18} color="currentColor" /></span>
            </div>
            <span className="line-clamp-2 text-[11px] leading-4 text-fg-2">{L(h.sub)}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-fg-3">{t('ساختگی؛ هنوز به پایش سرور وصل نیست.', 'Synthetic; not connected to server monitoring yet.', 'Fictif ; pas encore relié à la supervision.')}</p>
    </Card>
  );
}

/* ---------------------------------------------------------------- revenue (concept, billing not built) */

function RevenueConcept({ className }: { className?: string }) {
  const { t } = useL();
  const f = useFmt();
  const last = MRR_SAMPLE.actual[MRR_SAMPLE.actual.length - 1]!;
  const prev = MRR_SAMPLE.actual[MRR_SAMPLE.actual.length - 2]!;
  return (
    <Card className={cn('relative', className)} title={<span className="inline-flex items-center gap-2">{t('درآمد ماهانه‌ی تکرارشونده (MRR)', 'Monthly recurring revenue (MRR)', 'Revenu mensuel récurrent (MRR)')}<Concept /></span>}
      meta={t('داده‌ی نمونه؛ صورتحساب ساخته نشده', 'sample data, billing not built', 'données d’exemple, facturation non développée')}>
      <div className="concept-stripe -m-4 mb-0 p-4">
        <div className="mb-3 flex flex-wrap items-end gap-x-6 gap-y-2">
          <div><div className="text-xs text-fg-2">{t('MRR این ماه (نمونه)', 'MRR this month (sample)', 'MRR ce mois (exemple)')}</div><div className="num text-2xl font-semibold text-fg">{f.money(last)}</div></div>
          <div><div className="text-xs text-fg-2">{t('تغییر ماهانه', 'Month over month', 'Variation mensuelle')}</div><div className="num text-sm font-medium text-success">+{f.pct((last - prev) / prev)}</div></div>
          <div><div className="text-xs text-fg-2">{t('ریزش (نمونه)', 'Churn (sample)', 'Attrition (exemple)')}</div><div className="num text-sm font-medium text-fg">{f.pct(0.018)}</div></div>
          <Legend className="ms-auto" items={[{ label: t('واقعی (نمونه)', 'Actual (sample)', 'Réel (exemple)'), color: SERIES[0] }, { label: t('هدف', 'Target', 'Objectif'), color: SERIES[1], dashed: true }]} />
        </div>
        <LineChart xs={MONTHS} series={[{ label: t('واقعی (نمونه)', 'Actual (sample)', 'Réel (exemple)'), values: MRR_SAMPLE.actual }, { label: t('هدف', 'Target', 'Objectif'), values: MRR_SAMPLE.plan, dashed: true }]}
          height={210} xTickEvery={2} xLabel={(x) => f.month(x)} yFormat={(v) => f.compactMoney(v)} valueFormat={(v) => f.money(v)} ariaLabel={t('MRR نمونه', 'Sample MRR', 'MRR d’exemple')} />
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-fg-2"><Mail className="size-3" />{t('قیمت، صورتحساب و Proration در فاز ۸ ساخته می‌شود؛ تا آن زمان این ویجت فقط پیش‌نمایش طراحی است.', 'Pricing, invoicing and proration arrive in Phase 8; until then this widget is a design preview only.', 'Tarifs, facturation et prorata en phase 8 ; d’ici là ce widget n’est qu’un aperçu.')}</p>
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------------- staff activity log */

function StaffActivity({ ago }: { ago: (m: number) => string }) {
  const { t, L, lang } = useL();
  const [kind, setKind] = useState<AuditKind | 'all'>('all');
  const kinds: { k: AuditKind | 'all'; l: string }[] = [
    { k: 'all', l: t('همه', 'All', 'Tout') }, { k: 'subscription', l: t('اشتراک', 'Subscriptions', 'Abonnements') }, { k: 'override', l: t('استثنا', 'Overrides', 'Dérogations') },
    { k: 'flag', l: t('کلید امکان', 'Flags', 'Drapeaux') }, { k: 'catalogue', l: t('کاتالوگ', 'Catalogue', 'Catalogue') }, { k: 'status', l: t('وضعیت', 'Status', 'Statut') },
    { k: 'support', l: t('پشتیبانی', 'Support', 'Support') }, { k: 'staff', l: t('کارکنان', 'Staff', 'Personnel') },
  ];
  const rows = AUDIT.filter((e) => kind === 'all' || e.kind === kind);
  return (
    <Card flush title={t('آخرین کارهای کارکنان', 'Recent staff activity', 'Activité récente du personnel')} meta={t('هر تغییر با دلیل ثبت می‌شود', 'every change is recorded with a reason', 'chaque changement est consigné avec un motif')}
      actions={<Button size="xs" variant="ghost">{t('گزارش کامل', 'Full audit log', 'Journal complet')}<ArrowRight className="size-3 rtl:-scale-x-100" /></Button>}>
      <div className="flex gap-1.5 overflow-x-auto border-b border-line px-4 py-2 thin-scroll">
        {kinds.map((k) => (
          <button key={k.k} type="button" onClick={() => setKind(k.k)} aria-pressed={kind === k.k}
            className={cn('h-6 shrink-0 rounded-full border px-2 text-[11px] font-medium', kind === k.k ? 'border-fg bg-fg text-surface' : 'border-line text-fg-2 hover:text-fg')}>{k.l}</button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-line text-start text-xs text-fg-2">
              <th scope="col" className="px-4 py-2 text-start font-medium">{t('چه کسی', 'Who', 'Qui')}</th>
              <th scope="col" className="px-[var(--cell-px)] py-2 text-start font-medium">{t('چه کرد', 'What', 'Quoi')}</th>
              <th scope="col" className="px-[var(--cell-px)] py-2 text-start font-medium">{t('شرکت', 'Company', 'Entreprise')}</th>
              <th scope="col" className="px-[var(--cell-px)] py-2 text-start font-medium">{t('دلیل', 'Reason', 'Motif')}</th>
              <th scope="col" className="px-4 py-2 text-end font-medium">{t('زمان', 'When', 'Quand')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((e) => {
              const s = staff(e.actor);
              const Icon = AUDIT_ICON[e.kind];
              return (
                <tr key={e.id} className="h-[var(--row-h)] hover:bg-surface-2">
                  <td className="px-4 py-1.5"><span className="flex items-center gap-2"><StaffAvatar id={s.id} size={22} /><span className="min-w-0 leading-tight"><span className="block truncate text-[13px] font-medium text-fg">{s.name}</span><span className="block text-[11px] text-fg-2">{L(STAFF_ROLE[s.role])}</span></span></span></td>
                  <td className="px-[var(--cell-px)] py-1.5"><span className="flex items-center gap-1.5 text-fg"><Icon className="size-3.5 shrink-0 text-fg-3" />{L(e.action)}</span></td>
                  <td className="px-[var(--cell-px)] py-1.5 text-fg-2">{e.tenantId ? tenantName(e.tenantId, lang) : <span className="text-fg-3">{t('کل پلتفرم', 'Platform-wide', 'Toute la plateforme')}</span>}</td>
                  <td className="px-[var(--cell-px)] py-1.5"><span className="ltr line-clamp-1 max-w-72 text-xs italic text-fg-2" title={e.reason}>“{e.reason}”</span></td>
                  <td className="num whitespace-nowrap px-4 py-1.5 text-end text-xs text-fg-2">{ago(e.when)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
