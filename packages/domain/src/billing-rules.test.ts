import { describe, expect, it } from 'vitest';
import { billable, mergedLength, type BillingPlace } from './billing-rules';
import { cellKey } from './quality-cells';

const rows = (r: number[]) => r.flatMap((x) => Array.from({ length: 10 }, (_, i) => `R${x}-T${i + 1}`));
const cells = (part: string, places: string[]) => places.map((p) => cellKey(part, p));
const P = (ids: string[]): BillingPlace[] => ids.map((id) => ({ id }));

describe('what a contract line bills from the site (F-11b-0)', () => {
  const tables = P(rows([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
  const parts = [{ id: 'post', holdPoint: false }, { id: 'rail', holdPoint: false }, { id: 'purlin', holdPoint: true }];
  const done = new Set([...cells('post', rows([1, 2, 3, 4, 5, 6, 7, 8])), ...cells('rail', rows([1, 2, 3, 4, 5, 6])), ...cells('purlin', rows([1, 2, 3, 4, 5]))]);
  const accepted = new Set(cells('purlin', rows([1, 2, 3, 4])));
  it('§7.1 solar tables: unit-complete bills the 40 complete and accepted tables; staged 40/30/30 bills 62', () => {
    expect(billable({ rule: 'unit-complete', parts, places: tables, done, accepted }).quantity).toBe(40);
    expect(billable({ rule: 'staged', parts, places: tables, done, accepted, shares: { post: 0.4, rail: 0.3, purlin: 0.3 } }).quantity).toBe(62);
    expect(billable({ rule: 'unit-complete', parts, places: tables, done, accepted }).waitingAcceptance).toBe(10);
  });
  it('§7.1 trap: purlins on row 7 without rails do not make a complete table', () => {
    const more = new Set([...done, ...cells('purlin', rows([7]))]);
    const acc = new Set([...accepted, ...cells('purlin', rows([7]))]);
    expect(billable({ rule: 'unit-complete', parts, places: tables, done: more, accepted: acc }).quantity).toBe(40);
  });
  it('§7.3 road: sub-base measured on merged stretches (an overlap counts once): 4.5 km × 3,000 = 13,500 m³; asphalt on accepted stretches only: 2.5 × 1,200 = 3,000 t', () => {
    const sub: BillingPlace[] = [{ id: 's1', from: 0, to: 1 }, { id: 's2', from: 1, to: 2 }, { id: 's3', from: 2, to: 3 }, { id: 's4', from: 3, to: 4 }, { id: 's5', from: 4, to: 4.5 }, { id: 's6', from: 4, to: 4.5 }];
    const subDone = new Set(sub.map((p) => cellKey(null, p.id)));
    expect(billable({ rule: 'measured', parts: [], places: sub, done: subDone, accepted: new Set(), factor: 3000 }).quantity).toBe(13500);
    const asp: BillingPlace[] = [{ id: 'a1', from: 0, to: 1 }, { id: 'a2', from: 1, to: 2 }, { id: 'a3', from: 2, to: 2.5 }, { id: 'a4', from: 2.5, to: 3 }];
    const aspDone = new Set(asp.map((p) => cellKey('asphalt', p.id)));
    const aspAcc = new Set(['a1', 'a2', 'a3'].map((p) => cellKey('asphalt', p)));
    const r = billable({ rule: 'measured-accepted', parts: [{ id: 'asphalt', holdPoint: true }], places: asp, done: aspDone, accepted: aspAcc, factor: 1200 });
    expect(r.quantity).toBe(3000);
    expect(r.waitingAcceptance).toBe(1);
    expect(mergedLength([{ id: 'x', from: 4.5, to: 4 }, { id: 'y', from: 4.2, to: 5 }])).toBe(1);
  });
  it('§7.5 spools: installed 120, welded 100, tested 80 of which 70 accepted: unit-complete 70; staged 40/40/20 = 102', () => {
    const sp = P(Array.from({ length: 300 }, (_, i) => `SP-${String(i + 1).padStart(3, '0')}`));
    const ids = sp.map((p) => p.id);
    const parts5 = [{ id: 'inst', holdPoint: false }, { id: 'weld', holdPoint: false }, { id: 'test', holdPoint: true }];
    const d = new Set([...cells('inst', ids.slice(0, 120)), ...cells('weld', ids.slice(0, 100)), ...cells('test', ids.slice(0, 80))]);
    const a = new Set(cells('test', ids.slice(0, 70)));
    expect(billable({ rule: 'unit-complete', parts: parts5, places: sp, done: d, accepted: a }).quantity).toBe(70);
    expect(billable({ rule: 'staged', parts: parts5, places: sp, done: d, accepted: a, shares: { inst: 0.4, weld: 0.4, test: 0.2 } }).quantity).toBe(102);
    expect(billable({ rule: 'unit-complete', parts: parts5, places: sp, done: d, accepted: a }).waitingAcceptance).toBe(10);
  });
  it('audit BIL-01..04: a hold point is never paid unaccepted, even by measure; shares must cover every part and add to 1; mixed places are refused; measured-accepted shows every part waiting', () => {
    const places: BillingPlace[] = [{ id: 'k1', from: 0, to: 1 }, { id: 'k2', from: 1, to: 2 }];
    const held = [{ id: 'conc', holdPoint: true }];
    const d = new Set(['k1', 'k2'].map((p) => cellKey('conc', p))); const a = new Set([cellKey('conc', 'k1')]);
    expect(billable({ rule: 'measured', parts: held, places, done: d, accepted: a, factor: 10 }).quantity).toBe(10);
    expect(billable({ rule: 'staged', parts, places: tables, done, accepted, shares: { post: 0.4, rail: 0.3 } })).toMatchObject({ quantity: 0, issues: ['shares-incomplete'] });
    expect(billable({ rule: 'staged', parts, places: tables, done, accepted, shares: { post: 0.5, rail: 0.3, purlin: 0.3 } }).issues).toEqual(['shares-incomplete']);
    expect(billable({ rule: 'measured', parts: [], places: [...places, { id: 'plain' }], done: new Set(), accepted: new Set() }).issues).toEqual(['mixed-places']);
    const free = [{ id: 'grade', holdPoint: false }];
    const fd = new Set(['k1', 'k2'].map((p) => cellKey('grade', p)));
    expect(billable({ rule: 'measured-accepted', parts: free, places, done: fd, accepted: new Set(), factor: 1 })).toMatchObject({ quantity: 0, waitingAcceptance: 2, issues: [] });
  });
});
