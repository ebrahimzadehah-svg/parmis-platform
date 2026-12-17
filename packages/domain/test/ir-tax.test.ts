import { describe, expect, it } from 'vitest';
import { invoiceTotals, type TaxCode } from '../src/invoicing';
import {
  applyReceipt, creditOf, deadlineState, edocCan, edocLines, edocTotals, ebookRows, exportStale, followUpOf, idDigits, itemIdValid, journalPages, legalIdValid, legalReserve, matchInbox,
  moadianRows, nationalIdValid, postalCodeValid, preIssueCheck, previousQuarter, quarterByKey, quarterDeadlines, quarterOf, rateAt, rejectionHint, ruleAt, simulateTaxSystem, taxNumber,
  taxNumberGroups, taxProvision, ttmsClassify, vatReturn, verhoeffValid, type EdocContent, type TaxRule, type RatePeriod, type TtmsItem,
} from '../src/ir-tax';
import { dn2iso, j2dn } from '../src/legacy/dates.js';
import { checkLegalPack, type LegalRulesPack } from '../src/payroll-ir';

/* F-12 (docs/research/rnd/F-12-iran-tax.md §6.2): the acceptance scenarios A–I with their figures. The rates in the
   scenarios are samples, not the law: the law's rates are dated data in the library. */
const J = (y: number, m: number, d: number) => dn2iso(j2dn(y, m, d));
const rule = (key: string, value: string, from: string, x: Partial<TaxRule> = {}): TaxRule => ({ id: `LR-${key}`, key, value, unit: 'days', from, to: null, source: 'test', url: null, confidence: 'medium', status: 'source-read', note: null, ...x });
const VAT: TaxCode = { code: 'VAT', kind: 'tax', rate: '0', salesAccount: '211105', purchaseAccount: '111305', base: 'net' };

describe('A. dated rate and line discount', () => {
  const periods: RatePeriod[] = [{ rate: '10', from: '1900-01-01', to: J(1404, 12, 29), origin: 'library', ref: 'LR-TAX-01' }, { rate: '12', from: J(1405, 1, 1), to: null, origin: 'library', ref: 'sample' }];
  const lines = [{ description: 'Works', quantity: '1', unitPrice: '1000', discount: '100', account: '411010', taxes: ['VAT'], itemId: '2330000000017' }, { description: 'Exempt', quantity: '1', unitPrice: '500', account: '411010', taxes: [], exempt: 'exempt' as const, itemId: '2330000000017' }];
  const at = (date: string) => { const r = rateAt(periods, date)!; return invoiceTotals(lines, [], [{ ...VAT, rate: r.rate }], 0).totals; };
  it('issued 1404/12/28: base 900, VAT 90, total 1,490; issued 1405/01/05: VAT 108, total 1,508', () => {
    const a = at(J(1404, 12, 28)); const b = at(J(1405, 1, 5));
    expect([a.lines[0]!.net, a.taxes[0]!.base, a.taxes[0]!.amount, a.gross]).toEqual(['900', '900', '90', '1490']);
    expect([b.taxes[0]!.amount, b.gross]).toEqual(['108', '1508']);
  });
  it('a date no rate covers gives no rate (issue refused: no-rate-for-date); a company row wins a tie with the library', () => {
    expect(rateAt(periods.slice(0, 1), J(1405, 1, 5))).toBeNull();
    expect(rateAt([...periods, { rate: '9', from: J(1405, 1, 1), to: null, origin: 'company', ref: 'own' }], J(1405, 2, 1))?.rate).toBe('9');
    expect(rateAt([{ rate: '9', from: J(1405, 1, 1), to: null, origin: 'company', ref: 'own' }, ...periods], J(1405, 2, 1))?.rate).toBe('9');
  });
  it('a discount above the line or an exempt line with a tax code is refused', () => {
    expect(invoiceTotals([{ ...lines[0]!, discount: '1001' }], [], [VAT], 0).issues.map((i) => i.issue)).toEqual(['discount']);
    expect(invoiceTotals([{ ...lines[1]!, taxes: ['VAT'] }], [], [VAT], 0).issues.map((i) => i.issue)).toEqual(['exempt-taxed']);
  });
  it('the record lines add up to the invoice: amount 1,500, discount 100, net 1,400, VAT 90', () => {
    const tt = at(J(1404, 12, 28));
    const el = edocLines(lines, tt.lines.map((l) => l.net), { code: 'VAT', rate: '10', amount: tt.taxes[0]!.amount }, 0);
    expect(edocTotals(el, 0)).toEqual({ amount: '1500', discount: '100', net: '1400', vat: '90', total: '1490' });
    expect(el[1]!.vat).toBe('0');
  });
});

