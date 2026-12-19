/* Iranian payroll (ADR-097): the acceptance scenarios of docs/research/rnd/F-13-payroll.md §6.2 (A-F, H) and
   F-13a-DETAIL.md §7 (D2, J-M), on the very rules pack the library imports (apps/api/src/library-content). */
import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import pack from '../../../apps/api/src/library-content/legal-ir-payroll.json';
import { checkDecree, checkRunStep, cumulativeTax, solveDecreeFromNet, eidiIr, payrollMonthIr, payrollVoucher, ruleBook, serviceYears, settlementIr, type DecreeTerms, type LegalRulesPack, type MonthInput, type PayElement } from '../src/payroll-ir';
import { periodDates, periodKeyOf, payPeriodOf, periodShift, persianYear } from '../src/pay-period';

const P = pack as unknown as LegalRulesPack;
const book = ruleBook(P);
const els = P.elements as PayElement[];
const decree = (o: Partial<DecreeTerms> = {}): DecreeTerms => ({ id: 'd1', validFrom: '2026-03-21', validTo: null, dailyWage: '5541850', seniorityDaily: '0', housing: null, food: null, marriage: null, married: false, children: 0, hardWork: false, shift: 'none', taxReduction: 'none', items: [], ...o });
const month = (key: string, o: Partial<MonthInput> = {}): MonthInput => {
  const p = payPeriodOf(key)!;
  return { period: { key, from: p.from, to: p.to, days: p.days }, yearDays: persianYear(p.year).days, employment: { from: '2025-01-01', to: null }, decrees: [decree()],
    attendance: { worked: p.days, absent: 0, sick: 0, unrecorded: 0, restDayHours: 0 }, variable: { overtimeHours: 0, nightHours: 0, items: [] }, ytd: { taxable: '0', tax: '0', months: 0 }, previousNet: null, insuranceNo: '1234567890', ...o };
};
const line = (r: ReturnType<typeof payrollMonthIr>, code: string) => r.lines.filter((l) => l.code === code).reduce((a, l) => a + Number(l.amount), 0);

describe('payroll months (HR-1)', () => {
  it('P1405-01 is 31 days from 2026-03-21; Mehr 30; Esfand 1404 29 or 30', () => {
    expect(payPeriodOf('P1405-01')).toMatchObject({ calendar: 'persian', from: '2026-03-21', to: '2026-04-20', days: 31 });
    expect(payPeriodOf('P1405-07')!.days).toBe(30);
    expect([29, 30]).toContain(payPeriodOf('P1404-12')!.days);
    expect(periodDates('P1405-09')).toHaveLength(30);
    expect(periodDates('P1405-09')[0]).toBe('2026-11-22');
    expect(periodKeyOf('2026-12-21', 'persian')).toBe('P1405-09');
    expect(periodKeyOf('2026-12-22', 'persian')).toBe('P1405-10');
    expect(periodShift('P1405-12', 1)).toBe('P1406-01');
    expect(payPeriodOf('2026-03')).toMatchObject({ calendar: 'gregorian', days: 31 });
    expect(payPeriodOf('P1405-13')).toBeNull();
    expect(persianYear(1405)).toMatchObject({ from: '2026-03-21', days: 365 });
  });
});

