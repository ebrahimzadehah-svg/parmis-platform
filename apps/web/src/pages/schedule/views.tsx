/* Two more ways to see the schedule (PHASE6_PLAN 6.1 step PC-9):
   - the network diagram (precedence boxes, like P6's Activity Network): one column per logical level, a box per activity
     with its dates, duration and float, the critical path in red, links as arrows; click a box to select it;
   - the printed Gantt (like MS Project's print): the visible rows with their dates and a bar per row on one time scale,
     the time scale and column titles repeated on every page, landscape, with the project, the data date and a legend.
   Both draw what the workspace already calculated; nothing is stored. */
import { useMemo } from 'react';
import type { ScheduledActivity } from '@pax/domain';
import { cn } from '@pax/ui';
import { fill, useT } from '@/lib/i18n';

interface NetRow { id: string; parentId: string | null; code: string; name: string; milestone: boolean; preds: { id: string; type: string; lag: number }[] }

const BW = 168; const BH = 74; const GX = 56; const GY = 18;

export function NetworkView({ rows, results, kids, sel, setSel, rtl }: { rows: NetRow[]; results: Map<string, ScheduledActivity>; kids: Map<string, string[]>; sel: string | null; setSel: (id: string) => void; rtl: boolean }) {
  const { t, fmt } = useT();
  const w = t.schedule.ws;
  /* leaves only; the column is the longest chain of predecessors before the activity */
  const layout = useMemo(() => {
    const leaves = rows.filter((r) => !kids.has(r.id));
    const ids = new Set(leaves.map((r) => r.id));
    const byId = new Map(leaves.map((r) => [r.id, r]));
    const level = new Map<string, number>();
    const visit = (id: string, stack: Set<string>): number => {
      if (level.has(id)) return level.get(id)!;
      if (stack.has(id)) return 0;
      stack.add(id);
      const r = byId.get(id)!;
      const l = Math.max(-1, ...r.preds.filter((p) => ids.has(p.id)).map((p) => visit(p.id, stack))) + 1;
      stack.delete(id); level.set(id, l); return l;
    };
    leaves.forEach((r) => visit(r.id, new Set()));
    /* within a column by early start, then code */
    const cols = new Map<number, NetRow[]>();
    for (const r of leaves) { const l = level.get(r.id)!; cols.set(l, [...(cols.get(l) ?? []), r]); }
    const pos = new Map<string, { x: number; y: number }>();
    let maxRows = 0;
    for (const [l, list] of cols) {
      list.sort((a, b) => (results.get(a.id)?.earlyStart ?? '').localeCompare(results.get(b.id)?.earlyStart ?? '') || a.code.localeCompare(b.code));
      list.forEach((r, i) => pos.set(r.id, { x: l * (BW + GX), y: i * (BH + GY) }));
      maxRows = Math.max(maxRows, list.length);
    }
    const W = (Math.max(0, ...cols.keys()) + 1) * (BW + GX); const H = maxRows * (BH + GY);
    const links = leaves.flatMap((r) => r.preds.filter((p) => ids.has(p.id)).map((p) => ({ from: p.id, to: r.id, type: p.type, lag: p.lag })));
    return { leaves, pos, W, H, links };
  }, [rows, kids, results]);
  const X = (x: number, wid = 0) => (rtl ? layout.W - x - wid : x);
  return (
    <div className="relative min-h-0 flex-1 overflow-auto bg-canvas p-4 scroll-thin" aria-label={w.network}>
      <svg width={layout.W} height={layout.H + 8} className="block" role="img" aria-label={w.network}>
        <defs><marker id="pax-net-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 z" fill="var(--fg-3)" /></marker>
          <marker id="pax-net-arrow-c" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 z" fill="var(--danger)" /></marker></defs>
        {layout.links.map((k) => {
          const a = layout.pos.get(k.from)!; const b = layout.pos.get(k.to)!;
          const crit = Boolean(results.get(k.from)?.critical && results.get(k.to)?.critical);
          const x1 = rtl ? X(a.x, BW) : a.x + BW; const y1 = a.y + BH / 2; const x2 = rtl ? X(b.x, BW) + BW : b.x; const y2 = b.y + BH / 2; const mx = (x1 + x2) / 2;
          return <path key={`${k.from}-${k.to}`} d={`M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`} fill="none" stroke={crit ? 'var(--danger)' : 'var(--fg-3)'} strokeWidth={crit ? 1.6 : 1} markerEnd={`url(#${crit ? 'pax-net-arrow-c' : 'pax-net-arrow'})`}><title>{`${k.type}${k.lag ? ` ${k.lag > 0 ? '+' : ''}${k.lag}` : ''}`}</title></path>;
        })}
        {layout.leaves.map((r) => {
          const p = layout.pos.get(r.id)!; const res = results.get(r.id); const crit = Boolean(res?.critical);
          return (
            <g key={r.id} transform={`translate(${X(p.x, BW)} ${p.y})`} onClick={() => setSel(r.id)} className="cursor-pointer">
              <rect width={BW} height={BH} rx={r.milestone ? 18 : 6} fill="var(--surface)" stroke={sel === r.id ? 'var(--accent)' : crit ? 'var(--danger)' : 'var(--line-strong)'} strokeWidth={sel === r.id || crit ? 2 : 1} />
              <text x={BW / 2} y={15} textAnchor="middle" fontSize="10" fill="var(--fg-2)" direction="ltr">{r.code}{res && !res.summary ? ` · ${r.milestone ? '◆' : `${fmt.num(res.durationDays)} ${t.report.days}`}` : ''}</text>
              <text x={BW / 2} y={32} textAnchor="middle" fontSize="11.5" fontWeight={600} fill={crit ? 'var(--danger)' : 'var(--fg)'}>{r.name.length > 24 ? `${r.name.slice(0, 23)}…` : r.name}<title>{r.name}</title></text>
              <line x1={8} x2={BW - 8} y1={42} y2={42} stroke="var(--line)" />
              <text x={10} y={58} fontSize="10" fill="var(--fg-2)">{res ? fmt.date(res.earlyStart) : ''}</text>
              <text x={BW - 10} y={58} textAnchor="end" fontSize="10" fill="var(--fg-2)">{res ? fmt.date(res.earlyFinish) : ''}</text>
              <text x={BW / 2} y={69} textAnchor="middle" fontSize="9.5" fill={crit ? 'var(--danger)' : 'var(--fg-3)'}>{res && res.totalFloat !== null ? fill(w.floatShort, { n: fmt.num(res.totalFloat) }) : ''}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ---------------------------------------------------------------- print */

export interface PrintCol { key: string; title: string; value: (id: string) => string; num?: boolean }
export function PrintSheet({ title, sub, rows, kids, level, results, cols, dataDate, legend }: {
  title: string; sub: string; rows: { id: string; code: string; name: string; milestone: boolean }[]; kids: Map<string, string[]>; level: Map<string, number>;
  results: Map<string, ScheduledActivity>; cols: PrintCol[]; dataDate: string | null; legend: { critical: string; normal: string; summary: string; dataDate: string };
}) {
  const { fmt } = useT();
  const DAY = 86_400_000;
  const dn = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);
  const all = rows.map((r) => results.get(r.id)).filter(Boolean) as ScheduledActivity[];
  if (!all.length) return null;
  const lo = Math.min(...all.map((r) => dn(r.earlyStart))) - 2; const hi = Math.max(...all.map((r) => dn(r.forecastFinish > r.earlyFinish ? r.forecastFinish : r.earlyFinish))) + 2;
  const GW = 420; const k = GW / Math.max(1, hi - lo);
  /* month ticks of the reader's calendar */
  const ticks: { x: number; label: string }[] = []; let last = '';
  for (let d = lo; d <= hi; d++) { const mo = fmt.monthOf(new Date(d * DAY).toISOString().slice(0, 10)); if (mo.key !== last) { ticks.push({ x: (d - lo) * k, label: mo.label }); last = mo.key; } }
  const dd = dataDate ? (dn(dataDate) - lo) * k : null;
  return (
    <div id="pax-print" className="hidden print:block">
      <style>{'@media print { @page { size: A4 landscape; margin: 10mm; } body * { visibility: hidden !important; } #pax-print, #pax-print * { visibility: visible !important; } #pax-print { position: absolute; inset: 0; } #pax-print thead { display: table-header-group; } #pax-print tr { break-inside: avoid; } }'}</style>
      <div className="mb-2 flex items-end justify-between border-b-2 border-black pb-1 text-black"><div><div className="text-base font-bold">{title}</div><div className="text-[10px]">{sub}</div></div>
        <div className="flex gap-3 text-[9px]"><span><span className="me-1 inline-block h-2 w-4 bg-[var(--viz-critical)]" />{legend.critical}</span><span><span className="me-1 inline-block h-2 w-4 bg-[var(--viz-primary-700)]" />{legend.normal}</span><span><span className="me-1 inline-block h-1 w-4 bg-black" />{legend.summary}</span>{dataDate && <span><span className="me-1 inline-block h-3 w-px bg-[var(--viz-warning)]" />{legend.dataDate}</span>}</div></div>
      <table className="w-full border-collapse text-[9px] text-black">
        <thead><tr className="border-b border-black">{cols.map((c) => <th key={c.key} className={cn('px-1 py-0.5 text-start font-semibold', c.num && 'text-end')}>{c.title}</th>)}
          <th className="p-0" style={{ width: GW }}><svg width={GW} height={14}>{ticks.map((x) => <g key={x.x}><line x1={x.x} x2={x.x} y1={0} y2={14} stroke="#999" /><text x={x.x + 2} y={10} fontSize="8">{x.label}</text></g>)}</svg></th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const res = results.get(r.id); const sum = kids.has(r.id);
            const s = res ? (dn(res.earlyStart) - lo) * k : 0; const f = res ? (dn(res.earlyFinish) - lo + 1) * k : 0;
            return (
              <tr key={r.id} className="border-b border-[#ddd]">
                {cols.map((c, i) => <td key={c.key} className={cn('px-1 py-[1px] align-middle', c.num && 'text-end', sum && 'font-semibold')} style={i === 1 ? { paddingInlineStart: (level.get(r.id) ?? 0) * 8 + 4 } : undefined}>{c.value(r.id)}</td>)}
                <td className="p-0"><svg width={GW} height={12}>
                  {ticks.map((x) => <line key={x.x} x1={x.x} x2={x.x} y1={0} y2={12} stroke="#eee" />)}
                  {res && (r.milestone ? <path d={`M${s} 2 L${s + 4} 6 L${s} 10 L${s - 4} 6 z`} fill="#000" />
                    : sum ? <rect x={s} y={4} width={Math.max(1, f - s)} height={3} fill="#000" />
                    : <><rect x={s} y={2} width={Math.max(1, f - s)} height={8} rx={1} fill={res.critical ? 'var(--viz-critical)' : 'var(--viz-primary-700)'} />{res.actualPct > 0 && <rect x={s} y={5} width={Math.max(1, (f - s) * Math.min(1, res.actualPct))} height={2} fill="#000" opacity={0.6} />}</>)}
                  {dd !== null && <line x1={dd} x2={dd} y1={0} y2={12} stroke="var(--viz-warning)" />}
                </svg></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
