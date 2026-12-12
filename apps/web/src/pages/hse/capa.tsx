/* One corrective or preventive action in full (ADR-046 phase C; docs/architecture/CAPA_ARCHITECTURE.md): its reference,
   type, priority, place in the hierarchy of controls, the cause it answers, owner and due dates with every request for
   more time and its decision, costs, the criteria by which its effectiveness is judged, the evidence of implementation
   and its history. The safety officers change the details; the owner asks for more time and adds the evidence; an
   extension of a high or critical action is decided by a safety officer other than the one who asked. */
import { createContext, useContext, useState, type ReactNode } from 'react';
import { CalendarClock, FileCheck2, Pencil, X } from 'lucide-react';
import { Badge, Button, Dialog, DialogClose, SheetContent, cn } from '@pax/ui';
import { CAPA_KINDS, CONTROL_LEVELS, PRIORITIES, weakControlsOnly, type CapaKind, type ControlLevel, type Extension, type MocReason, type Priority } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { useT } from '@/lib/i18n';
import { Alert, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { FileChips, FilesInput } from '../forms/files';
import { ACT_TONE, MocFields, PRIO_TONE, STATE_TONE, type HseAction } from './hse';

interface Detail extends HseAction {
  actionType: CapaKind; priority: Priority; controlLevel: ControlLevel | null; causeId: string | null; riskObjective: string | null; responsibleOrg: string | null;
  originalDue: string; extensions: Extension[]; extensionPending: boolean; estimatedCost: number | null; actualCost: number | null; currency: string | null;
  effectivenessCriteria: string | null; effectivenessDue: string | null; evidenceNote: string | null; doneAt: string | null; verifiedAt: string | null;
  residualRisk: 'low' | 'medium' | 'high' | 'critical' | null; reviewedBy: string | null; reviewedAt: string | null;
  mocRequired?: boolean; mocReason?: MocReason | null; mocReference?: string | null;
  files: FileMeta[]; can: { manage: boolean; owner: boolean; steps?: string[] }; names: Record<string, string | null>;
}
/* the API of the action's source module: /hse/actions, /quality/actions */
const BaseCtx = createContext('/hse/actions');
const EXT_TONE = { pending: 'warning', approved: 'success', rejected: 'neutral' } as const;

export function ActionSheet({ id, onClose, base = '/hse/actions' }: { id: string; onClose: () => void; base?: string }) {
  const { t } = useT();
  const r = useResource((signal) => api<Detail>('GET', `${base}/${id}`, { signal }), [id, base], ['hse', 'quality']);
  return (
    <BaseCtx.Provider value={base}><Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent title={t.hse.capa.details} width={620}>
        <div className="flex items-center justify-between border-b border-line px-4 py-2"><span className="text-sm font-medium">{t.hse.capa.details}</span>
          <DialogClose aria-label={t.shell.close} className="rounded-md p-1 text-fg-2 hover:bg-surface-2 hover:text-fg"><X className="size-4" /></DialogClose></div>
        <div className="flex-1 overflow-y-auto p-4 scroll-thin"><Loaded r={r}>{(d) => <Body d={d} />}</Loaded></div>
      </SheetContent>
    </Dialog></BaseCtx.Provider>
  );
}

function Body({ d }: { d: Detail }) {
  const base = useContext(BaseCtx);
  const { t, fmt } = useT();
  const h = t.hse;
  const c = h.capa;
  const toast = useToast();
  const [dlg, setDlg] = useState<null | 'edit' | 'extend' | 'evidence' | { decide: boolean }>(null);
  const name = (u?: string | null) => (u ? d.names[u] ?? '—' : '—');
  const live = d.state ? ['assigned', 'in-progress', 'implemented', 'verified'].includes(d.state) : d.status !== 'verified' && d.status !== 'cancelled';
  const pending = d.extensions.find((e) => e.status === 'pending');
  const weak = weakControlsOnly(d.priority, [d.controlLevel]);
  const money = (n: number | null) => (n === null ? '—' : `${fmt.num(n)}${d.currency ? ` ${d.currency}` : ''}`);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="num text-xs text-fg-2" dir="ltr">{d.reference ?? '—'}</p>
        <h2 className="text-lg font-semibold">{d.title}</h2>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <Badge tone={d.state ? STATE_TONE[d.state] : ACT_TONE[d.status]}>{d.state ? c.states[d.state] : h.actionStatuses[d.status]}</Badge>{d.temporary && <Badge tone="warning">{c.temporary}</Badge>}
          {d.residualRisk && <span className="text-xs text-fg-2">{c.residual}: {c.priorities[d.residualRisk]}</span>}<Badge tone={PRIO_TONE[d.priority]}>{c.priorities[d.priority]}</Badge>
          <span className="text-xs text-fg-2">{c.types[d.actionType]}{d.controlLevel && ` · ${c.controls[d.controlLevel]}`}</span>
          {d.can.manage && live && <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setDlg('edit')}><Pencil className="size-3.5" />{c.edit}</Button>}
        </div>
      </div>
      {weak && <Alert tone="warning">{c.weak}</Alert>}

      <dl className="grid grid-cols-[minmax(140px,auto)_1fr] gap-x-4 gap-y-1.5 text-sm">
        <Row k={c.owner}>{name(d.owner)}{d.responsibleOrg && <span className="text-fg-2"> · {d.responsibleOrg}</span>}</Row>
        <Row k={c.due}><span className={cn('num', d.overdue && 'font-medium text-danger')}>{fmt.date(d.dueOn)}</span>{d.originalDue !== d.dueOn && <span className="text-2xs text-fg-2"> ({c.originalDue}: {fmt.date(d.originalDue)})</span>}</Row>
        {d.riskObjective && <Row k={c.riskObjective}>{d.riskObjective}</Row>}
        <Row k={c.criteria}>{d.effectivenessCriteria ?? '—'}{d.effectivenessDue && <span className="text-2xs text-fg-2">{fmt.sep}{c.effectivenessDue} {fmt.date(d.effectivenessDue)}</span>}</Row>
        {d.mocRequired && <Row k={h.moc.label}>{d.mocReason ? h.moc.reasons[d.mocReason] : '—'} · {d.mocReference ? <span className="num" dir="ltr">{d.mocReference}</span> : <Badge tone="warning">{h.moc.missing}</Badge>}</Row>}
        <Row k={c.estimatedCost}>{money(d.estimatedCost)}</Row>
        <Row k={c.actualCost}>{money(d.actualCost)}</Row>
      </dl>

      <section className="rounded-lg border border-line p-3">
        <div className="mb-2 flex items-center gap-2"><CalendarClock className="size-4 text-fg-2" /><h3 className="text-sm font-medium">{c.extensions}</h3>
          {live && (d.state ? ['assigned', 'in-progress'].includes(d.state) : d.status === 'open') && !pending && (d.can.owner || d.can.manage) && <Button size="sm" variant="secondary" className="ms-auto" onClick={() => setDlg('extend')}>{c.askMore}</Button>}</div>
        {d.extensions.length === 0 ? <p className="text-xs text-fg-2">{c.noExtensions}</p> : <ol className="flex flex-col gap-1.5 text-xs">{[...d.extensions].reverse().map((e) => (
          <li key={e.id} className="rounded-md bg-surface-2 px-2 py-1.5">
            <p className="flex flex-wrap items-center gap-1.5"><span className="num">{fmt.date(e.from)} → {fmt.date(e.to)}</span><Badge tone={EXT_TONE[e.status]}>{c.extStates[e.status]}</Badge><span className="text-fg-2">{name(e.by)}{fmt.sep}{fmt.dateTime(e.at)}</span></p>
            <p className="mt-0.5">{e.reason}</p>
            {e.decidedBy && e.status !== 'pending' && <p className="text-2xs text-fg-2">{name(e.decidedBy)}{fmt.sep}{fmt.dateTime(e.decidedAt ?? null)}{e.note && `${fmt.sep}${e.note}`}</p>}
            {e.status === 'pending' && d.can.manage && <div className="mt-1 flex gap-1.5"><Button size="sm" onClick={() => setDlg({ decide: true })}>{c.approve}</Button><Button size="sm" variant="ghost" onClick={() => setDlg({ decide: false })}>{c.rejectExt}</Button></div>}
          </li>))}</ol>}
        <p className="mt-2 text-2xs text-fg-2">{c.extHelp}</p>
      </section>

      <section className="rounded-lg border border-line p-3">
        <div className="mb-2 flex items-center gap-2"><FileCheck2 className="size-4 text-fg-2" /><h3 className="text-sm font-medium">{c.evidence}</h3>
          {live && (d.can.owner || d.can.manage) && <Button size="sm" variant="secondary" className="ms-auto" onClick={() => setDlg('evidence')}>{t.common.edit}</Button>}</div>
        {d.evidenceNote && <p className="text-sm">{d.evidenceNote}</p>}
        {d.files.length > 0 ? <div className="mt-1"><FileChips ids={d.files.map((f) => f.id)} meta={Object.fromEntries(d.files.map((f) => [f.id, f]))} href={(f) => `/api/v1${base}/${d.id}/files/${f}`} /></div> : !d.evidenceNote && <p className="text-xs text-fg-2">—</p>}
        {(d.priority === 'high' || d.priority === 'critical') && <p className="mt-2 text-2xs text-fg-2">{c.evidenceHelp}</p>}
      </section>

      <section>
        <h3 className="mb-1 text-sm font-medium">{c.history}</h3>
        {d.history.length === 0 ? <p className="text-xs text-fg-2">—</p> : <ol className="flex flex-col gap-1 text-xs">{[...d.history].reverse().map((x, i) => (
          <li key={i} className="rounded-md bg-surface-2 px-2 py-1"><span className="num text-fg-2">{fmt.dateTime(x.at)}</span>{fmt.sep}{name(x.by)}{fmt.sep}<b>{h.steps[x.step as keyof typeof h.steps] ?? x.step}</b>{x.note && `: ${x.note}`}</li>))}</ol>}
      </section>

      {dlg === 'edit' && <EditDialog d={d} onClose={() => setDlg(null)} />}
      {dlg === 'extend' && <ExtendDialog d={d} onClose={() => setDlg(null)} />}
      {dlg === 'evidence' && <EvidenceDialog d={d} onClose={() => setDlg(null)} />}
      {typeof dlg === 'object' && dlg && <DecideDialog d={d} approve={dlg.decide} onClose={() => setDlg(null)} onError={(m) => toast(m, 'danger')} />}
    </div>
  );
}

