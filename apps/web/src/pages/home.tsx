/* My day (design B, ADR-033; docs/design/COMPANY_WORKSPACE_UX.md): a task feed first (what waits for me, with due
   state), my requests, the projects I can see with their real schedule figures, then notifications, set-up steps and
   modules. Only real data: nothing is shown for a module the company does not have, and no figure is invented. */
import { ArrowUpRight, Bell, CalendarRange, CheckCheck, CheckCircle2, Circle, Clock, FilePlus2, FolderKanban, Hourglass, LayoutGrid, Plus, TriangleAlert, ListChecks } from 'lucide-react';
import { Button, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import type { InboxItem, LegalEntity, Member, MyRequest, Notification, Project } from '@/lib/types';
import { useCounts } from '@/shell/counts';
import { Shell } from '@/shell/shell';
import { TaskRows, useMyTasks } from './workflow/procedure';
import { Loaded, StatusBadge, useNotificationText, useWorkflowNames } from './common';
import { visibleModules } from '@/modules/registry';

const DAY = 86_400_000;
const daysTo = (iso: string | null) => (iso ? Math.ceil((Date.parse(iso) - Date.now()) / DAY) : null);

export function Card({ title, icon, actions, children, flush, className }: { title: string; icon?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={cn('flex min-w-0 flex-col rounded-[var(--radius-card)] border border-line bg-surface', className)}>
      <header className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-2">
        <h2 className="flex min-w-0 items-center gap-2 truncate text-sm font-semibold [&_svg]:size-4 [&_svg]:text-fg-2">{icon}{title}</h2>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </header>
      <div className={cn(flush ? '' : 'p-4', 'min-h-0 flex-1')}>{children}</div>
    </section>
  );
}

export function HomePage() {
  const { t, fmt } = useT();
  const { ready, can } = useReady();
  const counts = useCounts();
  const inbox = useResource((signal) => api<{ items: InboxItem[] }>('GET', '/workflow/inbox', { signal }), [], ['inbox']);
  const mine = useResource((signal) => api<{ items: MyRequest[] }>('GET', '/workflow/requests', { signal }), [], ['inbox', 'my-requests']);
  const projects = useResource((signal) => (can('company-core.project.view') ? api<{ items: Project[] }>('GET', '/company-core/projects', { signal }) : Promise.resolve({ items: [] as Project[] })), [], ['projects']);
  const overdue = (inbox.data?.items ?? []).filter((i) => (daysTo(i.due) ?? 1) < 0).length;
  const today = new Date();
  return (
    <Shell crumbs={[{ label: t.home.today }]}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-fg-2"><CalendarRange className="size-3.5" />{fmt.date(today)}</div>
          <h1 className="text-[length:var(--h1)] font-semibold tracking-tight">{fill(t.home.greeting, { name: ready.user.displayName })}</h1>
          <p className="mt-1 text-sm text-fg-2">{counts.inbox ? fill(t.home.summary, { n: fmt.num(counts.inbox), o: fmt.num(overdue) }) : t.home.summaryNone}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('workflow.general.submit') && <Button size="sm" variant="secondary" onClick={() => navigate('/inbox', { new: '1' })}><FilePlus2 className="size-3.5" />{t.inbox.newRequest}</Button>}
          {can('company-core.project.create') && <Button size="sm" variant="primary" onClick={() => navigate('/projects', { new: '1' })}><Plus className="size-3.5" />{t.home.newProject}</Button>}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <MyTasksCard />
          <Card title={t.home.openApprovals} icon={<CheckCheck />} flush actions={<Button variant="link" size="sm" onClick={() => navigate('/inbox')}>{t.common.viewAll}</Button>}>
            <Loaded r={inbox}>{(d) => d.items.length === 0 ? <EmptyLine icon={<CheckCircle2 />} text={t.home.inboxEmpty} /> : <WaitingList items={d.items} />}</Loaded>
          </Card>
          <Projects data={projects.data?.items} loading={projects.loading} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t.home.myRequests} icon={<Hourglass />} flush actions={<Button variant="link" size="sm" onClick={() => navigate('/inbox', { tab: 'mine' })}>{t.common.viewAll}</Button>}>
            <Loaded r={mine}>{(d) => {
              const open = d.items.filter((r) => r.status === 'in_progress' || r.status === 'returned');
              return open.length === 0 ? <EmptyLine icon={<CheckCircle2 />} text={t.home.noRequests} /> : (
                <ul className="divide-y divide-line">{open.slice(0, 5).map((r) => (
                  <li key={r.id}><button type="button" onClick={() => navigate(`/requests/${r.id}`)} className="flex w-full items-center gap-2 px-4 py-2.5 text-start text-sm hover:bg-surface-2">
                    <span className="min-w-0 flex-1 truncate">{r.title}</span><StatusBadge status={r.status} />
                  </button></li>))}</ul>
              );
            }}</Loaded>
          </Card>
          <Notes />
          <Setup />
          <Modules />
        </div>
      </div>
    </Shell>
  );
}

