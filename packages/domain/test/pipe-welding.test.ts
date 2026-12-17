import { describe, expect, it } from 'vitest';
import { packReadiness, checkWeldList, diameterInches, diffWelds, qualCheck } from '../src/pipe-welding';

/* WORK-FRONTS-WF4.md §7.1: 1405/03/01 = 2026-05-22, 1405/08/20 = 2026-11-11, 1405/09/25 = 2026-12-16, 1405/02/10 = 2026-04-30 */
const W07 = { stamp: 'W-07', active: true, quals: [{ process: 'GTAW', material: 'P1', sizeMin: 2, sizeMax: 24, testedOn: '2026-05-22' }], lastWeld: { GTAW: '2026-11-11' } };
const W12 = { stamp: 'W-12', active: true, quals: [{ process: 'GTAW', material: 'P8', sizeMin: 0.5, sizeMax: 48, testedOn: '2026-01-10' }], lastWeld: { GTAW: '2026-12-01' } };
const on = '2026-12-16';

describe('pipe welding WF-4a (WORK-FRONTS-WF4.md §2, §3, §7.1, §7.5; E16-E18, E23, E24)', () => {
  it('§7.1 / E16: W-07 may weld 6" on P1; W-12 has no P1 (material); 1" is outside W-07\'s range (size)', () => {
    expect(qualCheck(W07, { process: 'GTAW', material: 'P1', size: 6, on })).toBeNull();
    expect(qualCheck(W12, { process: 'GTAW', material: 'P1', size: 6, on })).toBe('material');
    expect(qualCheck(W07, { process: 'GTAW', material: 'P1', size: 1, on })).toBe('size');
    expect(qualCheck(W07, { process: 'GTAW', material: 'P1', size: 24, on })).toBeNull();
    expect(qualCheck(W07, { process: 'SMAW', material: 'P1', size: 6, on })).toBe('process');
  });
  it('§7.1 / E17: continuity lapses six months after the later of the test and the last weld with the process', () => {
    expect(qualCheck({ ...W07, lastWeld: { GTAW: '2026-04-30' } }, { process: 'GTAW', material: 'P1', size: 6, on })).toBe('continuity');
    expect(qualCheck({ ...W07, lastWeld: {} }, { process: 'GTAW', material: 'P1', size: 6, on: '2026-11-22' })).toBeNull();
    expect(qualCheck({ ...W07, lastWeld: {} }, { process: 'GTAW', material: 'P1', size: 6, on: '2026-11-23' })).toBe('continuity');
    expect(qualCheck(W07, { process: 'GTAW', material: 'P1', size: 6, on: '2027-05-11' })).toBeNull();
    expect(qualCheck(W07, { process: 'GTAW', material: 'P1', size: 6, on: '2027-05-12' })).toBe('continuity');
    expect(qualCheck(W07, { process: 'GTAW', material: 'P1', size: 6, on }, 12)).toBeNull();
  });
  it('unknown, inactive, tested later than the day, suspended', () => {
    expect(qualCheck(null, { process: 'GTAW', material: 'P1', size: 6, on })).toBe('welder-unknown');
    expect(qualCheck({ ...W07, active: false }, { process: 'GTAW', material: 'P1', size: 6, on })).toBe('inactive');
    expect(qualCheck(W07, { process: 'GTAW', material: 'P1', size: 6, on: '2026-05-21' })).toBe('not-yet');
    expect(qualCheck({ ...W07, quals: [{ ...W07.quals[0]!, suspended: true }] }, { process: 'GTAW', material: 'P1', size: 6, on })).toBe('suspended');
    /* a second qualification that covers it wins over the closest failing one */
    expect(qualCheck({ ...W07, quals: [...W07.quals, { process: 'GTAW', material: 'P1', sizeMin: 0.5, sizeMax: 2, testedOn: '2026-06-01' }] }, { process: 'GTAW', material: 'P1', size: 1, on })).toBeNull();
  });
  it('§2: the weld list refuses a tag twice, an unknown type, a size not positive, a line not of the project; an unknown spool warns', () => {
    const rows = [
      { row: 2, tag: 'A1-1001-W01', line: 'A1-1001', spool: 'S1', type: 'BW', size: 6, material: 'P1' },
      { row: 3, tag: 'A1-1001-W01', line: 'A1-1001', spool: 'S9', type: 'XX', size: 0, material: 'P1' },
      { row: 4, tag: 'A1-9999-W01', line: 'A1-9999', type: 'SW', size: 2, material: '' },
    ];
    const issues = checkWeldList(rows, { lines: new Set(['A1-1001']), spools: new Set(['S1']) });
    expect(issues.map((i) => `${i.row}:${i.field}:${i.code}:${i.level}`)).toEqual([
      '3:tag:duplicate:2:error', '3:type:unknown-type:error', '3:size:not-positive:error', '3:spool:unknown-spool:warning', '4:line:unknown-line:error', '4:material:required:error']);
  });
  it('§2 / E23: a revision lists what changed; a weld already welded with a new size or material is red', () => {
    const d = diffWelds([{ tag: 'W1', size: 6, material: 'P1', welded: true }, { tag: 'W2', size: 4, material: 'P1', welded: false }, { tag: 'W3', size: 2, material: 'P1', welded: true }],
      [{ row: 2, tag: 'W1', line: 'L', type: 'BW', size: 8, material: 'P1' }, { row: 3, tag: 'W2', line: 'L', type: 'BW', size: 4, material: 'P5' }, { row: 4, tag: 'W4', line: 'L', type: 'BW', size: 2, material: 'P1' }]);
    expect(d).toEqual({ added: ['W4'], removed: [{ tag: 'W3', welded: true }], changed: [{ tag: 'W1', red: true }, { tag: 'W2', red: false }] });
  });
  it('§7.5 / E24: 10 welds of 6" and 5 of 2" are 70 diameter-inches; 4 of 6" welded are 24 (34.29 %)', () => {
    const welds = [...Array.from({ length: 10 }, (_, i) => ({ size: 6, done: i < 4 })), ...Array.from({ length: 5 }, () => ({ size: 2, done: false }))];
    expect(diameterInches(welds)).toEqual({ total: 70, done: 24, percent: 34.29 });
    expect(diameterInches([])).toEqual({ total: 0, done: 0, percent: 0 });
  });
});

