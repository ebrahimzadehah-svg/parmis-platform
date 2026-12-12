/* Quality assurance and control of a project or a site (ADR-049; docs/modules/QUALITY_DESIGN.md): the dossier of each work, its
   inspection and test plan with hold points, inspection requests and their results, nonconformities and the punch list.
   The rules are the server's (@pax/domain quality.ts); this page shows them and asks for the steps. */
import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardCheck, FileWarning, ListChecks, Lock, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Badge, Button, CaseHero, Checkbox, cn, Dialog, DialogClose, EmptyState, HeroFact, KpiTile, NextActionCard, Panel, Segmented, SheetContent, StageRail, type Tone } from '@pax/ui';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import { RowButton } from '@/lib/row-link';
import { Alert, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { usePeopleList } from '../forms/fields';
import { FilesInput, FileChips } from '../forms/files';
import { ActionTable, NewActionDialog, type HseAction } from '../hse/hse';
import { AuditsView, ChecklistsView, CopqTile, ReceivingView } from './records';

type PointType = 'H' | 'W' | 'R' | 'I';
type Result = 'accepted' | 'accepted-with-comments' | 'rejected';
type NcrState = 'open' | 'proposed' | 'approved' | 'implemented' | 'verified' | 'closed' | 'void';
type PunchState = 'open' | 'ready' | 'closed' | 'void';
/* ADR-089: a reference document in engineering, as it is now */
interface RefDoc { number: string; title: string; currentRevisionId: string | null; currentCode: string | null; usable: boolean }
interface Point { id: string; seq: number; type: PointType; title: string; active: boolean; reference: string | null; referenceDocumentId?: string | null; criteria: string | null; responsible: string | null; record: string | null; workKey: string; status?: 'pending' | 'requested' | 'passed' | 'failed' }
interface Inspection { id: string; number: string | null; workKey: string; workItemId: string | null; workLabel: string | null; pointIds: string[]; location: string | null; plannedAt: string | null; state: 'requested' | 'inspected' | 'cancelled'; result: Result | null; round: number; previousId: string | null; holdOverride: string | null; requestedBy: string; requestedAt: string; inspectorName: string | null; inspectorOrg: string | null; inspectedAt: string | null; comments: string | null }
interface Ncr { id: string; number: string | null; workKey: string; title: string; severity: 'minor' | 'major' | 'critical'; source: string; state: NcrState; raisedBy: string; raisedAt: string; disposition: string | null }
interface Punch { id: string; number: string | null; workKey: string; area: string | null; category: 'A' | 'B' | 'C'; description: string; owner: string | null; ownerName: string | null; dueOn: string | null; state: PunchState; overdue: boolean }
interface Work { key: string; workItemId: string | null; label: string; number: string | null; unassigned?: boolean; dossier: { points: number; passed: number; failed: number; requested: number; holdsOpen: number; ncrOpen: number; punchOpen: Record<'A' | 'B' | 'C', number>; ready: boolean; missing: string[] } }
interface Register {
  works: Work[]; points: Point[]; inspections: Inspection[]; ncrs: Ncr[]; punch: Punch[]; me: string; names: Record<string, string | null>;
  references?: Record<string, RefDoc>; staleInspections?: string[];
  indicators: { firstTimePass: number | null; inspections: number; awaiting: number; ncrOpen: number; ncrBySeverity: Record<string, number>; ncrMedianDaysOpen: number | null; ncrMedianDaysToClose: number | null; punchOpen: Record<'A' | 'B' | 'C', number>; punchOldestDays: number | null };
  can: { view: boolean; request: boolean; manage: boolean; independent: boolean };
}
export const NCR_TONE: Record<NcrState, Tone> = { open: 'danger', proposed: 'warning', approved: 'info', implemented: 'info', verified: 'accent', closed: 'success', void: 'neutral' };
const RESULT_TONE: Record<Result, Tone> = { accepted: 'success', 'accepted-with-comments': 'info', rejected: 'danger' };
const POINT_TONE: Record<string, Tone> = { pending: 'neutral', requested: 'warning', passed: 'success', failed: 'danger' };
const SEV_TONE: Record<string, Tone> = { minor: 'neutral', major: 'warning', critical: 'danger' };

/* the quality tab of a project or of a site: kind is 'projects' or 'units' */
export function QualityPage({ kind, id }: { kind: 'projects' | 'units'; id: string }) {
  const { t, fmt } = useT();
  const q = t.quality;
  const base = `/quality/${kind}/${id}`;
  const r = useResource((signal) => api<Register>('GET', base, { signal }), [base], ['quality', 'hse']);
  const [view, setView] = useState<'works' | 'inspections' | 'ncrs' | 'punch' | 'checklists' | 'audits' | 'receiving'>('works');
  const [dlg, setDlg] = useState<null | 'ncr' | 'punch' | 'work'>(null);
  const [work, setWork] = useState<Work | null>(null);
  return (
    <Loaded r={r}>{(d) => {
      const i = d.indicators;
      const workName = (k: string) => { const w = d.works.find((x) => x.key === k); return w?.unassigned || k === 'l:' ? q.unassigned : w ? `${w.number ? `${w.number} ` : ''}${w.label}` : k.slice(2); };
      return (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiTile label={q.ftp} value={i.firstTimePass === null ? '—' : `${fmt.num(i.firstTimePass)}%`} sub={fill(q.ofInspections, { n: fmt.num(i.inspections) })} tone={i.firstTimePass !== null && i.firstTimePass < 80 ? 'warning' : undefined} />
            <KpiTile label={q.awaiting} value={fmt.num(i.awaiting)} />
            <KpiTile label={q.ncrOpen} value={fmt.num(i.ncrOpen)} sub={i.ncrMedianDaysOpen === null ? undefined : fill(q.medianOpen, { n: fmt.num(i.ncrMedianDaysOpen) })} tone={i.ncrBySeverity.critical ? 'danger' : i.ncrOpen ? 'warning' : undefined} />
            <KpiTile label={q.punchOpen} value={fmt.num(i.punchOpen.A + i.punchOpen.B + i.punchOpen.C)} sub={`A ${fmt.num(i.punchOpen.A)}${fmt.sep}B ${fmt.num(i.punchOpen.B)}${fmt.sep}C ${fmt.num(i.punchOpen.C)}`} tone={i.punchOpen.A ? 'warning' : undefined} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented ariaLabel={q.title} value={view} onChange={(v) => setView(v as typeof view)} options={(['works', 'inspections', 'checklists', 'ncrs', 'punch', 'audits', 'receiving'] as const).map((k) => ({ value: k, label: q.views[k] }))} />
            <div className="ms-auto flex gap-2">
              {d.can.manage && view === 'works' && <Button size="sm" variant="secondary" onClick={() => setDlg('work')}><Plus className="size-3.5" />{q.newPlan}</Button>}
              {d.can.request && <Button size="sm" variant="secondary" onClick={() => setDlg('ncr')}><FileWarning className="size-3.5" />{q.raiseNcr}</Button>}
              {d.can.request && <Button size="sm" variant="secondary" onClick={() => setDlg('punch')}><ListChecks className="size-3.5" />{q.addPunch}</Button>}
            </div>
          </div>

          {view === 'works' && <Panel flush title={q.works}>
            {d.works.length === 0 ? <EmptyState title={q.noWorks} /> : (
              <table className="w-full text-sm"><thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{q.work}</th><th>{q.points}</th><th>{q.holds}</th><th>NCR</th><th>{q.punch}</th><th>{q.dossier}</th></tr></thead>
                <tbody className="divide-y divide-line">{d.works.map((w) => (
                  <tr key={w.key} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-2" onClick={() => setWork(w)}>
                    <td>{w.unassigned ? <RowButton onOpen={() => setWork(w)}><span className="italic text-fg-2" title={q.unassignedHint} data-unassigned-work>{q.unassigned}</span></RowButton> : <RowButton onOpen={() => setWork(w)}>{w.number && <span className="num me-1 text-xs text-fg-2" dir="ltr">{w.number}</span>}{w.label}</RowButton>}</td>
                    <td className="num">{w.dossier.points ? `${fmt.num(w.dossier.passed)} / ${fmt.num(w.dossier.points)}` : <span className="text-fg-3">{q.noPlan}</span>}</td>
                    <td>{w.dossier.holdsOpen ? <Badge tone="warning" icon={<Lock className="size-3" />}>{fmt.num(w.dossier.holdsOpen)}</Badge> : '—'}</td>
                    <td className={cn('num', w.dossier.ncrOpen > 0 && 'font-medium text-danger')}>{fmt.num(w.dossier.ncrOpen)}</td>
                    <td className="num">{fmt.num(w.dossier.punchOpen.A + w.dossier.punchOpen.B + w.dossier.punchOpen.C)}</td>
                    <td>{w.dossier.ready ? <Badge tone="success" icon={<CheckCircle2 className="size-3" />}>{q.ready}</Badge> : <span className="text-2xs text-fg-2">{w.dossier.missing.map((m) => (q.missing as Record<string, string>)[m]).join('، ')}</span>}</td>
                  </tr>))}</tbody></table>
            )}
          </Panel>}

          {view === 'inspections' && <Panel flush title={q.views.inspections}>
            {d.inspections.length === 0 ? <EmptyState title={q.noInspections} /> : (
              <ul className="divide-y divide-line">{d.inspections.map((x) => <InspectionRow key={x.id} base={base} x={x} d={d} workName={workName(x.workKey)} />)}</ul>
            )}
          </Panel>}

          {view === 'ncrs' && <div className="max-w-sm"><CopqTile base={base} /></div>}
          {view === 'ncrs' && <Panel flush title={q.views.ncrs}>
            {d.ncrs.length === 0 ? <EmptyState title={q.noNcrs} /> : (
              <ul className="divide-y divide-line">{d.ncrs.map((n) => (
                <li key={n.id}><a href={`#/quality/ncr/${n.id}`} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm hover:bg-surface-2/60">
                  <span className="num text-xs text-fg-2" dir="ltr">{n.number}</span><span className="flex-1 font-medium">{n.title}</span>
                  <span className="text-2xs text-fg-2">{workName(n.workKey)}</span><Badge tone={SEV_TONE[n.severity]}>{q.severities[n.severity]}</Badge><Badge tone={NCR_TONE[n.state]}>{q.ncrStates[n.state]}</Badge>
                </a></li>))}</ul>
            )}
          </Panel>}

          {view === 'punch' && <PunchList d={d} workName={workName} />}
          {view === 'checklists' && <ChecklistsView base={base} />}
          {view === 'audits' && <AuditsView base={base} />}
          {view === 'receiving' && <ReceivingView base={base} />}

          {dlg === 'ncr' && <NcrDialog base={base} works={d.works} onClose={() => setDlg(null)} />}
          {dlg === 'punch' && <PunchDialog base={base} works={d.works} onClose={() => setDlg(null)} />}
          {dlg === 'work' && <NewWorkDialog onPick={(w) => { setDlg(null); setWork(w); }} works={d.works} onClose={() => setDlg(null)} />}
          {work && <PlanSheet base={base} work={work} can={d.can} onClose={() => setWork(null)} />}
        </div>
      );
    }}</Loaded>
  );
}

function InspectionRow({ base, x, d, workName }: { base: string; x: Inspection; d: Register; workName: string }) {
  const { t, fmt } = useT();
  const q = t.quality;
  const [dlg, setDlg] = useState<null | 'result' | 'again'>(null);
  const pts = x.pointIds.map((id) => d.points.find((p) => p.id === id)).filter(Boolean) as Point[];
  const mine = x.requestedBy === d.me;
  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
      <span className="num text-xs text-fg-2" dir="ltr">{x.number}</span>
      {d.staleInspections?.includes(x.id) && <span data-stale-reference><Badge tone="warning">{q.staleReference}</Badge></span>}
      <span className="flex-1">{workName} · {pts.map((p) => `${p.type} ${p.title}`).join('، ')}{x.round > 1 && <Badge tone="neutral" className="ms-1">{fill(q.round, { n: fmt.num(x.round) })}</Badge>}</span>
      {x.holdOverride && <Badge tone="warning" icon={<Lock className="size-3" />}>{q.override}</Badge>}
      <span className="text-2xs text-fg-2">{d.names[x.requestedBy] ?? ''}{fmt.sep}{fmt.dateTime(x.requestedAt)}</span>
      {x.state === 'requested' ? <Badge tone="warning">{q.waiting}</Badge> : x.state === 'cancelled' ? <Badge tone="neutral">{q.cancelled}</Badge> : <Badge tone={RESULT_TONE[x.result!]}>{q.results[x.result!]}</Badge>}
      {x.state === 'requested' && d.can.manage && !(d.can.independent && mine) && <Button size="sm" onClick={() => setDlg('result')}>{q.recordResult}</Button>}
      {x.state === 'inspected' && x.result === 'rejected' && d.can.request && !d.inspections.some((y) => y.previousId === x.id) && <Button size="sm" variant="secondary" onClick={() => setDlg('again')}>{q.again}</Button>}
      {x.comments && <p className="w-full text-xs text-fg-2">{x.inspectorName && `${x.inspectorName}${x.inspectorOrg ? ` (${x.inspectorOrg})` : ''}: `}{x.comments}</p>}
      {dlg === 'result' && <ResultDialog x={x} onClose={() => setDlg(null)} />}
      {dlg === 'again' && <AgainDialog base={base} x={x} onClose={() => setDlg(null)} />}
    </li>
  );
}