describe('payroll Iran (F-13 scenarios)', () => {
  it('A: minimum wage, 30 days, married with two children: net 240,878,715', () => {
    const r = payrollMonthIr(book, month('P1405-07', { decrees: [decree({ married: true, children: 2 })] }), els);
    expect(line(r, 'wage')).toBe(166_255_500);
    expect(line(r, 'housing')).toBe(30_000_000);
    expect(line(r, 'food')).toBe(22_000_000);
    expect(line(r, 'marriage')).toBe(5_000_000);
    expect(line(r, 'child')).toBe(33_251_100);
    expect(r.totals.gross).toBe('256506600');
    expect(r.totals.insuranceBase).toBe('223255500');
    expect(r.totals.ssEmployee).toBe('15627885');
    expect(r.totals.ssEmployer).toBe('44651100');
    expect(r.totals.unemployment).toBe('6697665');
    expect(r.totals.tax).toBe('0');
    expect(r.totals.net).toBe('240878715');
    /* the "why" of the insurance line: base 223,255,500 at 7 % (UP-03) */
    const why = r.lines.find((l) => l.code === 'sso-employee')!.why;
    expect(why.inputs.base).toBe('223255500');
    expect(why.inputs.rate).toBe('0.07');
    expect(why.rules.map((u) => u.lr)).toContain('LR-SSO-01');
  });

  it('A voucher: 307,855,365 on each side; 60 % on a project goes to 511101 with its detail', () => {
    const r = payrollMonthIr(book, month('P1405-07', { decrees: [decree({ married: true, children: 2 })] }), els);
    const pay = r.lines.filter((l) => l.kind !== 'accrual');
    const v = payrollVoucher([{ lines: pay, alloc: [] }]);
    const sum = (side: 'debit' | 'credit') => v.reduce((a, l) => a.plus(l[side]), new Decimal(0)).toFixed(0);
    expect(sum('debit')).toBe('307855365');
    expect(sum('credit')).toBe('307855365');
    expect(v.find((l) => l.role === 'payroll-net-payable')!.credit).toBe('240878715');
    expect(v.find((l) => l.role === 'payroll-sso-payable')!.credit).toBe('66976650');
    expect(v.find((l) => l.role === 'payroll-other')!.debit).toBe('5000000');
    const split = payrollVoucher([{ lines: pay, alloc: [{ projectCode: 'PRJ-P1', costCenter: null, pct: 60 }, { projectCode: null, costCenter: 'OFFICE', pct: 40 }] }]);
    const prj = split.filter((l) => l.role === 'payroll-project-cost').reduce((a, l) => a.plus(l.debit), new Decimal(0));
    expect(split.every((l) => l.role !== 'payroll-project-cost' || l.project === 'PRJ-P1')).toBe(true);
    expect(prj.toFixed(0)).toBe(new Decimal(256_506_600 + 44_651_100 + 6_697_665).mul(0.6).toFixed(0));
    expect(split.reduce((a, l) => a.plus(l.debit).minus(l.credit), new Decimal(0)).toFixed(0)).toBe('0');
    /* with the accruals, the voucher still balances (each against its provision) */
    const all = payrollVoucher([{ lines: r.lines, alloc: [] }]);
    expect(all.reduce((a, l) => a.plus(l.debit).minus(l.credit), new Decimal(0)).toFixed(0)).toBe('0');
    expect(all.some((l) => l.role === 'payroll-severance-provision')).toBe(true);
  });

  it('B: Farvardin (31 days), a new decree from the 16th: wage 195,127,750 in two pieces', () => {
    const full = payrollMonthIr(book, month('P1405-01'), els);
    expect(line(full, 'wage')).toBe(171_797_350);
    const r = payrollMonthIr(book, month('P1405-01', { decrees: [decree(), decree({ id: 'd2', validFrom: '2026-04-05', dailyWage: '7000000' })] }), els);
    const w = r.lines.filter((l) => l.code === 'wage');
    expect(w.map((l) => l.amount)).toEqual(['83127750', '112000000']);
    expect(w.map((l) => l.segment)).toEqual([{ from: '2026-03-21', to: '2026-04-04' }, { from: '2026-04-05', to: '2026-04-20' }]);
    expect(line(r, 'wage')).toBe(195_127_750);
  });

  it('C: 10 hours of overtime at the minimum wage: 10,584,707; overtime under arduous work is refused', () => {
    const r = payrollMonthIr(book, month('P1405-07', { variable: { overtimeHours: 10, nightHours: 0, items: [] } }), els);
    expect(line(r, 'overtime')).toBe(10_584_707);
    const hw = payrollMonthIr(book, month('P1405-07', { decrees: [decree({ hardWork: true })], variable: { overtimeHours: 10, nightHours: 0, items: [] } }), els);
    expect(hw.checks.find((c) => c.code === 'overtime-hard-work')?.severity).toBe('blocking');
    expect(line(hw, 'hard-work')).toBeGreaterThan(0);
    const many = payrollMonthIr(book, month('P1405-07', { attendance: { worked: 2, absent: 0, sick: 0, unrecorded: 0, restDayHours: 0 }, variable: { overtimeHours: 10, nightHours: 0, items: [] } }), els);
    expect(many.checks.find((c) => c.code === 'overtime-cap')?.severity).toBe('warning');
  });

  it('K: 3 hours of overtime 3,175,412; 8 hours on a rest day 8,467,765', () => {
    const r = payrollMonthIr(book, month('P1405-07', { attendance: { worked: 30, absent: 0, sick: 0, unrecorded: 0, restDayHours: 8 }, variable: { overtimeHours: 3, nightHours: 0, items: [] } }), els);
    expect(line(r, 'overtime')).toBe(3_175_412);
    expect(line(r, 'holiday-work')).toBe(8_467_765);
  });

  it('D: cumulative tax 20 / 20 / 70 million when pay rises in month 3', () => {
    const br = book.brackets('ir.tax-brackets-monthly', '2026-04-01').b;
    const m = 1_000_000;
    const t1 = cumulativeTax(br, new Decimal(600 * m), 1, new Decimal(0));
    const t2 = cumulativeTax(br, new Decimal(1200 * m), 2, new Decimal(0));
    const t3 = cumulativeTax(br, new Decimal(2300 * m), 3, new Decimal(0));
    expect([t1, t2.minus(t1), t3.minus(t2)].map((x) => x.div(m).toNumber())).toEqual([20, 20, 70]);
  });

  it('D2: with 2/7 of the employee insurance deducted, month 1 tax is 18,800,000 (not 20,000,000)', () => {
    const br = book.brackets('ir.tax-brackets-monthly', '2026-04-01').b;
    const frac = book.value('ir.tax-sso-deduction', '2026-04-01');
    expect(frac.use.status).toBe('draft');
    const ded = new Decimal(42_000_000).mul(frac.v).toDecimalPlaces(0);
    expect(ded.toFixed(0)).toBe('12000000');
    expect(cumulativeTax(br, new Decimal(600_000_000).minus(ded), 1, new Decimal(0)).toFixed(0)).toBe('18800000');
    /* in a month: taxable = taxable pay − 2/7 of the employee share; a draft rule raises a warning */
    const r = payrollMonthIr(book, month('P1405-07', { decrees: [decree({ dailyWage: '40000000' })] }), els);
    expect(r.totals.ssoDeduction).toBe(new Decimal(r.totals.ssEmployee).mul(2).div(7).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0));
    expect(new Decimal(r.totals.taxable).toFixed(0)).toBe(new Decimal(r.totals.gross).minus(r.totals.ssoDeduction).toFixed(0));
    expect(r.checks.find((c) => c.code === 'draft-rule')?.params.rules).toContain('ir.tax-sso-deduction');
    /* a company's own value (7/7, with its reason) replaces the draft rule and is shown as the company's */
    const own = ruleBook(P, [{ key: 'ir.tax-sso-deduction', value: '1', validFrom: '2026-03-21', reason: 'Ruling 591 applied by our tax adviser' }]);
    const r2 = payrollMonthIr(own, month('P1405-07', { decrees: [decree({ dailyWage: '40000000' })] }), els);
    expect(r2.totals.ssoDeduction).toBe(r2.totals.ssEmployee);
    expect(r2.rules.find((u) => u.key === 'ir.tax-sso-deduction')!.status).toBe('company');
  });

  it('D (in months): the same month again with its year-to-date withholds only the difference', () => {
    const r1 = payrollMonthIr(book, month('P1405-01', { decrees: [decree({ dailyWage: '25000000' })] }), els);
    const r2 = payrollMonthIr(book, month('P1405-02', { decrees: [decree({ dailyWage: '25000000' })], ytd: { taxable: r1.ytd.taxable, tax: r1.ytd.tax, months: 1 } }), els);
    expect(Number(r1.totals.tax)).toBeGreaterThan(0);
    expect(r2.ytd.months).toBe(2);
    expect(new Decimal(r2.ytd.tax).minus(r1.ytd.tax).toFixed(0)).toBe(r2.totals.tax);
  });

  it('E: the insurance ceiling is 7 × the minimum daily wage × the days: 1,163,788,500 (30 days), 1,202,581,450 (31)', () => {
    const r = payrollMonthIr(book, month('P1405-07', { decrees: [decree({ dailyWage: '50000000' })] }), els);
    expect(r.totals.insuranceBase).toBe('1163788500');
    expect(r.totals.ssEmployee).toBe('81465195');
    const l = payrollMonthIr(book, month('P1405-01', { decrees: [decree({ dailyWage: '50000000' })] }), els);
    expect(l.totals.insuranceBase).toBe('1202581450');
  });

  it('J: ended on 15 Azar: 15 days paid, net 120,439,357', () => {
    const r = payrollMonthIr(book, month('P1405-09', { employment: { from: '2024-01-01', to: '2026-12-06' }, decrees: [decree({ married: true, children: 2 })] }), els);
    expect(r.days.wage).toBe(15);
    expect(line(r, 'wage')).toBe(83_127_750);
    expect(line(r, 'child')).toBe(16_625_550);
    expect(r.totals.gross).toBe('128253300');
    expect(r.totals.insuranceBase).toBe('111627750');
    expect(r.totals.ssEmployee).toBe('7813943');
    expect(r.totals.ssEmployer).toBe('22325550');
    expect(r.totals.unemployment).toBe('3348833');
    expect(r.totals.net).toBe('120439357');
  });

  it('days not paid: absence, sick leave and unrecorded days; paid leave and rest days are paid', () => {
    const r = payrollMonthIr(book, month('P1405-07', { attendance: { worked: 25, absent: 2, sick: 1, unrecorded: 1, restDayHours: 0 } }), els);
    expect(r.days.wage).toBe(26);
    expect(line(r, 'wage')).toBe(5_541_850 * 26);
    expect(r.checks.find((c) => c.code === 'unrecorded')).toBeTruthy();
  });

  it('checks: below the minimum is blocking; a 20 % change against last month is a warning', () => {
    const low = payrollMonthIr(book, month('P1405-07', { decrees: [decree({ dailyWage: '5000000' })] }), els);
    expect(low.checks.find((c) => c.code === 'below-minimum')?.severity).toBe('blocking');
    const v = payrollMonthIr(book, month('P1405-07', { previousNet: '100000000' }), els);
    expect(v.checks.find((c) => c.code === 'variance')?.severity).toBe('warning');
    const noIns = payrollMonthIr(book, month('P1405-07', { insuranceNo: null }), els);
    expect(noIns.checks.find((c) => c.code === 'no-insurance-no')).toBeTruthy();
  });

  it('a decree below the legal floor is refused (UP-04)', () => {
    expect(checkDecree(book, decree({ dailyWage: '5541849' }))).toContain('below-minimum');
    expect(checkDecree(book, decree({ housing: '29999999' }))).toContain('housing-below');
    expect(checkDecree(book, decree({ married: true, marriage: '1000' }))).toContain('marriage-below');
    expect(checkDecree(book, decree())).toEqual([]);
    expect(checkDecree(book, decree({ validTo: '2026-01-01' }))).toEqual(['dates']);
  });

  it('F: settlement after 2.5 years at 6,000,000 a day, 5 leave days, half a year: 450 + 30 + 180 million', () => {
    const r = settlementIr(book, '2026-09-22', { baseDaily: '6000000', years: '2.5', leaveDays: 5, eidi: { workedDays: 183, yearDays: 366, paid: false }, ytd: { taxable: '0', tax: '0', months: 6 }, taxReduction: 'none', deductions: [] });
    expect(r.lines.map((l) => [l.code, l.amount])).toEqual([['severance', '450000000'], ['leave-buyout', '30000000'], ['eidi', '180000000']]);
    expect(r.tax).toBe('0');
    expect(r.net).toBe('660000000');
    expect(serviceYears('2024-03-20', '2026-09-19')).toBe('2.5041');
    /* the New Year bonus is capped at 90 days of the minimum wage: 498,766,500 */
    expect(eidiIr(book, '2026-12-01', { baseDaily: '20000000', workedDays: 365, yearDays: 365 }).amount).toBe('498766500');
    expect(eidiIr(book, '2026-12-01', { baseDaily: '20000000', workedDays: 365, yearDays: 365 }).taxable).toBe('98766500');
  });

  it('H and M: the preparer never approves; nobody approves their own pay; blocking checks stop the submission', () => {
    const f = { state: 'submitted' as const, actor: 'a', preparedBy: 'a', actorIsPaid: false, blocking: 0, openWarnings: 0, inputChanged: false };
    expect(checkRunStep('approve', f)).toBe('own-run');
    expect(checkRunStep('approve', { ...f, actor: 'b', actorIsPaid: true })).toBe('own-pay');
    expect(checkRunStep('approve', { ...f, actor: 'b' })).toBeNull();
    expect(checkRunStep('approve', { ...f, actor: 'b', inputChanged: true })).toBe('stale-input');
    expect(checkRunStep('submit', { ...f, state: 'calculated', blocking: 1 })).toBe('blocking-checks');
    expect(checkRunStep('submit', { ...f, state: 'calculated', openWarnings: 2 })).toBe('open-warnings');
    expect(checkRunStep('post', { ...f, state: 'submitted' })).toBe('state');
    expect(checkRunStep('return', { ...f, state: 'posted' })).toBe('state');
  });

  it('every rule of the pack has a source, a date and a status; uncertain ones are drafts', () => {
    for (const r of P.rules) {
      expect(r.source.document.length).toBeGreaterThan(5);
      expect(r.validFrom).toBe('2026-03-21');
      expect(['source-read', 'draft']).toContain(r.status);
      expect(r.value !== undefined || !!r.brackets?.length).toBe(true);
    }
    expect(P.rules.find((r) => r.key === 'ir.tax-sso-deduction')!.status).toBe('draft');
  });
});

