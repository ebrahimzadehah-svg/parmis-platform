import { describe, expect, it } from 'vitest';
import { clearanceScopeIssue, clearanceOverdue, finalHeld, advanceCap, advanceInvoice, advanceRoles, heldByKind, depositReleaseIssue, releaseRoles, releaseMethodIssue, advanceGuaranteeAdvice, advanceGuaranteeIssue, certificate, certificateInvoice, certificateRoles, contractCeiling, deductionToDate, type CertificateResult, type ContractItem, type DeductionRule } from '../src/contracts';
import Decimal from 'decimal.js';

/* the research's scenario A (F-11, docs/research/rnd/F-11-contracting.md §6.2): a contract of 10,000 with the client, an
   advance of 2,000 recovered at 20 %, retention 10 %, insurance 5 %, tax withheld 3 %, VAT 10 % (sample rates) */
const items: ContractItem[] = [{ code: 'A', unit: 'm3', quantity: '1000', unitPrice: '10' }];
const rulesA: DeductionRule[] = [
  { code: 'RET', kind: 'retention', ratePct: '10' }, { code: 'INS', kind: 'insurance', ratePct: '5' },
  { code: 'ADV', kind: 'advance', ratePct: '20', cap: '2000' }, { code: 'WHT', kind: 'wht', ratePct: '3' }, { code: 'VAT', kind: 'vat', ratePct: '10' },
];
const ok = (r: ReturnType<typeof certificate>): CertificateResult => { if ('issue' in r) throw new Error(r.issue); return r.result; };
const ded = (r: CertificateResult) => Object.fromEntries(r.deductions.map((d) => [d.code, d.current]));
const cum = (r: CertificateResult) => Object.fromEntries(r.deductions.map((d) => [d.code, d.cumulative]));

