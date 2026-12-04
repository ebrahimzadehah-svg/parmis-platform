import { useId, type CSSProperties, type ReactNode } from 'react';
import { cn } from '../cn';
import { viz, type VizTokens } from './viz';

/* ---------------------------------------------------------------- relation (branch) diagram */

/* The owner's brief of 1405/09/14 (ADR-081): one tile on one side, branches to the tiles it relates to. The beauty is
   in the details the owner pointed at:
   - every branch leaves the root on one line and splits at one fork point; the middle branch runs straight on;
   - each turn is a wide, even arc (a quarter circle of a radius in proportion to the drop), never a tight bracket;
     between two arcs the branch runs straight down, then straight on into its tile;
   - each tile is lit from the side the branch enters: its surface and its border are brighter there, in the colour
     of its kind, and fade toward the dark far side; the root is lit on the side the branches leave;
   - the icons are metallic: light at the top, darker at the bottom.
   Lines are 1px in user space (a straight line has no height, so its colour never depends on its own box: that is
   why a gradient in the box of the line lost the middle branch). The root stands at the reader's start side. */
export type FlowTone = 'indigo' | 'yellow' | 'teal' | 'green' | 'red' | 'neutral';
const TONE: Record<FlowTone, keyof VizTokens> = { indigo: 'primary700', yellow: 'warning', teal: 'secondary700', green: 'positive', red: 'critical', neutral: 'neutral500' };

export interface FlowNode { key: string; label: string; sub?: string; icon?: ReactNode; tone?: FlowTone; badge?: string; onSelect?: () => void }

/** the branch from the root's edge (x0, cy) to a tile's edge (x1, y): straight on, an arc of radius r into the shared
 *  vertical trunk at x = trunk, along it, an arc back into the horizontal, straight on; drawn left to right (flip
 *  mirrors it). Every branch turns into the same trunk, each with its own arc (a short drop a smaller one), so
 *  branches never cross: an inner arc always stays inside an outer one. */
export function branchPath(x0: number, cy: number, trunk: number, x1: number, y: number, maxR: number, flip: (x: number) => number = (x) => x): string {
  const dy = y - cy;
  const f = (v: number) => flip(v).toFixed(1);
  if (Math.abs(dy) < 0.5) return `M${f(x0)},${cy.toFixed(1)}H${f(x1)}`;
  const s = Math.sign(dy);
  const r = Math.min(maxR, Math.abs(dy) / 2, x1 - trunk);
  const fx = trunk - r;
  const mirrored = flip(1) < flip(0);
  /* going right, a turn downward is clockwise (sweep 1); mirroring reverses every turn */
  const down = s > 0 ? 1 : 0;
  const s1 = mirrored ? 1 - down : down; const s2 = 1 - s1;
  return `M${f(x0)},${cy.toFixed(1)}H${f(fx)}A${r.toFixed(1)},${r.toFixed(1)} 0 0 ${s1} ${f(fx + r)},${(cy + s * r).toFixed(1)}`
    + `V${(y - s * r).toFixed(1)}A${r.toFixed(1)},${r.toFixed(1)} 0 0 ${s2} ${f(fx + 2 * r)},${y.toFixed(1)}H${f(x1)}`;
}

