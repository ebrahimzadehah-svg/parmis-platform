/* Cost control and earned value of a project (PHASE6_PLAN 6.1 step PC-7; legacy evm.js, cbs.js). The figures come from
   @pax/domain costPicture, the same function the server uses for the progress-point snapshots: EVM indicators with the
   analysis, PV/EV/AC curves, the SPI/CPI trend over the recorded data dates, planned and actual cost per month, the cost
   accounts (CBS), commitments and recorded costs, and the settings (base currency, rates, EAC method). */
import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Printer, Settings2, Trash2, Wand2 } from 'lucide-react';
import { activityCosts, actualCostAt, costPicture, evmByPhase, pvAt, toBase, type CostPicture, type EacMethod } from '@pax/domain';
import { Badge, BarChart, Button, cn, EmptyState, KpiTile, LineChart, Panel, type Tone } from '@pax/ui';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Alert, ConfirmDialog, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { usePrefs } from '@/lib/prefs';
import { PrintDocument } from '@/lib/print';
import { downloadXlsx } from './excel';
import { calOf, phaseOf, type ResourceKind, type ScheduleData } from './workspace';
import { loadOf } from './resources';

export interface CostSettings { baseCurrency: string; rates: Record<string, number>; eacMethod: EacMethod; etcManual: number | null; bacManual: number | null; advancesInAc: boolean; saved: boolean }
export interface CostAccount { id: string; code: string; name: string; budgetMode: 'resources' | 'manual'; budgetManual: number | null; budgetChanges: number; etcManual: number | null; note: string | null }
interface Commitment { id: string; kind: 'po' | 'subcontract' | 'service'; number: string; vendor: string; description: string | null; amount: number; currency: string; date: string; endDate: string | null; status: 'open' | 'closed' | 'cancelled'; costAccountId: string | null }
interface CostEntry { id: string; date: string; amount: number; currency: string; costAccountId: string | null; commitmentId: string | null; description: string; vendor: string | null; reference: string | null; advance: boolean }
export interface CostData { settings: CostSettings; accounts: CostAccount[]; commitments: Commitment[]; costs: CostEntry[]; canEdit: boolean }

const METHODS: EacMethod[] = ['cpispi', 'cpi', 'bac', 'mgmt', 'cbs'];
const DAY = 86_400_000;
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
const dn = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
const idx = (v: number | null): Tone | undefined => (v === null ? undefined : v >= 0.995 ? 'success' : v >= 0.9 ? 'warning' : 'danger');

export function pictureOf(d: ScheduleData, c: CostData): CostPicture {
  const s = d.schedule;
  return costPicture({
    base: c.settings.baseCurrency, rates: c.settings.rates, method: c.settings.eacMethod, etcManual: c.settings.etcManual, bacManual: c.settings.bacManual, advancesInAc: c.settings.advancesInAc,
    accounts: c.accounts, resources: (d.resources ?? []).map((r) => ({ id: r.id, code: r.code, name: r.name, kind: r.kind, unit: r.unit, unitPrice: r.unitPrice, currency: r.currency, capacity: r.capacity, accountId: r.costAccountId ?? null })),
    commitments: c.commitments.map((m) => ({ id: m.id, accountId: m.costAccountId, amount: m.amount, currency: m.currency, status: m.status })),
    costs: c.costs.map((x) => ({ date: x.date, amount: x.amount, currency: x.currency, accountId: x.costAccountId, commitmentId: x.commitmentId, advance: x.advance })),
    schedule: s ? {
      calendar: calOf({ calendar: s.calendar, holidays: s.holidays, workdays: s.workdays ?? null, extraWorkdays: s.extraWorkdays ?? [] }), start: s.startDate, dataDate: s.dataDate, totals: (s.totals as never) ?? null,
      overheads: (d.overheads ?? []).map((o) => ({ resourceId: o.resourceId, unitsPerDay: o.unitsPerDay, from: o.from, to: o.to })),
      activities: d.activities.filter((a) => a.result).map((a) => ({ result: a.result!, internalDays: a.internalDays ?? null, assignments: a.resources ?? [] })),
    } : null,
  });
}

export function CostPage({ projectId, projectCode }: { projectId: string; projectCode?: string }) {
  const sched = useResource((signal) => api<ScheduleData>('GET', `/project-controls/projects/${projectId}/schedule`, { signal }), [projectId], ['schedule']);
  const cost = useResource((signal) => api<CostData>('GET', `/project-controls/projects/${projectId}/cost`, { signal }), [projectId], ['cost']);
  const { t } = useT();
  if (cost.error instanceof ApiError && (cost.error.status === 403 || cost.error.status === 404)) return <Alert tone="info">{t.cost.noAccess}</Alert>;
  return <Loaded r={sched}>{(d) => <Loaded r={cost}>{(c) => <Cost projectId={projectId} projectCode={projectCode} d={d} c={c} />}</Loaded>}</Loaded>;
}

