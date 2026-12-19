/* Iranian payroll engine (ADR-097, F-13 P-04; docs/research/rnd/F-13a-DETAIL.md §3). Pure and deterministic: the same
   decrees, certified month, rules and inputs give the same result, line for line. Every legal number comes from the
   rules pack of the PAX library (legal-rules@1, LEGAL-REGISTER-1405 ids), never from this file: here are only the
   formulas. Exact decimals (decimal.js); each line of the payslip is rounded once, to the rial, half up; totals are
   sums of the rounded lines so the payslip, the lists and the voucher always agree. Every line keeps its "why": the
   formula with its inputs and the rules (key, LR id, validation status) it used. */
import Decimal from 'decimal.js';

export type PayL3 = { en: string; fr: string; fa: string };
export const PAYROLL_ENGINE_VERSION = 'ir-1.0.0';

/* ---------------------------------------------------------------- the rules pack (library content legal-rules@1) */
export type RuleStatus = 'source-read' | 'draft';
export interface LegalRule {
  key: string; lr: string | null;
  /* a plain value (decimal, or a fraction "2/7"), or brackets: each from a threshold (monthly, before scaling) at a rate */
  value?: string; brackets?: { from: string; rate: string }[];
  unit: string; validFrom: string; validTo: string | null;
  /* ADR-098: a row of one tax period only (an extended deadline), never overlapping the dated rows */
  period?: string | null;
  status: RuleStatus; confidence: 'high' | 'medium' | 'low';
  source: { document: string; via: string; url?: string | null };
  overridable: boolean;
  label: PayL3; note?: PayL3 | null;
}
export type PayLineKind = 'earning' | 'deduction' | 'employer' | 'accrual';
/* a statutory element of the country pack, or one a company adds (hr_pay_elements) */
export interface PayElement { code: string; label: PayL3; kind: PayLineKind; insurable: boolean; taxable: boolean; role: string; lr?: string | null }
export interface LegalRulesPack { country: string; domain: 'payroll' | 'tax'; rules: LegalRule[]; elements: PayElement[] }
/* a company's own value for an overridable rule, with its reason (LR-TAX-11 and the like) */
export interface RuleOverride { key: string; value: string; validFrom: string; reason: string }

export interface RuleUse { key: string; lr: string | null; status: RuleStatus | 'company'; value: string }
export class RuleMissing extends Error { constructor(readonly key: string, readonly date: string) { super(`rule ${key} missing on ${date}`); } }

