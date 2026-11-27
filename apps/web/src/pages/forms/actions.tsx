/* Action items (F-2): what the minutes (and any form with an action plan) decided, followed up after the meeting. The
   register shows one's own items or all the items the person may see, open ones first and the most urgent first, with
   the form they come from. The owner closes an item with a note; the writer of the form or a follow-up manager also
   moves the due date or hands it to someone else. The same list sits under the form itself (ActionsPanel). */
import { useMemo, useState } from 'react';
import { CalendarClock, Check, ListChecks, RotateCcw, Search, UserRound, X } from 'lucide-react';
import { Badge, Button, KpiTile, Panel, Segmented, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { useProjects } from '@/lib/project';
import { useUnits } from '@/lib/context';
import { navigate, useRoute } from '@/lib/router';
import { useReady } from '@/lib/session';
import { Alert, errorText, Field, FormDialog, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { usePeopleList } from './fields';
import { ACTION_TONE, isUuid, numberOf, type ActionItem, type ActionStatus } from './model';

interface Register { items: ActionItem[]; names: Record<string, string | null> }

export function ActionsPage() {
  const { t } = useT();
  const route = useRoute();
  const [scope, setScope] = useState<'mine' | 'all'>(route.query.get('mine') ? 'mine' : 'all');
  const r = useResource((signal) => api<Register>('GET', `/forms/actions${scope === 'mine' ? '?mine=1' : ''}`, { signal }), [scope], ['forms', 'actions']);
  return (
    <Shell crumbs={[{ label: t.forms.title, path: '/forms' }, { label: t.actions.title }]}>
      <PageHeader title={t.actions.title} sub={t.actions.sub}>
        <Segmented ariaLabel={t.actions.title} value={scope} onChange={(v) => { setScope(v); navigate('/forms/actions', v === 'mine' ? { mine: '1' } : undefined, { replace: true }); }}
          options={[{ value: 'mine', label: t.actions.mine }, { value: 'all', label: t.actions.all }]} />
      </PageHeader>
      <Loaded r={r}>{(d) => <ActionsRegister items={d.items} names={d.names} showSource reload={r.reload} />}</Loaded>
    </Shell>
  );
}

/* under a form: its items with their live status */
export function ActionsPanel({ items, names, reload }: { items: ActionItem[]; names: Record<string, string | null>; reload: () => void }) {
  const { t, fmt } = useT();
  if (!items.length) return null;
  const open = items.filter((i) => i.status === 'open').length;
  return (
    <Panel title={t.actions.ofForm} icon={<ListChecks className="size-4" />} flush meta={fill(t.actions.openOf, { n: fmt.num(open), m: fmt.num(items.length) })}>
      <ActionRows items={items} names={names} reload={reload} />
    </Panel>
  );
}

function ActionsRegister({ items, names, showSource, reload }: { items: ActionItem[]; names: Record<string, string | null>; showSource?: boolean; reload: () => void }) {
  const { t, fmt } = useT();
  const { ready } = useReady();
  const me = ready.user.id;
  const projects = useProjects();
  const [status, setStatus] = useState<ActionStatus | 'overdue' | ''>('open');
  const [project, setProject] = useState('');
  const [q, setQ] = useState('');
  const k = {
    open: items.filter((i) => i.status === 'open').length,
    overdue: items.filter((i) => i.overdue).length,
    week: items.filter((i) => i.status === 'open' && i.due && !i.overdue && i.due <= new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)).length,
    mine: items.filter((i) => i.status === 'open' && i.owner.userId === me).length,
  };
  const needle = q.trim().toLowerCase();
  const shown = items.filter((i) => (!status || (status === 'overdue' ? i.overdue : i.status === status)) && (!project || i.projectId === project)
    && (!needle || `${i.what} ${i.submission.number ?? ''} ${i.submission.title} ${i.owner.name ?? names[i.owner.userId ?? ''] ?? ''}`.toLowerCase().includes(needle)));
  const projectIds = [...new Set(items.map((i) => i.projectId).filter((x): x is string => !!x))];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiTile label={t.actions.kpi.open} value={fmt.num(k.open)} onClick={() => setStatus('open')} />
        <KpiTile label={t.actions.kpi.overdue} value={fmt.num(k.overdue)} tone={k.overdue ? 'danger' : undefined} onClick={() => setStatus('overdue')} />
        <KpiTile label={t.actions.kpi.week} value={fmt.num(k.week)} tone={k.week ? 'warning' : undefined} onClick={() => setStatus('open')} />
        <KpiTile label={t.actions.kpi.mine} value={fmt.num(k.mine)} onClick={() => setStatus('open')} />
      </div>
      <Panel flush>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <label className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.actions.search} className="h-8 w-full rounded-md border border-line-input bg-surface ps-7 pe-2 text-sm" />
          </label>
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label={t.actions.cols.status} className="h-8 rounded-md border border-line-input bg-surface px-2 text-sm">
            <option value="">{t.actions.allStatuses}</option>
            {(['open', 'done', 'cancelled'] as const).map((s) => <option key={s} value={s}>{t.actions.statuses[s]}</option>)}
            <option value="overdue">{t.actions.kpi.overdue}</option>
          </select>
          {projectIds.length > 1 && (
            <select value={project} onChange={(e) => setProject(e.target.value)} aria-label={t.forms.cols.project} className="h-8 rounded-md border border-line-input bg-surface px-2 text-sm">
              <option value="">{t.actions.allProjects}</option>
              {projectIds.map((p) => { const x = projects.data?.items.find((y) => y.id === p); return <option key={p} value={p}>{x ? `${x.code} — ${x.name}` : p.slice(0, 8)}</option>; })}
            </select>
          )}
        </div>
        {items.length === 0 ? <p className="p-4 text-sm text-fg-2">{t.actions.none}</p>
          : shown.length === 0 ? <p className="p-4 text-sm text-fg-2">{t.actions.noneFiltered}</p>
          : <ActionRows items={shown} names={names} showSource={showSource} reload={reload} />}
      </Panel>
    </div>
  );
}

