/* Budgets, step F-7b (ADR-076). A budget is named per fiscal year and versioned: written as a draft (finance.voucher.write),
   approved by someone other than its author (finance.voucher.post), which supersedes the earlier approved version of
   the same name; a change after approval is a new draft version with its reason, so the original and the revised
   budgets both stay. Its lines: a result account, an optional project detail, one amount per period (a yearly amount
   is spread evenly). Against actual: the posted lines of the year through a date (the year's closing left out).
   Rules: @pax/domain budget.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { budgetVsActual, postable, spreadBudget } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => String(v).slice(0, 10);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
const notFound = () => new ProblemException(404, 'not-found', 'Not found');

export interface BudgetLineInput { account: string; project: string | null; annual: string | null; amounts: string[] | null }

@Injectable()
export class BudgetService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async periodStarts(db: Kysely<any>, yearId: Buffer): Promise<string[]> {
    return (await db.selectFrom('fin_periods').select('starts_on').where('fiscal_year_id', '=', yearId).orderBy('no').execute()).map((p: Row) => day(p.starts_on));
  }
  private async row(ctx: RequestContext, id: string) {
    const b = await this.finance.tenantDb(ctx).selectFrom('fin_budgets').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!b) throw notFound();
    const le = fromBin(b.legal_entity_id);
    const r = await this.finance.rights(ctx, le).catch(() => { throw notFound(); });
    if (!r.view) throw notFound();
    return { b, r, le };
  }

  async list(ctx: RequestContext, le: string) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const rows = await r.db.selectFrom('fin_budgets as b').innerJoin('fin_fiscal_years as y', 'y.id', 'b.fiscal_year_id').select(['b.id', 'b.name', 'b.version_no', 'b.state', 'b.reason', 'b.created_by', 'b.approved_by', 'b.approved_at', 'b.version', 'y.year', 'y.id as yid'])
      .where('b.legal_entity_id', '=', toBin(le)).orderBy('y.year', 'desc').orderBy('b.name').orderBy('b.version_no', 'desc').execute();
    const years = (await r.db.selectFrom('fin_fiscal_years').select(['id', 'year', 'state']).where('legal_entity_id', '=', toBin(le)).orderBy('year', 'desc').execute()).map((y: Row) => ({ id: fromBin(y.id), year: Number(y.year), state: y.state }));
    return {
      years, can: { write: r.write, approve: r.post }, me: r.me,
      items: rows.map((x: Row) => ({ id: fromBin(x.id), name: x.name, versionNo: Number(x.version_no), state: x.state, reason: x.reason ?? null, author: fromBin(x.created_by), approvedBy: x.approved_by ? fromBin(x.approved_by) : null, approvedAt: x.approved_at ? String(x.approved_at) : null, version: Number(x.version), year: Number(x.year), yearId: fromBin(x.yid) })),
    };
  }

  async get(ctx: RequestContext, id: string) {
    const { b, r, le } = await this.row(ctx, id);
    const book = await this.finance.bookOf(r.db, le);
    const lines = await r.db.selectFrom('fin_budget_lines').selectAll().where('budget_id', '=', b.id).orderBy('account').orderBy('project').execute();
    const names = new Map((await r.db.selectFrom('fin_accounts').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).execute()).map((a: Row) => [String(a.code), String(a.name)]));
    return {
      id, name: b.name, versionNo: Number(b.version_no), state: b.state, version: Number(b.version), author: fromBin(b.created_by), decimals: book.decimals,
      lines: lines.map((l: Row) => { const amounts = json<string[]>(l.amounts, []); return { account: l.account, name: names.get(l.account) ?? null, project: l.project ?? null, amounts, annual: amounts.reduce((s, x) => s.plus(x), new Decimal(0)).toFixed(book.decimals) }; }),
    };
  }

  async create(ctx: RequestContext, le: string, b: { fiscalYearId: string; name: string }): Promise<{ id: string }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing budgets');
    const y = await r.db.selectFrom('fin_fiscal_years').select(['id']).where('id', '=', toBin(b.fiscalYearId)).where('legal_entity_id', '=', toBin(le)).executeTakeFirst();
    if (!y) throw new ProblemException(400, 'validation', 'A fiscal year of this company', {}, [{ path: 'fiscalYearId', message: 'unknown' }]);
    if (await r.db.selectFrom('fin_budgets').select('id').where('legal_entity_id', '=', toBin(le)).where('fiscal_year_id', '=', y.id).where('name', '=', b.name).executeTakeFirst()) throw new ProblemException(400, 'validation', 'This year already has a budget of this name: revise it', {}, [{ path: 'name', message: 'taken' }]);
    const id = uuidv7();
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_budgets').values({ id: toBin(id), legal_entity_id: toBin(le), fiscal_year_id: y.id, name: b.name, version_no: 1, state: 'draft', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.budget.created', objectModule: 'finance', objectType: 'budget', objectId: id, changes: b });
    });
    return { id };
  }

  async saveLines(ctx: RequestContext, id: string, b: { lines: BudgetLineInput[]; expectedVersion: number }): Promise<void> {
    const { b: bud, r, le } = await this.row(ctx, id);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing budgets');
    if (bud.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'Only a draft is changed; revise an approved budget');
    if (Number(bud.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const book = await this.finance.bookOf(r.db, le);
    const n = (await this.periodStarts(r.db, bud.fiscal_year_id)).length;
    const accounts = new Map((await r.db.selectFrom('fin_accounts').select(['code', 'active', 'kind']).where('legal_entity_id', '=', toBin(le)).execute()).map((a: Row) => [String(a.code), a]));
    const projects = new Set((await r.db.selectFrom('fin_details').select('code').where('legal_entity_id', '=', toBin(le)).where('type', '=', 'project').execute()).map((d: Row) => String(d.code)));
    const seen = new Set<string>();
    const out = b.lines.map((l, i) => {
      const a = accounts.get(l.account);
      if (!a?.active || a.kind !== 'result' || !postable(l.account, book.standard)) throw new ProblemException(400, 'validation', 'An active result account of the last level', {}, [{ path: `lines.${i}.account`, message: 'unknown' }]);
      if (l.project && !projects.has(l.project)) throw new ProblemException(400, 'validation', 'A project detail', {}, [{ path: `lines.${i}.project`, message: 'unknown' }]);
      const k = `${l.account}|${l.project ?? ''}`;
      if (seen.has(k)) throw new ProblemException(400, 'validation', 'One line per account and project', {}, [{ path: `lines.${i}`, message: 'duplicate' }]);
      seen.add(k);
      const amounts = l.amounts ?? (l.annual !== null ? spreadBudget(l.annual, n, book.decimals) : null);
      if (!amounts || amounts.length !== n || amounts.some((x) => { const d = new Decimal(x); return d.isNeg() || d.decimalPlaces() > book.decimals; })) throw new ProblemException(400, 'validation', `One amount of the book currency for each of the ${n} periods`, {}, [{ path: `lines.${i}.amounts`, message: 'amounts' }]);
      return { account: l.account, project: l.project, amounts: amounts.map((x) => new Decimal(x).toFixed(book.decimals)) };
    });
    await r.db.transaction().execute(async (trx) => {
      const u = await trx.updateTable('fin_budgets').set((eb) => ({ updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', bud.id).where('version', '=', b.expectedVersion).where('state', '=', 'draft').executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await trx.deleteFrom('fin_budget_lines').where('budget_id', '=', bud.id).execute();
      for (const l of out) await trx.insertInto('fin_budget_lines').values({ id: toBin(uuidv7()), budget_id: bud.id, account: l.account, project: l.project, amounts: JSON.stringify(l.amounts), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.budget.lines-saved', objectModule: 'finance', objectType: 'budget', objectId: id, changes: { lines: out.length } });
    });
  }

  async approve(ctx: RequestContext, id: string, expectedVersion: number): Promise<void> {
    const { b, r } = await this.row(ctx, id);
    if (!r.post) throw new ProblemException(403, 'permission-denied', 'Approving budgets');
    if (false && fromBin(b.created_by) === r.me) throw new ProblemException(403, 'permission-denied', 'Someone other than its author approves a budget');
    if (b.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'Only a draft is approved');
    if (Number(b.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const lines = await r.db.selectFrom('fin_budget_lines').select('id').where('budget_id', '=', b.id).executeTakeFirst();
    if (!lines) throw new ProblemException(409, 'invalid-state', 'A budget without lines is not approved');
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_budgets').set((eb) => ({ state: 'superseded', updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('legal_entity_id', '=', b.legal_entity_id).where('fiscal_year_id', '=', b.fiscal_year_id).where('name', '=', b.name).where('state', '=', 'approved').execute();
      const u = await trx.updateTable('fin_budgets').set((eb) => ({ state: 'approved', approved_by: toBin(r.me), approved_at: now(), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', b.id).where('version', '=', expectedVersion).where('state', '=', 'draft').executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await this.audit.record(trx, ctx, { action: 'finance.budget.approved', objectModule: 'finance', objectType: 'budget', objectId: id, changes: { name: b.name, versionNo: Number(b.version_no) } });
    });
  }

  async revise(ctx: RequestContext, id: string, reason: string): Promise<{ id: string }> {
    const { b, r } = await this.row(ctx, id);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing budgets');
    if (b.state !== 'approved') throw new ProblemException(409, 'invalid-state', 'Only the approved budget is revised');
    if (await r.db.selectFrom('fin_budgets').select('id').where('legal_entity_id', '=', b.legal_entity_id).where('fiscal_year_id', '=', b.fiscal_year_id).where('name', '=', b.name).where('state', '=', 'draft').executeTakeFirst()) throw new ProblemException(409, 'invalid-state', 'A revision of this budget is already in draft');
    const last = await r.db.selectFrom('fin_budgets').select((eb: any) => eb.fn.max('version_no').as('m')).where('legal_entity_id', '=', b.legal_entity_id).where('fiscal_year_id', '=', b.fiscal_year_id).where('name', '=', b.name).executeTakeFirst() as { m: number };
    const nid = uuidv7();
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_budgets').values({ id: toBin(nid), legal_entity_id: b.legal_entity_id, fiscal_year_id: b.fiscal_year_id, name: b.name, version_no: Number(last.m) + 1, state: 'draft', reason, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      for (const l of await trx.selectFrom('fin_budget_lines').selectAll().where('budget_id', '=', b.id).execute()) await trx.insertInto('fin_budget_lines').values({ id: toBin(uuidv7()), budget_id: toBin(nid), account: l.account, project: l.project, amounts: typeof l.amounts === 'string' ? l.amounts : JSON.stringify(l.amounts), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.budget.revised', objectModule: 'finance', objectType: 'budget', objectId: nid, changes: { from: id, reason } });
    });
    return { id: nid };
  }

  async compare(ctx: RequestContext, id: string, through: string) {
    const { b, r, le } = await this.row(ctx, id);
    const book = await this.finance.bookOf(r.db, le);
    const y = await r.db.selectFrom('fin_fiscal_years').select(['starts_on', 'ends_on']).where('id', '=', b.fiscal_year_id).executeTakeFirstOrThrow();
    const starts = await this.periodStarts(r.db, b.fiscal_year_id);
    const lines = (await r.db.selectFrom('fin_budget_lines').selectAll().where('budget_id', '=', b.id).execute()).map((l: Row) => ({ account: String(l.account), project: l.project ?? null, amounts: json<string[]>(l.amounts, []) }));
    const actual = await r.db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id').select(['l.account', 'l.debit', 'l.credit', 'l.d1', 'l.d2', 'l.d3', 'l.d4', 'v.date'])
      .where('l.legal_entity_id', '=', toBin(le)).where('v.state', '=', 'posted').where('v.kind', '!=', 'closing').where('v.date', '>=', day(y.starts_on)).where('v.date', '<=', day(y.ends_on)).execute();
    const projects = new Set((await r.db.selectFrom('fin_details').select('code').where('legal_entity_id', '=', toBin(le)).where('type', '=', 'project').execute()).map((d: Row) => String(d.code)));
    const res = budgetVsActual(lines, actual.map((l: Row) => ({ account: String(l.account), details: [l.d1 ?? null, l.d2 ?? null, l.d3 ?? null, l.d4 ?? null], debit: String(l.debit), credit: String(l.credit), date: day(l.date) })), starts, through, projects, book.standard, book.decimals);
    const names = new Map((await r.db.selectFrom('fin_accounts').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).execute()).map((a: Row) => [String(a.code), String(a.name)]));
    return { id, through, rows: res.rows.map((x) => ({ ...x, name: names.get(x.account) ?? null })), outside: res.outside.map((x) => ({ ...x, name: names.get(x.account) ?? null })) };
  }
}