const num = (v: string): Decimal => { const m = /^\s*(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/.exec(v); return m ? new Decimal(m[1]!).div(m[2]!) : new Decimal(v); };

/** the rules of a pack, with the company's overrides, as they stood on a day */
export function ruleBook(pack: Pick<LegalRulesPack, 'rules'>, overrides: readonly RuleOverride[] = []) {
  const valid = (r: { validFrom: string; validTo?: string | null }, d: string) => r.validFrom <= d && (!r.validTo || d <= r.validTo);
  const rule = (key: string, date: string): LegalRule => {
    const c = pack.rules.filter((r) => r.key === key && valid(r, date)).sort((a, b) => b.validFrom.localeCompare(a.validFrom));
    if (!c[0]) throw new RuleMissing(key, date);
    return c[0];
  };
  const override = (key: string, date: string) => overrides.filter((o) => o.key === key && o.validFrom <= date).sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
  return {
    rule,
    value(key: string, date: string): { v: Decimal; use: RuleUse } {
      const r = rule(key, date);
      const o = r.overridable ? override(key, date) : undefined;
      const raw = o ? o.value : r.value;
      if (raw === undefined) throw new RuleMissing(key, date);
      return { v: num(raw), use: { key, lr: r.lr, status: o ? 'company' : r.status, value: raw } };
    },
    brackets(key: string, date: string): { b: { from: Decimal; rate: Decimal }[]; use: RuleUse } {
      const r = rule(key, date);
      if (!r.brackets?.length) throw new RuleMissing(key, date);
      return { b: r.brackets.map((x) => ({ from: new Decimal(x.from), rate: num(x.rate) })).sort((a, b) => a.from.cmp(b.from)), use: { key, lr: r.lr, status: r.status, value: r.brackets.map((x) => `${x.from}@${x.rate}`).join(';') } };
    },
  };
}
export type RuleBook = ReturnType<typeof ruleBook>;

/* the rules the Iranian engine reads, and the elements it writes (a pack without one of them is refused by the library) */
export const IR_PAYROLL_RULE_KEYS = ['ir.min-daily-wage', 'ir.housing-monthly', 'ir.food-monthly', 'ir.marriage-monthly', 'ir.child-days', 'ir.hours-divisor', 'ir.overtime-rate', 'ir.overtime-max-daily-hours',
  'ir.night-rate', 'ir.shift-rate-two', 'ir.shift-rate-three', 'ir.shift-rate-night', 'ir.holiday-work-rate', 'ir.sso-employee', 'ir.sso-employer', 'ir.unemployment', 'ir.hard-work-extra',
  'ir.sso-ceiling-multiple', 'ir.tax-brackets-monthly', 'ir.tax-sso-deduction', 'ir.tax-reduction-less-developed', 'ir.eidi-days', 'ir.eidi-cap-days', 'ir.eidi-tax-exempt', 'ir.severance-days-per-year'] as const;
export const IR_PAYROLL_ELEMENTS = ['wage', 'seniority', 'housing', 'food', 'marriage', 'child', 'shift', 'overtime', 'holiday-work', 'night', 'sso-employee', 'income-tax', 'sso-employer', 'unemployment', 'hard-work', 'eidi-accrual', 'severance-accrual', 'eidi', 'severance', 'leave-buyout'] as const;
export function checkLegalPack(p: LegalRulesPack): { path: string; code: string }[] {
  const out: { path: string; code: string }[] = [];
  if (p.country === 'IR' && p.domain === 'payroll') {
    for (const k of IR_PAYROLL_RULE_KEYS) if (!p.rules.some((r) => r.key === k)) out.push({ path: `rules.${k}`, code: 'missing-rule' });
    for (const c of IR_PAYROLL_ELEMENTS) if (!p.elements.some((e) => e.code === c)) out.push({ path: `elements.${c}`, code: 'missing-element' });
  }
  p.rules.forEach((a, i) => p.rules.forEach((b, j) => {
    if (j <= i || a.key !== b.key || (a.period ?? null) !== (b.period ?? null)) return;
    if (a.validFrom <= (b.validTo ?? '9999-12-31') && b.validFrom <= (a.validTo ?? '9999-12-31')) out.push({ path: `rules.${j}`, code: 'overlap' });
  }));
  const codes = new Set<string>();
  p.elements.forEach((e, i) => { if (codes.has(e.code)) out.push({ path: `elements.${i}`, code: 'duplicate' }); codes.add(e.code); });
  return out;
}

/* rial, half up, once per line */
export const rial = (d: Decimal): Decimal => d.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
const s = (d: Decimal) => d.toFixed(0);

/* ---------------------------------------------------------------- the employment decree (حکم کارگزینی) */
export type ShiftKind = 'none' | 'two' | 'three' | 'night';
export interface DecreeTerms {
  id: string; validFrom: string; validTo: string | null;
  dailyWage: string; seniorityDaily: string;
  /* monthly amounts; null = the statutory amount of the rules on that day */
  housing: string | null; food: string | null; marriage: string | null;
  married: boolean; children: number; hardWork: boolean; shift: ShiftKind; taxReduction: 'none' | 'less-developed';
  items: { code: string; amount: string; basis: 'monthly' | 'daily' }[];
  /* F-075: the agreed monthly net the decree was worked out from, and what was solved (kept for the record; the engine
     pays the decree's items, never the net itself) */
  agreedNet?: string | null; residual?: 'wage' | 'item' | null;
}
export type DecreeIssue = 'below-minimum' | 'housing-below' | 'food-below' | 'marriage-below' | 'children' | 'dates' | 'amount';

/** the legal floor of a decree on its first day (blocking, UP-04): never below the minimum daily wage nor the statutory allowances */
export function checkDecree(book: RuleBook, d: Pick<DecreeTerms, 'validFrom' | 'validTo' | 'dailyWage' | 'seniorityDaily' | 'housing' | 'food' | 'marriage' | 'married' | 'children'>): DecreeIssue[] {
  const out: DecreeIssue[] = [];
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(d.validFrom) || (d.validTo && (!day.test(d.validTo) || d.validTo < d.validFrom))) return ['dates'];
  const amt = (v: string | null) => v === null || /^\d+(\.\d+)?$/.test(v);
  if (![d.dailyWage, d.seniorityDaily, d.housing, d.food, d.marriage].every(amt)) return ['amount'];
  if (!Number.isInteger(d.children) || d.children < 0 || d.children > 20) out.push('children');
  const at = d.validFrom;
  if (new Decimal(d.dailyWage).lt(book.value('ir.min-daily-wage', at).v)) out.push('below-minimum');
  if (d.housing !== null && new Decimal(d.housing).lt(book.value('ir.housing-monthly', at).v)) out.push('housing-below');
  if (d.food !== null && new Decimal(d.food).lt(book.value('ir.food-monthly', at).v)) out.push('food-below');
  if (d.married && d.marriage !== null && new Decimal(d.marriage).lt(book.value('ir.marriage-monthly', at).v)) out.push('marriage-below');
  return out;
}

/* ---------------------------------------------------------------- the month */
export interface MonthInput {
  period: { key: string; from: string; to: string; days: number };
  /* the year's length (365 or 366) for monthly accruals */
  yearDays: number;
  employment: { from: string | null; to: string | null };
  decrees: DecreeTerms[];
  /* the payroll certification of the HR month (ADR-062): never re-entered here */
  attendance: { worked: number; absent: number; sick: number; unrecorded: number; restDayHours: number };
  /* the month's variable inputs, each entered with its reason (overtime and night hours until HR-2 gives them) */
  /* items: a company element or (F-077) a deduction the run gathered by itself, with where it came from (a loan
     instalment, an approved advance or penalty form) for its "why" and, for the voucher, the person's detail code */
  variable: { overtimeHours: number; nightHours: number; items: { code: string; amount: string; ref?: Record<string, string>; party?: string | null }[]; overtimeSource?: string | null };
  /* the same legal entity, the same tax year, months before this one */
  ytd: { taxable: string; tax: string; months: number };
  previousNet: string | null;
  insuranceNo: string | null;
}
export interface PayLine {
  code: string; kind: PayLineKind; label: PayL3; amount: string; insurable: boolean; taxable: boolean; role: string | null;
  segment: { from: string; to: string } | null;
  why: { formula: string; inputs: Record<string, string>; rules: RuleUse[] };
  /* F-077: the person's detail code on a deduction owed to the company (a loan or an advance), for the voucher */
  party?: string | null;
}
export type CheckCode = 'below-minimum' | 'below-statutory' | 'net-not-positive' | 'overtime-hard-work' | 'overtime-cap' | 'variance' | 'unrecorded' | 'draft-rule' | 'no-insurance-no' | 'no-wage-days' | 'negative-tax' | 'loan-interest' | 'overtime-unseen';
export interface PayCheck { code: CheckCode; severity: 'blocking' | 'warning'; params: Record<string, string> }
export interface PayTotals {
  gross: string; insurable: string; insuranceBase: string; ssEmployee: string; ssEmployer: string; unemployment: string; hardWork: string;
  ssoDeduction: string; taxable: string; tax: string; deductions: string; net: string; employerCost: string; eidiAccrual: string; severanceAccrual: string;
}
export interface PayResult {
  lines: PayLine[]; totals: PayTotals;
  days: { month: number; wage: number; segments: { from: string; to: string; days: number; wageDays: number; decreeId: string }[] };
  ytd: { taxable: string; tax: string; months: number };
  checks: PayCheck[]; rules: RuleUse[];
}