describe('legal rules by date and period', () => {
  const rules = [rule('ir.ttms-due-days', '45', '2020-01-01'), rule('ir.ttms-due', J(1405, 5, 25), '2020-01-01', { unit: 'date', period: '1405-Q1' }), rule('ir.vat-return-due-months', '1', '2020-01-01', { unit: 'months' })];
  it('a row of the period wins; otherwise the dated rule in force', () => {
    expect(ruleAt(rules, 'ir.ttms-due', '2026-06-01', '1405-Q1')?.value).toBe(J(1405, 5, 25));
    expect(ruleAt(rules, 'ir.ttms-due-days', '2026-09-01')?.value).toBe('45');
    expect(ruleAt(rules, 'ir.unknown', '2026-09-01')).toBeNull();
  });
  it('spring 1405: the file extended to 1405/05/25; autumn 1405: VAT return by the end of Dey (month after), file 45 days after 1405/09/30', () => {
    expect(quarterDeadlines(rules, '1405-Q1').find((d) => d.kind === 'ttms')).toMatchObject({ due: J(1405, 5, 25), extended: true });
    const q3 = quarterDeadlines(rules, '1405-Q3');
    expect(q3.find((d) => d.kind === 'vat-return')?.due).toBe(J(1405, 10, 30));
    expect(q3.find((d) => d.kind === 'ttms')?.due).toBe(dn2iso(j2dn(1405, 9, 30) + 45));
  });
  it('quarters of the Persian year', () => {
    expect(quarterOf(J(1405, 9, 26))).toMatchObject({ key: '1405-Q3', from: J(1405, 7, 1), to: J(1405, 9, 30) });
    expect(quarterByKey('1404-Q4')?.to).toBe(J(1404, 12, 29));
    expect(previousQuarter('1405-Q1')).toBe('1404-Q4');
  });
});

describe('F. identifiers checked before issue', () => {
  it('national ID check digit, legal ID check digit, postal code of ten digits, goods ID of thirteen', () => {
    expect([nationalIdValid('0012345679'), nationalIdValid('0012345678'), nationalIdValid('1111111111')]).toEqual([true, false, false]);
    expect([legalIdValid('10101010103'), legalIdValid('10101010104'), legalIdValid('1010101010')]).toEqual([true, false, false]);
    /* a remainder of 10 reads as check digit 0 */
    expect([legalIdValid('10101010180'), legalIdValid('10101010181')]).toEqual([true, false]);
    expect([postalCodeValid('1234567890'), postalCodeValid('123456789')]).toEqual([true, false]);
    expect([itemIdValid('2330000000017'), itemIdValid('233000000001')]).toEqual([true, false]);
  });
  it('Persian and Latin digits are the same value (UT-04)', () => {
    expect(idDigits('۰۰۱۲۳۴۵۶۷۸')).toBe('0012345678');
    expect(nationalIdValid('۰۰۱۲۳۴۵۶۷۹')).toBe(true);
  });
  const ok = { type: 'natural' as const, nationalId: '0012345679', postalCode: '1234567890' };
  const line = [{ itemId: '2330000000017' }];
  it('the refusals: national ID checksum, legal ID checksum, postal code of 9 digits, a line without goods ID', () => {
    expect(preIssueCheck({ ...ok, nationalId: '0012345678' }, line).issues.map((i) => i.issue)).toEqual(['national-id-checksum']);
    expect(preIssueCheck({ type: 'legal', nationalId: '10101010104', postalCode: '1234567890' }, line).issues.map((i) => i.issue)).toEqual(['legal-id-checksum']);
    expect(preIssueCheck({ ...ok, postalCode: '123456789' }, line).issues.map((i) => i.issue)).toEqual(['postal-code']);
    expect(preIssueCheck(ok, [{ itemId: null }]).issues.map((i) => i.issue)).toEqual(['item-id']);
    expect(preIssueCheck(ok, line)).toEqual({ type: 1, issues: [], notes: [] });
  });
  it('a final consumer without national ID: type 2 only, with "no tax credit for the buyer"', () => {
    expect(preIssueCheck({ type: 'final-consumer', nationalId: null, postalCode: null }, line)).toEqual({ type: 2, issues: [], notes: ['no-credit-for-buyer'] });
  });
});

