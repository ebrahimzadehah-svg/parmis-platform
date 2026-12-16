/* Work fronts WF-3, the cable schedule and the cutting plan (docs/research/rnd/WORK-FRONTS.md §6, §8, §9.2-9.4): cut
   length, the checks of an imported schedule and of its new revision, the cutting plan on drums, the checks of a cut
   recorded on site, and the shortage of a size against the free stock. The defaults (slack 3%, 1.5 m a tail, 30 m the
   shortest usable remnant, no joints) are project data passed in, never constants of the code. Pure rules: no I/O. */

export interface CutRules { slack: number; tailFrom: number; tailTo: number; minRemnant: number; /* AUD-RD #16: lost at the saw per cut (m) */ trim?: number }
export const DEFAULT_CUT_RULES: CutRules = { slack: 0.03, tailFrom: 1.5, tailTo: 1.5, minRemnant: 30 };

/* §6.3: cut length = ⌈ design × (1 + slack) + tail at the origin + tail at the destination ⌉ (whole metres) */
export const cutLength = (design: number, r: CutRules = DEFAULT_CUT_RULES) => Math.ceil(design * (1 + r.slack) + r.tailFrom + r.tailTo - 1e-9);
/* the least length that can still be terminated at both ends (§9.4: shorter is blocked) */
export const minUsable = (design: number, r: CutRules = DEFAULT_CUT_RULES) => design + r.tailFrom + r.tailTo;

/* ---------------------------------------------------------------- §6.1 the schedule and its revisions */
export interface ScheduleRow { row: number; tag: string; from?: string | null; to?: string | null; size: string; route?: string | null; design: number }
export interface CableScheduleIssue { row: number; tag: string; field: string; code: string; level: 'error' | 'warning' }
export function checkSchedule(rows: readonly ScheduleRow[], known: { equipment: ReadonlySet<string>; sizes: ReadonlySet<string>; routes: ReadonlySet<string>; longestDrum: (size: string) => number }): CableScheduleIssue[] {
  const out: CableScheduleIssue[] = [];
  const seen = new Map<string, number>();
  for (const r of rows) {
    const tag = r.tag.trim();
    const e = (field: string, code: string, level: 'error' | 'warning') => out.push({ row: r.row, tag, field, code, level });
    if (!tag) { e('tag', 'required', 'error'); continue; }
    if (seen.has(tag)) e('tag', `duplicate:${seen.get(tag)}`, 'error'); else seen.set(tag, r.row);
    for (const [f, v] of [['from', r.from], ['to', r.to]] as const) if (v && !known.equipment.has(v)) e(f, 'unknown-equipment', 'warning');
    if (!known.sizes.has(r.size)) e('size', 'not-in-catalogue', 'error');
    if (!(r.design > 0)) e('design', 'not-positive', 'error');
    else if (known.sizes.has(r.size) && r.design > known.longestDrum(r.size)) e('design', 'longer-than-drum', 'warning');
    if (r.route && !r.route.split(/[,;\s]+/).filter(Boolean).every((x) => known.routes.has(x))) e('route', 'unknown-route', 'warning');
  }
  return out;
}

/* §6.1 / E12: what a new revision changes; a cable already cut whose new cut length passes the length cut is red */
export interface CutState { tag: string; cut: number | null }
export function diffSchedule(before: readonly ScheduleRow[], after: readonly ScheduleRow[], cuts: readonly CutState[], r: CutRules = DEFAULT_CUT_RULES) {
  const a = new Map(before.map((x) => [x.tag, x])); const b = new Map(after.map((x) => [x.tag, x]));
  const cut = new Map(cuts.filter((c) => c.cut !== null).map((c) => [c.tag, c.cut!]));
  const changed = [...b.values()].filter((x) => a.has(x.tag) && (a.get(x.tag)!.design !== x.design || a.get(x.tag)!.size !== x.size)).map((x) => {
    const was = a.get(x.tag)!;
    const done = cut.get(x.tag) ?? null;
    return { tag: x.tag, design: [was.design, x.design] as const, size: [was.size, x.size] as const, cut: done,
      red: done !== null && (x.size !== was.size || done < minUsable(x.design, r)) };
  });
  return {
    added: [...b.keys()].filter((t) => !a.has(t)).sort(),
    removed: [...a.keys()].filter((t) => !b.has(t)).sort().map((t) => ({ tag: t, cut: cut.get(t) ?? null })),
    changed: changed.sort((x, y) => x.tag.localeCompare(y.tag)),
  };
}

/* ---------------------------------------------------------------- §6.4 the cutting plan */
export interface PlanCable { tag: string; size: string; cut: number }
/* opened: a drum already started (a remnant): it is used first, so fewer new drums are opened */
export interface PlanDrum { id: string; size: string; left: number; opened: boolean }
export interface DrumPlan { drumId: string; tags: string[]; used: number; left: number; waste: boolean }
export interface CuttingPlan { drums: DrumPlan[]; unplaced: string[]; opened: number; waste: number }

