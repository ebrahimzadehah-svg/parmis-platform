import { Bell, CheckCircle2, Circle, FolderKanban, Inbox, Users } from 'lucide-react';
import { Button, KpiTile, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import type { InboxItem, LegalEntity, Member, Notification, Project } from '@/lib/types';
import { useCounts } from '@/shell/counts';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, useNotificationText } from './common';
import { visibleModules } from '@/modules/registry';

/* Home: what needs the user (approvals, notifications), the company at a glance, and the first set-up steps for an
   administrator. Every block is shown only with its permission. */
export function HomePage() {
  const { t, fmt } = useT();
  const { ready, can } = useReady();
  const counts = useCounts();
  const text = useNotificationText();
  const inbox = useResource((signal) => api<{ items: InboxItem[] }>('GET', '/workflow/inbox', { signal }), [], ['inbox']);
  const notes = useResource((signal) => api<{ items: Notification[]; unread: number }>('GET', '/notification/items', { signal }), [], ['notifications']);
  const projects = useResource((signal) => (can('company-core.project.view') ? api<{ items: Project[] }>('GET', '/company-core/projects', { signal }) : Promise.resolve({ items: [] })), [], ['projects']);
  const members = useResource((signal) => (can('company-core.member.view') ? api<{ items: Member[] }>('GET', '/company-core/members', { signal }) : Promise.resolve({ items: [] })), [], ['members']);
  const entities = useResource((signal) => (can('company-core.legal-entity.view') ? api<{ items: LegalEntity[] }>('GET', '/company-core/legal-entities', { signal }) : Promise.resolve({ items: [] })), [], ['structure']);
  const isAdmin = can('company-core.role.assign');
  const modules = visibleModules(ready.access.modules, ready.access.permissions);
  const steps = [
    { done: ready.user.mfaEnabled, label: t.home.setupMfa, go: () => navigate('/account', { tab: 'security' }) },
    { done: (entities.data?.items.length ?? 0) > 0, label: t.home.setupStructure, go: () => navigate('/structure') },
    { done: (projects.data?.items.length ?? 0) > 0, label: t.home.setupProject, go: () => navigate('/projects') },
    { done: (members.data?.items.length ?? 0) > 1, label: t.home.setupInvite, go: () => navigate('/members') },
  ];
  return (
    <Shell crumbs={[{ label: t.nav.home }]}>
      <PageHeader title={fill(t.home.greeting, { name: ready.user.displayName })} sub={fill(t.home.sub, { company: ready.company.name })} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label={t.home.openApprovals} value={fmt.num(counts.inbox)} icon={<Inbox />} onClick={() => navigate('/inbox')} tone={counts.inbox ? 'accent' : undefined} />
        <KpiTile label={t.home.unread} value={fmt.num(counts.unread)} icon={<Bell />} onClick={() => navigate('/notifications')} />
        {can('company-core.project.view') && <KpiTile label={t.home.projects} value={fmt.num(projects.data?.items.length ?? 0)} icon={<FolderKanban />} onClick={() => navigate('/projects')} />}
        {can('company-core.member.view') && <KpiTile label={t.home.members} value={fmt.num(members.data?.items.filter((m) => m.status === 'active').length ?? 0)} icon={<Users />} onClick={() => navigate('/members')} />}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel title={t.home.openApprovals} icon={<Inbox />} flush actions={<Button variant="link" size="sm" onClick={() => navigate('/inbox')}>{t.common.viewAll}</Button>}>
            <Loaded r={inbox}>{(d) => d.items.length === 0
              ? <p className="p-4 text-sm text-fg-2">{t.home.inboxEmpty}</p>
              : <ul className="divide-y divide-line">{d.items.slice(0, 6).map((i) => (
                <li key={`${i.requestId}:${i.stage}`}><button type="button" onClick={() => navigate(`/requests/${i.requestId}`)} className="flex w-full items-center gap-3 px-3 py-2.5 text-start text-sm hover:bg-surface-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{i.title}</span>
                  <span className="shrink-0 text-xs text-fg-2">{t.inbox.due}: {fmt.date(i.due)}</span>
                </button></li>))}</ul>}
            </Loaded>
          </Panel>
          <Panel title={t.home.recent} icon={<Bell />} flush actions={<Button variant="link" size="sm" onClick={() => navigate('/notifications')}>{t.common.viewAll}</Button>}>
            <Loaded r={notes}>{(d) => d.items.length === 0
              ? <p className="p-4 text-sm text-fg-2">{t.home.noNotifications}</p>
              : <ul className="divide-y divide-line">{d.items.slice(0, 5).map((n) => (
                <li key={n.id} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                  <span className={n.read ? 'mt-1.5 size-2 shrink-0 rounded-full bg-transparent' : 'mt-1.5 size-2 shrink-0 rounded-full bg-accent'} aria-hidden />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{text(n).title}</span>{text(n).body && <span className="block truncate text-fg-2">{text(n).body}</span>}</span>
                  <span className="shrink-0 text-xs text-fg-2">{fmt.ago(n.createdAt)}</span>
                </li>))}</ul>}
            </Loaded>
          </Panel>
        </div>
        <div className="flex flex-col gap-4">
          {isAdmin && (
            <Panel title={t.home.setupTitle}>
              <ul className="flex flex-col gap-1">{steps.map((s) => (
                <li key={s.label}><button type="button" onClick={s.go} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-start text-sm hover:bg-surface-2">
                  {s.done ? <CheckCircle2 className="size-4 text-success" /> : <Circle className="size-4 text-fg-3" />}
                  <span className={s.done ? 'text-fg-2 line-through' : 'text-fg'}>{s.label}</span>
                </button></li>))}</ul>
            </Panel>
          )}
          <Panel title={t.home.modulesTitle}>
            {modules.length === 0 ? <p className="text-sm text-fg-2">{t.home.modulesNote}</p> : (
              <div className="flex flex-col gap-1">{modules.map((m) => (
                <button key={m.key} type="button" onClick={() => navigate(`/m/${m.key}`)} className="flex items-center gap-2 rounded-md px-1.5 py-1.5 text-start text-sm hover:bg-surface-2"><m.icon className="size-4 text-accent-text" />{(t.moduleNames as Record<string, string>)[m.key] ?? m.key}</button>
              ))}</div>
            )}
          </Panel>
        </div>
      </div>
    </Shell>
  );
}