const DAY = 86_400_000;
const t = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);
const daysIncl = (a: string, b: string) => Math.round((t(b) - t(a)) / DAY) + 1;
const max = (a: string, b: string) => (a > b ? a : b);
const min = (a: string, b: string) => (a < b ? a : b);

/** the pieces of the month each decree covers (a later decree ends the one before it the day before it starts) */
export function decreeSegments(decrees: readonly DecreeTerms[], from: string, to: string, employment: { from: string | null; to: string | null }) {
  const sorted = [...decrees].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  const out: { decree: DecreeTerms; from: string; to: string; days: number }[] = [];
  sorted.forEach((d, i) => {
    const next = sorted[i + 1];
    const end = [d.validTo, next ? iso(t(next.validFrom) - DAY) : null, employment.to].filter((x): x is string => !!x).reduce(min, to);
    const start = [d.validFrom, employment.from].filter((x): x is string => !!x).reduce(max, from);
    if (start <= end) out.push({ decree: d, from: start, to: end, days: daysIncl(start, end) });
  });
  return out;
}

/** cumulative tax of the year: brackets scaled by the months, minus the tax already withheld (scenario D) */
export function cumulativeTax(br: { from: Decimal; rate: Decimal }[], ytdTaxable: Decimal, months: number, reduction: Decimal) {
  let tax = new Decimal(0);
  br.forEach((b, i) => {
    const lo = b.from.mul(months); const hi = br[i + 1] ? br[i + 1]!.from.mul(months) : null;
    const part = Decimal.max(0, (hi ? Decimal.min(ytdTaxable, hi) : ytdTaxable).minus(lo));
    tax = tax.plus(part.mul(b.rate));
  });
  return rial(tax.mul(new Decimal(1).minus(reduction)));
}

