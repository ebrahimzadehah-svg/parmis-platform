import type { CSSProperties, ReactNode } from 'react';
import { cn } from '../cn';
import { branchPath, type FlowTone } from './flow';
import { viz, type VizTokens } from './viz';

/* ---------------------------------------------------------------- hierarchy (organisation) tree */

/* F-078: a tree of several levels in the hand of the relation diagram (FlowDiagram): each parent's branches leave it on
   one line and turn into one trunk with wide, even arcs, straight on into the child's card. The root stands at the
   reader's start side and the levels follow in reading order, so a deep chart grows sideways and scrolls in its own box
   on a phone instead of shrinking. Cards are graphite with a faint rim of their kind on the edge the branch enters. */
const TONE: Record<FlowTone, keyof VizTokens> = { indigo: 'primary700', yellow: 'warning', teal: 'secondary700', green: 'positive', red: 'critical', neutral: 'neutral500' };

export interface TreeNode { key: string; label: string; code?: string; sub?: string; tone?: FlowTone; badge?: string; icon?: ReactNode; children: TreeNode[]; onSelect?: () => void }
export interface TreeLayout { items: { node: TreeNode; x: number; y: number; depth: number }[]; edges: { from: string; to: string }[]; width: number; height: number }

/** a tidy layout: every leaf takes the next row, a parent stands at the middle of its first and last child */
export function layoutTree(roots: readonly TreeNode[], o: { cardW: number; cardH: number; colGap: number; rowGap: number }): TreeLayout {
  const items: TreeLayout['items'] = []; const edges: TreeLayout['edges'] = [];
  let row = 0; let maxDepth = 0;
  const place = (n: TreeNode, depth: number): number => {
    maxDepth = Math.max(maxDepth, depth);
    const x = depth * (o.cardW + o.colGap);
    let cy: number;
    if (!n.children.length) { cy = row * (o.cardH + o.rowGap) + o.cardH / 2; row++; }
    else {
      const ys = n.children.map((c) => { edges.push({ from: n.key, to: c.key }); return place(c, depth + 1); });
      cy = (ys[0]! + ys[ys.length - 1]!) / 2;
    }
    items.push({ node: n, x, y: cy, depth });
    return cy;
  };
  for (const r of roots) place(r, 0);
  return { items, edges, width: (maxDepth + 1) * o.cardW + maxDepth * o.colGap, height: Math.max(0, row * (o.cardH + o.rowGap) - o.rowGap) };
}

export function OrgTree({ roots, ariaLabel, dir = 'ltr', className, empty }: { roots: TreeNode[]; ariaLabel: string; dir?: 'ltr' | 'rtl'; className?: string; empty?: ReactNode }) {
  const CW = 200; const CH = 64; const COL = 48; const ROW = 12; const PAD = 4;
  const L = layoutTree(roots, { cardW: CW, cardH: CH, colGap: COL, rowGap: ROW });
  if (!L.items.length) return <>{empty ?? null}</>;
  const rtl = dir === 'rtl';
  const W = L.width + PAD * 2; const H = L.height + PAD * 2;
  const flip = (x: number) => (rtl ? W - x : x);
  const at = new Map(L.items.map((i) => [i.node.key, i]));
  const enter = rtl ? 'to left' : 'to right';
  const list = (ns: TreeNode[]): ReactNode => <ul>{ns.map((n) => <li key={n.key}>{[n.code, n.label, n.sub, n.badge].filter(Boolean).join(' · ')}{n.children.length > 0 && list(n.children)}</li>)}</ul>;
  return (
    <figure role="group" aria-label={ariaLabel} className={cn('w-full overflow-x-auto scroll-thin', className)} dir={dir} data-org-tree>
      <div className="relative" style={{ width: W, height: H, minWidth: W }}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="absolute inset-0" aria-hidden>
          {L.edges.map((e) => {
            const a = at.get(e.from)!; const b = at.get(e.to)!;
            const x0 = PAD + a.x + CW; const x1 = PAD + b.x;
            const trunk = x0 + COL / 2;
            return <path key={`${e.from}>${e.to}`} d={branchPath(x0, PAD + a.y, trunk, x1, PAD + b.y, 12, flip)} fill="none" stroke={viz('neutral700')} strokeOpacity={0.3} strokeWidth={1} strokeLinecap="round" />;
          })}
        </svg>
        {L.items.map(({ node: n, x, y }) => {
          const tone = viz(TONE[n.tone ?? 'neutral']);
          const left = rtl ? W - PAD - x - CW : PAD + x;
          const box: CSSProperties = { left, top: PAD + y - CH / 2, width: CW, height: CH };
          const face: CSSProperties = {
            border: '1px solid transparent',
            background: `linear-gradient(${rtl ? '225deg' : '135deg'}, color-mix(in oklab, var(--surface-3) 85%, white 3%), var(--surface) 70%) padding-box,
              linear-gradient(${enter}, color-mix(in oklab, ${tone} 34%, var(--line)), var(--line) 22%) border-box`,
            boxShadow: '0 0 0 1px rgb(0 0 0 / 0.12), 0 10px 26px -16px rgb(0 0 0 / 0.6)',
          };
          const body = (
            <span className="flex size-full items-center gap-2.5 rounded-xl px-3 text-start" style={face}>
              {n.icon && <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-fg-2 [&>svg]:size-4">{n.icon}</span>}
              <span className="min-w-0 flex-1 leading-tight">
                {n.code && <span className="num block truncate text-[11px] text-fg-3" dir="ltr">{n.code}</span>}
                <span className="block truncate text-[13px] font-[560] text-fg">{n.label}</span>
                {n.sub && <span className="block truncate text-[12px] text-fg-2">{n.sub}</span>}
              </span>
              {n.badge && <span className="num grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[11px] font-semibold text-white" style={{ background: tone }}>{n.badge}</span>}
            </span>
          );
          return n.onSelect
            ? <button key={n.key} type="button" onClick={n.onSelect} className="pax-press absolute rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" style={box} data-tree-node={n.key} aria-label={[n.code, n.label, n.sub].filter(Boolean).join(', ')}>{body}</button>
            : <div key={n.key} className="absolute" style={box} data-tree-node={n.key}>{body}</div>;
        })}
      </div>
      <figcaption className="sr-only">{ariaLabel}{list(roots)}</figcaption>
    </figure>
  );
}