function ResultDialog({ x, onClose }: { x: Inspection; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const [result, setResult] = useState<Result>('accepted');
  const [name, setName] = useState('');
  const [org, setOrg] = useState('');
  const [comments, setComments] = useState('');
  const [ncr, setNcr] = useState(true);
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={`${q.recordResult}: ${x.number}`} submitLabel={t.common.save} canSubmit={result === 'accepted' || comments.trim().length >= 3}
      onSubmit={async () => { const r = await api<{ ncrId: string | null }>('POST', `/quality/inspections/${x.id}/result`, { body: { result, inspectorName: name.trim() || null, inspectorOrg: org.trim() || null, comments: comments.trim() || null, raiseNcr: result === 'rejected' && ncr } }); invalidate('quality'); if (r.ncrId) navigate(`/quality/ncr/${r.ncrId}`); }}>
      <Segmented ariaLabel={q.result} value={result} onChange={(v) => setResult(v as Result)} options={(['accepted', 'accepted-with-comments', 'rejected'] as const).map((k) => ({ value: k, label: q.results[k] }))} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={q.inspector} value={name} onChange={setName} maxLength={200} optional />
        <TextField label={q.inspectorOrg} value={org} onChange={setOrg} maxLength={200} optional />
      </div>
      <TextField label={q.comments} value={comments} onChange={setComments} maxLength={3000} optional={result === 'accepted'} />
      {result === 'rejected' && <label className="flex items-center gap-2 text-sm"><Checkbox checked={ncr} onCheckedChange={(v) => setNcr(v === true)} />{q.raiseNcrToo}</label>}
    </FormDialog>
  );
}

