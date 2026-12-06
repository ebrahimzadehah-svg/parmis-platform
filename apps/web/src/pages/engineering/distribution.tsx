/* The distribution of issued documents, E-2f (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 14): the project's
   distribution matrix, the copies a transmittal made (with each receipt), who holds which revision of a document, and a
   colleague's own copies, which they acknowledge and which stop opening once superseded. */
import { useState } from 'react';
import { CheckCircle2, Plus, Share2 } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, cn, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import type { Person } from '@/lib/types';
import { Alert, FormDialog, SelectField, TextField, shownError } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { FileChips } from '../forms/files';
import { Loaded, PageHeader } from '../common';
import { engError } from './engineering';

type Purpose = 'IFI' | 'IFR' | 'IFA' | 'IFC' | 'ABD';
const PURPOSES: Purpose[] = ['IFI', 'IFR', 'IFA', 'IFC', 'ABD'];
type Role = 'action' | 'information'; type Medium = 'electronic' | 'paper' | 'both';
export type CopyState = 'awaiting' | 'acknowledged' | 'superseded';
interface Rule { id: string; discipline: string | null; docType: string | null; purposes: Purpose[]; userId: string | null; name: string | null; role: Role; medium: Medium; copies: number | null }
export interface Copy { id: string; revisionId: string; userId: string | null; name: string | null; role: Role; medium: Medium; copies: number | null; sentOn: string | null; ackOn: string | null; supersededOn: string | null; state: CopyState;
  number?: string; title?: string; rev?: string; transmittal?: string | null; supersededByRev?: string | null; ackRef?: string | null; version?: number; documentId?: string }
const STATE_TONE: Record<CopyState, Tone> = { awaiting: 'warning', acknowledged: 'success', superseded: 'neutral' };

export function CopyBadge({ state }: { state: CopyState }) {
  const { t } = useT();
  return <span data-copy-state={state}><Badge tone={STATE_TONE[state]}>{t.eng.dist.states[state]}</Badge></span>;
}
function usePeopleList() {
  return useResource((signal) => api<{ items: Person[] }>('GET', '/company-core/people', { signal }), [], ['members']);
}

/* ---------------------------------------------------------------- the matrix */
export function DistributionView({ projectId, disciplines, docTypes }: { projectId: string; disciplines: string[]; docTypes: string[] }) {
  const { t, fmt } = useT();
  const E = t.eng; const D = E.dist;
  const r = useResource((signal) => api<{ items: Rule[]; names: Record<string, string | null>; can: { manage: boolean } }>('GET', `/engineering/projects/${projectId}/distribution`, { signal }), [projectId], ['engineering']);
  const [editing, setEditing] = useState<Rule | 'new' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Loaded r={r}>{(d) => (
      <Panel flush title={D.title} icon={<Share2 className="size-4" />} actions={d.can.manage ? <Button size="sm" onClick={() => setEditing('new')} data-dist-add><Plus className="size-3.5" />{D.add}</Button> : undefined}>
        <p className="border-b border-line px-4 py-2 text-xs text-fg-2">{D.intro}</p>
        {err && <div className="px-4 pt-2"><Alert>{err}</Alert></div>}
        {d.items.length === 0 ? <EmptyState title={D.none} /> : (
          <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[720px] text-sm" data-dist-rules>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{D.recipient}</th><th>{D.discipline}</th><th>{D.docType}</th><th>{D.purposes}</th><th>{D.role}</th><th>{D.medium}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">{d.items.map((x) => {
              const who = x.userId ? (d.names[x.userId] ?? '—') : x.name ?? '—';
              return (
                <tr key={x.id} className="[&>td]:px-3 [&>td]:py-1.5" data-dist-rule={who}>
                  <td>{who}{!x.userId && <span className="ms-1 text-2xs text-fg-3">({D.outside})</span>}</td>
                  <td className="text-xs">{x.discipline ?? D.any}</td>
                  <td className="text-xs">{x.docType ? (E.types as Record<string, string>)[x.docType] ?? x.docType : D.any}</td>
                  <td className="num text-xs" dir="ltr">{x.purposes.length ? x.purposes.join(', ') : <span dir="auto">{D.anyPurpose}</span>}</td>
                  <td><Badge tone={x.role === 'action' ? 'info' : 'neutral'}>{D.roles[x.role]}</Badge></td>
                  <td className="text-xs">{D.media[x.medium]}{x.copies ? ` × ${fmt.num(x.copies)}` : ''}</td>
                  <td className="whitespace-nowrap text-end">{d.can.manage && <>
                    <button type="button" className="text-xs text-fg-2 hover:text-fg" onClick={() => setEditing(x)}>{D.edit}</button>
                    <button type="button" className="ms-3 text-xs text-fg-2 hover:text-danger" data-dist-remove onClick={async () => { setErr(null); try { await api('DELETE', `/engineering/distribution/${x.id}`); invalidate('engineering'); } catch (e) { setErr(engError(t, e)); } }}>{D.remove}</button>
                  </>}</td>
                </tr>);
            })}</tbody>
          </table></div>
        )}
        {editing && <RuleDialog projectId={projectId} rule={editing === 'new' ? null : editing} disciplines={disciplines} docTypes={docTypes} onClose={() => setEditing(null)} />}
      </Panel>
    )}</Loaded>
  );
}

