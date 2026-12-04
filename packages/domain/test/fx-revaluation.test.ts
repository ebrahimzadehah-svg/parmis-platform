import { describe, expect, it } from 'vitest';
import { fxAdjustments, fxVoucherLines, signedFx } from '../src/fx-revaluation';

/* a USD bank account holding 150 USD booked at 15,000,000 and a USD payable of 50 USD booked at 5,000,000 */
const positions = [
  { account: '111002', details: [], currency: 'USD', fx: '150', book: '15000000' },
  { account: '211003', details: ['S-1'], currency: 'USD', fx: '-50', book: '-5000000' },
];

describe('foreign-currency revaluation (ADR-072)', () => {
  it('the currency balance at the new rate gives the target; the difference is the adjustment', () => {
    const r = fxAdjustments(positions, { USD: '120000' }, 0);
    expect(r.items.map((x) => [x.account, x.target, x.adjustment])).toEqual([['111002', '18000000', '3000000'], ['211003', '-6000000', '-1000000']]);
  });
  it('a missing rate is named and nothing is computed', () => {
    expect(fxAdjustments([...positions, { account: '111004', details: [], currency: 'EUR', fx: '10', book: '1' }], { USD: '120000' }, 0)).toEqual({ items: [], missing: ['EUR'] });
  });
  it('one account for gains and losses (Iran): the net; two accounts (France): each on its own', () => {
    const items = fxAdjustments(positions, { USD: '120000' }, 0).items;
    expect(fxVoucherLines(items, '621101', '621101', 0, null).map((l) => [l.account, l.details[0], l.debit, l.credit])).toEqual([['111002', null, '3000000', '0'], ['211003', 'S-1', '0', '1000000'], ['621101', null, '0', '2000000']]);
    expect(fxVoucherLines(items, '766000', '666000', 0, null).map((l) => [l.account, l.debit, l.credit])).toEqual([['111002', '3000000', '0'], ['211003', '0', '1000000'], ['766000', '0', '3000000'], ['666000', '1000000', '0']]);
  });
  it('at the rate already booked nothing is made; the stored amount takes the line\'s side', () => {
    expect(fxVoucherLines(fxAdjustments(positions, { USD: '100000' }, 0).items, '621101', '621101', 0, null)).toEqual([]);
    expect(signedFx('0', '5000000', '50')).toBe('-50');
    expect(signedFx('10', '0', '1')).toBe('1');
  });
  it('a fall of the rate is a loss on the asset and a gain on the liability, rounded to the book', () => {
    const items = fxAdjustments(positions, { USD: '99999.5' }, 0).items;
    expect(items.map((x) => x.adjustment)).toEqual(['-75', '25']);
  });
});