describe('a certificate to the client (scenario A)', () => {
  const c1 = ok(certificate({ items, lines: [{ code: 'A', done: '150' }], previousLines: {}, previousDeductions: {}, rules: rulesA, ceiling: '10000', decimals: 0 }));
  it('certificate 1, 1,500 to date: deductions 150, 75, 300, 45, VAT 150, net 1,080', () => {
    expect(c1.gross).toEqual({ cumulative: '1500', previous: '0', current: '1500' });
    expect(ded(c1)).toEqual({ RET: '150', INS: '75', ADV: '300', WHT: '45', VAT: '150' });
    expect(c1.net).toBe('1080');
  });
  it('its voucher by role balances: Dr receivable 1,080, retention 150, insurance 75, advance 300, tax 45; Cr revenue 1,500, VAT 150', () => {
    const roles = certificateRoles('client', c1);
    expect(roles.map((x) => `${x.role}:${x.debit}:${x.credit}`).sort()).toEqual([
      'advance-received:300:0', 'contract-receivable:1080:0', 'contract-revenue:0:1500', 'insurance-receivable:75:0', 'retention-receivable:150:0', 'vat-output:0:150', 'wht-receivable:45:0']);
    const sum = (k: 'debit' | 'credit') => roles.reduce((t, x) => t.plus(x[k]), new Decimal(0)).toString();
    expect(sum('debit')).toBe('1650'); expect(sum('credit')).toBe('1650');
  });
  const c2 = ok(certificate({ items, lines: [{ code: 'A', done: '400' }], previousLines: { A: '1500' }, previousDeductions: cum(c1), rules: rulesA, ceiling: '10000', decimals: 0 }));
  it('certificate 2, 4,000 to date: only the 2,500 difference: 250, 125, 500, 75, VAT 250, net 1,800; insurance to date 200, advance 800', () => {
    expect(c2.gross.current).toBe('2500');
    expect(ded(c2)).toEqual({ RET: '250', INS: '125', ADV: '500', WHT: '75', VAT: '250' });
    expect(c2.net).toBe('1800');
    expect(cum(c2)).toMatchObject({ INS: '200', ADV: '800' });
  });
  it('the advance is never recovered beyond what was advanced: 10,500 to date with an amendment of 500 recovers nothing more after 10,000', () => {
    const at10k = ok(certificate({ items, lines: [{ code: 'A', done: '1000' }], previousLines: { A: '4000' }, previousDeductions: cum(c2), rules: rulesA, ceiling: '10000', decimals: 0 }));
    expect(cum(at10k).ADV).toBe('2000');
    const more: ContractItem[] = [...items, { code: 'B', unit: 'ls', quantity: '1', unitPrice: '500' }];
    const at105 = ok(certificate({ items: more, lines: [{ code: 'A', done: '1000' }, { code: 'B', done: '1' }], previousLines: { A: '10000' }, previousDeductions: cum(at10k), rules: rulesA, ceiling: contractCeiling('10000', ['500']), decimals: 0 }));
    expect(ded(at105).ADV).toBe('0');
    expect(ded(at105).RET).toBe('50');
  });
  it('beyond the ceiling without an amendment: over-ceiling; beyond an item\'s quantity: over-quantity', () => {
    const more: ContractItem[] = [...items, { code: 'B', unit: 'ls', quantity: '1', unitPrice: '600' }];
    expect(certificate({ items: more, lines: [{ code: 'A', done: '1000' }, { code: 'B', done: '1' }], previousLines: {}, previousDeductions: {}, rules: rulesA, ceiling: '10000', decimals: 0 })).toEqual({ issue: 'over-ceiling' });
    expect(certificate({ items, lines: [{ code: 'A', done: '1001' }], previousLines: {}, previousDeductions: {}, rules: rulesA, ceiling: '20000', decimals: 0 })).toEqual({ issue: 'over-quantity', code: 'A' });
    /* an allowance on the quantity, if the contract gives one */
    expect('result' in certificate({ items, lines: [{ code: 'A', done: '1050' }], previousLines: {}, previousDeductions: {}, rules: rulesA, ceiling: '20000', decimals: 0, quantityAllowancePct: '5' })).toBe(true);
  });
  it('an item not in the contract, a negative quantity, a lump sum beyond 100 % or a bad rule is refused', () => {
    expect(certificate({ items, lines: [{ code: 'Z', done: '1' }], previousLines: {}, previousDeductions: {}, rules: [], ceiling: '1', decimals: 0 })).toEqual({ issue: 'unknown-item', code: 'Z' });
    expect(certificate({ items, lines: [{ code: 'A', done: '-1' }], previousLines: {}, previousDeductions: {}, rules: [], ceiling: '1', decimals: 0 })).toEqual({ issue: 'quantity', code: 'A' });
    expect(certificate({ items: [{ code: 'L', unit: 'ls', quantity: '1', unitPrice: '100', lumpSum: true }], lines: [{ code: 'L', done: '101' }], previousLines: {}, previousDeductions: {}, rules: [], ceiling: '1000', decimals: 0 })).toEqual({ issue: 'quantity', code: 'L' });
    expect(certificate({ items, lines: [{ code: 'A', done: '1' }], previousLines: {}, previousDeductions: {}, rules: [{ code: 'X', kind: 'other', ratePct: '101' }], ceiling: '100', decimals: 0 })).toEqual({ issue: 'rule' });
  });
  it('a lump-sum item goes by its percentage done', () => {
    const r = ok(certificate({ items: [{ code: 'L', unit: 'ls', quantity: '1', unitPrice: '2000', lumpSum: true }], lines: [{ code: 'L', done: '35' }], previousLines: {}, previousDeductions: {}, rules: [], ceiling: '2000', decimals: 0 }));
    expect(r.gross.cumulative).toBe('700');
  });
});