function AgainDialog({ base, x, onClose }: { base: string; x: Inspection; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={q.again} description={q.againHelp} submitLabel={q.request}
      onSubmit={async () => { await api('POST', `${base}/inspections`, { body: { workItemId: x.workItemId, workLabel: x.workLabel, pointIds: x.pointIds, location: x.location, previousId: x.id } }); invalidate('quality'); }}>
      <p className="text-sm">{x.number}</p>
    </FormDialog>
  );
}

/* the plan of one work: its points and their state; quality control edits it; anyone who requests asks for points */
function PlanSheet({ base, work, can, onClose }: { base: string; work: Work; can: Register['can']; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const toast = useToast();
  const r = useResource((signal) => api<{ points: Point[]; inspections: Inspection[]; references?: Record<string, RefDoc> }>('GET', `${base}/plan?work=${encodeURIComponent(work.key)}`, { signal }), [base, work.key], ['quality']);
  const [edit, setEdit] = useState(false);
  const [pick, setPick] = useState<string[]>([]);
  const [override, setOverride] = useState('');
  const [location, setLocation] = useState('');
  const [needOverride, setNeedOverride] = useState(false);
  const body = { workItemId: work.workItemId, workLabel: work.workItemId ? null : work.label };
  /* Q-x: a work measured by place: its acceptance grid, and the part and places picked for the request */
  const acc = useResource((signal) => (work.workItemId ? api<Acceptance>('GET', `${base}/acceptance?work=${work.workItemId}`, { signal }) : Promise.resolve(null)), [base, work.workItemId], ['quality']);
  const [part, setPart] = useState<string | null>(null);
  const [places, setPlaces] = useState<string[]>([]);
  const grid = acc.data && acc.data.trackedBy !== 'quantity' ? acc.data : null;
  const [ncrOn, setNcrOn] = useState(false);
  const [reason, setReason] = useState('');
  /* an accepted place picked means a re-inspection: its reason is asked */
  const reinspecting = !!grid && places.some((x) => grid.cells[`${part ?? '-'}|${x}`] === 'accepted');
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent title={q.plan} width={680}>
        <div className="flex items-center justify-between border-b border-line px-4 py-2"><span className="text-sm font-medium">{q.plan}</span>
          <DialogClose aria-label={t.shell.close} className="rounded-md p-1 text-fg-2 hover:bg-surface-2 hover:text-fg"><X className="size-4" /></DialogClose></div>
        <div className="flex-1 overflow-y-auto p-4 scroll-thin">
          <h2 className="text-lg font-semibold">{work.unassigned ? q.unassigned : <>{work.number && <span className="num me-2 text-sm text-fg-2" dir="ltr">{work.number}</span>}{work.label}</>}</h2>
          <p className="mb-3 text-xs text-fg-2">{work.unassigned ? q.unassignedHint : q.planHelp}</p>
          <Loaded r={r}>{(d) => edit ? <PlanEditor base={base} body={body} points={d.points} onDone={() => setEdit(false)} /> : (
            <div className="flex flex-col gap-3">
              {can.manage && !work.unassigned && <Button size="sm" variant="secondary" className="self-start" onClick={() => setEdit(true)}><Pencil className="size-3.5" />{d.points.length ? q.editPlan : q.newPlan}</Button>}
              {d.points.length === 0 ? <p className="text-sm text-fg-2">{q.noPoints}</p> : (
                <ol className="flex flex-col divide-y divide-line rounded-lg border border-line">{d.points.map((p) => (
                  <li key={p.id} className="flex items-start gap-2 p-2 text-sm">
                    {can.request && (p.status === 'pending' || p.status === 'failed') ? <Checkbox checked={pick.includes(p.id)} onCheckedChange={(v) => setPick((x) => (v === true ? [...x, p.id] : x.filter((y) => y !== p.id)))} className="mt-0.5" aria-label={p.title} /> : <span className="w-4" />}
                    <Badge tone={p.type === 'H' ? 'danger' : p.type === 'W' ? 'warning' : 'neutral'}>{p.type}</Badge>
                    <div className="flex-1"><p className="font-medium">{p.seq}. {p.title}</p>
                      <p className="text-2xs text-fg-2">{[p.criteria, p.reference, p.responsible].filter(Boolean).join(' · ')}</p>
                      {p.referenceDocumentId && d.references?.[p.referenceDocumentId] && ((ref) => (
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-2xs" data-ref-doc={ref.number}>
                          <span className="num" dir="ltr">{ref.number}{ref.currentCode && ` · ${ref.currentCode}`}</span><span className="text-fg-2">{ref.title}</span>
                          <Badge tone={ref.usable ? 'success' : 'warning'}>{ref.usable ? q.refUsable : q.refNotUsable}</Badge>
                        </p>))(d.references[p.referenceDocumentId]!)}</div>
                    <Badge tone={POINT_TONE[p.status!]}>{q.pointStates[p.status!]}</Badge>
                  </li>))}</ol>
              )}
              {grid && <AcceptanceGrid g={grid} part={part} places={places} canPick={can.request} canReinspect={can.manage} onPart={(c) => { setPart(c); setPlaces([]); }} onPlaces={setPlaces} />}
              {grid && places.length > 0 && can.request && <Button size="sm" variant="secondary" className="self-start" onClick={() => setNcrOn(true)} data-qx-ncr><FileWarning className="size-3.5" />{fill(q.qx.raiseNcr, { n: String(places.length) })}</Button>}
              {grid && ncrOn && <PlacesNcrDialog base={base} body={body} part={part} places={places} grid={grid} onClose={() => setNcrOn(false)} onDone={() => { setNcrOn(false); setPlaces([]); }} />}
              {grid && reinspecting && <TextField label={q.qx.reinspect} hint={q.qx.reinspectHelp} value={reason} onChange={setReason} maxLength={500} />}
              {pick.length > 0 && (
                <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
                  {grid ? <p className="text-xs text-fg-2" data-qx-picked={places.length}>{places.length ? fill(q.qx.picked, { n: String(places.length) }) : q.qx.pickPlaces}</p>
                    : <TextField label={q.location} value={location} onChange={setLocation} maxLength={300} optional />}
                  {needOverride && <><Alert tone="warning">{q.holdBlocks}</Alert>{can.manage && <TextField label={q.overrideReason} value={override} onChange={setOverride} maxLength={500} />}</>}
                  <Button onClick={async () => {
                    if (grid && grid.components.length && !part) { toast(q.qx.partRequired, 'danger'); return; }
                    if (grid && !places.length) { toast(q.qx.pickPlaces, 'danger'); return; }
                    if (reinspecting && !reason.trim()) { toast(q.qx.reinspectRequired, 'danger'); return; }
                    const keys = grid ? { componentId: part, ...placeKeys(grid, places), ...(reinspecting ? { reinspect: reason.trim() } : {}) } : { location: location.trim() || null };
                    try { await api('POST', `${base}/inspections`, { body: { ...body, pointIds: pick, ...keys, holdOverride: override.trim() || null } }); invalidate('quality'); setPick([]); setPlaces([]); setReason(''); setNeedOverride(false); toast(q.requested, 'success'); }
                    catch (e) {
                      const code = e instanceof ApiError ? e.code : (e as { slug?: string }).slug;
                      if (code === 'hold-point') { setNeedOverride(true); return; }
                      if (e instanceof ApiError && (code === 'already-accepted' || code === 'already-requested')) { const list = e.errors.map((x) => x.message); toast(fill(code === 'already-accepted' ? q.qx.alreadyAccepted : q.qx.alreadyRequested, { p: list.slice(0, 8).join('، ') + (list.length > 8 ? ` ${fill(q.qx.more, { n: String(list.length - 8) })}` : '') }), 'danger'); return; }
                      const m = errorText(t, e); if (m) toast(m, 'danger');
                    }
                  }}><ClipboardCheck className="size-4" />{fill(q.requestN, { n: String(pick.length) })}</Button>
                </div>
              )}
            </div>
          )}</Loaded>
        </div>
      </SheetContent>
    </Dialog>
  );
}