describe('the unique tax number', () => {
  it('22 characters: memory 6, day 5, serial 10, Verhoeff digit; the same inputs give the same number', () => {
    const t = taxNumber('A1B2C3', '2026-03-25', 1);
    expect(t).toHaveLength(22);
    expect(t.slice(0, 6)).toBe('A1B2C3');
    expect(parseInt(t.slice(6, 11), 16)).toBe(Math.floor(Date.UTC(2026, 2, 25) / 86_400_000));
    expect(parseInt(t.slice(11, 21), 16)).toBe(1);
    expect(taxNumber('A1B2C3', '2026-03-25', 1)).toBe(t);
    expect(taxNumberGroups(t)).toHaveLength(4);
    const decimal = '1' + '65' + '1' + '66' + '2' + '67' + '3' + String(Math.floor(Date.UTC(2026, 2, 25) / 86_400_000)).padStart(6, '0') + '000000000001';
    expect(verhoeffValid(decimal.replace(/^1651662673/, 'A1B2C3'.split('').map((c) => (/\d/.test(c) ? c : String(c.charCodeAt(0)))).join('')) + t.slice(21))).toBe(true);
  });
  it('refuses a memory ID that is not six letters or digits', () => { expect(() => taxNumber('A1B2', '2026-03-25', 1)).toThrow('memory-id'); });
});

describe('B. the chain of correction and cancellation', () => {
  it('an accepted original: a partial credit is a correction, a full one a cancellation (or a return when asked)', () => {
    expect(followUpOf('accepted', false, null)).toEqual({ subject: 'correction', withdraw: false });
    expect(followUpOf('accepted', true, null)).toEqual({ subject: 'cancellation', withdraw: false });
    expect(followUpOf('accepted', true, 'return')).toEqual({ subject: 'return', withdraw: false });
  });
  it('an original never sent or refused is withdrawn by a full credit; corrected partially it is refused; sent and waiting: wait for the receipt', () => {
    expect(followUpOf('ready', true, null)).toEqual({ subject: null, withdraw: true });
    expect(followUpOf('rejected', false, null)).toEqual({ refused: 'original-not-accepted' });
    expect(followUpOf('sent', false, null)).toEqual({ refused: 'awaiting-receipt' });
  });
  it('F1: 1,000 + VAT 100 corrected to 800: the correction record carries −200 and VAT −20', () => {
    const el = edocLines([{ description: 'Works', quantity: '0.2', unitPrice: '1000', taxes: ['VAT'], itemId: '2330000000017' }], ['200'], { code: 'VAT', rate: '10', amount: '20' }, 0, -1);
    expect(edocTotals(el, 0)).toMatchObject({ net: '-200', vat: '-20', total: '-220' });
  });
  it('receipts: the same receipt twice changes nothing; an accepted record is never turned rejected; a rejected one is prepared again', () => {
    expect(applyReceipt({ state: 'sent', reference: null }, { status: 'accepted', reference: 'R1', reason: null })).toEqual({ next: 'accepted', change: 'applied' });
    expect(applyReceipt({ state: 'accepted', reference: 'R1' }, { status: 'accepted', reference: 'R1', reason: null }).change).toBe('duplicate');
    expect(applyReceipt({ state: 'accepted', reference: 'R1' }, { status: 'rejected', reference: null, reason: 'x' }).change).toBe('conflict');
    expect([edocCan('rejected', 'prepare-again'), edocCan('accepted', 'prepare-again'), edocCan('ready', 'export', true), edocCan('ready', 'export')]).toEqual([true, false, false, true]);
  });
  it('the reason of a refusal in plain words', () => {
    expect(rejectionHint('کد پستی خریدار نامعتبر است (bpc)')).toBe('buyer-postal-code');
    expect(rejectionHint('Invalid tinb')).toBe('buyer-id');
    expect(rejectionHint('?')).toBe('other');
  });
  const content: EdocContent = { schema: 'ir-einvoice@1', type: 1, pattern: 'sales', subject: 'original', issueDate: '2026-12-01', invoiceLabel: 'S-1', seller: { name: 'Co', legalId: '10101010103', economicCode: null, branch: null }, buyer: { code: 'C1', name: 'Buyer', type: 'natural', nationalId: '0012345679', economicCode: null, postalCode: '123', branch: null }, lines: [], totals: { amount: '0', discount: '0', net: '0', vat: '0', total: '0' }, refTaxNumber: null };
  it('the stand-in tax system refuses a bad postal code and accepts a good record', () => {
    const tn = taxNumber('A1B2C3', '2026-12-01', 2);
    expect(simulateTaxSystem({ taxNumber: tn, content }, 'R').status).toBe('rejected');
    expect(simulateTaxSystem({ taxNumber: tn, content: { ...content, buyer: { ...content.buyer!, postalCode: '1234567890' } } }, 'R')).toEqual({ status: 'accepted', reference: 'R', reason: null });
  });
  it('the export rows carry the subject code and the reference of the original', () => {
    const rows = moadianRows({ taxNumber: 'T', content: { ...content, subject: 'correction', refTaxNumber: 'T0', lines: edocLines([{ description: 'x', quantity: '1', unitPrice: '10', taxes: [], itemId: '2330000000017' }], ['10'], null, 0) } }, () => null);
    expect(rows[0]).toMatchObject({ ins: 2, irtaxid: 'T0', sstid: '2330000000017', inp: null });
  });
});

