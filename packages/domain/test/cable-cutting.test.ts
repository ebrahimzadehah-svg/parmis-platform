import { describe, expect, it } from 'vitest';
import { checkCut, checkSchedule, cutLength, diffSchedule, minUsable, planCutting, shortage, DEFAULT_CUT_RULES } from '../src/cable-cutting';

const flat = { ...DEFAULT_CUT_RULES, slack: 0 };

describe('cable cutting WF-3 (WORK-FRONTS.md §6, §9.2-9.4)', () => {
  it('§6.3: cut length = ⌈design × 1.03 + 1.5 + 1.5⌉; with no slack 410 → 413; the least usable is design + tails', () => {
    expect(cutLength(410, flat)).toBe(413);
    expect(cutLength(250)).toBe(261); // 257.5 + 3 = 260.5 → 261
    expect(cutLength(100)).toBe(106); // 103 + 3 exactly
    expect(minUsable(290, flat)).toBe(293);
  });

  it('§6.1: duplicate tag and size outside the catalogue are errors; unknown equipment, route and a cable longer than the longest drum are warnings', () => {
    const known = { equipment: new Set(['MCC-1', 'P-101']), sizes: new Set(['4x16']), routes: new Set(['T1', 'T2']), longestDrum: () => 1000 };
    const rows = [
      { row: 2, tag: 'C1', from: 'MCC-1', to: 'P-101', size: '4x16', route: 'T1 T2', design: 250 },
      { row: 3, tag: 'C1', from: 'MCC-1', to: 'P-999', size: '4x16', route: 'T9', design: 1200 },
      { row: 4, tag: 'C2', size: '3x25', design: 0 },
    ];
    expect(checkSchedule(rows, known).map((i) => `${i.row}:${i.field}:${i.code}:${i.level}`)).toEqual([
      '3:tag:duplicate:2:error', '3:to:unknown-equipment:warning', '3:design:longer-than-drum:warning', '3:route:unknown-route:warning',
      '4:size:not-in-catalogue:error', '4:design:not-positive:error',
    ]);
  });

  it('E12: a revision lists added, removed and changed cables; a cut cable now too short or of another size is red', () => {
    const a = [{ row: 1, tag: 'C1', size: '4x16', design: 290 }, { row: 2, tag: 'C2', size: '4x16', design: 100 }, { row: 3, tag: 'C3', size: '4x16', design: 50 }];
    const b = [{ row: 1, tag: 'C1', size: '4x16', design: 300 }, { row: 2, tag: 'C2', size: '4x25', design: 100 }, { row: 3, tag: 'C4', size: '4x16', design: 60 }];
    const d = diffSchedule(a, b, [{ tag: 'C1', cut: 297 }, { tag: 'C2', cut: null }, { tag: 'C3', cut: 56 }], flat);
    expect(d.added).toEqual(['C4']);
    expect(d.removed).toEqual([{ tag: 'C3', cut: 56 }]);
    expect(d.changed.map((c) => [c.tag, c.red])).toEqual([['C1', true], ['C2', false]]);
    /* 297 cut still terminates a 290 m design (293), so the same revision at 290 is not red */
    expect(diffSchedule(a, [{ ...a[0]!, design: 294 }], [{ tag: 'C1', cut: 297 }], flat).changed[0]!.red).toBe(false);
  });

  it('§9.2: 413, 333, 293, 263, 183 on drums of 1000 and 600 all fit; the plan beats the document\'s 889 + 596 (4 m waste) with 969 + 516 and no waste (both remnants usable)', () => {
    const cables = [413, 333, 293, 263, 183].map((cut, i) => ({ tag: `K${i + 1}`, size: '4x16', cut }));
    const p = planCutting(cables, [{ id: 'A', size: '4x16', left: 1000, opened: false }, { id: 'B', size: '4x16', left: 600, opened: false }]);
    expect(p.unplaced).toEqual([]);
    expect(p.drums.map((d) => [d.drumId, d.used, d.left, d.waste])).toEqual([['A', 969, 31, false], ['B', 516, 84, false]]);
    expect([p.opened, p.waste]).toEqual([2, 0]);
    /* with no room for improvement (a remnant rule of 90 m) the waste is the least possible: 31 on A is then waste */
    expect(planCutting(cables, [{ id: 'A', size: '4x16', left: 1000, opened: false }, { id: 'B', size: '4x16', left: 600, opened: false }], 90).waste).toBeLessThanOrEqual(31);
    /* deterministic: the same input, the same plan */
    expect(planCutting([...cables].reverse(), [{ id: 'B', size: '4x16', left: 600, opened: false }, { id: 'A', size: '4x16', left: 1000, opened: false }])).toEqual(p);
  });

  it('§6.4: a started drum (remnant) is used before a new one; another size never mixes; a cable longer than any drum has none', () => {
    const p = planCutting([{ tag: 'S1', size: '4x16', cut: 90 }, { tag: 'S2', size: '3x25', cut: 50 }, { tag: 'L1', size: '4x16', cut: 1200 }],
      [{ id: 'N', size: '4x16', left: 1000, opened: false }, { id: 'R', size: '4x16', left: 120, opened: true }, { id: 'X', size: '3x25', left: 500, opened: false }]);
    expect(p.drums.map((d) => [d.drumId, d.tags.join()])).toEqual([['R', 'S1'], ['X', 'S2']]);
    expect(p.unplaced).toEqual(['L1']);
    expect(p.opened).toBe(1);
    /* fewer new drums before less waste (§6.4 order): 500 m on the 520 m remnant (20 m waste) rather than a new drum */
    const q = planCutting([{ tag: 'M', size: '4x16', cut: 500 }], [{ id: 'N', size: '4x16', left: 1000, opened: false }, { id: 'R', size: '4x16', left: 520, opened: true }]);
    expect([q.drums[0]!.drumId, q.opened, q.waste]).toEqual(['R', 0, 20]);
  });

  it('§9.4: wrong drum blocked; 1234 → 937 is 297 m (1.4 % over 293, no warning); 945 would be 289, short of 290 + 3, blocked; a second cut blocked; over 3 % warns', () => {
    const base = { cableSize: '4x16', drumSize: '4x16', alreadyCut: false, design: 290, plannedCut: 293 };
    expect(checkCut({ ...base, drumSize: '3x25', marks: { before: 1234, after: 937, countsDown: true } }, flat).block).toBe('wrong-size');
    expect(checkCut({ ...base, marks: { before: 1234, after: 937, countsDown: true } }, flat)).toEqual({ actual: 297, block: null, warn: null });
    expect(checkCut({ ...base, marks: { before: 1234, after: 945, countsDown: true } }, flat)).toEqual({ actual: 289, block: 'short', warn: null });
    expect(checkCut({ ...base, alreadyCut: true, marks: { before: 1234, after: 937, countsDown: true } }, flat).block).toBe('already-cut');
    expect(checkCut({ ...base, marks: { before: 100, after: 405, countsDown: false } }, flat)).toEqual({ actual: 305, block: null, warn: 'waste' });
    /* 291 m passes the design (290) but not its two tails (293): blocked */
    expect(checkCut({ ...base, marks: { before: 1234, after: 943, countsDown: true } }, flat).block).toBe('short');
    expect(checkCut({ ...base, typed: { length: 297, reason: '' } }, flat).block).toBe('no-length');
    expect(checkCut({ ...base, typed: { length: 297, reason: 'marks worn off' } }, flat).actual).toBe(297);
  });

  it('§9.3: 4,450 m needed against 3,900 free: 550 short, one drum of 1,000 needed 21 days before the fourth package; the first three stay green', () => {
    const pk = [{ id: 'P1', start: '2026-12-26', length: 1100 }, { id: 'P2', start: '2026-12-29', length: 1200 }, { id: 'P3', start: '2027-01-02', length: 1150 }, { id: 'P4', start: '2027-01-05', length: 1000 }];
    const s = shortage(pk, 3900, 1000, 21, '2026-12-14');
    expect(s).toEqual({ missing: 550, drums: 1, needBy: '2026-12-15', late: false, red: ['P4'] });
    expect(shortage(pk, 3900, 1000, 21, '2026-12-20').late).toBe(true);
    expect(shortage(pk, 5000, 1000, 21, '2026-12-14')).toEqual({ missing: 0, drums: 0, needBy: null, late: false, red: [] });
    /* the earlier package keeps the stock: once one is short, a later smaller one does not jump ahead of it */
    expect(shortage([{ id: 'A', start: '2027-01-01', length: 1000 }, { id: 'B', start: '2027-01-02', length: 2000 }, { id: 'C', start: '2027-01-03', length: 400 }], 2500, 1000, 21, '2026-12-01').red).toEqual(['B', 'C']);
  });
});