/* Q-x: the acceptance of a work measured by place, as the server computes it (@pax/domain quality-cells.ts) */
type CellState = 'none' | 'done' | 'requested' | 'accepted' | 'rejected' | 'ncr';
interface Acceptance { trackedBy: string; components: { id: string; code: string; name: string; holdPoint: boolean }[]; places: { id: string; code: string; kind: 'location' | 'tag' }[]; cells: Record<string, CellState>; counts: { done: number; accepted: number; requested: number; rejected: number; waiting: number; ncr: number }; waiting: Record<string, string[]> }
const CELL_CLASS: Record<CellState, string> = { none: 'bg-surface-2 border-line', done: 'bg-warning/30 border-warning/70', requested: 'bg-info/60 border-info', accepted: 'bg-success/70 border-success', rejected: 'bg-danger/60 border-danger', ncr: 'bg-purple/60 border-purple' };
const STATES: CellState[] = ['none', 'done', 'requested', 'accepted', 'rejected', 'ncr'];
/* audit QX-01: quality control may pick an accepted place too, to inspect it again (with a reason) */
function AcceptanceGrid({ g, part, places, canPick, canReinspect, onPart, onPlaces }: { g: Acceptance; part: string | null; places: string[]; canPick: boolean; canReinspect: boolean; onPart: (c: string | null) => void; onPlaces: (p: string[]) => void }) {
  const { t, fmt } = useT();
  const X = t.quality.qx;
  const rows = g.components.length ? g.components : [{ id: null as string | null, code: '', name: '', holdPoint: true }];
  const key = (c: string | null, p: string) => `${c ?? '-'}|${p}`;
  const active = part;
  const pickable = (c: string | null, p: string) => canPick && (c === active || (!g.components.length && c === null)) && !(canReinspect ? ['requested'] : ['accepted', 'requested']).includes(g.cells[key(c, p)] ?? 'none');
  const toggle = (p: string) => onPlaces(places.includes(p) ? places.filter((x) => x !== p) : [...places, p]);
  const waitingOf = g.waiting[active ?? '-'] ?? [];
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-line p-3" data-qx-grid={g.trackedBy}>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-sm font-medium">{X.title}</h3>
        <div className="flex flex-wrap gap-3 text-2xs text-fg-2" data-qx-counts>{(['done', 'waiting', 'requested', 'accepted', 'rejected', 'ncr'] as const).map((k) => <span key={k} data-qx-count={k} data-n={g.counts[k]}><span className="num font-medium text-fg">{fmt.num(g.counts[k])}</span> {X.counts[k]}</span>)}</div></div>
      <p className="text-2xs text-fg-2">{X.help}</p>
      {g.places.length === 0 ? <p className="text-xs text-fg-2">{X.none}</p> : rows.map((c) => (
        <div key={c.id ?? '-'} className={cn('flex flex-col gap-1 rounded-md p-1.5', c.id === active && g.components.length > 0 && 'bg-surface-2')} data-qx-row={c.code || '-'}>
          {g.components.length > 0 && (
            <button type="button" className="flex items-center gap-1.5 self-start text-xs font-medium hover:text-accent-text disabled:pointer-events-none" disabled={!canPick} onClick={() => onPart(c.id === active ? null : c.id)} data-qx-part={c.code} aria-pressed={c.id === active}>
              <span className="num text-fg-2" dir="ltr">{c.code}</span>{c.name}{c.holdPoint && <Badge tone="danger">{X.hold}</Badge>}
            </button>)}
          <div className="flex flex-wrap gap-0.5" role="group" aria-label={c.name || X.places}>
            {g.places.map((p) => {
              const st = g.cells[key(c.id, p.id)] ?? 'none';
              const can = pickable(c.id, p.id);
              const on = can && places.includes(p.id);
              return <button key={p.id} type="button" disabled={!can} onClick={() => toggle(p.id)} title={`${p.code} · ${X.states[st]}`} aria-label={`${p.code}: ${X.states[st]}`} aria-pressed={on}
                className={cn('size-4 rounded-[3px] border transition-shadow', CELL_CLASS[st], can && 'cursor-pointer hover:ring-1 hover:ring-accent', on && 'ring-2 ring-accent ring-offset-1 ring-offset-surface')} data-qx-cell={p.code} data-state={st} />;
            })}
          </div>
        </div>))}
      <div className="flex flex-wrap items-center gap-2 text-2xs text-fg-2">
        {STATES.map((s) => <span key={s} className="flex items-center gap-1"><span className={cn('inline-block size-3 rounded-[3px] border', CELL_CLASS[s])} />{X.states[s]}</span>)}
        {canPick && waitingOf.length > 0 && <Button size="sm" variant="secondary" className="ms-auto" onClick={() => onPlaces(waitingOf)} data-qx-pick-waiting>{fill(X.pickWaiting, { n: fmt.num(waitingOf.length) })}</Button>}
        {canPick && places.length > 0 && <Button size="sm" variant="ghost" onClick={() => onPlaces([])}>{X.clear}</Button>}
      </div>
    </section>
  );
}

