/* AUD-RD #29 (docs/research/rnd/WORK-FRONTS-WF4.md §12): the review of a heat-treatment temperature record. The numbers
   (band, holding minutes, largest gap, uncertainty, the channels the sensor map requires) are the project's approved
   procedure, passed in with its source; the code holds none. Fail closed: a missing required channel or a gap is
   unknown, never zero; a reading within the band but not beyond the uncertainty is indeterminate, never a pass; the
   holding time is the longest contiguous qualifying run, never the sum of separate runs; no averaging across channels.
   A straight line between samples is not proof of what was not sampled: this is a review of the sampled evidence only,
   and the recorder's temperature is the sensor's, not the weld's. No settings are proposed and nothing controls a
   heater. Pure rules, no I/O. */

export interface TraceSample { /* minutes from the record's start (UTC instants converted) */ t: number; channel: string; /* °C */ c: number }
export interface ParsedTrace { samples: TraceSample[]; /* the first instant, ISO, when instants were given */ start: string | null; faults: { line: number; fault: 'bad-line' | 'no-zone' | 'conflict' }[]; channels: string[]; duplicates: number }
export interface PwhtPolicy { low: number; high: number; holdMin: number; maxGapMin: number; uncertainty: number; channels: readonly string[] }
export type PwhtVerdict = 'accepted' | 'rejected' | 'indeterminate' | 'unknown' | 'quarantine';
export interface PwhtReview {
  verdict: PwhtVerdict;
  /* the longest contiguous run where every required channel is in the band beyond the uncertainty, minutes */
  longestMin: number;
  /* the runs (from, to) that qualify */
  runs: [number, number][];
  /* the largest spread between required channels at a sample where all are present (null if never all present) */
  maxSpread: number | null;
  /* per channel, the fastest rise and fall in °C/h between adjacent samples */
  rates: Record<string, { rise: number; fall: number }>;
  /* required channels absent at an instant where another was read */
  missing: { t: number; channel: string }[];
  /* intervals longer than the largest gap */
  gaps: [number, number][];
  /* readings outside the band (beyond the uncertainty) */
  excursions: { t: number; channel: string; c: number }[];
  /* readings within the band but within the uncertainty of a limit */
  guarded: { t: number; channel: string; c: number }[];
  /* channels in the file the sensor map does not require (shown, not judged) */
  extra: string[];
}

const r2 = (x: number) => Math.round(x * 100) / 100;
export const fToC = (f: number) => r2((f - 32) * 5 / 9);

/* the file: one reading per line, "time,channel,value"; time an instant with its offset (2026-12-16T08:00:00Z or
   +03:30) or minutes from the start; a header line is skipped. An instant without an offset is refused (a local time is
   ambiguous at a clock change). The same reading twice is counted once; two different values at one instant and
   channel quarantine the record. */
export function parseTrace(text: string, unit: 'C' | 'F' = 'C'): ParsedTrace {
  const lines = text.split(/\r?\n/);
  const faults: ParsedTrace['faults'] = [];
  const seen = new Map<string, number>();
  const raw: { t: number; channel: string; c: number }[] = [];
  let base: number | null = null; let start: string | null = null; let duplicates = 0;
  lines.forEach((line, i) => {
    const s = line.trim();
    if (!s || s.startsWith('#')) return;
    const f = s.split(/[,;\t]/).map((x) => x.trim());
    if (f.length < 3) { faults.push({ line: i + 1, fault: 'bad-line' }); return; }
    const [ts, ch, vs] = f as [string, string, string];
    const v = Number(vs);
    if (i === 0 && !Number.isFinite(v)) return; /* header */
    if (!ch || !Number.isFinite(v)) { faults.push({ line: i + 1, fault: 'bad-line' }); return; }
    let t: number;
    if (/^-?\d+(\.\d+)?$/.test(ts)) t = Number(ts);
    else {
      if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(ts)) { faults.push({ line: i + 1, fault: 'no-zone' }); return; }
      const ms = Date.parse(ts);
      if (!Number.isFinite(ms)) { faults.push({ line: i + 1, fault: 'bad-line' }); return; }
      if (base === null) { base = ms; start = new Date(ms).toISOString(); }
      t = (ms - base) / 60_000;
    }
    const c = unit === 'F' ? fToC(v) : v;
    const k = `${r2(t)}|${ch}`;
    const prev = seen.get(k);
    if (prev !== undefined) { if (prev === c) duplicates++; else faults.push({ line: i + 1, fault: 'conflict' }); return; }
    seen.set(k, c);
    raw.push({ t: r2(t), channel: ch, c });
  });
  /* instants may come before the first line's: the start is the earliest */
  const t0 = raw.length ? Math.min(...raw.map((x) => x.t)) : 0;
  if (t0 !== 0 && start !== null) start = new Date(Date.parse(start) + t0 * 60_000).toISOString();
  const samples = raw.map((x) => ({ ...x, t: r2(x.t - t0) })).sort((a, b) => a.t - b.t || a.channel.localeCompare(b.channel));
  return { samples, start, faults, channels: [...new Set(samples.map((x) => x.channel))].sort(), duplicates };
}

type Pt = 'ok' | 'guard' | 'out' | 'missing';

/* the longest contiguous run of qualifying intervals, given what each instant and interval counts as */
function longest(ts: number[], okPt: (i: number) => boolean, okGap: (i: number) => boolean) {
  const runs: [number, number][] = [];
  let from: number | null = null;
  for (let i = 0; i + 1 < ts.length; i++) {
    const good = okPt(i) && okPt(i + 1) && okGap(i);
    if (good && from === null) from = ts[i]!;
    if (!good && from !== null) { runs.push([from, ts[i]!]); from = null; }
  }
  if (from !== null) runs.push([from, ts[ts.length - 1]!]);
  return { runs, best: runs.reduce((m, [a, b]) => Math.max(m, b - a), 0) };
}

