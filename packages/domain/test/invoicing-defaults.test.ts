import { describe, expect, it } from 'vitest';
import { DEFAULT_TAX_CODES } from '../src/invoicing';

/* R&D legal register LR-TAX-05: the 3 % withheld "tax on account" has no legal basis since 1395; off by default */
describe('Iranian starting tax codes', () => {
  it('the 3 % tax on account is off by default and says it applies only if the contract says so; VAT, retention and insurance stay on', () => {
    const wht = DEFAULT_TAX_CODES.ir.find((c) => c.code === 'WHT')!;
    expect(wht.active).toBe(false);
    expect(wht.name).toContain('قرارداد');
    expect(DEFAULT_TAX_CODES.ir.filter((c) => c.active !== false).map((c) => c.code).sort()).toEqual(['INS', 'RET', 'VAT']);
  });
});