describe('legal pack check (library content legal-rules@1)', () => {
  it('the imported pack passes; a missing rule or two overlapping rows of one rule are refused', async () => {
    const { checkLegalPack } = await import('../src/payroll-ir');
    expect(checkLegalPack(P)).toEqual([]);
    expect(checkLegalPack({ ...P, rules: P.rules.filter((r) => r.key !== 'ir.sso-employee') })).toContainEqual({ path: 'rules.ir.sso-employee', code: 'missing-rule' });
    const dup = { ...P.rules.find((r) => r.key === 'ir.min-daily-wage')!, validFrom: '2026-06-01' };
    expect(checkLegalPack({ ...P, rules: [...P.rules, dup] }).some((x) => x.code === 'overlap')).toBe(true);
    const next = { ...P.rules.find((r) => r.key === 'ir.min-daily-wage')!, validFrom: '2027-03-21', value: '7000000' };
    const closed = P.rules.map((r) => (r.key === 'ir.min-daily-wage' ? { ...r, validTo: '2027-03-20' } : r));
    expect(checkLegalPack({ ...P, rules: [...closed, next] })).toEqual([]);
    /* the next year's row is read from its day on, the old one before it */
    const b = ruleBook({ rules: [...closed, next] });
    expect(b.value('ir.min-daily-wage', '2027-03-20').v.toString()).toBe('5541850');
    expect(b.value('ir.min-daily-wage', '2027-03-21').v.toString()).toBe('7000000');
  });
});