export function reviewTrace(trace: Pick<ParsedTrace, 'samples' | 'faults'>, p: PwhtPolicy): PwhtReview {
  const req = [...new Set(p.channels)];
  const at = new Map<number, Map<string, number>>();
  for (const s of trace.samples) { if (!at.has(s.t)) at.set(s.t, new Map()); at.get(s.t)!.set(s.channel, s.c); }
  const ts = [...at.keys()].sort((a, b) => a - b);
  const missing: PwhtReview['missing'] = []; const excursions: PwhtReview['excursions'] = []; const guarded: PwhtReview['guarded'] = [];
  let maxSpread: number | null = null;
  const pts: Pt[] = ts.map((t) => {
    const m = at.get(t)!;
    let state: Pt = 'ok';
    const vals: number[] = [];
    for (const ch of req) {
      const c = m.get(ch);
      if (c === undefined) { missing.push({ t, channel: ch }); if (state !== 'out') state = 'missing'; continue; }
      vals.push(c);
      if (c < p.low || c > p.high) { excursions.push({ t, channel: ch, c }); state = 'out'; }
      else if (c - p.uncertainty < p.low || c + p.uncertainty > p.high) { guarded.push({ t, channel: ch, c }); if (state === 'ok') state = 'guard'; }
    }
    if (vals.length === req.length && req.length) maxSpread = Math.max(maxSpread ?? 0, r2(Math.max(...vals) - Math.min(...vals)));
    return state;
  });
  const gaps: [number, number][] = [];
  for (let i = 0; i + 1 < ts.length; i++) if (ts[i + 1]! - ts[i]! > p.maxGapMin) gaps.push([ts[i]!, ts[i + 1]!]);
  const gapOk = (i: number) => ts[i + 1]! - ts[i]! <= p.maxGapMin;
  const strict = longest(ts, (i) => pts[i] === 'ok', gapOk);
  /* what the run could be if the guarded readings were inside, and further if the unknowns were too: tells
     indeterminate and unknown apart from a plain rejection */
  const ifGuard = longest(ts, (i) => pts[i] === 'ok' || pts[i] === 'guard', gapOk).best;
  const ifUnknown = longest(ts, (i) => pts[i] !== 'out', () => true).best;
  const rates: PwhtReview['rates'] = {};
  for (const ch of [...new Set(trace.samples.map((s) => s.channel))]) {
    const xs = trace.samples.filter((s) => s.channel === ch);
    let rise = 0; let fall = 0;
    for (let i = 0; i + 1 < xs.length; i++) {
      const dt = xs[i + 1]!.t - xs[i]!.t;
      if (dt <= 0) continue;
      const r = 60 * (xs[i + 1]!.c - xs[i]!.c) / dt;
      rise = Math.max(rise, r); fall = Math.max(fall, -r);
    }
    rates[ch] = { rise: r2(rise), fall: r2(fall) };
  }
  const verdict: PwhtVerdict = trace.faults.some((f) => f.fault === 'conflict') ? 'quarantine'
    : !req.length || !ts.length ? 'unknown'
    : strict.best >= p.holdMin ? 'accepted'
    : ifGuard >= p.holdMin ? 'indeterminate'
    : ifUnknown >= p.holdMin ? 'unknown'
    : 'rejected';
  return { verdict, longestMin: r2(strict.best), runs: strict.runs, maxSpread, rates, missing, gaps, excursions, guarded, extra: [...new Set(trace.samples.map((s) => s.channel))].filter((c) => !req.includes(c)).sort() };
}

/* AUD-RD #29 (D3): does a weld need heat treatment? The engineer's recorded decision wins (required or exempt, with its
   note); then the weld list's own flag; then the class's thickness from which it is required (project data with its
   source) against the weld's thickness. A class with that threshold and a weld of unknown thickness is unknown: the
   engineer decides, nothing is guessed. Without a decision, flag or threshold, it is not required. */
export type PwhtNeed = 'required' | 'not-required' | 'unknown';
export function pwhtRequirement(w: { decision?: 'required' | 'exempt' | null; flag?: boolean; thicknessMm?: number | null; classFromMm?: number | null }): { need: PwhtNeed; basis: 'decision' | 'flag' | 'thickness' | 'no-rule' } {
  if (w.decision === 'required') return { need: 'required', basis: 'decision' };
  if (w.decision === 'exempt') return { need: 'not-required', basis: 'decision' };
  if (w.flag) return { need: 'required', basis: 'flag' };
  if (w.classFromMm !== null && w.classFromMm !== undefined) {
    if (w.thicknessMm === null || w.thicknessMm === undefined || !(w.thicknessMm > 0)) return { need: 'unknown', basis: 'thickness' };
    return { need: w.thicknessMm >= w.classFromMm ? 'required' : 'not-required', basis: 'thickness' };
  }
  return { need: 'not-required', basis: 'no-rule' };
}

/* the hardness after heat treatment against the class's maximum (project data): every reading at most the maximum; no
   reading is missing evidence, never a pass; no maximum set, no rule */
export function hardnessVerdict(readings: readonly number[], max: number | null | undefined): 'pass' | 'fail' | 'missing' | 'no-rule' {
  if (max === null || max === undefined) return 'no-rule';
  if (!readings.length) return 'missing';
  return readings.every((x) => x <= max) ? 'pass' : 'fail';
}