describe('NDT selection WF-4b (WORK-FRONTS-WF4.md §4, §7.2, §7.3; E19, E20)', async () => {
  const { ndtSelect, ndtOrder, repairRate } = await import('../src/pipe-welding');
  const lot = 'A1|W-07|BW';
  const welds = (n: number) => Array.from({ length: n }, (_, i) => `W-07-${String(i + 1).padStart(2, '0')}`);
  it('§7.2 / E19: 23 welds at 10 % → 3 picked, always the same three; up to 30 none more; the 31st adds one', () => {
    const a = ndtSelect(lot, 10, welds(23), []);
    expect(a.quota).toBe(3);
    expect(a.picks.every((p) => p.reason === 'random')).toBe(true);
    expect(ndtSelect(lot, 10, [...welds(23)].reverse(), []).picks).toEqual(a.picks);
    const rec = a.picks.map((p) => ({ tag: p.tag, reason: 'random' as const, result: null }));
    expect(ndtSelect(lot, 10, welds(30), rec).picks).toEqual([]);
    const b = ndtSelect(lot, 10, welds(31), rec);
    expect(b.quota).toBe(4);
    expect(b.picks).toHaveLength(1);
    expect(rec.map((r) => r.tag)).not.toContain(b.picks[0]!.tag);
    /* another lot orders the same tags differently */
    expect(ndtOrder('A1|W-12|BW', welds(23))).not.toEqual(ndtOrder(lot, welds(23)));
  });
  it('at least one weld per lot; no share, none; 100 % takes all', () => {
    expect(ndtSelect(lot, 5, welds(3), []).quota).toBe(1);
    expect(ndtSelect(lot, 0, welds(10), []).picks).toEqual([]);
    expect(ndtSelect(lot, 100, welds(4), []).picks).toHaveLength(4);
    expect(ndtSelect(lot, 10, [], []).quota).toBe(0);
  });
  it('§7.3 / E20: a rejected random weld calls two tracers of the same lot; a rejected tracer calls the whole lot', () => {
    const first = ndtSelect(lot, 10, welds(23), []).picks.map((p) => ({ tag: p.tag, reason: 'random' as const, result: 'accept' as 'accept' | 'reject' }));
    first[1]!.result = 'reject';
    const t = ndtSelect(lot, 10, welds(23), first);
    expect(t.picks.map((p) => p.reason)).toEqual(['tracer', 'tracer']);
    expect(t.picks.every((p) => p.for === first[1]!.tag)).toBe(true);
    const withTracers = [...first, ...t.picks.map((p, i) => ({ tag: p.tag, reason: 'tracer' as const, for: p.for, result: (i === 0 ? 'accept' : 'reject') as 'accept' | 'reject' }))];
    expect(ndtSelect(lot, 10, welds(23), [...first, ...t.picks.map((p) => ({ tag: p.tag, reason: 'tracer' as const, for: p.for, result: null }))]).picks).toEqual([]);
    const all = ndtSelect(lot, 10, welds(23), withTracers);
    expect(all.escalated).toBe(true);
    expect(all.picks).toHaveLength(23 - 5);
    expect(all.picks.every((p) => p.reason === 'full')).toBe(true);
    expect(ndtSelect(lot, 10, welds(23), withTracers, { extra: 2, escalateAll: false }).picks).toEqual([]);
  });
  it('§7.3: repair rate by count; 1 of 3 is 33.33 %, above 5 % warns', () => {
    expect(repairRate([{ stamp: 'W-07', result: 'accept' }, { stamp: 'W-07', result: 'reject' }, { stamp: 'W-07', result: 'accept' }, { stamp: 'W-12', result: 'accept' }], 5))
      .toEqual([{ stamp: 'W-07', tested: 3, rejected: 1, rate: 33.33, warn: true }, { stamp: 'W-12', tested: 1, rejected: 0, rate: 0, warn: false }]);
  });
});