type Assign = Map<string, string>; // tag → drum id
function score(cables: readonly PlanCable[], drums: readonly PlanDrum[], as: Assign, minRemnant: number) {
  const used = new Map<string, number>();
  for (const c of cables) { const d = as.get(c.tag); if (d) used.set(d, (used.get(d) ?? 0) + c.cut); }
  let unplaced = 0; let opened = 0; let waste = 0; let sq = 0;
  for (const c of cables) if (!as.get(c.tag)) unplaced++;
  for (const d of drums) {
    const u = used.get(d.id) ?? 0;
    if (!u) continue;
    if (!d.opened) opened++;
    const left = d.left - u;
    if (left > 0 && left < minRemnant) waste += left;
    sq += left * left;
  }
  /* objectives in order (§6.4): all placed, fewest new drums, least waste, long usable remnants */
  return [unplaced, opened, waste, -sq] as const;
}
const better = (a: readonly number[], b: readonly number[]) => { for (let i = 0; i < a.length; i++) { if (a[i]! < b[i]! - 1e-9) return true; if (a[i]! > b[i]! + 1e-9) return false; } return false; };

export function planCutting(cables0: readonly PlanCable[], drums: readonly PlanDrum[], minRemnant = DEFAULT_CUT_RULES.minRemnant, /* AUD-RD #16: the length each cut loses at the saw (project data, default none) */ trim = 0): CuttingPlan {
  const cables = trim > 0 ? cables0.map((c) => ({ ...c, cut: c.cut + trim })) : cables0;
  const as: Assign = new Map();
  for (const size of [...new Set(cables.map((c) => c.size))].sort()) {
    const cs = cables.filter((c) => c.size === size).sort((a, b) => b.cut - a.cut || a.tag.localeCompare(b.tag));
    const ds = drums.filter((d) => d.size === size).sort((a, b) => a.id.localeCompare(b.id));
    const left = new Map(ds.map((d) => [d.id, d.left]));
    /* best fit decreasing: the tightest opened drum where it fits, else the tightest new one */
    for (const c of cs) {
      const fit = (open: boolean) => ds.filter((d) => d.opened === open && left.get(d.id)! >= c.cut).sort((a, b) => left.get(a.id)! - left.get(b.id)! || a.id.localeCompare(b.id))[0];
      const usedNew = ds.filter((d) => !d.opened && left.get(d.id)! < d.left);
      const d = fit(true) ?? usedNew.filter((x) => left.get(x.id)! >= c.cut).sort((a, b) => left.get(a.id)! - left.get(b.id)! || a.id.localeCompare(b.id))[0] ?? fit(false);
      if (d) { as.set(c.tag, d.id); left.set(d.id, left.get(d.id)! - c.cut); }
    }
    /* improvement: move one cable or swap two, while the objectives get better (bounded, deterministic order) */
    const fits = (m: Assign) => ds.every((d) => cs.filter((c) => m.get(c.tag) === d.id).reduce((t, c) => t + c.cut, 0) <= d.left + 1e-9);
    for (let round = 0; round < 200; round++) {
      const now = score(cs, ds, as, minRemnant);
      let best: Assign | null = null; let bestScore = now;
      for (const c of cs) {
        for (const d of [...ds.map((x) => x.id), '']) {
          if ((as.get(c.tag) ?? '') === d) continue;
          const m = new Map(as); if (d) m.set(c.tag, d); else m.delete(c.tag);
          if (!fits(m)) continue;
          const s = score(cs, ds, m, minRemnant); if (better(s, bestScore)) { best = m; bestScore = s; }
        }
        for (const o of cs) {
          if (o.tag <= c.tag || (as.get(o.tag) ?? '') === (as.get(c.tag) ?? '')) continue;
          const m = new Map(as); const x = as.get(c.tag); const y = as.get(o.tag);
          if (y) m.set(c.tag, y); else m.delete(c.tag); if (x) m.set(o.tag, x); else m.delete(o.tag);
          if (!fits(m)) continue;
          const s = score(cs, ds, m, minRemnant); if (better(s, bestScore)) { best = m; bestScore = s; }
        }
      }
      if (!best) break;
      for (const c of cs) { const v = best.get(c.tag); if (v) as.set(c.tag, v); else as.delete(c.tag); }
    }
  }
  const out: DrumPlan[] = [];
  for (const d of [...drums].sort((a, b) => a.id.localeCompare(b.id))) {
    const mine = cables.filter((c) => as.get(c.tag) === d.id).sort((a, b) => b.cut - a.cut || a.tag.localeCompare(b.tag));
    if (!mine.length) continue;
    const used = mine.reduce((t, c) => t + c.cut, 0); const left = d.left - used;
    out.push({ drumId: d.id, tags: mine.map((c) => c.tag), used, left, waste: left > 0 && left < minRemnant });
  }
  return { drums: out, unplaced: cables.filter((c) => !as.get(c.tag)).map((c) => c.tag).sort(), opened: out.filter((p) => !drums.find((d) => d.id === p.drumId)!.opened).length, waste: out.filter((p) => p.waste).reduce((t, p) => t + p.left, 0) };
}

