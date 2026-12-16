/* Work fronts WF-4a (docs/research/rnd/WORK-FRONTS-WF4.md §1-3, §7.1, §7.5; E16-E18, E23, E24): the weld list of a
   project and who may weld. A weld is a tag of a work measured by tag; its diameter-inches are computed, never typed;
   an import is checked row by row and kept as a revision whose changes to a weld already welded turn it red; a weld is
   recorded only with a welder qualified, on that day, for its process, material group and size, whose continuity has
   not lapsed. The continuity months and the classes are project data passed in. Pure rules, no I/O. */

export const WELD_TYPES = ['BW', 'SW', 'FW', 'BR'] as const;
export type WeldType = (typeof WELD_TYPES)[number];

export interface WeldRow { row: number; tag: string; line: string; spool?: string | null; type: string; size: number; schedule?: string | null; material: string; field?: boolean; pwht?: boolean }
export interface WeldListIssue { row: number; tag: string; field: string; code: string; level: 'error' | 'warning' }

/** §2: errors refuse the import (a tag twice, a size not positive, an unknown type, a line not of the project); an
    unknown spool is a warning */
export function checkWeldList(rows: readonly WeldRow[], known: { lines: ReadonlySet<string>; spools: ReadonlySet<string> }): WeldListIssue[] {
  const out: WeldListIssue[] = [];
  const seen = new Map<string, number>();
  for (const r of rows) {
    const tag = r.tag.trim();
    const e = (field: string, code: string, level: 'error' | 'warning') => out.push({ row: r.row, tag, field, code, level });
    if (!tag) { e('tag', 'required', 'error'); continue; }
    if (seen.has(tag)) e('tag', `duplicate:${seen.get(tag)}`, 'error'); else seen.set(tag, r.row);
    if (!(WELD_TYPES as readonly string[]).includes(r.type)) e('type', 'unknown-type', 'error');
    if (!(r.size > 0)) e('size', 'not-positive', 'error');
    if (!known.lines.has(r.line)) e('line', 'unknown-line', 'error');
    if (!r.material.trim()) e('material', 'required', 'error');
    if (r.spool && !known.spools.has(r.spool)) e('spool', 'unknown-spool', 'warning');
  }
  return out;
}

/** §2, E23: what a revision changed; a weld already welded whose size or material changed is red */
export function diffWelds(before: readonly { tag: string; size: number; material: string; welded: boolean }[], after: readonly WeldRow[]) {
  const b = new Map(before.map((x) => [x.tag, x]));
  const a = new Map(after.map((x) => [x.tag.trim(), x]));
  const added = [...a.keys()].filter((t) => !b.has(t));
  const removed = before.filter((x) => !a.has(x.tag)).map((x) => ({ tag: x.tag, welded: x.welded }));
  const changed = after.flatMap((r) => {
    const o = b.get(r.tag.trim());
    if (!o || (o.size === r.size && o.material === r.material)) return [];
    return [{ tag: r.tag.trim(), red: o.welded }];
  });
  return { added, removed, changed };
}

/** §1, §7.5, E24: diameter-inches: Σ nominal size over the welds, and over those done */
export function diameterInches(welds: readonly { size: number; done: boolean }[]) {
  const total = welds.reduce((t, w) => t + w.size, 0);
  const done = welds.filter((w) => w.done).reduce((t, w) => t + w.size, 0);
  return { total, done, percent: total > 0 ? Math.round((done / total) * 10_000) / 100 : 0 };
}

/* ---------------------------------------------------------------- §3 the welder's qualification */
export interface WelderQual { process: string; material: string; sizeMin: number; sizeMax: number; testedOn: string; suspended?: boolean }
export interface WelderFacts { stamp: string; active: boolean; quals: readonly WelderQual[]; /* the last weld recorded per process (ISO day) */ lastWeld: Readonly<Record<string, string>> }
export type QualIssue = 'welder-unknown' | 'inactive' | 'process' | 'material' | 'size' | 'not-yet' | 'suspended' | 'continuity';

const addMonths = (d: string, m: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() + m); return x.toISOString().slice(0, 10); };

/** may this welder make this weld on this day with this process? The closest qualification decides the reason: none for
    the process, then for the material group, then for the size range; tested later than the day; suspended; or its
    continuity lapsed (no weld with the process, nor the test, within the months) */
export function qualCheck(w: WelderFacts | null, weld: { process: string; material: string; size: number; on: string }, continuityMonths = 6): QualIssue | null {
  if (!w) return 'welder-unknown';
  if (!w.active) return 'inactive';
  const byProc = w.quals.filter((q) => q.process === weld.process);
  if (!byProc.length) return 'process';
  const byMat = byProc.filter((q) => q.material === weld.material);
  if (!byMat.length) return 'material';
  const bySize = byMat.filter((q) => weld.size >= q.sizeMin && weld.size <= q.sizeMax);
  if (!bySize.length) return 'size';
  const tested = bySize.filter((q) => q.testedOn <= weld.on);
  if (!tested.length) return 'not-yet';
  const live = tested.filter((q) => !q.suspended);
  if (!live.length) return 'suspended';
  /* continuity: the later of the test and the last weld with this process, plus the months, must reach the day */
  const ok = live.some((q) => { const last = [q.testedOn, w.lastWeld[weld.process] ?? ''].sort().pop()!; return addMonths(last, continuityMonths) >= weld.on; });
  return ok ? null : 'continuity';
}