describe('F-075: the decree from an agreed net (legacy brk.js)', () => {
  const base = { seniorityDaily: '0', housing: null, food: null, marriage: null, married: true, children: 2, hardWork: false, shift: 'none' as const, taxReduction: 'none' as const, items: [] };
  const own: PayElement = { code: 'site-allowance', label: { en: 'Site allowance', fr: 'Indemnité de chantier', fa: 'فوق‌العاده‌ی کارگاه' }, kind: 'earning', insurable: true, taxable: true, role: 'payroll-other' };
  const netOf = (terms: Omit<DecreeTerms, 'id' | 'validFrom' | 'validTo'>, el = els) => payrollMonthIr(book, month('P1405-07', { decrees: [{ ...terms, id: 'x', validFrom: '2026-03-21', validTo: null }] }), el).totals.net;
  it('scenario A backwards: an agreed net of 240,878,715 gives back the minimum daily wage', () => {
    const r = solveDecreeFromNet(book, els, { agreedNet: '240878715', validFrom: '2026-09-23', residual: 'wage', base });
    expect(r.ok).toBe(true);
    expect(r.value).toBe('5541850');
    expect(r.diff).toBe('0');
  });
  it('residual wage: 500,000,000 net is met within 30 rials; the decree pays it in a 30-day month', () => {
    const r = solveDecreeFromNet(book, els, { agreedNet: '500000000', validFrom: '2026-09-23', residual: 'wage', base });
    expect(r.ok).toBe(true);
    expect(Math.abs(Number(r.diff))).toBeLessThanOrEqual(30);
    expect(Number(netOf(r.terms!)) - 500_000_000).toBe(Number(r.diff));
    expect(r.terms!.agreedNet).toBe('500000000');
    expect(r.tolerance).toBe('30');
    /* the closest whole rial: one rial more or less is never nearer the agreed net */
    const gap = (w: number) => Math.abs(Number(netOf({ ...r.terms!, dailyWage: String(w) })) - 500_000_000);
    expect(gap(Number(r.value))).toBeLessThanOrEqual(gap(Number(r.value) - 1));
    expect(gap(Number(r.value))).toBeLessThanOrEqual(gap(Number(r.value) + 1));
  });
  it('residual wage: when one rial more is nearer the agreed net, that is the one taken', () => {
    const w0 = 6_000_000;
    const n0 = Number(netOf({ ...base, dailyWage: String(w0), items: [] }));
    const n1 = Number(netOf({ ...base, dailyWage: String(w0 + 1), items: [] }));
    const target = n1 - 1; /* just under the next rial's net: far from w0's, one rial from w0 + 1's */
    expect(target - n0).toBeGreaterThan(1);
    const r = solveDecreeFromNet(book, els, { agreedNet: String(target), validFrom: '2026-09-23', residual: 'wage', base });
    expect(r.value).toBe(String(w0 + 1));
    expect(r.diff).toBe('1');
  });
  it('residual item: the wage stays at the minimum, the site allowance is solved to the rial', () => {
    const el = [...els, own];
    const r = solveDecreeFromNet(book, el, { agreedNet: '400000000', validFrom: '2026-09-23', residual: 'item', itemCode: 'site-allowance', base });
    expect(r.ok).toBe(true);
    expect(r.terms!.dailyWage).toBe('5541850');
    expect(Math.abs(Number(r.diff))).toBeLessThanOrEqual(1);
    expect(r.tolerance).toBe('1');
    expect(r.terms!.items).toEqual([{ code: 'site-allowance', amount: r.value, basis: 'monthly' }]);
    expect(netOf(r.terms!, el)).toBe(r.net);
  });
  it('a net below the legal minimum gives no decree, but the minimum net; a high net reaches the insurance ceiling; no item, no item mode', () => {
    const low = solveDecreeFromNet(book, els, { agreedNet: '100000000', validFrom: '2026-09-23', residual: 'wage', base });
    expect(low.ok).toBe(false);
    expect(low.issue).toBe('below-minimum-net');
    expect(low.minimumNet).toBe('240878715');
    const high = solveDecreeFromNet(book, els, { agreedNet: '2000000000', validFrom: '2026-09-23', residual: 'wage', base });
    expect(high.ok).toBe(true);
    expect(high.atCeiling).toBe(true);
    expect(solveDecreeFromNet(book, els, { agreedNet: '400000000', validFrom: '2026-09-23', residual: 'item', itemCode: 'nope', base }).issue).toBe('no-residual-item');
  });
});

