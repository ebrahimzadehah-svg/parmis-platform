import { describe, expect, it } from 'vitest';
import { completeUnits, creditProgress, expandTagRange, outOfSequence, stagedUnits, tagCount, type CellDone, type Component } from '../src/measurement';

/* research PROGRESS-TO-PAYMENT §7.1: block B3, 10 rows × 10 tables; columns 50, rails 30, purlins 20 (purlins hold point) */
const comps: Component[] = [{ id: 'col', code: 'COL', holdPoint: false, seq: 1 }, { id: 'rail', code: 'RAIL', holdPoint: false, seq: 2 }, { id: 'pur', code: 'PUR', holdPoint: true, seq: 3 }];
const key = (row: number, t: number) => `B3-R${row}-T${t}`;
const cells: CellDone[] = [];
for (let r = 1; r <= 10; r++) for (let t = 1; t <= 10; t++) {
  if (r <= 8) cells.push({ componentId: 'col', key: key(r, t), done: true, accepted: false });
  if (r <= 6) cells.push({ componentId: 'rail', key: key(r, t), done: true, accepted: false });
  if (r <= 5) cells.push({ componentId: 'pur', key: key(r, t), done: true, accepted: r <= 4 });
}

describe('the solar tables (scenario 7.1)', () => {
  it('physical progress 66 % by credit weights; unaccepted purlins earn nothing', () => {
    expect(creditProgress(comps, { col: 50, rail: 30, pur: 20 }, 100, cells).toString()).toBe('66');
  });
  it('unit-complete: 40 tables (all three components done and accepted at the same table), never min of totals (50)', () => {
    expect(completeUnits(comps, cells)).toBe(40);
  });
  it('staged 40 / 30 / 30: 62 equivalent tables', () => {
    expect(stagedUnits(comps, { col: 40, rail: 30, pur: 30 }, cells).toString()).toBe('62');
  });
  it('purlins of row 7 without rails: the units stay 40 and the site is warned of the sequence', () => {
    const more = [...cells, ...Array.from({ length: 10 }, (_, t) => ({ componentId: 'pur', key: key(7, t + 1), done: true, accepted: true }))];
    expect(completeUnits(comps, more)).toBe(40);
    expect(outOfSequence(comps, more).filter((x) => x.key.startsWith('B3-R7-')).length).toBe(10);
  });
  it('a later report of a cell without the tick does not undo a cell done to date (a correction is explicit)', () => {
    const one: CellDone[] = [{ componentId: 'col', key: 'K1', done: true, accepted: false }, { componentId: 'rail', key: 'K1', done: true, accepted: false }, { componentId: 'pur', key: 'K1', done: true, accepted: true }, { componentId: 'col', key: 'K1', done: false, accepted: false }];
    expect(completeUnits(comps, one)).toBe(1);
  });
  it('a cell reported twice counts once', () => {
    expect(completeUnits(comps, [...cells, ...cells])).toBe(40);
  });
});

describe('tags (research §11, scenario 7.7)', () => {
  it('a range expands with its padding; the count comes from the register, a duplicate once, an unknown tag apart', () => {
    expect(expandTagRange('PT-1001..1012')).toHaveLength(12);
    expect(expandTagRange('PT-0098..0101')).toEqual(['PT-0098', 'PT-0099', 'PT-0100', 'PT-0101']);
    const reg = new Set(expandTagRange('PT-1001..1040'));
    expect(tagCount(['PT-1005', 'PT-1005', 'PT-1006', 'PT-9999'], reg)).toEqual({ count: 2, unknown: ['PT-9999'] });
  });
  it('40 transmitters, steps 40/20/20/10/10 (30, 20, 20, 10, 8 done) give 54.5 % of the WBS weight 2,500 = 1,362.5', () => {
    const steps: Component[] = [{ id: 's1', code: 'INST', holdPoint: false, seq: 1 }, { id: 's2', code: 'TUBE', holdPoint: false, seq: 2 }, { id: 's3', code: 'CABLE', holdPoint: false, seq: 3 }, { id: 's4', code: 'CAL', holdPoint: false, seq: 4 }, { id: 's5', code: 'LOOP', holdPoint: true, seq: 5 }];
    const w = { s1: 40, s2: 20, s3: 20, s4: 10, s5: 10 };
    const tags = expandTagRange('PT-1001..1040');
    const c: CellDone[] = [];
    const done = { s1: 30, s2: 20, s3: 20, s4: 10, s5: 8 } as Record<string, number>;
    for (const s of steps) tags.slice(0, done[s.id]).forEach((t) => c.push({ componentId: s.id, key: t, done: true, accepted: true }));
    const pct = creditProgress(steps, w, 40, c);
    expect(pct.toString()).toBe('54.5');
    expect(pct.div(100).times(2500).toString()).toBe('1362.5');
  });
});