describe('a certificate from a subcontractor (scenario B: insurance 5 % only)', () => {
  const rulesB: DeductionRule[] = [{ code: 'INS', kind: 'insurance', ratePct: '5' }];
  const sub: ContractItem[] = [{ code: 'P', unit: 'm', quantity: '100', unitPrice: '10' }];
  const b1 = ok(certificate({ items: sub, lines: [{ code: 'P', done: '60' }], previousLines: {}, previousDeductions: {}, rules: rulesB, ceiling: '1000', decimals: 0 }));
  it('600 to date: Dr cost 600, Cr payable 570, Cr insurance deposit 30', () => {
    expect(certificateRoles('subcontract', b1).map((x) => `${x.role}:${x.debit}:${x.credit}`).sort()).toEqual(['contract-cost:600:0', 'contract-payable:0:570', 'insurance-payable:0:30']);
  });
  const b2 = ok(certificate({ items: sub, lines: [{ code: 'P', done: '100' }], previousLines: { P: '600' }, previousDeductions: cum(b1), rules: rulesB, ceiling: '1000', decimals: 0 }));
  it('1,000 to date: only the 400 difference: payable 380, deposit 20 (50 to date)', () => {
    expect(certificateRoles('subcontract', b2).map((x) => `${x.role}:${x.debit}:${x.credit}`).sort()).toEqual(['contract-cost:400:0', 'contract-payable:0:380', 'insurance-payable:0:20']);
    expect(cum(b2).INS).toBe('50');
  });
  it('a correction down to 900: the difference goes back: payable 95 and deposit 5 debited, cost 100 credited', () => {
    const b3 = ok(certificate({ items: sub, lines: [{ code: 'P', done: '90' }], previousLines: { P: '1000' }, previousDeductions: cum(b2), rules: rulesB, ceiling: '1000', decimals: 0 }));
    expect(b3.net).toBe('-95');
    expect(certificateRoles('subcontract', b3).map((x) => `${x.role}:${x.debit}:${x.credit}`).sort()).toEqual(['contract-cost:0:100', 'contract-payable:95:0', 'insurance-payable:5:0']);
  });
  it('an item left out of a later certificate keeps its amount to date', () => {
    const two: ContractItem[] = [...sub, { code: 'Q', unit: 'm', quantity: '10', unitPrice: '10' }];
    const r = ok(certificate({ items: two, lines: [{ code: 'Q', done: '5' }], previousLines: { P: '600' }, previousDeductions: cum(b1), rules: rulesB, ceiling: '2000', decimals: 0 }));
    expect(r.gross).toEqual({ cumulative: '650', previous: '600', current: '50' });
  });
});

describe('rounding once on the amount to date', () => {
  it('three certificates of 333.33 at 10 % with two decimals deduct 33.33, 33.34, 33.33 (to date 33.33, 66.67, 100.00), never drifting', () => {
    const r = { code: 'R', kind: 'retention' as const, ratePct: '10' };
    expect([333.33, 666.67, 1000].map((g) => deductionToDate(r, new Decimal(g), 2).toString())).toEqual(['33.33', '66.67', '100']);
  });
});

/* R-6: the invoice a certificate is in finance (no voucher of its own; its amounts are the frozen result's current) */
describe('the linked invoice of a certificate (R-6)', () => {
  const c1 = ok(certificate({ items, lines: [{ code: 'A', done: '150' }], previousLines: {}, previousDeductions: {}, rules: rulesA, ceiling: '10000', decimals: 0 }));
  it('client: a sales invoice of 1,500, VAT 150 as its tax, the four deductions by amount, payable the net 1,080', () => {
    const v = certificateInvoice('client', c1, 'C-1 / 1', '411010')!;
    expect(v.kind).toBe('sales'); expect(v.credit).toBe(false);
    expect(v.lines).toEqual([{ description: 'C-1 / 1', quantity: '1', unitPrice: '1500', account: '411010', taxes: [] }]);
    expect(v.totals.taxes).toEqual([{ code: 'VAT', base: '1500', amount: '150' }]);
    expect(v.totals.gross).toBe('1650');
    expect(v.totals.deductions.map((d) => `${d.code}:${d.amount}`)).toEqual(['RET:150', 'INS:75', 'ADV:300', 'WHT:45']);
    expect(v.payable).toBe('1080'); expect(v.totals.payable).toBe('1080');
    /* it is the voucher seen as an invoice: payable = the receivable line */
    expect(certificateRoles('client', c1).find((x) => x.role === 'contract-receivable')!.debit).toBe(v.payable);
  });
  it('subcontract: a purchase invoice', () => {
    expect(certificateInvoice('subcontract', c1, 'S', '511103')!.kind).toBe('purchase');
  });
  it('a correction lowering the work is a credit note of the same amounts made positive; a zero net is no invoice', () => {
    const c2 = ok(certificate({ items, lines: [{ code: 'A', done: '100' }], previousLines: { A: '1500' }, previousDeductions: cum(c1), rules: rulesA, ceiling: '10000', decimals: 0 }));
    const v = certificateInvoice('client', c2, 'K', '411010')!;
    expect(c2.net.startsWith('-')).toBe(true);
    expect(v.credit).toBe(true); expect(v.payable).toBe(c2.net.slice(1)); expect(v.lines[0].unitPrice).toBe('500');
    const z = ok(certificate({ items, lines: [{ code: 'A', done: '150' }], previousLines: { A: '1500' }, previousDeductions: cum(c1), rules: rulesA, ceiling: '10000', decimals: 0 }));
    expect(certificateInvoice('client', z, 'Z', '411010')).toBeNull();
  });
});

