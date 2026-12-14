/* The website's project-controls demonstration must be technically coherent (website audit 1405/09/23 §8): calculated by
   PAX's own engine, never hand-drawn. These checks would have failed on the old hand-made schedule-data.ts. */
import { describe, expect, it } from 'vitest';
import { ACTUAL_CURVE, DATA_DATE, DCMA, INPUT, PLANNED_CURVE, RESULT, ROWS, STATS } from '../src/experience/epc-model';

const byId = new Map(INPUT.activities.map((a) => [a.id, a]));
const leaves = ROWS.filter((r) => !r.summary);

describe('synthetic EPC schedule', () => {
  it('is a credible industrial project: multi-level WBS, dozens of activities, every phase', () => {
    expect(STATS.activities).toBeGreaterThan(100);
    expect(Math.max(...ROWS.map((r) => r.level))).toBeGreaterThanOrEqual(3);
    for (const phase of ['Engineering', 'Procurement', 'Construction', 'Commissioning & start-up']) expect(ROWS.some((r) => r.name === phase && r.level === 1)).toBe(true);
  });
  it('lists the WBS in order: every parent before its children, children contiguous', () => {
    const seen = new Set<string>();
    for (const r of ROWS) { if (r.parent) expect(seen.has(r.parent)).toBe(true); seen.add(r.id); }
    for (const p of ROWS.filter((r) => r.summary)) {
      const idx = ROWS.map((r, i) => (r.parent === p.id ? i : -1)).filter((i) => i >= 0);
      const span = ROWS.slice(idx[0], idx.at(-1)! + 1);
      expect(span.every((r) => { let x: string | null = r.id; while (x && x !== p.id) x = ROWS.find((k) => k.id === x)!.parent; return x === p.id; })).toBe(true);
    }
  });
  it('has no progress without an actual start, nothing actual after the data date, done means an actual finish', () => {
    for (const a of INPUT.activities) {
      if ((a.progress ?? 0) > 0) expect(a.actualStart).toBeTruthy();
      if (a.actualStart) expect(a.actualStart <= DATA_DATE).toBe(true);
      if (a.actualFinish) { expect(a.actualFinish <= DATA_DATE).toBe(true); expect(a.progress).toBe(1); }
    }
    for (const r of leaves) if (r.status === 'done') expect(byId.get(r.id)!.actualFinish).toBeTruthy();
  });
  it('respects its own logic: an FS successor starts only after its predecessor finished', () => {
    for (const a of INPUT.activities) for (const p of a.predecessors) {
      if (p.type !== 'FS' || !a.actualStart) continue;
      const pred = byId.get(p.id)!;
      expect(pred.actualFinish, `${p.id} → ${a.id}`).toBeTruthy();
      // a finish milestone falls on the day its predecessor finishes; an activity starts on a later working day
      expect(pred.actualFinish! < a.actualStart || ((pred.milestone || a.milestone) && pred.actualFinish! <= a.actualStart), `${p.id} → ${a.id}`).toBe(true);
    }
  });
  it('takes its critical path and float from the engine: zero forecast float on the open critical activities, one finish', () => {
    const open = leaves.filter((r) => r.status !== 'done');
    const crit = open.filter((r) => r.forecastCritical);
    expect(crit.length).toBe(STATS.critical);
    expect(crit.length).toBeGreaterThan(3);
    for (const r of crit) expect(r.forecastFloat).toBeLessThanOrEqual(0);
    for (const r of open.filter((r) => !r.forecastCritical)) expect(r.forecastFloat ?? 1).toBeGreaterThan(0);
    expect(Math.max(...open.map((r) => Date.parse(r.forecastFinish)))).toBe(Date.parse(STATS.forecastFinish));
  });
  it('compares to a real baseline and reports the variance the engine computes', () => {
    expect(STATS.baselineFinish).toBe(RESULT.totals.baselineFinish);
    expect(leaves.every((r) => r.baselineStart && r.baselineFinish)).toBe(true);
    expect(leaves.some((r) => (r.finishVariance ?? 0) > 20)).toBe(true); // the compressor slip
  });
  it('has consistent S-curves: planned from the engine, actual re-calculated at each month end, ending at the reported %', () => {
    for (let i = 1; i < ACTUAL_CURVE.length; i++) expect(ACTUAL_CURVE[i].actual).toBeGreaterThanOrEqual(ACTUAL_CURVE[i - 1].actual);
    expect(ACTUAL_CURVE.at(-1)!.actual).toBeCloseTo(STATS.actual, 10);
    expect(PLANNED_CURVE.at(-1)!.planned).toBeCloseTo(1, 5);
    expect(STATS.spi).toBeCloseTo(STATS.actual / STATS.planned, 10);
  });
  it('shows the DCMA result as calculated, not as a fixed claim', () => {
    expect(DCMA.length).toBe(14);
    expect(STATS.dcmaPass).toBe(DCMA.filter((c) => c.pass === true).length);
  });
});
