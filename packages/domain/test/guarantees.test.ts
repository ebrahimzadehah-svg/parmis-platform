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

describe('demand, partial settlement and release (F-9g, AUD-008 TR-24)', () => {
  /* given 100 with a cash collateral of 20 */
  const g: GuaranteeNow = { direction: 'given', memo: P('911102'), contra: P('911201', 'C-1'), state: 'active', current: '100', expiresOn: '2027-12-31', collateral: '20', collateralAccount: P('111303', 'B01'), bank: P('111001', 'B01'), demanded: '0' };
  const result = P('621104');
  it('a demand of 30 is tracked only: face 100, no entry; no more is demanded than is left', () => {
    const d = guaranteeStepLines(g, { step: 'demand', amount: '30' }, null);
    expect(d).toMatchObject({ lines: [], current: '100', state: 'active', collateral: '20', demanded: '30' });
    expect(guaranteeStepLines({ ...g, demanded: '30' }, { step: 'demand', amount: '71' }, null)).toEqual({ issue: 'amount' });
    expect(guaranteeStepLines({ ...g, demanded: '30' }, { step: 'reduce', amount: '71' }, null)).toEqual({ issue: 'amount' });
    /* a reduction or an extension keeps what is demanded; a release clears it */
    expect(guaranteeStepLines({ ...g, demanded: '30' }, { step: 'reduce', amount: '20' }, null)).toMatchObject({ current: '80', demanded: '30' });
    expect(guaranteeStepLines({ ...g, demanded: '30' }, { step: 'extend', expiresOn: '2028-01-31' }, null)).toMatchObject({ demanded: '30' });
    expect(guaranteeStepLines({ ...g, demanded: '30' }, { step: 'release', claimWithdrawn: true }, null)).toMatchObject({ demanded: '0', state: 'released' });
  });
  it('the bank confirms 30 paid, 10 from the collateral and 20 from the bank: 70 stays live with 10 of collateral; the release returns the 10', () => {
    const s1 = guaranteeStepLines({ ...g, demanded: '30' }, { step: 'settle', amount: '30', collateralUsed: '10', result }, null);
    if ('issue' in s1) throw new Error(s1.issue);
    expect(rows(s1.lines)).toEqual([['911201', '0', '30'], ['911102', '30', '0'], ['621104', '30', '0'], ['111303', '0', '10'], ['111001', '0', '20']]);
    expect(sum(s1.lines)).toBe(0);
    expect(s1).toMatchObject({ current: '70', state: 'active', collateral: '10', demanded: '0' });
    const rel = guaranteeStepLines({ ...g, current: s1.current, collateral: s1.collateral, demanded: s1.demanded }, { step: 'release' }, null);
    if ('issue' in rel) throw new Error(rel.issue);
    expect(rows(rel.lines)).toEqual([['911201', '0', '70'], ['911102', '70', '0'], ['111001', '10', '0'], ['111303', '0', '10']]);
    expect(rel).toMatchObject({ state: 'released', current: '0', collateral: '0', demanded: '0' });
  });
  it('a settlement of the whole guarantee ends it and returns the collateral left; never more collateral than there is or than is paid', () => {
    const all = guaranteeStepLines(g, { step: 'settle', amount: '100', collateralUsed: '5', result }, null);
    if ('issue' in all) throw new Error(all.issue);
    expect(all).toMatchObject({ state: 'forfeited', current: '0', collateral: '0' });
    expect(rows(all.lines).slice(-2)).toEqual([['111001', '15', '0'], ['111303', '0', '15']]);
    expect(guaranteeStepLines(g, { step: 'settle', amount: '30', collateralUsed: '21', result }, null)).toEqual({ issue: 'collateral' });
    expect(guaranteeStepLines(g, { step: 'settle', amount: '5', collateralUsed: '10', result }, null)).toEqual({ issue: 'collateral' });
    expect(guaranteeStepLines(g, { step: 'settle', amount: '101', result }, null)).toEqual({ issue: 'amount' });
    expect(guaranteeStepLines(g, { step: 'settle', amount: '30' }, null)).toEqual({ issue: 'account' });
  });
  it('received: the bank collects 40 of 100; 60 stays; a terminated one takes no second claim', () => {
    const rcv: GuaranteeNow = { ...g, direction: 'received', memo: P('911002'), collateral: '0', collateralAccount: null };
    const s1 = guaranteeStepLines(rcv, { step: 'settle', amount: '40', settle: P('111001', 'B01'), result: P('621109') }, null);
    if ('issue' in s1) throw new Error(s1.issue);
    expect(rows(s1.lines)).toEqual([['911002', '0', '40'], ['911201', '40', '0'], ['111001', '40', '0'], ['621109', '0', '40']]);
    expect(s1).toMatchObject({ current: '60', state: 'active' });
    expect(guaranteeStepLines({ ...rcv, state: 'forfeited' }, { step: 'demand', amount: '1' }, null)).toEqual({ issue: 'state' });
  });
});


describe('a release with a claim not settled (F-9n, audit AU-G3)', () => {
  const P = (account: string, ...details: string[]) => ({ account, details });
  const g = { direction: 'given' as const, memo: P('911102'), contra: P('911201', 'C-1'), state: 'active' as const, current: '100', expiresOn: '2027-12-31', collateral: '0', collateralAccount: null, bank: null, demanded: '30' };
  it('is refused while part is claimed, unless the beneficiary withdrew the claim; allowed once nothing is claimed', () => {
    expect(guaranteeStepLines(g, { step: 'release' }, null)).toEqual({ issue: 'demanded' });
    expect(guaranteeStepLines(g, { step: 'release', claimWithdrawn: true }, null)).toMatchObject({ state: 'released', demanded: '0' });
    expect('issue' in guaranteeStepLines({ ...g, demanded: '0' }, { step: 'release' }, null)).toBe(false);
  });
});
