/* One incident (with its investigation and actions) and one safety observation (with its close-out). */
import { useState, type ReactNode } from 'react';
import { CheckCircle2, ClipboardCheck, Plus, Search, XCircle } from 'lucide-react';
import { Badge, Button, Checkbox, Panel } from '@pax/ui';
import { ROOT_CAUSES, type InjuryClass } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import { Alert, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { usePeopleList } from '../forms/fields';
import { FileChips, FilesInput } from '../forms/files';
import {
  ActionTable, CategoryBadge, INC_TONE, IncidentFields, NewActionDialog, POT_TONE, RISK_TONE, incidentBody, type HseAction, type Incident, type IncidentForm,
} from './hse';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
interface Investigation { method: '5-why' | 'fishbone' | 'other'; whys: string[]; rootCauses: string[]; findings: string | null; team: string[]; by: string; at: string }
interface IncidentDetail extends Incident {
  projectId: string; description: string | null; immediateAction: string | null; person: string | null; personHidden: boolean; employer: 'own' | 'subcontractor' | null; employerName: string | null;
  jobTitle: string | null; bodyPart: string | null; nature: string | null; privacy: boolean; investigation: Investigation | null; needsInvestigation: boolean; reportedAt: string | null;
  closedBy: string | null; closedAt: string | null; voidReason: string | null; version: number; actions: HseAction[]; photos: FileMeta[]; can: { edit: boolean; manage: boolean }; controls: Record<string, boolean | string>; names: Record<string, string | null>;
}

export function IncidentPage({ id }: { id: string }) {
  const { t } = useT();
  const r = useResource((signal) => api<IncidentDetail>('GET', `/hse/incidents/${id}`, { signal }), [id], ['hse']);
  return (
    <Shell crumbs={[{ label: t.nav.projects, path: '/projects' }, ...(r.data ? [{ label: t.hse.tab, path: `/p/${r.data.projectId}?tab=hse&view=incidents` }] : []), { label: r.data?.number ?? '…' }]}>
      <Loaded r={r}>{(d) => <IncidentView key={`${d.id}-${d.version}`} d={d} />}</Loaded>
    </Shell>
  );
}

function IncidentView({ d }: { d: IncidentDetail }) {
  const { t, fmt } = useT();
  const h = t.hse;
  const toast = useToast();
  const me = useReady().ready.user.id;
  const [dlg, setDlg] = useState<null | 'edit' | 'investigate' | 'action' | 'void'>(null);
  const meta = Object.fromEntries(d.photos.map((p) => [p.id, p]));
  const person = d.personHidden ? h.hidden : d.person ? (UUID.test(d.person) ? d.names[d.person] ?? '—' : d.person) : '—';
  const open = d.status === 'reported' || d.status === 'investigating';
  const close = async () => { try { await api('POST', `/hse/incidents/${d.id}/close`, { body: {} }); invalidate('hse'); toast(h.closed); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } };
  const row = (label: string, value: ReactNode) => <><dt className="text-fg-2">{label}</dt><dd>{value}</dd></>;
  return (
    <>
      <PageHeader title={`${d.number} — ${d.title}`} sub={<span className="inline-flex flex-wrap items-center gap-2">
        <span>{h.kinds[d.kind]}{d.injuryClass && ` · ${h.classes[d.injuryClass]}`}</span><span>{fmt.date(d.occurredOn)}{d.occurredTime && ` ${d.occurredTime}`}</span>
        <span>{h.reportedBy}: {d.names[d.reportedBy] ?? '—'}</span></span>}>
        <CategoryBadge c={d.category} />
        <Badge tone={POT_TONE[d.potential]}>{h.potentials[d.potential]}</Badge>
        <Badge tone={INC_TONE[d.status]}>{h.statuses[d.status]}</Badge>
        {d.can.edit && open && <Button variant="secondary" onClick={() => setDlg('edit')}>{t.common.edit}</Button>}
        {d.can.manage && open && <Button variant="primary" onClick={() => void close()}><CheckCircle2 className="size-4" />{h.close}</Button>}
      </PageHeader>
      {d.status === 'void' && <div className="mb-3"><Alert>{fill(h.voidedBecause, { r: d.voidReason ?? '' })}</Alert></div>}
      {open && d.needsInvestigation && !d.investigation && <div className="mb-3"><Alert tone="info">{h.needsInvestigation}</Alert></div>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel title={h.details}>
            <dl className="grid grid-cols-[minmax(120px,auto)_1fr] gap-x-4 gap-y-1.5 text-sm">
              {row(h.categoryL, <span className="flex items-center gap-2"><CategoryBadge c={d.category} /><span className="text-xs text-fg-2">{h.cats[d.category]}</span></span>)}
              {row(h.location, d.location ?? '—')}
              {d.kind === 'injury' && <>
                {row(h.person, person)}
                {row(h.employer, d.employer ? `${h.employers[d.employer]}${d.employerName ? ` — ${d.employerName}` : ''}` : '—')}
                {row(h.jobTitle, d.personHidden ? h.hidden : d.jobTitle ?? '—')}
                {row(h.bodyPart, d.bodyPart ?? '—')}{row(h.nature, d.nature ?? '—')}
                {row(h.permanent, d.permanent ? t.common.yes : t.common.no)}
                {row(h.daysAwayL, <span className="num">{fmt.num(d.daysAway)}</span>)}{row(h.daysRestrictedL, <span className="num">{fmt.num(d.daysRestricted)}</span>)}
                {row(h.recordableQ, d.injuryClass && ['medical', 'restricted', 'lost-time', 'fatality'].includes(d.injuryClass) ? t.common.yes : t.common.no)}
              </>}
            </dl>
            {d.description && <p className="mt-3 whitespace-pre-wrap text-sm"><b className="text-fg-2">{h.description}: </b>{d.description}</p>}
            {d.immediateAction && <p className="mt-2 whitespace-pre-wrap text-sm"><b className="text-fg-2">{h.immediateAction}: </b>{d.immediateAction}</p>}
            {d.photos.length > 0 && <div className="mt-3"><FileChips ids={d.photos.map((p) => p.id)} meta={meta} href={(f) => `/api/v1/hse/incidents/${d.id}/photos/${f}`} /></div>}
          </Panel>
          <Panel title={h.investigation} icon={<Search className="size-4" />} actions={d.can.manage && open && <Button size="sm" variant="secondary" onClick={() => setDlg('investigate')}>{d.investigation ? t.common.edit : h.investigate}</Button>}>
            {!d.investigation ? <p className="text-sm text-fg-2">{d.needsInvestigation ? h.noInvestigation : h.investigationOptional}</p> : (
              <div className="flex flex-col gap-2 text-sm">
                <p className="text-xs text-fg-2">{h.methods[d.investigation.method]} · {d.names[d.investigation.by] ?? '—'} · {fmt.dateTime(d.investigation.at)}</p>
                {d.investigation.whys.length > 0 && <ol className="list-decimal ps-5">{d.investigation.whys.map((w, i) => <li key={i}>{w}</li>)}</ol>}
                <div className="flex flex-wrap gap-1">{d.investigation.rootCauses.map((c) => <Badge key={c} tone="warning">{h.causes[c as keyof typeof h.causes]}</Badge>)}</div>
                {d.investigation.findings && <p className="whitespace-pre-wrap">{d.investigation.findings}</p>}
                {d.investigation.team.length > 0 && <p className="text-xs text-fg-2">{h.team}: {d.investigation.team.map((x) => d.names[x] ?? '—').join('، ')}</p>}
              </div>
            )}
          </Panel>
          <Panel title={h.actions} icon={<ClipboardCheck className="size-4" />} flush actions={d.can.manage && open && <Button size="sm" variant="secondary" onClick={() => setDlg('action')}><Plus className="size-3.5" />{h.addAction}</Button>}>
            {d.actions.length === 0 ? <p className="p-3 text-sm text-fg-2">{h.noActions}</p> : <ActionTable rows={d.actions} manage={d.can.manage} me={me} names={d.names} selfVerify={d.controls['hse.independent-verification'] === false} />}
          </Panel>
        </div>
        <div className="flex flex-col gap-4">
          <Panel title={h.summary}>
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
              {row(h.reportedAt, <span className="num text-xs">{fmt.dateTime(d.reportedAt)}</span>)}
              {d.closedAt && row(h.closedAt, <span className="num text-xs">{fmt.dateTime(d.closedAt)}</span>)}
              {row(h.openActions, <span className="num">{fmt.num(d.actions.filter((a) => a.status === 'open' || a.status === 'done').length)}</span>)}
            </dl>
            <p className="mt-3 text-xs text-fg-2">{h.closeRule}</p>
          </Panel>
          {d.can.manage && d.status !== 'void' && <Panel><Button size="sm" variant="ghost" onClick={() => setDlg('void')}><XCircle className="size-3.5" />{h.void}</Button></Panel>}
        </div>
      </div>
      {dlg === 'edit' && <EditIncident d={d} onClose={() => setDlg(null)} />}
      {dlg === 'investigate' && <InvestigationDialog d={d} onClose={() => setDlg(null)} />}
      {dlg === 'action' && <NewActionDialog path={`/hse/incidents/${d.id}/actions`} onClose={() => setDlg(null)} />}
      {dlg === 'void' && <ReasonDialog title={h.voidTitle} onClose={() => setDlg(null)} onSubmit={async (reason) => { await api('POST', `/hse/incidents/${d.id}/void`, { body: { reason } }); invalidate('hse'); }} />}
    </>
  );
}

function EditIncident({ d, onClose }: { d: IncidentDetail; onClose: () => void }) {
  const { t } = useT();
  const [f, setF] = useState<IncidentForm>({
    kind: d.kind, occurredOn: d.occurredOn, occurredTime: d.occurredTime ?? '', title: d.title, location: d.location ?? '', description: d.description ?? '', immediateAction: d.immediateAction ?? '', potential: d.potential,
    injuryClass: (d.injuryClass ?? '') as InjuryClass | '', daysAway: String(d.daysAway), daysRestricted: String(d.daysRestricted), permanent: !!d.permanent, person: d.person ?? '', employer: d.employer ?? 'own', employerName: d.employerName ?? '',
    jobTitle: d.jobTitle ?? '', bodyPart: d.bodyPart ?? '', nature: d.nature ?? '', privacy: d.privacy, photos: d.photos.map((p) => p.id),
  });
  const [meta, setMeta] = useState<Record<string, FileMeta>>(() => Object.fromEntries(d.photos.map((p) => [p.id, p])));
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={t.common.edit} submitLabel={t.common.save} wide canSubmit={f.title.trim().length >= 3 && !d.personHidden}
      onSubmit={async () => { await api('PUT', `/hse/incidents/${d.id}`, { body: { ...incidentBody(f), expectedVersion: d.version } }); invalidate('hse'); }}>
      <IncidentFields f={f} set={(p) => setF((x) => ({ ...x, ...p }))} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} />
    </FormDialog>
  );
}