describe('test pack WF-4c (WORK-FRONTS-WF4.md §5, §7.4; E21, E22)', async () => {
  const { packReadiness, pressureVerdict } = await import('../src/pipe-welding');
  const done = (tag: string) => ({ tag, state: 'welded' as const, missing: [], ndtOpen: false, pwhtNeeded: false, pwhtDone: false });
  it('§7.4 / E21: 39 complete and W-1002-07 with its examination open: not ready, saying so; once accepted, ready', () => {
    const welds = [...Array.from({ length: 39 }, (_, i) => done(`W-${i}`)), { ...done('W-1002-07'), ndtOpen: true }];
    expect(packReadiness(welds, 0)).toEqual({ ready: false, gaps: [{ tag: 'W-1002-07', gap: 'ndt' }], punchAOpen: 0, empty: false });
    expect(packReadiness(welds.map(() => done('x')), 0).ready).toBe(true);
  });
  it('every gap is named: not welded, under repair, parts missing, heat treatment; an open punch A or an empty pack is not ready', () => {
    const r = packReadiness([{ ...done('A'), state: 'planned' }, { ...done('B'), state: 'repair', ndtOpen: true }, { ...done('C'), missing: ['VT'] }, { ...done('D'), pwhtNeeded: true }, { ...done('E'), pwhtNeeded: true, pwhtDone: true }], 0);
    expect(r.gaps).toEqual([{ tag: 'A', gap: 'not-welded' }, { tag: 'B', gap: 'repair' }, { tag: 'B', gap: 'ndt' }, { tag: 'C', gap: 'steps', detail: 'VT' }, { tag: 'D', gap: 'pwht' }]);
    expect(packReadiness([done('A')], 1).ready).toBe(false);
    expect(packReadiness([], 0)).toMatchObject({ ready: false, empty: true });
  });
  it('§7.4 / E22: 14 bar under a class of 15 is refused; 15 passes; the hold time counts; no class pressure, no test', () => {
    expect(pressureVerdict({ testBar: 15, holdMin: 30 }, { bar: 14, minutes: 60 })).toBe('low-pressure');
    expect(pressureVerdict({ testBar: 15, holdMin: 30 }, { bar: 15, minutes: 30 })).toBeNull();
    expect(pressureVerdict({ testBar: 15, holdMin: 30 }, { bar: 16, minutes: 20 })).toBe('short-hold');
    expect(pressureVerdict({ testBar: null, holdMin: null }, { bar: 16, minutes: 20 })).toBe('no-class-pressure');
    expect(pressureVerdict({ testBar: 15, holdMin: null }, { bar: 15, minutes: 1 })).toBeNull();
  });
});

