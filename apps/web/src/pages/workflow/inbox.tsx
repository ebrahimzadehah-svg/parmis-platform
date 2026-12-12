import { useState } from 'react';
import { FilePlus2, Inbox, Send } from 'lucide-react';
import { Badge, Button, Empty, Tabs, TabsContent, TabsList, TabsTrigger } from '@pax/ui';
import { api, newIdempotencyKey } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useReady } from '@/lib/session';
import type { InboxItem, MyRequest, Project } from '@/lib/types';
import { Field, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { useCounts } from '@/shell/counts';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, StatusBadge, usePeople, useWorkflowNames } from '../common';
import { toInstant } from '@/lib/format';

/* Approvals: what waits for the user (own or as a delegate, WORKFLOW_ENGINE 11, soonest deadline first) and the
   requests the user submitted. A general approval request can be filed from here. */
export function InboxPage() {
  const { t } = useT();
  const route = useRoute();
  const tab = route.query.get('tab') === 'mine' ? 'mine' : 'waiting';
  /* ?new=1 (quick create, palette) opens the form at once */
  const [creating, setCreating] = useState(() => route.query.get('new') === '1');
  return (
    <Shell crumbs={[{ label: t.nav.inbox }]}>
      <PageHeader title={t.inbox.title}>
        <Button variant="primary" onClick={() => setCreating(true)}><FilePlus2 className="size-4" />{t.inbox.newRequest}</Button>
      </PageHeader>
      <Tabs value={tab} onValueChange={(v) => navigate('/inbox', { tab: v === 'mine' ? 'mine' : undefined }, { replace: true })}>
        <TabsList><TabsTrigger value="waiting">{t.inbox.waiting}</TabsTrigger><TabsTrigger value="mine">{t.inbox.mine}</TabsTrigger></TabsList>
        <TabsContent value="waiting" className="pt-4"><Waiting /></TabsContent>
        <TabsContent value="mine" className="pt-4"><Mine /></TabsContent>
      </Tabs>
      {creating && <NewRequestDialog onClose={() => setCreating(false)} />}
    </Shell>
  );
}

function EmptyBox({ icon, title, note }: { icon: React.ReactNode; title: string; note?: string }) {
  return <div className="rounded-xl border border-line bg-surface"><Empty><span className="mx-auto mb-2 flex justify-center text-fg-3 [&_svg]:size-6">{icon}</span><div className="font-medium text-fg">{title}</div>{note && <div className="mt-1 text-sm text-fg-2">{note}</div>}</Empty></div>;
}

function Waiting() {
  const { t, fmt } = useT();
  const name = usePeople();
  const names = useWorkflowNames();
  const r = useResource((signal) => api<{ items: InboxItem[] }>('GET', '/workflow/inbox', { signal }), [], ['inbox']);
  return (
    <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyBox icon={<Inbox />} title={t.inbox.empty} note={t.inbox.emptyNote} /> : (
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {d.items.map((i) => {
          const due = toInstant(i.due);
          const overdue = due !== null && due.getTime() < Date.now();
          return (
            <li key={`${i.requestId}:${i.stage}`}>
              <button type="button" onClick={() => navigate(`/requests/${i.requestId}`)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-start hover:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{i.title}</span>
                  <span className="block truncate text-xs text-fg-2">{names.type(i.requestType)}{fmt.sep}{t.inbox.stage}: {names.stage(i.requestType, i.stage, i.stage)}{i.round > 1 ? `${fmt.sep}${fill(t.inbox.round, { n: fmt.num(i.round) })}` : ''}</span>
                </span>
                {i.onBehalfOf && <Badge tone="purple">{fill(t.inbox.onBehalfOf, { name: name(i.onBehalfOf) ?? t.common.unknownPerson })}</Badge>}
                <span className={overdue ? 'text-xs font-medium text-danger' : 'text-xs text-fg-2'}>{t.inbox.due}: {fmt.date(i.due)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    )}</Loaded>
  );
}

function Mine() {
  const { t, fmt } = useT();
  const names = useWorkflowNames();
  const r = useResource((signal) => api<{ items: MyRequest[] }>('GET', '/workflow/requests', { signal }), [], ['inbox', 'my-requests']);
  return (
    <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyBox icon={<Send />} title={t.inbox.mineEmpty} /> : (
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {d.items.map((i) => (
          <li key={i.id}>
            <button type="button" onClick={() => navigate(`/requests/${i.id}`)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-start hover:bg-surface-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{i.title}</span>
                <span className="block truncate text-xs text-fg-2">{names.type(i.requestType)}{fmt.sep}{t.inbox.submittedAt}: {fmt.date(i.submittedAt)}{i.currentStage ? `${fmt.sep}${t.inbox.stage}: ${names.stage(i.requestType, i.currentStage, i.currentStage)}` : ''}</span>
              </span>
              <StatusBadge status={i.status} />
            </button>
          </li>
        ))}
      </ul>
    )}</Loaded>
  );
}

function NewRequestDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const { can } = useReady();
  const toast = useToast();
  const counts = useCounts();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState('');
  const projects = useResource((signal) => (can('company-core.project.view') ? api<{ items: Project[] }>('GET', '/company-core/projects', { signal }) : Promise.resolve({ items: [] as Project[] })), []);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.inbox.newTitle} description={t.inbox.newSub} submitLabel={t.inbox.newRequest} canSubmit={title.trim().length >= 3} wide
      onSubmit={async () => {
        const r = await api<{ requestId: string }>('POST', '/workflow/requests', { idempotencyKey: newIdempotencyKey(), body: { title: title.trim(), ...(description.trim() ? { description: description.trim() } : {}), projectId: projectId || null } });
        invalidate('my-requests', 'inbox'); counts.refresh(); toast(t.inbox.submitted); navigate(`/requests/${r.requestId}`);
      }}>
      <TextField label={t.inbox.subject} value={title} onChange={setTitle} required autoFocus maxLength={300} />
      <Field label={t.inbox.description} optional>{(id) => (
        <textarea id={id} value={description} onChange={(e) => setDescription(e.target.value)} rows={5} maxLength={4000}
          className="w-full rounded-lg border border-line-input bg-surface px-2.5 py-2 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-focus" />
      )}</Field>
      {(projects.data?.items.length ?? 0) > 0 && (
        <SelectField label={t.inbox.project} optional value={projectId} onChange={setProjectId}
          options={[{ value: '', label: t.common.none }, ...projects.data!.items.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))]} />
      )}
    </FormDialog>
  );
}