/* R-3: the advance recovered never goes beyond what was paid by the period's end (scenario C: an advance of 300 by the
   rule, 200 actually paid; 25 % recovery) */
describe('the advance recovered is capped by what was paid (R-3, scenario C)', () => {
  const its: ContractItem[] = [{ code: 'A', unit: 'm3', quantity: '1000', unitPrice: '1' }];
  const rule = (cap: string | null): DeductionRule[] => [{ code: 'ADV', kind: 'advance', ratePct: '25', cap }];
  it('the effective cap is the smaller of the rule\'s and the paid; nothing recorded keeps the rule\'s', () => {
    expect(advanceCap('300', '200')).toBe('200');
    expect(advanceCap('300', '500')).toBe('300');
    expect(advanceCap(null, '200')).toBe('200');
    expect(advanceCap('300', null)).toBe('300');
    expect(advanceCap(null, null)).toBeNull();
  });
  it('certificate 1 (400) recovers 100; certificate 2 (1,000 to date) stops at the 200 paid, not the rule\'s 300', () => {
    const c1 = ok(certificate({ items: its, lines: [{ code: 'A', done: '400' }], previousLines: {}, previousDeductions: {}, rules: rule(advanceCap('300', '200')), ceiling: '1000', decimals: 0 }));
    expect(ded(c1)).toEqual({ ADV: '100' });
    const c2 = ok(certificate({ items: its, lines: [{ code: 'A', done: '1000' }], previousLines: { A: '400' }, previousDeductions: cum(c1), rules: rule(advanceCap('300', '200')), ceiling: '1000', decimals: 0 }));
    expect(ded(c2)).toEqual({ ADV: '100' }); expect(cum(c2)).toEqual({ ADV: '200' });
    /* once the last 100 is paid, the next certificate recovers it */
    const c3 = ok(certificate({ items: its, lines: [{ code: 'A', done: '1000' }], previousLines: { A: '1000' }, previousDeductions: cum(c2), rules: rule(advanceCap('300', '300')), ceiling: '1000', decimals: 0 }));
    expect(ded(c3)).toEqual({ ADV: '50' });
  });
  it('an installment: the client\'s is Dr receivable / Cr received in advance, a subcontractor\'s Dr paid in advance / Cr payable; its invoice is one line, payable its amount', () => {
    expect(advanceRoles('client', '200').map((x) => `${x.role}:${x.debit}:${x.credit}`)).toEqual(['contract-receivable:200:0', 'advance-received:0:200']);
    expect(advanceRoles('subcontract', '200').map((x) => `${x.role}:${x.debit}:${x.credit}`)).toEqual(['advance-paid:200:0', 'contract-payable:0:200']);
    const v = advanceInvoice('subcontract', '200', 'Advance 1', '211001');
    expect(v.kind).toBe('purchase'); expect(v.payable).toBe('200'); expect(v.totals.taxes).toEqual([]); expect(v.lines[0]!.unitPrice).toBe('200');
  });
});