const placeKeys = (g: Acceptance, places: string[]) => (g.trackedBy === 'location' ? { locationIds: places } : { tags: places.map((x) => g.places.find((p) => p.id === x)?.code ?? x) });
/* audit QX-01: a nonconformity on the picked places holds them (no progress credit) until it is closed */
function PlacesNcrDialog({ base, body, part, places, grid, onClose, onDone }: { base: string; body: { workItemId: string | null; workLabel: string | null }; part: string | null; places: string[]; grid: Acceptance; onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<'minor' | 'major' | 'critical'>('major');
  const codes = places.map((x) => grid.places.find((p) => p.id === x)?.code ?? x);
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={fill(q.qx.raiseNcr, { n: String(places.length) })} description={q.qx.ncrHelp} submitLabel={q.raiseNcr} canSubmit={title.trim().length >= 3}
      onSubmit={async () => { await api('POST', `${base}/ncrs`, { body: { ...body, componentId: part, ...placeKeys(grid, places), source: 'site', severity, title: title.trim() } }); invalidate('quality'); toast(q.qx.ncrRaised, 'success'); onDone(); }}>
      <p className="num text-xs text-fg-2" dir="ltr" data-qx-ncr-places>{codes.slice(0, 12).join(', ')}{codes.length > 12 ? ` ${fill(q.qx.more, { n: String(codes.length - 12) })}` : ''}</p>
      <TextField label={q.ncrTitle} value={title} onChange={setTitle} maxLength={300} autoFocus />
      <SelectField label={q.severity} value={severity} onChange={(v) => setSeverity(v as typeof severity)} options={(['minor', 'major', 'critical'] as const).map((k) => ({ value: k, label: q.severities[k] }))} />
    </FormDialog>
  );
}

function PlanEditor({ base, body, points, onDone }: { base: string; body: { workItemId: string | null; workLabel: string | null }; points: Point[]; onDone: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const toast = useToast();
  const { ready, can } = useReady();
  /* ADR-089: at a project with engineering, a point may name its reference document from the register */
  const projectId = base.startsWith('/quality/projects/') ? base.split('/')[3]! : null;
  const docsOn = !!projectId && ready.access.modules.includes('engineering') && can('engineering.document.view');
  const docs = useResource((signal) => (docsOn ? api<{ items: { documentId: string; number: string; title: string }[] }>('GET', `/engineering/projects/${projectId}/construction`, { signal, quiet: true }) : Promise.resolve({ items: [] })), [projectId, docsOn], ['engineering']);
  const [rows, setRows] = useState(points.map((p) => ({ id: p.id as string | undefined, type: p.type, title: p.title, criteria: p.criteria ?? '', reference: p.reference ?? '', referenceDocumentId: p.referenceDocumentId ?? '', responsible: p.responsible ?? '' })));
  const set = (i: number, k: string, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const inp = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm';
  return (
    <div className="flex flex-col gap-2">
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[60px_1fr_auto] gap-2 rounded-lg border border-line p-2">
          <select aria-label={q.type} value={r.type} onChange={(e) => set(i, 'type', e.target.value)} className={inp}>{(['H', 'W', 'R', 'I'] as const).map((k) => <option key={k} value={k}>{k}</option>)}</select>
          <input aria-label={q.pointTitle} placeholder={q.pointTitle} value={r.title} onChange={(e) => set(i, 'title', e.target.value)} className={inp} />
          <Button size="icon-sm" variant="ghost" aria-label={t.common.remove} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button>
          <input aria-label={q.criteria} placeholder={q.criteria} value={r.criteria} onChange={(e) => set(i, 'criteria', e.target.value)} className={cn(inp, 'col-span-3')} />
          <input aria-label={q.reference} placeholder={q.reference} value={r.reference} onChange={(e) => set(i, 'reference', e.target.value)} className={cn(inp, 'col-span-2')} />
          <input aria-label={q.responsible} placeholder={q.responsible} value={r.responsible} onChange={(e) => set(i, 'responsible', e.target.value)} className={inp} />
          {docsOn && <select aria-label={q.referenceDocument} value={r.referenceDocumentId} onChange={(e) => set(i, 'referenceDocumentId', e.target.value)} className={cn(inp, 'col-span-3')} data-ref-select>
            <option value="">{q.noReferenceDocument}</option>{(docs.data?.items ?? []).map((x) => <option key={x.documentId} value={x.documentId}>{x.number} — {x.title}</option>)}</select>}
        </div>))}
      <p className="text-2xs text-fg-2">{q.typesHelp}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => setRows((r) => [...r, { id: undefined, type: 'I', title: '', criteria: '', reference: '', referenceDocumentId: '', responsible: '' }])}><Plus className="size-3.5" />{q.addPoint}</Button>
        <Button size="sm" className="ms-auto" variant="ghost" onClick={onDone}>{t.common.cancel}</Button>
        <Button size="sm" disabled={rows.some((r) => r.title.trim().length < 2)} onClick={async () => {
          try { await api('PUT', `${base}/plan`, { body: { ...body, points: rows.map((r) => ({ ...(r.id ? { id: r.id } : {}), type: r.type, title: r.title.trim(), criteria: r.criteria.trim() || null, reference: r.reference.trim() || null, ...(docsOn ? { referenceDocumentId: r.referenceDocumentId || null } : {}), responsible: r.responsible.trim() || null })) } }); invalidate('quality'); onDone(); }
          catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
        }}>{t.common.save}</Button>
      </div>
    </div>
  );
}

function NewWorkDialog({ works, onPick, onClose }: { works: Work[]; onPick: (w: Work) => void; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const free = works.filter((w) => w.dossier.points === 0 && !w.unassigned);
  const [key, setKey] = useState(free[0]?.key ?? '');
  const [label, setLabel] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={q.newPlan} description={q.newPlanHelp} submitLabel={q.next} canSubmit={!!key || label.trim().length >= 2}
      onSubmit={async () => { const w = works.find((x) => x.key === key); onPick(label.trim() ? { key: `l:${label.trim()}`, workItemId: null, label: label.trim(), number: null, dossier: { points: 0, passed: 0, failed: 0, requested: 0, holdsOpen: 0, ncrOpen: 0, punchOpen: { A: 0, B: 0, C: 0 }, ready: false, missing: [] } } : w!); }}>
      {free.length > 0 && <SelectField label={q.workItem} value={key} onChange={setKey} options={[{ value: '', label: '—' }, ...free.map((w) => ({ value: w.key, label: `${w.number ?? ''} ${w.label}`.trim() }))]} />}
      <TextField label={q.orNewWork} value={label} onChange={setLabel} maxLength={200} optional />
    </FormDialog>
  );
}

function workOptions(works: Work[]) { return works.filter((w) => !w.unassigned).map((w) => ({ value: w.key, label: `${w.number ?? ''} ${w.label}`.trim() })); }
const workBody = (key: string) => (key.startsWith('i:') ? { workItemId: key.slice(2), workLabel: null } : key ? { workItemId: null, workLabel: key.slice(2) } : { workItemId: null, workLabel: null });

