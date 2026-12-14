import { describe, expect, it } from 'vitest';

describe('procurement: a hire line unit (E-09 audit EXT-05)', () => {
  it('reads hour, day and month in three languages; anything else is no hire unit', async () => {
    const { hireUnitOf } = await import('../src/procurement');
    expect(['h', 'Hour', 'ساعت', 'heure'].map(hireUnitOf)).toEqual(['hour', 'hour', 'hour', 'hour']);
    expect(['day', 'روز', 'jour'].map(hireUnitOf)).toEqual(['day', 'day', 'day']);
    expect(['month', 'ماه', 'mois'].map(hireUnitOf)).toEqual(['month', 'month', 'month']);
    expect(hireUnitOf('m3')).toBeNull();
  });
});
