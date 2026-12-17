import { describe, expect, it } from 'vitest';
import payroll from '../../../apps/api/src/library-content/legal-ir-payroll.json';
import tax from '../../../apps/api/src/library-content/legal-ir-tax.json';
import { LIBRARY_PAYLOADS } from '../src/library';

/* ADR-097 / ADR-098: one category, two packs (payroll and tax), one contract */
describe('legal-rules@1', () => {
  it('the payroll pack and the tax pack both satisfy the shared contract', () => {
    for (const [name, p] of [['payroll', payroll], ['tax', tax]] as const) { const r = LIBRARY_PAYLOADS['legal-rules@1'].safeParse(p); expect(r.success, `${name}: ${JSON.stringify(r.error?.issues?.slice(0, 3))}`).toBe(true); }
  });
  it('a deadline is a date, a period row names its quarter, and a free text is refused as a value', () => {
    const row = tax.rules.find((r) => r.lr === 'LR-TAX-13-S2')!;
    expect(row).toMatchObject({ value: '2026-11-15', period: '1405-Q2' });
    expect(LIBRARY_PAYLOADS['legal-rules@1'].safeParse({ ...tax, rules: [{ ...row, value: 'soon' }] }).success).toBe(false);
  });
});