function Cost({ projectId, projectCode, d, c }: { projectId: string; projectCode?: string; d: ScheduleData; c: CostData }) {
  const { t, fmt } = useT();
  const ct = t.cost;
  const p = useMemo(() => pictureOf(d, c), [d, c]);
  const [settings, setSettings] = useState(false);
  const base = c.settings.baseCurrency;
  const m = (v: number) => fmt.money(v, base);
  const e = p.evm?.evm;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <p className="max-w-3xl flex-1 text-sm text-fg-2">{ct.sub}<span className="mt-1 block text-xs text-fg-3">{ct.fromFinance}</span></p>
        <Button variant="secondary" onClick={() => setSettings(true)}><Settings2 className="size-4" />{ct.settings}</Button>
      </div>
      {p.missingRates.length > 0 && <Alert>{fill(ct.missingRates, { c: p.missingRates.join(', ') })}</Alert>}
      {!d.schedule?.dataDate ? <Alert tone="info">{ct.needDataDate}</Alert> : !e ? <Alert tone="info">{ct.needBudget}</Alert> : (
        <>
          {!p.evm!.costWeighted && <p className="text-xs text-fg-3">{ct.durationWeighted}</p>}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <KpiTile label={ct.k.bac} value={fmt.compact(e.BAC)} sub={m(e.BAC)} />
            <KpiTile label={ct.k.pv} value={fmt.compact(e.PV)} sub={e.plannedPct === null ? '—' : fmt.pct(e.plannedPct)} />
            <KpiTile label={ct.k.ev} value={fmt.compact(e.EV)} sub={e.earnedPct === null ? '—' : fmt.pct(e.earnedPct)} />
            <KpiTile label={ct.k.ac} value={fmt.compact(e.AC)} sub={fill(ct.k.toDate, { d: fmt.date(d.schedule.dataDate) })} />
            <KpiTile label={ct.k.spi} value={e.SPI === null ? '—' : fmt.qty(e.SPI)} tone={idx(e.SPI)} sub={`${ct.k.sv} ${fmt.compact(e.SV)}`} />
            <KpiTile label={ct.k.cpi} value={e.CPI === null ? '—' : fmt.qty(e.CPI)} tone={idx(e.CPI)} sub={`${ct.k.cv} ${fmt.compact(e.CV)}`} />
            <KpiTile label={ct.k.eac} value={e.EAC === null ? '—' : fmt.compact(e.EAC)} sub={e.EAC === null ? fill(ct.k.unavailable, { m: ct.methods[c.settings.eacMethod] }) : ct.methods[c.settings.eacMethod]} />
            <KpiTile label={ct.k.etc} value={e.ETC === null ? '—' : fmt.compact(e.ETC)} />
            <KpiTile label={ct.k.vac} value={e.VAC === null ? '—' : fmt.compact(e.VAC)} tone={e.VAC === null ? undefined : e.VAC < 0 ? 'danger' : 'success'} sub={e.VAC === null ? undefined : e.VAC < 0 ? ct.k.overrun : ct.k.saving} />
            <KpiTile label={ct.k.tcpi} value={e.TCPI === null ? '—' : fmt.qty(e.TCPI)} tone={e.TCPI !== null && e.TCPI > 1.1 ? 'danger' : undefined} sub={ct.k.toStay} />
            <div className="col-span-2"><KpiTile label={ct.k.es} value={fmt.date(e.forecastFinish)} tone={e.finishDelay !== null && e.finishDelay > 0 ? 'danger' : 'success'}
              sub={`${e.finishDelay === null ? '' : e.finishDelay > 0 ? fill(ct.k.late, { n: fmt.num(e.finishDelay) }) : e.finishDelay < 0 ? fill(ct.k.early, { n: fmt.num(-e.finishDelay) }) : ct.k.onPlan}${fmt.sep}${fill(ct.k.plannedFinish, { d: fmt.date(e.plannedFinish) })}`} /></div>
          </div>
          <Panel title={ct.analysis} actions={<Button size="sm" variant="secondary" onClick={() => window.print()} data-evm-print><Printer className="size-3.5" />{t.pc1.evmx.print}</Button>}><Analysis p={p} base={base} /></Panel>
          <PhaseTable d={d} c={c} p={p} />
          <EvmPrint d={d} c={c} p={p} projectCode={projectCode} />
          <div className="grid gap-4 xl:grid-cols-2">
            <Curves d={d} c={c} p={p} />
            <Trend d={d} p={p} />
          </div>
          <Monthly c={c} p={p} />
        </>
      )}
      <Cbs projectId={projectId} projectCode={projectCode} d={d} c={c} p={p} />
      <Commitments projectId={projectId} c={c} p={p} />
      <Costs projectId={projectId} c={c} />
      {settings && <SettingsDialog projectId={projectId} c={c} onClose={() => setSettings(false)} />}
    </div>
  );
}

function Analysis({ p, base }: { p: CostPicture; base: string }) {
  const { t, fmt } = useT();
  const a = t.cost.a; const e = p.evm!.evm;
  const out: string[] = [];
  if (e.SPI !== null) out.push(e.SPI >= 0.995 ? fill(a.onTime, { spi: fmt.qty(e.SPI) }) : `${fill(a.behind, { p: fmt.pct(Math.max(0, (e.plannedPct ?? 0) - (e.earnedPct ?? 0))), spi: fmt.qty(e.SPI) })}${e.forecastFinish ? ` ${fill(a.fcFinish, { d: fmt.date(e.forecastFinish), n: e.finishDelay! > 0 ? fill(t.cost.k.late, { n: fmt.num(e.finishDelay!) }) : e.finishDelay! < 0 ? fill(t.cost.k.early, { n: fmt.num(-e.finishDelay!) }) : t.cost.k.onPlan })}` : ''}`);
  if (e.CPI !== null && e.EAC !== null && e.VAC !== null) out.push(e.CPI >= 1 ? fill(a.costOk, { cpi: fmt.qty(e.CPI), eac: fmt.money(e.EAC, base), kind: e.VAC >= 0 ? t.cost.k.saving : t.cost.k.overrun, vac: fmt.money(Math.abs(e.VAC), base) }) : fill(a.costBad, { cpi: fmt.qty(e.CPI), eac: fmt.money(e.EAC, base), vac: fmt.money(Math.abs(e.VAC), base) }));
  if (e.TCPI !== null && e.TCPI > 1.1) out.push(fill(a.tcpi, { tcpi: fmt.qty(e.TCPI) }));
  return out.length ? <div className="flex flex-col gap-1.5 text-sm">{out.map((x) => <p key={x}>{x}</p>)}</div> : <p className="text-sm text-fg-2">{a.none}</p>;
}