function InvestigationDialog({ d, onClose }: { d: IncidentDetail; onClose: () => void }) {
  const { t } = useT();
  const h = t.hse;
  const people = usePeopleList();
  const inv = d.investigation;
  const [method, setMethod] = useState<Investigation['method']>(inv?.method ?? '5-why');
  const [whys, setWhys] = useState<string[]>(inv?.whys.length ? [...inv.whys, ...Array(5 - inv.whys.length).fill('')] : ['', '', '', '', '']);
  const [causes, setCauses] = useState<string[]>(inv?.rootCauses ?? []);
  const [findings, setFindings] = useState(inv?.findings ?? '');
  const [team, setTeam] = useState<string[]>(inv?.team ?? []);
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={h.investigation} description={h.investigationHelp} submitLabel={t.common.save} wide canSubmit={causes.length > 0}
      onSubmit={async () => { await api('PUT', `/hse/incidents/${d.id}/investigation`, { body: { method, whys: whys.map((w) => w.trim()).filter(Boolean), rootCauses: causes, findings: findings.trim() || null, team, expectedVersion: d.version } }); invalidate('hse'); }}>
      <SelectField label={h.method} value={method} onChange={(v) => setMethod(v as Investigation['method'])} options={(['5-why', 'fishbone', 'other'] as const).map((m) => ({ value: m, label: h.methods[m] }))} />
      {method === '5-why' && <div className="flex flex-col gap-1.5">{whys.map((w, i) => (
        <input key={i} className="h-8 rounded-md border border-line-input bg-surface px-2 text-sm" value={w} maxLength={500} placeholder={fill(h.whyN, { n: String(i + 1) })} aria-label={fill(h.whyN, { n: String(i + 1) })}
          onChange={(e) => setWhys((x) => x.map((y, j) => (j === i ? e.target.value : y)))} />))}</div>}
      <fieldset className="flex flex-col gap-1"><legend className="mb-1 text-sm font-medium">{h.rootCauses}</legend>
        <div className="grid grid-cols-2 gap-1">{ROOT_CAUSES.map((c) => <label key={c} className="flex items-center gap-2 text-sm"><Checkbox checked={causes.includes(c)} onCheckedChange={(v) => setCauses((x) => (v === true ? [...x, c] : x.filter((y) => y !== c)))} />{h.causes[c]}</label>)}</div>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-medium">{h.findings}
        <textarea rows={4} maxLength={5000} value={findings} onChange={(e) => setFindings(e.target.value)} className="rounded-md border border-line-input bg-surface px-2 py-1.5 text-sm font-normal" /></label>
      <fieldset className="flex flex-col gap-1"><legend className="mb-1 text-sm font-medium">{h.team}</legend>
        <div className="max-h-40 overflow-y-auto rounded-md border border-line p-2">{(people.data?.items ?? []).map((p) => <label key={p.userId} className="flex items-center gap-2 py-0.5 text-sm"><Checkbox checked={team.includes(p.userId)} onCheckedChange={(v) => setTeam((x) => (v === true ? (x.length < 20 ? [...x, p.userId] : x) : x.filter((y) => y !== p.userId)))} />{p.displayName}</label>)}</div>
        <p className="text-xs text-fg-2">{h.teamHelp}</p>
      </fieldset>
    </FormDialog>
  );
}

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
