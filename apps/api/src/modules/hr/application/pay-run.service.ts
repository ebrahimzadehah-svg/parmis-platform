/* Payroll runs (ADR-097, F-13 P-05 to P-09). A monthly run reads the HR month locked and certified for payroll (ADR-062),
   never re-enters it; the issued decrees of its legal entity; the month's variable inputs; the year to date of the same
   entity; and the rules pack of the library with the company's values. It freezes the rules version and hash, the engine
   version and the hash of all its input: if any of it changes afterwards, it is not submitted nor approved until it is
   calculated again. Its life: calculated (hr.payroll.prepare) → submitted (every warning accepted with a reason, nothing
   blocking) → approved by another person who is not paid by it (hr.payroll.approve; the payslips are then released) →
   posted (finance's voucher by posting roles, when the books exist). Before posting it may be returned with a reason.
   A New Year bonus run (kind eidi) follows the same life. Amounts are shown only with hr.payroll.view-salaries; every
   look at them is logged; the audit trail keeps counts and hashes, never amounts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  advancesDue, checkRunStep, csvCell, periodKeyOf, cumulativeTax, decreeSegments, eidiIr, PAYROLL_CONNECTORS, PAYROLL_ENGINE_VERSION, payPeriodOf, payrollMonthIr, payrollVoucher, persianYear, projectDetailCode,
  type DecreeTerms, type PayCheck, type PayLine, type PayResult, type PayRunState, type PayRunStep, type VoucherAlloc,
} from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { AuditService } from '../../audit/public-api';
import { FinanceService, LoanService } from '../../finance/public-api';
import { FormsService } from '../../forms/public-api';
import { AssignmentReader } from '../../staff/public-api';
import { conflict, day, denied, invalid, json, notFound, now, PayCommon, sha, type LoadedRules, type Row } from './pay-common';

type Db = Kysely<any>;
export interface SlipExtra { alloc: VoucherAlloc[]; decrees: { id: string; no: number }[]; nationalId: string | null; insuranceNo: string | null; workshopCode: string | null; contractRef: string | null; dailyWage: string | null; name: string; employeeId: string }
export type StoredSlip = PayResult & SlipExtra;
interface Person { employee: Row; ref: string; decrees: (DecreeTerms & { no: number; row: Row })[] }
const RUN_ISSUE_TEXT: Record<string, string> = {
  state: 'Not possible in this state', 'own-run': 'Whoever prepared a run does not approve it', 'own-pay': 'Nobody approves a run that pays them',
  'blocking-checks': 'Settle the blocking checks first', 'open-warnings': 'Accept every warning with its reason first', 'stale-input': 'The month, a decree or an input changed since the calculation: calculate again',
};
const ZERO = (): PayResult['totals'] => ({ gross: '0', insurable: '0', insuranceBase: '0', ssEmployee: '0', ssEmployer: '0', unemployment: '0', hardWork: '0', ssoDeduction: '0', taxable: '0', tax: '0', deductions: '0', net: '0', employerCost: '0', eidiAccrual: '0', severanceAccrual: '0' });
const TOTAL_KEYS = ['gross', 'net', 'ssEmployee', 'ssEmployer', 'unemployment', 'hardWork', 'tax', 'employerCost', 'insuranceBase', 'eidiAccrual', 'severanceAccrual', 'taxable'] as const;

@Injectable()
export class PayRunService {
  constructor(
    @Inject(PayCommon) private readonly c: PayCommon,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AssignmentReader) private readonly assignments: AssignmentReader,
    @Inject(FormsService) private readonly forms: FormsService,
    @Inject(LoanService) private readonly loans: LoanService,
  ) {}

  private period(key: string) {
    const p = payPeriodOf(key);
    if (!p || p.calendar !== 'persian') throw invalid('period', 'persian-month', 'An Iranian payroll month is a Persian month (P1405-09)');
    return p;
  }
  private yearOf(p: { year: number }) { return persianYear(p.year); }

  /* ---------------------------------------------------------------- the input of a run */
  private async people(db: Db, le: string, from: string, to: string): Promise<Person[]> {
    const rows = await db.selectFrom('hr_pay_decrees').selectAll().where('legal_entity_id', '=', toBin(le)).where('state', '=', 'issued').where('valid_from', '<=', to)
      .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', from)])).orderBy('valid_from').execute() as Row[];
    const byEmp = new Map<string, Row[]>();
    for (const r of rows) { const k = fromBin(r.employee_id); byEmp.set(k, [...(byEmp.get(k) ?? []), r]); }
    if (!byEmp.size) return [];
    const emps = await db.selectFrom('stf_employees').selectAll().where('id', 'in', [...byEmp.keys()].map(toBin)).execute() as Row[];
    return emps.map((e) => ({
      employee: e, ref: e.user_id ? fromBin(e.user_id) : `emp:${fromBin(e.id)}`,
      decrees: byEmp.get(fromBin(e.id))!.map((r) => ({ ...json<Omit<DecreeTerms, 'id' | 'validFrom' | 'validTo'>>(r.terms), id: fromBin(r.id), validFrom: day(r.valid_from)!, validTo: day(r.valid_to), no: Number(r.decree_no), row: r })),
    })).sort((a, b) => String(a.employee.full_name).localeCompare(String(b.employee.full_name)) || fromBin(a.employee.id).localeCompare(fromBin(b.employee.id)));
  }
  private employment(e: Row) { return { from: day(e.hire_date), to: e.status === 'ended' ? day(e.end_date) : null }; }

  /* the same legal entity, the same tax year, approved runs before this one (or of this month for the other kind) */
  private async ytd(db: Db, le: string, year: number, upTo: string, kind: 'monthly' | 'eidi', excludeRun: Buffer | null) {
    let q = db.selectFrom('hr_pay_slips as s').innerJoin('hr_pay_runs as r', 'r.id', 's.run_id').select(['s.employee_id', 's.taxable', 's.tax', 's.net', 'r.kind', 'r.period_key'])
      .where('r.legal_entity_id', '=', toBin(le)).where('r.state', 'in', ['approved', 'posted']).where('r.period_key', '>=', `P${year}-01`)
      .where((eb) => (kind === 'monthly' ? eb.or([eb('r.period_key', '<', upTo), eb.and([eb('r.period_key', '=', upTo), eb('r.kind', '=', 'eidi')])]) : eb('r.period_key', '<=', upTo)));
    if (excludeRun) q = q.where('r.id', '!=', excludeRun);
    const rows = await q.execute() as Row[];
    const out = new Map<string, { taxable: Decimal; tax: Decimal; months: number; lastNet: { key: string; net: string } | null }>();
    for (const r of rows) {
      const k = fromBin(r.employee_id);
      const cur = out.get(k) ?? { taxable: new Decimal(0), tax: new Decimal(0), months: 0, lastNet: null };
      cur.taxable = cur.taxable.plus(String(r.taxable)); cur.tax = cur.tax.plus(String(r.tax));
      if (r.kind === 'monthly') { cur.months += 1; if (!cur.lastNet || String(r.period_key) > cur.lastNet.key) cur.lastNet = { key: String(r.period_key), net: new Decimal(String(r.net)).toFixed(0) }; }
      out.set(k, cur);
    }
    return out;
  }

  /* the employee's cost split over the month from their approved assignments (ADR-087): project or cost centre by days */
  private async alloc(db: Db, employeeId: string, from: string, to: string): Promise<VoucherAlloc[]> {
    const segs = await this.assignments.between(db, employeeId, from, to);
    const w = new Map<string, { projectId: string | null; costCenter: string | null; weight: number }>();
    const add = (projectId: string | null, costCenter: string | null, weight: number) => { if (weight <= 0) return; const k = `${projectId ?? ''}|${costCenter ?? ''}`; const cur = w.get(k) ?? { projectId, costCenter, weight: 0 }; cur.weight += weight; w.set(k, cur); };
    for (const s of segs) {
      if (s.splits.length) for (const sp of s.splits) add(sp.projectId, sp.costCenter, sp.days * sp.pct);
      else add(s.position.projectId, s.position.costCenter, s.days * 100);
    }
    const total = [...w.values()].reduce((a, x) => a + x.weight, 0);
    if (!total) return [];
    const ids = [...w.values()].map((x) => x.projectId).filter((x): x is string => !!x);
    const codes = new Map(ids.length ? (await db.selectFrom('core_projects').select(['id', 'code']).where('id', 'in', ids.map(toBin)).execute() as Row[]).map((r) => [fromBin(r.id), String(r.code)]) : []);
    return [...w.values()].sort((a, b) => b.weight - a.weight).map((x) => ({ projectCode: x.projectId && codes.get(x.projectId) ? projectDetailCode(codes.get(x.projectId)!) : null, costCenter: x.costCenter, pct: Number(((x.weight / total) * 100).toFixed(4)) }));
  }

  private async gatherMonthly(db: Db, le: string, key: string, rules: LoadedRules, excludeRun: Buffer | null) {
    const p = this.period(key);
    const people = await this.people(db, le, p.from, p.to);
    const refs = people.map((x) => x.ref);
    const sheets = new Map(refs.length ? (await db.selectFrom('hr_month_sheets').select(['person_ref', 'payroll_summary']).where('month', '=', key).where('person_ref', 'in', refs).execute() as Row[]).map((r) => [String(r.person_ref), r.payroll_summary ? json<Record<string, number>>(r.payroll_summary) : null]) : []);
    const inputs = await db.selectFrom('hr_pay_inputs').selectAll().where('legal_entity_id', '=', toBin(le)).where('period_key', '=', key).execute() as Row[];
    const ytd = await this.ytd(db, le, p.year, key, 'monthly', excludeRun);
    const yearDays = this.yearOf(p).days;
    /* F-077: what the run gathers by itself: approved advance, penalty and overtime forms, and the open instalments of the
       people's interest-free staff loans; an advance part deducted by an approved run is not taken again */
    const settings = await this.c.settings(db);
    const reqs = await this.forms.approvedRequests(db, ['advance', 'penalty', 'overtime'], p.to);
    const parties = new Map(people.map((x) => [PayCommon.partyOf(x.employee), fromBin(x.employee.id)]));
    const instalments = await this.loans.openStaffInstalments(db, le, [...parties.keys()], p.to);
    const deducted = new Set<string>();
    for (const r of await db.selectFrom('hr_pay_slips as s').innerJoin('hr_pay_runs as r', 'r.id', 's.run_id').select(['s.result']).where('r.legal_entity_id', '=', toBin(le)).where('r.kind', '=', 'monthly').where('r.state', 'in', ['approved', 'posted']).where('r.period_key', '!=', key).execute() as Row[]) {
      for (const l of json<StoredSlip>(r.result).lines) if (l.code === 'advance' && l.why.inputs.formId && l.why.inputs.part) deducted.add(`${l.why.inputs.formId}#${l.why.inputs.part.split('/')[0]}`);
    }
    const monthIndex = (k: string) => { const q = payPeriodOf(k)!; return q.year * 12 + q.month; };
    const out: { person: Person; result: StoredSlip | null; certified: boolean }[] = [];
    const material: unknown[] = [];
    for (const x of people) {
      const eid = fromBin(x.employee.id);
      const sum = sheets.get(x.ref) ?? null;
      const mine = inputs.filter((i) => fromBin(i.employee_id) === eid);
      const y = ytd.get(eid);
      const last = x.decrees[x.decrees.length - 1]!;
      const alloc = await this.alloc(db, eid, p.from, p.to);
      material.push({ eid, sum, decrees: x.decrees.map(({ row: _r, ...d }) => d), inputs: mine.map((i) => [i.code, String(i.amount)]), employment: this.employment(x.employee), y: y ? [y.taxable.toFixed(0), y.tax.toFixed(0), y.months, y.lastNet] : null, alloc });
      if (!sum) { out.push({ person: x, result: null, certified: false }); continue; }
      const num = (code: string) => Number(mine.find((i) => i.code === code)?.amount ?? 0);
      const party = PayCommon.partyOf(x.employee);
      const ofMe = reqs.filter((q) => q.data.p === x.ref);
      const auto: { code: string; amount: string; ref: Record<string, string>; party?: string | null }[] = [];
      for (const i of instalments.filter((q) => q.party === party && new Decimal(q.interest).isZero())) auto.push({ code: 'loan', amount: i.principal, ref: { loan: i.number, instalment: String(i.seq), instalmentId: i.id, due: i.dueOn }, party });
      const advForms = ofMe.filter((q) => q.form === 'advance' && /^\d+(\.\d+)?$/.test(String(q.data.amt ?? '')) && q.decidedOn).map((q) => ({ id: q.id, number: q.number, amount: new Decimal(String(q.data.amt)).toFixed(0), how: typeof q.data.how === 'string' ? q.data.how : null, month: periodKeyOf(q.decidedOn!, 'persian') }));
      for (const a of advancesDue(advForms, monthIndex, key, deducted)) auto.push({ code: 'advance', amount: a.amount, ref: { form: a.number ?? a.id.slice(0, 8), formId: a.id, part: `${a.part}/${a.of}` }, party });
      if (settings.penaltyDeduct) for (const q of ofMe.filter((z) => z.form === 'penalty' && /^\d+(\.\d+)?$/.test(String(z.data.amt ?? '')))) {
        const when = typeof q.data.date === 'string' ? q.data.date : q.decidedOn;
        if (when && p.from <= when && when <= p.to) auto.push({ code: 'penalty', amount: new Decimal(String(q.data.amt)).toFixed(0), ref: { form: q.number ?? q.id.slice(0, 8), formId: q.id, type: String(q.data.type ?? '') } });
      }
      /* overtime: the approved overtime forms of the month, unless the payroll officer entered the hours (with a reason) */
      const otForms = ofMe.filter((q) => q.form === 'overtime' && typeof q.data.date === 'string' && p.from <= q.data.date && q.data.date <= p.to && Number(q.data.hrs) > 0);
      const manualOt = mine.some((i) => i.code === 'overtime-hours');
      /* F-073: the overtime the certified month worked out from attendance; the approved forms authorise it, the payroll
         officer's entry (with its reason) replaces both */
      const formsOt = otForms.reduce((a, q) => a + Number(q.data.hrs), 0);
      const attOt = Number(sum.overtimeHours ?? 0);
      const otHours = manualOt ? num('overtime-hours') : otForms.length ? formsOt : attOt;
      const otSource = manualOt ? 'input' : otForms.length ? `forms: ${otForms.map((q) => q.number ?? q.id.slice(0, 8)).join(', ')}` : attOt > 0 ? 'attendance' : null;
      const nightHours = mine.some((i) => i.code === 'night-hours') ? num('night-hours') : Number(sum.nightHours ?? 0);
      const interestLoans = instalments.filter((q) => q.party === party && !new Decimal(q.interest).isZero()).map((q) => q.number);
      material.push({ auto, otHours, interestLoans });
      const res = payrollMonthIr(rules.book, {
        period: { key, from: p.from, to: p.to, days: p.days }, yearDays, employment: this.employment(x.employee), decrees: x.decrees,
        attendance: { worked: sum.worked ?? 0, absent: sum.absent ?? 0, sick: sum.sick ?? 0, unrecorded: sum.unrecorded ?? 0, restDayHours: sum.restDayHours ?? 0 },
        variable: { overtimeHours: otHours, nightHours, overtimeSource: otSource, items: [...mine.filter((i) => i.code !== 'overtime-hours' && i.code !== 'night-hours').map((i) => ({ code: String(i.code), amount: new Decimal(String(i.amount)).toFixed(0) })), ...auto] },
        ytd: { taxable: y?.taxable.toFixed(0) ?? '0', tax: y?.tax.toFixed(0) ?? '0', months: y?.months ?? 0 }, previousNet: y?.lastNet?.net ?? null, insuranceNo: last.row.insurance_no ?? null,
      }, rules.elements);
      if (!manualOt && otForms.length && formsOt > attOt) res.checks.push({ code: 'overtime-unseen', severity: 'warning', params: { approved: String(formsOt), seen: String(attOt) } });
      if (interestLoans.length) res.checks.push({ code: 'loan-interest', severity: 'warning', params: { loans: [...new Set(interestLoans)].join(', ') } });
      out.push({ person: x, certified: true, result: { ...res, alloc, decrees: x.decrees.map((d) => ({ id: d.id, no: d.no })), nationalId: last.row.national_id ?? null, insuranceNo: last.row.insurance_no ?? null, workshopCode: last.row.workshop_code ?? null, contractRef: last.row.contract_ref ?? null, dailyWage: last.dailyWage, name: String(x.employee.full_name), employeeId: eid } });
    }
    const inputHash = sha({ engine: PAYROLL_ENGINE_VERSION, rules: rules.hash, overrides: rules.overrides, elements: rules.elements, key, material });
    return { p, out, inputHash };
  }

  private async gatherEidi(db: Db, le: string, key: string, rules: LoadedRules, excludeRun: Buffer | null) {
    const p = this.period(key);
    const yr = this.yearOf(p);
    const people = await this.people(db, le, yr.from, yr.to);
    const ytd = await this.ytd(db, le, p.year, key, 'eidi', excludeRun);
    const settled = new Set((await db.selectFrom('hr_pay_settlements').select(['employee_id', 'result']).where('legal_entity_id', '=', toBin(le)).where('state', 'in', ['approved', 'posted']).where('end_date', '>=', yr.from).where('end_date', '<=', yr.to).execute() as Row[])
      .filter((r) => json<{ lines: { code: string }[] }>(r.result).lines.some((l) => l.code === 'eidi')).map((r) => fromBin(r.employee_id)));
    const at = p.to;
    const out: { person: Person; result: StoredSlip | null; certified: boolean }[] = [];
    const material: unknown[] = [];
    for (const x of people) {
      const eid = fromBin(x.employee.id);
      if (settled.has(eid)) continue;
      const segs = decreeSegments(x.decrees, yr.from, yr.to, this.employment(x.employee));
      const worked = segs.reduce((a, g) => a + g.days, 0);
      if (!worked) continue;
      const last = segs[segs.length - 1]!.decree as Person['decrees'][number];
      const base = new Decimal(last.dailyWage).plus(last.seniorityDaily).toFixed(0);
      const y = ytd.get(eid);
      material.push({ eid, base, worked, y: y ? [y.taxable.toFixed(0), y.tax.toFixed(0), y.months] : null });
      const e = eidiIr(rules.book, at, { baseDaily: base, workedDays: worked, yearDays: yr.days });
      const el = (code: string) => rules.elements.find((z) => z.code === code)!;
      const lines: PayLine[] = [{ code: 'eidi', kind: 'earning', label: el('eidi').label, amount: e.amount, insurable: false, taxable: true, role: el('eidi').role, segment: null, why: e.why }];
      let tax = new Decimal(0);
      if (new Decimal(e.taxable).gt(0)) {
        const br = rules.book.brackets('ir.tax-brackets-monthly', at);
        const red = last.taxReduction === 'less-developed' ? rules.book.value('ir.tax-reduction-less-developed', at).v : new Decimal(0);
        const ytdTaxable = (y?.taxable ?? new Decimal(0)).plus(e.taxable);
        const months = Math.max(1, y?.months ?? 0);
        tax = cumulativeTax(br.b, ytdTaxable, months, red).minus(y?.tax ?? 0);
        if (!tax.isZero()) lines.push({ code: 'income-tax', kind: 'deduction', label: el('income-tax').label, amount: tax.toFixed(0), insurable: false, taxable: false, role: el('income-tax').role, segment: null, why: { formula: `T(${ytdTaxable.toFixed(0)}; ${months}) − ${(y?.tax ?? new Decimal(0)).toFixed(0)}`, inputs: { taxable: e.taxable, exempt: e.exempt, ytdTaxable: ytdTaxable.toFixed(0), months: String(months) }, rules: [br.use] } });
      }
      const net = new Decimal(e.amount).minus(tax);
      const totals = { ...ZERO(), gross: e.amount, taxable: e.taxable, tax: tax.toFixed(0), net: net.toFixed(0) };
      const result: StoredSlip = { lines, totals, days: { month: yr.days, wage: worked, segments: segs.map((g) => ({ from: g.from, to: g.to, days: g.days, wageDays: g.days, decreeId: g.decree.id })) },
        ytd: { taxable: (y?.taxable ?? new Decimal(0)).plus(e.taxable).toFixed(0), tax: (y?.tax ?? new Decimal(0)).plus(tax).toFixed(0), months: y?.months ?? 0 }, checks: [], rules: e.why.rules,
        alloc: [], decrees: x.decrees.map((d) => ({ id: d.id, no: d.no })), nationalId: last.row.national_id ?? null, insuranceNo: last.row.insurance_no ?? null, workshopCode: last.row.workshop_code ?? null, contractRef: last.row.contract_ref ?? null, dailyWage: last.dailyWage, name: String(x.employee.full_name), employeeId: eid };
      out.push({ person: x, certified: true, result });
    }
    const inputHash = sha({ engine: PAYROLL_ENGINE_VERSION, rules: rules.hash, overrides: rules.overrides, key, kind: 'eidi', material });
    return { p, out, inputHash };
  }

  private gather(db: Db, le: string, key: string, kind: 'monthly' | 'eidi', rules: LoadedRules, excludeRun: Buffer | null) {
    return kind === 'eidi' ? this.gatherEidi(db, le, key, rules, excludeRun) : this.gatherMonthly(db, le, key, rules, excludeRun);
  }

  /* ---------------------------------------------------------------- calculate (P-04, P-06) */
  async calculate(ctx: RequestContext, b: { legalEntityId: string; period: string; kind: 'monthly' | 'eidi' }): Promise<{ id: string }> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const le = b.legalEntityId;
    await this.c.must(ctx, le, 'prepare');
    await this.c.iranianEntity(db, le);
    this.period(b.period);
    if (b.kind === 'monthly') {
      const lock = await db.selectFrom('hr_month_locks').select('state').where('month', '=', b.period).executeTakeFirst() as Row | undefined;
      if (lock?.state !== 'locked') throw conflict('month-not-locked', 'Lock the HR month (certified for payroll) before calculating its pay');
    }
    const rules = await this.c.rules(db);
    return db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('hr_pay_runs').selectAll().where('legal_entity_id', '=', toBin(le)).where('period_key', '=', b.period).where('kind', '=', b.kind).forUpdate().executeTakeFirst() as Row | undefined;
      if (cur && cur.state !== 'calculated') throw conflict('invalid-state', 'This run is submitted or approved: return it first');
      const g = await this.gather(trx, le, b.period, b.kind, rules, cur?.id ?? null);
      if (!g.out.length) throw conflict('nobody-to-pay', 'No issued decree of this legal entity covers this period');
      const id = cur ? fromBin(cur.id) : uuidv7();
      const old = cur ? await trx.selectFrom('hr_pay_checks').selectAll().where('run_id', '=', cur.id).execute() as Row[] : [];
      const sig = (eid: string | null, code: string, params: unknown) => `${eid ?? ''}|${code}|${JSON.stringify(params)}`;
      const kept = new Map(old.filter((o) => o.accepted_by).map((o) => [sig(o.employee_id ? fromBin(o.employee_id) : null, String(o.code), json(o.params)), o]));
      const checks: { eid: string | null; check: PayCheck }[] = [];
      const draft = new Set<string>();
      for (const o of g.out) {
        const eid = fromBin(o.person.employee.id);
        if (!o.result) { checks.push({ eid, check: { code: 'not-certified' as PayCheck['code'], severity: 'blocking', params: {} } }); continue; }
        for (const ch of o.result.checks) { if (ch.code === 'draft-rule') ch.params.rules!.split(', ').forEach((k) => draft.add(k)); else checks.push({ eid, check: ch }); }
      }
      if (draft.size) checks.push({ eid: null, check: { code: 'draft-rule', severity: 'warning', params: { rules: [...draft].sort().join(', ') } } });
      const slips = g.out.filter((o) => o.result);
      const sum = (k: (typeof TOTAL_KEYS)[number]) => slips.reduce((a, o) => a.plus(o.result!.totals[k]), new Decimal(0)).toFixed(0);
      const totals = { people: slips.length, ...Object.fromEntries(TOTAL_KEYS.map((k) => [k, sum(k)])), blocking: checks.filter((x) => x.check.severity === 'blocking').length, warnings: checks.filter((x) => x.check.severity === 'warning').length };
      const run = { state: 'calculated', rules_key: 'legal.ir-payroll', rules_version: rules.versionNo, rules_hash: rules.hash, engine_version: PAYROLL_ENGINE_VERSION, input_hash: g.inputHash, totals: JSON.stringify(totals), prepared_by: toBin(me), prepared_at: now(), submitted_by: null, submitted_at: null, approved_by: null, approved_at: null, updated_by: toBin(me) };
      if (cur) {
        await trx.updateTable('hr_pay_runs').set((eb) => ({ ...run, calc_no: eb('calc_no', '+', 1), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
        await trx.deleteFrom('hr_pay_slips').where('run_id', '=', cur.id).execute();
        await trx.deleteFrom('hr_pay_checks').where('run_id', '=', cur.id).execute();
      } else await trx.insertInto('hr_pay_runs').values({ id: toBin(id), legal_entity_id: toBin(le), period_key: b.period, kind: b.kind, ...run, created_by: toBin(me) }).execute();
      for (const o of slips) {
        const r = o.result!; const t = r.totals;
        await trx.insertInto('hr_pay_slips').values({ id: toBin(uuidv7()), run_id: toBin(id), employee_id: o.person.employee.id, person_ref: o.person.ref, full_name: String(o.person.employee.full_name), workshop_code: r.workshopCode, contract_ref: r.contractRef, result: JSON.stringify(r),
          gross: t.gross, insurance_base: t.insuranceBase, ss_employee: t.ssEmployee, ss_employer: t.ssEmployer, taxable: t.taxable, tax: t.tax, net: t.net, created_by: toBin(me), updated_by: toBin(me) }).execute();
      }
      for (const x of checks) {
        const k = kept.get(sig(x.eid, x.check.code, x.check.params));
        await trx.insertInto('hr_pay_checks').values({ id: toBin(uuidv7()), run_id: toBin(id), employee_id: x.eid ? toBin(x.eid) : null, code: x.check.code, severity: x.check.severity, params: JSON.stringify(x.check.params),
          accepted_by: x.check.severity === 'warning' && k ? k.accepted_by : null, accepted_at: x.check.severity === 'warning' && k ? k.accepted_at : null, reason: x.check.severity === 'warning' && k ? k.reason : null, created_by: toBin(me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'hr.payroll.calculated', objectModule: 'hr', objectType: 'pay-run', objectId: id, changes: { legalEntity: le, period: b.period, kind: b.kind, people: slips.length, blocking: totals.blocking, warnings: totals.warnings, rulesVersion: rules.versionNo, inputHash: g.inputHash } });
      return { id };
    });
  }

  /* ---------------------------------------------------------------- the month's variable inputs */
  async saveInput(ctx: RequestContext, b: { legalEntityId: string; period: string; employeeId: string; code: string; amount: string; reason: string }): Promise<void> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    await this.c.must(ctx, b.legalEntityId, 'prepare');
    this.period(b.period);
    const run = await db.selectFrom('hr_pay_runs').select('state').where('legal_entity_id', '=', toBin(b.legalEntityId)).where('period_key', '=', b.period).where('kind', '=', 'monthly').executeTakeFirst() as Row | undefined;
    if (run && run.state !== 'calculated') throw conflict('invalid-state', 'This month\'s run is submitted or approved: return it first');
    const rules = await this.c.rules(db);
    const ok = b.code === 'overtime-hours' || b.code === 'night-hours' || rules.elements.some((e) => e.code === b.code && (e.kind === 'earning' || e.kind === 'deduction') && !rules.pack.elements.some((s) => s.code === e.code));
    if (!ok) throw invalid('code', 'unknown', 'Overtime hours, night hours or one of the company\'s pay elements');
    const e = await db.selectFrom('stf_employees').select(['id', 'user_id']).where('id', '=', toBin(b.employeeId)).executeTakeFirst() as Row | undefined;
    if (!e) throw invalid('employeeId', 'unknown', 'An employee of this company');
    if ((e.user_id ? fromBin(e.user_id) : '') === me) throw denied('Nobody enters their own pay');
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hr_pay_inputs').where('legal_entity_id', '=', toBin(b.legalEntityId)).where('period_key', '=', b.period).where('employee_id', '=', toBin(b.employeeId)).where('code', '=', b.code).execute();
      if (new Decimal(b.amount).gt(0)) await trx.insertInto('hr_pay_inputs').values({ id: toBin(uuidv7()), legal_entity_id: toBin(b.legalEntityId), period_key: b.period, employee_id: toBin(b.employeeId), code: b.code, amount: b.amount, reason: b.reason, created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.payroll.input-saved', objectModule: 'hr', objectType: 'pay-input', objectId: uuidv7(), changes: { period: b.period, employee: b.employeeId, code: b.code, reason: b.reason } });
    });
  }

  /* ---------------------------------------------------------------- the steps (P-05; scenarios H and M) */
  private async runRow(db: Db, id: string, lock = false): Promise<Row> {
    let q = db.selectFrom('hr_pay_runs').selectAll().where('id', '=', toBin(id));
    if (lock) q = q.forUpdate();
    const r = await q.executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    return r;
  }
  private async facts(trx: Db, r: Row, me: string) {
    const checks = await trx.selectFrom('hr_pay_checks').select(['severity', 'accepted_by']).where('run_id', '=', r.id).execute() as Row[];
    const paid = await trx.selectFrom('hr_pay_slips').select('id').where('run_id', '=', r.id).where('person_ref', '=', me).executeTakeFirst();
    const rules = await this.c.rules(trx);
    const g = await this.gather(trx, fromBin(r.legal_entity_id), String(r.period_key), r.kind, rules, r.id);
    return { state: r.state as PayRunState, actor: me, preparedBy: fromBin(r.prepared_by), actorIsPaid: !!paid, blocking: checks.filter((x) => x.severity === 'blocking').length, openWarnings: checks.filter((x) => x.severity === 'warning' && !x.accepted_by).length, inputChanged: g.inputHash !== String(r.input_hash) };
  }
  private refuse(issue: string | null) { if (issue) throw issue === 'own-run' || issue === 'own-pay' ? denied(RUN_ISSUE_TEXT[issue]!) : conflict(issue === 'state' ? 'invalid-state' : issue, RUN_ISSUE_TEXT[issue] ?? issue); }

  async acceptCheck(ctx: RequestContext, checkId: string, reason: string): Promise<void> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const ch = await db.selectFrom('hr_pay_checks').selectAll().where('id', '=', toBin(checkId)).executeTakeFirst() as Row | undefined;
    if (!ch) throw notFound();
    const r = await this.runRow(db, fromBin(ch.run_id));
    await this.c.must(ctx, fromBin(r.legal_entity_id), 'prepare');
    if (r.state !== 'calculated') throw conflict('invalid-state', 'Checks are settled before the run is submitted');
    if (ch.severity !== 'warning') throw conflict('blocking', 'A blocking check is settled at its source (the decree, the month or an input), never accepted');
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('hr_pay_checks').set((eb) => ({ accepted_by: toBin(me), accepted_at: now(), reason, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', ch.id).execute();
      if (ch.code === 'draft-rule') await trx.updateTable('hr_pay_runs').set({ draft_reason: reason }).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'hr.payroll.check-accepted', objectModule: 'hr', objectType: 'pay-run', objectId: fromBin(r.id), changes: { code: ch.code, employee: ch.employee_id ? fromBin(ch.employee_id) : null, reason } });
    });
  }

  async step(ctx: RequestContext, id: string, step: Exclude<PayRunStep, 'recalculate'>, reason?: string): Promise<void> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const r0 = await this.runRow(db, id);
    const le = fromBin(r0.legal_entity_id);
    const can = await this.c.can(ctx, le);
    if (step === 'submit' && !can.prepare) throw denied('Needs hr.payroll.prepare');
    if ((step === 'approve' || step === 'post') && !can.approve) throw denied('Needs hr.payroll.approve');
    if (step === 'return' && !(r0.state === 'submitted' ? can.prepare || can.approve : can.approve)) throw denied('Needs hr.payroll.approve');
    if (step === 'post') { await this.post(ctx, id); return; }
    await db.transaction().execute(async (trx) => {
      const r = await this.runRow(trx, id, true);
      const f = await this.facts(trx, r, me);
      this.refuse(checkRunStep(step, f));
      const set: Record<string, unknown> = step === 'submit' ? { state: 'submitted', submitted_by: toBin(me), submitted_at: now() }
        : step === 'approve' ? { state: 'approved', approved_by: toBin(me), approved_at: now() }
          : { state: 'calculated', submitted_by: null, submitted_at: null, approved_by: null, approved_at: null, return_reason: (reason ?? '').slice(0, 500) };
      await trx.updateTable('hr_pay_runs').set((eb) => ({ ...set, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: `hr.payroll.${step === 'return' ? 'returned' : step === 'submit' ? 'submitted' : 'approved'}`, objectModule: 'hr', objectType: 'pay-run', objectId: id, changes: { period: String(r.period_key), kind: r.kind, inputHash: String(r.input_hash), ...(reason ? { reason } : {}) } });
    });
  }

  /* P-09: the voucher by posting roles; a period closed in the books takes the first open day (as equipment does) */
  private async post(ctx: RequestContext, id: string): Promise<void> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    await db.transaction().execute(async (trx) => {
      const r = await this.runRow(trx, id, true);
      this.refuse(checkRunStep('post', { state: r.state, actor: me, preparedBy: fromBin(r.prepared_by), actorIsPaid: false, blocking: 0, openWarnings: 0, inputChanged: false }));
      const le = fromBin(r.legal_entity_id);
      if (!(await this.finance.hasBooks(trx, le))) throw conflict('no-books', 'This legal entity keeps no books in PAX: the payslips and lists stand without a voucher');
      const p = this.period(String(r.period_key));
      const per = await this.finance.periodAt(trx, le, p.to);
      const date = per?.open ? p.to : await this.finance.firstOpenDate(trx, le, p.to);
      if (!date) throw conflict('period-closed', 'No open accounting period to post the payroll');
      const slips = (await trx.selectFrom('hr_pay_slips').select('result').where('run_id', '=', r.id).execute() as Row[]).map((s) => json<StoredSlip>(s.result));
      const lines = payrollVoucher(slips.map((s) => ({ lines: s.lines, alloc: s.alloc })));
      for (const code of [...new Set(lines.map((l) => l.project).filter((x): x is string => !!x))]) {
        const prj = await trx.selectFrom('core_projects').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).execute() as Row[];
        const m = prj.find((x) => projectDetailCode(String(x.code)) === code);
        await this.finance.saveDetailIn(trx, le, me, code, String(m?.name ?? code).slice(0, 200), 'project', null);
      }
      /* F-077: the people owing a loan or an advance are details of the books (type employee) */
      for (const party of [...new Set(lines.map((l) => l.party).filter((x): x is string => !!x))]) {
        const sl = slips.find((x) => x.lines.some((l) => l.party === party));
        await this.finance.saveDetailIn(trx, le, me, party, String(sl?.name ?? party).slice(0, 200), 'employee', sl?.nationalId ?? null);
      }
      const voucherId = await this.finance.requestPosting(trx, ctx, le, me, {
        sourceModule: 'hr', sourceType: r.kind === 'eidi' ? 'payroll-eidi' : 'payroll-month', sourceKey: `${String(r.period_key)}:${id}:c${Number(r.calc_no)}`, date,
        description: `${r.kind === 'eidi' ? 'New Year bonus' : 'Payroll'} ${String(r.period_key)}`, reference: String(r.period_key),
        lines: lines.map((l) => ({ role: l.role as never, debit: l.debit, credit: l.credit, dims: l.project ? { project: l.project } : l.costCenter ? { costCenter: l.costCenter } : l.party ? { party: l.party } : undefined })),
      });
      if (!voucherId) throw conflict('no-books', 'This legal entity keeps no books in PAX');
      /* F-077: the loan instalments the run deducted are paid by this voucher */
      const instIds = slips.flatMap((x) => x.lines.filter((l) => l.code === 'loan' && l.why.inputs.instalmentId).map((l) => l.why.inputs.instalmentId!));
      await this.loans.collectByPayroll(trx, ctx, le, me, instIds, voucherId, date);
      await trx.updateTable('hr_pay_runs').set((eb) => ({ state: 'posted', posted_by: toBin(me), posted_at: now(), voucher_id: toBin(voucherId), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'hr.payroll.posted', objectModule: 'hr', objectType: 'pay-run', objectId: id, changes: { period: String(r.period_key), voucher: voucherId, lines: lines.length } });
    });
  }

  /* ---------------------------------------------------------------- reading */
  private runView(r: Row, showAmounts: boolean) {
    const t = json<Record<string, unknown>>(r.totals);
    return {
      id: fromBin(r.id), legalEntityId: fromBin(r.legal_entity_id), period: String(r.period_key), kind: r.kind as 'monthly' | 'eidi', state: r.state as PayRunState, calcNo: Number(r.calc_no),
      rules: { key: String(r.rules_key), version: Number(r.rules_version), hash: String(r.rules_hash) }, engine: String(r.engine_version), inputHash: String(r.input_hash),
      people: Number(t.people ?? 0), blocking: Number(t.blocking ?? 0), warnings: Number(t.warnings ?? 0),
      totals: showAmounts ? Object.fromEntries(TOTAL_KEYS.map((k) => [k, String(t[k] ?? '0')])) : null,
      preparedBy: fromBin(r.prepared_by), preparedAt: String(r.prepared_at), submittedBy: r.submitted_by ? fromBin(r.submitted_by) : null, approvedBy: r.approved_by ? fromBin(r.approved_by) : null, approvedAt: r.approved_at ? String(r.approved_at) : null,
      postedAt: r.posted_at ? String(r.posted_at) : null, voucherId: r.voucher_id ? fromBin(r.voucher_id) : null, returnReason: r.return_reason ?? null, draftReason: r.draft_reason ?? null,
    };
  }

  async list(ctx: RequestContext, le: string) {
    const db = this.c.db(ctx);
    const can = await this.c.can(ctx, le);
    if (!can.view && !can.prepare && !can.approve) throw denied('Needs a payroll right');
    const rows = await db.selectFrom('hr_pay_runs').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('period_key', 'desc').orderBy('kind').execute() as Row[];
    const locks = (await db.selectFrom('hr_month_locks').select(['month', 'state']).where('month', 'like', 'P%').execute() as Row[]).map((x) => ({ month: String(x.month), locked: x.state === 'locked' }));
    if (can.view && rows.length) await this.c.logAccess(db, ctx, 'runs.view', null, null);
    return { can, items: rows.map((r) => this.runView(r, can.view)), months: locks, connectors: PAYROLL_CONNECTORS };
  }

  /* the cockpit of one run: its totals, people, checks and inputs (amounts with view-salaries) */
  async get(ctx: RequestContext, id: string) {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const r = await this.runRow(db, id);
    const le = fromBin(r.legal_entity_id);
    const can = await this.c.can(ctx, le);
    if (!can.view && !can.prepare && !can.approve) throw denied('Needs a payroll right');
    const slips = await db.selectFrom('hr_pay_slips').select(['id', 'employee_id', 'person_ref', 'full_name', 'gross', 'tax', 'ss_employee', 'net', 'result']).where('run_id', '=', r.id).orderBy('full_name').execute() as Row[];
    const checks = await db.selectFrom('hr_pay_checks').selectAll().where('run_id', '=', r.id).execute() as Row[];
    const inputs = await db.selectFrom('hr_pay_inputs').selectAll().where('legal_entity_id', '=', r.legal_entity_id).where('period_key', '=', r.period_key).execute() as Row[];
    const names = new Map((await db.selectFrom('stf_employees').select(['id', 'full_name']).execute() as Row[]).map((e) => [fromBin(e.id), String(e.full_name)]));
    if (can.view) await this.c.logAccess(db, ctx, 'run.view', r.id, null);
    const f = r.state === 'calculated' || r.state === 'submitted' ? await this.facts(db, r, me) : null;
    const next = (s: Exclude<PayRunStep, 'recalculate'>) => (f ? checkRunStep(s, f) : checkRunStep(s, { state: r.state, actor: me, preparedBy: fromBin(r.prepared_by), actorIsPaid: false, blocking: 0, openWarnings: 0, inputChanged: false }));
    const prev = await db.selectFrom('hr_pay_runs').select('id').where('legal_entity_id', '=', r.legal_entity_id).where('kind', '=', r.kind).where('period_key', '<', r.period_key).where('state', 'in', ['approved', 'posted']).orderBy('period_key', 'desc').limit(1).executeTakeFirst() as Row | undefined;
    const prevNet = new Map(prev ? (await db.selectFrom('hr_pay_slips').select(['employee_id', 'net']).where('run_id', '=', prev.id).execute() as Row[]).map((x) => [fromBin(x.employee_id), new Decimal(String(x.net)).toFixed(0)]) : []);
    return {
      run: this.runView(r, can.view), can, inputChanged: f?.inputChanged ?? false,
      steps: { submit: can.prepare ? next('submit') : 'not-allowed', approve: can.approve ? next('approve') : 'not-allowed', return: (r.state === 'submitted' ? can.prepare || can.approve : can.approve) ? next('return') : 'not-allowed', post: can.approve ? next('post') : 'not-allowed' },
      slips: slips.map((s) => {
        const res = json<StoredSlip>(s.result);
        return { id: fromBin(s.id), employeeId: fromBin(s.employee_id), name: String(s.full_name), self: String(s.person_ref) === me, days: res.days.wage,
          gross: can.view ? new Decimal(String(s.gross)).toFixed(0) : null, deductions: can.view ? new Decimal(String(s.gross)).minus(String(s.net)).toFixed(0) : null, net: can.view ? new Decimal(String(s.net)).toFixed(0) : null,
          previousNet: can.view ? prevNet.get(fromBin(s.employee_id)) ?? null : null, checks: checks.filter((c) => c.employee_id && fromBin(c.employee_id) === fromBin(s.employee_id)).length };
      }),
      checks: checks.map((c) => ({ id: fromBin(c.id), employeeId: c.employee_id ? fromBin(c.employee_id) : null, name: c.employee_id ? names.get(fromBin(c.employee_id)) ?? null : null, code: String(c.code), severity: c.severity as 'blocking' | 'warning',
        params: can.view ? json<Record<string, string>>(c.params) : Object.fromEntries(Object.entries(json<Record<string, string>>(c.params)).filter(([k]) => !['net', 'previous', 'tax'].includes(k))),
        acceptedBy: c.accepted_by ? fromBin(c.accepted_by) : null, reason: c.reason ?? null })),
      inputs: inputs.map((i) => ({ employeeId: fromBin(i.employee_id), name: names.get(fromBin(i.employee_id)) ?? '', code: String(i.code), amount: can.view || i.code.endsWith('-hours') ? new Decimal(String(i.amount)).toString() : null, reason: String(i.reason) })),
    };
  }

  /* a payslip: one's own once its run is approved; anyone's with view-salaries; every look is logged (P-07) */
  async slip(ctx: RequestContext, id: string) {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const s = await db.selectFrom('hr_pay_slips').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!s) throw notFound();
    const r = await this.runRow(db, fromBin(s.run_id));
    const own = String(s.person_ref) === me && (r.state === 'approved' || r.state === 'posted');
    if (!own && !(await this.c.can(ctx, fromBin(r.legal_entity_id))).view) throw notFound();
    await this.c.logAccess(db, ctx, own ? 'slip.view-own' : 'slip.view', r.id, s.employee_id);
    return { id, run: this.runView(r, true), name: String(s.full_name), employeeId: fromBin(s.employee_id), result: json<StoredSlip>(s.result), released: r.state === 'approved' || r.state === 'posted' };
  }

  async mine(ctx: RequestContext) {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const rows = await db.selectFrom('hr_pay_slips as s').innerJoin('hr_pay_runs as r', 'r.id', 's.run_id').select(['s.id', 's.net', 'r.period_key', 'r.kind', 'r.legal_entity_id']).where('s.person_ref', '=', me).where('r.state', 'in', ['approved', 'posted']).orderBy('r.period_key', 'desc').execute() as Row[];
    return { items: rows.map((r) => ({ id: fromBin(r.id), period: String(r.period_key), kind: r.kind as string, net: new Decimal(String(r.net)).toFixed(0), legalEntityId: fromBin(r.legal_entity_id) })) };
  }

  /* ---------------------------------------------------------------- the lists for the portals (P-08) */
  private async listRows(ctx: RequestContext, id: string, action: string) {
    const db = this.c.db(ctx);
    const r = await this.runRow(db, id);
    await this.c.must(ctx, fromBin(r.legal_entity_id), 'view');
    if (r.state !== 'approved' && r.state !== 'posted') throw conflict('not-approved', 'The lists are made from an approved run');
    const slips = (await db.selectFrom('hr_pay_slips').select(['result', 'full_name']).where('run_id', '=', r.id).orderBy('full_name').execute() as Row[]).map((s) => json<StoredSlip>(s.result));
    await this.c.logAccess(db, ctx, action, r.id, null);
    const le = await db.selectFrom('core_legal_entities').select(['name']).where('id', '=', r.legal_entity_id).executeTakeFirst() as Row | undefined;
    return { r, slips, p: this.period(String(r.period_key)), employer: String(le?.name ?? '') };
  }
  private csv(rows: (string | number | null)[][]) { return `﻿${rows.map((x) => x.map(csvCell).join(',')).join('\r\n')}\r\n`; }

  /* the social security list: the workshop summary (DSKKAR00 fields) or its people (DSKWOR00 fields), one per workshop
     code and contract (article 38); the official file format is not confirmed yet, so this is the CSV with those field
     names for checking and manual entry (direct sending is off, ADR-088 pattern) */
  async ssoList(ctx: RequestContext, id: string, part: 'workshop' | 'workers'): Promise<string> {
    const { r, slips, p, employer } = await this.listRows(ctx, id, `list.sso-${part}`);
    if (r.kind !== 'monthly') throw conflict('not-monthly', 'The social security list is monthly');
    const yy = String(p.year).slice(2); const mm = String(p.month).padStart(2, '0');
    const amt = (s: StoredSlip, codes: string[]) => s.lines.filter((l) => codes.includes(l.code)).reduce((a, l) => a.plus(l.amount), new Decimal(0));
    const groups = new Map<string, StoredSlip[]>();
    for (const s of slips) { const k = `${s.workshopCode ?? ''}|${s.contractRef ?? ''}`; groups.set(k, [...(groups.get(k) ?? []), s]); }
    if (part === 'workers') {
      const head = ['DSW_ID', 'DSW_YY', 'DSW_MM', 'DSW_LISTNO', 'DSW_ID1', 'DSW_FNAME', 'DSW_LNAME', 'DSW_DD', 'DSW_ROOZ', 'DSW_MAH', 'DSW_MAZ', 'DSW_MASH', 'DSW_TOTL', 'DSW_BIME', 'DSW_PRATE', 'PER_NATCOD', 'MON_PYM'];
      const out: (string | number | null)[][] = [head];
      for (const s of slips) {
        const wage = amt(s, ['wage', 'seniority']);
        out.push([s.workshopCode, yy, mm, '01', s.insuranceNo, s.name, '', s.days.wage, s.dailyWage, wage.toFixed(0), new Decimal(s.totals.insuranceBase).minus(wage).toFixed(0), s.totals.insuranceBase, s.totals.gross, s.totals.ssEmployee, 0, s.nationalId, s.contractRef]);
      }
      return this.csv(out);
    }
    const head = ['DSK_ID', 'DSK_NAME', 'DSK_FARM', 'DSK_YY', 'DSK_MM', 'DSK_LISTNO', 'DSK_NUM', 'DSK_TDD', 'DSK_TROOZ', 'DSK_TMAH', 'DSK_TMAZ', 'DSK_TMASH', 'DSK_TTOTL', 'DSK_TBIME', 'DSK_TKOSO', 'DSK_BIC', 'DSK_RATE', 'MON_PYM'];
    const out: (string | number | null)[][] = [head];
    for (const [k, list] of groups) {
      const [ws, ref] = k.split('|');
      const sum = (f: (s: StoredSlip) => Decimal | string | number) => list.reduce((a, s) => a.plus(f(s)), new Decimal(0)).toFixed(0);
      out.push([ws || null, employer, employer, yy, mm, '01', list.length, sum((s) => s.days.wage), sum((s) => s.dailyWage ?? 0), sum((s) => amt(s, ['wage', 'seniority'])), sum((s) => new Decimal(s.totals.insuranceBase).minus(amt(s, ['wage', 'seniority']))), sum((s) => s.totals.insuranceBase), sum((s) => s.totals.gross), sum((s) => s.totals.ssEmployee), sum((s) => s.totals.ssEmployer), sum((s) => s.totals.unemployment), 23, ref || null]);
    }
    return this.csv(out);
  }

  /* the monthly salary tax list (fields of the salary tax software's personnel and pay files, WP/WH); format not confirmed */
  async taxList(ctx: RequestContext, id: string): Promise<string> {
    const { r, slips, p } = await this.listRows(ctx, id, 'list.tax');
    const head = ['period', 'national_id', 'full_name', 'insurance_no', 'days', 'gross', 'non_taxable', 'sso_deduction', 'taxable', 'tax', 'ytd_taxable', 'ytd_tax', 'kind'];
    const out: (string | number | null)[][] = [head];
    for (const s of slips) {
      const taxableEarnings = s.lines.filter((l) => l.kind === 'earning' && l.taxable).reduce((a, l) => a.plus(l.amount), new Decimal(0));
      out.push([`${p.year}/${String(p.month).padStart(2, '0')}`, s.nationalId, s.name, s.insuranceNo, s.days.wage, s.totals.gross, new Decimal(s.totals.gross).minus(r.kind === 'eidi' ? s.totals.taxable : taxableEarnings).toFixed(0), s.totals.ssoDeduction, s.totals.taxable, s.totals.tax, s.ytd.taxable, s.ytd.tax, r.kind]);
    }
    return this.csv(out);
  }

  /* who looked at salaries (hr.payroll.view-salaries): the last 200 looks */
  async accessLog(ctx: RequestContext) {
    await this.c.must(ctx, null, 'view');
    const rows = await this.c.db(ctx).selectFrom('hr_pay_access_log').selectAll().orderBy('at', 'desc').limit(200).execute() as Row[];
    return { items: rows.map((r) => ({ viewer: fromBin(r.viewer_id), action: String(r.action), runId: r.run_id ? fromBin(r.run_id) : null, employeeId: r.employee_id ? fromBin(r.employee_id) : null, at: String(r.at) })) };
  }
}
