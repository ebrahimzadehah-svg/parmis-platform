import { describe, expect, it } from 'vitest';
import { acceptanceGrid, acceptedCells, cellKey, requestClash, type KeyedInspection } from './quality-cells';

const tables = (rows: number[]) => rows.flatMap((r) => Array.from({ length: 10 }, (_, i) => `R${r}-T${i + 1}`));
const ins = (id: string, componentId: string | null, places: string[], state: KeyedInspection['state'], result: KeyedInspection['result'], at: string): KeyedInspection => ({ id, componentId, places, state, result, requestedAt: at, inspectedAt: state === 'inspected' ? at : null });

describe('acceptance by location and component (Q-x)', () => {
  it('§7.1 solar tables: purlins done on rows 1-5, accepted on rows 1-4: 40 accepted, 10 waiting', () => {
    const places = tables([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const g = acceptanceGrid({
      components: [{ id: 'post', holdPoint: false }, { id: 'rail', holdPoint: false }, { id: 'purlin', holdPoint: true }],
      places,
      done: [...tables([1, 2, 3, 4, 5, 6, 7, 8]).map((p) => ({ componentId: 'post', place: p })), ...tables([1, 2, 3, 4, 5, 6]).map((p) => ({ componentId: 'rail', place: p })), ...tables([1, 2, 3, 4, 5]).map((p) => ({ componentId: 'purlin', place: p }))],
      inspections: [ins('i1', 'purlin', tables([1, 2, 3, 4]), 'inspected', 'accepted', '2027-05-01T10:00:00Z')],
    });
    expect(g.counts.accepted).toBe(40);
    expect(g.counts.waiting).toBe(10);
    expect(g.waiting.purlin).toEqual(tables([5]));
    expect(g.cells[cellKey('purlin', 'R5-T1')]).toBe('done');
    expect(g.cells[cellKey('purlin', 'R7-T1')]).toBe('none');
    /* a component without a hold point never waits */
    expect(g.waiting.post).toBeUndefined();
  });
  it('§7.5 spools: tested 80, accepted 70; the latest result decides a cell', () => {
    const sp = Array.from({ length: 80 }, (_, i) => `SP-${String(i + 1).padStart(3, '0')}`);
    const insps = [
      ins('a', 'test', sp.slice(0, 75), 'inspected', 'accepted', '2027-05-01T10:00:00Z'),
      ins('b', 'test', sp.slice(70, 75), 'inspected', 'rejected', '2027-05-02T10:00:00Z'), /* five taken back */
      ins('c', 'test', sp.slice(75, 80), 'requested', null, '2027-05-03T10:00:00Z'),
    ];
    expect(acceptedCells(insps).size).toBe(70);
    const g = acceptanceGrid({ components: [{ id: 'test', holdPoint: true }], places: sp, done: sp.map((p) => ({ componentId: 'test', place: p })), inspections: insps });
    expect(g.counts).toMatchObject({ accepted: 70, rejected: 5, requested: 5, waiting: 5 });
    /* a rejected cell accepted later is accepted again */
    expect(acceptedCells([...insps, ins('d', 'test', sp.slice(70, 75), 'inspected', 'accepted-with-comments', '2027-05-04T10:00:00Z')]).size).toBe(75);
  });
  it('a cancelled request counts for nothing; a request may not repeat an accepted or waiting cell, a rejected one may', () => {
    const insps = [ins('a', null, ['L1', 'L2'], 'inspected', 'accepted', '2027-05-01T10:00:00Z'), ins('b', null, ['L3'], 'requested', null, '2027-05-02T10:00:00Z'), ins('c', null, ['L4'], 'cancelled', null, '2027-05-02T10:00:00Z'), ins('d', null, ['L5'], 'inspected', 'rejected', '2027-05-02T10:00:00Z')];
    expect(requestClash(insps, null, ['L1', 'L3', 'L4', 'L5', 'L6'])).toEqual({ accepted: ['L1'], requested: ['L3'] });
    const g = acceptanceGrid({ components: [], places: ['L1', 'L4'], done: [{ componentId: null, place: 'L4' }], inspections: insps });
    expect(g.cells[cellKey(null, 'L4')]).toBe('done');
    expect(g.counts.waiting).toBe(1);
    /* an accepted cell stays accepted while a later request on it waits */
    expect(acceptedCells([...insps, ins('e', null, ['L1'], 'requested', null, '2027-05-05T10:00:00Z')]).has(cellKey(null, 'L1'))).toBe(true);
  });
  it('QX-01: an accepted weld found faulty later: an open nonconformity holds the cell, a re-inspection may be asked and its rejection takes the credit back', () => {
    const acc = [ins('a', 'weld', ['SP-007', 'SP-008'], 'inspected', 'accepted', '2027-03-01T10:00:00Z')];
    expect(acceptedCells(acc).has(cellKey('weld', 'SP-007'))).toBe(true);
    /* the radiography defect: a nonconformity on SP-007 */
    const holds = [{ componentId: 'weld', places: ['SP-007'] }];
    expect(acceptedCells(acc, holds).has(cellKey('weld', 'SP-007'))).toBe(false);
    expect(acceptedCells(acc, holds).has(cellKey('weld', 'SP-008'))).toBe(true);
    const g = acceptanceGrid({ components: [{ id: 'weld', holdPoint: true }], places: ['SP-007', 'SP-008'], done: [], inspections: acc, holds });
    expect(g.cells[cellKey('weld', 'SP-007')]).toBe('ncr');
    expect(g.counts).toMatchObject({ accepted: 1, ncr: 1 });
    /* a re-inspection of an accepted cell is no clash; a plain request still is */
    expect(requestClash(acc, 'weld', ['SP-007'])).toEqual({ accepted: ['SP-007'], requested: [] });
    expect(requestClash(acc, 'weld', ['SP-007'], true)).toEqual({ accepted: [], requested: [] });
    const re = [...acc, ins('b', 'weld', ['SP-007'], 'requested', null, '2027-03-20T10:00:00Z')];
    expect(requestClash(re, 'weld', ['SP-007'], true)).toEqual({ accepted: [], requested: ['SP-007'] });
    /* a request waiting on another part of the same place is no clash */
    expect(requestClash(re, 'grind', ['SP-007'])).toEqual({ accepted: [], requested: [] });
    const rej = [...acc, ins('b', 'weld', ['SP-007'], 'inspected', 'rejected', '2027-03-21T10:00:00Z')];
    expect(acceptedCells(rej).has(cellKey('weld', 'SP-007'))).toBe(false);
  });
});