function Row({ k, children }: { k: string; children: ReactNode }) { return <><dt className="text-fg-2">{k}</dt><dd>{children}</dd></>; }

function useSubmit() {
  const { t } = useT();
  const toast = useToast();
  return async (f: () => Promise<unknown>) => { try { await f(); invalidate('hse'); toast(t.common.saved); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); throw e; } };
}

function EditDialog({ d, onClose }: { d: Detail; onClose: () => void }) {
  const base = useContext(BaseCtx);
  const { t } = useT();
  const c = t.hse.capa;
  const submit = useSubmit();
  const [title, setTitle] = useState(d.title);
  const [type, setType] = useState<CapaKind>(d.actionType);
  const [priority, setPriority] = useState<Priority>(d.priority);
  const [control, setControl] = useState<ControlLevel | ''>(d.controlLevel ?? '');
  const [riskObjective, setRiskObjective] = useState(d.riskObjective ?? '');
  const [org, setOrg] = useState(d.responsibleOrg ?? '');
  const [est, setEst] = useState(d.estimatedCost === null ? '' : String(d.estimatedCost));
  const [act, setAct] = useState(d.actualCost === null ? '' : String(d.actualCost));
  const [currency, setCurrency] = useState(d.currency ?? '');
  const [criteria, setCriteria] = useState(d.effectivenessCriteria ?? '');
  const [effDue, setEffDue] = useState(d.effectivenessDue ?? '');
  const [moc, setMoc] = useState<MocReason | ''>(d.mocRequired ? d.mocReason ?? 'process' : '');
  const [mocRef, setMocRef] = useState(d.mocReference ?? '');
  const num = (s: string) => (s.trim() === '' ? null : Math.max(0, Number(s.replace(/[^\d.]/g, '')) || 0));
  const cur = currency.trim().toUpperCase();
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={c.edit} submitLabel={t.common.save} wide canSubmit={title.trim().length >= 3 && (cur === '' || /^[A-Z]{3}$/.test(cur))}
      onSubmit={() => submit(() => api('PUT', `${base}/${d.id}`, { body: { title: title.trim(), actionType: type, priority, controlLevel: control || null, causeId: d.causeId, riskObjective: riskObjective.trim() || null, responsibleOrg: org.trim() || null,
        estimatedCost: num(est), actualCost: num(act), currency: cur || null, effectivenessCriteria: criteria.trim() || null, effectivenessDue: effDue || null, mocRequired: !!moc, mocReason: moc || null, mocReference: mocRef.trim() || null } }))}>
      <TextField label={t.hse.actionTitle} value={title} onChange={setTitle} maxLength={300} />
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label={c.type} value={type} onChange={(v) => setType(v as CapaKind)} options={CAPA_KINDS.map((k) => ({ value: k, label: c.types[k] }))} />
        <SelectField label={c.priority} value={priority} onChange={(v) => setPriority(v as Priority)} options={PRIORITIES.map((k) => ({ value: k, label: c.priorities[k] }))} />
        <SelectField label={c.control} value={control} onChange={(v) => setControl(v as ControlLevel | '')} options={[{ value: '', label: '—' }, ...CONTROL_LEVELS.map((k) => ({ value: k, label: c.controls[k] }))]} />
      </div>
      {control !== '' && weakControlsOnly(priority, [control]) && <Alert tone="warning">{c.weak}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={c.riskObjective} value={riskObjective} onChange={setRiskObjective} maxLength={1000} optional />
        <TextField label={c.responsibleOrg} value={org} onChange={setOrg} maxLength={200} optional />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label={c.estimatedCost} value={est} onChange={setEst} inputMode="numeric" dir="ltr" optional />
        <TextField label={c.actualCost} value={act} onChange={setAct} inputMode="numeric" dir="ltr" optional />
        <TextField label={c.currency} value={currency} onChange={setCurrency} maxLength={3} dir="ltr" placeholder="EUR" optional />
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
        <TextField label={c.criteria} hint={c.criteriaHelp} value={criteria} onChange={setCriteria} maxLength={1000} optional />
        <TextField label={c.effectivenessDue} type="date" dir="ltr" value={effDue} onChange={setEffDue} optional />
      </div>
      <MocFields reason={moc} onReason={setMoc} reference={mocRef} onReference={setMocRef} />
    </FormDialog>
  );
}

