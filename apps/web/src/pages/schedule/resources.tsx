/* Resources and cost of a project (PHASE6_PLAN 6.1 step PC-6; legacy rl2.js and the resource estimate) and the company
   resource library. Five kinds (labor, equipment, material, subcontract, other) with unit and unit price: the schedule
   becomes cost-loaded. Overhead resources over a period, capacity and over-allocation, levelling within float (applied
   to the schedule as "start no earlier than" constraints), a histogram and the planned cost over time. Prices and
   costs appear only for those who may see costs (the API leaves them out otherwise). */
import { useMemo, useState } from 'react';
import { BookOpen, ExternalLink, Plus, Scale, Trash2 } from 'lucide-react';
import { activityCosts, costByDay, dailyDemand, levelResources, overStats, resourceSummary, workCalendar, type LevelResult, type LoadInput, type ResourceDef, type ScheduleInput } from '@pax/domain';
import { BarChart, Button, cn, Dialog, DialogContent, KpiTile, LineChart, Panel, Segmented } from '@pax/ui';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { Alert, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { calOf, scheduleBody, type OverheadView, type ResourceKind, type ResourceView, type ScheduleData } from './workspace';

const KINDS: ResourceKind[] = ['labor', 'equipment', 'material', 'subcontract', 'other'];
const isRate = (k: ResourceKind) => k === 'labor' || k === 'equipment';
const DAY = 86_400_000;
const dn = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);
const asDef = (r: ResourceView): ResourceDef => ({ id: r.id, code: r.code, name: r.name, kind: r.kind, unit: r.unit, unitPrice: r.unitPrice, currency: r.currency, capacity: r.capacity });

/* the engine input of a saved schedule (the same mapping as the workspace) */
export function scheduleInputOf(d: ScheduleData): ScheduleInput {
  const s = d.schedule!;
  const parents = new Set(d.activities.map((a) => a.parentId).filter(Boolean) as string[]);
  return {
    start: s.startDate, calendar: calOf({ calendar: s.calendar, holidays: s.holidays, workdays: s.workdays ?? null, extraWorkdays: s.extraWorkdays ?? [] }), deadline: s.deadline, dataDate: s.dataDate, baseline: d.currentBaseline?.dates ?? null,
    calendars: (s.calendars ?? []).map((c) => ({ id: c.id, mode: 'all' as const, holidays: c.holidays, workdays: c.workdays, extraWorkdays: c.extraWorkdays })),
    weights: s.weightMode === 'manual' ? Object.fromEntries(d.activities.filter((a) => (a.weight ?? 0) > 0 && !parents.has(a.id)).map((a) => [a.id, a.weight!])) : s.weightMode === 'cost' ? s.weights ?? null : null,
    activities: d.activities.map((a) => {
      const p = parents.has(a.id);
      return { id: a.id, name: a.name, parentId: a.parentId, durationDays: a.milestone || p ? 0 : a.durationDays, milestone: a.milestone && !p, milestoneKind: a.milestone ? a.milestoneKind ?? 'finish' : undefined,
        predecessors: p ? [] : a.predecessors as never, constraint: (a.constraint as never) ?? null,
        progress: p ? 0 : a.actualFinish ? 1 : (a.progress ?? 0) / 100, actualStart: p ? null : a.actualStart ?? null, actualFinish: p ? null : a.actualFinish ?? null, calendarId: p ? null : a.calendarId ?? null };
    }),
  };
}

export function loadOf(d: ScheduleData, overheads: OverheadView[]): LoadInput | null {
  if (!d.schedule) return null;
  const s = d.schedule;
  return {
    calendar: calOf({ calendar: s.calendar, holidays: s.holidays, workdays: s.workdays ?? null, extraWorkdays: s.extraWorkdays ?? [] }), projectStart: s.startDate, projectFinish: s.totals?.forecastFinish ?? s.finish ?? s.startDate, overheads,
    activities: d.activities.filter((a) => a.result && !a.result.summary).map((a) => ({
      id: a.id, start: a.result!.forecastStart ?? a.result!.earlyStart, durationDays: a.result!.durationDays, internalDays: a.internalDays ?? null, milestone: a.milestone,
      actualStart: a.actualStart ?? null, actualFinish: a.actualFinish ?? null, assignments: a.resources ?? [],
    })),
  };
}

/* ---------------------------------------------------------------- shared resource table */