/* C-08: the deposits held and their release (research scenario B: retention 10 %, released 50 with the clearance) */
describe('deposits held and released (C-08)', () => {
  const rules = [{ code: 'RET', kind: 'retention' as const }, { code: 'INS', kind: 'insurance' as const }, { code: 'ADV', kind: 'advance' as const }];
  it('what is held of each kind comes from the booked deductions, by the rules\' kinds', () => {
    expect(heldByKind({ RET: '150', INS: '75', ADV: '300' }, rules)).toEqual({ retention: '150', insurance: '75' });
    expect(heldByKind({}, rules)).toEqual({ retention: '0', insurance: '0' });
  });
  it('a release is above 0 and never above what is still held', () => {
    expect(depositReleaseIssue('150', '0', '50')).toBeNull();
    expect(depositReleaseIssue('150', '100', '50')).toBeNull();
    expect(depositReleaseIssue('150', '100', '51')).toBe('over-held');
    expect(depositReleaseIssue('150', '0', '0')).toBe('amount');
    expect(depositReleaseIssue('150', '0', 'x')).toBe('amount');
  });
  it('its voucher moves the deposit back to the party, no revenue or cost', () => {
    expect(releaseRoles('subcontract', 'retention', '50').map((x) => `${x.role}:${x.debit}:${x.credit}`)).toEqual(['retention-payable:50:0', 'contract-payable:0:50']);
    expect(releaseRoles('client', 'insurance', '50').map((x) => `${x.role}:${x.debit}:${x.credit}`)).toEqual(['contract-receivable:50:0', 'insurance-receivable:0:50']);
  });
  it('offset, forfeit and payment to social security: each leaves the deposit to its own account', () => {
    const r = (...a: Parameters<typeof releaseRoles>) => releaseRoles(...a).map((x) => `${x.role}:${x.debit}:${x.credit}`);
    expect(r('subcontract', 'retention', '50', 'offset')).toEqual(['retention-payable:50:0', 'deposit-offset:0:50']);
    expect(r('subcontract', 'retention', '50', 'forfeit')).toEqual(['retention-payable:50:0', 'deposit-forfeit:0:50']);
    expect(r('subcontract', 'insurance', '50', 'ssa')).toEqual(['insurance-payable:50:0', 'ssa-payable:0:50']);
    expect(r('client', 'retention', '50', 'forfeit')).toEqual(['deposit-forfeit:50:0', 'retention-receivable:0:50']);
    expect(r('subcontract', 'retention', '50', 'release')).toEqual(r('subcontract', 'retention', '50'));
  });
  it('offset and social security are a subcontractor\'s; social security only for insurance and only without a clearance', () => {
    expect(releaseMethodIssue('subcontract', 'retention', 'offset', false)).toBeNull();
    expect(releaseMethodIssue('client', 'retention', 'offset', false)).toBe('method-direction');
    expect(releaseMethodIssue('client', 'insurance', 'ssa', false)).toBe('method-direction');
    expect(releaseMethodIssue('subcontract', 'retention', 'ssa', false)).toBe('method-kind');
    expect(releaseMethodIssue('subcontract', 'insurance', 'ssa', true)).toBe('ssa-cleared');
    expect(releaseMethodIssue('subcontract', 'insurance', 'ssa', false)).toBeNull();
    expect(releaseMethodIssue('client', 'insurance', 'forfeit', true)).toBeNull();
    expect(releaseMethodIssue('client', 'insurance', 'x' as never, false)).toBe('method');
  });
});

