import { describe, expect, it } from 'vitest';
import { summarizeVoucher } from '../src/voucher-print';

const parent = (a: string) => a.slice(0, 4);

describe('voucher printed in summary (GL-14)', () => {
  it('adds the lines of one parent account and one side, in order of appearance', () => {
    const s = summarizeVoucher([
      { account: '511101', debit: '100', credit: '0' }, { account: '211001', debit: '0', credit: '250' },
      { account: '511102', debit: '150', credit: '0' }, { account: '211002', debit: '0', credit: '0' },
    ], parent);
    expect(s).toEqual([{ account: '5111', debit: '250', credit: '0', lines: 2 }, { account: '2110', debit: '0', credit: '250', lines: 2 }]);
  });
  it('never nets a debit against a credit of the same parent', () => {
    const s = summarizeVoucher([{ account: '111001', debit: '70', credit: '0' }, { account: '111002', debit: '0', credit: '70' }], parent);
    expect(s).toEqual([{ account: '1110', debit: '70', credit: '0', lines: 1 }, { account: '1110', debit: '0', credit: '70', lines: 1 }]);
  });
  it('keeps the decimals of the book', () => {
    expect(summarizeVoucher([{ account: '411001', debit: '0', credit: '10.5' }, { account: '411002', debit: '0', credit: '0.25' }], parent, 2)[0]).toMatchObject({ credit: '10.75' });
  });
});