/* ---------------------------------------------------------------- §6.6 a cut recorded on site (E5, E6, E7) */
export interface CutCheck { cableSize: string; drumSize: string; alreadyCut: boolean; design: number; plannedCut: number; marks?: { before: number; after: number; countsDown: boolean } | null; typed?: { length: number; reason: string } | null }
export function checkCut(x: CutCheck, r: CutRules = DEFAULT_CUT_RULES): { actual: number | null; block: 'wrong-size' | 'already-cut' | 'no-length' | 'short' | null; warn: 'waste' | null } {
  if (x.cableSize !== x.drumSize) return { actual: null, block: 'wrong-size', warn: null };
  if (x.alreadyCut) return { actual: null, block: 'already-cut', warn: null };
  /* the length from the printed metre marks; typed only when they cannot be read, with the reason */
  const actual = x.marks ? Math.abs(x.marks.countsDown ? x.marks.before - x.marks.after : x.marks.after - x.marks.before) : x.typed && x.typed.reason.trim().length >= 5 ? x.typed.length : null;
  if (actual === null || !(actual > 0)) return { actual: null, block: 'no-length', warn: null };
  if (actual < minUsable(x.design, r) - 1e-9) return { actual, block: 'short', warn: null };
  return { actual, block: null, warn: actual > x.plannedCut * 1.03 + 1e-9 ? 'waste' : null };
}

/* ---------------------------------------------------------------- §9.3 the shortage of a size (E13) */
export interface NeedPackage { id: string; start: string; length: number }
export function shortage(packages: readonly NeedPackage[], free: number, drumLength: number, leadDays: number, today: string) {
  let stock = free; const red: string[] = [];
  const ordered = [...packages].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  /* the free stock goes to the earlier packages first */
  for (const p of ordered) { if (stock >= p.length) stock -= p.length; else { red.push(p.id); stock = 0; } }
  const need = packages.reduce((t, p) => t + p.length, 0);
  const missing = Math.max(0, need - free);
  const first = ordered.find((p) => red.includes(p.id));
  const needBy = first ? new Date(Date.parse(`${first.start}T00:00:00Z`) - leadDays * 86_400_000).toISOString().slice(0, 10) : null;
  return { missing, drums: missing > 0 ? Math.ceil(missing / drumLength) : 0, needBy, late: needBy !== null && needBy < today, red };
}

/** §9.3: the "materials" constraint of a package from the shortage of its cable sizes: red when the free stock does not
    reach it (earlier packages are served first); each size's line says the date it is needed by, "late" when passed */
export function shortageVerdict(sizes: readonly { key: string; red: boolean; needBy: string | null; late: boolean }[]): { state: 'green' | 'red'; detail: { key: string; ok: boolean; reason: string | null }[] } {
  const detail = sizes.map((x) => ({ key: x.key, ok: !x.red, reason: x.red ? `${x.late ? 'late' : 'short'}:${x.needBy ?? ''}` : null }));
  return { state: detail.some((d) => !d.ok) ? 'red' : 'green', detail };
}

/** AUD-RD #16: an independent check of a plan before it is approved (never trust the planner alone): every cable on at
    most one drum of its size, each drum's cuts (with the trim) within what it has, the unplaced exactly those with no
    drum. Returns the faults found (none: the plan holds) */
export function verifyPlan(plan: CuttingPlan, cables: readonly PlanCable[], drums: readonly PlanDrum[], trim = 0): string[] {
  const faults: string[] = [];
  const seen = new Set<string>();
  const byTag = new Map(cables.map((c) => [c.tag, c]));
  for (const d of plan.drums) {
    const drum = drums.find((x) => x.id === d.drumId);
    if (!drum) { faults.push(`drum:${d.drumId}`); continue; }
    let used = 0;
    for (const t of d.tags) {
      const c = byTag.get(t);
      if (!c) { faults.push(`tag:${t}`); continue; }
      if (seen.has(t)) faults.push(`twice:${t}`); seen.add(t);
      if (c.size !== drum.size) faults.push(`size:${t}`);
      used += c.cut + trim;
    }
    if (used > drum.left + 1e-9) faults.push(`over:${d.drumId}`);
  }
  for (const c of cables) if (!seen.has(c.tag) && !plan.unplaced.includes(c.tag)) faults.push(`lost:${c.tag}`);
  for (const t of plan.unplaced) if (seen.has(t)) faults.push(`both:${t}`);
  return faults;
}

/** AUD-RD #16: the fewest drums any plan could use for a size (the demand with trim against the largest drums first): the
    plan's own count is shown against it, so nobody is told a heuristic is optimal */
export function drumsBound(cables: readonly PlanCable[], drums: readonly PlanDrum[], trim = 0): Record<string, number> {
  const out: Record<string, number> = {};
  for (const size of [...new Set(cables.map((c) => c.size))]) {
    let need = cables.filter((c) => c.size === size).reduce((t, c) => t + c.cut + trim, 0);
    let n = 0;
    for (const d of drums.filter((x) => x.size === size).sort((a, b) => b.left - a.left)) { if (need <= 1e-9) break; need -= d.left; n++; }
    out[size] = n;
  }
  return out;
}