describe('the materials constraint from the shortage (WF-3e, §9.3)', () => {
  it('red when a size does not reach the package, with the date it is needed by (late when passed); green when served or empty', async () => {
    const { shortageVerdict } = await import('../src/cable-cutting');
    expect(shortageVerdict([{ key: 'CAB4X16', red: true, needBy: '2026-12-15', late: false }, { key: 'CAB3X25', red: false, needBy: null, late: false }]))
      .toEqual({ state: 'red', detail: [{ key: 'CAB4X16', ok: false, reason: 'short:2026-12-15' }, { key: 'CAB3X25', ok: true, reason: null }] });
    expect(shortageVerdict([{ key: 'A', red: true, needBy: '2026-12-01', late: true }]).detail[0]!.reason).toBe('late:2026-12-01');
    expect(shortageVerdict([{ key: 'A', red: false, needBy: null, late: false }]).state).toBe('green');
    expect(shortageVerdict([]).state).toBe('green');
  });
});

describe('AUD-RD #16 golden cases (trim per cut, verifier, bound)', async () => {
  const { planCutting, verifyPlan, drumsBound } = await import('../src/cable-cutting');
  const cab = (tag: string, cut: number) => ({ tag, size: 'X', cut });
  const two = [{ id: 'A', size: 'X', left: 100, opened: false }, { id: 'B', size: 'X', left: 100, opened: false }];
  it('60, 50, 30, 20, 20 m with 1 m trim on two 100 m drums: A 60+30 (residual 8), B 50+20+20 (residual 7); 200 = 180 + 5 + 15', () => {
    const cs = [cab('C01', 60), cab('C02', 50), cab('C03', 30), cab('C04', 20), cab('C05', 20)];
    const p = planCutting(cs, two, 10, 1);
    expect(p.drums.map((d) => [d.drumId, d.tags.join(), d.used, d.left])).toEqual([['A', 'C01,C03', 92, 8], ['B', 'C02,C04,C05', 93, 7]]);
    expect(p.waste).toBe(15);
    expect(verifyPlan(p, cs, two, 1)).toEqual([]);
    expect(drumsBound(cs, two, 1)).toEqual({ X: 2 });
  });
  it('51, 51, 49, 49 on two 100 m drums: two drums, 51 + 49 each, no remnant', () => {
    const cs = [cab('a', 51), cab('b', 51), cab('c', 49), cab('d', 49)];
    const p = planCutting(cs, two, 10);
    expect(p.unplaced).toEqual([]);
    expect(p.drums.map((d) => d.left)).toEqual([0, 0]);
  });
  it('two 40 m remnants never make a 70 m cable', () => {
    const p = planCutting([cab('L', 70)], [{ id: 'R1', size: 'X', left: 40, opened: true }, { id: 'R2', size: 'X', left: 40, opened: true }], 10);
    expect(p.unplaced).toEqual(['L']);
  });
  it('the verifier finds a plan that overfills a drum, places a cable twice, crosses sizes or loses one', () => {
    const cs = [cab('a', 60), cab('b', 50)];
    const bad = { drums: [{ drumId: 'A', tags: ['a', 'b'], used: 110, left: -10, waste: false }, { drumId: 'B', tags: ['a'], used: 60, left: 40, waste: false }], unplaced: [], opened: 2, waste: 0 };
    expect(verifyPlan(bad, cs, two)).toEqual(['over:A', 'twice:a']);
    expect(verifyPlan({ drums: [], unplaced: [], opened: 0, waste: 0 }, cs, two)).toEqual(['lost:a', 'lost:b']);
    expect(verifyPlan({ drums: [{ drumId: 'A', tags: ['a'], used: 60, left: 40, waste: false }], unplaced: ['b'], opened: 1, waste: 0 }, [cab('a', 60), { tag: 'b', size: 'Y', cut: 50 }], two)).toEqual([]);
    expect(verifyPlan({ drums: [{ drumId: 'A', tags: ['b'], used: 50, left: 50, waste: false }], unplaced: [], opened: 1, waste: 0 }, [{ tag: 'b', size: 'Y', cut: 50 }], two)).toEqual(['size:b']);
  });
});
