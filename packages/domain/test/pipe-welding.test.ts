import { describe, expect, it } from 'vitest';
import { checkWeldList, diameterInches, diffWelds, qualCheck } from '../src/pipe-welding';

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
