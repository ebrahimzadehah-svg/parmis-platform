/* The final settlement (تسویه‌حساب پایان کار, ADR-097 P-10; scenario F): severance from the decree in force on the last
   day (30 days of the last base wage per year of service), the unused leave bought back, the year's New Year bonus pro
   rata if no bonus run paid it, the tax on the bonus's taxable part with the year to date, less what the employee still
   owes. Prepared by one person (hr.payroll.prepare), approved by another who is neither the preparer nor the employee
   (hr.payroll.approve), then posted against the provisions the monthly runs built. */
import { Inject, Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { payPeriodOf, payrollVoucher, periodKeyOf, persianYear, serviceYears, settlementIr, type DecreeTerms, type PayLine } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from '../../finance/public-api';
import { conflict, day, denied, invalid, json, notFound, now, PayCommon, sha, type Row } from './pay-common';

export interface SettlementBody { employeeId: string; legalEntityId: string; endDate: string; reason: 'resignation' | 'end-of-contract' | 'dismissal' | 'retirement' | 'other'; leaveDays: number; deductions: { label: string; amount: string }[] }

@Injectable()
export class PaySettlementService {
  constructor(@Inject(PayCommon) private readonly c: PayCommon, @Inject(AuditService) private readonly audit: AuditService, @Inject(FinanceService) private readonly finance: FinanceService) {}

  private async compute(ctx: RequestContext, b: SettlementBody) {
    const db = this.c.db(ctx);
    await this.c.iranianEntity(db, b.legalEntityId);
    const e = await db.selectFrom('stf_employees').selectAll().where('id', '=', toBin(b.employeeId)).executeTakeFirst() as Row | undefined;
    if (!e) throw invalid('employeeId', 'unknown', 'An employee of this company');
    const decrees = await db.selectFrom('hr_pay_decrees').selectAll().where('employee_id', '=', toBin(b.employeeId)).where('legal_entity_id', '=', toBin(b.legalEntityId)).where('state', '=', 'issued').where('valid_from', '<=', b.endDate).orderBy('valid_from').execute() as Row[];
    const last = decrees[decrees.length - 1];
    if (!last) throw conflict('no-decree', 'No issued decree of this legal entity on the last day');
    const t = json<Omit<DecreeTerms, 'id' | 'validFrom' | 'validTo'>>(last.terms);
    const hire = day(e.hire_date) ?? day(decrees[0]!.valid_from)!;
    if (hire > b.endDate) throw invalid('endDate', 'before-hire', 'The last day is before the hire');
    const rules = await this.c.rules(db);
    const yk = payPeriodOf(periodKeyOf(b.endDate, 'persian'))!;
    const yr = persianYear(yk.year);
    const eidiPaid = !!(await db.selectFrom('hr_pay_slips as s').innerJoin('hr_pay_runs as r', 'r.id', 's.run_id').select('s.id').where('s.employee_id', '=', toBin(b.employeeId)).where('r.kind', '=', 'eidi').where('r.legal_entity_id', '=', toBin(b.legalEntityId)).where('r.state', 'in', ['approved', 'posted']).where('r.period_key', 'like', `P${yk.year}-%`).executeTakeFirst());
    const y = await db.selectFrom('hr_pay_slips as s').innerJoin('hr_pay_runs as r', 'r.id', 's.run_id').select(['s.taxable', 's.tax', 'r.kind']).where('s.employee_id', '=', toBin(b.employeeId)).where('r.legal_entity_id', '=', toBin(b.legalEntityId)).where('r.state', 'in', ['approved', 'posted']).where('r.period_key', 'like', `P${yk.year}-%`).execute() as Row[];
    const ytd = { taxable: y.reduce((a, x) => a.plus(String(x.taxable)), new Decimal(0)).toFixed(0), tax: y.reduce((a, x) => a.plus(String(x.tax)), new Decimal(0)).toFixed(0), months: y.filter((x) => x.kind === 'monthly').length };
    const from = hire > yr.from ? hire : yr.from;
    const workedDays = Math.round((Date.parse(`${b.endDate}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
    const baseDaily = new Decimal(t.dailyWage).plus(t.seniorityDaily).toFixed(0);
    const years = serviceYears(hire, b.endDate);
    const result = settlementIr(rules.book, b.endDate, { baseDaily, years, leaveDays: b.leaveDays, eidi: { workedDays, yearDays: yr.days, paid: eidiPaid }, ytd, taxReduction: t.taxReduction, deductions: b.deductions.map((d) => ({ code: d.label, amount: d.amount })) });
    const inputs = { baseDaily, years, hire, workedDays, yearDays: yr.days, eidiPaid, ytd, decreeId: fromBin(last.id), decreeNo: Number(last.decree_no), rulesVersion: rules.versionNo, rulesHash: rules.hash, leaveDays: b.leaveDays, deductions: b.deductions, employeeEnded: e.status === 'ended' ? day(e.end_date) : null };
    return { e, result, inputs, hash: sha({ result, inputs }) };
  }

  async preview(ctx: RequestContext, b: SettlementBody) {
    await this.c.must(ctx, b.legalEntityId, 'prepare');
    const x = await this.compute(ctx, b);
    return { result: x.result, inputs: x.inputs };
  }

  async create(ctx: RequestContext, b: SettlementBody): Promise<{ id: string }> {
    await this.c.must(ctx, b.legalEntityId, 'prepare');
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const x = await this.compute(ctx, b);
    const ref = x.e.user_id ? fromBin(x.e.user_id) : `emp:${fromBin(x.e.id)}`;
    if (ref === me) throw denied('Nobody prepares their own settlement');
    if (await db.selectFrom('hr_pay_settlements').select('id').where('employee_id', '=', toBin(b.employeeId)).where('state', 'in', ['draft', 'approved', 'posted']).executeTakeFirst()) throw conflict('settlement-exists', 'This employee already has a settlement');
    const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      await trx.insertInto('hr_pay_settlements').values({ id: toBin(id), employee_id: toBin(b.employeeId), person_ref: ref, full_name: String(x.e.full_name), legal_entity_id: toBin(b.legalEntityId), end_date: b.endDate, reason: b.reason,
        inputs: JSON.stringify({ ...x.inputs, hash: x.hash }), result: JSON.stringify(x.result), net: x.result.net, state: 'draft', prepared_by: toBin(me), created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.payroll.settlement-prepared', objectModule: 'hr', objectType: 'pay-settlement', objectId: id, changes: { employee: b.employeeId, endDate: b.endDate, reason: b.reason, hash: x.hash } });
    });
    return { id };
  }

  private async row(db: ReturnType<PayCommon['db']>, id: string): Promise<Row> {
    const r = await db.selectFrom('hr_pay_settlements').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    return r;
  }
  private view(r: Row, amounts: boolean, me: string, can: Record<string, boolean>) {
    const inputs = json<Record<string, unknown>>(r.inputs);
    return {
      id: fromBin(r.id), employeeId: fromBin(r.employee_id), name: String(r.full_name), legalEntityId: fromBin(r.legal_entity_id), endDate: day(r.end_date)!, reason: String(r.reason), state: String(r.state),
      inputs: amounts ? inputs : { years: inputs.years, hire: inputs.hire, workedDays: inputs.workedDays, leaveDays: inputs.leaveDays, eidiPaid: inputs.eidiPaid, decreeNo: inputs.decreeNo, employeeEnded: inputs.employeeEnded },
      result: amounts ? json(r.result) : null, preparedBy: fromBin(r.prepared_by), approvedBy: r.approved_by ? fromBin(r.approved_by) : null, voucherId: r.voucher_id ? fromBin(r.voucher_id) : null,
      canApprove: can.approve && r.state === 'draft' && fromBin(r.prepared_by) !== me && String(r.person_ref) !== me, canPost: can.approve && r.state === 'approved', canCancel: (can.prepare || can.approve) && r.state === 'draft',
    };
  }

  async list(ctx: RequestContext, le: string) {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const can = await this.c.can(ctx, le);
    if (!can.view && !can.prepare && !can.approve) throw denied('Needs a payroll right');
    const rows = await db.selectFrom('hr_pay_settlements').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('end_date', 'desc').execute() as Row[];
    if (can.view && rows.length) await this.c.logAccess(db, ctx, 'settlements.view', null, null);
    return { can, items: rows.map((r) => this.view(r, can.view, me, can)) };
  }

  async approve(ctx: RequestContext, id: string): Promise<void> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const r = await this.row(db, id);
    await this.c.must(ctx, fromBin(r.legal_entity_id), 'approve');
    if (r.state !== 'draft') throw conflict('invalid-state', 'Only a prepared settlement is approved');
    if (fromBin(r.prepared_by) === me) throw denied('Whoever prepared a settlement does not approve it');
    if (String(r.person_ref) === me) throw denied('Nobody approves their own settlement');
    const inputs = json<{ leaveDays: number; deductions: SettlementBody['deductions']; hash: string }>(r.inputs);
    const again = await this.compute(ctx, { employeeId: fromBin(r.employee_id), legalEntityId: fromBin(r.legal_entity_id), endDate: day(r.end_date)!, reason: r.reason, leaveDays: inputs.leaveDays, deductions: inputs.deductions });
    if (again.hash !== inputs.hash) throw conflict('stale-input', 'A decree, a run or the rules changed since it was prepared: prepare it again');
    await db.transaction().execute(async (trx) => {
      const n = await trx.updateTable('hr_pay_settlements').set((eb) => ({ state: 'approved', approved_by: toBin(me), approved_at: now(), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).where('state', '=', 'draft').executeTakeFirst();
      if (Number(n.numUpdatedRows) !== 1) throw conflict('invalid-state', 'Only a prepared settlement is approved');
      await this.audit.record(trx, ctx, { action: 'hr.payroll.settlement-approved', objectModule: 'hr', objectType: 'pay-settlement', objectId: id, changes: { hash: inputs.hash } });
    });
  }

  async cancel(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const r = await this.row(db, id);
    const can = await this.c.can(ctx, fromBin(r.legal_entity_id));
    if (!can.prepare && !can.approve) throw denied('Needs a payroll right');
    if (r.state !== 'draft') throw conflict('invalid-state', 'Only a prepared settlement is cancelled');
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('hr_pay_settlements').set((eb) => ({ state: 'cancelled', updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'hr.payroll.settlement-cancelled', objectModule: 'hr', objectType: 'pay-settlement', objectId: id, changes: { reason } });
    });
  }

  /* against the provisions: severance and the bonus from theirs, the leave bought back as an expense; what is owed to the
     person, the tax office and the company (the deductions) */
  async post(ctx: RequestContext, id: string): Promise<void> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    await db.transaction().execute(async (trx) => {
      const r = await trx.selectFrom('hr_pay_settlements').selectAll().where('id', '=', toBin(id)).forUpdate().executeTakeFirst() as Row | undefined;
      if (!r) throw notFound();
      const le = fromBin(r.legal_entity_id);
      await this.c.must(ctx, le, 'approve');
      if (r.state !== 'approved') throw conflict('invalid-state', 'Only an approved settlement is posted');
      if (!(await this.finance.hasBooks(trx, le))) throw conflict('no-books', 'This legal entity keeps no books in PAX');
      const res = json<ReturnType<typeof settlementIr>>(r.result);
      const rules = await this.c.rules(trx);
      const el = (code: string) => rules.elements.find((x) => x.code === code);
      const lines: PayLine[] = res.lines.map((l) => {
        const e = el(l.code);
        const kind = l.code === 'income-tax' ? 'deduction' : 'earning';
        return { code: l.code, kind, label: e?.label ?? { en: l.code, fr: l.code, fa: l.code }, amount: l.amount, insurable: false, taxable: false, role: e?.role ?? 'payroll-other', segment: null, why: l.why };
      });
      for (const d of json<{ deductions: SettlementBody['deductions'] }>(r.inputs).deductions) lines.push({ code: 'deduction', kind: 'deduction', label: { en: d.label, fr: d.label, fa: d.label }, amount: d.amount, insurable: false, taxable: false, role: 'payroll-deduction', segment: null, why: { formula: d.amount, inputs: {}, rules: [] } });
      const v = payrollVoucher([{ lines, alloc: [] }]);
      const end = day(r.end_date)!;
      const per = await this.finance.periodAt(trx, le, end);
      const date = per?.open ? end : await this.finance.firstOpenDate(trx, le, end);
      if (!date) throw conflict('period-closed', 'No open accounting period to post the settlement');
      const voucherId = await this.finance.requestPosting(trx, ctx, le, me, { sourceModule: 'hr', sourceType: 'payroll-settlement', sourceKey: id, date, description: `Final settlement ${String(r.full_name)}`.slice(0, 200), reference: null,
        lines: v.map((l) => ({ role: l.role as never, debit: l.debit, credit: l.credit })) });
      if (!voucherId) throw conflict('no-books', 'This legal entity keeps no books in PAX');
      await trx.updateTable('hr_pay_settlements').set((eb) => ({ state: 'posted', voucher_id: toBin(voucherId), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'hr.payroll.settlement-posted', objectModule: 'hr', objectType: 'pay-settlement', objectId: id, changes: { voucher: voucherId } });
    });
  }

  /* the settlement sheet (print): the person's own once approved, or with view-salaries */
  async get(ctx: RequestContext, id: string) {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const r = await this.row(db, id);
    const can = await this.c.can(ctx, fromBin(r.legal_entity_id));
    const own = String(r.person_ref) === me && r.state !== 'draft' && r.state !== 'cancelled';
    if (!own && !can.view) throw notFound();
    await this.c.logAccess(db, ctx, 'settlement.view', null, r.employee_id);
    return this.view(r, true, me, can);
  }
}