function RuleDialog({ projectId, rule, disciplines, docTypes, onClose }: { projectId: string; rule: Rule | null; disciplines: string[]; docTypes: string[]; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng; const D = E.dist;
  const people = usePeopleList();
  const [kind, setKind] = useState<'colleague' | 'outside'>(rule && !rule.userId ? 'outside' : 'colleague');
  const [userId, setUserId] = useState(rule?.userId ?? ''); const [name, setName] = useState(rule?.name ?? '');
  const [discipline, setDiscipline] = useState(rule?.discipline ?? ''); const [docType, setDocType] = useState(rule?.docType ?? '');
  const [purposes, setPurposes] = useState<Purpose[]>(rule?.purposes ?? ['IFC']);
  const [role, setRole] = useState<Role>(rule?.role ?? 'information'); const [medium, setMedium] = useState<Medium>(rule?.medium ?? 'electronic');
  const [copies, setCopies] = useState(rule?.copies ? String(rule.copies) : '');
  const [err, setErr] = useState<string | null>(null);
  const paper = medium !== 'electronic';
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={rule ? D.edit : D.add} submitLabel={t.common.save} canSubmit={kind === 'colleague' ? !!userId : !!name.trim()}
      onSubmit={async () => {
        setErr(null);
        const body = { discipline: discipline || null, docType: docType || null, purposes, recipientUserId: kind === 'colleague' ? userId : null, recipientName: kind === 'outside' ? name.trim() : null, role, medium, copies: paper ? Number(copies || 0) : null };
        try { await api(rule ? 'PUT' : 'POST', rule ? `/engineering/projects/${projectId}/distribution/${rule.id}` : `/engineering/projects/${projectId}/distribution`, { body }); invalidate('engineering'); onClose(); }
        catch (e) { setErr(engError(t, e)); throw shownError(e); }
      }}>
      <fieldset className="grid gap-1" data-dist-kind><legend className="mb-1 text-xs text-fg-2">{D.recipient}</legend>
        {(['colleague', 'outside'] as const).map((k) => <label key={k} className="flex items-center gap-2 text-sm"><input type="radio" name="dist-kind" checked={kind === k} onChange={() => setKind(k)} />{D[k]}</label>)}
      </fieldset>
      {kind === 'colleague'
        ? <SelectField label={D.pick} value={userId} onChange={setUserId} options={[{ value: '', label: '—' }, ...(people.data?.items ?? []).map((p) => ({ value: p.userId, label: p.displayName ?? '—' }))]} />
        : <TextField label={D.outsideName} value={name} onChange={setName} maxLength={200} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={D.discipline} value={discipline} onChange={setDiscipline} options={[{ value: '', label: D.any }, ...disciplines.map((x) => ({ value: x, label: x }))]} />
        <SelectField label={D.docType} value={docType} onChange={setDocType} options={[{ value: '', label: D.any }, ...docTypes.map((x) => ({ value: x, label: (E.types as Record<string, string>)[x] ?? x }))]} />
      </div>
      <fieldset className="grid gap-1" data-dist-purposes><legend className="mb-1 text-xs text-fg-2">{D.purposes} <span className="text-fg-3">({D.anyPurpose}: —)</span></legend>
        <div className="flex flex-wrap gap-3">{PURPOSES.map((p) => <label key={p} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={purposes.includes(p)} onChange={(e) => setPurposes((x) => (e.target.checked ? [...x, p] : x.filter((y) => y !== p)))} /><span dir="ltr">{p}</span><span className="text-2xs text-fg-3">{(E.purposes as Record<string, string>)[p]}</span></label>)}</div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label={D.role} value={role} onChange={(v) => setRole(v as Role)} options={(['action', 'information'] as const).map((v) => ({ value: v, label: D.roles[v] }))} />
        <SelectField label={D.medium} value={medium} onChange={(v) => setMedium(v as Medium)} options={(['electronic', 'paper', 'both'] as const).map((v) => ({ value: v, label: D.media[v] }))} />
        {paper && <TextField label={D.copies} value={copies} onChange={(v) => setCopies(v.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" dir="ltr" />}
      </div>
      {err && <Alert>{err}</Alert>}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- a transmittal's copies */
export function TransmittalCopies({ transmittalId }: { transmittalId: string }) {
  const { t, fmt } = useT();
  const D = t.eng.dist;
  const r = useResource((signal) => api<{ items: Copy[]; names: Record<string, string | null>; can: { record: boolean } }>('GET', `/engineering/transmittals/${transmittalId}/copies`, { signal }), [transmittalId], ['engineering']);
  const [recording, setRecording] = useState<Copy | null>(null);
  return (
    <Loaded r={r}>{(d) => (
      <Panel flush title={D.panel} icon={<Share2 className="size-4" />}>
        {d.items.length === 0 ? <p className="px-4 py-3 text-sm text-fg-2" data-copies-none>{D.panelNone}</p> : (
          <div className="overflow-x-auto scroll-thin"><table className="w-full text-sm" data-tr-copies>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{D.recipient}</th><th>{t.eng.cols.number}</th><th className="hidden sm:table-cell">{D.role}</th><th>{D.state}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">{d.items.map((c) => {
              const who = c.userId ? (d.names[c.userId] ?? '—') : c.name ?? '—';
              return (
                <tr key={c.id} className="[&>td]:px-3 [&>td]:py-1.5" data-tr-copy={`${who}|${c.number}`}>
                  <td>{who}<span className="block text-2xs text-fg-3">{D.media[c.medium]}{c.copies ? ` × ${fmt.num(c.copies)}` : ''}</span></td>
                  <td className="num whitespace-nowrap text-xs" dir="ltr">{c.number} <span className="text-fg-3">{c.rev}</span></td>
                  <td className="hidden text-xs sm:table-cell">{D.roles[c.role]}</td>
                  <td><CopyBadge state={c.state} />{c.ackOn && <span className="ms-1 text-2xs text-fg-3">{fill(D.ackedOn, { d: fmt.date(c.ackOn) })}</span>}{c.ackRef && <span className="ms-1 text-2xs text-fg-3" dir="auto">{c.ackRef}</span>}</td>
                  <td className="text-end">{d.can.record && !c.userId && c.state === 'awaiting' && <Button size="sm" variant="ghost" onClick={() => setRecording(c)} data-record-receipt>{D.recordAck}</Button>}</td>
                </tr>);
            })}</tbody>
          </table></div>
        )}
        {recording && <ReceiptDialog copy={recording} onClose={() => setRecording(null)} />}
      </Panel>
    )}</Loaded>
  );
}
function ReceiptDialog({ copy, onClose }: { copy: Copy; onClose: () => void }) {
  const { t } = useT();
  const D = t.eng.dist;
  const [on, setOn] = useState(new Date().toISOString().slice(0, 10)); const [ref, setRef] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={`${D.recordAck} — ${copy.name ?? ''}`} submitLabel={D.recordAck} canSubmit={!!on}
      onSubmit={async () => {
        setErr(null);
        try { await api('POST', `/engineering/copies/${copy.id}/ack`, { body: { ackOn: on, ref: ref.trim() || null, expectedVersion: copy.version } }); invalidate('engineering'); onClose(); }
        catch (e) { setErr(engError(t, e)); throw shownError(e); }
      }}>
      <TextField label={D.ackOn} type="date" value={on} onChange={setOn} dir="ltr" />
      <TextField label={D.ackRef} value={ref} onChange={setRef} maxLength={120} optional />
      {err && <Alert>{err}</Alert>}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- who holds which revision of a document */
export function DocumentCopies({ copies, revs, names }: { copies: Copy[]; revs: { id: string; code: string }[]; names: Record<string, string | null> }) {
  const { t, fmt } = useT();
  const D = t.eng.dist;
  if (!copies.length) return null;
  return (
    <Panel flush title={D.holders} icon={<Share2 className="size-4" />}>
      <ul className="divide-y divide-line" data-doc-copies>{copies.map((c) => {
        const who = c.userId ? (names[c.userId] ?? '—') : c.name ?? '—';
        return (
          <li key={c.id} className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm', c.state === 'superseded' && 'text-fg-3')} data-doc-copy={who}>
            <span className="flex-1">{who} <span className="text-2xs text-fg-3">{D.roles[c.role]} · {D.media[c.medium]}{c.copies ? ` × ${fmt.num(c.copies)}` : ''}</span></span>
            <span className="num text-xs" dir="ltr">{fill(t.eng.rev, { c: revs.find((r) => r.id === c.revisionId)?.code ?? '' })}</span>
            <CopyBadge state={c.state} />
          </li>);
      })}</ul>
    </Panel>
  );
}

/* ---------------------------------------------------------------- my copies (no engineering right needed) */
export function MyCopiesPage() {
  const { t, fmt } = useT();
  const D = t.eng.dist;
  const r = useResource((signal) => api<{ items: (Copy & { project: { code: string; name: string } | null; files: FileMeta[] })[] }>('GET', '/engineering/copies/mine', { signal }), [], ['engineering']);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Shell crumbs={[{ label: D.mine }]}>
      <PageHeader title={D.mine} sub={D.mineSub} />
      {err && <div className="mb-3"><Alert>{err}</Alert></div>}
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={D.mineNone} /> : (
        <ul className="grid gap-3" data-my-copies>{d.items.map((c) => (
          <li key={c.id} className={cn('rounded-2xl border border-line bg-surface p-4', c.state === 'superseded' && 'opacity-70')} data-my-copy={`${c.number}|${c.rev}`}>
            {/* DEF-075: on a phone the document comes first, its state and receipt below it */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-x-3">
              <div className="min-w-0 flex-1">
                <p className="text-2xs text-fg-3">{c.project ? `${c.project.code} — ${c.project.name}` : ''}{c.transmittal ? ` · ${fill(D.from, { t: c.transmittal })}` : ''}</p>
                <p className="font-medium"><bdi className="num" dir="ltr">{c.number}</bdi> <span className="num text-xs text-fg-2" dir="ltr">{fill(t.eng.rev, { c: c.rev ?? '' })}</span></p>
                <p className="text-sm text-fg-2">{c.title}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={c.role === 'action' ? 'info' : 'neutral'}>{D.roles[c.role]}</Badge>
                <CopyBadge state={c.state} />
                {c.state === 'awaiting' && <Button size="sm" data-ack onClick={async () => { setErr(null); try { await api('POST', `/engineering/copies/${c.id}/ack`, { body: { expectedVersion: c.version } }); invalidate('engineering'); } catch (e) { setErr(engError(t, e)); } }}><CheckCircle2 className="size-3.5" />{D.ack}</Button>}
              </div>
            </div>
            {c.state === 'superseded'
              ? <p className="mt-2 text-sm text-danger" data-do-not-use>{fill(D.doNotUse, { r: c.supersededByRev ?? '' })}</p>
              : <div className="mt-3"><FileChips ids={c.files.map((f) => f.id)} meta={Object.fromEntries(c.files.map((f) => [f.id, f]))} href={(f) => `/api/v1/engineering/copies/${c.id}/files/${f}`} /></div>}
            {c.ackOn && <p className="mt-2 text-2xs text-fg-3">{fill(D.ackedOn, { d: fmt.date(c.ackOn) })}</p>}
          </li>))}</ul>
      )}</Loaded>
    </Shell>
  );
}