function EmptyLine({ icon, text }: { icon: React.ReactNode; text: string }) {
  return <p className="flex items-center gap-2 px-4 py-5 text-sm text-fg-2 [&_svg]:size-4 [&_svg]:text-success">{icon}{text}</p>;
}

function DueState({ due }: { due: string | null }) {
  const { t, fmt } = useT();
  const d = daysTo(due);
  if (d === null) return <span className="text-xs text-fg-3">{t.home.noDue}</span>;
  if (d < 0) return <span className="inline-flex h-5 items-center gap-1 rounded-full bg-danger-soft px-2 text-2xs font-medium text-danger"><TriangleAlert className="size-3" />{fill(t.home.overdue, { n: fmt.num(-d) })}</span>;
  if (d === 0) return <span className="inline-flex h-5 items-center gap-1 rounded-full bg-warning-soft px-2 text-2xs font-medium text-warning"><Clock className="size-3" />{t.home.dueToday}</span>;
  return <span className="inline-flex h-5 items-center gap-1 rounded-full bg-neutral-soft px-2 text-2xs font-medium text-fg-2"><Clock className="size-3" />{fill(t.home.dueIn, { n: fmt.num(d) })}</span>;
}

function WaitingList({ items }: { items: InboxItem[] }) {
  const { t } = useT();
  const names = useWorkflowNames();
  const sorted = [...items].sort((a, b) => (Date.parse(a.due ?? '9999-12-31') - Date.parse(b.due ?? '9999-12-31')));
  return (
    <ul className="divide-y divide-line">
      {sorted.slice(0, 8).map((i) => (
        <li key={`${i.requestId}:${i.stage}`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent-text"><CheckCheck className="size-4" /></span>
          <button type="button" onClick={() => navigate(`/requests/${i.requestId}`)} className="min-w-0 flex-1 text-start">
            <span className="block truncate font-medium">{i.title}</span>
            <span className="block truncate text-xs text-fg-2">{names.type(i.requestType)} · {names.stage(i.requestType, i.stage, i.stage)}{i.onBehalfOf ? ` · ${fill(t.inbox.onBehalfOf, { name: i.onBehalfOf })}` : ''}</span>
          </button>
          <DueState due={i.due} />
          <Button size="sm" variant="secondary" onClick={() => navigate(`/requests/${i.requestId}`)}>{t.home.open}</Button>
        </li>
      ))}
    </ul>
  );
}

/* Projects with their real schedule (only when the company has project controls and the user may see schedules) */
function Projects({ data, loading }: { data: Project[] | undefined; loading: boolean }) {
  const { t } = useT();
  const { can } = useReady();
  if (!can('company-core.project.view')) return null;
  const items = data ?? [];
  return (
    <Card title={t.home.projectsTitle} icon={<FolderKanban />} actions={<Button variant="link" size="sm" onClick={() => navigate('/projects')}>{t.home.allProjects}</Button>}>
      {loading && !data ? <p className="text-sm text-fg-2">…</p> : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent-text"><FolderKanban className="size-5" /></span>
          <p className="text-sm font-semibold">{t.home.noProjects}</p><p className="text-sm text-fg-2">{t.home.noProjectsHint}</p>
          {can('company-core.project.create') && <Button size="sm" variant="primary" onClick={() => navigate('/projects', { new: '1' })}><Plus className="size-3.5" />{t.home.newProject}</Button>}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">{items.slice(0, 6).map((p) => <ProjectCard key={p.id} p={p} />)}</div>
      )}
    </Card>
  );
}