describe('AUD-RD #13 arc energy and first-pass yield', async () => {
  const { arcEnergy, integratedArcEnergy, firstPassYield } = await import('../src/pipe-welding');
  it('steady: 20 V, 100 A, 100 mm in 60 s → 100 mm/min, 1.2 kJ/mm of arc energy (not heat input)', () => {
    expect(arcEnergy({ volts: 20, amps: 100, lengthMm: 100, seconds: 60 })).toBe(1.2);
    expect(arcEnergy({ volts: 20, amps: 100, lengthMm: 0, seconds: 60 })).toBeNull();
    expect(arcEnergy({ volts: 20, amps: 100, lengthMm: 100, seconds: -1 })).toBeNull();
    expect(arcEnergy({ volts: Number.NaN, amps: 100, lengthMm: 100, seconds: 60 })).toBeNull();
  });
  it('pulsed: (10 V, 100 A) and (30 V, 200 A) for 1 s each over 10 mm → 0.7 kJ/mm integrated, where the means would say 0.6', () => {
    expect(integratedArcEnergy([{ volts: 10, amps: 100, seconds: 1 }, { volts: 30, amps: 200, seconds: 1 }], 10)).toBe(0.7);
    expect(arcEnergy({ volts: 20, amps: 150, lengthMm: 10, seconds: 2 })).toBe(0.6);
    expect(integratedArcEnergy([{ volts: 10, amps: 100, seconds: 0 }], 10)).toBeNull();
    expect(integratedArcEnergy([], 10)).toBeNull();
  });
  it('first-pass yield counts each weld once, by its first result: 9 of 10 → 90 %', () => {
    const r = [...Array.from({ length: 9 }, (_, i) => ({ tag: `W${i}`, result: 'accept' as const })), { tag: 'W9', result: 'reject' as const }, { tag: 'W9', result: 'accept' as const }];
    expect(firstPassYield(r)).toBe(90);
    expect(firstPassYield([])).toBeNull();
  });
});

describe('AUD-RD #17 coverage and shortfall', async () => {
  const { ndtCoverage, ndtSelect } = await import('../src/pipe-welding');
  it('population 100, 20 required, 18 examined (16 accepted, 2 rejected): coverage 18 %, completion 90 %, first acceptance 88.89 %; two more obligations: 81.82 %; a retest adds no coverage', () => {
    const rec = [...Array.from({ length: 16 }, (_, i) => ({ tag: `A${i}`, reason: 'random' as const, result: 'accept' as const })), { tag: 'R1', reason: 'random' as const, result: 'reject' as const }, { tag: 'R2', reason: 'random' as const, result: 'reject' as const }, { tag: 'P1', reason: 'random' as const, result: null }, { tag: 'P2', reason: 'random' as const, result: null }];
    expect(ndtCoverage(100, rec)).toMatchObject({ coverage: 18, completion: 90, firstAcceptance: 88.89, required: 20, examined: 18 });
    const more = [...rec, { tag: 'T1', reason: 'tracer' as const, result: null }, { tag: 'T2', reason: 'tracer' as const, result: null }];
    expect(ndtCoverage(100, more).completion).toBe(81.82);
    expect(ndtCoverage(100, [...rec, { tag: 'R1', reason: 'repair', result: 'accept' }]).coverage).toBe(18);
    expect(ndtCoverage(0, []).coverage).toBeNull();
  });
  it('a lot too small for the two tracers a reject calls is an exception, never silent', () => {
    const r = ndtSelect('L', 10, ['W1', 'W2'], [{ tag: 'W1', reason: 'random', result: 'reject' }]);
    expect(r.picks.map((p) => p.tag)).toEqual(['W2']);
    expect(r.shortfall).toEqual([{ for: 'W1', missing: 1 }]);
  });
});

describe('AUD-RD #24 reinstatement before release', async () => {
  const { packRelease } = await import('../src/pipe-welding');
  it('a passed test with a blind not yet verified is not released; all verified releases; a failed or open pack never', () => {
    const items = [{ ref: 'BL-1', reinstated: true, verified: true }, { ref: 'BL-2', reinstated: true, verified: false }, { ref: 'V-3', reinstated: false, verified: false }];
    expect(packRelease('passed', items)).toEqual({ issue: 'items-open', open: ['BL-2', 'V-3'], verified: 1, total: 3 });
    expect(packRelease('passed', items.map((i) => ({ ...i, reinstated: true, verified: true })))).toMatchObject({ issue: null, verified: 3 });
    expect(packRelease('failed', []).issue).toBe('not-passed');
    expect(packRelease('open', []).issue).toBe('not-passed');
    expect(packRelease('passed', []).issue).toBeNull();
  });
});

describe('pack readiness and the undecided heat treatment (AUD-RD #29, D3)', () => {
  it('a welded weld whose need is unknown is a gap until decided or treated', () => {
    const w = { tag: 'W1', state: 'welded' as const, missing: [], ndtOpen: false, pwhtNeeded: false, pwhtDone: false };
    expect(packReadiness([{ ...w, pwhtUndecided: true }], 0).gaps).toEqual([{ tag: 'W1', gap: 'pwht-undecided' }]);
    expect(packReadiness([w], 0).ready).toBe(true);
  });
});