/* PV over the plan; EV from the recorded data dates (and now); AC from the recorded costs */
function Curves({ d, c, p }: { d: ScheduleData; c: CostData; p: CostPicture }) {
  const { t, fmt } = useT();
  const ct = t.cost; const e = p.evm!.evm; const curve = p.evm!.curve;
  const dd = d.schedule!.dataDate!;
  const end = [e.plannedFinish, dd].sort().pop()!;
  const xs: string[] = []; for (let x = dn(e.start); x <= dn(end) + 6; x += 7) xs.push(isoOf(x));
  if (!xs.includes(dd)) { xs.push(dd); xs.sort(); }
  const costs = c.costs.flatMap((x) => { const v = toBase({ amount: x.amount, currency: x.currency }, c.settings.baseCurrency, c.settings.rates); return v === null ? [] : [{ date: x.date, amount: v, accountId: null, commitmentId: null, advance: x.advance }]; });
  const evPts = [{ date: e.start, ev: 0 }, ...(d.schedule!.progressPoints ?? []).filter((x) => x.ev !== null && x.ev !== undefined && x.dataDate < dd && x.currency === c.settings.baseCurrency).map((x) => ({ date: x.dataDate, ev: x.ev! })), { date: dd, ev: e.EV }];
  const evAt = (x: string) => { if (x > dd) return undefined; const i = evPts.findIndex((q) => q.date >= x); if (i <= 0) return evPts[0]!.ev; const a = evPts[i - 1]!; const b = evPts[i]!; return a.ev + (b.ev - a.ev) * ((dn(x) - dn(a.date)) / Math.max(1, dn(b.date) - dn(a.date))); };
  const top = Math.max(e.BAC, e.EAC ?? 0, 1); const scale = top >= 1e10 ? 1e9 : top >= 1e7 ? 1e6 : top >= 1e4 ? 1e3 : 1;
  const unit = scale > 1 ? `×${fmt.compact(scale)} ${c.settings.baseCurrency}` : c.settings.baseCurrency;
  return (
    <Panel title={ct.curve} meta={unit}>
      <LineChart xs={xs} height={240} xTickEvery={Math.max(1, Math.round(xs.length / 7))}
        series={[{ label: 'PV', values: xs.map((x) => pvAt(curve, x) / scale), role: 'planned' }, { label: 'EV', role: 'actual', values: xs.map((x) => { const v = evAt(x); return v === undefined ? undefined : v / scale; }) }, { label: 'AC', role: 'committed', values: xs.map((x) => (x > dd ? undefined : actualCostAt(costs, x, c.settings.advancesInAc) / scale)) }]}
        xLabel={(x) => fmt.date(x)} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.money(v * scale, c.settings.baseCurrency)} ariaLabel={ct.curve}
        marker={{ index: xs.indexOf(dd), label: t.schedule.pg.dataDate }} />
    </Panel>
  );
}

function Trend({ d, p }: { d: ScheduleData; p: CostPicture }) {
  const { t, fmt } = useT();
  const ct = t.cost; const e = p.evm!.evm;
  const pts = [...(d.schedule!.progressPoints ?? []).filter((x) => (x.pv ?? 0) > 0 && x.ev !== null && x.ev !== undefined && x.dataDate < d.schedule!.dataDate!).map((x) => ({ date: x.dataDate, spi: x.ev! / x.pv!, cpi: (x.ac ?? 0) > 0 ? x.ev! / x.ac! : undefined })),
    { date: d.schedule!.dataDate!, spi: e.SPI ?? undefined, cpi: e.CPI ?? undefined }];
  return (
    <Panel title={ct.trend} meta={ct.trendBand}>
      {pts.length < 2 ? <p className="text-sm text-fg-2">{ct.trendNeed}</p> : (
        <LineChart xs={pts.map((x) => x.date)} height={240} yMax={1.5} xTickEvery={Math.max(1, Math.round(pts.length / 6))}
          series={[{ label: 'SPI', values: pts.map((x) => (x.spi === undefined ? undefined : Math.min(1.5, x.spi))), role: 'actual' }, { label: 'CPI', values: pts.map((x) => (x.cpi === undefined ? undefined : Math.min(1.5, x.cpi))), color: 'var(--viz-neutral-700)' }, { label: '1.0', values: pts.map(() => 1), role: 'baseline' }]}
          xLabel={(x) => fmt.date(x)} yFormat={(v) => fmt.qty(v)} valueFormat={(v) => fmt.qty(v)} ariaLabel={ct.trend} />
      )}
    </Panel>
  );
}

/* planned (PV increments) and actual cost per month of the reader's calendar */
function Monthly({ c, p }: { c: CostData; p: CostPicture }) {
  const { t, fmt } = useT();
  const ct = t.cost; const curve = p.evm!.curve;
  const plan = new Map<string, number>(); const act = new Map<string, number>(); const labels = new Map<string, string>();
  let prev = 0;
  for (const q of curve) { const mo = fmt.monthOf(q.date); plan.set(mo.key, (plan.get(mo.key) ?? 0) + q.value - prev); prev = q.value; if (!labels.has(mo.key)) labels.set(mo.key, mo.label); }
  for (const x of c.costs) {
    if (x.advance && !c.settings.advancesInAc) continue;
    const v = toBase({ amount: x.amount, currency: x.currency }, c.settings.baseCurrency, c.settings.rates); if (v === null) continue;
    const mo = fmt.monthOf(x.date); act.set(mo.key, (act.get(mo.key) ?? 0) + v); if (!labels.has(mo.key)) labels.set(mo.key, mo.label);
  }
  const keys = [...new Set([...plan.keys(), ...act.keys()])].sort();
  if (!keys.length) return null;
  const top = Math.max(1, ...keys.map((k) => Math.max(plan.get(k) ?? 0, act.get(k) ?? 0))); const scale = top >= 1e10 ? 1e9 : top >= 1e7 ? 1e6 : top >= 1e4 ? 1e3 : 1;
  return (
    <Panel title={ct.monthly} meta={scale > 1 ? `×${fmt.compact(scale)} ${c.settings.baseCurrency}` : c.settings.baseCurrency}>
      <BarChart data={keys.map((k) => ({ x: k, values: [(plan.get(k) ?? 0) / scale, (act.get(k) ?? 0) / scale] }))} series={[{ label: ct.planned, role: 'budget' }, { label: ct.actual, role: 'actual' }]} mode="overlap" height={220}
        xLabel={(k) => labels.get(k) ?? k} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.money(v * scale, c.settings.baseCurrency)} ariaLabel={ct.monthly} />
    </Panel>
  );
}

/* ---------------------------------------------------------------- CBS */

const KIND_CODE: Record<ResourceKind, string> = { labor: 'L', equipment: 'Q', material: 'M', subcontract: 'S', other: 'O' };

