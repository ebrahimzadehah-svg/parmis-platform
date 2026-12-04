import { useId, type ReactNode } from 'react';
import { cn } from '../cn';
import { viz, type VizTokens } from './viz';

/* ---------------------------------------------------------------- relation (branch) diagram */

/* The owner's brief of 1405/09/14 (ADR-080): one tile on one side, thin grey branches with rounded elbows to the
   tiles it relates to. Dark rounded tiles with a soft gradient and a faint border in the colour of their kind. Used
   wherever a flow or a relation is shown: connections to outside systems, the route of a procedure or an approval,
   data moving between modules, the structure of a company. The root stands at the reader's start side (right in
   Persian), so the diagram reads in the reader's direction. */
export type FlowTone = 'indigo' | 'yellow' | 'teal' | 'green' | 'red' | 'neutral';
const TONE: Record<FlowTone, keyof VizTokens> = { indigo: 'primary700', yellow: 'warning', teal: 'secondary700', green: 'positive', red: 'critical', neutral: 'neutral500' };

export interface FlowNode { key: string; label: string; sub?: string; icon?: ReactNode; tone?: FlowTone; badge?: string; onSelect?: () => void }

export function FlowDiagram({ root, nodes, ariaLabel, dir = 'ltr', className }: {
  root: Omit<FlowNode, 'onSelect' | 'badge'>;
  nodes: FlowNode[];
  ariaLabel: string;
  /** the reader's direction: the root stands at the start side */
  dir?: 'ltr' | 'rtl';
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  /* a fixed drawing that scales to its box: 600 wide, rows of 104 */
  /* the names of the branches stand beside their tiles (LABEL wide), the root's name under it */
  const W = 600; const ROW = 92; const T = 60; const RT = 84; const LABEL = 190;
  const H = Math.max(RT + 60, nodes.length * ROW);
  const cy = H / 2;
  const rootX = 24; const rootR = rootX + RT;
  const nodeX = W - 8 - LABEL - T;
  const vx = rootR + (nodeX - rootR) * 0.55; const R = 18;
  const ny = (i: number) => (nodes.length === 1 ? cy : ROW / 2 + i * ((H - ROW) / Math.max(1, nodes.length - 1)));
  const flip = (x: number) => (dir === 'rtl' ? W - x : x);
  const path = (y: number) => {
    const dy = y - cy;
    if (Math.abs(dy) < 1) return `M${flip(rootR)},${cy}H${flip(nodeX)}`;
    const s = Math.sign(dy); const r = Math.min(R, Math.abs(dy) / 2);
    const a = flip(vx - r); const b = flip(vx); const c = flip(vx + r);
    return `M${flip(rootR)},${cy}H${a}Q${b},${cy} ${b},${cy + s * r}V${y - s * r}Q${b},${y} ${c},${y}H${flip(nodeX)}`;
  };
  const tile = (n: Omit<FlowNode, 'onSelect'>, x: number, y: number, size: number, onSelect?: () => void, key?: string, beside = false) => {
    const tone = viz(TONE[n.tone ?? 'neutral']);
    const left = dir === 'rtl' ? W - x - size : x;
    const style = { left: `${(left / W) * 100}%`, top: `${((y - size / 2) / H) * 100}%`, width: `${(size / W) * 100}%`, aspectRatio: '1 / 1' } as const;
    const body = (
      <>
        <span className="pax-flow-tile grid size-full place-items-center rounded-[22%] border text-fg [&>svg]:size-[38%]"
          style={{ borderColor: `color-mix(in oklab, ${tone} 38%, var(--line))`, background: 'linear-gradient(135deg, var(--surface-3), var(--surface))', boxShadow: `0 0 0 1px rgb(0 0 0 / 0.2), 0 10px 30px -18px ${tone}` }}>
          {n.icon}
        </span>
        <span className={cn('absolute block leading-tight', beside ? 'top-1/2 w-[316%] -translate-y-1/2 text-start' : 'inset-x-[-60%] top-full mt-2 text-center')}
          style={beside ? { insetInlineStart: 'calc(100% + 12px)' } : undefined}>
          <span className={cn('block text-[13px] font-[510] text-fg', beside ? 'truncate' : 'line-clamp-2')}>{n.label}</span>
          {n.sub && <span className="block truncate text-[12px] text-fg-3">{n.sub}</span>}
        </span>
        {n.badge && <span className="num absolute -end-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-semibold text-white" style={{ background: tone }}>{n.badge}</span>}
      </>
    );
    return onSelect
      ? <button key={key} type="button" onClick={onSelect} aria-label={n.sub ? `${n.label}, ${n.sub}` : n.label} className="pax-press absolute rounded-[22%] outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" style={style}>{body}</button>
      : <div key={key} className="absolute" style={style}>{body}</div>;
  };
  return (
    <figure role="group" aria-label={ariaLabel} className={cn('relative w-full select-none', className)} style={{ aspectRatio: `${W} / ${H + 36}` }} data-flow dir={dir}>
      <svg viewBox={`0 0 ${W} ${H + 36}`} className="absolute inset-0 size-full" aria-hidden>
        <defs>
          <linearGradient id={`fl-${uid}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor={viz('neutral700')} stopOpacity={dir === 'rtl' ? 0.18 : 0.32} />
            <stop offset="100%" stopColor={viz('neutral700')} stopOpacity={dir === 'rtl' ? 0.32 : 0.18} />
          </linearGradient>
        </defs>
        {nodes.map((n, i) => <path key={n.key} d={path(ny(i))} fill="none" stroke={`url(#fl-${uid})`} strokeWidth={1} vectorEffect="non-scaling-stroke" className="pax-flow-line" />)}
      </svg>
      <div className="absolute inset-0" style={{ bottom: `${(36 / (H + 36)) * 100}%` }}>
        <div className="relative size-full">
          {tile(root, rootX, cy, RT, undefined, 'root')}
          {nodes.map((n, i) => tile(n, nodeX, ny(i), T, n.onSelect, n.key, true))}
        </div>
      </div>
      <figcaption className="sr-only">{ariaLabel}: {nodes.map((n) => n.label).join(dir === 'rtl' ? '، ' : ', ')}</figcaption>
    </figure>
  );
}
