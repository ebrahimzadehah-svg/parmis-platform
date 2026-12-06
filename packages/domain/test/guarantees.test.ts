import { describe, expect, it } from 'vitest';
import { guaranteeExpiring, guaranteeMemo, guaranteeOpenLines, guaranteeStepLines, type GuaranteeNow } from '../src/guarantees';

const P = (account: string, d: string | null = null) => ({ account, details: d ? [d] : [] });
const sum = (ls: { debit: string; credit: string }[]) => ls.reduce((n, l) => n + Number(l.debit) - Number(l.credit), 0);
const rows = (ls: { account: string; debit: string; credit: string }[]) => ls.map((l) => [l.account, l.debit, l.credit]);

describe('guarantees (TR-23, TR-24)', () => {
  it('the memo accounts of the Iranian chart, by direction, kind and purpose', () => {
    expect(guaranteeMemo('given', 'bank-guarantee', 'performance', 'ir')).toEqual({ memo: '911102', contra: '911201' });
    expect(guaranteeMemo('given', 'bank-guarantee', 'advance', 'ir')?.memo).toBe('911107');
    expect(guaranteeMemo('received', 'bank-guarantee', 'performance', 'ir')?.memo).toBe('911002');
    expect(guaranteeMemo('received', 'cheque', 'retention', 'ir')?.memo).toBe('911005');
    expect(guaranteeMemo('given', 'cheque', 'bid', 'fr')).toBeNull();
  });
  it('a bank guarantee given: memo entry, the cash collateral blocked and the fee, balanced', () => {
    const l = guaranteeOpenLines({ direction: 'given', memo: P('911102'), contra: P('911201', 'C-1'), amount: '1000', collateral: { amount: '100', account: P('111303', 'B01'), bank: P('111001', 'B01') }, fee: { amount: '5', account: P('621006'), bank: P('111001', 'B01') } }, null);
    expect(rows(l)).toEqual([['911201', '1000', '0'], ['911102', '0', '1000'], ['111303', '100', '0'], ['111001', '0', '100'], ['621006', '5', '0'], ['111001', '0', '5']]);
    expect(sum(l)).toBe(0);
  });
  const given: GuaranteeNow = { direction: 'given', memo: P('911102'), contra: P('911201', 'C-1'), state: 'active', current: '1000', expiresOn: '2026-12-31', collateral: '100', collateralAccount: P('111303', 'B01'), bank: P('111001', 'B01') };
  it('extended only to a later date, without lines; reduced by less than it is', () => {
    expect(guaranteeStepLines(given, { step: 'extend', expiresOn: '2026-11-30' }, null)).toEqual({ issue: 'expiry' });
    expect(guaranteeStepLines(given, { step: 'extend', expiresOn: '2027-06-30' }, null)).toMatchObject({ lines: [], expiresOn: '2027-06-30', current: '1000' });
    expect(guaranteeStepLines(given, { step: 'reduce', amount: '1000' }, null)).toEqual({ issue: 'amount' });
    const r = guaranteeStepLines(given, { step: 'reduce', amount: '300' }, null);
    expect('lines' in r && rows(r.lines)).toEqual([['911201', '0', '300'], ['911102', '300', '0']]);
    expect('current' in r && r.current).toBe('700');
  });
  it('released: the memo entry is undone and the collateral returns to the bank', () => {
    const r = guaranteeStepLines(given, { step: 'release' }, null);
    expect('lines' in r && rows(r.lines)).toEqual([['911201', '0', '1000'], ['911102', '1000', '0'], ['111001', '100', '0'], ['111303', '0', '100']]);
    expect('state' in r && r.state).toBe('released');
  });
  it('forfeited (given): the loss is paid from the collateral first, then the bank', () => {
    const r = guaranteeStepLines(given, { step: 'forfeit', amount: '250', result: P('511110') }, null);
    expect('lines' in r && rows(r.lines)).toEqual([['911201', '0', '1000'], ['911102', '1000', '0'], ['511110', '250', '0'], ['111303', '0', '100'], ['111001', '0', '150']]);
    expect('lines' in r && sum(r.lines)).toBe(0);
    const small = guaranteeStepLines(given, { step: 'forfeit', amount: '40', result: P('511110') }, null);
    expect('lines' in small && rows(small.lines).slice(-3)).toEqual([['111303', '0', '40'], ['111001', '60', '0'], ['111303', '0', '60']]);
    expect(guaranteeStepLines(given, { step: 'forfeit', amount: '1001', result: P('511110') }, null)).toEqual({ issue: 'amount' });
  });
  it('forfeited (received): what is collected goes to the bank and to income; a closed guarantee takes no step', () => {
    const rec: GuaranteeNow = { ...given, direction: 'received', memo: P('911005'), collateral: '0', collateralAccount: null };
    const r = guaranteeStepLines(rec, { step: 'forfeit', amount: '500', settle: P('111001', 'B01'), result: P('621109') }, null);
    expect('lines' in r && rows(r.lines)).toEqual([['911005', '0', '1000'], ['911201', '1000', '0'], ['111001', '500', '0'], ['621109', '0', '500']]);
    expect(guaranteeStepLines({ ...given, state: 'released' }, { step: 'release' }, null)).toEqual({ issue: 'state' });
  });
  it('expiring within the days asked', () => {
    expect(guaranteeExpiring({ state: 'active', expiresOn: '2026-12-20' }, '2026-12-06', 30)).toBe(true);
    expect(guaranteeExpiring({ state: 'active', expiresOn: '2027-02-20' }, '2026-12-06', 30)).toBe(false);
    expect(guaranteeExpiring({ state: 'released', expiresOn: '2026-12-10' }, '2026-12-06', 30)).toBe(false);
  });
});
