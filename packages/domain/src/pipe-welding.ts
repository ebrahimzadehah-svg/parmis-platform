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

/* ---------------------------------------------------------------- §4 NDT: selection and follow-up (WF-4b) */
/** the share examined and what follows a reject: project data (defaults: two more welds of the same lot per reject, then
    the whole lot when one of those is rejected too) */
export interface NdtRule { extra: number; escalateAll: boolean }
export const DEFAULT_NDT_RULE: NdtRule = { extra: 2, escalateAll: true };
export type NdtReason = 'random' | 'tracer' | 'full';
export interface NdtRecord { tag: string; reason: NdtReason; /* the reject a tracer follows */ for?: string | null; result: 'accept' | 'reject' | null }

/* FNV-1a: a fixed, reproducible order of the welds of a lot (nobody picks the "good" weld; an auditor rebuilds it) */
const fnv = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
export const ndtOrder = (lot: string, tags: readonly string[]) => [...tags].sort((a, b) => fnv(`${lot}|${a}`) - fnv(`${lot}|${b}`) || a.localeCompare(b));

/** §4.1-4.2: the welds of a lot (class + welder + kind, visually accepted) to examine now. The random share is
    ⌈eligible × pct⌉ (at least one when any), less those already chosen at random; each reject of a random weld calls
    `extra` tracers of the same lot not yet examined; a rejected tracer calls the whole lot (when the rule says so).
    Deterministic: the same lot and records give the same picks. */
export function ndtSelect(lot: string, pct: number, eligible: readonly string[], records: readonly NdtRecord[], rule: NdtRule = DEFAULT_NDT_RULE) {
  const chosen = new Set(records.map((r) => r.tag));
  const free = () => ndtOrder(lot, eligible.filter((t) => !chosen.has(t)));
  const picks: { tag: string; reason: NdtReason; for?: string }[] = [];
  const take = (tag: string, reason: NdtReason, f?: string) => { chosen.add(tag); picks.push(f ? { tag, reason, for: f } : { tag, reason }); };
  const quota = pct > 0 && eligible.length ? Math.max(1, Math.ceil(eligible.length * pct / 100 - 1e-9)) : 0;
  const random = records.filter((r) => r.reason === 'random').length;
  if (records.some((r) => r.reason === 'tracer' && r.result === 'reject') && rule.escalateAll) {
    for (const t of free()) take(t, 'full');
    return { quota, picks, escalated: true, shortfall: [] as { for: string; missing: number }[] };
  }
  for (const t of free().slice(0, Math.max(0, quota - random))) take(t, 'random');
  /* AUD-RD #17: a lot too small for the follow-up the rule wants is an exception for review, never silent compliance */
  const shortfall: { for: string; missing: number }[] = [];
  for (const r of records.filter((x) => x.reason === 'random' && x.result === 'reject')) {
    const have = records.filter((x) => x.reason === 'tracer' && x.for === r.tag).length;
    const want = Math.max(0, rule.extra - have);
    const got = free().slice(0, want);
    for (const t of got) take(t, 'tracer', r.tag);
    if (got.length < want) shortfall.push({ for: r.tag, missing: want - got.length });
  }
  return { quota, picks, escalated: false, shortfall };
}

/** §4.2: a welder's repair rate: welds rejected ÷ welds examined (by count); above the project's limit a warning */
export function repairRate(results: readonly { stamp: string; result: 'accept' | 'reject' }[], limitPct: number) {
  const by = new Map<string, { tested: number; rejected: number }>();
  for (const r of results) { const x = by.get(r.stamp) ?? { tested: 0, rejected: 0 }; x.tested++; if (r.result === 'reject') x.rejected++; by.set(r.stamp, x); }
  return [...by].map(([stamp, x]) => { const rate = x.tested ? Math.round((x.rejected / x.tested) * 10_000) / 100 : 0; return { stamp, ...x, rate, warn: rate > limitPct }; }).sort((a, b) => a.stamp.localeCompare(b.stamp));
}

/* ---------------------------------------------------------------- §5 the pressure test pack (WF-4c, E21, E22) */
export interface PackWeld { tag: string; state: 'planned' | 'welded' | 'repair'; /* the parts not yet done (codes) */ missing: readonly string[]; ndtOpen: boolean; pwhtNeeded: boolean; pwhtDone: boolean; /* AUD-RD #29: the need is unknown until the engineer decides */ pwhtUndecided?: boolean }
export type PackGap = 'not-welded' | 'repair' | 'steps' | 'ndt' | 'pwht' | 'pwht-undecided';
/** is the pack ready for its pressure test? Every weld of its lines welded (not under repair), every part done, its
    chosen examinations answered and accepted, its heat treatment done when needed; and no category A punch open. Each
    gap is listed with what is missing */
