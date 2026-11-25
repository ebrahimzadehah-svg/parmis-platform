import { CircleCheck, Clock, FileText, HardHat, Undo2, Users, Truck, CloudSun } from 'lucide-react';
import { PEOPLE, projectById, type Project } from '@/data/core';
import { APPROVALS, DAILY_REPORTS, PROJECT_DOCS, PROJECT_TEAM } from '@/data/work';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { cn } from '@/lib/cn';
import { daysBetween } from '@/lib/format';
import { Avatar, Badge, Code, Progress } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { useShell } from '@/components/shell/context';
import { ProjectDot } from '@/components/shell/common';
import { HealthBadge, IndexValue, ModuleIcon } from './meta';
import { Panel } from './panel';

/* Project workspace pieces (data for P-101; other projects reuse its schedule and lists as placeholders). */

export function useCurrentProject(): Project {
  const { projectId } = useShell();
  return projectById(projectId ?? 'p101');
}

export function ProjectMetaRow({ p }: { p: Project }) {
  const { t, l, fmt } = useT();
  const items: Array<[string, React.ReactNode]> = [
    [t.project.code, <Code>{p.code}</Code>],
    [t.project.client, l(p.client)],
    [t.project.manager, <span className="inline-flex items-center gap-1.5"><Avatar name={l(PEOPLE[p.manager].name)} seed={p.manager} size={18} />{l(PEOPLE[p.manager].name)}</span>],
    [t.project.start, <span className="num">{fmt.date(p.start)}</span>],
    [t.project.finish, <span className="num">{fmt.date(p.finish)}</span>],
    [t.project.location, l(p.location)],
  ];
  return (
    <dl className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="flex items-center gap-1.5">
          <dt className="text-fg-2">{k}</dt>
          <dd className="text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ProjectTitle({ p, size = 'lg' }: { p: Project; size?: 'md' | 'lg' }) {
  const { t, l, fmt } = useT();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <ProjectDot colour={p.colour} className="size-3" />
      <h1 className={cn('font-semibold tracking-[-0.01em]', size === 'lg' ? 'text-xl' : 'text-base')}>{l(p.name)}</h1>
      <HealthBadge health={p.health} t={t} />
      <span className="flex items-center gap-2 whitespace-nowrap text-sm text-fg-2">
        <Progress value={p.progress} marker={p.planned} className="w-28" tone={p.progress + 2 < p.planned ? 'warning' : 'accent'} />
        <span className="num text-fg">{fmt.pct(p.progress, 1)}</span>
        <span className="num">/ {t.dashboard.kpi.vsPlan(fmt.pct(p.planned, 1))}</span>
      </span>
    </div>
  );
}

export function ProjectMetrics({ p }: { p: Project }) {
  const { t, fmt } = useT();
  const { option } = usePrefs();
  const left = daysBetween('2026-11-26', p.finish);
  const cells: Array<[string, React.ReactNode, React.ReactNode?]> = [
    [t.project.progress, fmt.pct(p.progress, 1), <span className="text-warning">{t.dashboard.kpi.vsPlan(fmt.pct(p.planned, 1))}</span>],
    [t.dashboard.col.spi, <IndexValue v={p.spi} fmt2={fmt.dec2} className="text-xl" />],
    [t.dashboard.col.cpi, <IndexValue v={p.cpi} fmt2={fmt.dec2} className="text-xl" />],
    [t.project.contractValue, <>{fmt.compact(p.contractValue)} <span className="text-xs font-normal text-fg-2">{fmt.cur('IRR')}</span></>],
    [t.project.openApprovals, fmt.num(p.openApprovals)],
    [t.project.daysLeft, fmt.num(left), <span className="text-fg-2">{fmt.date(p.finish)}</span>],
  ];
  return (
    <div className={cn('grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6', option === 'B' ? 'divide-line overflow-hidden rounded-md border border-line bg-surface xl:divide-x rtl:xl:divide-x-reverse' : 'gap-3')}>
      {cells.map(([k, v, sub]) => (
        <div key={k} className={cn('min-w-0 px-3 py-2.5', option !== 'B' && 'rounded-lg border border-line bg-surface', option === 'C' && 'rounded-md')}>
          <p className="truncate text-xs text-fg-2">{k}</p>
          <p className="num mt-0.5 truncate text-xl font-semibold tracking-[-0.01em]">{v}</p>
          {sub && <p className="mt-0.5 truncate text-xs">{sub}</p>}
        </div>
      ))}
    </div>
  );
}

