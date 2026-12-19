/* Risk management (F-012; legacy "changes and risk" and Monte Carlo P50/P80): the register of threats and opportunities
   with owner, probability and impact before and after the response, the response and its action, links to activities
   and cost accounts; the 5 × 5 matrix; the Monte Carlo analysis of finish and cost run on the server and kept. Money is
   shown only with the cost permission. Charts only through the viz layer (@pax/ui). */
import { useMemo, useState } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import { RISK_CATEGORIES, RISK_RESPONSES, riskEmv, riskImpact, riskLevel, riskMatrix, riskScore, riskSummary, type RiskCategory, type RiskKind, type RiskLevel, type RiskResponse, type RiskStatus, type SimulationResult, type ThreePoint } from '@pax/domain';
import { Badge, BarChart, Button, cn, Dialog, DialogContent, EmptyState, HBars, HeatGrid, KpiTile, LineChart, Panel, Segmented, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { ConfirmDialog, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import type { CostData } from './cost';
import type { ScheduleData } from './workspace';

interface Assessment { probability: number; impactSchedule: number | null; impactCost: number | null; impactOther: number | null }
export interface Risk extends Assessment {
  id: string; number: string; title: string; kind: RiskKind; category: RiskCategory; status: RiskStatus; description: string | null; trigger: string | null; identifiedOn: string;
  ownerUserId: string | null; ownerName: string | null; response: RiskResponse | null; responsePlan: string | null; actionOwner: string | null; actionDue: string | null; residual: Assessment | null;
  chance: number | null; days: ThreePoint | null; cost: ThreePoint | null; currency: string | null; activities: string[]; costAccounts: string[]; closedOn: string | null; version: number; updatedAt: string;
}
interface Run { id: string; at: string; dataDate: string | null; iterations: number; risks: number; deterministicFinish: string; p50Finish: string; p80Finish: string; currency: string | null; deterministicCost: number | null; p50Cost: number | null; p80Cost: number | null; onTime: number }
interface Settings { iterations: number; seed: number; durationMinPct: number; durationMlPct: number; durationMaxPct: number; ranges: Record<string, ThreePoint>; saved: boolean; costBase: number | null; costMinPct: number | null; costMaxPct: number | null; costPerDay: number | null }
export interface RiskData { items: Risk[]; settings: Settings; currency: string | null; latest: (Run & { result: SimulationResult }) | null; runs: Run[]; canManage: boolean; canCost: boolean }
interface Member { userId: string; displayName: string | null; active: boolean }

const STATUS_TONE: Record<RiskStatus, Tone> = { open: 'warning', monitoring: 'info', occurred: 'danger', closed: 'neutral' };
const LEVEL_TONE: Record<RiskLevel, Tone> = { low: 'success', medium: 'warning', high: 'danger', critical: 'danger' };
const today = () => new Date().toISOString().slice(0, 10);
const levelOf = (a: Assessment) => riskLevel(riskScore(a.probability, riskImpact(a)));
const DAY = 86_400_000;

export function RisksPage({ projectId }: { projectId: string }) {
  const reg = useResource((signal) => api<RiskData>('GET', `/project-controls/projects/${projectId}/risks`, { signal }), [projectId], ['risks']);
  const sched = useResource((signal) => api<ScheduleData>('GET', `/project-controls/projects/${projectId}/schedule`, { signal }), [projectId], ['schedule']);
  return <Loaded r={reg}>{(r) => <Loaded r={sched}>{(d) => <Risks projectId={projectId} r={r} d={d} />}</Loaded>}</Loaded>;
}

function Risks({ projectId, r, d }: { projectId: string; r: RiskData; d: ScheduleData }) {
  const { t, fmt } = useT();
  const c = t.pc1.risk;
  const [tab, setTab] = useState<'register' | 'matrix' | 'analysis'>('register');
  const [filter, setFilter] = useState<'all' | 'active' | 'mine'>('active');
  const [open, setOpen] = useState<Risk | 'new' | null>(null);
  const cost = useResource((signal) => (r.canCost ? api<CostData>('GET', `/project-controls/projects/${projectId}/cost`, { signal, quiet: true }).catch(() => null) : Promise.resolve(null)), [projectId, r.canCost], ['cost']);
  const members = useResource((signal) => api<{ items: Member[] }>('GET', `/company-core/projects/${projectId}/members`, { signal, quiet: true }).catch(() => ({ items: [] as Member[] })), [projectId], ['team']);
  const who = new Map((members.data?.items ?? []).map((m) => [m.userId, m.displayName ?? '—']));
  const st = riskSummary(r.items, today());
  const list = r.items.filter((x) => (filter === 'all' ? true : filter === 'active' ? x.status === 'open' || x.status === 'monitoring' : (x.status === 'open' || x.status === 'monitoring') && ['high', 'critical'].includes(levelOf(x))));
  const cur = r.currency ?? '';
  const current = open && typeof open === 'object' ? r.items.find((x) => x.id === open.id) ?? open : open;
  return (
    <div className="flex flex-col gap-4" data-risks>
      <p className="max-w-3xl text-sm text-fg-2">{c.sub}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <KpiTile label={c.k.active} value={fmt.num(st.active)} sub={`${fmt.num(st.total)}`} />
        <KpiTile label={c.k.critical} value={`${fmt.num(st.byLevel.critical)} / ${fmt.num(st.byLevel.high)}`} tone={st.byLevel.critical ? 'danger' : undefined} />
        {r.canCost && <KpiTile label={c.k.threats} value={fmt.compact(st.threatsEmv)} sub={cur} />}
        {r.canCost && <KpiTile label={c.k.opportunities} value={fmt.compact(Math.abs(st.opportunitiesEmv))} sub={cur} tone="success" />}
        <KpiTile label={c.k.days} value={fill(c.k.daysN, { n: fmt.num(Math.round(st.expectedDays)) })} />
        <KpiTile label={c.k.overdue} value={fmt.num(st.overdueActions)} tone={st.overdueActions ? 'danger' : undefined} />
        {r.latest && <KpiTile label={c.k.p80} value={fmt.date(r.latest.p80Finish)} sub={fill(c.sim.onTime, { d: fmt.date(r.latest.result.onTime.date) }) + ' ' + fmt.pct(r.latest.result.onTime.probability)} />}
      </div>
      <Panel flush title={tab === 'register' ? c.register : tab === 'matrix' ? c.matrix : c.analysis} meta={tab === 'register' ? fmt.num(list.length) : undefined} actions={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented ariaLabel={c.title} value={tab} onChange={setTab} options={[{ value: 'register', label: c.register }, { value: 'matrix', label: c.matrix }, { value: 'analysis', label: c.analysis }]} />
          {r.canManage && tab === 'register' && <Button size="sm" variant="primary" onClick={() => setOpen('new')}><Plus className="size-3.5" />{c.newRisk}</Button>}
        </div>}>
        {tab === 'register' && (
          <div data-risk-register>
            <div className="flex flex-wrap gap-2 border-b border-line px-3 py-2">
              <Segmented ariaLabel={c.register} value={filter} onChange={setFilter} options={[{ value: 'active', label: c.filter.active }, { value: 'mine', label: c.filter.mine }, { value: 'all', label: c.filter.all }]} />
            </div>
            {list.length === 0 ? <EmptyState title={c.none} /> : (
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[1080px] text-sm">
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                    <th>{c.cols.number}</th><th>{c.cols.title}</th><th>{c.cols.kind}</th><th>{c.cols.category}</th><th>{c.cols.owner}</th><th className="text-end">{c.cols.score}</th><th>{c.cols.residual}</th>
                    {r.canCost && <th className="text-end">{c.cols.emv}</th>}<th>{c.cols.response}</th><th>{c.cols.due}</th><th>{c.cols.status}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-line">
                    {list.map((x) => {
                      const lv = levelOf(x); const res = x.residual ? levelOf(x.residual) : null;
                      const overdue = x.actionDue && x.actionDue < today() && (x.status === 'open' || x.status === 'monitoring');
                      return (
                        <tr key={x.id} data-risk={x.number} className="hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5">
                          <td className="whitespace-nowrap text-xs" dir="ltr">{x.number}</td>
                          <td><button type="button" className="text-start hover:underline" onClick={() => setOpen(x)}>{x.title}</button></td>
                          <td className="text-xs">{c.kinds[x.kind]}</td><td className="text-xs">{c.categories[x.category]}</td>
                          <td className="text-xs">{x.ownerUserId ? who.get(x.ownerUserId) ?? '—' : x.ownerName ?? '—'}</td>
                          <td className="text-end"><Badge tone={LEVEL_TONE[lv]} data-level={lv}>{fmt.num(riskScore(x.probability, riskImpact(x)))} · {c.levels[lv]}</Badge></td>
                          <td>{res ? <Badge tone={LEVEL_TONE[res]}>{fmt.num(riskScore(x.residual!.probability, riskImpact(x.residual!)))} · {c.levels[res]}</Badge> : <span className="text-fg-3">—</span>}</td>
                          {r.canCost && <td className="num whitespace-nowrap text-end text-xs">{x.cost && x.chance !== null ? fmt.money(riskEmv(x), x.currency ?? cur) : '—'}</td>}
                          <td className="text-xs">{x.response ? c.responses[x.response] : '—'}</td>
                          <td className={cn('num text-xs', overdue && 'font-medium text-danger')}>{fmt.date(x.actionDue)}</td>
                          <td><Badge tone={STATUS_TONE[x.status]}>{c.statuses[x.status]}</Badge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        {tab === 'matrix' && <Matrix r={r} onOpen={setOpen} />}
        {tab === 'analysis' && <Analysis projectId={projectId} r={r} d={d} />}
      </Panel>
      {current && <RiskDialog projectId={projectId} r={r} d={d} accounts={cost.data?.accounts ?? []} members={members.data?.items.filter((m) => m.active) ?? []} x={typeof current === 'object' ? current : null} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Matrix({ r, onOpen }: { r: RiskData; onOpen: (x: Risk) => void }) {
  const { t, fmt } = useT();
  const c = t.pc1.risk;
  const [cell, setCell] = useState<{ which: 'before' | 'after'; p: number; i: number } | null>(null);
  const active = r.items.filter((x) => x.status === 'open' || x.status === 'monitoring');
  const before = riskMatrix(active);
  const after = riskMatrix(active.map((x) => ({ id: x.id, ...(x.residual ?? x) })));
  const byId = new Map(r.items.map((x) => [x.id, x]));
  const rows = [5, 4, 3, 2, 1].map((p) => `${p} · ${c.scaleP[p - 1]}`);
  const cols = c.scaleI.map((l, k) => `${k + 1} · ${l}`);
  const grid = (m: string[][][], which: 'before' | 'after') => (
    <div data-matrix={which}>
      <p className="mb-2 text-xs font-medium text-fg-2">{which === 'before' ? c.matrixBefore : c.matrixAfter}</p>
      <HeatGrid ariaLabel={`${c.matrixTitle} — ${which === 'before' ? c.matrixBefore : c.matrixAfter}`} rows={rows} cols={cols} rowTitle={c.probAxis} colTitle={c.impAxis}
        cell={(ri, ci) => { const p = 5 - ri, i = ci + 1, ids = m[ri]![ci]!; const lv = riskLevel(p * i); return { level: lv, text: c.levels[lv], count: ids.length, onClick: ids.length ? () => setCell({ which, p, i }) : undefined }; }} />
    </div>
  );
  const shown = cell ? (cell.which === 'before' ? before : after)[5 - cell.p]![cell.i - 1]!.map((id) => byId.get(id)!).filter(Boolean) : [];
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap gap-8">{grid(before, 'before')}{grid(after, 'after')}</div>
      <div data-matrix-cell>
        {cell ? (
          <>
            <p className="mb-1 text-xs font-medium text-fg-2">{c.cellList} ({c.probAxis} {fmt.num(cell.p)} × {c.impAxis} {fmt.num(cell.i)})</p>
            <ul className="divide-y divide-line rounded-lg border border-line">{shown.map((x) => <li key={x.id}><button type="button" className="flex w-full items-center gap-3 px-3 py-1.5 text-start text-sm hover:bg-surface-2" onClick={() => onOpen(x)}><span dir="ltr" className="text-xs text-fg-3">{x.number}</span><span className="flex-1">{x.title}</span><span className="text-xs text-fg-2">{c.kinds[x.kind]}</span></button></li>)}</ul>
          </>
        ) : <p className="text-xs text-fg-3">{c.clickCell}</p>}
      </div>
    </div>
  );
}

function Analysis({ projectId, r, d }: { projectId: string; r: RiskData; d: ScheduleData }) {
  const { t, fmt } = useT();
  const c = t.pc1.risk; const s = c.sim;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const cur = r.currency ?? '';
  const [f, setF] = useState(() => ({
    iterations: String(r.settings.iterations), seed: String(r.settings.seed), min: String(r.settings.durationMinPct), ml: String(r.settings.durationMlPct), max: String(r.settings.durationMaxPct),
    costBase: r.settings.costBase === null ? '' : String(r.settings.costBase), costMin: String(r.settings.costMinPct ?? 95), costMax: String(r.settings.costMaxPct ?? 115), costPerDay: String(r.settings.costPerDay ?? 0),
    ranges: Object.entries(r.settings.ranges).map(([id, v]) => ({ id, min: String(v.min), ml: String(v.ml), max: String(v.max) })),
  }));
  const names = new Map(d.activities.map((a) => [a.id, a]));
  const leaves = useMemo(() => { const parents = new Set(d.activities.map((a) => a.parentId).filter(Boolean)); return d.activities.filter((a) => !parents.has(a.id) && !a.milestone); }, [d.activities]);
  const inp = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm';
  const run = async () => {
    setBusy(true);
    try { const res = await api<Run>('POST', `/project-controls/projects/${projectId}/risks/simulate`); toast(fill(s.ranBy, { d: fmt.date(res.p80Finish) })); invalidate('risks'); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
    finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true);
    try {
      await api('PUT', `/project-controls/projects/${projectId}/risks/settings`, { body: {
        iterations: Math.round(Number(f.iterations)), seed: Math.round(Number(f.seed)), durationMinPct: Number(f.min), durationMlPct: Number(f.ml), durationMaxPct: Number(f.max),
        ...(r.canCost ? { costBase: f.costBase.trim() === '' ? null : Number(f.costBase), costMinPct: Number(f.costMin), costMaxPct: Number(f.costMax), costPerDay: Number(f.costPerDay) || 0 } : {}),
        ranges: Object.fromEntries(f.ranges.filter((x) => x.id).map((x) => [x.id, { min: Number(x.min), ml: Number(x.ml), max: Number(x.max) }])),
      } });
      toast(c.saved); invalidate('risks');
    } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
    finally { setBusy(false); }
  };
  const L = r.latest; const res = L?.result ?? null;
  const dn = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);
  const isoOf = (v: number) => new Date(v * DAY).toISOString().slice(0, 10);
  return (
    <div className="flex flex-col gap-4 p-4">
      {!d.schedule ? <EmptyState title={s.noSchedule} /> : (
        <div className="flex flex-wrap items-center gap-3">
          {r.canManage && <Button variant="primary" disabled={busy} onClick={() => void run()} data-run-simulation><Play className="size-3.5" />{busy ? s.running : s.run}</Button>}
          {L ? <span className="text-xs text-fg-2">{fill(s.lastRun, { at: fmt.dateTime(L.at), n: fmt.num(L.iterations), r: fmt.num(L.risks), d: fmt.date(L.dataDate) })}</span> : <span className="text-xs text-fg-2">{fill(s.never, { n: fmt.num(r.settings.iterations) })}</span>}
        </div>
      )}
      {res && L && (
        <div className="flex flex-col gap-4" data-sim-result>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <KpiTile label={s.det} value={fmt.date(res.deterministic.finish)} />
            <KpiTile label={s.p50} value={fmt.date(res.finish.p50)} />
            <KpiTile label={s.p80} value={<span data-p80>{fmt.date(res.finish.p80)}</span>} tone={res.finish.p80 > res.deterministic.finish ? 'danger' : undefined} sub={fill(c.k.daysN, { n: fmt.num(dn(res.finish.p80) - dn(res.deterministic.finish)) })} />
            <KpiTile label={s.p90} value={fmt.date(res.finish.p90)} />
            <KpiTile label={fill(s.onTime, { d: fmt.date(res.onTime.date) })} value={fmt.pct(res.onTime.probability)} tone={res.onTime.probability < 0.5 ? 'danger' : 'success'} />
          </div>
          {r.canCost && (res.cost ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-sim-cost>
              <KpiTile label={`${s.det} (${L.currency ?? cur})`} value={fmt.compact(res.deterministic.cost ?? 0)} />
              <KpiTile label={`${s.p50} (${L.currency ?? cur})`} value={fmt.compact(res.cost.p50)} />
              <KpiTile label={`${s.p80} (${L.currency ?? cur})`} value={fmt.compact(res.cost.p80)} tone="danger" sub={fmt.money(res.cost.p80 - (res.deterministic.cost ?? 0), L.currency ?? cur)} />
              <KpiTile label={`${s.p90} (${L.currency ?? cur})`} value={fmt.compact(res.cost.p90)} />
            </div>
          ) : <p className="text-xs text-fg-3">{s.noCost}</p>)}
          <div className="grid gap-4 lg:grid-cols-2">
            <section>
              <p className="mb-1 text-xs font-medium text-fg-2">{s.finishDist}</p>
              <BarChart ariaLabel={s.finishDist} data={res.finish.histogram.map((b) => ({ x: b.date, values: [b.count] }))} series={[{ label: s.count, role: 'forecast' }]} xLabel={(x) => fmt.date(x)} yFormat={(v) => fmt.num(v)} valueFormat={(v) => fmt.num(v)} height={170} />
              <LineChart ariaLabel={s.cumulative} xs={res.finish.histogram.map((b) => b.date)} series={[{ label: s.cumulative, values: res.finish.histogram.map((b) => b.cumulative), role: 'actual' }]} xLabel={(x) => fmt.date(x)} yFormat={(v) => fmt.pct(v)} valueFormat={(v) => fmt.pct(v)} height={140} yMax={1} />
            </section>
            {res.cost && r.canCost && (
              <section>
                <p className="mb-1 text-xs font-medium text-fg-2">{s.costDist}</p>
                <BarChart ariaLabel={s.costDist} data={res.cost.histogram.map((b) => ({ x: String(b.value), values: [b.count] }))} series={[{ label: s.count, role: 'forecast' }]} xLabel={(x) => fmt.compact(Number(x))} yFormat={(v) => fmt.num(v)} valueFormat={(v) => fmt.num(v)} height={170} />
                <LineChart ariaLabel={s.cumulative} xs={res.cost.histogram.map((b) => String(b.value))} series={[{ label: s.cumulative, values: res.cost.histogram.map((b) => b.cumulative), role: 'actual' }]} xLabel={(x) => fmt.compact(Number(x))} yFormat={(v) => fmt.pct(v)} valueFormat={(v) => fmt.pct(v)} height={140} yMax={1} />
              </section>
            )}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <section data-sim-drivers>
              <p className="mb-2 text-xs font-medium text-fg-2">{s.drivers}</p>
              {res.drivers.length === 0 ? <p className="text-xs text-fg-3">—</p> : <HBars labelWidth={180} rows={res.drivers.slice(0, 10).map((x) => { const k = r.items.find((y) => y.id === x.riskId); return { label: k ? `${k.number} ${k.title}` : '?', value: Math.abs(x.days), role: x.days < 0 ? 'positive' as const : 'negative' as const }; })} valueFormat={(v) => fill(s.driverDays, { d: fmt.num(v) })} />}
            </section>
            <section data-sim-criticality>
              <p className="mb-2 text-xs font-medium text-fg-2">{s.criticality}</p>
              <HBars labelWidth={180} rows={res.criticality.slice(0, 12).map((x) => { const a = names.get(x.activityId); return { label: a ? `${a.code} ${a.name}` : '?', value: x.index }; })} valueFormat={(v) => fmt.pct(v)} />
            </section>
          </div>
          {r.runs.length > 1 && (
            <section>
              <p className="mb-1 text-xs font-medium text-fg-2">{s.history}</p>
              <LineChart ariaLabel={s.history} xs={r.runs.map((x) => x.at.slice(0, 10))} series={[{ label: s.det, values: r.runs.map((x) => dn(x.deterministicFinish)), role: 'planned', dashed: true }, { label: s.p50, values: r.runs.map((x) => dn(x.p50Finish)), role: 'forecast' }, { label: s.p80, values: r.runs.map((x) => dn(x.p80Finish)), role: 'actual' }]}
                xLabel={(x) => fmt.date(x)} yFormat={(v) => fmt.date(isoOf(v))} valueFormat={(v) => fmt.date(isoOf(v))} height={180} legend />
            </section>
          )}
        </div>
      )}
      {r.canManage && d.schedule && (
        <details className="rounded-lg border border-line p-3" data-sim-settings>
          <summary className="cursor-pointer text-sm font-semibold">{s.settings}</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-xs text-fg-2">{s.iterations}<input type="number" min={100} max={10000} value={f.iterations} onChange={(e) => setF({ ...f, iterations: e.target.value })} className={cn(inp, 'num')} /></label>
            <label className="flex flex-col gap-1 text-xs text-fg-2">{s.seed}<input type="number" min={0} value={f.seed} onChange={(e) => setF({ ...f, seed: e.target.value })} className={cn(inp, 'num')} /></label>
            <div className="flex flex-col gap-1 text-xs text-fg-2 sm:col-span-2">{s.durRange}
              <div className="flex gap-2">{(['min', 'ml', 'max'] as const).map((k) => <input key={k} type="number" aria-label={`${s.durRange} ${c.f[k]}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={cn(inp, 'num')} />)}</div>
            </div>
            {r.canCost && <>
              <label className="flex flex-col gap-1 text-xs text-fg-2">{fill(s.costBase, { c: cur })}<input type="number" step="any" value={f.costBase} placeholder={s.costBaseHint} onChange={(e) => setF({ ...f, costBase: e.target.value })} className={cn(inp, 'num')} /></label>
              <div className="flex flex-col gap-1 text-xs text-fg-2">{s.costRange}<div className="flex gap-2"><input type="number" aria-label={`${s.costRange} ${c.f.min}`} value={f.costMin} onChange={(e) => setF({ ...f, costMin: e.target.value })} className={cn(inp, 'num')} /><input type="number" aria-label={`${s.costRange} ${c.f.max}`} value={f.costMax} onChange={(e) => setF({ ...f, costMax: e.target.value })} className={cn(inp, 'num')} /></div></div>
              <label className="flex flex-col gap-1 text-xs text-fg-2 sm:col-span-2">{fill(s.costPerDay, { c: cur })}<input type="number" step="any" min={0} value={f.costPerDay} onChange={(e) => setF({ ...f, costPerDay: e.target.value })} className={cn(inp, 'num')} /></label>
            </>}
          </div>
          <div className="mt-3">
            <p className="mb-1 text-xs font-medium text-fg-2">{s.ranges} <span className="text-fg-3">({s.rangeDays})</span></p>
            <div className="flex flex-col gap-1.5">
              {f.ranges.map((x, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <select value={x.id} aria-label={s.addRange} onChange={(e) => setF({ ...f, ranges: f.ranges.map((q, j) => (j === i ? { ...q, id: e.target.value } : q)) })} className="h-8 max-w-xs flex-1 rounded-lg border border-line-input bg-surface px-2 text-sm"><option value="">—</option>{leaves.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name.slice(0, 50)}</option>)}</select>
                  {(['min', 'ml', 'max'] as const).map((k) => <input key={k} type="number" min={0} aria-label={`${names.get(x.id)?.code ?? ''} ${c.f[k]}`} value={x[k]} onChange={(e) => setF({ ...f, ranges: f.ranges.map((q, j) => (j === i ? { ...q, [k]: e.target.value } : q)) })} className="num h-8 w-20 rounded-lg border border-line-input bg-surface px-2 text-sm" />)}
                  <button type="button" aria-label={c.del} className="rounded p-1 text-fg-3 hover:text-danger" onClick={() => setF({ ...f, ranges: f.ranges.filter((_, j) => j !== i) })}><Trash2 className="size-3.5" /></button>
                </div>
              ))}
              <Button size="sm" variant="ghost" className="self-start" onClick={() => { const a = leaves.find((y) => !f.ranges.some((q) => q.id === y.id)); if (a) setF({ ...f, ranges: [...f.ranges, { id: a.id, min: String(Math.max(1, Math.round(a.durationDays * 0.9))), ml: String(a.durationDays), max: String(Math.round(a.durationDays * 1.5)) }] }); }}><Plus className="size-3.5" />{s.addRange}</Button>
            </div>
          </div>
          <div className="mt-3 flex justify-end"><Button variant="secondary" disabled={busy} onClick={() => void save()}>{s.saveSettings}</Button></div>
        </details>
      )}
    </div>
  );
}

const tpStr = (t: ThreePoint | null) => ({ min: t ? String(t.min) : '', ml: t ? String(t.ml) : '', max: t ? String(t.max) : '' });
const tpOf = (x: { min: string; ml: string; max: string }): ThreePoint | null => (x.min === '' && x.ml === '' && x.max === '' ? null : { min: Number(x.min) || 0, ml: Number(x.ml) || 0, max: Number(x.max) || 0 });

function RiskDialog({ projectId, r, d, accounts, members, x, onClose }: { projectId: string; r: RiskData; d: ScheduleData; accounts: { id: string; code: string; name: string }[]; members: Member[]; x: Risk | null; onClose: () => void }) {
  const { t, fmt } = useT();
  const c = t.pc1.risk;
  const toast = useToast();
  const editable = r.canManage;
  const [f, setF] = useState(() => ({
    title: x?.title ?? '', kind: x?.kind ?? ('threat' as RiskKind), category: x?.category ?? ('technical' as RiskCategory), status: x?.status ?? ('open' as RiskStatus),
    description: x?.description ?? '', trigger: x?.trigger ?? '', identifiedOn: x?.identifiedOn ?? d.schedule?.dataDate ?? today(), ownerUserId: x?.ownerUserId ?? '', ownerName: x?.ownerName ?? '',
    probability: x?.probability ?? 3, impactSchedule: (x ? x.impactSchedule : 3) as number | null, impactCost: x?.impactCost ?? null as number | null, impactOther: x?.impactOther ?? null as number | null,
    response: x?.response ?? ('' as RiskResponse | ''), responsePlan: x?.responsePlan ?? '', actionOwner: x?.actionOwner ?? '', actionDue: x?.actionDue ?? '',
    residualOn: Boolean(x?.residual), residual: x?.residual ?? { probability: 2, impactSchedule: 2, impactCost: null, impactOther: null } as Assessment,
    chance: x?.chance === null || x?.chance === undefined ? '' : String(x.chance), days: tpStr(x?.days ?? null), cost: tpStr(x?.cost ?? null),
    activities: x?.activities ?? [], costAccounts: x?.costAccounts ?? [],
  }));
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  const leaves = useMemo(() => { const parents = new Set(d.activities.map((a) => a.parentId).filter(Boolean)); return d.activities.filter((a) => !parents.has(a.id)); }, [d.activities]);
  const names = new Map(d.activities.map((a) => [a.id, a]));
  const inp = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm disabled:bg-surface-2';
  const field = (label: string, el: React.ReactNode, wide = false) => <label className={cn('flex flex-col gap-1 text-xs text-fg-2', wide && 'sm:col-span-2 lg:col-span-4')}>{label}{el}</label>;
  const scaleSel = (label: string, v: number | null, on: (v: number | null) => void, optional: boolean, names5: readonly string[]) => field(label,
    <select value={v ?? ''} disabled={!editable} onChange={(e) => on(e.target.value === '' ? null : Number(e.target.value))} className={inp}>
      {optional && <option value="">{c.f.notRated}</option>}{names5.map((n, k) => <option key={k} value={k + 1}>{k + 1} · {n}</option>)}
    </select>);
  const lv = levelOf(f); const score = riskScore(f.probability, riskImpact(f));
  const days = tpOf(f.days); const cost = tpOf(f.cost);
  const tpOk = (t: ThreePoint | null) => !t || (t.min <= t.ml && t.ml <= t.max);
  const ok = f.title.trim() && tpOk(days) && tpOk(cost) && (f.chance === '' || (Number(f.chance) >= 0 && Number(f.chance) <= 100));
  const body = () => ({
    title: f.title.trim(), kind: f.kind, category: f.category, status: f.status, description: f.description.trim() || null, trigger: f.trigger.trim() || null, identifiedOn: f.identifiedOn,
    ownerUserId: f.ownerUserId || null, ownerName: f.ownerName.trim() || null,
    probability: f.probability, impactSchedule: f.impactSchedule, impactCost: f.impactCost, impactOther: f.impactOther,
    response: f.response || null, responsePlan: f.responsePlan.trim() || null, actionOwner: f.actionOwner.trim() || null, actionDue: f.actionDue || null,
    residual: f.residualOn ? f.residual : null, chance: f.chance === '' ? null : Number(f.chance), days, activities: f.activities, costAccounts: f.costAccounts,
    ...(r.canCost ? { cost } : {}),
  });
  const go = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); toast(c.saved); invalidate('risks'); onClose(); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
    finally { setBusy(false); }
  };
  const three = (label: string, v: { min: string; ml: string; max: string }, on: (v: { min: string; ml: string; max: string }) => void) => (
    <div className="flex flex-col gap-1 text-xs text-fg-2">{label}
      <div className="flex gap-2">{(['min', 'ml', 'max'] as const).map((k) => <input key={k} type="number" min={0} step="any" disabled={!editable} aria-label={`${label} ${c.f[k]}`} placeholder={c.f[k]} value={v[k]} onChange={(e) => on({ ...v, [k]: e.target.value })} className={cn(inp, 'num')} />)}</div>
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent title={x ? `${x.number} — ${x.title}` : c.newRisk} closeLabel={t.common.close} className="w-[min(920px,calc(100vw-32px))]">
        <div className="flex max-h-[78vh] flex-col gap-4 overflow-y-auto p-4" data-risk-dialog>
          <div className="flex flex-wrap items-center gap-2 text-xs"><Badge tone={LEVEL_TONE[lv]} data-dialog-level={lv}>{fill(c.score, { s: fmt.num(score) })} · {c.levels[lv]}</Badge>{x && <Badge tone={STATUS_TONE[x.status]}>{c.statuses[x.status]}</Badge>}</div>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {field(c.f.title, <input value={f.title} maxLength={300} disabled={!editable} onChange={(e) => setF({ ...f, title: e.target.value })} className={inp} />, true)}
            {field(c.f.kind, <select value={f.kind} disabled={!editable} onChange={(e) => setF({ ...f, kind: e.target.value as RiskKind, response: '' })} className={inp}>{(['threat', 'opportunity'] as const).map((k) => <option key={k} value={k}>{c.kinds[k]}</option>)}</select>)}
            {field(c.f.category, <select value={f.category} disabled={!editable} onChange={(e) => setF({ ...f, category: e.target.value as RiskCategory })} className={inp}>{RISK_CATEGORIES.map((k) => <option key={k} value={k}>{c.categories[k]}</option>)}</select>)}
            {field(c.f.status, <select value={f.status} disabled={!editable} onChange={(e) => setF({ ...f, status: e.target.value as RiskStatus })} className={inp}>{(['open', 'monitoring', 'occurred', 'closed'] as const).map((k) => <option key={k} value={k}>{c.statuses[k]}</option>)}</select>)}
            {field(c.f.identified, <input type="date" value={f.identifiedOn} disabled={!editable} onChange={(e) => setF({ ...f, identifiedOn: e.target.value })} className={inp} dir="ltr" />)}
            {field(c.f.owner, <select value={f.ownerUserId} disabled={!editable} onChange={(e) => setF({ ...f, ownerUserId: e.target.value })} className={inp}><option value="">—</option>{members.map((m) => <option key={m.userId} value={m.userId}>{m.displayName ?? m.userId.slice(0, 8)}</option>)}</select>)}
            {!f.ownerUserId && field(c.f.ownerName, <input value={f.ownerName} maxLength={200} disabled={!editable} onChange={(e) => setF({ ...f, ownerName: e.target.value })} className={inp} />)}
            {field(c.f.description, <textarea rows={2} value={f.description} maxLength={4000} disabled={!editable} onChange={(e) => setF({ ...f, description: e.target.value })} className={cn(inp, 'h-auto py-1.5')} />, true)}
            {field(c.f.trigger, <input value={f.trigger} maxLength={1000} disabled={!editable} onChange={(e) => setF({ ...f, trigger: e.target.value })} className={inp} />, true)}
          </section>
          <section>
            <p className="mb-2 text-sm font-semibold">{c.f.assessment}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {scaleSel(c.f.probability, f.probability, (v) => setF({ ...f, probability: v ?? 1 }), false, c.scaleP)}
              {scaleSel(c.f.impactSchedule, f.impactSchedule, (v) => setF({ ...f, impactSchedule: v }), true, c.scaleI)}
              {scaleSel(c.f.impactCost, f.impactCost, (v) => setF({ ...f, impactCost: v }), true, c.scaleI)}
              {scaleSel(c.f.impactOther, f.impactOther, (v) => setF({ ...f, impactOther: v }), true, c.scaleI)}
            </div>
          </section>
          <section>
            <p className="mb-2 text-sm font-semibold">{c.f.response}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {field(c.f.responseType, <select value={f.response} disabled={!editable} onChange={(e) => setF({ ...f, response: e.target.value as RiskResponse })} className={inp}><option value="">—</option>{RISK_RESPONSES[f.kind].map((k) => <option key={k} value={k}>{c.responses[k]}</option>)}</select>)}
              {field(c.f.actionOwner, <input value={f.actionOwner} maxLength={200} disabled={!editable} onChange={(e) => setF({ ...f, actionOwner: e.target.value })} className={inp} />)}
              {field(c.f.actionDue, <input type="date" value={f.actionDue} disabled={!editable} onChange={(e) => setF({ ...f, actionDue: e.target.value })} className={inp} dir="ltr" />)}
              {field(c.f.plan, <textarea rows={2} value={f.responsePlan} maxLength={4000} disabled={!editable} onChange={(e) => setF({ ...f, responsePlan: e.target.value })} className={cn(inp, 'h-auto py-1.5')} />, true)}
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.residualOn} disabled={!editable} onChange={(e) => setF({ ...f, residualOn: e.target.checked })} />{c.f.residualOn}</label>
            {f.residualOn && <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-residual>
              {scaleSel(`${c.f.residual}: ${c.f.probability}`, f.residual.probability, (v) => setF({ ...f, residual: { ...f.residual, probability: v ?? 1 } }), false, c.scaleP)}
              {scaleSel(`${c.f.residual}: ${c.f.impactSchedule}`, f.residual.impactSchedule, (v) => setF({ ...f, residual: { ...f.residual, impactSchedule: v } }), true, c.scaleI)}
              {scaleSel(`${c.f.residual}: ${c.f.impactCost}`, f.residual.impactCost, (v) => setF({ ...f, residual: { ...f.residual, impactCost: v } }), true, c.scaleI)}
              {scaleSel(`${c.f.residual}: ${c.f.impactOther}`, f.residual.impactOther, (v) => setF({ ...f, residual: { ...f.residual, impactOther: v } }), true, c.scaleI)}
            </div>}
          </section>
          <section>
            <p className="mb-1 text-sm font-semibold">{c.f.quant}</p>
            <p className="mb-2 text-2xs text-fg-3">{c.f.quantHint}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {field(c.f.chance, <input type="number" min={0} max={100} value={f.chance} disabled={!editable} onChange={(e) => setF({ ...f, chance: e.target.value })} className={cn(inp, 'num')} />)}
              {three(c.f.days, f.days, (v) => setF({ ...f, days: v }))}
              {r.canCost && three(fill(c.f.cost, { c: x?.currency ?? r.currency ?? '' }), f.cost, (v) => setF({ ...f, cost: v }))}
            </div>
            {r.canCost && cost && f.chance !== '' && <p className="mt-1 text-2xs text-fg-2">EMV: {fmt.money(riskEmv({ kind: f.kind, chance: Number(f.chance), cost }), x?.currency ?? r.currency ?? '')} · {c.emvHint}</p>}
          </section>
          <section>
            <p className="mb-1 text-xs font-medium text-fg-2">{c.f.activities}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {f.activities.map((id) => <span key={id} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-xs"><span dir="ltr" className="text-fg-3">{names.get(id)?.code}</span>{names.get(id)?.name ?? '?'}{editable && <button type="button" aria-label={c.del} onClick={() => setF({ ...f, activities: f.activities.filter((a) => a !== id) })}>×</button>}</span>)}
              {editable && <select value="" onChange={(e) => e.target.value && setF({ ...f, activities: [...new Set([...f.activities, e.target.value])] })} className="h-7 max-w-xs rounded-lg border border-line-input bg-surface px-1.5 text-xs" aria-label={c.f.addActivity}><option value="">+ {c.f.addActivity}</option>{leaves.filter((a) => !f.activities.includes(a.id)).map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name.slice(0, 60)}</option>)}</select>}
            </div>
            {f.activities.length === 0 && days && <p className="mt-1 text-2xs text-fg-3">{c.f.noActivityHint}</p>}
          </section>
          {r.canCost && accounts.length > 0 && (
            <section>
              <p className="mb-1 text-xs font-medium text-fg-2">{c.f.accounts}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {f.costAccounts.map((id) => { const a = accounts.find((y) => y.id === id); return <span key={id} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-xs"><span dir="ltr" className="text-fg-3">{a?.code}</span>{a?.name ?? '?'}{editable && <button type="button" aria-label={c.del} onClick={() => setF({ ...f, costAccounts: f.costAccounts.filter((q) => q !== id) })}>×</button>}</span>; })}
                {editable && <select value="" onChange={(e) => e.target.value && setF({ ...f, costAccounts: [...new Set([...f.costAccounts, e.target.value])] })} className="h-7 max-w-xs rounded-lg border border-line-input bg-surface px-1.5 text-xs" aria-label={c.f.addAccount}><option value="">+ {c.f.addAccount}</option>{accounts.filter((a) => !f.costAccounts.includes(a.id)).map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select>}
              </div>
            </section>
          )}
          {editable && <div className="flex justify-end gap-2">
            {x && x.status !== 'occurred' && <Button variant="ghost" onClick={() => setDel(true)}>{c.del}</Button>}
            <Button variant="primary" disabled={!ok || busy} data-save-risk onClick={() => void go(() => (x ? api('PUT', `/project-controls/projects/${projectId}/risks/${x.id}?version=${x.version}`, { body: body() }) : api('POST', `/project-controls/projects/${projectId}/risks`, { body: body() })))}>{x ? c.save : c.create}</Button>
          </div>}
        </div>
        <ConfirmDialog open={del} onOpenChange={setDel} title={c.delConfirm} body={x ? `${x.number} — ${x.title}` : ''} confirmLabel={c.del} danger onConfirm={async () => { setDel(false); await go(() => api('DELETE', `/project-controls/projects/${projectId}/risks/${x!.id}`)); }} />
      </DialogContent>
    </Dialog>
  );
}