function NcrDialog({ base, works, onClose }: { base: string; works: Work[]; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<'minor' | 'major' | 'critical'>('minor');
  const [source, setSource] = useState('site');
  const [work, setWork] = useState('');
  const [requirement, setRequirement] = useState('');
  const [description, setDescription] = useState('');
  const [containment, setContainment] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={q.raiseNcr} description={q.raiseNcrHelp} submitLabel={q.raiseNcr} wide canSubmit={title.trim().length >= 3}
      onSubmit={async () => { const r = await api<{ id: string }>('POST', `${base}/ncrs`, { body: { ...workBody(work), source, severity, title: title.trim(), requirement: requirement.trim() || null, description: description.trim() || null, containment: containment.trim() || null, fileIds: files } }); invalidate('quality'); navigate(`/quality/ncr/${r.id}`); }}>
      <TextField label={q.ncrTitle} value={title} onChange={setTitle} maxLength={300} autoFocus />
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label={q.severity} value={severity} onChange={(v) => setSeverity(v as typeof severity)} options={(['minor', 'major', 'critical'] as const).map((k) => ({ value: k, label: q.severities[k] }))} />
        <SelectField label={q.source} value={source} onChange={setSource} options={(['site', 'inspection', 'supplier', 'client', 'audit', 'internal'] as const).map((k) => ({ value: k, label: q.sources[k] }))} />
        <SelectField label={q.work} value={work} onChange={setWork} options={[{ value: '', label: '—' }, ...workOptions(works)]} />
      </div>
      <TextField label={q.requirement} hint={q.requirementHelp} value={requirement} onChange={setRequirement} maxLength={1000} optional />
      <TextField label={q.description} value={description} onChange={setDescription} maxLength={8000} optional />
      <TextField label={q.containment} hint={q.containmentHelp} value={containment} onChange={setContainment} maxLength={2000} optional />
      <FilesInput value={files} onChange={setFiles} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} />
    </FormDialog>
  );
}

function PunchDialog({ base, works, onClose }: { base: string; works: Work[]; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const people = usePeopleList();
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'A' | 'B' | 'C'>('B');
  const [area, setArea] = useState('');
  const [owner, setOwner] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [due, setDue] = useState('');
  const [work, setWork] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={q.addPunch} submitLabel={t.common.save} wide canSubmit={description.trim().length >= 3 && (!!owner || ownerName.trim().length >= 2)}
      onSubmit={async () => { await api('POST', `${base}/punch`, { body: { ...workBody(work), description: description.trim(), category, area: area.trim() || null, owner: owner || null, ownerName: owner ? null : ownerName.trim() || null, dueOn: due || null } }); invalidate('quality'); }}>
      <TextField label={q.description} value={description} onChange={setDescription} maxLength={2000} autoFocus />
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label={q.category} value={category} onChange={(v) => setCategory(v as typeof category)} options={(['A', 'B', 'C'] as const).map((k) => ({ value: k, label: q.categories[k] }))} />
        <TextField label={q.area} value={area} onChange={setArea} maxLength={200} optional />
        <SelectField label={q.work} value={work} onChange={setWork} options={[{ value: '', label: '—' }, ...workOptions(works)]} />
        <SelectField label={q.owner} value={owner} onChange={setOwner} options={[{ value: '', label: '—' }, ...(people.data?.items ?? []).map((p) => ({ value: p.userId, label: p.displayName ?? p.userId.slice(0, 8) }))]} />
        {!owner && <TextField label={q.ownerName} value={ownerName} onChange={setOwnerName} maxLength={200} />}
        <TextField label={q.due} type="date" dir="ltr" value={due} onChange={setDue} optional />
      </div>
    </FormDialog>
  );
}

function PunchList({ d, workName }: { d: Register; workName: (k: string) => string }) {
  const { t, fmt } = useT();
  const q = t.quality;
  const toast = useToast();
  const [cat, setCat] = useState<'all' | 'A' | 'B' | 'C'>('all');
  const [ret, setRet] = useState<Punch | null>(null);
  const rows = useMemo(() => d.punch.filter((p) => p.state !== 'void' && (cat === 'all' || p.category === cat)), [d.punch, cat]);
  const step = async (p: Punch, s: 'ready' | 'close' | 'return', note: string | null = null) => { try { await api('POST', `/quality/punch/${p.id}/step`, { body: { step: s, note } }); invalidate('quality'); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } };
  return (
    <Panel flush title={q.views.punch} actions={<Segmented ariaLabel={q.category} value={cat} onChange={(v) => setCat(v as typeof cat)} options={[{ value: 'all', label: q.all }, { value: 'A', label: 'A' }, { value: 'B', label: 'B' }, { value: 'C', label: 'C' }]} />}>
      {rows.length === 0 ? <EmptyState title={q.noPunch} /> : (
        <ul className="divide-y divide-line">{rows.map((p) => {
          const mine = p.owner === d.me;
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <Badge tone={p.category === 'A' ? 'danger' : p.category === 'B' ? 'warning' : 'neutral'}>{p.category}</Badge>
              <span className="num text-xs text-fg-2" dir="ltr">{p.number}</span>
              <span className="flex-1">{p.description}<span className="ms-2 text-2xs text-fg-2">{[p.area, workName(p.workKey)].filter(Boolean).join(' · ')}</span></span>
              <span className="text-2xs text-fg-2">{p.owner ? d.names[p.owner] ?? '' : p.ownerName}</span>
              {p.dueOn && <span className={cn('num text-xs', p.overdue ? 'font-medium text-danger' : 'text-fg-2')}>{fmt.date(p.dueOn)}</span>}
              <Badge tone={p.state === 'closed' ? 'success' : p.state === 'ready' ? 'info' : 'warning'}>{q.punchStates[p.state]}</Badge>
              {p.state === 'open' && (mine || d.can.request) && <Button size="sm" variant="secondary" onClick={() => step(p, 'ready')}>{q.markDone}</Button>}
              {p.state === 'ready' && d.can.manage && !(d.can.independent && mine) && <Button size="sm" onClick={() => step(p, 'close')}>{q.close}</Button>}
              {p.state === 'ready' && d.can.manage && <Button size="sm" variant="ghost" onClick={() => setRet(p)}>{q.returnIt}</Button>}
            </li>
          );
        })}</ul>
      )}
      {ret && <ReturnDialog onClose={() => setRet(null)} onSubmit={(n) => step(ret, 'return', n)} />}
    </Panel>
  );
}

function ReturnDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (note: string) => Promise<void> }) {
  const { t } = useT();
  const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={t.quality.returnIt} submitLabel={t.quality.returnIt} canSubmit={note.trim().length >= 3} onSubmit={() => onSubmit(note.trim())}>
      <TextField label={t.quality.reason} value={note} onChange={setNote} maxLength={1000} autoFocus />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- one nonconformity */
interface NcrDetail extends Ncr {
  description: string | null; requirement: string | null; containment: string | null; dispositionNote: string | null; clientApproval: string | null; cause: string | null; cost: number | null; currency: string | null;
  approvedBy: string | null; verifiedBy: string | null; closedAt: string | null; voidReason: string | null; inspectionId: string | null; projectId: string | null; unitId: string | null;
  place: { code: string; name: string }; work: { number: string; title: string } | null; workLabel: string | null;
  history: { at: string; by: string; step: string; note: string | null }[]; version: number; actions: HseAction[]; files: FileMeta[];
  can: { manage: boolean; request: boolean; steps: string[]; edit: boolean; selfApproval: boolean; addAction: boolean }; blockers: { openActions: number; cause: boolean }; names: Record<string, string | null>;
}
type NcrStepKey = 'propose' | 'approve' | 'reject-proposal' | 'implement' | 'verify' | 'close' | 'reopen' | 'void';

export function NcrPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const q = t.quality;
  const r = useResource((signal) => api<NcrDetail>('GET', `/quality/ncrs/${id}`, { signal }), [id], ['quality', 'hse']);
  const [dlg, setDlg] = useState<null | 'edit' | 'action' | { step: NcrStepKey }>(null);
  return (
    <Shell crumbs={[...(r.data ? [{ label: r.data.place.name, path: r.data.projectId ? `/p/${r.data.projectId}?tab=quality` : `/u/${r.data.unitId}?tab=quality` }] : []), { label: r.data?.number ?? 'NCR' }]}>
      <Loaded r={r}>{(d) => (
        <div className="flex flex-col pt-5">
          <NcrHeader d={d} onStep={(s) => setDlg({ step: s as NcrStepKey })} onEdit={() => setDlg('edit')} />
          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <div className="flex flex-col gap-4">
              <Panel title={q.details}>
                <dl className="grid grid-cols-[minmax(140px,auto)_1fr] gap-x-4 gap-y-2 text-sm">
                  <dt className="text-fg-2">{q.requirement}</dt><dd>{d.requirement ?? '—'}</dd>
                  <dt className="text-fg-2">{q.description}</dt><dd className="whitespace-pre-wrap">{d.description ?? '—'}</dd>
                  <dt className="text-fg-2">{q.containment}</dt><dd>{d.containment ?? '—'}</dd>
                  <dt className="text-fg-2">{q.disposition}</dt><dd>{d.disposition ? <>{q.dispositions[d.disposition as keyof typeof q.dispositions]}{d.dispositionNote && <span className="text-fg-2"> — {d.dispositionNote}</span>}</> : '—'}{d.clientApproval && <Badge tone="info" className="ms-2">{fill(q.clientOk, { r: d.clientApproval })}</Badge>}</dd>
                  <dt className="text-fg-2">{q.cause}</dt><dd className={cn(!d.cause && d.state === 'verified' && 'text-danger')}>{d.cause ?? '—'}</dd>
                  {d.cost !== null && <><dt className="text-fg-2">{q.cost}</dt><dd className="num">{fmt.num(d.cost)} {d.currency}</dd></>}
                </dl>
                {d.files.length > 0 && <div className="mt-2"><FileChips ids={d.files.map((f) => f.id)} meta={Object.fromEntries(d.files.map((f) => [f.id, f]))} href={(f) => `/api/v1/quality/ncrs/${d.id}/files/${f}`} /></div>}
              </Panel>
              <Panel flush title={q.actions} actions={d.can.addAction && <Button size="sm" variant="secondary" onClick={() => setDlg('action')}><Plus className="size-3.5" />{t.hse.addAction}</Button>}>
                {d.actions.length === 0 ? <EmptyState title={q.noActions} /> : <ActionTable rows={d.actions} manage={d.can.manage} me={''} names={d.names} base="/quality/actions" />}
                {d.state === 'verified' && d.blockers.openActions > 0 && <p className="border-t border-line px-3 py-2 text-2xs text-warning">{fill(q.openActions, { n: fmt.num(d.blockers.openActions) })}</p>}
              </Panel>
            </div>
            <Panel title={q.history}><ol className="flex flex-col gap-1 text-xs">{d.history.map((h, i) => <li key={i}><span className="num text-fg-2">{fmt.dateTime(h.at)}</span>{fmt.sep}{(q.ncrSteps as Record<string, string>)[h.step] ?? h.step}{fmt.sep}{d.names[h.by] ?? '—'}{h.note && <span className="text-fg-2"> — {h.note}</span>}</li>)}</ol></Panel>
          </div>
          {dlg === 'edit' && <NcrEdit d={d} onClose={() => setDlg(null)} />}
          {dlg === 'action' && <NewActionDialog path={`/quality/ncrs/${d.id}/actions`} onClose={() => { setDlg(null); invalidate('quality'); }} />}
          {dlg && typeof dlg === 'object' && <NcrStepDialog d={d} step={dlg.step} onClose={() => setDlg(null)} />}
        </div>
      )}</Loaded>
    </Shell>
  );
}

function NcrEdit({ d, onClose }: { d: NcrDetail; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const [description, setDescription] = useState(d.description ?? '');
  const [requirement, setRequirement] = useState(d.requirement ?? '');
  const [containment, setContainment] = useState(d.containment ?? '');
  const [cause, setCause] = useState(d.cause ?? '');
  const [cost, setCost] = useState(d.cost === null ? '' : String(d.cost));
  const [currency, setCurrency] = useState(d.currency ?? '');
  const cur = currency.trim().toUpperCase();
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={t.common.edit} submitLabel={t.common.save} wide canSubmit={cur === '' || /^[A-Z]{3}$/.test(cur)}
      onSubmit={async () => { await api('PUT', `/quality/ncrs/${d.id}`, { body: { description: description.trim() || null, requirement: requirement.trim() || null, containment: containment.trim() || null, cause: cause.trim() || null, cost: cost.trim() ? Number(cost) : null, currency: cur || null, expectedVersion: d.version } }); invalidate('quality'); }}>
      <TextField label={q.requirement} value={requirement} onChange={setRequirement} maxLength={1000} optional />
      <TextField label={q.description} value={description} onChange={setDescription} maxLength={8000} optional />
      <TextField label={q.containment} value={containment} onChange={setContainment} maxLength={2000} optional />
      <TextField label={q.cause} hint={q.causeHelp} value={cause} onChange={setCause} maxLength={8000} optional />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={q.cost} hint={q.costHelp} value={cost} onChange={setCost} inputMode="numeric" dir="ltr" optional />
        <TextField label={t.hse.capa.currency} value={currency} onChange={setCurrency} maxLength={3} dir="ltr" optional />
      </div>
    </FormDialog>
  );
}