describe('E. the purchase inbox', () => {
  const purchases = [
    { id: 'p1', label: 'P-1', sellerIds: ['10101010103'], reference: null, date: '2026-11-01', net: '1000', vat: '100' },
    { id: 'p3', label: 'P-3', sellerIds: ['14101234563'], reference: 'TN3', date: '2026-11-05', net: '500', vat: '50' },
    { id: 'p4', label: 'P-4', sellerIds: ['10860249535'], reference: null, date: '2026-11-06', net: '300', vat: '30' },
  ];
  const rows = [
    { taxNumber: 'TN1', sellerId: '۱۰۱۰۱۰۱۰۱۰۳', sellerName: 'S1', date: '2026-11-02', net: '1000', vat: '100', type: 1 as const },
    { taxNumber: 'TN2', sellerId: '99999999999', sellerName: 'S2', date: '2026-11-03', net: '200', vat: '20', type: 1 as const },
    { taxNumber: 'TN3', sellerId: '14101234563', sellerName: 'S3', date: '2026-11-05', net: '510', vat: '51', type: 1 as const },
  ];
  it('one equal (accept), one not in the books (draft purchase invoice), one 10 more (refuse: amount); P-4 waits for its seller', () => {
    const m = matchInbox(rows, purchases);
    expect(m.matches.map((x) => [x.taxNumber, x.invoiceId, x.kind, x.suggestion])).toEqual([['TN1', 'p1', 'exact', 'accept'], ['TN2', null, 'none', 'create-draft'], ['TN3', 'p3', 'amount-differs', 'reject-amount']]);
    expect(m.matches[2]!.difference).toEqual({ net: '10', vat: '1' });
    expect(m.matches[0]!.why).toEqual(['seller', 'date', 'amount']);
    expect(m.onlyInBooks.map((p) => p.id)).toEqual(['p4']);
  });
  it('importing the same list again pairs the same way (nothing doubles)', () => {
    expect(matchInbox(rows, purchases)).toEqual(matchInbox(rows, purchases));
  });
  it('reply deadline: three days before it is near, after it overdue', () => {
    expect([deadlineState('2026-12-20', '2026-12-17'), deadlineState('2026-12-25', '2026-12-17'), deadlineState('2026-12-16', '2026-12-17')]).toEqual(['near', 'open', 'overdue']);
  });
  it('input credit only from an accepted type-1 invoice in the inbox', () => {
    expect(creditOf('100', { decision: 'accept', type: 1 }, false).state).toBe('deductible');
    expect(creditOf('100', null, false)).toEqual({ state: 'pending', reason: 'not-in-inbox' });
    expect(creditOf('100', { decision: null, type: 1 }, false).reason).toBe('undecided');
    expect(creditOf('100', { decision: 'reject', type: 1 }, false).state).toBe('not-deductible');
    expect(creditOf('100', { decision: 'accept', type: 2 }, false).reason).toBe('not-type-1');
  });
});

