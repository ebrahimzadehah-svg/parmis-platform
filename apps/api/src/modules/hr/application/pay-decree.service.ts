/* The employment decree (حکم کارگزینی, ADR-097 P-01), the company's own pay elements and rule values (P-02, P-03).
   A decree is written by one person with hr.payroll.prepare and issued by another with hr.payroll.approve; nobody issues
   their own. Its legal floor is checked on its first day with the rules of the library (blocking). An issued decree is
   never edited: a change is a new decree from its day on; one not used by an approved run may be cancelled with a
   reason. A decree names its employer (legal entity), so payroll is run per legal entity. */
import { Inject, Injectable } from '@nestjs/common';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { checkDecree, payPeriodOf, solveDecreeFromNet, type DecreeTerms, type PayL3, type ShiftKind } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { conflict, day, denied, invalid, json, notFound, now, PayCommon, type Row } from './pay-common';

export interface DecreeBody {
  employeeId: string; legalEntityId: string; validFrom: string; validTo?: string | null; contractType: 'permanent' | 'fixed-term' | 'project' | 'part-time' | 'daily' | 'hourly';
  dailyWage: string; seniorityDaily: string; housing: string | null; food: string | null; marriage: string | null;
  married: boolean; children: number; hardWork: boolean; shift: ShiftKind; taxReduction: 'none' | 'less-developed';
  items: { code: string; amount: string; basis: 'monthly' | 'daily' }[];
  /* F-075: the agreed net it was worked out from */
  agreedNet?: string | null; residual?: 'wage' | 'item' | null;
  insuranceNo?: string | null; nationalId?: string | null; workshopCode?: string | null; contractRef?: string | null; note?: string | null;
}
export interface DecreeView {
  id: string; employeeId: string; personRef: string; name: string; legalEntityId: string; no: number; validFrom: string; validTo: string | null; state: string; contractType: string;
  terms: Omit<DecreeTerms, 'id' | 'validFrom' | 'validTo'> | null; insuranceNo: string | null; nationalId: string | null; workshopCode: string | null; contractRef: string | null; note: string | null;
  preparedBy: string | null; issuedBy: string | null; issuedAt: string | null; canIssue: boolean; canCancel: boolean;
}
const TERM_KEYS = ['dailyWage', 'seniorityDaily', 'housing', 'food', 'marriage', 'married', 'children', 'hardWork', 'shift', 'taxReduction', 'items', 'agreedNet', 'residual'] as const;

@Injectable()
export class PayDecreeService {
  constructor(@Inject(PayCommon) private readonly c: PayCommon, @Inject(AuditService) private readonly audit: AuditService) {}

