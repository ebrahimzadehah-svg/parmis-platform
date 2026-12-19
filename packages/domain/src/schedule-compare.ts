/* Relationships of two schedule versions compared (F-005; legacy chg.js bl.cmp "relationship changes"): the links that
   one version has and the other has not, and those whose type or lag changed. Versions are lists of activities with
   their predecessors (a baseline keeps them since F-005; an older revision has none, which is said). Pure rules. */
export interface CompareActivity { id: string; code: string; preds?: { id: string; type: string; lagDays: number }[] | null }
export interface LinkRow { from: string; to: string; fromCode: string; toCode: string; type: string; lag: number }
export interface LinkChange extends LinkRow { before: { type: string; lag: number } }
export interface RelationshipDiff { added: LinkRow[]; removed: LinkRow[]; changed: LinkChange[]; known: boolean }

export function relationshipDiff(a: readonly CompareActivity[], b: readonly CompareActivity[]): RelationshipDiff {
  const known = a.some((x) => Array.isArray(x.preds)) && b.some((x) => Array.isArray(x.preds));
  if (!known) return { added: [], removed: [], changed: [], known: false };
  const codes = new Map<string, string>(); for (const x of [...a, ...b]) codes.set(x.id, x.code);
  const links = (v: readonly CompareActivity[]) => { const m = new Map<string, LinkRow>(); for (const x of v) for (const p of x.preds ?? []) m.set(`${p.id}>${x.id}`, { from: p.id, to: x.id, fromCode: codes.get(p.id) ?? '?', toCode: x.code, type: p.type, lag: p.lagDays }); return m; };
  const A = links(a), B = links(b);
  const added: LinkRow[] = [], removed: LinkRow[] = [], changed: LinkChange[] = [];
  for (const [k, l] of B) { const o = A.get(k); if (!o) added.push(l); else if (o.type !== l.type || o.lag !== l.lag) changed.push({ ...l, before: { type: o.type, lag: o.lag } }); }
  for (const [k, l] of A) if (!B.has(k)) removed.push(l);
  const order = (x: LinkRow, y: LinkRow) => x.toCode.localeCompare(y.toCode) || x.fromCode.localeCompare(y.fromCode);
  return { added: added.sort(order), removed: removed.sort(order), changed: changed.sort(order), known };
}
