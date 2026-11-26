import type { ReactNode } from 'react';
import { ChartColumn, Table2 } from 'lucide-react';
import { cn } from '../cn';
import { Segmented } from '../components/controls';

/* Table view of a chart (DESIGN.md §7, §10): every chart can be read as a table, at every width.
   On phones the table is often the better read; the chart and its table show the same values. */

export type ChartView = 'chart' | 'table';

export function ChartViewToggle({ value, onChange, labels }: { value: ChartView; onChange: (v: ChartView) => void; labels: { group: string; chart: string; table: string } }) {
  return (
    <Segmented
      ariaLabel={labels.group}
      value={value}
      onChange={onChange}
      options={[
        { value: 'chart', label: <span className="sr-only">{labels.chart}</span>, icon: <ChartColumn /> },
        { value: 'table', label: <span className="sr-only">{labels.table}</span>, icon: <Table2 /> },
      ]}
    />
  );
}

export function ChartTable({
  caption, head, rows, className,
}: {
  caption: string;
  /** first header = row label column, then one per series */
  head: string[];
  rows: Array<{ label: ReactNode; values: ReactNode[] }>;
  className?: string;
}) {
  return (
    <div className={cn('overflow-x-auto rounded-md border border-line', className)}>
      <table className="w-full border-separate border-spacing-0" style={{ fontSize: 'var(--fs-table)' }}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-xs text-fg-2">
            {head.map((h, i) => (
              <th key={i} scope="col" className={cn('h-8 border-b border-line bg-surface-2 px-3 font-medium', i === 0 ? 'sticky start-0 text-start' : 'text-end')}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="h-row">
              <th scope="row" className="sticky start-0 border-b border-line bg-surface px-3 text-start font-normal text-fg-2">{r.label}</th>
              {r.values.map((v, j) => <td key={j} className="num border-b border-line px-3 text-end text-fg">{v}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