export function payrollMonthIr(book: RuleBook, x: MonthInput, elements: readonly PayElement[]): PayResult {
  const el = (code: string): PayElement => elements.find((e) => e.code === code) ?? { code, label: { en: code, fr: code, fa: code }, kind: 'earning', insurable: false, taxable: true, role: 'payroll-other' };
  const used = new Map<string, RuleUse>();
  const val = (key: string, date: string) => { const r = book.value(key, date); used.set(key, r.use); return r; };
  const lines: PayLine[] = [];
  const checks: PayCheck[] = [];
  const push = (code: string, amount: Decimal, formula: string, inputs: Record<string, string>, rules: RuleUse[], segment: { from: string; to: string } | null = null) => {
    const e = el(code); const a = rial(amount);
    if (a.isZero()) return;
    lines.push({ code, kind: e.kind, label: e.label, amount: s(a), insurable: e.insurable, taxable: e.taxable, role: e.role, segment, why: { formula, inputs, rules } });
  };
  const P = x.period;
  const segs = decreeSegments(x.decrees, P.from, P.to, x.employment);
  /* days not paid: absence, sick leave (social security pays it) and days nobody recorded, from the last piece backwards */
  let off = Math.max(0, x.attendance.absent) + Math.max(0, x.attendance.sick) + Math.max(0, x.attendance.unrecorded);
  const wageDays = segs.map((g) => g.days);
  for (let i = wageDays.length - 1; i >= 0 && off > 0; i--) { const k = Math.min(off, wageDays[i]!); wageDays[i]! -= k; off -= k; }
  const W = wageDays.reduce((a, b) => a + b, 0);
  const M = P.days;
  const many = segs.length > 1;
  segs.forEach((g, i) => {
    const d = g.decree; const w = wageDays[i]!; const at = g.from; const seg = many ? { from: g.from, to: g.to } : null;
    const minD = val('ir.min-daily-wage', at);
    if (new Decimal(d.dailyWage).lt(minD.v)) checks.push({ code: 'below-minimum', severity: 'blocking', params: { from: g.from } });
    if (w <= 0) return;
    const share = `${w}/${M}`;
    push('wage', new Decimal(d.dailyWage).mul(w), `${d.dailyWage} × ${w}`, { dailyWage: d.dailyWage, days: String(w) }, [], seg);
    if (new Decimal(d.seniorityDaily).gt(0)) push('seniority', new Decimal(d.seniorityDaily).mul(w), `${d.seniorityDaily} × ${w}`, { seniorityDaily: d.seniorityDaily, days: String(w) }, [], seg);
    const monthly = (code: 'housing' | 'food' | 'marriage', key: string, agreed: string | null) => {
      const r = val(key, at);
      if (agreed !== null && new Decimal(agreed).lt(r.v)) checks.push({ code: 'below-statutory', severity: 'blocking', params: { item: code } });
      const amount = agreed !== null ? new Decimal(agreed) : r.v;
      push(code, amount.mul(w).div(M), `${s(amount)} × ${share}`, { monthly: s(amount), days: String(w), monthDays: String(M) }, agreed !== null ? [] : [r.use], seg);
    };
    monthly('housing', 'ir.housing-monthly', d.housing);
    monthly('food', 'ir.food-monthly', d.food);
    if (d.married) monthly('marriage', 'ir.marriage-monthly', d.marriage);
    if (d.children > 0) {
      const k = val('ir.child-days', at);
      const per = minD.v.mul(k.v);
      push('child', per.mul(d.children).mul(w).div(M), `${d.children} × ${s(k.v)} × ${s(minD.v)} × ${share}`, { children: String(d.children), minDailyWage: s(minD.v), days: String(w), monthDays: String(M) }, [k.use, minD.use], seg);
    }
    for (const it of d.items) {
      const a = new Decimal(it.amount);
      if (it.basis === 'daily') push(it.code, a.mul(w), `${it.amount} × ${w}`, { daily: it.amount, days: String(w) }, [], seg);
      else push(it.code, a.mul(w).div(M), `${it.amount} × ${share}`, { monthly: it.amount, days: String(w), monthDays: String(M) }, [], seg);
    }
    if (d.shift !== 'none') {
      const r = val(`ir.shift-rate-${d.shift}`, at);
      const base = new Decimal(d.dailyWage).plus(d.seniorityDaily).mul(w);
      push('shift', base.mul(r.v), `${s(base)} × ${r.v.toString()}`, { base: s(base), rate: r.v.toString() }, [r.use], seg);
    }
  });
  const last = segs[segs.length - 1]?.decree ?? null;
  const at = segs[segs.length - 1]?.from ?? P.from;
  const baseDaily = last ? new Decimal(last.dailyWage).plus(last.seniorityDaily) : new Decimal(0);
  /* hourly wage = (daily wage + seniority) ÷ the hours divisor (44 h ÷ 6 days, a rule) */
  if (last && (x.variable.overtimeHours > 0 || x.variable.nightHours > 0 || x.attendance.restDayHours > 0)) {
    const div = val('ir.hours-divisor', at);
    const hourly = baseDaily.div(div.v);
    const hours = (code: 'overtime' | 'holiday-work' | 'night', h: number, key: string, factor: (r: Decimal) => Decimal, f: string) => {
      if (h <= 0) return;
      const r = val(key, at);
      push(code, hourly.mul(h).mul(factor(r.v)), `${h} × ${s(baseDaily)} ÷ ${div.v.toString()} × ${f.replace('r', r.v.toString())}`, { hours: String(h), baseDaily: s(baseDaily), divisor: div.v.toString(), rate: r.v.toString() }, [div.use, r.use]);
    };
    /* overtime and work on a rest day: the hour with its premium (1 + 40 %); night work: the premium only (35 %) */
    hours('overtime', x.variable.overtimeHours, 'ir.overtime-rate', (r) => r.plus(1), '(1 + r)');
    if (x.variable.overtimeSource) { const ot = lines.find((l) => l.code === 'overtime'); if (ot) ot.why.inputs.source = x.variable.overtimeSource; }
    hours('holiday-work', x.attendance.restDayHours, 'ir.holiday-work-rate', (r) => r.plus(1), '(1 + r)');
    hours('night', x.variable.nightHours, 'ir.night-rate', (r) => r, 'r');
    if (x.variable.overtimeHours > 0 && last.hardWork) checks.push({ code: 'overtime-hard-work', severity: 'blocking', params: {} });
    const cap = val('ir.overtime-max-daily-hours', at).v.mul(Math.max(0, x.attendance.worked));
    if (new Decimal(x.variable.overtimeHours).gt(cap)) checks.push({ code: 'overtime-cap', severity: 'warning', params: { hours: String(x.variable.overtimeHours), cap: cap.toString() } });
  }
  for (const it of x.variable.items) { const e = el(it.code); if (e.kind === 'earning') push(it.code, new Decimal(it.amount), it.amount, { amount: it.amount, ...(it.ref ?? {}) }, []); }
  const earnings = lines.filter((l) => l.kind === 'earning');
  const gross = earnings.reduce((a, l) => a.plus(l.amount), new Decimal(0));
  const insurable = earnings.filter((l) => l.insurable).reduce((a, l) => a.plus(l.amount), new Decimal(0));
  /* the insurance base: the insurable pay, not below the minimum wage of the days insured, not above 7 × the minimum daily
     wage of those days (LR-SSO-03: a formula, never a fixed number) */
  const minD = val('ir.min-daily-wage', at);
  const cap = val('ir.sso-ceiling-multiple', at);
  const ceil = minD.v.mul(cap.v).mul(W);
  const floor = minD.v.mul(W);
  const insBase = W > 0 ? Decimal.min(Decimal.max(insurable, floor), ceil) : new Decimal(0);
  const pct = (key: string) => val(key, at);
  const ee = pct('ir.sso-employee'); const er = pct('ir.sso-employer'); const un = pct('ir.unemployment');
  const insInputs = { base: s(insBase), insurable: s(insurable), ceiling: s(ceil) };
  push('sso-employee', insBase.mul(ee.v), `${s(insBase)} × ${ee.v.toString()}`, { ...insInputs, rate: ee.v.toString() }, [ee.use, minD.use, cap.use]);
  push('sso-employer', insBase.mul(er.v), `${s(insBase)} × ${er.v.toString()}`, { ...insInputs, rate: er.v.toString() }, [er.use, minD.use, cap.use]);
  push('unemployment', insBase.mul(un.v), `${s(insBase)} × ${un.v.toString()}`, { ...insInputs, rate: un.v.toString() }, [un.use, minD.use, cap.use]);
  if (last?.hardWork) { const hw = pct('ir.hard-work-extra'); push('hard-work', insBase.mul(hw.v), `${s(insBase)} × ${hw.v.toString()}`, { ...insInputs, rate: hw.v.toString() }, [hw.use]); }
  const amt = (code: string) => new Decimal(lines.find((l) => l.code === code)?.amount ?? 0);
  const ssEmployee = amt('sso-employee');
  /* tax: the taxable pay less the deductible part of the employee's insurance (LR-TAX-11, a draft rule), cumulated over
     the year in this legal entity (LR-TAX-06; scenario D) */
  const frac = pct('ir.tax-sso-deduction');
  const ssoDeduction = rial(ssEmployee.mul(frac.v));
  const taxableMonth = Decimal.max(0, earnings.filter((l) => l.taxable).reduce((a, l) => a.plus(l.amount), new Decimal(0)).minus(ssoDeduction));
  const ytdTaxable = new Decimal(x.ytd.taxable).plus(taxableMonth);
  const months = x.ytd.months + 1;
  const br = book.brackets('ir.tax-brackets-monthly', at); used.set(br.use.key, br.use);
  const red = last?.taxReduction === 'less-developed' ? pct('ir.tax-reduction-less-developed').v : new Decimal(0);
  const cumTax = cumulativeTax(br.b, ytdTaxable, months, red);
  const tax = cumTax.minus(x.ytd.tax);
  if (!tax.isZero()) {
    const e = el('income-tax');
    lines.push({ code: 'income-tax', kind: 'deduction', label: e.label, amount: s(tax), insurable: false, taxable: false, role: e.role, segment: null,
      why: { formula: `T(${s(ytdTaxable)}; ${months}) − ${x.ytd.tax}`, inputs: { taxableMonth: s(taxableMonth), ssoDeduction: s(ssoDeduction), ytdTaxable: s(ytdTaxable), months: String(months), cumulativeTax: s(cumTax), withheld: x.ytd.tax }, rules: [br.use, frac.use] } });
    if (tax.isNeg()) checks.push({ code: 'negative-tax', severity: 'warning', params: { tax: s(tax) } });
  }
  for (const it of x.variable.items) {
    const e = el(it.code);
    if (e.kind !== 'deduction') continue;
    const before = lines.length;
    push(it.code, new Decimal(it.amount), it.amount, { amount: it.amount, ...(it.ref ?? {}) }, []);
    if (it.party && lines.length > before) lines[lines.length - 1]!.party = it.party;
  }
  const deductionsOther = lines.filter((l) => l.kind === 'deduction' && l.code !== 'income-tax' && l.code !== 'sso-employee').reduce((a, l) => a.plus(l.amount), new Decimal(0));
  const net = gross.minus(ssEmployee).minus(tax).minus(deductionsOther);
  /* the month's accruals (in the voucher, not on the payslip): New Year bonus and severance, by the days paid */
  let eidiAcc = new Decimal(0); let sevAcc = new Decimal(0);
  if (last && W > 0) {
    const ed = pct('ir.eidi-days'); const ec = pct('ir.eidi-cap-days'); const sd = pct('ir.severance-days-per-year');
    const yearly = Decimal.min(baseDaily.mul(ed.v), minD.v.mul(ec.v));
    push('eidi-accrual', yearly.mul(W).div(x.yearDays), `min(${s(baseDaily)} × ${ed.v.toString()}, ${s(minD.v)} × ${ec.v.toString()}) × ${W}/${x.yearDays}`, { baseDaily: s(baseDaily), days: String(W), yearDays: String(x.yearDays) }, [ed.use, ec.use, minD.use]);
    push('severance-accrual', baseDaily.mul(sd.v).mul(W).div(x.yearDays), `${s(baseDaily)} × ${sd.v.toString()} × ${W}/${x.yearDays}`, { baseDaily: s(baseDaily), days: String(W), yearDays: String(x.yearDays) }, [sd.use]);
    eidiAcc = amt('eidi-accrual'); sevAcc = amt('severance-accrual');
  }
  const ssEmployer = amt('sso-employer'); const unemployment = amt('unemployment'); const hardWork = amt('hard-work');
  if (W === 0 && segs.length) checks.push({ code: 'no-wage-days', severity: 'warning', params: {} });
  if (x.attendance.unrecorded > 0) checks.push({ code: 'unrecorded', severity: 'warning', params: { days: String(x.attendance.unrecorded) } });
  if (segs.length && net.lte(0)) checks.push({ code: 'net-not-positive', severity: 'blocking', params: { net: s(net) } });
  if (x.previousNet && new Decimal(x.previousNet).gt(0)) {
    const change = net.minus(x.previousNet).abs().div(x.previousNet);
    if (change.gt(0.2)) checks.push({ code: 'variance', severity: 'warning', params: { previous: x.previousNet, net: s(net), pct: change.mul(100).toFixed(0) } });
  }
  if (segs.length && !x.insuranceNo) checks.push({ code: 'no-insurance-no', severity: 'warning', params: {} });
  const rules = [...used.values()];
  const draft = rules.filter((r) => r.status === 'draft').map((r) => r.key);
  if (draft.length) checks.push({ code: 'draft-rule', severity: 'warning', params: { rules: draft.join(', ') } });
  return {
    lines,
    totals: {
      gross: s(gross), insurable: s(insurable), insuranceBase: s(insBase), ssEmployee: s(ssEmployee), ssEmployer: s(ssEmployer), unemployment: s(unemployment), hardWork: s(hardWork),
      ssoDeduction: s(ssoDeduction), taxable: s(taxableMonth), tax: s(tax), deductions: s(deductionsOther), net: s(net),
      employerCost: s(gross.plus(ssEmployer).plus(unemployment).plus(hardWork)), eidiAccrual: s(eidiAcc), severanceAccrual: s(sevAcc),
    },
    days: { month: M, wage: W, segments: segs.map((g, i) => ({ from: g.from, to: g.to, days: g.days, wageDays: wageDays[i]!, decreeId: g.decree.id })) },
    ytd: { taxable: s(ytdTaxable), tax: s(cumTax), months },
    checks, rules,
  };
}

