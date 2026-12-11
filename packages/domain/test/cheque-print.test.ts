import { describe, expect, it } from 'vitest';
import { amountInWords, CHEQUE_LAYOUTS, discountIssue, discountLines, faWords, frWords, layoutIssue, termDiscount } from '../src/cheque-print';

describe('cash discount (F-9j, TR-07)', () => {
  it('granted on a sale: discount expense against the customer; received on a purchase: the supplier against discount income', () => {
    const party = { account: '111201', details: ['C-010'] };
    expect(discountLines('sales', '20000', party, '621104', null).map((l) => [l.account, l.details[0], l.debit, l.credit])).toEqual([['621104', null, '20000', '0'], ['111201', 'C-010', '0', '20000']]);
    expect(discountLines('purchase', '20000', { account: '211001', details: ['S-001'] }, '621105', null).map((l) => [l.account, l.details[0], l.debit, l.credit])).toEqual([['211001', 'S-001', '20000', '0'], ['621105', null, '0', '20000']]);
  });
  it('at most the open amount; the terms suggest 2% when paid within 10 days', () => {
    expect(discountIssue('1000', '1000', 0)).toBeNull();
    expect(discountIssue('1001', '1000', 0)).toBe('open');
    expect(discountIssue('0', '1000', 0)).toBe('amount');
    expect(discountIssue('1.5', '1000', 0)).toBe('amount');
    expect(termDiscount('1000000', '2', 10, '2026-06-01', '2026-06-11', 0)).toBe('20000');
    expect(termDiscount('1000000', '2', 10, '2026-06-01', '2026-06-12', 0)).toBe('0');
    expect(termDiscount('1000000', null, null, '2026-06-01', '2026-06-02', 0)).toBe('0');
  });
});

describe('amounts in words (F-9j, TR-14)', () => {
  it('Persian', () => {
    expect(faWords('0')).toBe('صفر');
    expect(faWords('15')).toBe('پانزده');
    expect(faWords('21')).toBe('بیست و یک');
    expect(faWords('105')).toBe('یکصد و پنج');
    expect(faWords('1000')).toBe('یک هزار');
    expect(faWords('1250000')).toBe('یک میلیون و دویست و پنجاه هزار');
    expect(faWords('2000300040')).toBe('دو میلیارد و سیصد هزار و چهل');
    expect(amountInWords('7500000', 'IRR', 'fa')).toBe('هفت میلیون و پانصد هزار ریال');
  });
  it('French, 1990 spelling', () => {
    expect(frWords('21')).toBe('vingt-et-un');
    expect(frWords('71')).toBe('soixante-et-onze');
    expect(frWords('80')).toBe('quatre-vingts');
    expect(frWords('81')).toBe('quatre-vingt-un');
    expect(frWords('91')).toBe('quatre-vingt-onze');
    expect(frWords('200')).toBe('deux-cents');
    expect(frWords('201')).toBe('deux-cent-un');
    expect(frWords('1000')).toBe('mille');
    expect(frWords('80000')).toBe('quatre-vingt-mille');
    expect(frWords('200000')).toBe('deux-cent-mille');
    expect(frWords('1000000')).toBe('un-million');
    expect(frWords('2000000')).toBe('deux-millions');
    expect(frWords('1980021')).toBe('un-million-neuf-cent-quatre-vingt-mille-vingt-et-un');
    expect(amountInWords('1250.50', 'EUR', 'fr')).toBe('mille-deux-cent-cinquante euros et cinquante centimes');
    expect(amountInWords('1', 'EUR', 'fr')).toBe('un euro');
    expect(amountInWords('1000000', 'EUR', 'fr')).toBe("un-million d'euros");
    expect(amountInWords('0.01', 'EUR', 'fr')).toBe('zéro euro et un centime');
  });
});

describe('the printed cheque (F-9j, TR-14)', () => {
  it('the default layouts are valid; a field outside the leaf or a leaf of no real size is refused', () => {
    expect(layoutIssue(CHEQUE_LAYOUTS.sayad)).toBeNull();
    expect(layoutIssue(CHEQUE_LAYOUTS.legacy)).toBeNull();
    expect(layoutIssue({ ...CHEQUE_LAYOUTS.sayad, width: 90 })).toBe('size');
    expect(layoutIssue({ ...CHEQUE_LAYOUTS.sayad, fields: { ...CHEQUE_LAYOUTS.sayad.fields, amount: { top: 40, start: 150, width: 40 } } })).toBe('amount');
  });
});

describe('internal audit of F-9j (F-9l)', () => {
  it('AU-18: an amount is rounded to the cent before it is read: 0.999 euro is one euro, not zero and a hundred centimes', () => {
    expect(amountInWords('0.999', 'EUR', 'fr')).toBe('un euro');
    expect(amountInWords('2.995', 'EUR', 'fr')).toBe('trois euros');
  });
  it('AU-03: the French chart has the cash-discount accounts its defaults name', async () => {
    const { FR_CHART } = await import('../src/finance-chart-fr');
    const codes = new Set(FR_CHART.map(([c]) => c));
    for (const c of ['665', '665000', '765', '765000']) expect(codes.has(c)).toBe(true);
  });
});
