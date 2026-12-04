import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { depreciationLines, disposalLines, nextDepreciation, type AssetTerms } from '../src/fixed-assets';

/* run a schedule to its end: the amounts of every period */
const schedule = (a: AssetTerms, decimals: number, max = 400) => {
  const out: string[] = []; let done = new Decimal(0);
  for (let i = 0; i < max; i++) { const v = nextDepreciation(a, i, done.toString(), decimals); if (new Decimal(v).isZero()) break; out.push(v); done = done.plus(v); }
  return out;
};

describe('fixed assets (ADR-073)', () => {
  it('straight line: equal parts over the life, the last takes the remainder; the total is cost minus residual exactly', () => {
    const s = schedule({ cost: '1000', residual: '100', method: 'straight', lifeMonths: 7, rate: null }, 0);
    expect(s).toEqual(['129', '129', '129', '129', '129', '129', '126']);
    expect(s.reduce((x, y) => x + Number(y), 0)).toBe(900);
    expect(schedule({ cost: '1000', residual: '0', method: 'straight', lifeMonths: 3, rate: null }, 0)).toEqual(['333', '333', '334']);
    const car = schedule({ cost: '1200000000', residual: '0', method: 'straight', lifeMonths: 60, rate: null }, 0);
    expect(car.length).toBe(60); expect(car[0]).toBe('20000000');
  });
  it('declining balance: a twelfth of the yearly rate on what is left, never below the residual', () => {
    const a: AssetTerms = { cost: '1200000', residual: '100000', method: 'declining', lifeMonths: null, rate: '25' };
    expect(nextDepreciation(a, 0, '0', 0)).toBe('25000');
    expect(nextDepreciation(a, 1, '25000', 0)).toBe('24479');
    const s = schedule(a, 0, 2000);
    expect(s.reduce((x, y) => x.plus(y), new Decimal(0)).toString()).toBe('1100000');
  });
  it('nothing when fully depreciated, without a life or a rate', () => {
    expect(nextDepreciation({ cost: '100', residual: '0', method: 'straight', lifeMonths: 10, rate: null }, 12, '100', 0)).toBe('0');
    expect(nextDepreciation({ cost: '100', residual: '0', method: 'straight', lifeMonths: null, rate: null }, 0, '0', 0)).toBe('0');
    expect(depreciationLines('0', { account: '611303', details: [] }, '121103', null)).toEqual([]);
    expect(depreciationLines('500', { account: '611303', details: ['U-1'] }, '121103', null).map((l) => [l.account, l.details[0], l.debit, l.credit])).toEqual([['611303', 'U-1', '500', '0'], ['121103', null, '0', '500']]);
  });
  it('disposal: cost and accumulated out, proceeds in; above book value a gain, below a loss, scrapping a loss of the book value', () => {
    const base = { cost: '1000', accumulated: '700', assetAccount: '121004', accumulatedAccount: '121103', proceedsAccount: '111001', gainAccount: '621102', lossAccount: '621102' };
    const sold = disposalLines({ ...base, proceeds: '400' }, 0, null);
    expect(sold.result).toBe('100');
    expect(sold.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['121103', '700', '0'], ['111001', '400', '0'], ['121004', '0', '1000'], ['621102', '0', '100']]);
    expect(disposalLines({ ...base, proceeds: '250' }, 0, null).lines.at(-1)).toMatchObject({ account: '621102', debit: '50' });
    const scrap = disposalLines({ ...base, proceeds: '0', proceedsAccount: null }, 0, null);
    expect(scrap.result).toBe('-300');
    expect(scrap.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['121103', '700', '0'], ['121004', '0', '1000'], ['621102', '300', '0']]);
  });
});