/* ---------------------------------------------------------------- New Year bonus and final settlement (P-10) */
/** the New Year bonus (عیدی) of a year: 60 days of the last wage, at most 90 days of the minimum wage, by the share of the
    year worked (LR-LAB-08); the part above the exemption is taxable, cumulated with the year's pay */
export function eidiIr(book: RuleBook, date: string, x: { baseDaily: string; workedDays: number; yearDays: number }) {
  const ed = book.value('ir.eidi-days', date); const ec = book.value('ir.eidi-cap-days', date); const minD = book.value('ir.min-daily-wage', date); const ex = book.value('ir.eidi-tax-exempt', date);
  const full = Decimal.min(new Decimal(x.baseDaily).mul(ed.v), minD.v.mul(ec.v));
  const amount = rial(full.mul(x.workedDays).div(x.yearDays));
  const taxable = Decimal.max(0, amount.minus(ex.v));
  return { amount: s(amount), full: s(full), taxable: s(taxable), exempt: s(Decimal.min(amount, ex.v)),
    why: { formula: `min(${x.baseDaily} × ${ed.v.toString()}, ${s(minD.v)} × ${ec.v.toString()}) × ${x.workedDays}/${x.yearDays}`, inputs: { baseDaily: x.baseDaily, workedDays: String(x.workedDays), yearDays: String(x.yearDays) }, rules: [ed.use, ec.use, minD.use, ex.use] } };
}

