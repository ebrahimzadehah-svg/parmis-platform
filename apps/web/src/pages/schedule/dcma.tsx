/* DCMA 14-point table (PC-8; legacy dcmaView): shared by the live check in the schedule workspace and the monthly
   report. The figures come from @pax/domain dcma. */
import type { DcmaCheck } from '@pax/domain';
import { Badge, cn } from '@pax/ui';
import { fill, useT } from '@/lib/i18n';

export function DcmaTable({ checks, names, onPick, compact }: { checks: DcmaCheck[]; names: Map<string, { code: string; name: string }>; onPick?: (id: string) => void; compact?: boolean }) {
  const { t, fmt } = useT();
  const d = t.dcma;
  const value = (c: DcmaCheck) => {
    if (c.value === null) return c.key === 'cpli' || c.key === 'bei' ? (c.key === 'cpli' ? d.needBaseline : d.needDataDate) : c.key === 'invalidDates' || c.key === 'missed' ? d.needDataDate : '—';
    if (c.kind === 'ratio' || c.kind === 'info') return fmt.pct(c.value);
    if (c.kind === 'index') return fmt.qty(c.value);
    if (c.kind === 'test') return c.value ? d.holds : d.fails;
    return fmt.num(c.value);
  };
  const limit = (c: DcmaCheck) => (c.threshold === null ? d.info : c.kind === 'ratio' ? `≤ ${fmt.pct(c.threshold)}` : c.kind === 'index' ? `≥ ${fmt.qty(c.threshold)}` : c.kind === 'test' ? d.holds : fmt.num(0));
  return (
    <table className={cn('w-full text-sm', !compact && 'min-w-[720px]')}>
      <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{d.cols.check}</th><th className="text-end">{d.cols.value}</th><th className="text-end">{d.cols.threshold}</th><th>{d.cols.result}</th>{!compact && <th>{d.cols.activities}</th>}</tr></thead>
      <tbody className="divide-y divide-line">
        {checks.map((c) => (
          <tr key={c.key} className="[&>td]:px-3 [&>td]:py-1.5">
            <td>{d.checks[c.key]}</td>
            <td className="num whitespace-nowrap text-end text-xs">{value(c)}</td>
            <td className="num whitespace-nowrap text-end text-xs text-fg-2">{limit(c)}</td>
            <td>{c.pass === null ? <span className="text-fg-3">—</span> : <Badge tone={c.pass ? 'success' : 'danger'}>{c.pass ? d.pass : d.fail}</Badge>}</td>
            {!compact && <td className="text-xs">{c.activities.slice(0, 4).map((id, i) => { const a = names.get(id); return a ? <span key={id}>{i > 0 && '، '}{onPick ? <button type="button" className="text-accent-text hover:underline" onClick={() => onPick(id)}>{a.code}</button> : a.code}</span> : null; })}{c.activities.length > 4 && <span className="text-fg-3"> {fill(d.more, { n: fmt.num(c.activities.length - 4) })}</span>}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const dcmaScore = (checks: DcmaCheck[]) => ({ ok: checks.filter((c) => c.pass === true).length, n: checks.filter((c) => c.pass !== null).length });