export function packReadiness(welds: readonly PackWeld[], punchAOpen: number) {
  const gaps: { tag: string; gap: PackGap; detail?: string }[] = [];
  for (const w of welds) {
    if (w.state === 'planned') { gaps.push({ tag: w.tag, gap: 'not-welded' }); continue; }
    if (w.state === 'repair') gaps.push({ tag: w.tag, gap: 'repair' });
    if (w.missing.length) gaps.push({ tag: w.tag, gap: 'steps', detail: w.missing.join(',') });
    if (w.ndtOpen) gaps.push({ tag: w.tag, gap: 'ndt' });
    if (w.pwhtNeeded && !w.pwhtDone) gaps.push({ tag: w.tag, gap: 'pwht' });
    if (w.pwhtUndecided && !w.pwhtDone) gaps.push({ tag: w.tag, gap: 'pwht-undecided' });
  }
  return { ready: welds.length > 0 && gaps.length === 0 && punchAOpen === 0, gaps, punchAOpen, empty: welds.length === 0 };
}
/** the recorded test against the class: the pressure at least the class's test pressure and held at least its minutes */
export function pressureVerdict(cls: { testBar: number | null; holdMin: number | null }, t: { bar: number; minutes: number }): 'no-class-pressure' | 'low-pressure' | 'short-hold' | null {
  if (!(cls.testBar && cls.testBar > 0)) return 'no-class-pressure';
  if (t.bar < cls.testBar) return 'low-pressure';
  if (cls.holdMin && t.minutes < cls.holdMin) return 'short-hold';
  return null;
}

/* ---------------------------------------------------------------- AUD-RD #13: arc energy (a library engine) */
/** arc energy of a pass with steady readings: 60 · U · I ÷ (1000 · v), v = 60 · length ÷ seconds (mm/min): kJ/mm. It is
    ARC energy: the effective heat input needs a process efficiency the approved method gives, never assumed here.
    Zero or negative length or time, or a missing reading, gives no figure */
export function arcEnergy(r: { volts: number; amps: number; lengthMm: number; seconds: number }): number | null {
  if (![r.volts, r.amps, r.lengthMm, r.seconds].every((x) => Number.isFinite(x)) || r.volts <= 0 || r.amps <= 0 || r.lengthMm <= 0 || r.seconds <= 0) return null;
  const v = (60 * r.lengthMm) / r.seconds;
  return Math.round(((60 * r.volts * r.amps) / (1000 * v)) * 10_000) / 10_000;
}
/** arc energy of a pulsed or varying pass: the power integrated over synchronized intervals (Σ U·I·Δt ÷ 1000 ÷ length),
    never the product of mean voltage and mean current; a gap, a negative duration or no length gives no figure */
export function integratedArcEnergy(samples: readonly { volts: number; amps: number; seconds: number }[], lengthMm: number): number | null {
  if (!samples.length || !(lengthMm > 0) || samples.some((s) => !(s.seconds > 0) || !Number.isFinite(s.volts) || !Number.isFinite(s.amps) || s.volts < 0 || s.amps < 0)) return null;
  const joules = samples.reduce((t, s) => t + s.volts * s.amps * s.seconds, 0);
  return Math.round((joules / 1000 / lengthMm) * 10_000) / 10_000;
}
/** AUD-RD #13: first-pass yield by unique welds: those accepted at their first examination ÷ those examined at least once */
export function firstPassYield(results: readonly { tag: string; result: 'accept' | 'reject' }[]): number | null {
  const first = new Map<string, 'accept' | 'reject'>();
  for (const r of results) if (!first.has(r.tag)) first.set(r.tag, r.result);
  if (!first.size) return null;
  return Math.round(([...first.values()].filter((x) => x === 'accept').length / first.size) * 10_000) / 100;
}

/** AUD-RD #17: the coverage of a lot, three figures never mixed: the welds examined of the population, the required
    examinations done, and those accepted at their first examination (unique welds; a re-examination adds nothing) */
export function ndtCoverage(population: number, records: readonly { tag: string; reason: NdtReason | 'repair'; result: 'accept' | 'reject' | null }[]) {
  const req = records.filter((r) => r.reason !== 'repair');
  const examined = new Set(req.filter((r) => r.result).map((r) => r.tag));
  const firstResult = new Map<string, 'accept' | 'reject'>();
  for (const r of req) if (r.result && !firstResult.has(r.tag)) firstResult.set(r.tag, r.result);
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 10_000) / 100 : null);
  return {
    coverage: pct(examined.size, population),
    completion: pct(req.filter((r) => r.result).length, req.length),
    firstAcceptance: pct([...firstResult.values()].filter((x) => x === 'accept').length, firstResult.size),
    required: req.length, examined: examined.size,
  };
}

/* ---------------------------------------------------------------- AUD-RD #24: reinstatement and release */
export interface PackItem { ref: string; reinstated: boolean; verified: boolean }
/** may a pack be released for service? Only after its pressure test passed and every temporary item (blind, removed
    valve, spool) is put back and verified by a second person; a passed test alone is not ready for service */
export function packRelease(state: string, items: readonly PackItem[]): { issue: 'not-passed' | 'items-open' | null; open: string[]; verified: number; total: number } {
  const open = items.filter((i) => !i.verified).map((i) => i.ref);
  const issue = state !== 'passed' ? 'not-passed' : open.length ? 'items-open' : null;
  return { issue, open, verified: items.length - open.length, total: items.length };
}
