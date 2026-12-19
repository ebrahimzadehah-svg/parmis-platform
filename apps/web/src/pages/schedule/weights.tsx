/* Physical progress weights (F-006; legacy phys.js): the three-level weight set (sections G/E/P/C, units, activities)
   edited as a draft, approved with a date and a reference and then locked, with its history; the versioned stage
   percentages of procurement, permits, quality forms and transmittals; and the stages reached, each proposed to the
   schedule for project controls' approval. */
import { useMemo, useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { checkStageTable, PHASE_KEYS, physicalWeights, stageTableAt, type PhaseKey, type PhysicalWeights, type ShareMethod, type Stage, type ProgressStageKind, type StageTable, type WeightSetDef } from '@pax/domain';
import { Badge, Button, cn, EmptyState, HBars, Panel, Segmented, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Alert, FormDialog, TextField, errorText, useStepUp, useToast } from '@/lib/ui';
import { Loaded } from '../common';

interface WAct { id: string; code: string; name: string; parentId: string | null; phase: PhaseKey | null; milestone: boolean; responsible: string | null; durationDays: number; costShare: number | null }
interface SetRow { number: number; status: 'draft' | 'approved' | 'superseded'; reason: string | null; approvedOn: string | null; reference: string | null; approvedBy: string | null; approvedAt: string | null; createdAt: string | null; weights: Record<string, number> | null }
interface Mark { id: string; activityId: string; kind: ProgressStageKind; stageKey: string; reachedOn: string; reference: string | null; tableNumber: number; percent: number; source: 'stages' | 'procurement'; outcome: string; createdAt: string | null }
export interface WeightsData {
  weightMode: string; scope: PhaseKey[]; activities: WAct[]; sets: SetRow[];
  draft: { number: number; definition: WeightSetDef; reason: string | null } | null;
  current: { number: number; definition: WeightSetDef; approvedOn: string | null; reference: string | null } | null;
  proposed: PhysicalWeights | null; inForce: PhysicalWeights | null;
  stageTables: (StageTable & { note: string | null; createdAt: string | null })[]; defaults: Record<ProgressStageKind, Stage[]>; marks: Mark[];
  canManage: boolean; canApprove: boolean; canRecord: boolean;
}
const KINDS: ProgressStageKind[] = ['procurement', 'permit', 'qc', 'transmittal'];
const METHODS: ShareMethod[] = ['duration', 'equal', 'cost', 'manual'];
const SET_TONE: Record<SetRow['status'], Tone> = { draft: 'warning', approved: 'success', superseded: 'neutral' };
const today = () => new Date().toISOString().slice(0, 10);
const pct2 = (v: number) => Math.round(v * 10000) / 100;

export function WeightsPage({ projectId }: { projectId: string }) {
  const r = useResource((signal) => api<WeightsData>('GET', `/project-controls/projects/${projectId}/progress-weights`, { signal }), [projectId], ['weights', 'schedule']);
  return <Loaded r={r}>{(d) => <Weights projectId={projectId} d={d} />}</Loaded>;
}

function Weights({ projectId, d }: { projectId: string; d: WeightsData }) {
  const { t, fmt } = useT();
  const w = t.pc1.wt;
  return (
    <div className="flex flex-col gap-4" data-weights>
      <p className="max-w-3xl text-sm text-fg-2">{w.sub}</p>
      {d.current ? <Alert tone="success"><Lock className="me-1 inline size-3.5" />{fill(w.inForce, { n: String(d.current.number), d: fmt.date(d.current.approvedOn), r: d.current.reference ?? '—' })}</Alert> : <Alert tone="info">{w.noneInForce}</Alert>}
      <p className="text-xs text-fg-2" data-weight-mode={d.weightMode}>{d.weightMode === 'physical' ? w.modeOn : fill(w.modeHint, { m: t.cal.weightModes[d.weightMode as keyof typeof t.cal.weightModes] ?? d.weightMode })}</p>
      <WeightEditor projectId={projectId} d={d} />
      <StageTables projectId={projectId} d={d} />
      <StageMarks projectId={projectId} d={d} />
    </div>
  );
}

function WeightEditor({ projectId, d }: { projectId: string; d: WeightsData }) {
  const { t, fmt } = useT();
  const w = t.pc1.wt;
  const toast = useToast(); const stepUp = useStepUp();
  const base = d.draft?.definition ?? d.current?.definition ?? null;
  const [f, setF] = useState<WeightSetDef>(() => base ?? { phaseWeights: { G: 5, E: 10, P: 50, C: 35 }, unitLevel: 1, unitMethod: 'duration', unitManual: {}, activityMethod: 'duration', activityManual: {} });
  const [reason, setReason] = useState(d.draft?.reason ?? '');
  const [busy, setBusy] = useState(false);
  const [approving, setApproving] = useState(false);
  const [ap, setAp] = useState({ approvedOn: today(), reference: '' });
  const locked = Boolean(d.current) && !d.draft;
  /* the weights as they would measure, live in the browser with the same rule and inputs as the server */
  const shown: PhysicalWeights | null = useMemo(() => (d.activities.length ? physicalWeights(d.activities.map((a) => ({ id: a.id, parentId: a.parentId, name: a.name, phase: a.phase, milestone: a.milestone, durationDays: a.durationDays, cost: a.costShare, responsible: (a.responsible as 'employer' | null) ?? null })), f, d.scope) : null), [d.activities, d.scope, f]);
  const sum = PHASE_KEYS.reduce((n, k) => n + (Number(f.phaseWeights[k]) || 0), 0);
  const names = new Map(d.activities.map((a) => [a.id, a]));
  const save = async () => {
    setBusy(true);
    try { await api('PUT', `/project-controls/projects/${projectId}/progress-weights/draft`, { body: { ...f, reason: reason.trim() || null } }); toast(w.saved); invalidate('weights'); invalidate('schedule'); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  const discard = async () => {
    setBusy(true);
    try { await api('DELETE', `/project-controls/projects/${projectId}/progress-weights/draft`); toast(w.saved); invalidate('weights'); invalidate('schedule'); setF(d.current?.definition ?? f); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  const inp = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm disabled:bg-surface-2';
  const editable = d.canManage;
  const units = shown?.phases.flatMap((p) => p.units.map((u) => ({ ...u, phase: p.phase }))) ?? [];
  const leaves = d.activities.filter((a) => !d.activities.some((x) => x.parentId === a.id) && !a.milestone);
  return (
    <Panel title={w.title} meta={d.draft ? fill(w.draft, { n: String(d.draft.number) }) : undefined} actions={d.draft && d.canApprove ? <Button size="sm" variant="primary" onClick={() => setApproving(true)} data-approve-weights><Lock className="size-3.5" />{w.approve}</Button> : undefined}>
      <div className="flex flex-col gap-4">
        <section>
          <p className="mb-2 text-xs font-medium text-fg-2">{w.phases} <span className={cn('num ms-2', Math.abs(sum - 100) > 0.01 ? 'text-danger' : 'text-fg-3')} data-phase-sum>{fill(w.phaseSum, { n: fmt.qty(sum) })}</span></p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {PHASE_KEYS.map((k) => (
              <label key={k} className="flex flex-col gap-1 text-xs text-fg-2">{k} · {w.phase[k]}
                <input type="number" min={0} max={100} step="any" disabled={!editable} value={f.phaseWeights[k]} onChange={(e) => setF({ ...f, phaseWeights: { ...f.phaseWeights, [k]: Number(e.target.value) } })} className={cn(inp, 'num')} aria-label={`${w.phases} ${w.phase[k]}`} />
              </label>
            ))}
          </div>
        </section>
        <section className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs text-fg-2">{w.unitLevel}<select disabled={!editable} value={f.unitLevel} onChange={(e) => setF({ ...f, unitLevel: Number(e.target.value) })} className={inp}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{fmt.num(n)}</option>)}</select></label>
          <label className="flex flex-col gap-1 text-xs text-fg-2">{w.unitMethod}<select disabled={!editable} value={f.unitMethod} onChange={(e) => setF({ ...f, unitMethod: e.target.value as ShareMethod })} className={inp}>{METHODS.map((m) => <option key={m} value={m}>{w.methods[m]}</option>)}</select></label>
          <label className="flex flex-col gap-1 text-xs text-fg-2">{w.activityMethod}<select disabled={!editable} value={f.activityMethod} onChange={(e) => setF({ ...f, activityMethod: e.target.value as ShareMethod })} className={inp}>{METHODS.map((m) => <option key={m} value={m}>{w.methods[m]}</option>)}</select></label>
        </section>
        {f.unitMethod === 'manual' && (
          <section>
            <p className="mb-1 text-xs font-medium text-fg-2">{w.manualUnits}</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {units.map((u) => <label key={u.key} className="flex items-center gap-2 text-xs"><span className="w-8 text-fg-3">{u.phase}</span><span className="min-w-0 flex-1 truncate">{u.name}</span><input type="number" min={0} step="any" disabled={!editable} value={f.unitManual[u.key] ?? ''} onChange={(e) => setF({ ...f, unitManual: { ...f.unitManual, [u.key]: Number(e.target.value) } })} className="num h-7 w-24 rounded-lg border border-line-input bg-surface px-2" aria-label={`${w.unit} ${u.name}`} /></label>)}
            </div>
          </section>
        )}
        {f.activityMethod === 'manual' && (
          <section>
            <p className="mb-1 text-xs font-medium text-fg-2">{w.manualActivities}</p>
            <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {leaves.map((a) => <label key={a.id} className="flex items-center gap-2 text-xs"><span dir="ltr" className="w-14 truncate text-fg-3">{a.code}</span><span className="min-w-0 flex-1 truncate">{a.name}</span><input type="number" min={0} step="any" disabled={!editable} value={f.activityManual[a.id] ?? ''} onChange={(e) => setF({ ...f, activityManual: { ...f.activityManual, [a.id]: Number(e.target.value) } })} className="num h-7 w-24 rounded-lg border border-line-input bg-surface px-2" aria-label={`${w.activity} ${a.code}`} /></label>)}
            </div>
          </section>
        )}
        {shown && (
          <section data-weights-table>
            <p className="mb-2 text-xs font-medium text-fg-2">{w.table}</p>
            {shown.issues.includes('phases-sum') && <p className="mb-1 text-xs text-danger">{w.phasesSum}</p>}
            {shown.noPhase.length > 0 && <p className="mb-1 text-xs text-warning">{fill(w.noPhase, { n: fmt.num(shown.noPhase.length) })}</p>}
            {shown.outOfScope.length > 0 && <p className="mb-1 text-xs text-fg-2">{fill(w.outOfScope, { n: fmt.num(shown.outOfScope.length) })}</p>}
            {shown.byOthers.length > 0 && <p className="mb-1 text-xs text-fg-2">{fill(w.byOthers, { n: fmt.num(shown.byOthers.length) })}</p>}
            {shown.issues.includes('manual-missing') && <p className="mb-1 text-xs text-warning">{w.manualMissing}</p>}
            {shown.issues.includes('no-weighted-activity') && <p className="mb-1 text-xs text-danger">{w.noWeighted}</p>}
            <HBars rows={shown.phases.filter((p) => p.weight > 0).map((p) => ({ label: `${p.phase} · ${w.phase[p.phase]}`, value: p.weight }))} valueFormat={(v) => `${fmt.qty(pct2(v))}%`} />
            <div className="mt-3 overflow-x-auto scroll-thin">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{w.phases}</th><th>{w.unit}</th><th className="text-end">{w.activities}</th><th className="text-end">{w.share}</th><th className="text-end">{w.weight}</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {shown.phases.filter((p) => p.units.length).flatMap((p) => p.units.map((u, i) => (
                    <tr key={u.key} data-unit={u.key} className="[&>td]:px-3 [&>td]:py-1">
                      <td className="text-xs">{i === 0 ? <span data-phase={p.phase} data-weight={pct2(p.weight)}>{p.phase} · {w.phase[p.phase]} <span className="num text-fg-2">({fmt.qty(pct2(p.weight))}%)</span></span> : ''}</td>
                      <td className="text-xs">{u.name}</td><td className="num text-end text-xs">{fmt.num(u.activities)}</td>
                      <td className="num text-end text-xs">{fmt.qty(pct2(u.share))}%</td><td className="num text-end text-xs font-medium">{fmt.qty(pct2(u.weight))}%</td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
            <details className="mt-2 text-xs"><summary className="cursor-pointer text-fg-2">{w.activities} ({fmt.num(Object.keys(shown.weights).length)})</summary>
              <ul className="mt-1 grid gap-0.5 sm:grid-cols-2">{Object.entries(shown.weights).sort((a, b) => b[1] - a[1]).map(([id, v]) => <li key={id} className="flex gap-2" data-act-weight={names.get(id)?.code}><span dir="ltr" className="w-16 text-fg-3">{names.get(id)?.code}</span><span className="min-w-0 flex-1 truncate">{names.get(id)?.name}</span><span className="num">{fmt.qty(pct2(v))}%</span></li>)}</ul>
            </details>
          </section>
        )}
        {editable && (
          <div className="flex flex-wrap items-end justify-end gap-2">
            {d.current && <label className="flex min-w-72 flex-1 flex-col gap-1 text-xs text-fg-2">{w.reason}<input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className={inp} placeholder={w.reasonHint} /></label>}
            {d.draft && <Button variant="ghost" disabled={busy} onClick={() => void discard()}>{w.discard}</Button>}
            <Button variant={locked ? 'secondary' : 'primary'} disabled={busy || Math.abs(sum - 100) > 0.01 || (Boolean(d.current) && !reason.trim())} onClick={() => void save()} data-save-weights>{w.saveDraft}</Button>
          </div>
        )}
        {d.sets.length > 0 && (
          <section data-weight-history>
            <p className="mb-1 text-xs font-medium text-fg-2">{w.history}</p>
            <ul className="divide-y divide-line rounded-lg border border-line text-xs">
              {d.sets.map((s) => <li key={s.number} className="flex flex-wrap items-center gap-2 px-3 py-1.5" data-set={s.number} data-status={s.status}><span className="num w-6">{s.number}</span><Badge tone={SET_TONE[s.status]}>{w.statuses[s.status]}</Badge>{s.approvedOn && <span>{w.approvedOn}: {fmt.date(s.approvedOn)}</span>}{s.reference && <span dir="auto">{s.reference}</span>}{s.approvedBy && <span className="text-fg-2">{s.approvedBy}</span>}{s.reason && <span className="text-fg-2">— {s.reason}</span>}</li>)}
            </ul>
          </section>
        )}
      </div>
      <FormDialog open={approving} onOpenChange={setApproving} title={w.approveTitle} description={w.approveHelp} submitLabel={w.approve} canSubmit={Boolean(ap.reference.trim() && ap.approvedOn)}
        onSubmit={async () => {
          const r = await stepUp(() => api<{ number: number }>('POST', `/project-controls/projects/${projectId}/progress-weights/approve`, { body: ap }));
          if (r) toast(fill(w.approvedOk, { n: String(r.number) }));
          invalidate('weights'); invalidate('schedule');
        }}>
        <TextField label={w.approvedOn} type="date" value={ap.approvedOn} onChange={(v) => setAp({ ...ap, approvedOn: v })} dir="ltr" />
        <TextField label={w.reference} value={ap.reference} onChange={(v) => setAp({ ...ap, reference: v })} required maxLength={120} />
      </FormDialog>
    </Panel>
  );
}

function StageTables({ projectId, d }: { projectId: string; d: WeightsData }) {
  const { t, fmt } = useT();
  const w = t.pc1.wt;
  const toast = useToast();
  const [kind, setKind] = useState<ProgressStageKind>('procurement');
  const versions = d.stageTables.filter((x) => x.kind === kind);
  const now = stageTableAt(versions, kind, today());
  const [edit, setEdit] = useState<{ stages: Stage[]; effectiveFrom: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const stages = edit?.stages ?? now?.stages ?? d.defaults[kind];
  const issues = edit ? checkStageTable(edit.stages) : [];
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try { await api('POST', `/project-controls/projects/${projectId}/progress-weights/stage-tables/${kind}`, { body: { effectiveFrom: edit.effectiveFrom, stages: edit.stages, note: edit.note.trim() || null } }); toast(w.saved); setEdit(null); invalidate('weights'); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  const inp = 'h-7 w-full rounded-lg border border-line-input bg-surface px-2 text-xs';
  return (
    <Panel title={w.stages} actions={<Segmented ariaLabel={w.stages} value={kind} onChange={(k) => { setKind(k); setEdit(null); }} options={KINDS.map((k) => ({ value: k, label: w.kinds[k] }))} />}>
      <div className="flex flex-col gap-3" data-stage-tables={kind}>
        <p className="text-xs text-fg-2">{w.stagesSub}</p>
        <p className="text-xs font-medium" data-stage-version={now?.version ?? 0}>{now ? fill(w.version, { n: String(now.version), d: now.effectiveFrom === '2000-01-01' ? '—' : fmt.date(now.effectiveFrom) }) : w.defaultTable}</p>
        <table className="w-full max-w-xl text-sm">
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{w.stageKey}</th><th>{w.stageName}</th><th className="text-end">{w.pct}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">
            {stages.map((s, i) => (
              <tr key={i} className="[&>td]:px-2 [&>td]:py-1" data-stage={s.key}>
                {edit ? <>
                  <td><input value={s.key} onChange={(e) => setEdit({ ...edit, stages: edit.stages.map((q, j) => (j === i ? { ...q, key: e.target.value } : q)) })} className={inp} dir="ltr" aria-label={`${w.stageKey} ${i + 1}`} /></td>
                  <td><input value={s.name} onChange={(e) => setEdit({ ...edit, stages: edit.stages.map((q, j) => (j === i ? { ...q, name: e.target.value } : q)) })} className={inp} aria-label={`${w.stageName} ${i + 1}`} /></td>
                  <td><input type="number" min={0} max={100} value={s.pct} onChange={(e) => setEdit({ ...edit, stages: edit.stages.map((q, j) => (j === i ? { ...q, pct: Number(e.target.value) } : q)) })} className={cn(inp, 'num text-end')} aria-label={`${w.pct} ${i + 1}`} /></td>
                  <td><button type="button" aria-label={t.common.remove} className="p-1 text-fg-3 hover:text-danger" onClick={() => setEdit({ ...edit, stages: edit.stages.filter((_, j) => j !== i) })}><Trash2 className="size-3.5" /></button></td>
                </> : <><td className="text-xs text-fg-3" dir="ltr">{s.key}</td><td className="text-xs">{s.name}</td><td className="num text-end text-xs">{fmt.num(s.pct)}%</td><td /></>}
              </tr>
            ))}
          </tbody>
        </table>
        {edit ? (
          <div className="flex flex-wrap items-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEdit({ ...edit, stages: [...edit.stages, { key: `s${edit.stages.length + 1}`, name: '', pct: 100 }] })}><Plus className="size-3.5" />{w.addStage}</Button>
            <label className="flex flex-col gap-1 text-xs text-fg-2">{w.effectiveFrom}<input type="date" value={edit.effectiveFrom} onChange={(e) => setEdit({ ...edit, effectiveFrom: e.target.value })} className={inp} dir="ltr" /></label>
            <label className="flex flex-1 flex-col gap-1 text-xs text-fg-2">{w.note}<input value={edit.note} maxLength={500} onChange={(e) => setEdit({ ...edit, note: e.target.value })} className={inp} /></label>
            <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>{t.common.cancel}</Button>
            <Button size="sm" variant="primary" disabled={busy || issues.length > 0} onClick={() => void save()} data-save-stage-table>{w.saveVersion}</Button>
            {issues.length > 0 && <p className="w-full text-2xs text-danger">{issues.join(', ')}</p>}
          </div>
        ) : d.canManage && <Button size="sm" variant="secondary" className="self-start" onClick={() => setEdit({ stages: stages.map((s) => ({ ...s })), effectiveFrom: today(), note: '' })} data-edit-stage-table>{w.saveVersion}…</Button>}
        {versions.length > 1 && <p className="text-2xs text-fg-3">{w.versions}: {versions.map((v) => `v${v.version} (${v.effectiveFrom === '2000-01-01' ? '—' : fmt.date(v.effectiveFrom)})`).join(fmt.sep)}</p>}
      </div>
    </Panel>
  );
}

function StageMarks({ projectId, d }: { projectId: string; d: WeightsData }) {
  const { t, fmt } = useT();
  const w = t.pc1.wt;
  const toast = useToast();
  const leaves = d.activities.filter((a) => !d.activities.some((x) => x.parentId === a.id) && !a.milestone);
  const [f, setF] = useState({ activityId: leaves[0]?.id ?? '', kind: 'procurement' as ProgressStageKind, stageKey: '', reachedOn: today(), reference: '' });
  const [busy, setBusy] = useState(false);
  const table = stageTableAt(d.stageTables, f.kind, f.reachedOn);
  const stages = table?.stages ?? d.defaults[f.kind];
  const names = new Map(d.activities.map((a) => [a.id, a]));
  const inp = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm';
  const record = async () => {
    setBusy(true);
    try { const r = await api<{ percent: number; outcome: string }>('POST', `/project-controls/projects/${projectId}/progress-weights/stage-marks`, { body: { ...f, stageKey: f.stageKey || stages[0]!.key, reference: f.reference.trim() || null } }); toast(fill(w.recorded, { p: `${fmt.num(r.percent)}%` })); invalidate('weights'); invalidate('schedule'); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  return (
    <Panel flush title={w.marks} meta={fmt.num(d.marks.length)}>
      <p className="px-4 pt-3 text-xs text-fg-2">{w.marksSub}</p>
      {d.canRecord && leaves.length > 0 && (
        <div className="grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6" data-stage-mark-form>
          <label className="flex flex-col gap-1 text-xs text-fg-2 lg:col-span-2">{w.activity}<select value={f.activityId} onChange={(e) => setF({ ...f, activityId: e.target.value })} className={inp}>{leaves.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name.slice(0, 50)}</option>)}</select></label>
          <label className="flex flex-col gap-1 text-xs text-fg-2">{w.kind}<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ProgressStageKind, stageKey: '' })} className={inp}>{KINDS.map((k) => <option key={k} value={k}>{w.kinds[k]}</option>)}</select></label>
          <label className="flex flex-col gap-1 text-xs text-fg-2">{w.stage}<select value={f.stageKey || stages[0]?.key} onChange={(e) => setF({ ...f, stageKey: e.target.value })} className={inp}>{stages.map((s) => <option key={s.key} value={s.key}>{s.name} ({fmt.num(s.pct)}%)</option>)}</select></label>
          <label className="flex flex-col gap-1 text-xs text-fg-2">{w.reachedOn}<input type="date" value={f.reachedOn} onChange={(e) => setF({ ...f, reachedOn: e.target.value })} className={inp} dir="ltr" /></label>
          <label className="flex flex-col gap-1 text-xs text-fg-2">{w.ref}<input value={f.reference} maxLength={200} onChange={(e) => setF({ ...f, reference: e.target.value })} className={inp} /></label>
          <div className="flex items-end lg:col-span-6"><Button variant="primary" disabled={busy || !f.activityId} onClick={() => void record()} data-record-stage>{w.record}</Button></div>
        </div>
      )}
      {d.marks.length === 0 ? <EmptyState title={w.none} /> : (
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{w.reachedOn}</th><th>{w.activity}</th><th>{w.kind}</th><th>{w.stage}</th><th className="text-end">{w.percent}</th><th>{w.ref}</th><th>{w.source}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">
              {d.marks.map((m) => {
                const st = d.stageTables.find((x) => x.kind === m.kind && x.version === m.tableNumber)?.stages.find((s) => s.key === m.stageKey);
                return (
                  <tr key={m.id} className="[&>td]:px-3 [&>td]:py-1.5" data-mark={names.get(m.activityId)?.code} data-outcome={m.outcome}>
                    <td className="num text-xs">{fmt.date(m.reachedOn)}</td><td className="text-xs"><span dir="ltr" className="text-fg-3">{names.get(m.activityId)?.code}</span> {names.get(m.activityId)?.name ?? '—'}</td>
                    <td className="text-xs">{w.kinds[m.kind]}</td><td className="text-xs">{st?.name ?? m.stageKey} <span className="text-fg-3">{fill(w.tableN, { n: String(m.tableNumber) })}</span></td>
                    <td className="num text-end text-xs">{fmt.num(m.percent)}%</td><td className="text-xs">{m.reference ?? '—'}</td><td className="text-xs">{w.sources[m.source] ?? m.source}</td>
                    <td><Badge tone={m.outcome === 'applied' ? 'success' : m.outcome === 'proposed' ? 'warning' : 'neutral'}>{w.outcomes[m.outcome as keyof typeof w.outcomes] ?? m.outcome}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
