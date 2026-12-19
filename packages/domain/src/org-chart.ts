/* F-078: the organisation chart of a day, from the positions (each reporting to another, or to none) and the approved
   assignments in force that day. A position's seats are its headcount; its holders are the people assigned to it that
   day (an acting holder is shown but takes no seat, as the J-0 rules count it); the seats left are vacant. A position
   whose superior is not in the chart (another project, ended, or none) is a root. Pure. */
export interface ChartPosition { id: string; code: string; title: string; reportsToId: string | null; headcount: number; validFrom: string; validTo: string | null; projectId: string | null }
export interface ChartHolder { positionId: string; employeeId: string; name: string; kind: 'primary' | 'additional' | 'acting' | 'temporary'; validFrom: string; validTo: string | null; state: string }
export interface ChartNode { id: string; code: string; title: string; headcount: number; holders: { employeeId: string; name: string; kind: ChartHolder['kind'] }[]; vacant: number; children: ChartNode[]; depth: number }
export interface OrgChart { roots: ChartNode[]; totals: { positions: number; seats: number; filled: number; vacant: number } }

const inForce = (x: { validFrom: string; validTo: string | null }, on: string) => x.validFrom <= on && (x.validTo === null || x.validTo >= on);

/** would making `id` report to `parentId` close a loop? (its new superior is itself or one of its own subordinates) */
export function reportsToLoop(positions: readonly Pick<ChartPosition, 'id' | 'reportsToId'>[], id: string, parentId: string | null): boolean {
  if (parentId === null) return false;
  const up = new Map(positions.map((p) => [p.id, p.reportsToId]));
  let cur: string | null = parentId; const seen = new Set<string>();
  while (cur !== null) {
    if (cur === id) return true;
    if (seen.has(cur)) return true; /* an older loop: refuse rather than walk it forever */
    seen.add(cur); cur = up.get(cur) ?? null;
  }
  return false;
}

/** the chart of a day; with a project, only that project's positions (a superior of another project leaves a root) */
export function orgChart(positions: readonly ChartPosition[], holders: readonly ChartHolder[], on: string, projectId: string | null = null): OrgChart {
  const live = positions.filter((p) => inForce(p, on) && (projectId === null || p.projectId === projectId));
  const ids = new Set(live.map((p) => p.id));
  const byPos = new Map<string, ChartNode['holders']>();
  for (const h of holders) {
    if (h.state !== 'approved' || !inForce(h, on) || !ids.has(h.positionId)) continue;
    const list = byPos.get(h.positionId) ?? []; list.push({ employeeId: h.employeeId, name: h.name, kind: h.kind }); byPos.set(h.positionId, list);
  }
  const node = (p: ChartPosition): ChartNode => {
    const hs = (byPos.get(p.id) ?? []).sort((a, b) => (a.kind === 'acting' ? 1 : 0) - (b.kind === 'acting' ? 1 : 0) || a.name.localeCompare(b.name));
    return { id: p.id, code: p.code, title: p.title, headcount: p.headcount, holders: hs, vacant: Math.max(0, p.headcount - hs.filter((h) => h.kind !== 'acting').length), children: [], depth: 0 };
  };
  const nodes = new Map(live.map((p) => [p.id, node(p)]));
  const roots: ChartNode[] = [];
  /* a position in a loop (data written before the check) is shown once, as a root */
  const placed = new Set<string>();
  const order = [...live].sort((a, b) => a.code.localeCompare(b.code));
  for (const p of order) {
    const parent = p.reportsToId && ids.has(p.reportsToId) && !reportsToLoop(live, p.id, p.reportsToId) ? nodes.get(p.reportsToId)! : null;
    if (parent) parent.children.push(nodes.get(p.id)!); else roots.push(nodes.get(p.id)!);
    placed.add(p.id);
  }
  const depth = (n: ChartNode, d: number) => { n.depth = d; for (const c of n.children) depth(c, d + 1); };
  for (const r of roots) depth(r, 0);
  const all = [...nodes.values()];
  const filled = all.reduce((s, n) => s + Math.min(n.headcount, n.holders.filter((h) => h.kind !== 'acting').length), 0);
  const seats = all.reduce((s, n) => s + n.headcount, 0);
  return { roots, totals: { positions: all.length, seats, filled, vacant: seats - filled } };
}