export function DailyReports({ limit = 4 }: { limit?: number }) {
  const { t, l, fmt } = useT();
  const st = {
    approved: <Badge tone="success" icon={<CircleCheck strokeWidth={2} />}>{t.status.approved}</Badge>,
    pending: <Badge tone="info" icon={<Clock strokeWidth={2} />}>{t.status.pending}</Badge>,
    returned: <Badge tone="warning" icon={<Undo2 strokeWidth={2} />}>{t.status.returned}</Badge>,
  };
  return (
    <Panel title={t.project.dailyReports} meta={fmt.num(DAILY_REPORTS.length)} flush icon={<ModuleIcon id="site" />}>
      <ul className="divide-y divide-line">
        {DAILY_REPORTS.slice(0, limit).map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-3 py-2">
            <div className="w-12 shrink-0 text-center">
              <p className="num text-base font-semibold leading-5">{fmt.day(r.date)}</p>
              <p className="text-2xs text-fg-2">{fmt.month(r.date)}</p>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{l(r.note)}</p>
              <p className="flex items-center gap-3 text-xs text-fg-2">
                <Code>{r.id}</Code>
                <span className="inline-flex items-center gap-1"><Users className="size-3" />{fmt.num(r.manpower)}</span>
                <span className="inline-flex items-center gap-1"><Truck className="size-3" />{fmt.num(r.equipment)}</span>
                <span className="hidden items-center gap-1 truncate md:inline-flex"><CloudSun className="size-3" />{l(r.weather)}</span>
              </p>
            </div>
            {st[r.status]}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function ProjectApprovals({ p }: { p: Project }) {
  const { t, l, fmt } = useT();
  const { go } = usePrefs();
  const items = APPROVALS.filter((a) => a.projectId === p.id || p.id !== 'p101').slice(0, 4);
  return (
    <Panel title={t.project.openApprovals} meta={fmt.num(p.openApprovals)} flush>
      <ul className="divide-y divide-line">
        {items.map((a) => (
          <li key={a.id} className="flex items-center gap-2.5 px-3 py-2">
            <ModuleIcon id={a.module} className="text-fg-2" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{l(a.title)}</p>
              <p className="text-xs text-fg-2"><Code>{a.number}</Code> · {l(a.step)}</p>
            </div>
            <Button size="xs" variant="secondary" onClick={() => go(a.target)}>{t.common.review}</Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function TeamList() {
  const { t, l } = useT();
  return (
    <Panel title={t.project.team} meta={PROJECT_TEAM.length} flush>
      <ul className="py-1">
        {PROJECT_TEAM.map((m) => (
          <li key={m.id} className="flex h-row items-center gap-2 px-3 text-sm">
            <Avatar name={l(PEOPLE[m.id].name)} seed={m.id} size={22} />
            <span className="truncate">{l(PEOPLE[m.id].name)}</span>
            <span className="ms-auto truncate text-xs text-fg-2">{l(m.role)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function DocumentsList() {
  const { t, l, fmt } = useT();
  const st = { approved: ['success', t.status.approved], review: ['info', t.status.review], issued: ['neutral', t.status.issued] } as const;
  return (
    <Panel title={t.project.documents} meta={fmt.num(PROJECT_DOCS.length)} flush icon={<ModuleIcon id="engineering" />}>
      <ul className="divide-y divide-line">
        {PROJECT_DOCS.map((d) => (
          <li key={d.id} className="flex h-row items-center gap-2 px-3 text-sm">
            <FileText className="size-4 shrink-0 text-fg-2" />
            <span className="min-w-0 flex-1 truncate">{l(d.name)}</span>
            <Code className="hidden text-xs text-fg-2 lg:inline">{d.id}</Code>
            <span className="text-xs text-fg-2">{t.project.rev} <Code>{d.rev}</Code></span>
            <Badge tone={st[d.status][0]}>{st[d.status][1]}</Badge>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function HseLine() {
  const { t, fmt } = useT();
  return <p className="flex items-center gap-1.5 text-xs text-fg-2"><HardHat className="size-3.5 text-success" />{t.dashboard.kpi.ltiFree(fmt.num(146))}</p>;
}
