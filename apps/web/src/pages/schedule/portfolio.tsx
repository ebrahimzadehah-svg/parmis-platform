/* The CEO view of every project (F-110; legacy CEO view and management dashboard): progress, finish, contract, certified,
   received, cost and risk per project, and the portfolio over time. Each figure is read from the module that owns it:
   progress, earned value and risk from project controls (GET portfolio), contract amounts and certificates from the
   contracts module (its own list and contract pages, under its own rights). Charts only through the viz layer. */
import { useMemo } from 'react';
import { BarChart, cn, EmptyState, KpiTile, LineChart, Panel, ProgressBar } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { Loaded } from '../common';

interface Point { dataDate: string; planned: number; actual: number; pv: number | null; ev: number | null; ac: number | null }
interface Row {
  id: string; code: string; name: string; status: string; startDate: string | null; endDate: string | null; hasSchedule: boolean; dataDate: string | null; finish: string | null;
  plannedPct: number | null; actualPct: number | null; forecastFinish: string | null; baselineFinish: string | null; finishVariance: number | null; spi: number | null; cpi: number | null;
  currency: string | null; bac: number | null; ev: number | null; ac: number | null; eac: number | null; points: Point[];
  risks: { open: number; high: number; p50Finish: string | null; p80Finish: string | null; p80Cost: number | null }; canCost: boolean;
}
interface ContractItem { id: string; code: string; direction: string; state: string; currency: string; projectId: string | null; ceiling: string; certifiedToDate: string }
interface ContractDetail { id: string; currency: string; certificates: { state: string; periodEnd: string | null; net: string | null; grossToDate: string | null; invoice: { open: string } | null }[]; advances?: { amount: string; state: string; invoice: { open: string } | null }[] }
interface Money { contract: Map<string, number>; billed: Map<string, number>; received: Map<string, number> }

const DAY = 86_400_000;
const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
const days = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY);

export function PortfolioPage() {
  const r = useResource((signal) => api<{ items: Row[] }>('GET', '/project-controls/portfolio', { signal }), [], ['portfolio', 'schedule']);
  /* the contracts module's own figures, read under its own rights; nothing when the company does not have it */
  const contracts = useResource(async (signal) => {
    const list = await api<{ items: ContractItem[] }>('GET', '/contracts?direction=client', { signal, quiet: true }).catch(() => null);
    if (!list) return null;
    const live = list.items.filter((c) => c.projectId && (c.state === 'signed' || c.state === 'closed'));
    const details = await Promise.all(live.map((c) => api<ContractDetail>('GET', `/contracts/${c.id}`, { signal, quiet: true }).catch(() => null)));
    return { items: live, details: details.filter((x): x is ContractDetail => !!x) };
  }, [], ['contracts']);
  return <Loaded r={r}>{(d) => <Portfolio rows={d.items} contracts={contracts.data ?? null} />}</Loaded>;
}

