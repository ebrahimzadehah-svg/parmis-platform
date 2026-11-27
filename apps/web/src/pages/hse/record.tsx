/* One safety observation (with its close-out and actions). The incident case is in case.tsx. */
import { useState } from 'react';
import { CheckCircle2, Plus, XCircle } from 'lucide-react';
import { Badge, Button, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import { Alert, FormDialog, TextField } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { FileChips, FilesInput } from '../forms/files';
import { ActionTable, NewActionDialog, RISK_TONE, type HseAction } from './hse';
function ReasonDialog({ title, onClose, onSubmit }: { title: string; onClose: () => void; onSubmit: (reason: string) => Promise<void> }) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  return <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={title} submitLabel={t.common.save} canSubmit={reason.trim().length >= 3} onSubmit={() => onSubmit(reason.trim())}>
    <TextField label={t.site.reason} value={reason} onChange={setReason} maxLength={1000} autoFocus />
  </FormDialog>;
}

/* ---------------------------------------------------------------- observation */

interface ObservationDetail {
  id: string; projectId: string; number: string; kind: string; category: string; observedOn: string; location: string | null; description: string; risk: string; stopWork: boolean;
  assignee: string | null; dueOn: string | null; status: 'open' | 'closed' | 'void'; closeNote: string | null; closedBy: string | null; closedAt: string | null; voidReason: string | null; reportedBy: string; overdue: boolean;
  actions: HseAction[]; photos: FileMeta[]; closePhotos: FileMeta[]; can: { close: boolean; manage: boolean }; controls: Record<string, boolean | string>; names: Record<string, string | null>;
}

export function ObservationPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const h = t.hse;
  const r = useResource((signal) => api<ObservationDetail>('GET', `/hse/observations/${id}`, { signal }), [id], ['hse']);
  const me = useReady().ready.user.id;
  const [dlg, setDlg] = useState<null | 'close' | 'action' | 'void'>(null);
  return (
    <Shell crumbs={[{ label: t.nav.projects, path: '/projects' }, ...(r.data ? [{ label: t.hse.tab, path: `/p/${r.data.projectId}?tab=hse&view=observations` }] : []), { label: r.data?.number ?? '…' }]}>
      <Loaded r={r}>{(d) => (
        <>
          <PageHeader title={`${d.number} — ${h.obsKinds[d.kind as keyof typeof h.obsKinds]}`} sub={<span className="inline-flex flex-wrap gap-2"><span>{h.categories[d.category as keyof typeof h.categories]}</span><span>{fmt.date(d.observedOn)}</span><span>{h.reportedBy}: {d.names[d.reportedBy] ?? '—'}</span></span>}>
            {d.kind !== 'positive' && <Badge tone={RISK_TONE[d.risk]}>{h.risks[d.risk as keyof typeof h.risks]}</Badge>}
            {d.stopWork && <Badge tone="danger">{h.stopWork}</Badge>}
            <Badge tone={d.status === 'open' ? 'warning' : d.status === 'closed' ? 'success' : 'neutral'}>{h.obsStatuses[d.status]}</Badge>
            {d.can.close && <Button variant="primary" onClick={() => setDlg('close')}><CheckCircle2 className="size-4" />{h.closeObs}</Button>}
          </PageHeader>
          {d.status === 'void' && <div className="mb-3"><Alert>{fill(h.voidedBecause, { r: d.voidReason ?? '' })}</Alert></div>}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="flex min-w-0 flex-col gap-4">
              <Panel title={h.details}>
                <p className="whitespace-pre-wrap text-sm">{d.description}</p>
                <p className="mt-2 text-xs text-fg-2">{h.location}: {d.location ?? '—'} · {h.assignee}: {d.assignee ? d.names[d.assignee] ?? '—' : '—'} · {h.dueOn}: <span className={d.overdue ? 'font-medium text-danger' : ''}>{d.dueOn ? fmt.date(d.dueOn) : '—'}</span></p>
                {d.photos.length > 0 && <div className="mt-3"><FileChips ids={d.photos.map((p) => p.id)} meta={Object.fromEntries(d.photos.map((p) => [p.id, p]))} href={(f) => `/api/v1/hse/observations/${d.id}/files/${f}`} /></div>}
              </Panel>
              {d.status === 'closed' && d.closeNote && <Panel title={h.closeOut}>
                <p className="whitespace-pre-wrap text-sm">{d.closeNote}</p>
                <p className="mt-1 text-xs text-fg-2">{d.closedBy ? d.names[d.closedBy] ?? '—' : '—'} · {fmt.dateTime(d.closedAt)}</p>
                {d.closePhotos.length > 0 && <div className="mt-2"><FileChips ids={d.closePhotos.map((p) => p.id)} meta={Object.fromEntries(d.closePhotos.map((p) => [p.id, p]))} href={(f) => `/api/v1/hse/observations/${d.id}/files/${f}`} /></div>}
              </Panel>}
              {d.kind !== 'positive' && <Panel title={h.actions} flush actions={d.can.manage && d.status === 'open' && <Button size="sm" variant="secondary" onClick={() => setDlg('action')}><Plus className="size-3.5" />{h.addAction}</Button>}>
                {d.actions.length === 0 ? <p className="p-3 text-sm text-fg-2">{h.noActionsObs}</p> : <ActionTable rows={d.actions} manage={d.can.manage} me={me} names={d.names} selfVerify={d.controls['hse.independent-verification'] === false} />}
              </Panel>}
            </div>
            <div className="flex flex-col gap-4">
              {d.can.manage && d.status !== 'void' && <Panel><Button size="sm" variant="ghost" onClick={() => setDlg('void')}><XCircle className="size-3.5" />{h.void}</Button></Panel>}
            </div>
          </div>
          {dlg === 'close' && <CloseObservation d={d} onClose={() => setDlg(null)} />}
          {dlg === 'action' && <NewActionDialog path={`/hse/observations/${d.id}/actions`} onClose={() => setDlg(null)} />}
          {dlg === 'void' && <ReasonDialog title={h.voidTitle} onClose={() => setDlg(null)} onSubmit={async (reason) => { await api('POST', `/hse/observations/${d.id}/void`, { body: { reason } }); invalidate('hse'); }} />}
        </>
      )}</Loaded>
    </Shell>
  );
}

function CloseObservation({ d, onClose }: { d: ObservationDetail; onClose: () => void }) {
  const { t } = useT();
  const h = t.hse;
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  const high = d.risk === 'high' && d.controls['hse.photo-for-high-risk-close'] !== false;
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={h.closeObs} description={high ? h.closeHighHelp : h.closeHelp} submitLabel={h.closeObs} canSubmit={note.trim().length >= 3 && (!high || photos.length > 0)}
      onSubmit={async () => { await api('POST', `/hse/observations/${d.id}/close`, { body: { note: note.trim(), photos } }); invalidate('hse'); }}>
      <TextField label={h.whatDone} value={note} onChange={setNote} maxLength={1000} autoFocus />
      <div className="flex flex-col gap-1 text-sm font-medium">{h.fixPhotos}<FilesInput value={photos} onChange={setPhotos} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} max={4} /></div>
    </FormDialog>
  );
}