interface ScheduleSummary { schedule: null | { finish: string | null; version: number }; activities: { result: { critical: boolean; summary: boolean } | null }[] }

function ProjectCard({ p }: { p: Project }) {
  const { t, fmt } = useT();
  const { ready } = useReady();
  const schedOn = ready.access.modules.includes('project-controls') && ready.access.permissions.includes('project-controls.schedule.view');
  const s = useResource((signal) => (schedOn ? api<ScheduleSummary>('GET', `/project-controls/projects/${p.id}/schedule`, { signal, quiet: true }).catch(() => null) : Promise.resolve(null)), [p.id, schedOn], ['schedule']);
  const start = p.startDate ? Date.parse(p.startDate) : null; const end = p.endDate ? Date.parse(p.endDate) : null;
  const elapsed = start && end && end > start ? Math.min(1, Math.max(0, (Date.now() - start) / (end - start))) : null;
  const crit = s.data?.activities.filter((a) => a.result?.critical && !a.result.summary).length ?? 0;
  const late = s.data?.schedule?.finish && p.endDate ? s.data.schedule.finish > p.endDate : false;
  return (
    <button type="button" onClick={() => navigate(`/p/${p.id}`)} className="group flex min-w-0 flex-col gap-2 rounded-lg border border-line p-3 text-start transition-colors hover:border-line-strong hover:bg-surface-2/50">
      <div className="flex items-center gap-2"><span className="text-xs text-fg-2" dir="ltr">{p.code}</span><StatusBadge status={p.status} /><ArrowUpRight className="ms-auto size-3.5 text-fg-3 group-hover:text-fg-2 flip-rtl" /></div>
      <span className="truncate text-sm font-semibold">{p.name}</span>
      {elapsed !== null && (
        <div>
          <div className="mb-1 flex justify-between text-2xs text-fg-2"><span>{t.home.timeline}</span><span className="num">{fmt.pct(elapsed)}</span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-accent" style={{ width: `${elapsed * 100}%` }} /></div>
        </div>
      )}
      {schedOn && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg-2">
          {s.data?.schedule?.finish ? <>
            <span className="inline-flex items-center gap-1"><CalendarRange className="size-3" />{t.home.finish}: <span className={cn('num font-medium', late ? 'text-danger' : 'text-fg')}>{fmt.date(s.data.schedule.finish)}</span></span>
            {crit > 0 && <span className="inline-flex items-center gap-1 text-danger"><TriangleAlert className="size-3" />{fill(t.home.critical, { n: fmt.num(crit) })}</span>}
          </> : <span>{t.home.noSchedule}</span>}
        </div>
      )}
    </button>
  );
}