function Cbs({ projectId, projectCode, d, c, p }: { projectId: string; projectCode?: string; d: ScheduleData; c: CostData; p: CostPicture }) {
  const { t, fmt } = useT();
  const { lang } = usePrefs();
  const ct = t.cost; const cc = ct.cbsCols;
  const toast = useToast();
  const [rows, setRows] = useState(c.accounts);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(rows) !== JSON.stringify(c.accounts);
  const byId = new Map(p.cbs.rows.map((r) => [r.account.id, r]));
  const m = (v: number) => fmt.money(v, c.settings.baseCurrency);
  const set = (i: number, x: Partial<CostAccount>) => setRows((r) => r.map((a, j) => (j === i ? { ...a, ...x } : a)));
  const cell = 'h-7 w-full rounded-lg border border-line-input bg-surface px-1.5 text-xs';
  const save = async (accounts = rows) => {
    setBusy(true);
    try { await api('PUT', `/project-controls/projects/${projectId}/cost/accounts`, { body: { accounts: accounts.map((a) => ({ id: a.id, code: a.code.trim(), name: a.name.trim(), budgetMode: a.budgetMode, budgetManual: a.budgetManual, budgetChanges: a.budgetChanges, etcManual: a.etcManual, note: a.note })) } }); toast(ct.accountsSaved); invalidate('cost'); return true; }
    catch (e) { toast(e instanceof ApiError && e.code === 'account-in-use' ? fill(ct.accountInUse, { codes: e.errors.map((x) => x.message).join(', ') }) : errorText(t, e), 'danger'); return false; }
    finally { setBusy(false); }
  };
  const cbsExcel = () => {
    const r2 = (v: number | undefined) => (v === undefined ? null : Math.round(v * 100) / 100);
    const head = [cc.code, cc.name, cc.mode, cc.budget, cc.changes, cc.committed, cc.actual, cc.remaining, cc.etc, cc.eac, cc.variance];
    const body = c.accounts.map((a) => { const r = byId.get(a.id); return [a.code, a.name, ct.modes[a.budgetMode], r2(r?.budget), r2(a.budgetChanges), r2(r?.committed), r2(r?.actual), r2(r?.remainingCommitment), r2(r?.etc), r2(r?.eac), r2(r?.variance)]; });
    const tot = p.cbs.totals;
    downloadXlsx(`${projectCode ?? 'project'}-cbs`, [{ name: ct.cbs, rows: [head, ...body, [t.pc1.evmx.total, '', '', r2(tot.budget), null, r2(tot.committed), r2(tot.actual), r2(tot.remainingCommitment), r2(tot.etc), r2(tot.eac), r2(tot.variance)], [], [`${t.pc1.evmx.currency}: ${c.settings.baseCurrency}`]], widths: [10, 36, 16, 16, 14, 16, 16, 16, 16, 16, 14] }], lang === 'fa');
  };
  /* one account per resource kind in use, and every resource linked to its kind's account */
  const fromResources = async () => {
    const kinds = [...new Set((d.resources ?? []).map((r) => r.kind))];
    const next = [...rows];
    const accOf = new Map<ResourceKind, string>();
    for (const k of kinds) {
      let a = next.find((x) => x.code === KIND_CODE[k]);
      if (!a) { a = { id: crypto.randomUUID(), code: KIND_CODE[k], name: t.res.kinds[k], budgetMode: 'resources', budgetManual: null, budgetChanges: 0, etcManual: null, note: null }; next.push(a); }
      accOf.set(k, a.id);
    }
    if (!(await save(next))) return;
    try {
      await api('PUT', `/project-controls/projects/${projectId}/resources`, { body: { resources: (d.resources ?? []).map((r) => ({ id: r.id, ...(r.libraryId ? { libraryId: r.libraryId } : {}), code: r.code, name: r.name, kind: r.kind, unit: r.unit, currency: r.currency, unitPrice: r.unitPrice, capacity: r.capacity, group: r.group, note: r.note, active: r.active, costAccountId: r.costAccountId ?? accOf.get(r.kind) ?? null })), overheads: (d.overheads ?? []).map((o) => ({ resourceId: o.resourceId, unitsPerDay: o.unitsPerDay, from: o.from, to: o.to, note: o.note })) } });
      toast(ct.fromResourcesDone); invalidate('schedule');
    } catch (e) { toast(errorText(t, e), 'danger'); }
  };
  return (
    <Panel flush title={ct.cbs} meta={c.settings.baseCurrency} actions={(
      <div className="flex flex-wrap gap-2">
        {/* F-008: the CBS as an Excel workbook */}
        {rows.length > 0 && !dirty && <Button size="sm" variant="ghost" onClick={cbsExcel} data-cbs-excel><Download className="size-3.5" />{t.pc1.evmx.excel}</Button>}
        {c.canEdit && <>
        {(d.resources ?? []).length > 0 && <Button size="sm" variant="secondary" disabled={busy || dirty} onClick={() => void fromResources()}><Wand2 className="size-3.5" />{ct.fromResources}</Button>}
        <Button size="sm" variant="secondary" onClick={() => setRows((r) => [...r, { id: crypto.randomUUID(), code: `X-${r.length + 1}`, name: '', budgetMode: 'manual', budgetManual: 0, budgetChanges: 0, etcManual: null, note: null }])}><Plus className="size-3.5" />{ct.addAccount}</Button>
        {dirty && <Button size="sm" variant="ghost" onClick={() => setRows(c.accounts)}>{t.res.discard}</Button>}
        {dirty && <Button size="sm" variant="primary" disabled={busy} onClick={() => void save()}>{ct.saveAccounts}</Button>}
        </>}
      </div>
    )}>
      {rows.length === 0 ? <EmptyState title={ct.noAccounts} /> : (
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[1180px] text-sm">
            <thead className="bg-surface-2 text-2xs font-medium text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
              <th className="w-20">{cc.code}</th><th>{cc.name}</th><th className="w-32">{cc.mode}</th><th className="w-32 text-end">{cc.budget}</th><th className="w-28 text-end">{cc.changes}</th>
              <th className="text-end">{cc.committed}</th><th className="text-end">{cc.actual}</th><th className="text-end">{cc.remaining}</th><th className="w-32 text-end">{cc.etc}</th><th className="text-end">{cc.eac}</th><th className="text-end">{cc.variance}</th><th className="w-8" />
            </tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((a, i) => {
                const r = byId.get(a.id); const ed = c.canEdit;
                return (
                  <tr key={a.id} className="[&>td]:px-2 [&>td]:py-1 [&>td.n]:num [&>td.n]:whitespace-nowrap [&>td.n]:text-end [&>td.n]:text-xs">
                    <td>{ed ? <input value={a.code} maxLength={40} dir="ltr" onChange={(e) => set(i, { code: e.target.value })} className={cell} aria-label={cc.code} /> : <span dir="ltr" className="text-xs">{a.code}</span>}</td>
                    <td>{ed ? <input value={a.name} maxLength={200} onChange={(e) => set(i, { name: e.target.value })} className={cell} aria-label={cc.name} /> : a.name}</td>
                    <td>{ed ? <select value={a.budgetMode} onChange={(e) => set(i, { budgetMode: e.target.value as CostAccount['budgetMode'] })} className={cell} aria-label={cc.mode}><option value="resources">{ct.modes.resources}</option><option value="manual">{ct.modes.manual}</option></select> : <span className="text-xs">{ct.modes[a.budgetMode]}</span>}</td>
                    <td className="n">{ed && a.budgetMode === 'manual' ? <input type="number" min={0} step="any" value={a.budgetManual ?? ''} onChange={(e) => set(i, { budgetManual: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} className={cn(cell, 'num text-end')} aria-label={cc.budget} /> : m((p.budgets[a.id] ?? 0) - a.budgetChanges)}</td>
                    <td className="n">{ed ? <input type="number" step="any" value={a.budgetChanges || ''} placeholder="0" onChange={(e) => set(i, { budgetChanges: Number(e.target.value) || 0 })} className={cn(cell, 'num text-end')} aria-label={cc.changes} /> : m(a.budgetChanges)}</td>
                    <td className="n">{r ? m(r.committed) : '—'}</td>
                    <td className="n">{r ? m(r.actual) : '—'}</td>
                    <td className="n">{r ? m(r.remainingCommitment) : '—'}</td>
                    <td className="n">{ed ? <input type="number" min={0} step="any" value={a.etcManual ?? ''} placeholder={r ? fmt.num(r.uncommitted) : ct.etcAuto} onChange={(e) => set(i, { etcManual: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} className={cn(cell, 'num text-end')} aria-label={cc.etc} title={ct.etcAuto} /> : r ? m(r.etc) : '—'}</td>
                    <td className="n font-medium">{r ? m(r.eac) : '—'}</td>
                    <td className={cn('n', r && r.variance < 0 ? 'font-semibold text-danger' : 'text-success')}>{r ? m(r.variance) : '—'}</td>
                    <td>{ed && <button type="button" aria-label={t.res.remove} className="rounded p-1 text-fg-3 hover:text-danger" onClick={() => setRows((x) => x.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></button>}</td>
                  </tr>
                );
              })}
            </tbody>
            {!dirty && <tfoot className="border-t-2 border-line text-xs font-semibold"><tr className="[&>td]:px-2 [&>td]:py-2 [&>td.n]:num [&>td.n]:whitespace-nowrap [&>td.n]:text-end">
              <td colSpan={3} /><td className="n">{m(p.cbs.totals.budget)}</td><td /><td className="n">{m(p.cbs.totals.committed)}</td><td className="n">{m(p.cbs.totals.actual)}</td><td className="n">{m(p.cbs.totals.remainingCommitment)}</td><td className="n">{m(p.cbs.totals.etc)}</td><td className="n">{m(p.cbs.totals.eac)}</td><td className={cn('n', p.cbs.totals.variance < 0 ? 'text-danger' : 'text-success')}>{m(p.cbs.totals.variance)}</td><td />
            </tr></tfoot>}
          </table>
        </div>
      )}
      <p className="px-4 py-2 text-2xs text-fg-3">{ct.linkHint}{p.cbs.unallocated ? `${fmt.sep}${fill(ct.unallocated, { v: m(p.cbs.unallocated) })}` : ''}</p>
    </Panel>
  );
}

/* ---------------------------------------------------------------- commitments and costs */

const STATUS_TONE: Record<Commitment['status'], Tone> = { open: 'info', closed: 'neutral', cancelled: 'danger' };

function Commitments({ projectId, c, p }: { projectId: string; c: CostData; p: CostPicture }) {
  const { t, fmt } = useT();
  const ct = t.cost; const cc = ct.cmCols;
  const toast = useToast();
  const [edit, setEdit] = useState<Commitment | 'new' | null>(null);
  const acc = new Map(c.accounts.map((a) => [a.id, a]));
  const paid = p.cbs.paidByCommitment;
  return (
    <Panel flush title={ct.commitments} meta={fmt.num(c.commitments.length)} actions={c.canEdit && <Button size="sm" variant="secondary" onClick={() => setEdit('new')}><Plus className="size-3.5" />{ct.addCommitment}</Button>}>
      {c.commitments.length === 0 ? <EmptyState title={ct.noCommitments} /> : (
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{cc.kind}</th><th>{cc.number}</th><th>{cc.vendor}</th><th>{cc.account}</th><th>{cc.date}</th><th className="text-end">{cc.amount}</th><th className="text-end">{cc.paid}</th><th className="text-end">{cc.remaining}</th><th>{cc.status}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">
              {c.commitments.map((x) => {
                /* paid is kept in the base currency; show it only when the commitment is in that currency */
                const same = x.currency === c.settings.baseCurrency; const pd = paid[x.id] ?? 0;
                return (
                  <tr key={x.id} className="[&>td]:px-3 [&>td]:py-1.5">
                    <td className="text-xs">{ct.cmKinds[x.kind]}</td><td className="text-xs" dir="ltr">{x.number}</td><td>{x.vendor}{x.description && <span className="block text-2xs text-fg-3">{x.description}</span>}</td>
                    <td className="text-xs">{x.costAccountId ? acc.get(x.costAccountId)?.code ?? '?' : '—'}</td><td className="num text-xs">{fmt.date(x.date)}</td>
                    <td className="num whitespace-nowrap text-end text-xs">{fmt.money(x.amount, x.currency)}</td>
                    <td className="num whitespace-nowrap text-end text-xs">{same ? fmt.money(pd, x.currency) : '—'}</td>
                    <td className="num whitespace-nowrap text-end text-xs">{same && x.status === 'open' ? fmt.money(Math.max(0, x.amount - pd), x.currency) : '—'}</td>
                    <td><Badge tone={STATUS_TONE[x.status]}>{ct.cmStatus[x.status]}</Badge></td>
                    <td className="text-end">{c.canEdit && <span className="inline-flex gap-1">
                      <Button size="icon-sm" variant="ghost" aria-label={ct.editCommitment} onClick={() => setEdit(x)}><Pencil className="size-3.5" /></Button>
                      <Button size="icon-sm" variant="ghost" aria-label={t.res.remove} onClick={async () => { try { await api('DELETE', `/project-controls/projects/${projectId}/cost/commitments/${x.id}`); toast(ct.deleted); invalidate('cost'); } catch (e) { toast(e instanceof ApiError && e.code === 'commitment-in-use' ? ct.cmInUse : errorText(t, e), 'danger'); } }}><Trash2 className="size-3.5" /></Button>
                    </span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {edit && <CommitmentDialog projectId={projectId} c={c} x={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Panel>
  );
}

function CommitmentDialog({ projectId, c, x, onClose }: { projectId: string; c: CostData; x: Commitment | null; onClose: () => void }) {
  const { t } = useT();
  const ct = t.cost; const cc = ct.cmCols;
  const toast = useToast();
  const [f, setF] = useState({ kind: x?.kind ?? 'po', number: x?.number ?? '', vendor: x?.vendor ?? '', description: x?.description ?? '', amount: x ? String(x.amount) : '', currency: x?.currency ?? c.settings.baseCurrency, date: x?.date ?? new Date().toISOString().slice(0, 10), endDate: x?.endDate ?? '', status: x?.status ?? 'open', costAccountId: x?.costAccountId ?? '' });
  const ok = f.number.trim() && f.vendor.trim() && Number(f.amount) >= 0 && f.amount !== '' && /^[A-Z]{3}$/.test(f.currency) && f.date;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={ct.editCommitment} submitLabel={t.common.save} canSubmit={Boolean(ok)} wide
      onSubmit={async () => {
        const body = { kind: f.kind, number: f.number.trim(), vendor: f.vendor.trim(), description: f.description.trim() || null, amount: Number(f.amount), currency: f.currency, date: f.date, endDate: f.endDate || null, status: f.status, costAccountId: f.costAccountId || null };
        await api(x ? 'PUT' : 'POST', `/project-controls/projects/${projectId}/cost/commitments${x ? `/${x.id}` : ''}`, { body });
        toast(ct.saved); invalidate('cost');
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={cc.kind} value={f.kind} onChange={(v) => setF({ ...f, kind: v as Commitment['kind'] })} options={(['po', 'subcontract', 'service'] as const).map((k) => ({ value: k, label: ct.cmKinds[k] }))} />
        <TextField label={cc.number} value={f.number} onChange={(v) => setF({ ...f, number: v })} maxLength={60} dir="ltr" />
        <TextField label={cc.vendor} value={f.vendor} onChange={(v) => setF({ ...f, vendor: v })} maxLength={200} />
        <SelectField label={cc.account} value={f.costAccountId} onChange={(v) => setF({ ...f, costAccountId: v })} options={[{ value: '', label: '—' }, ...c.accounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` }))]} />
        <TextField label={cc.amount} value={f.amount} onChange={(v) => setF({ ...f, amount: v })} inputMode="numeric" dir="ltr" />
        <TextField label={t.res.cols.currency} value={f.currency} onChange={(v) => setF({ ...f, currency: v.toUpperCase().slice(0, 3) })} dir="ltr" />
        <TextField label={cc.date} type="date" value={f.date} onChange={(v) => setF({ ...f, date: v })} dir="ltr" />
        <SelectField label={cc.status} value={f.status} onChange={(v) => setF({ ...f, status: v as Commitment['status'] })} options={(['open', 'closed', 'cancelled'] as const).map((k) => ({ value: k, label: ct.cmStatus[k] }))} />
      </div>
      <TextField label={ct.costCols.description} value={f.description} onChange={(v) => setF({ ...f, description: v })} maxLength={500} optional />
    </FormDialog>
  );
}

function Costs({ projectId, c }: { projectId: string; c: CostData }) {
  const { t, fmt } = useT();
  const ct = t.cost; const cc = ct.costCols;
  const toast = useToast();
  const [edit, setEdit] = useState<CostEntry | 'new' | null>(null);
  const [del, setDel] = useState<CostEntry | null>(null);
  const acc = new Map(c.accounts.map((a) => [a.id, a]));
  const cms = new Map(c.commitments.map((a) => [a.id, a]));
  return (
    <Panel flush title={ct.costs} meta={fmt.num(c.costs.length)} actions={c.canEdit && <Button size="sm" variant="secondary" onClick={() => setEdit('new')}><Plus className="size-3.5" />{ct.addCost}</Button>}>
      {c.costs.length === 0 ? <EmptyState title={ct.noCosts} /> : (
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{cc.date}</th><th>{cc.description}</th><th>{cc.vendor}</th><th>{cc.account}</th><th>{cc.commitment}</th><th>{cc.reference}</th><th className="text-end">{cc.amount}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">
              {c.costs.map((x) => (
                <tr key={x.id} className="[&>td]:px-3 [&>td]:py-1.5">
                  <td className="num whitespace-nowrap text-xs">{fmt.date(x.date)}</td>
                  <td>{x.description}{x.advance && <Badge className="ms-2" tone="warning">{ct.advanceTag}</Badge>}</td>
                  <td className="text-xs">{x.vendor ?? ''}</td>
                  <td className="text-xs">{x.costAccountId ? acc.get(x.costAccountId)?.code ?? '?' : x.commitmentId ? acc.get(cms.get(x.commitmentId)?.costAccountId ?? '')?.code ?? '—' : '—'}</td>
                  <td className="text-xs" dir="ltr">{x.commitmentId ? cms.get(x.commitmentId)?.number ?? '?' : ''}</td>
                  <td className="text-xs" dir="ltr">{x.reference ?? ''}</td>
                  <td className={cn('num whitespace-nowrap text-end text-xs', x.amount < 0 && 'text-success')}>{fmt.money(x.amount, x.currency)}</td>
                  <td className="text-end">{c.canEdit && <span className="inline-flex gap-1">
                    <Button size="icon-sm" variant="ghost" aria-label={ct.editCost} onClick={() => setEdit(x)}><Pencil className="size-3.5" /></Button>
                    <Button size="icon-sm" variant="ghost" aria-label={t.res.remove} onClick={() => setDel(x)}><Trash2 className="size-3.5" /></Button>
                  </span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <CostDialog projectId={projectId} c={c} x={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      <ConfirmDialog open={del !== null} onOpenChange={(o) => { if (!o) setDel(null); }} title={ct.deleteCost} body={del ? `${fmt.date(del.date)}${fmt.sep}${del.description}${fmt.sep}${fmt.money(del.amount, del.currency)}` : ''} confirmLabel={t.res.remove} danger
        onConfirm={async () => { try { await api('DELETE', `/project-controls/projects/${projectId}/cost/entries/${del!.id}`); toast(ct.deleted); invalidate('cost'); } catch (e) { toast(errorText(t, e), 'danger'); } setDel(null); }} />
    </Panel>
  );
}

function CostDialog({ projectId, c, x, onClose }: { projectId: string; c: CostData; x: CostEntry | null; onClose: () => void }) {
  const { t } = useT();
  const ct = t.cost; const cc = ct.costCols;
  const toast = useToast();
  const [f, setF] = useState({ date: x?.date ?? new Date().toISOString().slice(0, 10), amount: x ? String(x.amount) : '', currency: x?.currency ?? c.settings.baseCurrency, costAccountId: x?.costAccountId ?? '', commitmentId: x?.commitmentId ?? '', description: x?.description ?? '', vendor: x?.vendor ?? '', reference: x?.reference ?? '', advance: x?.advance ?? false });
  const ok = f.date && f.amount !== '' && Number(f.amount) !== 0 && Number.isFinite(Number(f.amount)) && f.description.trim() && /^[A-Z]{3}$/.test(f.currency);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={ct.editCost} submitLabel={t.common.save} canSubmit={Boolean(ok)} wide
      onSubmit={async () => {
        const body = { date: f.date, amount: Number(f.amount), currency: f.currency, costAccountId: f.costAccountId || null, commitmentId: f.commitmentId || null, description: f.description.trim(), vendor: f.vendor.trim() || null, reference: f.reference.trim() || null, advance: f.advance };
        await api(x ? 'PUT' : 'POST', `/project-controls/projects/${projectId}/cost/entries${x ? `/${x.id}` : ''}`, { body });
        toast(ct.saved); invalidate('cost');
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={cc.date} type="date" value={f.date} onChange={(v) => setF({ ...f, date: v })} dir="ltr" />
        <TextField label={cc.amount} value={f.amount} onChange={(v) => setF({ ...f, amount: v })} dir="ltr" hint={ct.creditHint} />
        <TextField label={t.res.cols.currency} value={f.currency} onChange={(v) => setF({ ...f, currency: v.toUpperCase().slice(0, 3) })} dir="ltr" />
        <SelectField label={cc.commitment} value={f.commitmentId} onChange={(v) => { const m = c.commitments.find((q) => q.id === v); setF({ ...f, commitmentId: v, costAccountId: m?.costAccountId ?? f.costAccountId, vendor: f.vendor || m?.vendor || '' }); }} options={[{ value: '', label: '—' }, ...c.commitments.filter((m) => m.status !== 'cancelled' || m.id === f.commitmentId).map((m) => ({ value: m.id, label: `${m.number} · ${m.vendor}` }))]} />
        <SelectField label={cc.account} value={f.costAccountId} onChange={(v) => setF({ ...f, costAccountId: v })} options={[{ value: '', label: '—' }, ...c.accounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` }))]} />
        <TextField label={cc.vendor} value={f.vendor} onChange={(v) => setF({ ...f, vendor: v })} maxLength={200} optional />
      </div>
      <TextField label={cc.description} value={f.description} onChange={(v) => setF({ ...f, description: v })} maxLength={500} />
      <TextField label={cc.reference} value={f.reference} onChange={(v) => setF({ ...f, reference: v })} maxLength={120} optional dir="ltr" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.advance} onChange={(e) => setF({ ...f, advance: e.target.checked })} />{ct.advance}</label>
    </FormDialog>
  );
}

function SettingsDialog({ projectId, c, onClose }: { projectId: string; c: CostData; onClose: () => void }) {
  const { t } = useT();
  const ct = t.cost;
  const toast = useToast();
  const [f, setF] = useState({ ...c.settings, rateList: Object.entries(c.settings.rates).map(([k, v]) => ({ k, v: String(v) })), etc: c.settings.etcManual === null ? '' : String(c.settings.etcManual), bac: c.settings.bacManual === null ? '' : String(c.settings.bacManual) });
  const ok = /^[A-Z]{3}$/.test(f.baseCurrency) && f.rateList.every((r) => /^[A-Z]{3}$/.test(r.k) && Number(r.v) > 0);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={ct.settings} description={ct.settingsSub} submitLabel={t.common.save} canSubmit={ok} wide
      onSubmit={async () => {
        await api('PUT', `/project-controls/projects/${projectId}/cost/settings`, { body: { baseCurrency: f.baseCurrency, rates: Object.fromEntries(f.rateList.filter((r) => r.k !== f.baseCurrency).map((r) => [r.k, Number(r.v)])), eacMethod: f.eacMethod, etcManual: f.etc === '' ? null : Math.max(0, Number(f.etc)), bacManual: f.bac === '' || Number(f.bac) <= 0 ? null : Number(f.bac), advancesInAc: f.advancesInAc } });
        toast(ct.saved); invalidate('cost'); invalidate('schedule');
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={ct.base} value={f.baseCurrency} onChange={(v) => setF({ ...f, baseCurrency: v.toUpperCase().slice(0, 3) })} dir="ltr" />
        <SelectField label={ct.eacMethod} value={f.eacMethod} onChange={(v) => setF({ ...f, eacMethod: v as EacMethod })} options={METHODS.map((k) => ({ value: k, label: ct.methods[k] }))} />
        {f.eacMethod === 'mgmt' && <TextField label={ct.etcManual} value={f.etc} onChange={(v) => setF({ ...f, etc: v })} dir="ltr" />}
        <TextField label={ct.bacManual} value={f.bac} onChange={(v) => setF({ ...f, bac: v })} dir="ltr" optional />
      </div>
      <div>
        <p className="mb-1 text-xs font-medium text-fg-2">{ct.rates}</p>
        <div className="flex flex-col gap-1.5">
          {f.rateList.map((r, i) => (
            <div key={i} className="flex items-center gap-2 text-sm" dir="ltr">
              <input value={r.k} maxLength={3} onChange={(e) => setF({ ...f, rateList: f.rateList.map((q, j) => (j === i ? { ...q, k: e.target.value.toUpperCase() } : q)) })} className="h-8 w-16 rounded-lg border border-line-input bg-surface px-2" aria-label={t.res.cols.currency} />
              <span>=</span>
              <input value={r.v} onChange={(e) => setF({ ...f, rateList: f.rateList.map((q, j) => (j === i ? { ...q, v: e.target.value } : q)) })} className="num h-8 w-40 rounded-lg border border-line-input bg-surface px-2" aria-label={ct.rates} />
              <span className="text-fg-2">{f.baseCurrency}</span>
              <button type="button" aria-label={t.res.remove} className="rounded p-1 text-fg-3 hover:text-danger" onClick={() => setF({ ...f, rateList: f.rateList.filter((_, j) => j !== i) })}><Trash2 className="size-3.5" /></button>
            </div>
          ))}
          <Button size="sm" variant="ghost" className="self-start" onClick={() => setF({ ...f, rateList: [...f.rateList, { k: '', v: '' }] })}><Plus className="size-3.5" />{ct.addRate}</Button>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.advancesInAc} onChange={(e) => setF({ ...f, advancesInAc: e.target.checked })} />{ct.advancesIn}</label>
    </FormDialog>
  );
}

/* F-007 (legacy evm.js phase table): earned value by contract section at the data date */
function usePhaseRows(d: ScheduleData, c: CostData, p: CostPicture) {
  return useMemo(() => {
    const L = loadOf(d, d.overheads ?? []);
    const res = (d.resources ?? []).map((r) => ({ id: r.id, code: r.code, name: r.name, kind: r.kind, unit: r.unit, unitPrice: r.unitPrice, currency: r.currency, capacity: r.capacity }));
    const costs = L ? activityCosts(L, res) : new Map();
    const byId = new Map(d.activities.map((a) => [a.id, a]));
    const parents = new Set(d.activities.map((a) => a.parentId).filter(Boolean));
    const acts = d.activities.filter((a) => a.result && !parents.has(a.id) && !a.milestone).map((a) => {
      const cc = costs.get(a.id) as { byCurrency: Record<string, number> } | undefined;
      const budget = cc ? Object.entries(cc.byCurrency).reduce((n, [cur, v]) => n + (toBase({ amount: v, currency: cur }, c.settings.baseCurrency, c.settings.rates) ?? 0), 0) : 0;
      return { id: a.id, phase: phaseOf(a.id, byId), budget, days: a.result!.durationDays, plannedPct: a.result!.plannedPct, actualPct: a.result!.actualPct };
    });
    return evmByPhase(acts, p.evm?.evm.BAC ?? 0);
  }, [d, c, p]);
}

function PhaseTable({ d, c, p }: { d: ScheduleData; c: CostData; p: CostPicture }) {
  const { t, fmt } = useT();
  const x = t.pc1.evmx;
  const rows = usePhaseRows(d, c, p);
  const m = (v: number) => fmt.money(v, c.settings.baseCurrency);
  if (!rows.length) return null;
  return (
    <Panel flush title={x.phaseTable} meta={c.settings.baseCurrency}>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[760px] text-sm" data-evm-phases>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-end [&>th]:font-medium [&>th:first-child]:text-start">
            <th>{x.phase}</th><th>{x.share}</th><th>BAC</th><th>PV</th><th>EV</th><th>SV</th><th>SPI</th><th>{x.planned}</th><th>{x.earned}</th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.phase ?? '-'} data-phase-row={r.phase ?? '-'} className="[&>td]:num [&>td]:px-3 [&>td]:py-1.5 [&>td]:text-end [&>td]:text-xs [&>td:first-child]:text-start">
                <td>{r.phase ? t.milestones.phases[r.phase] : x.noPhase}</td><td>{fmt.pct(r.share)}</td><td>{m(r.bac)}</td><td>{m(r.pv)}</td><td>{m(r.ev)}</td>
                <td className={cn(r.sv < 0 && 'text-danger')}>{m(r.sv)}</td><td className={cn(r.spi !== null && r.spi < 0.95 && 'font-semibold text-danger')} data-spi>{r.spi === null ? '—' : fmt.qty(r.spi)}</td>
                <td>{fmt.pct(r.planned)}</td><td>{fmt.pct(r.earned)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/* F-007 (legacy evm.js print): the earned value report on paper: the indicators, the analysis and the section table */
function EvmPrint({ d, c, p, projectCode }: { d: ScheduleData; c: CostData; p: CostPicture; projectCode?: string }) {
  const { t, fmt } = useT();
  const ct = t.cost; const x = t.pc1.evmx; const e = p.evm!.evm;
  const rows = usePhaseRows(d, c, p);
  const m = (v: number | null) => (v === null ? '—' : fmt.money(v, c.settings.baseCurrency));
  const kpis: [string, string][] = [[ct.k.bac, m(e.BAC)], [ct.k.pv, m(e.PV)], [ct.k.ev, m(e.EV)], [ct.k.ac, m(e.AC)], [ct.k.spi, e.SPI === null ? '—' : fmt.qty(e.SPI)], [ct.k.cpi, e.CPI === null ? '—' : fmt.qty(e.CPI)],
    [ct.k.eac, m(e.EAC)], [ct.k.etc, m(e.ETC)], [ct.k.vac, m(e.VAC)], [ct.k.tcpi, e.TCPI === null ? '—' : fmt.qty(e.TCPI)], [ct.k.es, fmt.date(e.forecastFinish)]];
  return (
    <PrintDocument id="pax-evm-print" title={x.printTitle} subtitle={projectCode} meta={[{ label: t.schedule.pg.dataDate, value: fmt.date(d.schedule!.dataDate) }, { label: x.currency, value: c.settings.baseCurrency, ltr: true }]} orientation="landscape">
      <table className="w-full text-xs"><tbody>{kpis.map(([l, v]) => <tr key={l}><td className="py-0.5 pe-4">{l}</td><td className="num">{v}</td></tr>)}</tbody></table>
      <div className="mt-3 text-xs"><Analysis p={p} base={c.settings.baseCurrency} /></div>
      <table className="mt-3 w-full text-xs"><thead><tr><th className="text-start">{x.phase}</th><th>BAC</th><th>PV</th><th>EV</th><th>SV</th><th>SPI</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.phase ?? '-'}><td>{r.phase ? t.milestones.phases[r.phase] : x.noPhase}</td><td className="num text-end">{m(r.bac)}</td><td className="num text-end">{m(r.pv)}</td><td className="num text-end">{m(r.ev)}</td><td className="num text-end">{m(r.sv)}</td><td className="num text-end">{r.spi === null ? '—' : fmt.qty(r.spi)}</td></tr>)}</tbody></table>
    </PrintDocument>
  );
}