function ActionRows({ items, names, showSource, reload }: { items: ActionItem[]; names: Record<string, string | null>; showSource?: boolean; reload: () => void }) {
  const { t, fmt } = useT();
  const toast = useToast();
  const projects = useProjects();
  const units = useUnits();
  const [editing, setEditing] = useState<ActionItem | null>(null);
  const [closing, setClosing] = useState<{ item: ActionItem; status: ActionStatus } | null>(null);
  const ownerOf = (i: ActionItem) => (i.owner.userId ? names[i.owner.userId] ?? '—' : i.owner.name ?? t.actions.noOwner);
  const where = (i: ActionItem) => projects.data?.items.find((p) => p.id === i.projectId)?.code ?? units.data?.items.find((u) => u.id === i.operationalUnitId)?.code ?? '';
  const reopen = async (i: ActionItem) => {
    try { await api('PUT', `/forms/actions/${i.id}`, { body: { status: 'open', expectedVersion: i.version } }); invalidate('actions', 'forms'); reload(); toast(t.actions.reopened); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
  };
  return (
    <>
      <ul className="divide-y divide-line">
        {items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-3 py-2.5">
            <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border', i.status === 'done' ? 'border-success bg-success text-on-accent' : i.status === 'cancelled' ? 'border-line bg-surface-2 text-fg-3' : i.overdue ? 'border-danger' : 'border-line-strong')}>
              {i.status === 'done' ? <Check className="size-3" /> : i.status === 'cancelled' ? <X className="size-3" /> : null}
            </span>
            <div className="min-w-0 flex-1 basis-64">
              <p className={cn('text-sm', i.status !== 'open' && 'text-fg-2 line-through decoration-fg-3/60')}><bdi>{i.what}</bdi></p>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-fg-2">
                <span className="inline-flex items-center gap-1"><UserRound className="size-3" />{ownerOf(i)}</span>
                {i.due && <span className={cn('num inline-flex items-center gap-1', i.overdue && 'font-medium text-danger')}><CalendarClock className="size-3" />{fmt.date(i.due)}{i.overdue && ` · ${t.actions.late}`}</span>}
                {showSource && <a href={`#/forms/${i.submission.id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>
                  <span dir="ltr" className="num">{numberOf(i.submission) ?? i.submission.code}</span> · <bdi>{i.submission.title}</bdi>{where(i) && <> · <span dir="ltr">{where(i)}</span></>}
                </a>}
                {i.note && <span className="italic">“<bdi>{i.note}</bdi>”</span>}
              </div>
            </div>
            <div className="ms-auto flex shrink-0 items-center gap-1.5">
              <Badge tone={i.overdue ? 'danger' : ACTION_TONE[i.status]}>{i.overdue ? t.actions.late : t.actions.statuses[i.status]}</Badge>
              {i.can.update && i.status === 'open' && <Button size="sm" variant="secondary" onClick={() => setClosing({ item: i, status: 'done' })}><Check className="size-3.5" />{t.actions.done}</Button>}
              {i.can.update && i.status !== 'open' && <Button size="sm" variant="ghost" onClick={() => void reopen(i)}><RotateCcw className="size-3.5" />{t.actions.reopen}</Button>}
              {i.can.manage && i.status === 'open' && <Button size="sm" variant="ghost" onClick={() => setEditing(i)}>{t.actions.change}</Button>}
            </div>
          </li>
        ))}
      </ul>
      {closing && <CloseDialog item={closing.item} initial={closing.status} onClose={() => setClosing(null)} onDone={() => { invalidate('actions', 'forms'); reload(); }} />}
      {editing && <EditDialog item={editing} names={names} onClose={() => setEditing(null)} onDone={() => { invalidate('actions', 'forms'); reload(); }} />}
    </>
  );
}

function CloseDialog({ item, initial, onClose, onDone }: { item: ActionItem; initial: ActionStatus; onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const [status, setStatus] = useState<ActionStatus>(initial);
  const [note, setNote] = useState(item.note ?? '');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.actions.closeTitle} description={item.what} submitLabel={t.common.save}
      onSubmit={async () => { await api('PUT', `/forms/actions/${item.id}`, { body: { status, note: note.trim() || null, expectedVersion: item.version } }); toast(status === 'done' ? t.actions.closed : t.actions.cancelled); onDone(); }}>
      <Field label={t.actions.cols.status}>{() => (
        <Segmented ariaLabel={t.actions.cols.status} value={status} onChange={(v) => setStatus(v as ActionStatus)} options={[{ value: 'done', label: t.actions.statuses.done }, { value: 'cancelled', label: t.actions.statuses.cancelled }]} />
      )}</Field>
      <TextField label={t.actions.note} value={note} onChange={setNote} optional maxLength={1000} placeholder={t.actions.notePh} />
    </FormDialog>
  );
}

function EditDialog({ item, names, onClose, onDone }: { item: ActionItem; names: Record<string, string | null>; onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const people = usePeopleList();
  const [due, setDue] = useState(item.due ?? '');
  const [owner, setOwner] = useState<string>(item.owner.userId ?? (item.owner.name ? '__other' : ''));
  const [other, setOther] = useState(item.owner.name ?? '');
  const list = useMemo(() => [...(people.data?.items ?? [])].sort((a, b) => (a.displayName ?? '').localeCompare(b.displayName ?? '')), [people.data]);
  const value = owner === '__other' ? other.trim() || null : owner || null;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.actions.changeTitle} description={item.what} submitLabel={t.common.save} canSubmit={owner !== '__other' || !!other.trim()}
      onSubmit={async () => { await api('PUT', `/forms/actions/${item.id}`, { body: { due: due || null, owner: value, expectedVersion: item.version } }); toast(t.actions.changed); onDone(); }}>
      <Field label={t.actions.cols.owner}>{(id) => (
        <div className="flex flex-col gap-1.5">
          <select id={id} value={owner} onChange={(e) => setOwner(e.target.value)} className="h-ctl w-full rounded-md border border-line-input bg-surface px-2 text-sm">
            <option value="">{t.actions.noOwner}</option>
            {list.map((p) => <option key={p.userId} value={p.userId}>{p.displayName ?? names[p.userId] ?? p.userId.slice(0, 8)}</option>)}
            <option value="__other">{t.forms.person.other}</option>
          </select>
          {owner === '__other' && <input value={other} onChange={(e) => setOther(e.target.value)} maxLength={200} placeholder={t.forms.person.name} className="h-ctl w-full rounded-md border border-line-input bg-surface px-2 text-sm" />}
        </div>
      )}</Field>
      <TextField label={t.actions.cols.due} type="date" value={due} onChange={setDue} optional />
      {isUuid(value) && value !== item.owner.userId && <Alert tone="info">{t.actions.willNotify}</Alert>}
    </FormDialog>
  );
}