  private async employee(db: ReturnType<PayCommon['db']>, id: string): Promise<Row> {
    const e = await db.selectFrom('stf_employees').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!e) throw invalid('employeeId', 'unknown', 'An employee of this company');
    return e;
  }
  private refOf = (e: Row) => (e.user_id ? fromBin(e.user_id) : `emp:${fromBin(e.id)}`);

  /* the decrees of a legal entity (amounts only with view-salaries), newest first per person */
  async list(ctx: RequestContext, le: string, employeeId?: string): Promise<{ items: DecreeView[]; can: Record<string, boolean>; employees: { id: string; name: string; status: string }[] }> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const can = await this.c.can(ctx, le);
    if (!can.view && !can.prepare && !can.approve) throw denied('Needs a payroll right');
    let q = db.selectFrom('hr_pay_decrees as d').innerJoin('stf_employees as e', 'e.id', 'd.employee_id').select(['d.id', 'd.employee_id', 'd.person_ref', 'e.full_name', 'd.legal_entity_id', 'd.decree_no', 'd.valid_from', 'd.valid_to', 'd.state', 'd.contract_type', 'd.terms', 'd.insurance_no', 'd.national_id', 'd.workshop_code', 'd.contract_ref', 'd.note', 'd.created_by', 'd.issued_by', 'd.issued_at'])
      .where('d.legal_entity_id', '=', toBin(le));
    if (employeeId) q = q.where('d.employee_id', '=', toBin(employeeId));
    const rows = await q.orderBy('e.full_name').orderBy('d.decree_no', 'desc').execute() as Row[];
    if (can.view && rows.length) await this.c.logAccess(db, ctx, 'decrees.view', null, employeeId ?? null);
    const paidRuns = await this.paidPeriods(db, le);
    const employees = (await db.selectFrom('stf_employees').select(['id', 'full_name', 'status']).orderBy('full_name').execute() as Row[]).map((r) => ({ id: fromBin(r.id), name: String(r.full_name), status: String(r.status) }));
    return {
      can, employees,
      items: rows.map((r) => {
        const preparedBy = r.created_by ? fromBin(r.created_by) : null;
        const ref = String(r.person_ref);
        return {
          id: fromBin(r.id), employeeId: fromBin(r.employee_id), personRef: ref, name: String(r.full_name), legalEntityId: le, no: Number(r.decree_no), validFrom: day(r.valid_from)!, validTo: day(r.valid_to), state: String(r.state), contractType: String(r.contract_type),
          terms: can.view ? json(r.terms) : null, insuranceNo: can.view ? r.insurance_no ?? null : null, nationalId: can.view ? r.national_id ?? null : null, workshopCode: r.workshop_code ?? null, contractRef: r.contract_ref ?? null, note: r.note ?? null,
          preparedBy, issuedBy: r.issued_by ? fromBin(r.issued_by) : null, issuedAt: r.issued_at ? String(r.issued_at) : null,
          canIssue: can.approve && r.state === 'draft' && preparedBy !== me && ref !== me,
          canCancel: (can.approve || can.prepare) && (r.state === 'draft' || (r.state === 'issued' && can.approve && !paidRuns.some((p) => p.to >= day(r.valid_from)!))),
        };
      }),
    };
  }

  /* the months of this legal entity with an approved or posted run (a decree reaching into them is not changed) */
  private async paidPeriods(db: ReturnType<PayCommon['db']>, le: string): Promise<{ key: string; from: string; to: string }[]> {
    const rows = await db.selectFrom('hr_pay_runs').select('period_key').where('legal_entity_id', '=', toBin(le)).where('kind', '=', 'monthly').where('state', 'in', ['approved', 'posted']).execute() as Row[];
    return rows.map((r) => payPeriodOf(String(r.period_key))).filter((p): p is NonNullable<typeof p> => !!p).map((p) => ({ key: p.key, from: p.from, to: p.to }));
  }

  private terms(b: DecreeBody): Omit<DecreeTerms, 'id' | 'validFrom' | 'validTo'> {
    return Object.fromEntries(TERM_KEYS.map((k) => [k, b[k]])) as Omit<DecreeTerms, 'id' | 'validFrom' | 'validTo'>;
  }

  /* a draft decree: its floor checked now (UP-04), again when it is issued */
  async create(ctx: RequestContext, b: DecreeBody): Promise<{ id: string; no: number }> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    await this.c.must(ctx, b.legalEntityId, 'prepare');
    await this.c.iranianEntity(db, b.legalEntityId);
    const e = await this.employee(db, b.employeeId);
    if (this.refOf(e) === me) throw denied('Nobody writes their own decree');
    const rules = await this.c.rules(db);
    const issues = checkDecree(rules.book, { ...b, validTo: b.validTo ?? null });
    if (issues.length) throw new ProblemException(400, 'decree-floor', 'The decree is below the legal floor', {}, issues.map((i) => ({ path: i, message: i })));
    const own = new Set(rules.elements.map((x) => x.code));
    const bad = b.items.filter((it) => !own.has(it.code));
    if (bad.length) throw invalid('items', 'unknown-element', `Unknown pay element: ${bad[0]!.code}`);
    const id = uuidv7();
    return db.transaction().execute(async (trx) => {
      const last = await trx.selectFrom('hr_pay_decrees').select((eb) => eb.fn.max('decree_no').as('n')).where('employee_id', '=', toBin(b.employeeId)).executeTakeFirst();
      const no = Number(last?.n ?? 0) + 1;
      await trx.insertInto('hr_pay_decrees').values({
        id: toBin(id), employee_id: toBin(b.employeeId), person_ref: this.refOf(e), legal_entity_id: toBin(b.legalEntityId), decree_no: no, valid_from: b.validFrom, valid_to: b.validTo ?? null, state: 'draft', contract_type: b.contractType,
        terms: JSON.stringify(this.terms(b)), insurance_no: b.insuranceNo?.trim() || null, national_id: b.nationalId?.trim() || null, workshop_code: b.workshopCode?.trim() || null, contract_ref: b.contractRef?.trim() || null, note: b.note?.trim() || null,
        created_by: toBin(me), updated_by: toBin(me),
      }).execute();
      /* no amounts in the trail (ADR-097) */
      await this.audit.record(trx, ctx, { action: 'hr.payroll.decree-drafted', objectModule: 'hr', objectType: 'pay-decree', objectId: id, changes: { employee: b.employeeId, no, validFrom: b.validFrom } });
      return { id, no };
    });
  }

  /* issued by a second person; never by its writer or the employee; not reaching into a month already paid */
  async issue(ctx: RequestContext, id: string): Promise<void> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const r = await db.selectFrom('hr_pay_decrees').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    const le = fromBin(r.legal_entity_id);
    await this.c.must(ctx, le, 'approve');
    if (r.state !== 'draft') throw conflict('invalid-state', 'Only a draft decree is issued');
    if (r.created_by && fromBin(r.created_by) === me) throw denied('Whoever wrote a decree does not issue it');
    if (String(r.person_ref) === me) throw denied('Nobody issues their own decree');
    const from = day(r.valid_from)!;
    if ((await this.paidPeriods(db, le)).some((p) => p.to >= from)) throw conflict('month-paid', 'A month from this day on is already approved: the decree would change it');
    const rules = await this.c.rules(db);
    const t = json<DecreeView['terms']>(r.terms)!;
    const issues = checkDecree(rules.book, { ...t, validFrom: from, validTo: day(r.valid_to) });
    if (issues.length) throw new ProblemException(400, 'decree-floor', 'The decree is below the legal floor', {}, issues.map((i) => ({ path: i, message: i })));
    const later = await db.selectFrom('hr_pay_decrees').select('decree_no').where('employee_id', '=', r.employee_id).where('state', '=', 'issued').where('valid_from', '>=', from).executeTakeFirst();
    if (later) throw conflict('decree-later', 'A decree from this day or later is already issued: cancel it first or date this one after it');
    await db.transaction().execute(async (trx) => {
      const n = await trx.updateTable('hr_pay_decrees').set((eb) => ({ state: 'issued', issued_by: toBin(me), issued_at: now(), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).where('state', '=', 'draft').executeTakeFirst();
      if (Number(n.numUpdatedRows) !== 1) throw conflict('invalid-state', 'Only a draft decree is issued');
      await this.audit.record(trx, ctx, { action: 'hr.payroll.decree-issued', objectModule: 'hr', objectType: 'pay-decree', objectId: id, changes: { employee: fromBin(r.employee_id), no: Number(r.decree_no), validFrom: from } });
    });
  }

  async cancel(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const r = await db.selectFrom('hr_pay_decrees').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    const le = fromBin(r.legal_entity_id);
    const can = await this.c.can(ctx, le);
    if (r.state === 'draft' ? !(can.prepare || can.approve) : !can.approve) throw denied('Needs hr.payroll.approve');
    if (r.state !== 'draft' && r.state !== 'issued') throw conflict('invalid-state', 'This decree is not open');
    if (r.state === 'issued' && (await this.paidPeriods(db, le)).some((p) => p.to >= day(r.valid_from)!)) throw conflict('month-paid', 'An approved run used this decree: it is kept');
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('hr_pay_decrees').set((eb) => ({ state: 'cancelled', note: `${r.note ? `${r.note} · ` : ''}✗ ${reason}`.slice(0, 500), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'hr.payroll.decree-cancelled', objectModule: 'hr', objectType: 'pay-decree', objectId: id, changes: { reason } });
    });
  }

  /* the Iranian employers of the company, each with the payroll rights the person holds on it, and whether the rules
     pack is in the library (the payroll pages open on them) */
  async entities(ctx: RequestContext) {
    const db = this.c.db(ctx);
    const all = (await this.c.entities(db)).filter((e) => e.country === 'IR');
    const items = [];
    for (const e of all) { const can = await this.c.can(ctx, e.id); if (can.view || can.prepare || can.approve) items.push({ ...e, can }); }
    let rules: { versionNo: number; validity: string } | null = null;
    try { const r = await this.c.rules(db); rules = { versionNo: r.versionNo, validity: r.validity }; } catch { rules = null; }
    return { items, rules, hasOther: (await this.c.entities(db)).some((e) => e.country !== 'IR') };
  }

  /* ---------------------------------------------------------------- rules and elements (P-02, P-03) */
  /* the rules of the library with the company's own values; the floor of a decree being typed (UP-04) */
  async rulesView(ctx: RequestContext) {
    const db = this.c.db(ctx);
    const can = await this.c.can(ctx, null);
    const r = await this.c.rules(db);
    return { key: 'legal.ir-payroll', versionNo: r.versionNo, validity: r.validity, hash: r.hash, rules: r.pack.rules, elements: r.elements, overrides: r.overrides, canRules: can.rules, settings: await this.c.settings(db) };
  }

  async checkDraft(ctx: RequestContext, b: Pick<DecreeBody, 'validFrom' | 'validTo' | 'dailyWage' | 'seniorityDaily' | 'housing' | 'food' | 'marriage' | 'married' | 'children'>): Promise<{ issues: string[]; minimum: string | null }> {
    const db = this.c.db(ctx);
    const r = await this.c.rules(db);
    try { return { issues: checkDecree(r.book, { ...b, validTo: b.validTo ?? null }), minimum: r.book.value('ir.min-daily-wage', b.validFrom).v.toFixed(0) }; }
    catch { return { issues: ['dates'], minimum: null }; }
  }

  /* F-075 (legacy brk.js): the decree worked out from an agreed monthly net, by the run's own engine; the result is only a
     proposal: saved as a draft decree, it is issued by a second person like any other (the approval of the structure) */
  async solve(ctx: RequestContext, b: Omit<DecreeBody, 'employeeId' | 'contractType' | 'validTo' | 'dailyWage' | 'insuranceNo' | 'nationalId' | 'workshopCode' | 'contractRef' | 'note'> & { dailyWage?: string | null; agreedNet: string; residual: 'wage' | 'item'; itemCode?: string | null }) {
    await this.c.must(ctx, b.legalEntityId, 'prepare');
    const db = this.c.db(ctx);
    await this.c.iranianEntity(db, b.legalEntityId);
    const r = await this.c.rules(db);
    const base = { dailyWage: b.dailyWage ?? null, seniorityDaily: b.seniorityDaily, housing: b.housing, food: b.food, marriage: b.marriage, married: b.married, children: b.children, hardWork: b.hardWork, shift: b.shift, taxReduction: b.taxReduction, items: b.items };
    try { return solveDecreeFromNet(r.book, r.elements, { agreedNet: b.agreedNet, validFrom: b.validFrom, residual: b.residual, itemCode: b.itemCode ?? null, base }); }
    catch (e) { if ((e as Error).name === 'RuleMissing' || /rule .* missing/.test((e as Error).message)) throw conflict('no-rules', 'No payroll rule holds on that day'); throw e; }
  }

  /* F-077: the company's payroll settings (hr.payroll.rules); every change is audited */
  async saveSettings(ctx: RequestContext, b: { penaltyDeduct: boolean }): Promise<void> {
    await this.c.must(ctx, null, 'rules');
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    await db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('hr_pay_settings').select('id').where('setting_key', '=', 'penalty-deduct').executeTakeFirst();
      if (cur) await trx.updateTable('hr_pay_settings').set((eb) => ({ value: JSON.stringify(b.penaltyDeduct), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('hr_pay_settings').values({ id: toBin(uuidv7()), setting_key: 'penalty-deduct', value: JSON.stringify(b.penaltyDeduct), created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.payroll.settings-saved', objectModule: 'hr', objectType: 'pay-settings', objectId: uuidv7(), changes: b });
    });
  }

  async setOverride(ctx: RequestContext, b: { key: string; value: string; validFrom: string; reason: string }): Promise<void> {
    await this.c.must(ctx, null, 'rules');
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const r = await this.c.rules(db);
    const rule = r.pack.rules.find((x) => x.key === b.key);
    if (!rule) throw invalid('key', 'unknown', 'Unknown rule');
    if (!rule.overridable) throw conflict('not-overridable', 'This rule is the law\'s own number: it is not changed by a company');
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hr_pay_rule_overrides').where('rule_key', '=', b.key).where('valid_from', '=', b.validFrom).execute();
      await trx.insertInto('hr_pay_rule_overrides').values({ id: toBin(uuidv7()), rule_key: b.key, value: b.value, valid_from: b.validFrom, reason: b.reason, created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.payroll.rule-overridden', objectModule: 'hr', objectType: 'pay-rule', objectId: uuidv7(), changes: b });
    });
  }

  async saveElement(ctx: RequestContext, b: { code: string; label: PayL3; kind: 'earning' | 'deduction'; insurable: boolean; taxable: boolean; role: string; active: boolean }): Promise<void> {
    await this.c.must(ctx, null, 'rules');
    const db = this.c.db(ctx); const me = this.c.me(ctx);
    const r = await this.c.rules(db);
    if (r.pack.elements.some((e) => e.code === b.code)) throw conflict('statutory-element', 'A statutory element is defined by the rules pack');
    await db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('hr_pay_elements').select('id').where('code', '=', b.code).executeTakeFirst();
      const v = { label: JSON.stringify(b.label), kind: b.kind, insurable: b.insurable, taxable: b.taxable, role: b.role, active: b.active, updated_by: toBin(me) };
      if (cur) await trx.updateTable('hr_pay_elements').set((eb) => ({ ...v, version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('hr_pay_elements').values({ id: toBin(uuidv7()), code: b.code, ...v, created_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.payroll.element-saved', objectModule: 'hr', objectType: 'pay-element', objectId: uuidv7(), changes: b });
    });
  }
}
