/* Project cash flow (F-009; legacy cfView): the inflow from the planned progress × the contract value with the client's
   payment days, retention and advance; the outflow from the cost-loaded plan with its payment days; the payment plan of
   the open commitments; net and cumulative per month (the reader's calendar), the peak financing need, an Excel copy.
   The figures come from @pax/domain projectCashFlow over the schedule and cost data the cost page reads; the contract's
   own figures (value, advance, retention) may be taken from the contracts module when the company has it. */
import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { projectCashFlow, type CashFlowSettings } from '@pax/domain';
import { BarChart, Button, cn, EmptyState, KpiTile, LineChart, Panel } from '@pax/ui';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { Alert, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { pictureOf, type CostData } from './cost';
import { downloadXlsx } from './excel';
import type { ScheduleData } from './workspace';

interface CfData { settings: CashFlowSettings; currency: string | null; saved: boolean; canEdit: boolean }
interface ContractItem { id: string; code: string; title: string; direction: string; state: string; currency: string; projectId: string | null; ceiling: string }
interface ContractRules { rules?: { kind: string; ratePct?: string | null; cap?: string | null }[]; advances?: { amount: string }[] }

export function CashFlowPage({ projectId, projectCode }: { projectId: string; projectCode: string }) {
  const { t } = useT();
  const sched = useResource((signal) => api<ScheduleData>('GET', `/project-controls/projects/${projectId}/schedule`, { signal }), [projectId], ['schedule']);
  const cost = useResource((signal) => api<CostData>('GET', `/project-controls/projects/${projectId}/cost`, { signal }), [projectId], ['cost']);
  const cf = useResource((signal) => api<CfData>('GET', `/project-controls/projects/${projectId}/cashflow`, { signal }), [projectId], ['cashflow']);
  if (cf.error instanceof ApiError && (cf.error.status === 403 || cf.error.status === 404)) return <Alert tone="info">{t.cost.noAccess}</Alert>;
  return <Loaded r={sched}>{(d) => <Loaded r={cost}>{(c) => <Loaded r={cf}>{(x) => <CashFlow projectId={projectId} projectCode={projectCode} d={d} c={c} cf={x} />}</Loaded>}</Loaded>}</Loaded>;
}

function CashFlow({ projectId, projectCode, d, c, cf }: { projectId: string; projectCode: string; d: ScheduleData; c: CostData; cf: CfData }) {
  const { t, fmt } = useT();
  const w = t.pc1.cf;
  const { lang } = usePrefs();
  const toast = useToast();
  const base = c.settings.baseCurrency;
  const [s, setS] = useState<CashFlowSettings>(cf.settings);
  const [busy, setBusy] = useState(false);
  const pic = useMemo(() => pictureOf(d, c), [d, c]);
  /* the client contracts of this project in the contracts module (their own rights; none without the module) */
  const contracts = useResource((signal) => api<{ items: ContractItem[] }>('GET', `/contracts?direction=client&projectId=${projectId}`, { signal, quiet: true }).catch(() => ({ items: [] as ContractItem[] })), [projectId], ['contracts']);
  const signed = (contracts.data?.items ?? []).filter((k) => k.state === 'signed' && k.currency === base);
  const flow = useMemo(() => {
    const totals = d.schedule?.totals;
    if (!d.schedule || !totals) return null;
    const paid = new Map<string, number>(); for (const x of c.costs) if (x.commitmentId) paid.set(x.commitmentId, (paid.get(x.commitmentId) ?? 0) + (x.currency === base ? x.amount : (c.settings.rates[x.currency] ?? 0) * x.amount));
    const today = new Date().toISOString().slice(0, 10);
    return projectCashFlow({
      settings: s, start: d.schedule.startDate, calendar: lang === 'fa' ? 'persian' : 'gregorian',
      revenue: totals.curve.map((p) => ({ date: p.date, value: p.planned })),
      cost: pic.evm?.curve ?? [],
      commitments: c.commitments.filter((m) => m.status === 'open').map((m) => {
        const k = m.currency === base ? 1 : c.settings.rates[m.currency] ?? 0;
        const from = m.date > today ? m.date : today;
        return { remaining: Math.max(0, m.amount * k - (paid.get(m.id) ?? 0)), from, to: m.endDate && m.endDate > from ? m.endDate : from };
      }),
    });
  }, [d, c, s, pic, base, lang]);
  const save = async () => {
    setBusy(true);
    try { await api('PUT', `/project-controls/projects/${projectId}/cashflow`, { body: s }); toast(w.saved); invalidate('cashflow'); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  const fromContract = async (k: ContractItem) => {
    const det = await api<ContractRules>('GET', `/contracts/${k.id}`, { quiet: true }).catch(() => null);
    const rule = (kind: string) => { const r = det?.rules?.find((x) => x.kind === kind); const v = r ? Number(r.ratePct ?? NaN) : NaN; return Number.isFinite(v) ? v : null; };
    const value = Number(k.ceiling) || 0;
    /* the contract's advance installments as a share of its value */
    const adv = (det?.advances ?? []).reduce((n, a) => n + (Number(a.amount) || 0), 0);
    setS({ ...s, contractValue: value, ...(rule('retention') !== null ? { retentionPct: rule('retention')! } : {}), ...(rule('advance') !== null ? { advanceRecoveryPct: rule('advance')! } : {}), ...(adv > 0 && value > 0 ? { advancePct: Math.round((adv / value) * 10000) / 100 } : {}) });
  };
  const inp = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm disabled:bg-surface-2';
  const num = (k: keyof CashFlowSettings, label: string, step = 'any') => (
    <label className="flex flex-col gap-1 text-xs text-fg-2">{label}<input type="number" min={0} step={step} disabled={!cf.canEdit} value={s[k]} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })} className={cn(inp, 'num')} /></label>
  );
  const month = (r: { from: string }) => fmt.monthOf(r.from).label;
  const excel = () => {
    if (!flow) return;
    const head = [w.cols.month, w.cols.certified, w.cols.retention, w.cols.recovery, w.cols.inflow, w.cols.outflow, w.cols.committed, w.cols.net, w.cols.cumNet];
    const r0 = (v: number) => Math.round(v);
    downloadXlsx(`${projectCode}-cashflow`, [
      { name: w.title, rows: [head, ...flow.rows.map((r) => [month(r), r0(r.certified), r0(r.retention), r0(r.recovery), r0(r.inflow), r0(r.outflow), r0(r.committed), r0(r.net), r0(r.cumNet)])], widths: [14, 14, 12, 14, 14, 14, 14, 14, 14] },
      { name: w.settings, rows: [[w.contractValue.replace('{c}', base), s.contractValue], [w.advancePct, s.advancePct], [w.advanceRecoveryPct, s.advanceRecoveryPct], [w.retentionPct, s.retentionPct], [w.retentionReleasePct, s.retentionReleasePct], [w.retentionReleaseMonths, s.retentionReleaseMonths], [w.paymentDelayDays, s.paymentDelayDays], [w.costDelayDays, s.costDelayDays]], widths: [44, 18] },
    ], lang === 'fa');
  };
  if (!d.schedule) return <EmptyState title={w.noSchedule} />;
  return (
    <div className="flex flex-col gap-4" data-cashflow>
      <p className="max-w-3xl text-sm text-fg-2">{w.sub}</p>
      {flow && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <KpiTile label={w.k.inflow} value={fmt.compact(flow.totals.inflow)} sub={base} />
          <KpiTile label={w.k.outflow} value={fmt.compact(flow.totals.outflow)} sub={base} />
          <KpiTile label={w.k.peak} value={<span data-peak>{flow.peakNeed ? fmt.compact(-flow.peakNeed.value) : w.k.none}</span>} sub={flow.peakNeed ? fill(w.k.peakAt, { m: fmt.monthOf(flow.peakNeed.to).label }) : undefined} tone={flow.peakNeed ? 'danger' : 'success'} />
          <KpiTile label={w.k.advance} value={fmt.compact(flow.totals.advance)} sub={base} />
          <KpiTile label={w.k.retention} value={fmt.compact(flow.totals.retentionHeld)} sub={base} />
          <KpiTile label={w.k.net} value={fmt.compact(flow.rows[flow.rows.length - 1]?.cumNet ?? 0)} sub={base} tone={(flow.rows[flow.rows.length - 1]?.cumNet ?? 0) < 0 ? 'danger' : 'success'} />
        </div>
      )}
      <Panel title={w.settings} actions={signed.length ? <div className="flex flex-wrap gap-1">{signed.map((k) => <Button key={k.id} size="sm" variant="ghost" disabled={!cf.canEdit} onClick={() => void fromContract(k)}>{fill(w.fromContract, { c: k.code })}</Button>)}</div> : undefined}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {num('contractValue', fill(w.contractValue, { c: base }))}
          {num('advancePct', w.advancePct)}{num('advanceRecoveryPct', w.advanceRecoveryPct)}{num('retentionPct', w.retentionPct)}
          {num('retentionReleasePct', w.retentionReleasePct)}{num('retentionReleaseMonths', w.retentionReleaseMonths, '1')}{num('paymentDelayDays', w.paymentDelayDays, '1')}{num('costDelayDays', w.costDelayDays, '1')}
        </div>
        {cf.canEdit && <div className="mt-3 flex justify-end"><Button variant="primary" disabled={busy} onClick={() => void save()} data-save-cashflow>{w.save}</Button></div>}
        {!s.contractValue && <p className="mt-2 text-xs text-warning">{w.noContract}</p>}
        {!pic.evm?.curve.length && <p className="mt-1 text-xs text-warning">{w.noCost}</p>}
      </Panel>
      {flow && flow.rows.length > 0 && (
        <>
          <Panel title={w.chart} actions={<Button size="sm" variant="secondary" onClick={excel} data-cashflow-excel><Download className="size-3.5" />{w.excel}</Button>}>
            <BarChart ariaLabel={w.chart} data={flow.rows.map((r) => ({ x: r.from, values: [r.inflow, -r.outflow] }))} series={[{ label: w.in, role: 'positive' }, { label: w.out, role: 'negative' }]} xLabel={(x) => fmt.monthOf(x).label} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.money(v, base)} legend height={200} />
            <LineChart ariaLabel={w.cum} xs={flow.rows.map((r) => r.from)} series={[{ label: w.cum, values: flow.rows.map((r) => r.cumNet), role: 'actual', area: true }, { label: w.committed, values: flow.rows.map((r) => -r.committed), role: 'committed', dashed: true }]} xLabel={(x) => fmt.monthOf(x).label} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.money(v, base)} legend height={200} />
          </Panel>
          <Panel flush title={w.title} meta={fmt.num(flow.rows.length)}>
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[980px] text-sm" data-cashflow-table>
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-end [&>th]:font-medium [&>th:first-child]:text-start">
                  <th>{w.cols.month}</th><th>{w.cols.certified}</th><th>{w.cols.retention}</th><th>{w.cols.recovery}</th><th>{w.cols.inflow}</th><th>{w.cols.outflow}</th><th>{w.cols.committed}</th><th>{w.cols.net}</th><th>{w.cols.cumNet}</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {flow.rows.map((r) => (
                    <tr key={r.from} className="[&>td]:px-3 [&>td]:py-1 [&>td]:text-end [&>td:first-child]:text-start" data-month={r.from}>
                      <td className="text-xs">{month(r)}</td>
                      {[r.certified, r.retention, r.recovery, r.inflow, r.outflow, r.committed, r.net].map((v, i) => <td key={i} className={cn('num text-xs', i === 6 && v < 0 && 'text-danger')}>{v ? fmt.num(Math.round(v)) : '—'}</td>)}
                      <td className={cn('num text-xs font-medium', r.cumNet < 0 && 'text-danger')}>{fmt.num(Math.round(r.cumNet))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