function ResourceTable({ rows, onChange, edit, canCost, usage, accounts }: {
  rows: ResourceView[]; onChange: (rows: ResourceView[]) => void; edit: boolean; canCost: boolean; usage?: Map<string, { quantity: number; cost: number | null }>;
  /* the project's cost accounts (PC-7): a column to link each resource to one */
  accounts?: { id: string; code: string; name: string }[];
}) {
  const { t, fmt } = useT();
  const rs = t.res;
  const set = (i: number, p: Partial<ResourceView>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const cell = 'h-7 w-full rounded-md border border-line-input bg-surface px-1.5 text-xs';
  const units = rs.units.split('|');
  return (
    <div className="overflow-x-auto scroll-thin">
      <datalist id="pax-units">{units.map((u) => <option key={u} value={u} />)}</datalist>
      <table className="w-full min-w-[980px] text-sm">
        <thead className="bg-surface-2 text-2xs font-medium text-fg-2">
          <tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
            <th className="w-24">{rs.cols.code}</th><th>{rs.cols.name}</th><th className="w-32">{rs.cols.kind}</th><th className="w-28">{rs.cols.unit}</th>
            {canCost && <th className="w-28 text-end">{rs.cols.price}</th>}<th className="w-16">{rs.cols.currency}</th><th className="w-24 text-end">{rs.cols.capacity}</th><th className="w-28">{rs.cols.group}</th>
            {accounts && <th className="w-28">{t.cost.cmCols.account}</th>}
            {usage && <th className="w-24 text-end">{rs.cols.quantity}</th>}{usage && canCost && <th className="w-32 text-end">{rs.cols.cost}</th>}<th className="w-8" />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => {
            const u = usage?.get(r.id);
            return (
              <tr key={r.id} className="[&>td]:px-2 [&>td]:py-1">
                <td>{edit ? <input value={r.code} maxLength={40} dir="ltr" onChange={(e) => set(i, { code: e.target.value })} className={cell} aria-label={rs.cols.code} /> : <span className="text-xs" dir="ltr">{r.code}</span>}</td>
                <td>{edit ? <input value={r.name} maxLength={200} onChange={(e) => set(i, { name: e.target.value })} className={cell} aria-label={rs.cols.name} /> : r.name}</td>
                <td>{edit ? <select value={r.kind} onChange={(e) => set(i, { kind: e.target.value as ResourceKind, capacity: isRate(e.target.value as ResourceKind) ? r.capacity : null })} className={cell} aria-label={rs.cols.kind}>{KINDS.map((k) => <option key={k} value={k}>{rs.kinds[k]}</option>)}</select> : <span className="text-xs">{rs.kinds[r.kind]}</span>}</td>
                <td>{edit ? <input value={r.unit} maxLength={20} list="pax-units" onChange={(e) => set(i, { unit: e.target.value })} className={cell} aria-label={rs.cols.unit} /> : <span className="text-xs">{r.unit}</span>}</td>
                {canCost && <td className="text-end">{edit ? <input type="number" min={0} step="any" value={r.unitPrice ?? ''} onChange={(e) => set(i, { unitPrice: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} className={cn(cell, 'num text-end')} aria-label={rs.cols.price} /> : <span className="num">{r.unitPrice === null ? '—' : fmt.qty(r.unitPrice)}</span>}</td>}
                <td>{edit ? <input value={r.currency} maxLength={3} dir="ltr" onChange={(e) => set(i, { currency: e.target.value.toUpperCase() })} className={cell} aria-label={rs.cols.currency} /> : <span className="text-xs" dir="ltr">{r.currency}</span>}</td>
                <td className="text-end">{edit ? <input type="number" min={0} step="any" value={r.capacity ?? ''} placeholder="—" onChange={(e) => set(i, { capacity: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} className={cn(cell, 'num text-end')} aria-label={rs.cols.capacity} /> : <span className="num">{r.capacity === null ? '—' : fmt.qty(r.capacity)}</span>}</td>
                <td>{edit ? <input value={r.group ?? ''} maxLength={100} onChange={(e) => set(i, { group: e.target.value || null })} className={cell} aria-label={rs.cols.group} /> : <span className="text-xs">{r.group ?? ''}</span>}</td>
                {accounts && <td>{edit ? <select value={r.costAccountId ?? ''} onChange={(e) => set(i, { costAccountId: e.target.value || null })} className={cell} aria-label={t.cost.cmCols.account}><option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select> : <span className="text-xs">{accounts.find((a) => a.id === r.costAccountId)?.code ?? '—'}</span>}</td>}
                {usage && <td className="num whitespace-nowrap text-end text-xs">{u && u.quantity ? `${fmt.qty(u.quantity)} ${r.unit}` : '—'}</td>}
                {usage && canCost && <td className="num whitespace-nowrap text-end text-xs">{u && u.cost ? fmt.money(u.cost, r.currency) : '—'}</td>}
                <td>{edit && <button type="button" aria-label={rs.remove} title={rs.remove} className="rounded p-1 text-fg-3 hover:text-danger" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const blankResource = (currency: string): ResourceView => ({ id: crypto.randomUUID(), libraryId: null, code: '', name: '', kind: 'labor', unit: '', unitPrice: null, currency, capacity: null, group: null, note: null, active: true });
const valid = (rows: ResourceView[]) => rows.every((r) => r.code.trim() && r.name.trim() && r.unit.trim() && /^[A-Z]{3}$/.test(r.currency));
const dupOf = (rows: ResourceView[]) => { const seen = new Set<string>(); for (const r of rows) { const k = r.code.trim().toLowerCase(); if (seen.has(k)) return r.code; seen.add(k); } return null; };
const bodyOf = (r: ResourceView, canCost: boolean, withAccount = false) => ({
  ...(withAccount ? { costAccountId: r.costAccountId ?? null } : {}),
  id: r.id, ...(r.libraryId ? { libraryId: r.libraryId } : {}), code: r.code.trim(), name: r.name.trim(), kind: r.kind, unit: r.unit.trim(), currency: r.currency,
  ...(canCost ? { unitPrice: r.unitPrice } : {}), capacity: r.capacity, group: r.group, note: r.note, active: r.active,
});
const commonCurrency = (rows: ResourceView[], lang: string) => { const c = new Map<string, number>(); rows.forEach((r) => c.set(r.currency, (c.get(r.currency) ?? 0) + 1)); return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? (lang === 'fa' ? 'IRR' : 'EUR'); };

/* ---------------------------------------------------------------- project page */

export function ResourcesPage({ projectId }: { projectId: string }) {
  const r = useResource((signal) => api<ScheduleData>('GET', `/project-controls/projects/${projectId}/schedule`, { signal }), [projectId], ['schedule']);
  return <Loaded r={r}>{(d) => <Resources key={JSON.stringify([d.resources, d.overheads])} projectId={projectId} d={d} />}</Loaded>;
}

function Resources({ projectId, d }: { projectId: string; d: ScheduleData }) {
  const { t, fmt, lang } = useT();
  const rs = t.res;
  const toast = useToast();
  const canCost = Boolean(d.canCost);
  const edit = Boolean(d.canResources);
  const saved = useMemo(() => ({ resources: d.resources ?? [], overheads: d.overheads ?? [] }), [d]);
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [leveling, setLeveling] = useState<string[] | null>(null);
  /* the cost accounts, for those who may see costs (PC-7) */
  const costR = useResource((signal) => (canCost ? api<{ accounts: { id: string; code: string; name: string }[] }>('GET', `/project-controls/projects/${projectId}/cost`, { signal, quiet: true }).catch(() => null) : Promise.resolve(null)), [projectId, canCost], ['cost']);
  const accounts = costR.data?.accounts.length ? costR.data.accounts : undefined;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const defs = draft.resources.map(asDef);
  const L = useMemo(() => loadOf(d, draft.overheads), [d, draft.overheads]);
  const summary = useMemo(() => (L ? resourceSummary(L, defs) : []), [L, JSON.stringify(defs)]); // eslint-disable-line react-hooks/exhaustive-deps
  const usage = new Map(summary.map((x) => [x.resource.id, { quantity: x.quantity, cost: x.cost }]));
  const costBy: Record<string, number> = {}; const kindCost: Record<string, Record<string, number>> = {};
  for (const x of summary) if (x.cost) { const c = x.resource.currency ?? ''; costBy[c] = (costBy[c] ?? 0) + x.cost; (kindCost[x.resource.kind] ??= {})[c] = ((kindCost[x.resource.kind] ?? {})[c] ?? 0) + x.cost; }
  const sumKind = (k: ResourceKind) => summary.filter((x) => x.resource.kind === k).reduce((n, x) => n + x.quantity, 0);
  const laborPeak = L ? overStats(dailyDemand(L, (id) => defs.find((r) => r.id === id)?.kind === 'labor'), null).peak : 0;
  const over = summary.filter((x) => x.overDays > 0);
  const unpriced = canCost ? draft.resources.filter((r) => r.unitPrice === null && usage.get(r.id)?.quantity).length : 0;

  const save = async () => {
    if (!valid(draft.resources)) { toast(rs.needFields, 'danger'); return; }
    const dup = dupOf(draft.resources); if (dup) { toast(fill(rs.dupCode, { code: dup }), 'danger'); return; }
    setBusy(true);
    try {
      await api('PUT', `/project-controls/projects/${projectId}/resources`, { body: { resources: draft.resources.map((r) => bodyOf(r, canCost, Boolean(accounts))), overheads: draft.overheads.map((o) => ({ resourceId: o.resourceId, unitsPerDay: o.unitsPerDay, from: o.from, to: o.to, note: o.note })) } });
      toast(rs.saved); invalidate('schedule');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'resource-in-use') toast(fill(rs.inUse, { codes: e.errors.map((x) => x.message).join('، ') }), 'danger');
      else toast(errorText(t, e), 'danger');
    } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <p className="max-w-3xl flex-1 text-sm text-fg-2">{rs.sub}{!canCost && <span className="mt-1 block text-xs text-fg-3">{rs.pricesHidden}</span>}</p>
        {edit && dirty && <span className="self-center text-xs text-warning">{rs.unsaved}</span>}
        {edit && dirty && <Button variant="ghost" onClick={() => setDraft(saved)}>{rs.discard}</Button>}
        {edit && <Button variant="primary" disabled={!dirty || busy} onClick={() => void save()}>{rs.save}</Button>}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {canCost && <div className="col-span-2"><KpiTile label={rs.kpiCost} value={Object.keys(costBy).length ? Object.entries(costBy).map(([c, v]) => fmt.money(v, c)).join(' + ') : '—'} sub={unpriced ? fill(rs.unpriced, { n: fmt.num(unpriced) }) : undefined} tone={unpriced ? 'warning' : undefined} /></div>}
        <KpiTile label={rs.kpiLabor} value={fmt.num(sumKind('labor'))} />
        <KpiTile label={rs.kpiEquipment} value={fmt.num(sumKind('equipment'))} />
        <KpiTile label={rs.kpiPeak} value={fmt.qty(laborPeak)} />
        <KpiTile label={rs.kpiOver} value={over.length ? fmt.num(over.length) : rs.noneOver} tone={over.length ? 'danger' : 'success'} sub={over.map((x) => x.resource.code).join(', ') || undefined} />
      </div>

      <Panel flush title={rs.title} meta={fmt.num(draft.resources.length)} actions={edit && (
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setPicking(true)}><BookOpen className="size-3.5" />{t.res.library.pick}</Button>
          <Button size="sm" variant="secondary" onClick={() => setDraft((x) => ({ ...x, resources: [...x.resources, blankResource(commonCurrency(x.resources, lang))] }))}><Plus className="size-3.5" />{rs.add}</Button>
        </div>
      )}>
        {draft.resources.length === 0 ? <p className="p-4 text-sm text-fg-2">{rs.noResources}</p>
          : <ResourceTable rows={draft.resources} onChange={(resources) => setDraft((x) => ({ resources, overheads: x.overheads.filter((o) => resources.some((r) => r.id === o.resourceId)) }))} edit={edit} canCost={canCost} usage={usage} accounts={accounts} />}
        {canCost && Object.keys(kindCost).length > 0 && (
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line px-4 py-2 text-xs"><span className="font-medium text-fg-2">{rs.byKind}:</span>
            {KINDS.filter((k) => kindCost[k]).map((k) => <span key={k}>{rs.kinds[k]}: <span className="num font-medium">{Object.entries(kindCost[k]!).map(([c, v]) => fmt.money(v, c)).join(' + ')}</span></span>)}</div>
        )}
      </Panel>

      <Overheads rows={draft.overheads} resources={draft.resources} edit={edit} onChange={(overheads) => setDraft((x) => ({ ...x, overheads }))} L={L} />

      {d.schedule && L && <Capacity summary={summary} onLevel={(ids) => setLeveling(ids)} dirty={dirty} />}
      {d.schedule && L && <Histogram L={L} resources={draft.resources} />}
      {d.schedule && L && canCost && <CostCurve L={L} defs={defs} />}
      {d.schedule && L && <ActivityCosts projectId={projectId} d={d} L={L} defs={defs} canCost={canCost} />}

      {picking && <LibraryPick have={draft.resources} onClose={() => setPicking(false)} onPick={(items) => { setDraft((x) => ({ ...x, resources: [...x.resources, ...items] })); toast(fill(t.res.library.picked, { n: fmt.num(items.length) })); }} />}
      {leveling && <LevelDialog projectId={projectId} d={d} defs={defs.filter((r) => leveling.includes(r.id))} overheads={draft.overheads} onClose={() => setLeveling(null)} />}
    </div>
  );
}

function Overheads({ rows, resources, edit, onChange, L }: { rows: OverheadView[]; resources: ResourceView[]; edit: boolean; onChange: (r: OverheadView[]) => void; L: LoadInput | null }) {
  const { t, fmt } = useT();
  const rs = t.res;
  const set = (i: number, p: Partial<OverheadView>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const cell = 'h-7 rounded-md border border-line-input bg-surface px-1.5 text-xs';
  const byId = new Map(resources.map((r) => [r.id, r]));
  return (
    <Panel flush title={rs.overheadTitle} meta={fmt.num(rows.length)} actions={edit && resources.length > 0 && <Button size="sm" variant="secondary" onClick={() => onChange([...rows, { resourceId: (resources.find((r) => r.kind === 'labor') ?? resources[0]!).id, unitsPerDay: 1, from: null, to: null, note: null }])}><Plus className="size-3.5" />{rs.overheadAdd}</Button>}>
      <p className="px-4 pt-3 text-xs text-fg-2">{rs.overheadSub}</p>
      {rows.length === 0 ? <p className="p-4 text-sm text-fg-3">{rs.noOverhead}</p> : (
        <table className="mt-2 w-full text-sm">
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{rs.cols.resources}</th><th>{rs.perDay}</th><th>{rs.from}</th><th>{rs.to}</th><th className="text-end">{rs.cols.quantity}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((o, i) => {
              const res = byId.get(o.resourceId);
              const q = L ? workCalendar(L.calendar).between(dn(o.from ?? L.projectStart), dn(o.to ?? L.projectFinish)) * o.unitsPerDay : 0;
              return (
                <tr key={i} className="[&>td]:px-3 [&>td]:py-1">
                  <td>{edit ? <select value={o.resourceId} onChange={(e) => set(i, { resourceId: e.target.value })} className={cn(cell, 'max-w-xs')}>{resources.map((r) => <option key={r.id} value={r.id}>{r.code} · {r.name}</option>)}</select> : `${res?.code ?? ''} · ${res?.name ?? ''}`}</td>
                  <td>{edit ? <input type="number" min={0.001} step="any" value={o.unitsPerDay} onChange={(e) => set(i, { unitsPerDay: Math.max(0.001, Number(e.target.value) || 0.001) })} className={cn(cell, 'num w-20')} /> : fmt.qty(o.unitsPerDay)}</td>
                  <td>{edit ? <input type="date" value={o.from ?? ''} onChange={(e) => set(i, { from: e.target.value || null })} className={cn(cell, 'num')} dir="ltr" /> : fmt.date(o.from)}</td>
                  <td>{edit ? <input type="date" value={o.to ?? ''} onChange={(e) => set(i, { to: e.target.value || null })} className={cn(cell, 'num')} dir="ltr" /> : fmt.date(o.to)}</td>
                  <td className="num text-end text-xs">{fmt.qty(q)} {res?.unit}</td>
                  <td>{edit && <button type="button" aria-label={rs.remove} className="rounded p-1 text-fg-3 hover:text-danger" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function Capacity({ summary, onLevel, dirty }: { summary: ReturnType<typeof resourceSummary>; onLevel: (ids: string[]) => void; dirty: boolean }) {
  const { t, fmt } = useT();
  const rs = t.res;
  const rows = summary.filter((x) => x.resource.capacity);
  const over = rows.filter((x) => x.overDays > 0);
  return (
    <Panel flush title={rs.capTitle} meta={rs.capSub} actions={over.length > 1 && <Button size="sm" variant="secondary" disabled={dirty} onClick={() => onLevel(over.map((x) => x.resource.id))}><Scale className="size-3.5" />{rs.levelAll}</Button>}>
      {rows.length === 0 ? <p className="p-4 text-sm text-fg-2">{rs.noCap}</p> : (
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{rs.cols.resources}</th><th className="text-end">{rs.cols.capacity}</th><th className="text-end">{rs.peak}</th><th className="text-end">{rs.overDays}</th><th>{rs.firstOver}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((x) => (
              <tr key={x.resource.id} className="[&>td]:px-3 [&>td]:py-1.5">
                <td><span className="text-2xs text-fg-2" dir="ltr">{x.resource.code}</span> {x.resource.name}</td>
                <td className="num text-end">{fmt.qty(x.resource.capacity!)}</td>
                <td className={cn('num text-end', x.peak > x.resource.capacity! && 'font-semibold text-danger')}>{fmt.qty(x.peak)}</td>
                <td className={cn('num text-end', x.overDays && 'font-semibold text-danger')}>{fmt.num(x.overDays)}</td>
                <td className="num">{fmt.date(x.firstOver)}</td>
                <td className="text-end">{x.overDays > 0 && <Button size="sm" variant="secondary" disabled={dirty} onClick={() => onLevel([x.resource.id])}>{rs.level}</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function LevelDialog({ projectId, d, defs, overheads, onClose }: { projectId: string; d: ScheduleData; defs: ResourceDef[]; overheads: OverheadView[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const rs = t.res;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const res: LevelResult | null = useMemo(() => levelResources(scheduleInputOf(d), {
    assignments: Object.fromEntries(d.activities.map((a) => [a.id, a.resources ?? []])), internalDays: Object.fromEntries(d.activities.map((a) => [a.id, a.internalDays ?? null])), overheads,
  }, defs), [d, defs, overheads]);
  const act = new Map(d.activities.map((a) => [a.id, a]));
  const left = res?.perResource.some((x) => x.after.days > 0);
  const apply = async () => {
    if (!res) return;
    setBusy(true);
    try {
      const to = new Map(res.moves.map((m) => [m.id, m.to]));
      await api('PUT', `/project-controls/projects/${projectId}/schedule`, { body: scheduleBody(d, d.activities.map((a) => (to.has(a.id) && !a.constraint ? { ...a, constraint: { type: 'SNET', date: to.get(a.id)! } } : a))) });
      toast(fill(rs.lvApplied, { n: fmt.num(res.moves.length) })); invalidate('schedule'); onClose();
    } catch (e) { toast(errorText(t, e), 'danger'); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent title={rs.lvTitle} description={rs.lvSub} closeLabel={t.common.close} className="w-[min(760px,calc(100vw-32px))]">
        <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto p-4">
          {!res ? <Alert>{t.schedule.invalid}</Alert> : (
            <>
              <table className="w-full text-sm">
                <thead className="text-2xs text-fg-2"><tr className="[&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{rs.cols.resources}</th><th className="text-end">{rs.overDays}</th><th className="text-end">{rs.peak}</th></tr></thead>
                <tbody>{res.perResource.map((x) => { const r = defs.find((y) => y.id === x.resourceId)!; return (
                  <tr key={x.resourceId}><td>{r.code} · {r.name}</td><td className="num text-end">{fmt.num(x.before.days)} → <span className={x.after.days ? 'text-warning' : 'text-success'}>{fmt.num(x.after.days)}</span></td><td className="num text-end">{fmt.qty(x.before.peak)} → {fmt.qty(x.after.peak)}</td></tr>); })}</tbody>
              </table>
              {res.moves.length === 0 ? <p className="text-sm text-fg-2">{rs.lvNone}</p> : (
                <>
                  <p className="text-xs font-medium text-fg-2">{rs.lvMoves}: {fmt.num(res.moves.length)}</p>
                  <table className="w-full text-sm">
                    <thead className="text-2xs text-fg-2"><tr className="[&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{t.schedule.code}</th><th>{rs.cols.activity}</th><th>{rs.lvCurrent}</th><th>{rs.lvProposed}</th><th className="text-end">{rs.lvDays}</th></tr></thead>
                    <tbody className="divide-y divide-line">{res.moves.map((m) => (
                      <tr key={m.id} className="[&>td]:py-1"><td className="text-2xs" dir="ltr">{act.get(m.id)?.code}</td><td>{act.get(m.id)?.name}</td><td className="num">{fmt.date(m.from)}</td><td className="num">{fmt.date(m.to)}</td><td className="num text-end">+{fmt.num(m.days)}</td></tr>
                    ))}</tbody>
                  </table>
                </>
              )}
              {left && <p className="text-xs text-warning">{rs.lvLeft}</p>}
              {!d.canManage && res.moves.length > 0 && <p className="text-xs text-fg-2">{rs.lvNoManage}</p>}
            </>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={onClose}>{t.common.close}</Button>
            {res && res.moves.length > 0 && d.canManage && <Button variant="primary" disabled={busy} onClick={() => void apply()}>{rs.lvApply}</Button>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* bars of the planned demand with the capacity line; days over capacity in red */
function Histogram({ L, resources }: { L: LoadInput; resources: ResourceView[] }) {
  const { t, fmt } = useT();
  const rs = t.res;
  const [pick, setPick] = useState<string>('labor');
  const [mode, setMode] = useState<'d' | 'w'>('w');
  const [off, setOff] = useState(0);
  const one = resources.find((r) => r.id === pick);
  const want = (id: string) => { const r = resources.find((x) => x.id === id); return pick === 'labor' || pick === 'equipment' ? r?.kind === pick : id === pick; };
  const use = useMemo(() => dailyDemand(L, want), [L, pick, resources]); // eslint-disable-line react-hooks/exhaustive-deps
  const cap = one?.capacity ?? null;
  const s0 = dn(L.projectStart); const e0 = dn(L.projectFinish);
  const wc = useMemo(() => workCalendar(L.calendar), [L.calendar]);
  const cal = (x: number) => wc.isWork(x);
  const bars: { label: string; v: number }[] = [];
  if (mode === 'd') {
    const start = Math.max(s0, Math.min(dn(today()), e0) - 21) + off;
    for (let x = start, n = 0; x <= e0 + 400 && n < 45; x++) { if (!cal(x)) continue; bars.push({ label: isoOf(x), v: use.get(x) ?? 0 }); n++; }
  } else {
    for (let x = s0; x <= e0 && bars.length < 160; x += 7) { let v = 0; for (let k = x; k < x + 7; k++) v = Math.max(v, use.get(k) ?? 0); bars.push({ label: isoOf(x), v }); }
  }
  const max = Math.max(1, cap ?? 0, ...bars.map((b) => b.v)) * 1.1;
  const W = 900; const H = 220; const pad = { l: 40, r: 8, t: 10, b: 26 };
  const bw = (W - pad.l - pad.r) / Math.max(1, bars.length);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => (max / 1.1) * f);
  const every = Math.max(1, Math.round(bars.length / 10));
  return (
    <Panel title={rs.histTitle} actions={
      <div className="flex flex-wrap items-center gap-2">
        <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label={rs.histTitle} className="h-7 max-w-xs rounded-md border border-line-input bg-surface px-1.5 text-xs">
          <option value="labor">{rs.histAllLabor}</option><option value="equipment">{rs.histAllEquip}</option>
          {resources.map((r) => <option key={r.id} value={r.id}>{rs.kinds[r.kind]}: {r.code} · {r.name}</option>)}
        </select>
        <Segmented ariaLabel={rs.histTitle} value={mode} onChange={(v) => { setMode(v); setOff(0); }} options={[{ value: 'd', label: rs.daily }, { value: 'w', label: rs.weekly }]} />
        {mode === 'd' && <><Button size="sm" variant="ghost" onClick={() => setOff((o) => o - 30)}>{rs.prev}</Button><Button size="sm" variant="ghost" onClick={() => setOff(0)}>{rs.today}</Button><Button size="sm" variant="ghost" onClick={() => setOff((o) => o + 30)}>{rs.next}</Button></>}
      </div>}>
      {bars.every((b) => !b.v) ? <p className="text-sm text-fg-2">{rs.noDemand}</p> : (
        <div dir="ltr">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-[220px] w-full" role="img" aria-label={rs.histTitle} preserveAspectRatio="none">
            {ticks.map((v) => <g key={v}><line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--viz-grid)" /><text x={pad.l - 4} y={y(v)} dy="0.32em" textAnchor="end" fontSize="10" fill="var(--fg-2)">{fmt.compact(v)}</text></g>)}
            {bars.map((b, i) => (
              <g key={b.label}>
                <rect x={pad.l + i * bw + bw * 0.15} y={y(b.v)} width={bw * 0.7} height={Math.max(0, y(0) - y(b.v))} fill={cap && b.v > cap + 1e-9 ? 'var(--viz-critical)' : 'var(--viz-primary-700)'} rx={2}><title>{`${fmt.date(b.label)}: ${fmt.qty(b.v)}`}</title></rect>
                {i % every === 0 && <text x={pad.l + i * bw + bw / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--fg-2)">{fmt.date(b.label)}</text>}
              </g>
            ))}
            {cap && <line x1={pad.l} x2={W - pad.r} y1={y(cap)} y2={y(cap)} stroke="var(--viz-neutral-700)" strokeDasharray="5 4" strokeWidth={1.25} />}
          </svg>
          <div className="mt-1 flex flex-wrap gap-4 text-2xs text-fg-2" dir="auto">
            <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-accent" />{rs.demand}</span>
            {cap && <><span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-danger" />{rs.overCap}</span><span className="inline-flex items-center gap-1"><span className="h-0 w-4 border-t-2 border-dashed border-danger" />{rs.capacityLine}: {fmt.qty(cap)}</span></>}
          </div>
        </div>
      )}
    </Panel>
  );
}

function CostCurve({ L, defs }: { L: LoadInput; defs: ResourceDef[] }) {
  const { t, fmt } = useT();
  const rs = t.res;
  const by = useMemo(() => costByDay(L, defs), [L, defs]);
  const currencies = [...by.keys()];
  const [cur, setCur] = useState(currencies[0] ?? '');
  const m = by.get(cur) ?? by.get(currencies[0] ?? '');
  if (!m || !m.size) return <Panel title={rs.costTitle}><p className="text-sm text-fg-2">{rs.noCost}</p></Panel>;
  /* months of the reader's calendar */
  const months = new Map<string, number>(); const labels = new Map<string, string>();
  for (const [d, v] of [...m.entries()].sort((a, b) => a[0] - b[0])) { const mo = fmt.monthOf(isoOf(d)); months.set(mo.key, (months.get(mo.key) ?? 0) + v); if (!labels.has(mo.key)) labels.set(mo.key, mo.label); }
  const xs = [...months.keys()]; let acc = 0; const cum = xs.map((k) => (acc += months.get(k)!));
  const c = cur || currencies[0]!;
  /* large amounts (rials) are drawn in thousands or millions so the axis stays readable */
  const top = Math.max(...cum, 1); const scale = top >= 1e10 ? 1e9 : top >= 1e7 ? 1e6 : top >= 1e4 ? 1e3 : 1;
  const unit = scale > 1 ? `×${fmt.compact(scale)} ${c}` : c;
  return (
    <Panel title={rs.costTitle} actions={currencies.length > 1 && <Segmented ariaLabel={rs.cols.currency} value={c} onChange={setCur} options={currencies.map((x) => ({ value: x, label: x }))} />}>
      <div className="grid gap-4 lg:grid-cols-2">
        <div><p className="mb-1 text-xs font-medium text-fg-2">{rs.monthly} ({unit})</p>
          <BarChart data={xs.map((x) => ({ x, values: [months.get(x)! / scale] }))} series={[{ label: rs.monthly, role: 'actual' }]} height={220} xLabel={(x) => labels.get(x) ?? x} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.money(v * scale, c)} ariaLabel={rs.monthly} /></div>
        <div><p className="mb-1 text-xs font-medium text-fg-2">{rs.cumulative} ({unit})</p>
          <LineChart xs={xs} height={220} xTickEvery={Math.max(1, Math.round(xs.length / 6))} series={[{ label: rs.cumulative, values: cum.map((v) => v / scale), role: 'actual', area: true }]} xLabel={(x) => labels.get(x) ?? x} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.money(v * scale, c)} ariaLabel={rs.cumulative} /></div>
      </div>
    </Panel>
  );
}

function ActivityCosts({ projectId, d, L, defs, canCost }: { projectId: string; d: ScheduleData; L: LoadInput; defs: ResourceDef[]; canCost: boolean }) {
  const { t, fmt } = useT();
  const rs = t.res;
  const costs = useMemo(() => activityCosts(L, defs), [L, defs]);
  const byId = new Map(defs.map((r) => [r.id, r]));
  const rows = d.activities.filter((a) => (a.resources ?? []).length && a.result && !a.result.summary);
  return (
    <Panel flush title={rs.actTitle} meta={fmt.num(rows.length)}>
      {rows.length === 0 ? <p className="p-4 text-sm text-fg-2">{rs.actNone}</p> : (
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{t.schedule.code}</th><th>{rs.cols.activity}</th><th>{rs.cols.resources}</th>{canCost && <th className="text-end">{rs.cols.cost}</th>}<th /></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((a) => {
                const c = costs.get(a.id);
                return (
                  <tr key={a.id} className="[&>td]:px-3 [&>td]:py-1.5">
                    <td className="text-2xs text-fg-2" dir="ltr">{a.code}</td>
                    <td>{a.name}</td>
                    <td className="text-xs text-fg-2">{(a.resources ?? []).map((x) => { const r = byId.get(x.resourceId); return r ? `${r.code}: ${x.unitsPerDay ? `${fmt.qty(x.unitsPerDay)} ${rs.perDayShort}` : `${fmt.qty(x.quantity ?? 0)} ${r.unit}`}` : ''; }).join(' · ')}</td>
                    {canCost && <td className="num whitespace-nowrap text-end">{c && Object.keys(c.byCurrency).length ? Object.entries(c.byCurrency).map(([k, v]) => fmt.money(v, k)).join(' + ') : '—'}</td>}
                    <td className="text-end"><Button size="icon-sm" variant="ghost" aria-label={rs.openInSchedule} title={rs.openInSchedule} onClick={() => navigate(`/p/${projectId}`, { tab: 'schedule', sel: a.id })}><ExternalLink className="size-3.5" /></Button></td>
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

/* ---------------------------------------------------------------- library */

interface Library { items: ResourceView[]; canEdit: boolean; canCost: boolean }

function LibraryPick({ have, onClose, onPick }: { have: ResourceView[]; onClose: () => void; onPick: (r: ResourceView[]) => void }) {
  const { t, fmt } = useT();
  const lb = t.res.library;
  const r = useResource((signal) => api<Library>('GET', '/project-controls/resource-library', { signal, quiet: true }), [], ['resource-library']);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const taken = new Set(have.map((x) => x.libraryId).filter(Boolean));
  const codes = new Set(have.map((x) => x.code.toLowerCase()));
  const list = (r.data?.items ?? []).filter((x) => x.active && !taken.has(x.id));
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent title={lb.pickTitle} description={lb.pickSub} closeLabel={t.common.close} className="w-[min(720px,calc(100vw-32px))]">
        <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto p-4">
          {r.error ? <Alert tone="info">{lb.noAccess}</Alert> : !r.data ? <p className="text-sm text-fg-2">…</p> : r.data.items.length === 0 ? <p className="text-sm text-fg-2">{lb.empty}</p> : list.length === 0 ? <p className="text-sm text-fg-2">{lb.allTaken}</p> : (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {list.map((x) => (
                <li key={x.id}><label className="flex items-center gap-3 px-3 py-2 text-sm">
                  <input type="checkbox" checked={sel.has(x.id)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(x.id); else n.delete(x.id); return n; })} />
                  <span className="w-20 text-2xs text-fg-2" dir="ltr">{x.code}</span><span className="flex-1">{x.name}</span>
                  <span className="text-xs text-fg-2">{t.res.kinds[x.kind]} · {x.unit}</span>
                  {x.unitPrice !== null && <span className="num text-xs">{fmt.money(x.unitPrice, x.currency)}</span>}
                </label></li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>{t.common.close}</Button>
            <Button variant="primary" disabled={!sel.size} onClick={() => {
              onPick(list.filter((x) => sel.has(x.id)).map((x) => { let code = x.code; let n = 2; while (codes.has(code.toLowerCase())) code = `${x.code}-${n++}`; codes.add(code.toLowerCase()); return { ...x, id: crypto.randomUUID(), libraryId: x.id, code }; }));
              onClose();
            }}>{lb.pick.replace('…', '')} ({fmt.num(sel.size)})</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* the company library page (#/m/project-controls/resource-library) */
export function ResourceLibrary() {
  const r = useResource((signal) => api<Library>('GET', '/project-controls/resource-library', { signal }), [], ['resource-library']);
  const { t } = useT();
  if (r.error instanceof ApiError && (r.error.status === 403 || r.error.status === 404)) return <Alert tone="info">{t.res.library.noAccess}</Alert>;
  return <Loaded r={r}>{(d) => <LibraryEditor key={JSON.stringify(d.items)} d={d} />}</Loaded>;
}

function LibraryEditor({ d }: { d: Library }) {
  const { t, fmt, lang } = useT();
  const rs = t.res;
  const toast = useToast();
  const [rows, setRows] = useState(d.items);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<'all' | ResourceKind>('all');
  const dirty = JSON.stringify(rows) !== JSON.stringify(d.items);
  const save = async () => {
    if (!valid(rows)) { toast(rs.needFields, 'danger'); return; }
    const dup = dupOf(rows); if (dup) { toast(fill(rs.dupCode, { code: dup }), 'danger'); return; }
    setBusy(true);
    try { await api('PUT', '/project-controls/resource-library', { body: { resources: rows.map((r) => { const { libraryId: _l, ...b } = bodyOf(r, d.canCost) as ReturnType<typeof bodyOf> & { libraryId?: string }; return b; }) } }); toast(rs.saved); invalidate('resource-library'); }
    catch (e) { toast(errorText(t, e), 'danger'); } finally { setBusy(false); }
  };
  const shown = kind === 'all' ? rows : rows.filter((r) => r.kind === kind);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <p className="max-w-3xl flex-1 text-sm text-fg-2">{rs.library.sub}{!d.canCost && <span className="mt-1 block text-xs text-fg-3">{rs.pricesHidden}</span>}</p>
        {d.canEdit && dirty && <Button variant="ghost" onClick={() => setRows(d.items)}>{rs.discard}</Button>}
        {d.canEdit && <Button variant="primary" disabled={!dirty || busy} onClick={() => void save()}>{rs.save}</Button>}
      </div>
      <Panel flush title={rs.library.title} meta={fmt.num(rows.length)} actions={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented ariaLabel={rs.cols.kind} value={kind} onChange={setKind} options={[{ value: 'all', label: t.milestones.filters.all }, ...KINDS.map((k) => ({ value: k, label: rs.kinds[k] }))]} />
          {d.canEdit && <Button size="sm" variant="secondary" onClick={() => setRows((x) => [...x, { ...blankResource(commonCurrency(x, lang)), kind: kind === 'all' ? 'labor' : kind }])}><Plus className="size-3.5" />{rs.add}</Button>}
        </div>}>
        {rows.length === 0 ? <p className="p-4 text-sm text-fg-2">{rs.library.empty}</p>
          : <ResourceTable rows={shown} edit={d.canEdit} canCost={d.canCost} onChange={(next) => setRows(kind === 'all' ? next : [...rows.filter((r) => r.kind !== kind), ...next])} />}
      </Panel>
    </div>
  );
}
