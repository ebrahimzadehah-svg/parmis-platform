import { describe, expect, it } from 'vitest';
import { carryAllocations, chequeSettles, chequeStepReleases } from '../src/treasury';

describe('cheques settle invoices (F-9n, audit AU-E1)', () => {
  it('a standing cheque settles; a bounced, returned, cancelled or replaced one does not', () => {
    expect(['in-hand', 'in-collection', 'cleared', 'endorsed', 'issued'].every((s) => chequeSettles(s as never))).toBe(true);
    expect(['bounced', 'returned', 'cancelled', 'replaced'].some((s) => chequeSettles(s as never))).toBe(false);
  });
  it('bounce, return and cancel release the allocations; other steps keep them', () => {
    expect(['bounce', 'return', 'cancel'].every((s) => chequeStepReleases(s as never))).toBe(true);
    expect(['deposit', 'clear', 'endorse', 'unendorse', 'replace'].some((s) => chequeStepReleases(s as never))).toBe(false);
  });
  it('a replacing cheque takes the allocations up to its amount, oldest first; the rest are released', () => {
    const a = [{ inv: 'A', amount: '600' }, { inv: 'B', amount: '400' }];
    expect(carryAllocations(a, '1000')).toEqual({ keep: a, release: [] });
    expect(carryAllocations(a, '700')).toEqual({ keep: [{ inv: 'A', amount: '600' }, { inv: 'B', amount: '100' }], release: [{ inv: 'B', amount: '300' }] });
    expect(carryAllocations(a, '500')).toEqual({ keep: [{ inv: 'A', amount: '500' }], release: [{ inv: 'A', amount: '100' }, { inv: 'B', amount: '400' }] });
  });
});