describe('F-077: loans, advances and penalties in the payslip', () => {
  it('an advance in three parts is split in whole rials, the rest on the last; parts fall month by month, a missed one is taken later, a deducted one never twice', async () => {
    const { advanceParts, advancesDue } = await import('../src/payroll-ir');
    expect(advanceParts('100000000', 'three')).toEqual(['33333333', '33333333', '33333334']);
    expect(advanceParts('50000000', 'one')).toEqual(['50000000']);
    expect(advanceParts('50000001', 'two')).toEqual(['25000000', '25000001']);
    const idx = (k: string) => { const p = payPeriodOf(k)!; return p.year * 12 + p.month; };
    const forms = [{ id: 'f1', number: 'AD-1', amount: '90000000', how: 'three', month: 'P1405-07' }];
    expect(advancesDue(forms, idx, 'P1405-06', new Set())).toEqual([]);
    expect(advancesDue(forms, idx, 'P1405-07', new Set()).map((x) => [x.part, x.amount])).toEqual([[1, '30000000']]);
    /* Aban's run never happened: Azar takes parts 2 and 3; part 1, deducted in Mehr, is not taken again */
    expect(advancesDue(forms, idx, 'P1405-09', new Set(['f1#1'])).map((x) => [x.part, x.of])).toEqual([[2, 3], [3, 3]]);
  });
  it('a loan instalment and an advance are deducted with their why; the voucher credits the staff receivable with the person\'s detail', async () => {
    const { PAYROLL_SYSTEM_ELEMENTS } = await import('../src/payroll-ir');
    const el = [...els, ...PAYROLL_SYSTEM_ELEMENTS];
    const r = payrollMonthIr(book, month('P1405-07', { variable: { overtimeHours: 0, nightHours: 0, items: [
      { code: 'loan', amount: '12000000', ref: { loan: 'L-7', instalment: '3' }, party: 'EMP-001' },
      { code: 'advance', amount: '30000000', ref: { form: 'AD-1', part: '1/3' }, party: 'EMP-001' },
    ] } }), el);
    const loan = r.lines.find((l) => l.code === 'loan')!;
    expect(loan.amount).toBe('12000000');
    expect(loan.why.inputs).toMatchObject({ loan: 'L-7', instalment: '3' });
    expect(Number(r.totals.deductions)).toBe(42_000_000);
    const base = payrollMonthIr(book, month('P1405-07'), el);
    expect(Number(base.totals.net) - Number(r.totals.net)).toBe(42_000_000);
    const v = payrollVoucher([{ lines: r.lines.filter((l) => l.kind !== 'accrual'), alloc: [] }]);
    const ded = v.filter((l) => l.role === 'payroll-deduction');
    expect(ded).toEqual([{ role: 'payroll-deduction', debit: '0', credit: '42000000', project: null, costCenter: null, party: 'EMP-001' }]);
    expect(v.reduce((a, l) => a.plus(l.debit).minus(l.credit), new Decimal(0)).toFixed(0)).toBe('0');
  });
  it('overtime from approved forms says so in its why', () => {
    const r = payrollMonthIr(book, month('P1405-07', { variable: { overtimeHours: 10, nightHours: 0, items: [], overtimeSource: 'forms: OT-12, OT-15' } }), els);
    expect(r.lines.find((l) => l.code === 'overtime')!.why.inputs.source).toBe('forms: OT-12, OT-15');
  });
});
