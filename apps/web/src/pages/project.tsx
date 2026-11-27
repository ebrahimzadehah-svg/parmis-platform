/* Project workspace (PHASE5_PLAN 5.3; ARCHITECTURE_BLUEPRINT 6): the same modules in the context of one project.
   A project outside the user's scope answers 404 from the API, so a typed address shows "not found" (scenario 7). */
import { useState } from 'react';
import { CalendarDays, FolderKanban, Plus, UserMinus } from 'lucide-react';
import { Badge, Button, Panel, Tabs, TabsContent, TabsList, TabsTrigger } from '@pax/ui';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useReady } from '@/lib/session';
import type { Member, Project } from '@/lib/types';
import { Alert, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { projectPages, visibleModules } from '@/modules/registry';
import { ScheduleTab } from './project-schedule';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, StatusBadge, avatarName } from './common';
import { Avatar } from '@pax/ui';

interface TeamMember { membershipId: string; userId: string; displayName: string | null; title: string | null; validFrom: string; validTo: string | null; active: boolean; memberStatus: string }

export function ProjectPage({ id }: { id: string }) {
  const { t } = useT();
  const route = useRoute();
  const r = useResource((signal) => api<Project>('GET', `/company-core/projects/${id}`, { signal }), [id], ['projects']);
  const { ready } = useReady();
  const pages = projectPages(ready.access.modules, ready.access.permissions);
  const tab = route.query.get('tab') ?? 'overview';
  if (r.error && r.error instanceof ApiError && (r.error.status === 404 || r.error.status === 403)) {
    return <Shell crumbs={[{ label: t.nav.projects, path: '/projects' }]}><div className="py-8"><Alert>{t.project.notFound}</Alert><Button className="mt-3" onClick={() => navigate('/')}>{t.nav.home}</Button></div></Shell>;
  }
  return (
    <Loaded r={r}>{(p) => (
      <Shell crumbs={[{ label: t.nav.projects, path: '/projects' }, { label: `${p.code} — ${p.name}` }]}>
        <PageHeader title={`${p.code} — ${p.name}`} sub={<span className="flex items-center gap-2"><FolderKanban className="size-4" />{t.project.workspace}<StatusBadge status={p.status} /></span>} />
        <Tabs value={tab} onValueChange={(v) => navigate(`/p/${id}`, { tab: v }, { replace: true })}>
          <TabsList>
            <TabsTrigger value="overview">{t.project.overview}</TabsTrigger>
            <TabsTrigger value="team">{t.project.team}</TabsTrigger>
            {pages.map((pg) => <TabsTrigger key={pg.path} value={pg.path}>{(t as unknown as Record<string, { tab?: string }>)[pg.labelKey]?.tab ?? pg.labelKey}</TabsTrigger>)}
            <TabsTrigger value="modules">{t.nav.modules}</TabsTrigger>
          </TabsList>
          <div className="pt-4">
            <TabsContent value="overview"><Overview p={p} /></TabsContent>
            <TabsContent value="team"><Team id={id} /></TabsContent>
            {pages.some((pg) => pg.path === 'schedule') && <TabsContent value="schedule"><ScheduleTab projectId={id} /></TabsContent>}
            <TabsContent value="modules"><ProjectModules id={id} /></TabsContent>
          </div>
        </Tabs>
      </Shell>
    )}</Loaded>
  );
}

function Overview({ p }: { p: Project }) {
  const { t, fmt } = useT();
  return (
    <Panel title={t.project.overview} icon={<CalendarDays className="size-4" />}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-fg-2">{t.common.status}</dt><dd><StatusBadge status={p.status} /></dd>
        <dt className="text-fg-2">{t.projects.startDate}</dt><dd>{fmt.date(p.startDate ?? null)}</dd>
        <dt className="text-fg-2">{t.projects.endDate}</dt><dd>{fmt.date(p.endDate ?? null)}</dd>
      </dl>
      <p className="mt-3 text-xs text-fg-2">{t.project.scopeNote}</p>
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
        <Loaded r={team}>{(d) => d.items.filter((m) => m.active).length === 0 ? <p className="p-4 text-sm text-fg-2">{t.project.noTeam}</p> : (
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

function ProjectModules({ id }: { id: string }) {
  const { t } = useT();
  const { ready } = useReady();
  const mods = visibleModules(ready.access.modules, ready.access.permissions).filter((m) => m.scope !== 'company');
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