/** severance (سنوات): 30 days of the last base wage for each year of service, pro rata (LR-LAB-09); exempt from insurance and tax */
export function severanceIr(book: RuleBook, date: string, x: { baseDaily: string; years: string }) {
  const sd = book.value('ir.severance-days-per-year', date);
  const amount = rial(new Decimal(x.baseDaily).mul(sd.v).mul(x.years));
  return { amount: s(amount), why: { formula: `${x.baseDaily} × ${sd.v.toString()} × ${x.years}`, inputs: { baseDaily: x.baseDaily, years: x.years }, rules: [sd.use] } };
}

/** years of service between two days: whole years plus the rest in days ÷ 365 (four decimals) */
export function serviceYears(from: string, to: string): string {
  const days = daysIncl(from, to);
  return new Decimal(days).div(365).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toString();
}

export interface SettlementInput { baseDaily: string; years: string; leaveDays: number; eidi: { workedDays: number; yearDays: number; paid: boolean }; ytd: { taxable: string; tax: string; months: number }; taxReduction: 'none' | 'less-developed'; deductions: { code: string; amount: string }[] }
export interface SettlementResult { lines: { code: 'severance' | 'leave-buyout' | 'eidi' | 'income-tax' | string; amount: string; taxable: string; why: PayLine['why'] }[]; gross: string; tax: string; deductions: string; net: string }

/** the final settlement (تسویه‌حساب, scenario F): severance, unused leave bought back, the year's bonus pro rata (if not paid
    yet), the tax on the taxable part of the bonus, less what the employee still owes */
export function settlementIr(book: RuleBook, date: string, x: SettlementInput): SettlementResult {
  const lines: SettlementResult['lines'] = [];
  const sev = severanceIr(book, date, { baseDaily: x.baseDaily, years: x.years });
  lines.push({ code: 'severance', amount: sev.amount, taxable: '0', why: sev.why });
  if (x.leaveDays > 0) {
    const a = rial(new Decimal(x.baseDaily).mul(x.leaveDays));
    lines.push({ code: 'leave-buyout', amount: s(a), taxable: '0', why: { formula: `${x.baseDaily} × ${x.leaveDays}`, inputs: { baseDaily: x.baseDaily, days: String(x.leaveDays) }, rules: [] } });
  }
  let taxable = new Decimal(0);
  if (!x.eidi.paid && x.eidi.workedDays > 0) {
    const e = eidiIr(book, date, { baseDaily: x.baseDaily, workedDays: x.eidi.workedDays, yearDays: x.eidi.yearDays });
    lines.push({ code: 'eidi', amount: e.amount, taxable: e.taxable, why: e.why });
    taxable = new Decimal(e.taxable);
  }
  let tax = new Decimal(0);
  if (taxable.gt(0)) {
    const br = book.brackets('ir.tax-brackets-monthly', date);
    const red = x.taxReduction === 'less-developed' ? book.value('ir.tax-reduction-less-developed', date).v : new Decimal(0);
    const ytd = new Decimal(x.ytd.taxable).plus(taxable);
    const months = Math.max(1, x.ytd.months);
    tax = cumulativeTax(br.b, ytd, months, red).minus(x.ytd.tax);
    lines.push({ code: 'income-tax', amount: s(tax), taxable: '0', why: { formula: `T(${s(ytd)}; ${months}) − ${x.ytd.tax}`, inputs: { taxable: s(taxable), ytdTaxable: s(ytd), months: String(months) }, rules: [br.use] } });
  }
  const gross = lines.filter((l) => l.code !== 'income-tax').reduce((a, l) => a.plus(l.amount), new Decimal(0));
  const ded = x.deductions.reduce((a, d) => a.plus(d.amount), new Decimal(0));
  return { lines, gross: s(gross), tax: s(tax), deductions: s(ded), net: s(gross.minus(tax).minus(ded)) };
}

/* ---------------------------------------------------------------- the run and its separation of duties (P-05) */
export type PayRunState = 'calculated' | 'submitted' | 'approved' | 'posted';
export type PayRunStep = 'recalculate' | 'submit' | 'approve' | 'return' | 'post';
export type PayRunIssue = 'state' | 'own-run' | 'own-pay' | 'blocking-checks' | 'open-warnings' | 'stale-input' | 'draft-rule-reason';
/** who may move a run on, and when (scenarios H and M): the preparer never approves, nobody approves a run that pays them */
export function checkRunStep(step: PayRunStep, f: { state: PayRunState; actor: string; preparedBy: string; actorIsPaid: boolean; blocking: number; openWarnings: number; inputChanged: boolean }): PayRunIssue | null {
  switch (step) {
    case 'recalculate': return f.state === 'calculated' ? null : 'state';
    case 'submit':
      if (f.state !== 'calculated') return 'state';
      if (f.inputChanged) return 'stale-input';
      if (f.blocking) return 'blocking-checks';
      return f.openWarnings ? 'open-warnings' : null;
    case 'approve':
      if (f.state !== 'submitted') return 'state';
      if (f.actor === f.preparedBy) return 'own-run';
      if (f.actorIsPaid) return 'own-pay';
      return f.inputChanged ? 'stale-input' : null;
    case 'return': return f.state === 'submitted' || f.state === 'approved' ? null : 'state';
    case 'post': return f.state === 'approved' ? null : 'state';
  }
}

/* ---------------------------------------------------------------- the voucher (P-09) */
export interface VoucherAlloc { projectCode: string | null; costCenter: string | null; pct: number }
export interface PayrollVoucherLine { role: string; debit: string; credit: string; project: string | null; costCenter: string | null; party?: string | null }
/** the run's voucher by posting roles: each person's expense lines split by their assignment (project or cost centre),
    the employer's insurance and the accruals the same way; against them what is owed to the people, to social security
    and to the tax office. Rounding of the split goes to the last share so the voucher balances to the rial. */
