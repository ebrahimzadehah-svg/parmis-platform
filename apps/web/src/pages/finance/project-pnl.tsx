/* Profit and loss per project, step F-7a (ADR-075): in a range of dates, the company's income, expense and result, a
   chart of each project's income against its expense (through the shared chart layer), and the table of projects with
   their margin and the accounts behind them; the row without a project closes the sum to the company's result. */
import { Fragment, useState } from 'react';
import { BriefcaseBusiness } from 'lucide-react';
import { BarChart, EmptyState, KpiTile, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Loaded } from '../common';

interface Report { from: string; to: string; book: { currency: string; decimals: number }; total: { income: string; expense: string; result: string }; rows: { project: string | null; name: string | null; income: string; expense: string; result: string; margin: number | null; accounts: { account: string; name: string | null; income: string; expense: string }[] }[] }
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);
const yearAgo = () => new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);

export function ProjectPnlView({ e }: { e: { id: string } }) {
  const { t, fmt } = useT();
  const P = t.projectPnl;
  const [from, setFrom] = useState(yearAgo());
  const [to, setTo] = useState(today());
  const [open, setOpen] = useState<string | null>(null);
  const r = useResource((signal) => api<Report>('GET', `/finance/entities/${e.id}/project-pnl?from=${from}&to=${to}`, { signal }), [e.id, from, to], ['finance']);
  const n = (v: string) => fmt.num(Number(v));
  const label = (x: { project: string | null; name: string | null }) => (x.project ? `${x.project}${x.name ? ` · ${x.name}` : ''}` : P.noProject);
  return (
    <Panel flush title={P.title} icon={<BriefcaseBusiness className="size-4" />} actions={<div className="flex items-center gap-2 text-xs">
      <label className="flex items-center gap-1">{P.from}<input type="date" aria-label={P.from} className={field} value={from} onChange={(x) => x.target.value && setFrom(x.target.value)} dir="ltr" /></label>
      <label className="flex items-center gap-1">{P.to}<input type="date" aria-label={P.to} className={field} value={to} onChange={(x) => x.target.value && setTo(x.target.value)} dir="ltr" /></label>
    </div>}>
      <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{P.hint}</p>
      <Loaded r={r}>{(d) => d.rows.length === 0 ? <EmptyState title={P.none} /> : (<>
        <div className="grid gap-3 p-4 sm:grid-cols-3" data-pnl-totals>
          <KpiTile label={P.income} value={<span data-total="income">{n(d.total.income)}</span>} />
          <KpiTile label={P.expense} value={<span data-total="expense">{n(d.total.expense)}</span>} />
          <KpiTile label={P.result} tone={Number(d.total.result) >= 0 ? 'success' : 'danger'} value={<span data-total="result">{n(d.total.result)}</span>} />
        </div>
        <div className="px-4 pb-3">
          <BarChart data={d.rows.map((x) => ({ x: x.project ?? '—', values: [Number(x.income), Number(x.expense)] }))} series={[{ label: P.income, role: 'actual' }, { label: P.expense, role: 'budget' }]} height={220}
            xLabel={(x) => (x === '—' ? P.noProject : x)} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.num(v)} ariaLabel={P.chart} legend />
        </div>
        <table className="w-full text-sm" data-pnl>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{P.project}</th><th>{P.income}</th><th>{P.expense}</th><th>{P.result}</th><th>{P.margin}</th></tr></thead>
          <tbody className="divide-y divide-line">{d.rows.map((x) => { const k = x.project ?? '—'; return (<Fragment key={k}>
            <tr className="cursor-pointer [&>td]:px-3 [&>td]:py-1.5 hover:bg-surface-2/60" onClick={() => setOpen(open === k ? null : k)} data-pnl-row={k}>
              <td className={x.project ? '' : 'text-fg-2'}>{label(x)}</td><td className="num">{n(x.income)}</td><td className="num">{n(x.expense)}</td>
              <td className={`num ${Number(x.result) < 0 ? 'text-danger' : ''}`} data-result>{n(x.result)}</td><td className="num" data-margin>{x.margin === null ? '—' : fill(P.pct, { n: fmt.qty(x.margin) })}</td>
            </tr>
            {open === k && <tr><td colSpan={5} className="bg-surface-2 px-3 py-2"><ul className="space-y-0.5 text-xs" data-pnl-accounts>{x.accounts.map((a) => <li key={a.account}><span className="num">{a.account}</span>{a.name ? `${fmt.sep}${a.name}` : ''}{fmt.sep}{Number(a.income) ? `${P.income} ${n(a.income)}` : `${P.expense} ${n(a.expense)}`}</li>)}</ul></td></tr>}
          </Fragment>); })}
            <tr className="bg-surface-2 font-medium [&>td]:px-3 [&>td]:py-1.5" data-pnl-total><td>{P.total}</td><td className="num">{n(d.total.income)}</td><td className="num">{n(d.total.expense)}</td><td className="num">{n(d.total.result)}</td><td /></tr>
          </tbody>
        </table>
      </>)}</Loaded>
    </Panel>
  );
}
