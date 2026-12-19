/* Project workspace (PHASE5_PLAN 5.3; ARCHITECTURE_BLUEPRINT 6): the same modules in the context of one project.
   A project outside the user's scope answers 404 from the API, so a typed address shows "not found" (scenario 7). */
import { useState } from 'react';
import { CalendarDays, Factory, FileSignature, FolderKanban, Plus, UserMinus } from 'lucide-react';
import { Badge, Button, cn, EmptyState, LineChart, Panel, Tabs, TabsContent } from '@pax/ui';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useReady } from '@/lib/session';
import type { Member, Project } from '@/lib/types';
import { Alert, FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { inContractScope, projectPages, visibleModules } from '@/modules/registry';
import { MilestonesPage, milestonesOf } from './schedule/milestones';
import { ResourcesPage } from './schedule/resources';
import { CostPage } from './schedule/cost';
import { ReportPage } from './schedule/report';
import { ChangesPage } from './schedule/changes';
import { LookaheadPage } from './schedule/lookahead';
import { ProposalsPage } from './schedule/proposals';
import { RisksPage } from './schedule/risks';
import { WeightsPage } from './schedule/weights';
import { CashFlowPage } from './schedule/cashflow';
import { ActualsPage } from './schedule/actuals';
import { FormsRegister } from './forms/register';
import { SitePage } from './site/site';
import { WorkFrontsBoard } from './work-fronts/work-fronts';
import { HsePage } from './hse/hse';
import { QualityPage } from './quality/quality';
import { PHASES as CONTRACT_SCOPE, ScheduleWorkspace, type ScheduleData } from './schedule/workspace';
import { Shell, tabLabel } from '@/shell/shell';
import { Loaded, PageHeader, StatusBadge, avatarName } from './common';
import { Avatar } from '@pax/ui';
import { unitIcon, unitTypeName, useUnits } from '@/lib/context';

interface TeamMember { membershipId: string; userId: string; displayName: string | null; title: string | null; validFrom: string; validTo: string | null; active: boolean; memberStatus: string }

export function ProjectPage({ id }: { id: string }) {
  const { t } = useT();
  const route = useRoute();
  const r = useResource((signal) => api<Project>('GET', `/company-core/projects/${id}`, { signal }), [id], ['projects']);
  const { ready, can } = useReady();
  const pages = projectPages(ready.access.modules, ready.access.permissions);
  const formsOn = can('forms.entry.create');
  const opUnits = useUnits();
  const tab = route.query.get('tab') ?? 'overview';
  if (tab === 'schedule' && pages.some((pg) => pg.path === 'schedule')) return <ScheduleRoute id={id} />;
  if (r.error && r.error instanceof ApiError && (r.error.status === 404 || r.error.status === 403)) {
    return <Shell crumbs={[{ label: t.nav.projects, path: '/projects' }]}><div className="py-8"><Alert>{t.project.notFound}</Alert><Button className="mt-3" onClick={() => navigate('/')}>{t.nav.home}</Button></div></Shell>;
  }
  return (
    <Loaded r={r}>{(p) => (
      <Shell crumbs={[{ label: t.nav.projects, path: '/projects' }, { label: `${p.code} — ${p.name}`, path: `/p/${id}` }, ...(tab === 'overview' ? [] : [{ label: tab === 'team' ? t.project.team : tab === 'forms' ? t.forms.tab : tab === 'modules' ? t.nav.modules : tabLabel(t, pages.find((pg) => pg.path === tab)?.labelKey ?? tab) }])]}>
        <PageHeader title={`${p.code} — ${p.name}`} sub={<span className="flex flex-wrap items-center gap-2"><FolderKanban className="size-4" />{t.project.workspace}<StatusBadge status={p.status} />
          {(() => { const u = opUnits.data?.items.find((x) => x.id === p.operationalUnitId); if (!u) return null; const I = unitIcon(u.type); return <a href={`#/u/${u.id}`} className="inline-flex items-center gap-1 hover:underline"><I className="size-3.5" />{u.code} · {u.name}</a>; })()}</span>} />
        <Tabs value={tab} onValueChange={(v) => navigate(`/p/${id}`, { tab: v }, { replace: true })}>
          {/* ADR-086: the project's sections are in the side menu (one menu); the page has no tab bar of its own */}
          <div>
            <TabsContent value="overview"><Overview p={p} /></TabsContent>
            <TabsContent value="team"><Team id={id} /></TabsContent>
            {pages.some((pg) => pg.path === 'milestones') && <TabsContent value="milestones"><MilestonesPage projectId={id} /></TabsContent>}
            {pages.some((pg) => pg.path === 'resources') && <TabsContent value="resources"><ResourcesPage projectId={id} /></TabsContent>}
            {pages.some((pg) => pg.path === 'cost') && <TabsContent value="cost"><CostPage projectId={id} projectCode={p.code} /></TabsContent>}
            {pages.some((pg) => pg.path === 'lookahead') && <TabsContent value="lookahead"><LookaheadPage projectId={id} /></TabsContent>}
            {pages.some((pg) => pg.path === 'progress') && <TabsContent value="progress"><ProposalsPage projectId={id} /></TabsContent>}
            {pages.some((pg) => pg.path === 'changes') && <TabsContent value="changes"><ChangesPage projectId={id} /></TabsContent>}
            {pages.some((pg) => pg.path === 'risks') && <TabsContent value="risks"><RisksPage projectId={id} /></TabsContent>}
            {pages.some((pg) => pg.path === 'weights') && <TabsContent value="weights"><WeightsPage projectId={id} /></TabsContent>}
            {pages.some((pg) => pg.path === 'cashflow') && <TabsContent value="cashflow"><CashFlowPage projectId={id} projectCode={p.code} /></TabsContent>}
            {pages.some((pg) => pg.path === 'actuals') && <TabsContent value="actuals"><ActualsPage projectId={id} projectCode={p.code} /></TabsContent>}
            {pages.some((pg) => pg.path === 'daily') && <TabsContent value="daily"><SitePage projectId={id} /></TabsContent>}
            {pages.some((pg) => pg.path === 'fronts') && <TabsContent value="fronts"><WorkFrontsBoard projectId={id} /></TabsContent>}
            {pages.some((pg) => pg.path === 'hse') && <TabsContent value="hse"><HsePage projectId={id} projectCode={p.code} /></TabsContent>}
            {pages.some((pg) => pg.path === 'quality') && <TabsContent value="quality"><QualityPage kind="projects" id={id} /></TabsContent>}
            {pages.some((pg) => pg.path === 'report') && <TabsContent value="report"><ReportPage projectId={id} project={{ code: p.code, name: p.name }} /></TabsContent>}
            {formsOn && <TabsContent value="forms"><FormsRegister projectId={id} /></TabsContent>}
            <TabsContent value="modules"><ProjectModules id={id} scope={p.contractScope} /></TabsContent>
          </div>
        </Tabs>
      </Shell>
    )}</Loaded>
  );
}

/* Project dashboard: real figures only (project dates, the calculated schedule, the team); nothing for modules the
   company does not have. */
function Overview({ p }: { p: Project }) {
  const { t, fmt } = useT();
  const { ready } = useReady();
  const schedOn = ready.access.modules.includes('project-controls') && ready.access.permissions.includes('project-controls.schedule.view');
  const sched = useResource((signal) => (schedOn ? api<ScheduleData>('GET', `/project-controls/projects/${p.id}/schedule`, { signal, quiet: true }).catch(() => null) : Promise.resolve(null)), [p.id, schedOn], ['schedule']);
  const team = useResource((signal) => api<{ items: { active: boolean }[] }>('GET', `/company-core/projects/${p.id}/members`, { signal, quiet: true }).catch(() => ({ items: [] })), [p.id], ['team']);
  const d = sched.data;
  const acts = d?.activities ?? [];
  const leaves = acts.filter((a) => a.result && !a.result.summary);
  const crit = leaves.filter((a) => a.result!.critical);
  const todayIso = new Date().toISOString().slice(0, 10);
  const upcoming = acts.filter((a) => a.milestone && !a.actualFinish && a.result && a.result.earlyFinish >= todayIso).sort((a, b) => a.result!.earlyFinish.localeCompare(b.result!.earlyFinish)).slice(0, 6);
  const mlist = d?.schedule ? milestonesOf(d) : [];
  const mLate = mlist.filter((x) => x.status === 'late').length;
  const finish = d?.schedule?.finish ?? null;
  const overrun = finish && p.endDate ? Math.round((Date.parse(finish) - Date.parse(p.endDate)) / 86_400_000) : null;
  const start = p.startDate ? Date.parse(p.startDate) : null; const end = p.endDate ? Date.parse(p.endDate) : null;
  const elapsed = start && end && end > start ? Math.min(1, Math.max(0, (Date.now() - start) / (end - start))) : null;
  const kpi = (label: string, value: React.ReactNode, sub?: React.ReactNode, tone?: 'danger' | 'success') => (
    <div className="rounded-[var(--radius-card)] border border-line bg-surface p-3">
      <div className="text-2xs font-medium text-fg-2">{label}</div>
      <div className={cn('num mt-1 text-xl font-semibold', tone === 'danger' && 'text-danger')}>{value}</div>
      {sub && <div className={cn('mt-0.5 text-2xs', tone === 'danger' ? 'text-danger' : tone === 'success' ? 'text-success' : 'text-fg-2')}>{sub}</div>}
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {kpi(t.project.kpiPlanned, fmt.date(p.endDate ?? null), p.startDate ? `${t.projects.startDate}: ${fmt.date(p.startDate)}` : undefined)}
        {schedOn && kpi(t.project.kpiFinish, finish ? fmt.date(finish) : '—', overrun === null ? undefined : overrun > 0 ? fill(t.project.after, { n: fmt.num(overrun) }) : t.project.before, overrun !== null ? (overrun > 0 ? 'danger' : 'success') : undefined)}
        {schedOn && kpi(t.project.kpiCritical, fmt.num(crit.length), undefined, crit.length ? 'danger' : undefined)}
        {schedOn && kpi(t.project.kpiActivities, fmt.num(leaves.length))}
        {schedOn && d?.schedule?.totals && d.schedule.dataDate && kpi(t.project.kpiProgress, `${fmt.pct(d.schedule.totals.actualPct)} / ${fmt.pct(d.schedule.totals.plannedPct)}`, fmt.date(d.schedule.dataDate), d.schedule.totals.actualPct + 1e-9 < d.schedule.totals.plannedPct ? 'danger' : 'success')}
        {schedOn && d?.schedule?.totals && d.schedule.dataDate && kpi(t.project.kpiForecast, fmt.date(d.schedule.totals.forecastFinish), undefined, p.endDate && d.schedule.totals.forecastFinish > p.endDate ? 'danger' : undefined)}
        {schedOn && d?.schedule?.totals?.finishVariance !== null && d?.schedule?.totals?.finishVariance !== undefined && d.currentBaseline && kpi(`${t.schedule.bl.projectVariance} (Rev.${d.currentBaseline.number})`, `${d.schedule.totals.finishVariance > 0 ? '+' : ''}${fill(t.schedule.bl.varianceDays, { n: fmt.num(d.schedule.totals.finishVariance) })}`, `${t.schedule.bl.baselineFinish}: ${fmt.date(d.schedule.totals.baselineFinish ?? null)}`, d.schedule.totals.finishVariance > 0 ? 'danger' : 'success')}
        {schedOn && mlist.length > 0 && kpi(t.milestones.kpiDone, `${fmt.num(mlist.filter((x) => x.a.actualFinish).length)} / ${fmt.num(mlist.length)}`, mLate ? fill(t.milestones.lateN, { n: fmt.num(mLate) }) : t.milestones.noLate, mLate ? 'danger' : 'success')}
        {kpi(t.project.kpiTeam, fmt.num(team.data?.items.filter((m) => m.active).length ?? 0))}
        {elapsed !== null && kpi(t.project.kpiElapsed, fmt.pct(elapsed), <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-3"><span className="block h-full rounded-full bg-accent" style={{ width: `${elapsed * 100}%` }} /></span>)}
      </div>
      {schedOn ? (
        d && !d.schedule ? (
          <Panel><div className="flex flex-wrap items-center gap-3"><CalendarDays className="size-5 text-accent-text" /><span className="flex-1 text-sm">{t.project.noScheduleYet}</span><Button variant="primary" onClick={() => navigate(`/p/${p.id}`, { tab: 'schedule' })}>{t.project.createSchedule}</Button></div></Panel>
        ) : (
          <>
          {d?.schedule?.totals && d.schedule.totals.curve.length > 1 && <SCurve totals={d.schedule.totals} points={d.schedule.progressPoints ?? []} dataDate={d.schedule.dataDate} />}
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title={t.project.milestonesTitle} icon={<CalendarDays className="size-4" />} flush actions={<Button size="sm" variant="link" onClick={() => navigate(`/p/${p.id}`, { tab: 'milestones' })}>{t.milestones.title}</Button>}>
              {upcoming.length === 0 ? <EmptyState title={t.project.noMilestones} /> : (
                <ul className="divide-y divide-line">{upcoming.map((a) => <li key={a.id} className="flex items-center gap-3 px-4 py-2 text-sm"><span className="size-2.5 rotate-45 bg-accent" aria-hidden /><span className="text-xs text-fg-2" dir="ltr">{a.code}</span><span className="min-w-0 flex-1 truncate">{a.name}</span><span className="num text-xs">{fmt.date(a.result!.earlyFinish)}</span></li>)}</ul>
              )}
            </Panel>
            <Panel title={t.project.criticalTitle} icon={<CalendarDays className="size-4" />} flush actions={<Button size="sm" variant="link" onClick={() => navigate(`/p/${p.id}`, { tab: 'schedule' })}>{t.project.openSchedule}</Button>}>
              {crit.length === 0 ? <EmptyState title={t.project.noCritical} /> : (
                <ul className="divide-y divide-line">{crit.slice(0, 8).map((a) => <li key={a.id} className="flex items-center gap-3 px-4 py-2 text-sm"><span className="size-2 rounded-full bg-danger" aria-hidden /><span className="text-xs text-fg-2" dir="ltr">{a.code}</span><span className="min-w-0 flex-1 truncate">{a.name}</span><span className="num text-xs text-fg-2">{fmt.date(a.result!.earlyStart)} → {fmt.date(a.result!.earlyFinish)}</span></li>)}</ul>
              )}
            </Panel>
          </div>
          </>
        )
      ) : (
        <p className="text-xs text-fg-2">{t.project.scheduleOff}</p>
      )}
      <ContractScope p={p} />
      <ProjectUnit p={p} />
    </div>
  );
}

/* Contract scope (PC-5; legacy sc.js): which sections the company is committed to. Changing it hides or shows the
   sections' modules; nothing is deleted. */
/* ADR-043: the operational unit this project builds or changes (a plant, a factory…); the unit outlives the project */
function ProjectUnit({ p }: { p: Project }) {
  const { t, lang } = useT();
  const { can } = useReady();
  const toast = useToast();
  const units = useUnits();
  const [value, setValue] = useState(p.operationalUnitId ?? '');
  const list = units.data?.items ?? [];
  if (!list.length) return null;
  const cur = list.find((u) => u.id === p.operationalUnitId);
  const save = async () => {
    try { await api('PUT', `/company-core/projects/${p.id}/operational-unit`, { body: { operationalUnitId: value || null } }); invalidate('projects', 'units'); toast(t.common.saved); }
    catch (e) { toast(errorText(t, e) || t.errors.generic, 'danger'); }
  };
  return (
    <Panel title={t.ops.unit} icon={<Factory className="size-4" />}>
      {can('company-core.project.manage') ? (
        <div className="flex flex-wrap items-center gap-2">
          <select value={value} onChange={(e) => setValue(e.target.value)} className="h-8 min-w-[260px] rounded-lg border border-line-input bg-surface px-2 text-sm">
            <option value="">{t.ops.noUnit}</option>
            {list.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name} ({unitTypeName(u.type, lang)})</option>)}
          </select>
          <Button size="sm" variant="secondary" disabled={value === (p.operationalUnitId ?? '')} onClick={() => void save()}>{t.common.save}</Button>
        </div>
      ) : <p className="text-sm">{cur ? `${cur.code} — ${cur.name}` : t.ops.noUnit}</p>}
      <p className="mt-2 text-xs text-fg-2">{t.ops.projectUnitHint}</p>
    </Panel>
  );
}

function ContractScope({ p }: { p: Project }) {
  const { t, lang } = useT();
  const { can } = useReady();
  const toast = useToast();
  const sc = t.milestones.scope;
  const scope = p.contractScope ?? [...CONTRACT_SCOPE];
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(scope);
  const label = scope.length === 4 ? sc.all : scope.map((k) => t.milestones.phases[k as 'G']).join(lang === 'fa' ? '، ' : ', ');
  const ok = draft.some((k) => k !== 'G');
  return (
    <>
      <Panel title={sc.title} icon={<FileSignature className="size-4" />} actions={can('company-core.project.manage') && <Button size="sm" variant="secondary" onClick={() => { setDraft(scope); setOpen(true); }}>{sc.change}</Button>}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">{label}</Badge>
          {CONTRACT_SCOPE.map((k) => <span key={k} className={cn('rounded-md border px-2 py-0.5 text-xs', scope.includes(k) ? 'border-line text-fg' : 'border-dashed border-line text-fg-3 line-through')}>{t.milestones.phases[k]}</span>)}
        </div>
      </Panel>
      <FormDialog open={open} onOpenChange={setOpen} title={sc.title} description={sc.sub} submitLabel={t.common.save} canSubmit={ok}
        onSubmit={async () => { await api('PUT', `/company-core/projects/${p.id}/contract-scope`, { body: { scope: draft } }); invalidate('projects'); invalidate('schedule'); toast(sc.saved); }}>
        <div className="grid gap-2 sm:grid-cols-2">
          {CONTRACT_SCOPE.map((k) => (
            <label key={k} className="flex items-start gap-2 rounded-lg border border-line p-3 text-sm">
              <input type="checkbox" className="mt-0.5" checked={draft.includes(k)} onChange={(e) => setDraft((d) => (e.target.checked ? [...d, k] : d.filter((x) => x !== k)))} />
              <span><span className="block font-medium">{t.milestones.phases[k]}</span><span className="text-xs text-fg-2">{t.milestones.phaseHints[k]}</span></span>
            </label>
          ))}
        </div>
        {!ok && <Alert>{sc.needOne}</Alert>}
      </FormDialog>
    </>
  );
}

/* Planned curve from the engine, actual from the recorded data dates (D-07): straight lines between recorded points,
   starting at 0 on the first planned date; the chart says that values between points are interpolated. */
function SCurve({ totals, points, dataDate }: { totals: { curve: { date: string; planned: number }[] }; points: { dataDate: string; actual: number }[]; dataDate: string | null }) {
  const { t, fmt } = useT();
  const xs = totals.curve.map((c) => c.date);
  const pts = [{ dataDate: xs[0]!, actual: 0 }, ...points];
  const actual = xs.map((x) => {
    if (!points.length || x > points[points.length - 1]!.dataDate) return undefined;
    let i = pts.findIndex((p) => p.dataDate >= x); if (i <= 0) return pts[0]!.actual * 100;
    const a = pts[i - 1]!; const b = pts[i]!; const f = (Date.parse(x) - Date.parse(a.dataDate)) / Math.max(1, Date.parse(b.dataDate) - Date.parse(a.dataDate));
    return (a.actual + (b.actual - a.actual) * f) * 100;
  });
  const marker = dataDate ? xs.findIndex((x) => x >= dataDate) : -1;
  return (
    <Panel title={t.project.sCurve} meta={t.project.sCurveSub}>
      {!points.length && <p className="mb-2 text-xs text-fg-2">{t.project.noProgressYet}</p>}
      <LineChart xs={xs} height={240} xTickEvery={Math.max(1, Math.round(xs.length / 8))} yMax={100}
        series={[{ label: t.project.plannedSeries, values: totals.curve.map((c) => c.planned * 100), role: 'planned' }, { label: t.project.actualSeries, values: actual, role: 'actual', area: true }]}
        xLabel={(x) => fmt.date(x)} yFormat={(v) => `${fmt.num(v)}%`} valueFormat={(v) => `${fmt.num(Math.round(v))}%`} ariaLabel={t.project.sCurve}
        marker={marker >= 0 ? { index: marker, label: t.schedule.pg.dataDate } : undefined} />
    </Panel>
  );
}

function Team({ id }: { id: string }) {
  const { t, fmt } = useT();
  const { can } = useReady();
  const toast = useToast();
  const team = useResource((signal) => api<{ items: TeamMember[] }>('GET', `/company-core/projects/${id}/members`, { signal }), [id], ['team']);
  const members = useResource((signal) => (can('company-core.member.view') ? api<{ items: Member[] }>('GET', '/company-core/members', { signal }) : Promise.resolve({ items: [] as Member[] })), [], ['members']);
  const [adding, setAdding] = useState(false);
  const [who, setWho] = useState('');
  const [title, setTitle] = useState('');
  const [ending, setEnding] = useState<TeamMember | null>(null);
  const [why, setWhy] = useState('');
  const manage = can('company-core.project.manage');
  const inTeam = new Set((team.data?.items ?? []).filter((m) => m.active).map((m) => m.membershipId));
  return (
    <>
      <Panel title={t.project.team} meta={t.project.teamSub} flush actions={manage && <Button size="sm" variant="secondary" onClick={() => { setWho(''); setTitle(''); setAdding(true); }}><Plus className="size-3.5" />{t.projects.addMember}</Button>}>
        <Loaded r={team}>{(d) => d.items.filter((m) => m.active).length === 0 ? <EmptyState title={t.project.noTeam} /> : (
          <ul className="divide-y divide-line">
            {d.items.filter((m) => m.active).map((m) => (
              <li key={m.membershipId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Avatar name={avatarName(m.displayName)} seed={m.userId} size={22} />
                <span className="min-w-0 flex-1"><span className="block font-medium">{m.displayName ?? t.common.unknownPerson}</span>{m.title && <span className="text-xs text-fg-2">{m.title}</span>}</span>
                <span className="text-xs text-fg-2">{t.project.since} {fmt.date(m.validFrom)}</span>
                {m.memberStatus !== 'active' && <Badge>{(t.status as Record<string, string>)[m.memberStatus] ?? m.memberStatus}</Badge>}
                {manage && <Button size="icon-sm" variant="ghost" aria-label={t.project.remove} onClick={() => { setWhy(''); setEnding(m); }}><UserMinus className="size-4" /></Button>}
              </li>
            ))}
          </ul>
        )}</Loaded>
      </Panel>
      <FormDialog open={adding} onOpenChange={setAdding} title={t.projects.addMember} description={t.project.addSub} submitLabel={t.projects.addMember} canSubmit={Boolean(who)}
        onSubmit={async () => { await api('POST', `/company-core/projects/${id}/members`, { body: { membershipId: who, title: title.trim() || null } }); invalidate('team'); toast(t.common.saved); }}>
        <SelectField label={t.projects.member} value={who} onChange={setWho} options={[{ value: '', label: '—' }, ...(members.data?.items ?? []).filter((m) => m.status === 'active' && !inTeam.has(m.id)).map((m) => ({ value: m.id, label: m.displayName ?? m.email ?? m.id }))]} />
        <TextField label={t.projects.projectTitle} value={title} onChange={setTitle} optional maxLength={120} />
      </FormDialog>
      <FormDialog open={ending !== null} onOpenChange={(o) => { if (!o) setEnding(null); }} title={t.project.remove} description={t.project.removeSub} submitLabel={t.project.remove} canSubmit={why.trim().length >= 3}
        onSubmit={async () => { await api('POST', `/company-core/projects/${id}/members/${ending!.membershipId}/end`, { body: { reason: why.trim() } }); invalidate('team'); toast(t.common.saved); }}>
        <TextField label={t.members.reason} value={why} onChange={setWhy} hint={t.members.reasonHint} />
      </FormDialog>
    </>
  );
}

function ProjectModules({ id, scope }: { id: string; scope?: string[] }) {
  const { t } = useT();
  const { ready } = useReady();
  const mods = visibleModules(ready.access.modules, ready.access.permissions).filter((m) => m.scope !== 'company' && inContractScope(m.key, scope));
  return (
    <Panel title={t.nav.modules}>
      {mods.length === 0 ? <p className="text-sm text-fg-2">{t.modulePage.noneInProject}</p> : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {mods.map((m) => (
            <button key={m.key} type="button" onClick={() => { const pg = m.pages.find((x) => x.scope === 'project'); if (pg) navigate(`/p/${id}`, { tab: pg.path }); else navigate(`/m/${m.key}`, { project: id }); }} className="flex items-center gap-3 rounded-lg border border-line p-3 text-start text-sm hover:border-line-strong">
              <m.icon className="size-5 text-accent-text" /><span className="font-medium">{(t.moduleNames as Record<string, string>)[m.key] ?? m.key}</span>
            </button>
          ))}
        </div>
      )}
    </Panel>
  );
}

/* Schedule workspace: full width (specialist workspace template, docs/design/SPECIALIST_WORKSPACE_PATTERNS.md) */
function ScheduleRoute({ id }: { id: string }) {
  const { t } = useT();
  const p = useResource((signal) => api<Project>('GET', `/company-core/projects/${id}`, { signal }), [id], ['projects']);
  const r = useResource((signal) => api<ScheduleData>('GET', `/project-controls/projects/${id}/schedule`, { signal }), [id], ['schedule']);
  const crumbs = [{ label: t.nav.projects, path: '/projects' }, { label: p.data ? `${p.data.code} — ${p.data.name}` : '…', path: `/p/${id}` }, { label: t.schedule.title }];
  if (r.error instanceof ApiError && (r.error.status === 404 || r.error.status === 403)) {
    return <Shell crumbs={crumbs}><div className="py-8"><Alert tone="info">{t.schedule.noAccess}</Alert><Button className="mt-3" onClick={() => navigate(`/p/${id}`)}>{t.shell.projectDashboard}</Button></div></Shell>;
  }
  return (
    <Shell full crumbs={crumbs}>
      <Loaded r={r}>{(d) => <ScheduleWorkspace key={`${id}:${d.schedule?.version ?? 0}`} projectId={id} data={d} project={{ code: p.data?.code ?? 'PROJECT', name: p.data?.name ?? '' }} />}</Loaded>
    </Shell>
  );
}