function Notes() {
  const { t, fmt } = useT();
  const text = useNotificationText();
  const notes = useResource((signal) => api<{ items: Notification[]; unread: number }>('GET', '/notification/items', { signal }), [], ['notifications']);
  return (
    <Card title={t.home.recent} icon={<Bell />} flush actions={<Button variant="link" size="sm" onClick={() => navigate('/notifications')}>{t.common.viewAll}</Button>}>
      <Loaded r={notes}>{(d) => d.items.length === 0 ? <EmptyLine icon={<CheckCircle2 />} text={t.home.noNotifications} /> : (
        <ul className="divide-y divide-line">{d.items.slice(0, 5).map((n) => (
          <li key={n.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
            <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-accent')} aria-hidden />
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{text(n).title}</span>{text(n).body && <span className="block truncate text-xs text-fg-2">{text(n).body}</span>}</span>
            <span className="shrink-0 text-2xs text-fg-2">{fmt.ago(n.createdAt)}</span>
          </li>))}</ul>
      )}</Loaded>
    </Card>
  );
}

function Setup() {
  const { t } = useT();
  const { ready, can } = useReady();
  const projects = useResource((signal) => (can('company-core.project.view') ? api<{ items: Project[] }>('GET', '/company-core/projects', { signal }) : Promise.resolve({ items: [] as Project[] })), [], ['projects']);
  const members = useResource((signal) => (can('company-core.member.view') ? api<{ items: Member[] }>('GET', '/company-core/members', { signal }) : Promise.resolve({ items: [] as Member[] })), [], ['members']);
  const entities = useResource((signal) => (can('company-core.legal-entity.view') ? api<{ items: LegalEntity[] }>('GET', '/company-core/legal-entities', { signal }) : Promise.resolve({ items: [] as LegalEntity[] })), [], ['structure']);
  if (!can('company-core.role.assign')) return null;
  const steps = [
    { done: ready.user.mfaEnabled, label: t.home.setupMfa, go: () => navigate('/account', { tab: 'security' }) },
    { done: (entities.data?.items.length ?? 0) > 0, label: t.home.setupStructure, go: () => navigate('/structure') },
    { done: (projects.data?.items.length ?? 0) > 0, label: t.home.setupProject, go: () => navigate('/projects') },
    { done: (members.data?.items.length ?? 0) > 1, label: t.home.setupInvite, go: () => navigate('/members') },
  ];
  if (steps.every((s) => s.done)) return null;
  const n = steps.filter((s) => s.done).length;
  return (
    <Card title={t.home.setupTitle} actions={<span className="num text-xs text-fg-2">{n}/{steps.length}</span>}>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-accent" style={{ width: `${(n / steps.length) * 100}%` }} /></div>
      <ul className="flex flex-col gap-1">{steps.map((s) => (
        <li key={s.label}><button type="button" onClick={s.go} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-start text-sm hover:bg-surface-2">
          {s.done ? <CheckCircle2 className="size-4 text-success" /> : <Circle className="size-4 text-fg-3" />}
          <span className={s.done ? 'text-fg-2 line-through' : 'text-fg'}>{s.label}</span>
        </button></li>))}</ul>
    </Card>
  );
}

function Modules() {
  const { t } = useT();
  const { ready } = useReady();
  const modules = visibleModules(ready.access.modules, ready.access.permissions);
  return (
    <Card title={t.home.modulesTitle} icon={<LayoutGrid />}>
      {modules.length === 0 ? <p className="text-sm text-fg-2">{t.home.modulesNote}</p> : (
        <div className="grid grid-cols-2 gap-2">{modules.map((m) => (
          <button key={m.key} type="button" onClick={() => navigate(`/m/${m.key}`)} className="flex items-center gap-2 rounded-md border border-line px-2 py-2 text-start text-sm hover:border-line-strong">
            <m.icon className="size-4 shrink-0 text-accent-text" /><span className="truncate">{(t.moduleNames as Record<string, string>)[m.key] ?? m.key}</span>
          </button>
        ))}</div>
      )}
    </Card>
  );
}

/* ADR-047: procedure stages waiting for me (shown only when there are some) */
function MyTasksCard() {
  const { t } = useT();
  const r = useMyTasks();
  if (!r.data?.items.length) return null;
  return (
    <Card title={t.proc.myTasks} icon={<ListChecks />} flush actions={<Button variant="link" size="sm" onClick={() => navigate('/tasks')}>{t.common.viewAll}</Button>}>
      <TaskRows items={r.data.items} now={r.data.now} limit={6} />
    </Card>
  );
}