function ExtendDialog({ d, onClose }: { d: Detail; onClose: () => void }) {
  const base = useContext(BaseCtx);
  const { t } = useT();
  const c = t.hse.capa;
  const submit = useSubmit();
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={c.askMore} description={c.extHelp} submitLabel={c.askMore} canSubmit={!!to && to > d.dueOn && reason.trim().length >= 5}
      onSubmit={() => submit(() => api('POST', `${base}/${d.id}/extension`, { body: { to, reason: reason.trim() } }))}>
      <TextField label={c.newDue} type="date" dir="ltr" value={to} onChange={setTo} />
      <TextField label={c.reason} value={reason} onChange={setReason} maxLength={1000} />
    </FormDialog>
  );
}

function DecideDialog({ d, approve, onClose }: { d: Detail; approve: boolean; onClose: () => void; onError: (m: string) => void }) {
  const base = useContext(BaseCtx);
  const { t } = useT();
  const c = t.hse.capa;
  const submit = useSubmit();
  const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={approve ? c.approve : c.rejectExt} description={c.extHelp} submitLabel={approve ? c.approve : c.rejectExt} canSubmit={approve || note.trim().length >= 3}
      onSubmit={() => submit(() => api('POST', `${base}/${d.id}/extension/decide`, { body: { approve, note: note.trim() || null } }))}>
      <TextField label={t.hse.caseUi.note} value={note} onChange={setNote} maxLength={1000} optional={approve} />
    </FormDialog>
  );
}

function EvidenceDialog({ d, onClose }: { d: Detail; onClose: () => void }) {
  const base = useContext(BaseCtx);
  const { t } = useT();
  const c = t.hse.capa;
  const submit = useSubmit();
  const [ids, setIds] = useState(d.files.map((f) => f.id));
  const [meta, setMeta] = useState<Record<string, FileMeta>>(() => Object.fromEntries(d.files.map((f) => [f.id, f])));
  const [note, setNote] = useState(d.evidenceNote ?? '');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={c.evidence} description={c.evidenceHelp} submitLabel={c.saveEvidence}
      onSubmit={() => submit(() => api('PUT', `${base}/${d.id}/evidence`, { body: { fileIds: ids, note: note.trim() || null } }))}>
      <TextField label={c.evidenceNote} value={note} onChange={setNote} maxLength={1000} optional />
      <FilesInput value={ids} onChange={setIds} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} max={10} />
    </FormDialog>
  );
}