export function payrollVoucher(slips: readonly { lines: readonly PayLine[]; alloc: readonly VoucherAlloc[] }[]): PayrollVoucherLine[] {
  const acc = new Map<string, PayrollVoucherLine>();
  const add = (role: string, side: 'debit' | 'credit', amount: Decimal, project: string | null, costCenter: string | null, party: string | null = null) => {
    if (amount.isZero()) return;
    const k = `${role}|${side}|${project ?? ''}|${costCenter ?? ''}|${party ?? ''}`;
    const cur = acc.get(k) ?? { role, debit: '0', credit: '0', project, costCenter, ...(party ? { party } : {}) };
    cur[side] = new Decimal(cur[side]).plus(amount).toFixed(0);
    acc.set(k, cur);
  };
  const ACCRUAL_PROVISION: Record<string, string> = { 'eidi-accrual': 'payroll-eidi-provision', 'severance-accrual': 'payroll-severance-provision' };
  for (const sl of slips) {
    const alloc = sl.alloc.length ? sl.alloc : [{ projectCode: null, costCenter: null, pct: 100 }];
    const spread = (role: string, amount: Decimal) => {
      let left = amount;
      alloc.forEach((a, i) => {
        const part = i === alloc.length - 1 ? left : rial(amount.mul(a.pct).div(100));
        left = left.minus(part);
        add(a.projectCode ? 'payroll-project-cost' : role, 'debit', part, a.projectCode, a.projectCode ? null : a.costCenter);
      });
    };
    let net = new Decimal(0);
    for (const l of sl.lines) {
      const a = new Decimal(l.amount);
      if (l.kind === 'earning') { spread(l.role ?? 'payroll-other', a); net = net.plus(a); }
      else if (l.kind === 'employer') { spread(l.role ?? 'payroll-employer-sso', a); add('payroll-sso-payable', 'credit', a, null, null); }
      else if (l.kind === 'accrual') { spread(l.role ?? 'payroll-other', a); add(ACCRUAL_PROVISION[l.code] ?? 'payroll-eidi-provision', 'credit', a, null, null); }
      else if (l.kind === 'deduction') {
        net = net.minus(a);
        if (l.code === 'sso-employee') add('payroll-sso-payable', 'credit', a, null, null);
        else if (l.code === 'income-tax') add('payroll-tax-payable', 'credit', a, null, null);
        else add(l.role ?? 'payroll-deduction', 'credit', a, null, null, l.party ?? null);
      }
    }
    add('payroll-net-payable', 'credit', net, null, null);
  }
  /* a negative amount on one side (a tax refund) goes to the other side */
  return [...acc.values()].map((l) => (new Decimal(l.debit).isNeg() ? { ...l, debit: '0', credit: new Decimal(l.debit).neg().toFixed(0) } : new Decimal(l.credit).isNeg() ? { ...l, credit: '0', debit: new Decimal(l.credit).neg().toFixed(0) } : l))
    .sort((a, b) => (a.debit !== '0' ? 0 : 1) - (b.debit !== '0' ? 0 : 1) || a.role.localeCompare(b.role));
}

/* ---------------------------------------------------------------- the lists for the portals (P-08) */
export const PAYROLL_CONNECTORS = [
  /* ADR-088 pattern: direct sending is built off until the owner decides to pay for it; the file is for manual upload */
  { key: 'ir-sso-portal', label: { en: 'Social security portal (es.tamin.ir)', fr: 'Portail de la sécurité sociale (es.tamin.ir)', fa: 'سامانه‌ی تأمین اجتماعی (es.tamin.ir)' }, state: 'off' as const },
  { key: 'ir-salary-tax', label: { en: 'Salary tax system (tax.gov.ir)', fr: 'Système de l’impôt sur les salaires (tax.gov.ir)', fa: 'سامانه‌ی مالیات حقوق (tax.gov.ir)' }, state: 'off' as const },
] as const;

/* ---------------------------------------------------------------- F-075: the decree from an agreed net */
export type SolveIssue = 'below-minimum-net' | 'no-residual-item' | 'not-found';
export interface SolveResult {
  ok: boolean; issue: SolveIssue | null;
  /* the solved unknown: the daily wage (residual wage) or the monthly amount of the residual item */
  value: string | null; terms: Omit<DecreeTerms, 'id' | 'validFrom' | 'validTo'> | null;
  /* the engine's net for the reference month with those terms, and its gap to the agreed net */
  net: string | null; diff: string | null; tolerance: string;
  minimumNet: string; atCeiling: boolean; totals: PayTotals | null;
}

/** works out a decree backwards from an agreed monthly net (legacy brk.js / brkSolve, F-075): on a full reference month
    of 30 days from the decree's first day (no absence, no overtime, the first month of the tax year), either the daily
    wage (residual "wage") or one company item on top of the minimum daily wage (residual "item") is the unknown, found
    by bisection on whole rials with the very engine the runs use, so the decree's net is the agreed one. A daily wage
    moves the month by 30 rials a rial, so its tolerance is 30; an item's is 1. Below the net of the legal minimum there
    is no decree: the minimum net is given instead. */