/* R-3: the advance's guarantees: reduce to the outstanding, release when nothing is outstanding, what is short, extend */
describe('the advance guarantee (R-3)', () => {
  const g = (current: string, expiresOn: string | null = '2027-06-30', state: 'active' | 'released' | 'forfeited' = 'active') => ({ current, expiresOn, state });
  it('above the outstanding: reduce to it; nothing outstanding: release; below: short', () => {
    expect(advanceGuaranteeAdvice('100', [g('300')], '2026-12-16')).toEqual({ cover: '300', reduceTo: '100', releasable: false, short: null, expiring: false });
    expect(advanceGuaranteeAdvice('0', [g('300')], '2026-12-16')).toMatchObject({ reduceTo: null, releasable: true, short: null });
    expect(advanceGuaranteeAdvice('-5', [g('300')], '2026-12-16')).toMatchObject({ releasable: true });
    expect(advanceGuaranteeAdvice('0', [], '2026-12-16')).toEqual({ cover: '0', reduceTo: null, releasable: false, short: null, expiring: false });
    expect(advanceGuaranteeAdvice('300', [g('200'), g('50')], '2026-12-16')).toMatchObject({ cover: '250', reduceTo: null, short: '50' });
    expect(advanceGuaranteeAdvice('300', [g('300')], '2026-12-16')).toMatchObject({ reduceTo: null, short: null, releasable: false });
  });
  it('only active guarantees count; one expiring in 30 days while something is outstanding is a reminder', () => {
    expect(advanceGuaranteeAdvice('100', [g('300', null, 'released')], '2026-12-16')).toMatchObject({ cover: '0', short: '100' });
    expect(advanceGuaranteeAdvice('100', [g('300', '2027-01-15')], '2026-12-16').expiring).toBe(true);
    expect(advanceGuaranteeAdvice('100', [g('300', '2027-01-16')], '2026-12-16').expiring).toBe(false);
    expect(advanceGuaranteeAdvice('0', [g('300', '2026-12-20')], '2026-12-16').expiring).toBe(false);
    expect(advanceGuaranteeAdvice('100', [g('300', '2026-12-01', 'released')], '2026-12-16').expiring).toBe(false);
  });
  it('a guarantee backs the advance only for an advance, in the right direction, active and in the party\'s name', () => {
    const ok = { purpose: 'advance', direction: 'received' as const, state: 'active', partyDetails: ['SUB-1', null] };
    expect(advanceGuaranteeIssue('subcontract', ok, 'SUB-1')).toBeNull();
    expect(advanceGuaranteeIssue('subcontract', { ...ok, purpose: 'performance' }, 'SUB-1')).toBe('purpose');
    expect(advanceGuaranteeIssue('client', ok, 'SUB-1')).toBe('direction');
    expect(advanceGuaranteeIssue('client', { ...ok, direction: 'given' }, 'SUB-1')).toBeNull();
    expect(advanceGuaranteeIssue('subcontract', { ...ok, state: 'released' }, 'SUB-1')).toBe('state');
    expect(advanceGuaranteeIssue('subcontract', ok, 'SUB-2')).toBe('party');
  });
});

describe('one clearance for several contracts (C-09)', () => {
  const m = { id: 'a', legalEntityId: 'le1', partyCode: 'SUB-1', direction: 'subcontract' as const };
  it('covers other subcontracts of the same company and party, never itself', () => {
    expect(clearanceScopeIssue(m, { ...m, id: 'b' })).toBeNull();
    expect(clearanceScopeIssue(m, m)).toBe('same');
    expect(clearanceScopeIssue(m, { ...m, id: 'b', direction: 'client' })).toBe('direction');
    expect(clearanceScopeIssue({ ...m, direction: 'client' }, { ...m, id: 'b' })).toBe('direction');
    expect(clearanceScopeIssue(m, { ...m, id: 'b', legalEntityId: 'le2' })).toBe('entity');
    expect(clearanceScopeIssue(m, { ...m, id: 'b', partyCode: 'SUB-2' })).toBe('party');
  });
});

/* C-09: the final installment waits for the clearance; a year after the end without it, a reminder */
describe('the final installment and the clearance (C-09)', () => {
  it('only a subcontractor\'s final installment is held, until the clearance is approved', () => {
    expect(finalHeld('subcontract', true, false)).toBe(true);
    expect(finalHeld('subcontract', true, true)).toBe(false);
    expect(finalHeld('subcontract', false, false)).toBe(false);
    expect(finalHeld('client', true, false)).toBe(false);
  });
  it('a year after the end with no clearance is overdue; not before, not with one, not without an end', () => {
    expect(clearanceOverdue('2025-06-30', '2026-06-30', false)).toBe(true);
    expect(clearanceOverdue('2025-06-30', '2026-06-29', false)).toBe(false);
    expect(clearanceOverdue('2025-06-30', '2026-12-01', true)).toBe(false);
    expect(clearanceOverdue(null, '2026-12-01', false)).toBe(false);
  });
});