function NcrStepDialog({ d, step, onClose }: { d: NcrDetail; step: NcrStepKey; onClose: () => void }) {
  const { t } = useT();
  const q = t.quality;
  const [disposition, setDisposition] = useState(d.disposition ?? 'rework');
  const [dnote, setDnote] = useState('');
  const [client, setClient] = useState(d.clientApproval ?? '');
  const [note, setNote] = useState('');
  const needsReason = step === 'reject-proposal' || step === 'reopen' || step === 'void';
  const needsClient = step === 'approve' && (d.disposition === 'use-as-is' || d.disposition === 'repair');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={q.ncrSteps[step]} description={(q.ncrStepHelp as Record<string, string>)[step]} submitLabel={q.ncrSteps[step]}
      canSubmit={(!needsReason || note.trim().length >= 3) && (!needsClient || client.trim().length >= 2)}
      onSubmit={async () => { await api('POST', `/quality/ncrs/${d.id}/step`, { body: { step, disposition: step === 'propose' ? disposition : undefined, dispositionNote: step === 'propose' ? dnote.trim() || null : undefined, clientApproval: step === 'approve' ? client.trim() || null : undefined, note: note.trim() || null, expectedVersion: d.version } }); invalidate('quality'); }}>
      {step === 'propose' && <>
        <SelectField label={q.disposition} value={disposition} onChange={setDisposition} options={(['rework', 'repair', 'use-as-is', 'reject', 'regrade'] as const).map((k) => ({ value: k, label: q.dispositions[k] }))} />
        <p className="text-2xs text-fg-2">{(q.dispositionHelp as Record<string, string>)[disposition]}</p>
        <TextField label={q.dispositionNote} value={dnote} onChange={setDnote} maxLength={2000} optional />
      </>}
      {needsClient && <TextField label={q.clientApproval} hint={q.clientApprovalHelp} value={client} onChange={setClient} maxLength={200} />}
      {step !== 'propose' && <TextField label={needsReason ? q.reason : q.note} value={note} onChange={setNote} maxLength={1000} optional={!needsReason} />}
    </FormDialog>
  );
}


/* ADR-051 expressive layer: the nonconformity opens like the incident: a hero header, the stage rail and one card with
   the next step, its conditions and a large button (only the steps the server allows this person). */
function NcrHeader({ d, onStep, onEdit }: { d: NcrDetail; onStep: (s: string) => void; onEdit: () => void }) {
  const { t, fmt } = useT();
  const q = t.quality;
  const nx = q.ncrNext;
  const flow: NcrState[] = ['open', 'proposed', 'approved', 'implemented', 'verified', 'closed'];
  const at = flow.indexOf(d.state);
  const PRIMARY: Partial<Record<NcrState, string>> = { open: 'propose', proposed: 'approve', approved: 'implement', implemented: 'verify', verified: 'close' };
  const main = PRIMARY[d.state];
  const canMain = !!main && d.can.steps.includes(main) && !((main === 'approve' || main === 'verify') && d.can.selfApproval);
  const checks = d.state === 'verified' ? [
    { key: 'cause', label: nx.checks.cause, done: !!d.cause, blocking: true, onGo: d.can.edit ? onEdit : undefined, goLabel: t.common.edit },
    { key: 'actions', label: nx.checks.actions, done: d.blockers.openActions === 0, blocking: true, how: d.blockers.openActions ? fill(q.openActions, { n: fmt.num(d.blockers.openActions) }) : undefined },
  ] : [];
  const ready = checks.every((c) => c.done);
  /* as on the incident: when the step waits for something, the large button opens the place where it is done */
  const fix = checks.find((c) => !c.done && c.onGo) ?? null;
  const others = d.can.steps.filter((s) => s !== main);
  return (
    <>
      <CaseHero reference={d.number} title={d.title} tone={d.state === 'closed' ? 'success' : d.state === 'void' ? 'neutral' : SEV_TONE[d.severity] === 'danger' ? 'danger' : SEV_TONE[d.severity] === 'warning' ? 'warning' : 'accent'}
        kicker={<>{q.sources[d.source as keyof typeof q.sources]}{(d.work || d.workLabel) && <> · {d.work ? `${d.work.number} ${d.work.title}` : d.workLabel}</>}</>}
        chips={<><Badge tone={NCR_TONE[d.state]}>{q.ncrStates[d.state]}</Badge><Badge tone={SEV_TONE[d.severity]}>{q.severities[d.severity]}</Badge></>}
        actions={d.can.edit && <Button variant="secondary" onClick={onEdit}><Pencil className="size-3.5" />{t.common.edit}</Button>}
        facts={<>
          <HeroFact label={nx.place}>{d.place.code} {d.place.name}</HeroFact>
          <HeroFact label={nx.raised}><span className="text-sm">{d.names[d.raisedBy] ?? '—'}{fmt.sep}{fmt.date(d.raisedAt)}</span></HeroFact>
          <HeroFact label={nx.disposition} pending={!d.disposition && d.state !== 'void' ? nx.pending : undefined}>{d.disposition ? q.dispositions[d.disposition as keyof typeof q.dispositions] : '—'}</HeroFact>
          <HeroFact label={nx.actionsOpen} tone={d.blockers.openActions ? 'warning' : undefined}>{fmt.num(d.blockers.openActions)}</HeroFact>
          {d.cost !== null && <HeroFact label={nx.cost}>{fmt.num(d.cost)} {d.currency}</HeroFact>}
        </>} />
      {d.state === 'void' ? <div className="mb-4"><Alert tone="warning">{fill(q.voided, { r: d.voidReason ?? '' })}</Alert></div> : <>
        <StageRail label={nx.rail} tone={canMain || d.state === 'closed' ? 'accent' : 'warning'} stages={flow.map((s, i) => ({ key: s, label: q.ncrStates[s], state: d.state === 'closed' || i < at ? 'done' : i === at ? 'current' : 'todo', hint: i === at && d.state !== 'closed' ? nx.now : undefined }))} />
        <NextActionCard kicker={nx.kicker} title={nx.titles[d.state]} body={`${nx.bodies[d.state]}${d.can.selfApproval && main && (main === 'approve' || main === 'verify') ? ` ${q.selfApproval}` : !canMain && d.state !== 'closed' && !others.length ? ` ${nx.waiting}` : ''}`} ready={ready || d.state === 'closed'} tone={d.state === 'closed' ? 'success' : undefined} checks={checks}
          /* DEF-023: while the step waits for something it can fix, the large button opens that place (the server lists
             the step as possible and checks the condition when it is taken, so "can" alone is not enough) */
          primary={fix ? <Button size="xl" variant="primary" data-testid="next-primary" onClick={fix.onGo}>{nx.fixCause}<ArrowRight className="rtl:hidden" /><ArrowLeft className="hidden rtl:block" /></Button>
            : canMain ? <Button size="xl" variant="primary" disabled={!ready} onClick={() => onStep(main!)}>{(q.ncrSteps as Record<string, string>)[main!]}<ArrowRight className="rtl:hidden" /><ArrowLeft className="hidden rtl:block" /></Button> : null}
          secondary={others.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-fg-2">{nx.others}:</span>{others.map((s) => <Button key={s} size="sm" variant="ghost" disabled={(s === 'approve' || s === 'verify') && d.can.selfApproval} onClick={() => onStep(s)}>{(q.ncrSteps as Record<string, string>)[s]}</Button>)}</div>}
          />
      </>}
    </>
  );
}