function Portfolio({ rows, contracts }: { rows: Row[]; contracts: { items: ContractItem[]; details: ContractDetail[] } | null }) {
  const { t, fmt } = useT();
  const c = t.pc1.ceo;
  /* per project and currency: contract (current ceiling), certified gross to date, received (net of open invoices) */
  const money = useMemo(() => {
    const per = new Map<string, Money>();
    if (!contracts) return per;
    for (const k of contracts.items) {
      const m = per.get(k.projectId!) ?? { contract: new Map(), billed: new Map(), received: new Map() }; per.set(k.projectId!, m);
      add(m.contract, k.currency, Number(k.ceiling) || 0); add(m.billed, k.currency, Number(k.certifiedToDate) || 0);
      const det = contracts.details.find((x) => x.id === k.id);
      if (!det) continue;
      for (const x of det.certificates) if (x.state === 'approved' && x.invoice && x.net !== null) add(m.received, k.currency, Math.max(0, (Number(x.net) || 0) - (Number(x.invoice.open) || 0)));
      for (const a of det.advances ?? []) if (a.state === 'invoiced' && a.invoice) add(m.received, k.currency, Math.max(0, (Number(a.amount) || 0) - (Number(a.invoice.open) || 0)));
    }
    return per;
  }, [contracts]);
  const total = (f: (m: Money) => Map<string, number>) => { const out = new Map<string, number>(); for (const m of money.values()) for (const [k, v] of f(m)) add(out, k, v); return out; };
  const tc = total((m) => m.contract), tb = total((m) => m.billed), tr = total((m) => m.received);
  const main = [...tc.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? rows.find((x) => x.currency)?.currency ?? '';
  const showMoney = (m: Map<string, number>) => (m.size ? `${fmt.compact(m.get(main) ?? 0)} ${main}` : '—');
  const others = Math.max(0, new Set([...tc.keys(), ...tb.keys()]).size - 1);
  const sched = rows.filter((x) => x.hasSchedule && x.actualPct !== null);
  /* the portfolio's progress weighted by each project's budget when known, else equally */
  const weightOf = (x: Row) => (x.bac && x.bac > 0 && x.currency === main ? x.bac : 1);
  const wsum = sched.reduce((n, x) => n + weightOf(x), 0);
  const avg = (f: (x: Row) => number) => (wsum ? sched.reduce((n, x) => n + weightOf(x) * f(x), 0) / wsum : 0);
  const late = rows.filter((x) => x.forecastFinish && x.endDate && x.forecastFinish > x.endDate).length;
  const acSum = rows.filter((x) => x.currency === main).reduce((n, x) => n + (x.ac ?? 0), 0);
  /* over time: month-end portfolio progress and money, from each project's progress points and certificates */
  const over = useMemo(() => {
    const months = new Set<string>();
    for (const x of rows) for (const p of x.points) months.add(p.dataDate.slice(0, 7));
    for (const d of contracts?.details ?? []) for (const k of d.certificates) if (k.state === 'approved' && k.periodEnd) months.add(k.periodEnd.slice(0, 7));
    const ms = [...months].sort();
    const at = (pts: Point[], m: string) => [...pts].reverse().find((p) => p.dataDate.slice(0, 7) <= m) ?? null;
    const planned = ms.map((m) => { let n = 0, w = 0; for (const x of rows) { const p = at(x.points, m); if (p) { n += weightOf(x) * p.planned; w += weightOf(x); } } return w ? n / w : null; });
    const actual = ms.map((m) => { let n = 0, w = 0; for (const x of rows) { const p = at(x.points, m); if (p) { n += weightOf(x) * p.actual; w += weightOf(x); } } return w ? n / w : null; });
    const cost = ms.map((m) => rows.filter((x) => x.currency === main).reduce((n, x) => n + (at(x.points, m)?.ac ?? 0), 0));
    const billed = ms.map((m) => (contracts?.items ?? []).filter((k) => k.currency === main).reduce((n, k) => {
      const det = contracts!.details.find((d) => d.id === k.id); const last = det?.certificates.filter((q) => q.state === 'approved' && q.periodEnd && q.periodEnd.slice(0, 7) <= m && q.grossToDate !== null).sort((a, b) => a.periodEnd!.localeCompare(b.periodEnd!)).pop();
      return n + (last ? Number(last.grossToDate) || 0 : 0);
    }, 0));
    return { ms, planned, actual, cost, billed };
  }, [rows, contracts, main]);
  if (!rows.length) return <EmptyState title={c.none} />;
  const anyCost = rows.some((x) => x.canCost);
  return (
    <div className="flex flex-col gap-4" data-portfolio>
      <p className="max-w-3xl text-sm text-fg-2">{c.sub}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <KpiTile label={c.k.projects} value={fmt.num(rows.length)} />
        <KpiTile label={c.k.progress} value={`${fmt.pct(avg((x) => x.actualPct ?? 0))} / ${fmt.pct(avg((x) => x.plannedPct ?? 0))}`} tone={avg((x) => x.actualPct ?? 0) + 1e-9 < avg((x) => x.plannedPct ?? 0) ? 'danger' : 'success'} />
        <KpiTile label={c.k.late} value={fmt.num(late)} tone={late ? 'danger' : undefined} />
        {contracts && <KpiTile label={c.k.contract} value={showMoney(tc)} sub={others ? fill(c.otherCurrencies, { n: fmt.num(others) }) : undefined} />}
        {contracts && <KpiTile label={c.k.billed} value={showMoney(tb)} sub={tc.get(main) ? fmt.pct((tb.get(main) ?? 0) / tc.get(main)!) : undefined} />}
        {contracts && <KpiTile label={c.k.received} value={showMoney(tr)} sub={tb.get(main) ? fmt.pct((tr.get(main) ?? 0) / tb.get(main)!) : undefined} />}
        {anyCost && <KpiTile label={c.k.cost} value={`${fmt.compact(acSum)} ${main}`} />}
        <KpiTile label={c.k.risks} value={fmt.num(rows.reduce((n, x) => n + x.risks.high, 0))} tone={rows.some((x) => x.risks.high) ? 'danger' : undefined} />
      </div>
      {!contracts && <p className="text-xs text-fg-3">{c.contractsOff}</p>}
      <Panel flush title={c.title} meta={fmt.num(rows.length)}>
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[1180px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
              <th>{c.cols.project}</th><th className="w-44">{c.cols.progress}</th><th className="text-end">{c.cols.spi}</th><th className="text-end">{c.cols.cpi}</th><th>{c.cols.finish}</th><th>{c.cols.contractEnd}</th><th className="text-end">{c.cols.variance}</th>
              {contracts && <><th className="text-end">{c.cols.contract}</th><th className="text-end">{c.cols.billed}</th><th className="text-end">{c.cols.received}</th></>}
              {anyCost && <><th className="text-end">{c.cols.cost}</th><th className="text-end">{c.cols.eac}</th></>}<th>{c.cols.p80}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((x) => {
                const m = money.get(x.id);
                const lateBy = x.forecastFinish && x.endDate ? days(x.forecastFinish, x.endDate) : null;
                const cur = m ? [...m.contract.keys()][0] ?? main : main;
                return (
                  <tr key={x.id} data-project={x.code} className="hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5">
                    <td><button type="button" className="text-start hover:underline" onClick={() => navigate(`/p/${x.id}`)}><span dir="ltr" className="text-xs text-fg-3">{x.code}</span> {x.name}</button></td>
                    <td>{x.hasSchedule && x.actualPct !== null ? <div className="flex items-center gap-2"><ProgressBar value={x.actualPct} className="flex-1" label={`${x.code} ${fmt.pct(x.actualPct)}`} /><span className={cn('num text-xs', (x.actualPct ?? 0) + 1e-9 < (x.plannedPct ?? 0) && 'text-danger')} data-progress>{fmt.pct(x.actualPct)} / {fmt.pct(x.plannedPct ?? 0)}</span></div> : <span className="text-xs text-fg-3">{c.noSchedule}</span>}</td>
                    <td className={cn('num text-end text-xs', x.spi !== null && x.spi < 0.95 && 'text-danger')}>{x.spi === null ? '—' : fmt.qty(x.spi)}</td>
                    <td className={cn('num text-end text-xs', x.cpi !== null && x.cpi < 0.95 && 'text-danger')}>{x.cpi === null ? '—' : fmt.qty(x.cpi)}</td>
                    <td className="num text-xs">{fmt.date(x.forecastFinish ?? x.finish)}</td><td className="num text-xs">{fmt.date(x.endDate)}</td>
                    <td className={cn('num text-end text-xs', lateBy !== null && lateBy > 0 && 'font-medium text-danger')}>{lateBy === null ? '—' : lateBy > 0 ? fill(c.days, { n: fmt.num(lateBy) }) : '—'}</td>
                    {contracts && <>
                      <td className="num whitespace-nowrap text-end text-xs">{m?.contract.size ? fmt.money(m.contract.get(cur) ?? 0, cur) : '—'}</td>
                      <td className="num whitespace-nowrap text-end text-xs">{m?.billed.size ? fmt.money(m.billed.get(cur) ?? 0, cur) : '—'}</td>
                      <td className="num whitespace-nowrap text-end text-xs" data-received>{m ? fmt.money(m.received.get(cur) ?? 0, cur) : '—'}</td>
                    </>}
                    {anyCost && <><td className="num whitespace-nowrap text-end text-xs">{x.ac !== null && x.currency ? fmt.money(x.ac, x.currency) : '—'}</td><td className="num whitespace-nowrap text-end text-xs">{x.eac !== null && x.currency ? fmt.money(x.eac, x.currency) : '—'}</td></>}
                    <td className="num text-xs">{x.risks.p80Finish ? fmt.date(x.risks.p80Finish) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {contracts && <p className="px-4 py-2 text-2xs text-fg-3">{c.note}</p>}
      </Panel>
      {sched.length > 0 && (
        <Panel title={c.charts.progress}>
          <BarChart ariaLabel={c.charts.progress} data={sched.map((x) => ({ x: x.code, values: [x.plannedPct, x.actualPct] }))} series={[{ label: c.charts.planned, role: 'planned' }, { label: c.charts.actual, role: 'actual' }]} xLabel={(x) => x} yFormat={(v) => fmt.pct(v)} valueFormat={(v) => fmt.pct(v)} mode="overlap" legend onSelect={(x) => { const p = rows.find((y) => y.code === x); if (p) navigate(`/p/${p.id}`); }} />
        </Panel>
      )}
      {over.ms.length > 1 && (
        <Panel title={c.charts.over}>
          <div className="grid gap-4 lg:grid-cols-2" data-portfolio-over>
            <LineChart ariaLabel={c.charts.over} xs={over.ms.map((m) => `${m}-01`)} series={[{ label: c.charts.planned, values: over.planned, role: 'planned', dashed: true }, { label: c.charts.actual, values: over.actual, role: 'actual', area: true }]} xLabel={(x) => fmt.monthOf(x).label} yFormat={(v) => fmt.pct(v)} valueFormat={(v) => fmt.pct(v)} yMax={1} legend />
            {(contracts || anyCost) && <LineChart ariaLabel={fill(c.charts.money, { c: main })} xs={over.ms.map((m) => `${m}-01`)} series={[...(contracts ? [{ label: c.charts.billed, values: over.billed, role: 'actual' as const }] : []), ...(anyCost ? [{ label: c.charts.cost, values: over.cost, role: 'budget' as const }] : [])]} xLabel={(x) => fmt.monthOf(x).label} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.money(v, main)} legend />}
          </div>
        </Panel>
      )}
    </div>
  );
}
