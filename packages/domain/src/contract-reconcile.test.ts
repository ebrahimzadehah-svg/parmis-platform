import { describe, expect, it } from 'vitest';
import { expectedLoss, positionChange, positionRoles, reconcileContract as reconcile, retentionHeld } from './contract-reconcile';

describe('reconciling the four numbers of a contract (F-11b)', () => {
  it('§7.4 EPC: A 175,000 (budget weights), claimed 175,000, certified 162,500 → client cut 12,500 and a contract asset of 12,500', () => {
    const r = reconcile({ physical: '175000', billable: '175000', claimed: '175000', certified: '162500' });
    expect(r).toEqual({ unbilledWork: '0', clientCut: '12500', overBilled: '0', contractAsset: '12500', contractLiability: '0' });
  });
  it('§7.1 solar tables: A 330,000 (66 tables-equivalent), B 200,000 (40 complete) → 130,000 done not billed yet', () => {
    const r = reconcile({ physical: '330000', billable: '200000', claimed: '200000', certified: '200000' });
    expect(r.unbilledWork).toBe('130000');
    expect(r.contractAsset).toBe('130000');
  });
  it('billing ahead of the work is a red warning and a contract liability; A is capped by the contract', () => {
    const r = reconcile({ physical: '90000', billable: '100000', claimed: '100000', certified: '100000' });
    expect(r).toMatchObject({ overBilled: '10000', contractLiability: '10000', contractAsset: '0' });
    expect(reconcile({ physical: '600000', billable: '0', claimed: '0', certified: '0' }, '500000').contractAsset).toBe('500000');
    /* over-billing is the client's figure ahead of the work, whatever the site billed */
    expect(reconcile({ physical: '90000', billable: '50000', claimed: '100000', certified: '100000' }).overBilled).toBe('10000');
  });
  it('each period books only the change of the position', () => {
    const p1 = reconcile({ physical: '100000', billable: '0', claimed: '0', certified: '80000' });
    const p2 = reconcile({ physical: '150000', billable: '0', claimed: '0', certified: '170000' });
    expect(positionChange(p1, null)).toBe('20000');
    expect(positionChange(p2, p1)).toBe('-40000');
  });
});

describe('the voucher of the position (F-11b §4.4)', () => {
  const bal = (l: { debit: string; credit: string }[]) => l.reduce((t, x) => t + Number(x.debit) - Number(x.credit), 0);
  it('a first asset of 20,000: Dr contract asset / Cr revenue', () => {
    expect(positionRoles(null, { contractAsset: '20000', contractLiability: '0' })).toEqual([{ role: 'contract-asset', debit: '20000', credit: '0' }, { role: 'contract-revenue', debit: '0', credit: '20000' }]);
  });
  it('from an asset of 20,000 to a liability of 30,000: Cr asset 20,000, Cr liability 30,000, Dr revenue 50,000 (balanced)', () => {
    const l = positionRoles({ contractAsset: '20000', contractLiability: '0' }, { contractAsset: '0', contractLiability: '30000' });
    expect(l).toEqual([{ role: 'contract-asset', debit: '0', credit: '20000' }, { role: 'contract-liability', debit: '0', credit: '30000' }, { role: 'contract-revenue', debit: '50000', credit: '0' }]);
    expect(bal(l)).toBe(0);
  });
  it('no change, no lines', () => {
    expect(positionRoles({ contractAsset: '5', contractLiability: '0' }, { contractAsset: '5', contractLiability: '0' })).toEqual([]);
  });
});

describe('retention held and expected loss (§7.4)', () => {
  it('sums only the retention deductions', () => {
    expect(retentionHeld([{ kind: 'retention', current: '150' }, { kind: 'insurance', current: '75' }, { kind: 'retention', current: '40' }, { kind: 'vat', current: '10' }])).toBe('190');
    expect(retentionHeld([])).toBe('0');
  });
  it('no forecast, no warning', () => {
    expect(expectedLoss({ eac: null, base: 'EUR', rates: {}, revenue: [{ amount: '100', currency: 'EUR' }] })).toEqual({ state: 'no-forecast' });
  });
  it('a loss when the cost at completion is above the revenue, in the cost currency', () => {
    const r = expectedLoss({ eac: '12000', base: 'EUR', rates: { USD: 0.9 }, dataDate: '2026-12-01', revenue: [{ amount: '10000', currency: 'EUR' }, { amount: '1000', currency: 'USD' }] });
    expect(r).toEqual({ state: 'ok', currency: 'EUR', eac: '12000', revenue: '10900', loss: '1100', dataDate: '2026-12-01' });
  });
  it('no loss when the revenue covers the cost', () => {
    const r = expectedLoss({ eac: '9000', base: 'EUR', rates: {}, revenue: [{ amount: '10000', currency: 'EUR' }] });
    expect(r.state === 'ok' && r.loss).toBe('0');
  });
  it('a currency without a rate is said, never guessed', () => {
    expect(expectedLoss({ eac: '9000', base: 'EUR', rates: {}, revenue: [{ amount: '10000', currency: 'IRR' }] })).toEqual({ state: 'no-rate', currency: 'IRR' });
  });
});