describe('D. the VAT return draft', () => {
  const x = {
    sales: [{ id: 's', label: 'S-1', net: '3000', vat: '300', registered: true }],
    purchases: [{ id: 'a', label: 'P-1', party: 'V1', net: '1500', vat: '150', credit: 'deductible' as const, reason: 'accepted-type-1' as const }, { id: 'b', label: 'P-2', party: 'V2', net: '500', vat: '50', credit: 'pending' as const, reason: 'not-in-inbox' as const }],
    carried: '20', ledger: { output: '300', input: '200' }, adjustments: {}, decimals: 0,
  };
  it('payable 300 − 150 − 20 = 130; the input account holds 200: 50 not yet deductible, with the invoice and its supplier', () => {
    const r = vatReturn(x);
    expect([r.values['output-vat'], r.values['input-deductible'], r.values['input-pending'], r.values.carried, r.values.payable, r.values['credit-next']]).toEqual(['300', '150', '50', '20', '130', '0']);
    expect(r.difference.input).toMatchObject({ ledger: '200', deductible: '150', gap: '50' });
    expect(r.difference.input.waiting.map((w) => [w.label, w.party, w.vat])).toEqual([['P-2', 'V2', '50']]);
    expect(r.difference.output.gap).toBe('0');
  });
  it('an adjusted line replaces its figure; more input than output leaves a credit for the next quarter', () => {
    expect(vatReturn({ ...x, adjustments: { carried: '0' } }).values.payable).toBe('150');
    expect(vatReturn({ ...x, carried: '400' }).values).toMatchObject({ payable: '0', 'credit-next': '250' });
  });
});

describe('C. the quarterly transactions file and the tax system (AUD-008 figures)', () => {
  const party = { code: 'C', name: 'Client', nationalId: '0012345679', postalCode: '1234567890', type: 'natural' as const };
  const base = (id: string, net: string, edoc: TtmsItem['edoc'], scope: TtmsItem['scope'] = 'system'): TtmsItem => ({ id, label: id, side: 'sales', date: '2026-10-01', net, vat: '0', party, scope, edoc, inbox: null });
  it('100 registered, 60 refused (unresolved), 40 outside the system (reportable once): 100 + 60 + 40 = 200', () => {
    const r = ttmsClassify([base('A', '100', 'accepted'), base('B', '60', 'rejected'), base('C', '40', null, 'outside')], 0);
    expect(r.totals).toEqual({ registered: '100', reportable: '40', 'out-of-scope': '0', unresolved: '60' });
    expect(r.total).toBe('200');
    expect(r.file.map((f) => f.id)).toEqual(['C']);
  });
  it('B registered later: registered 160, reportable 40, unresolved 0', () => {
    expect(ttmsClassify([base('A', '100', 'accepted'), base('B', '60', 'accepted'), base('C', '40', null, 'outside')], 0).totals).toEqual({ registered: '160', reportable: '40', 'out-of-scope': '0', unresolved: '0' });
  });
  it('a reportable row without the party ID blocks the file; purchases in the inbox are registered; excluded rows are out of scope', () => {
    const r = ttmsClassify([{ ...base('D', '10', null, 'outside'), party: { ...party, nationalId: null } }, { ...base('E', '5', null), side: 'purchase', inbox: 'accept' }, base('F', '7', null, 'excluded')], 0);
    expect(r.blocking).toBe(1);
    expect(r.rows.map((x) => x.cls)).toEqual(['reportable', 'registered', 'out-of-scope']);
  });
});