export function FlowDiagram({ root, nodes, ariaLabel, dir = 'ltr', className }: {
  root: Omit<FlowNode, 'onSelect' | 'badge'>;
  nodes: FlowNode[];
  ariaLabel: string;
  /** the reader's direction: the root stands at the start side */
  dir?: 'ltr' | 'rtl';
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const rtl = dir === 'rtl';
  /* a fixed drawing that scales to its box; the names of the branches stand beside their tiles (LABEL wide) */
  const W = 600; const T = 58; const RT = 78; const LABEL = 180; const ROW = Math.round(T * 1.5);
  const H = Math.max(RT + 56, nodes.length * ROW);
  const cy = H / 2;
  const rootX = 20; const rootR = rootX + RT;
  const nodeX = W - 8 - LABEL - T;
  const fx = rootR + (nodeX - rootR) * 0.4;
  const maxR = (nodeX - fx) * 0.42;
  const ny = (i: number) => (nodes.length === 1 ? cy : ROW / 2 + i * ((H - ROW) / Math.max(1, nodes.length - 1)));
  /* the trunk stands where the widest turn ends */
  const trunk = fx + Math.max(0, ...nodes.map((_, i) => Math.min(maxR, Math.abs(ny(i) - cy) / 2)));
  const flip = (x: number) => (rtl ? W - x : x);
  /* the side light comes from: where the branch enters a tile, where the branches leave the root */
  const enter = rtl ? 'to left' : 'to right';
  const leave = rtl ? 'to right' : 'to left';
  const tile = (n: Omit<FlowNode, 'onSelect'>, x: number, y: number, size: number, from: string, onSelect?: () => void, key?: string, beside = false) => {
    const tone = viz(TONE[n.tone ?? 'neutral']);
    const left = rtl ? W - x - size : x;
    const box: CSSProperties = { left: `${(left / W) * 100}%`, top: `${((y - size / 2) / H) * 100}%`, width: `${(size / W) * 100}%`, aspectRatio: '1 / 1' };
    /* the tile itself is neutral graphite, a little lighter on the entry side; only its rim catches the light behind */
    const face: CSSProperties = {
      border: '1px solid transparent',
      background: `linear-gradient(${from}, color-mix(in oklab, var(--surface-3) 80%, white 4%), var(--surface) 90%) padding-box,
        linear-gradient(${from}, color-mix(in oklab, ${tone} 55%, var(--line)), var(--line) 55%) border-box`,
      boxShadow: '0 0 0 1px rgb(0 0 0 / 0.25), 0 18px 40px -18px rgb(0 0 0 / 0.9)',
    };
    /* the light is behind the tile (a backlight): a soft glow of the tone on the entry side, spilling past its edge */
    const back: CSSProperties = {
      background: `radial-gradient(60% 75% at ${from === 'to right' ? '18%' : '82%'} 50%, color-mix(in oklab, ${tone} 55%, transparent), transparent 72%)`,
      filter: 'blur(14px)',
    };
    const body = (
      <>
        <span aria-hidden className="pointer-events-none absolute -inset-[22%] opacity-70" style={back} />
        <span className="pax-flow-tile relative grid size-full place-items-center rounded-[24%] [&>svg]:size-[40%]" style={face}>
          {n.icon}
        </span>
        <span className={cn('absolute block leading-tight', beside ? 'top-1/2 w-[310%] -translate-y-1/2 text-start' : 'inset-x-[-60%] top-full mt-2 text-center')}
          style={beside ? { insetInlineStart: 'calc(100% + 12px)' } : undefined}>
          <span className={cn('block text-[13px] font-[510] text-fg', beside ? 'truncate' : 'line-clamp-2')}>{n.label}</span>
          {n.sub && <span className="block truncate text-[12px] text-fg-3">{n.sub}</span>}
        </span>
        {n.badge && <span className="num absolute -end-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-semibold text-white ring-2 ring-[var(--surface)]" style={{ background: tone }}>{n.badge}</span>}
      </>
    );
    return onSelect
      ? <button key={key} type="button" onClick={onSelect} aria-label={n.sub ? `${n.label}, ${n.sub}` : n.label} className="pax-press absolute rounded-[24%] outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" style={box}>{body}</button>
      : <div key={key} className="absolute" style={box}>{body}</div>;
  };
  return (
    <figure role="group" aria-label={ariaLabel} className={cn('relative w-full select-none', className)} style={{ aspectRatio: `${W} / ${H + 36}` }} data-flow={uid} dir={dir}>
      {/* metallic icons: light at the top, darker at the bottom (24 is the icons' own drawing box) */}
      <style>{`[data-flow="${uid}"] .pax-flow-tile > svg { stroke: url(#fm-${uid}); }`}</style>
      <svg viewBox={`0 0 ${W} ${H + 36}`} className="absolute inset-0 size-full" aria-hidden>
        <defs>
          <linearGradient id={`fm-${uid}`} gradientUnits="userSpaceOnUse" x1="0" y1="3" x2="0" y2="21">
            <stop offset="0%" stopColor="var(--fg)" />
            <stop offset="100%" stopColor="var(--fg-2)" />
          </linearGradient>
          {/* the branches: a little brighter at the root, in user space so a straight branch keeps its colour */}
          <linearGradient id={`fl-${uid}`} gradientUnits="userSpaceOnUse" x1={flip(rootR)} y1="0" x2={flip(nodeX)} y2="0">
            <stop offset="0%" stopColor={viz('neutral700')} stopOpacity={0.34} />
            <stop offset="100%" stopColor={viz('neutral700')} stopOpacity={0.22} />
          </linearGradient>
        </defs>
        {nodes.map((n, i) => <path key={n.key} d={branchPath(rootR, cy, trunk, nodeX, ny(i), maxR, flip)} fill="none" stroke={`url(#fl-${uid})`} strokeWidth={1} vectorEffect="non-scaling-stroke" strokeLinecap="round" />)}
      </svg>
      <div className="absolute inset-x-0 top-0" style={{ height: `${(H / (H + 36)) * 100}%` }}>
        {tile(root, rootX, cy, RT, leave, undefined, 'root')}
        {nodes.map((n, i) => tile(n, nodeX, ny(i), T, enter, n.onSelect, n.key, true))}
      </div>
      <figcaption className="sr-only">{ariaLabel}: {nodes.map((n) => n.label).join(rtl ? '، ' : ', ')}</figcaption>
    </figure>
  );
}