export function solveDecreeFromNet(book: RuleBook, elements: readonly PayElement[], x: {
  agreedNet: string; validFrom: string; residual: 'wage' | 'item'; itemCode?: string | null;
  base: Omit<DecreeTerms, 'id' | 'validFrom' | 'validTo' | 'dailyWage' | 'agreedNet' | 'residual'> & { dailyWage?: string | null };
}): SolveResult {
  const target = new Decimal(x.agreedNet);
  const DAYS = 30;
  const to = iso(t(x.validFrom) + (DAYS - 1) * DAY);
  const minD = book.value('ir.min-daily-wage', x.validFrom).v;
  const tolerance = new Decimal(x.residual === 'wage' ? DAYS : 1);
  if (x.residual === 'item' && (!x.itemCode || !elements.some((e) => e.code === x.itemCode && e.kind === 'earning'))) {
    return { ok: false, issue: 'no-residual-item', value: null, terms: null, net: null, diff: null, tolerance: tolerance.toFixed(0), minimumNet: '0', atCeiling: false, totals: null };
  }
  const termsOf = (v: Decimal): Omit<DecreeTerms, 'id' | 'validFrom' | 'validTo'> => {
    const items = x.base.items.filter((i) => i.code !== x.itemCode);
    if (x.residual === 'wage') return { ...x.base, items, dailyWage: v.toFixed(0), agreedNet: target.toFixed(0), residual: 'wage' };
    const daily = x.base.dailyWage && new Decimal(x.base.dailyWage).gte(minD) ? new Decimal(x.base.dailyWage) : minD;
    return { ...x.base, dailyWage: daily.toFixed(0), items: v.gt(0) ? [...items, { code: x.itemCode!, amount: v.toFixed(0), basis: 'monthly' as const }] : items, agreedNet: target.toFixed(0), residual: 'item' };
  };
  const run = (v: Decimal) => payrollMonthIr(book, {
    period: { key: 'REF', from: x.validFrom, to, days: DAYS }, yearDays: 365, employment: { from: null, to: null },
    decrees: [{ ...termsOf(v), id: 'ref', validFrom: x.validFrom, validTo: null }],
    attendance: { worked: DAYS, absent: 0, sick: 0, unrecorded: 0, restDayHours: 0 }, variable: { overtimeHours: 0, nightHours: 0, items: [] },
    ytd: { taxable: '0', tax: '0', months: 0 }, previousNet: null, insuranceNo: 'ref',
  }, elements);
  const netOf = (v: Decimal) => new Decimal(run(v).totals.net);
  const lo0 = x.residual === 'wage' ? minD : new Decimal(0);
  const minimumNet = netOf(lo0);
  if (target.lt(minimumNet.minus(tolerance))) return { ok: false, issue: 'below-minimum-net', value: null, terms: null, net: null, diff: null, tolerance: tolerance.toFixed(0), minimumNet: minimumNet.toFixed(0), atCeiling: false, totals: null };
  /* the net only rises with the unknown (insurance and tax take less than a whole rial of each rial): bisection */
  let lo = lo0; let hi = Decimal.max(lo0.plus(1), x.residual === 'wage' ? target.div(DAYS).ceil() : target);
  for (let k = 0; k < 60 && netOf(hi).lt(target); k++) hi = hi.mul(2);
  for (let k = 0; k < 200 && hi.minus(lo).gt(1); k++) { const mid = lo.plus(hi).div(2).floor(); if (netOf(mid).lt(target)) lo = mid; else hi = mid; }
  const best = [lo, hi].map((v) => ({ v, d: netOf(v).minus(target).abs() })).sort((a, b) => a.d.cmp(b.d))[0]!;
  const r = run(best.v);
  const diff = new Decimal(r.totals.net).minus(target);
  const ceiling = minD.mul(book.value('ir.sso-ceiling-multiple', x.validFrom).v).mul(DAYS);
  return { ok: diff.abs().lte(tolerance), issue: diff.abs().lte(tolerance) ? null : 'not-found', value: best.v.toFixed(0), terms: termsOf(best.v), net: r.totals.net, diff: diff.toFixed(0), tolerance: tolerance.toFixed(0),
    minimumNet: minimumNet.toFixed(0), atCeiling: new Decimal(r.totals.insuranceBase).gte(ceiling), totals: r.totals };
}

/* ---------------------------------------------------------------- F-077: what the run gathers by itself */
/* deductions that are not legal elements but the company's own mechanisms: a staff loan's instalment, an approved salary
   advance, an approved penalty (Labour Code art. 45 allows no fine from wages, so penalties are deducted only where the
   company turned it on, as the legacy setting did) */
export const PAYROLL_SYSTEM_ELEMENTS: readonly PayElement[] = [
  { code: 'loan', label: { en: 'Loan instalment', fr: 'Échéance de prêt', fa: 'قسط وام' }, kind: 'deduction', insurable: false, taxable: false, role: 'payroll-deduction' },
  { code: 'advance', label: { en: 'Salary advance', fr: 'Acompte sur salaire', fa: 'مساعده' }, kind: 'deduction', insurable: false, taxable: false, role: 'payroll-deduction' },
  { code: 'penalty', label: { en: 'Penalty', fr: 'Sanction', fa: 'جریمه' }, kind: 'deduction', insurable: false, taxable: false, role: 'payroll-deduction' },
];

/** the parts of an approved advance (form "advance": in full, two or three instalments), whole rials, the rest on the last */
export function advanceParts(amount: string, how: string | null | undefined): string[] {
  const n = how === 'three' ? 3 : how === 'two' ? 2 : 1;
  const a = new Decimal(amount);
  const part = a.div(n).floor();
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? a.minus(part.mul(n - 1)) : part).toFixed(0));
}

/** the parts of advances due by a month and not deducted yet: part k falls k months after the approval month (the
    month keys come from the caller in the employer's calendar); an earlier part a missed month did not take is taken now */
export function advancesDue(forms: readonly { id: string; number: string | null; amount: string; how: string | null; month: string }[], monthIndex: (key: string) => number, key: string, deducted: ReadonlySet<string>): { id: string; number: string | null; part: number; of: number; amount: string }[] {
  const now = monthIndex(key);
  const out: { id: string; number: string | null; part: number; of: number; amount: string }[] = [];
  for (const f of forms) {
    const parts = advanceParts(f.amount, f.how);
    parts.forEach((a, k) => { if (monthIndex(f.month) + k <= now && !deducted.has(`${f.id}#${k + 1}`)) out.push({ id: f.id, number: f.number, part: k + 1, of: parts.length, amount: a }); });
  }
  return out;
}