describe('G. the legal reserve', () => {
  const g = (netProfit: string, reserveBefore: string, companyType: 'private-joint-stock' | 'limited' | null = 'private-joint-stock') => legalReserve({ netProfit, capital: '5000', reserveBefore, companyType, fraction: '0.05', capFraction: '0.1', decimals: 0 });
  it('year 1: profit 1,000, capital 5,000, reserve 450: one twentieth = 50 within the cap of 500 → 50', () => { expect(g('1000', '450')).toEqual({ amount: '50', cap: '500', rule: 'fraction' }); });
  it('year 2: the reserve at 500 → 0; a loss → 0; the company type not given → ask; a limited company → not proposed', () => {
    expect(g('1000', '500').rule).toBe('cap-reached');
    expect(g('-10', '0')).toMatchObject({ amount: '0', rule: 'loss' });
    expect(g('1000', '0', null).rule).toBe('ask-company-type');
    expect(g('1000', '0', 'limited').rule).toBe('not-joint-stock');
    expect(g('1000', '480').amount).toBe('20');
  });
  it('the tax provision is the declared tax less what is booked', () => { expect([taxProvision('375', '100', 0), taxProvision('100', '375', 0)]).toEqual(['275', '0']); });
});

describe('I. the statutory journal and the electronic books', () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({ date: '2026-10-0' + (i + 1), voucher: String(i + 1), account: '111001', name: 'Cash', description: 'x', debit: String((i + 1) * 100), credit: '0' }));
  it('pages of 2 rows: each brings the total of the page before and carries its own; the last total is the month turnover', () => {
    const j = journalPages(rows, 2, 0, 7);
    expect(j.pages.map((p) => [p.no, p.brought.debit, p.page.debit, p.carried.debit])).toEqual([[7, '0', '300', '300'], [8, '300', '700', '1000'], [9, '1000', '500', '1500']]);
    expect(j.total.debit).toBe('1500');
  });
  it('the same books give the same rows (same fingerprint); a voucher posted after the export makes it stale', () => {
    const l = [{ date: '2026-10-02', voucher: '2', line: 1, account: '1', details: [], debit: '5', credit: '0', description: 'b\nc' }, { date: '2026-10-01', voucher: '1', line: 1, account: '1', details: ['P'], debit: '1', credit: '0', description: null }];
    expect(ebookRows(l, 0)).toEqual(ebookRows([...l].reverse(), 0));
    expect(ebookRows(l, 0)[1]![8]).toBe('b c');
    expect([exportStale('2026-10-05 10:00', ['2026-10-04 09:00']), exportStale('2026-10-05 10:00', ['2026-10-06 09:00'])]).toEqual([false, true]);
  });
});

describe('the library tax pack (apps/api/src/library-content/legal-ir-tax.json, category legal-rules shared with payroll)', async () => {
  const pack = (await import('../../../apps/api/src/library-content/legal-ir-tax.json')).default as unknown as LegalRulesPack;
  const rules: TaxRule[] = pack.rules.map((r) => ({ id: r.lr ?? r.key, key: r.key, value: r.value!, unit: r.unit as TaxRule['unit'], from: r.validFrom, to: r.validTo, period: r.period ?? null, source: r.source.document, url: r.source.url ?? null, confidence: r.confidence, status: r.status, note: null }));
  it('passes the pack check (no overlap: an extended deadline is a row of its period only)', () => { expect(checkLegalPack(pack)).toEqual([]); });
  it('VAT 10 % in 1405 (LR-TAX-01); the summer 1405 file extended to 1405/08/24 (LR-TAX-13-S2); the inbox deadline is a draft', () => {
    expect(ruleAt(rules, 'ir.vat-rate', '2026-12-17')).toMatchObject({ id: 'LR-TAX-01', value: '10' });
    expect(quarterDeadlines(rules, '1405-Q2').find((d) => d.kind === 'ttms')).toMatchObject({ due: J(1405, 8, 24), rule: 'LR-TAX-13-S2', extended: true });
    expect(ruleAt(rules, 'ir.inbox-reply-days', '2026-12-17')?.status).toBe('draft');
    for (const k of ['ir.vat-rate', 'ir.einvoice-send-days', 'ir.vat-return-due-months', 'ir.ttms-due-days', 'ir.legal-reserve-fraction', 'ir.legal-reserve-cap']) expect(ruleAt(rules, k, '2026-12-17'), k).not.toBeNull();
  });
});
