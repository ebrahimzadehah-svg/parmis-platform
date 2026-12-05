/* The draft of the Iranian performance declaration (Article 110), step F-7d (ADR-077; IR_TAX_RETURN_DESIGN.md). For a
   fiscal year, from the posted vouchers (the year's own closing left out): the bank accounts with their opening,
   movements and closing; Table 10 per project (income recognised, advances received at the end of the year); Tables
   12, 14 and 16 through the statutory engine and the company's mapping. Warnings: accounts no line takes, an
   unbalanced balance sheet, a result that differs from the books. The accountant adjusts a figure with its reason
   (finance.voucher.write); the chief accountant, who made no adjustment, makes the draft final (finance.voucher.post),
   which keeps a snapshot; reopening needs a reason. The mapping is the chart manager's (finance.chart.manage). PAX never
   sends the declaration: the company files it on the tax administration's site. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { IR_RETURN_FORM, IR_RETURN_TABLES, IR_T10_ADVANCES, computeTable, kindOf, natureOf, statutoryApplies, type AccountBalance } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
type Adjustment = { value: string; reason: string; by: string; at: string };
const day = (v: unknown) => String(v).slice(0, 10);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');

@Injectable()
export class TaxReturnService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /* FIN-LOC-01 (ADR-079): the Iranian declaration exists only for an Iranian legal entity with Iranian books; another
     country's entity, or books that do not match their entity's country, are refused, not shown a notice */
  private async applicable(r: { db: Kysely<any>; entity: { country: string } }, le: string) {
    const book = await this.finance.bookOf(r.db, le);
    if (!statutoryApplies(r.entity.country, book.standard, 'ir-tax-return')) throw new ProblemException(409, 'not-applicable', 'The Iranian declaration applies only to an Iranian legal entity with Iranian books');
  }
  private async year(db: Kysely<any>, le: string, yearId: string) {
    const y = await db.selectFrom('fin_fiscal_years').selectAll().where('id', '=', toBin(yearId)).where('legal_entity_id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    if (!y) throw new ProblemException(404, 'not-found', 'Not found');
    return y;
  }
  private async draftRow(db: Kysely<any>, le: string, y: Row) {
    return await db.selectFrom('fin_tax_returns').selectAll().where('legal_entity_id', '=', toBin(le)).where('fiscal_year_id', '=', y.id).where('form', '=', IR_RETURN_FORM).executeTakeFirst() as Row | undefined;
  }
  /* the posted lines of the books through the year's end: before the year (opening) and in it, its closing left out */
  private async lines(db: Kysely<any>, le: string, y: Row) {
    const start = day(y.starts_on); const end = day(y.ends_on);
    const rows = await db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id').select(['l.account', 'l.debit', 'l.credit', 'l.d1', 'l.d2', 'l.d3', 'l.d4', 'v.date', 'v.kind'])
      .where('l.legal_entity_id', '=', toBin(le)).where('v.state', '=', 'posted').where('v.date', '<=', end).execute();
    return rows.filter((x: Row) => !(x.kind === 'closing' && day(x.date) >= start)).map((x: Row) => ({ account: String(x.account), details: [x.d1 ?? null, x.d2 ?? null, x.d3 ?? null, x.d4 ?? null], net: new Decimal(x.debit).minus(x.credit), debit: new Decimal(x.debit), credit: new Decimal(x.credit), before: day(x.date) < start }));
  }

  /* the declaration as it stands: computed from the books (a draft) or the snapshot (final) */
  async view(ctx: RequestContext, le: string, yearId: string) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    await this.applicable(r, le);
    const y = await this.year(r.db, le, yearId);
    const row = await this.draftRow(r.db, le, y);
    if (row?.state === 'final' && row.snapshot) return { ...json<Record<string, unknown>>(row.snapshot, {}), state: 'final', finalizedBy: fromBin(row.finalized_by), finalizedAt: String(row.finalized_at), version: Number(row.version), can: { write: false, finalize: false, reopen: r.post, mapping: false } };
    return { ...(await this.compute(r.db, le, y, json<Record<string, Adjustment>>(row?.adjustments, {}))), state: 'draft', version: row ? Number(row.version) : 0, can: { write: r.write, finalize: r.post, reopen: false, mapping: r.chart } };
  }

  private async compute(db: Kysely<any>, le: string, y: Row, adjustments: Record<string, Adjustment>) {
    const book = await this.finance.bookOf(db, le);
    const lines = await this.lines(db, le, y);
    const per = new Map<string, { opening: Decimal; movement: Decimal }>();
    for (const l of lines) {
      const cur = per.get(l.account) ?? { opening: new Decimal(0), movement: new Decimal(0) };
      if (l.before) cur.opening = cur.opening.plus(l.net); else cur.movement = cur.movement.plus(l.net);
      per.set(l.account, cur);
    }
    const balances: AccountBalance[] = [...per.entries()].filter(([a]) => kindOf(a, book.standard) !== 'memo').sort(([a], [b]) => a.localeCompare(b)).map(([account, v]) => ({ account, opening: v.opening.toString(), movement: v.movement.toString(), closing: v.opening.plus(v.movement).toString() }));
    const mapping = new Map((await db.selectFrom('fin_report_mappings').select(['line_key', 'prefixes']).where('legal_entity_id', '=', toBin(le)).where('form', '=', IR_RETURN_FORM).execute()).map((m: Row) => [String(m.line_key), json<string[]>(m.prefixes, [])]));
    const names = new Map((await db.selectFrom('fin_accounts').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).execute()).map((a: Row) => [String(a.code), String(a.name)]));
    const refs: Record<string, Record<string, string>> = {};
    const tables = IR_RETURN_TABLES.map((t) => {
      const prefixes: Record<string, string[]> = {}; const adj: Record<string, Record<string, string>> = {};
      for (const l of t.lines) {
        const m = mapping.get(`${t.key}.${l.key}`); if (m) prefixes[l.key] = m;
        for (const ms of t.measures) { const a = adjustments[`${t.key}.${l.key}.${ms}`]; if (a) adj[l.key] = { ...(adj[l.key] ?? {}), [ms]: a.value }; }
      }
      const res = computeTable(t, balances, book.decimals, { prefixes, adjustments: adj, refs });
      for (const l of res.lines) refs[`${t.key}.${l.key}`] = l.values;
      return { key: t.key, title: t.title, measures: t.measures, lines: res.lines.map((l) => ({ ...l, prefixes: prefixes[l.key] ?? t.lines.find((x) => x.key === l.key)?.prefixes ?? null, mapped: !!prefixes[l.key] })), uncovered: res.uncovered.map((b) => ({ ...b, name: names.get(b.account) ?? null })) };
    });
    /* bank accounts: the bank's ledger account with its detail */
    const banks = await db.selectFrom('fin_treasury_accounts').select(['code', 'name', 'ledger_account', 'bank_name', 'iban']).where('legal_entity_id', '=', toBin(le)).where('kind', '=', 'bank').orderBy('code').execute();
    const f = (x: Decimal) => x.toFixed(book.decimals);
    const bankRows = banks.map((b: Row) => {
      let opening = new Decimal(0); let debit = new Decimal(0); let credit = new Decimal(0);
      for (const l of lines) if (l.account === b.ledger_account && l.details.includes(b.code)) { if (l.before) opening = opening.plus(l.net); else { debit = debit.plus(l.debit); credit = credit.plus(l.credit); } }
      return { code: b.code, name: b.name, bank: b.bank_name ?? null, iban: b.iban ?? null, opening: f(opening), debit: f(debit), credit: f(credit), closing: f(opening.plus(debit).minus(credit)) };
    });
    /* Table 10: per project, the income recognised in the year and the advances held at its end */
    const projects = await db.selectFrom('fin_details').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).where('type', '=', 'project').orderBy('code').execute();
    const t10 = projects.map((p: Row) => {
      let income = new Decimal(0); let advances = new Decimal(0);
      for (const l of lines) {
        if (!l.details.includes(p.code)) continue;
        if (!l.before && kindOf(l.account, book.standard) === 'result' && natureOf(l.account, book.standard) === 'credit') income = income.minus(l.net);
        if (l.account.startsWith(IR_T10_ADVANCES)) advances = advances.minus(l.net);
      }
      return { project: String(p.code), name: String(p.name), income: f(income), advances: f(advances) };
    }).filter((x) => !new Decimal(x.income).isZero() || !new Decimal(x.advances).isZero());
    /* warnings: the books' result against the declaration's; the balance sheet; accounts no line takes */
    const booksResult = balances.filter((b) => kindOf(b.account, book.standard) === 'result').reduce((s, b) => s.minus(b.movement), new Decimal(0));
    const t14 = tables.find((t) => t.key === 't14')!; const t16 = tables.find((t) => t.key === 't16')!;
    const val = (t: typeof t14, k: string, m: string) => t.lines.find((l) => l.key === k)?.computed[m] ?? '0';
    const warnings: { code: string; detail: string }[] = [];
    if (!new Decimal(val(t14, 'pre-tax', 'movement')).eq(booksResult)) warnings.push({ code: 'result-differs', detail: `${val(t14, 'pre-tax', 'movement')} / ${f(booksResult)}` });
    for (const m of ['opening', 'closing']) if (!new Decimal(val(t16, 'total-assets', m)).eq(val(t16, 'total-equity-liabilities', m))) warnings.push({ code: 'balance-sheet-unbalanced', detail: m });
    for (const t of tables) for (const u of t.uncovered) warnings.push({ code: 'uncovered', detail: `${t.key}:${u.account}` });
    /* the retained earnings at the end: Table 15 against the balance sheet (a tax not booked, a dividend not recorded) */
    const t15end = refs['t15.closing']?.movement; const t16end = refs['t16.retained']?.closing;
    if (t15end !== undefined && t16end !== undefined && !new Decimal(t15end).eq(t16end)) warnings.push({ code: 'retained-differs', detail: `${t15end} / ${t16end}` });
    return {
      form: IR_RETURN_FORM, year: Number(y.year), startsOn: day(y.starts_on), endsOn: day(y.ends_on), book: { currency: book.currency, decimals: book.decimals },
      banks: bankRows, t10, tables, booksResult: f(booksResult), warnings,
      adjustments: Object.entries(adjustments).map(([key, a]) => ({ key, ...a })),
    };
  }

  async adjust(ctx: RequestContext, le: string, yearId: string, b: { table: string; line: string; measure: string; value: string | null; reason: string; expectedVersion: number }): Promise<void> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Adjusting the declaration');
    await this.applicable(r, le);
    const y = await this.year(r.db, le, yearId);
    const t = IR_RETURN_TABLES.find((x) => x.key === b.table);
    const l = t?.lines.find((x) => x.key === b.line);
    if (!t || !l || (l.kind !== 'sum' && l.kind !== 'manual') || !t.measures.includes(b.measure as never)) throw new ProblemException(400, 'validation', 'A line of the form that takes a figure', {}, [{ path: 'line', message: 'unknown' }]);
    const book = await this.finance.bookOf(r.db, le);
    if (b.value !== null && l.unit === 'percent' && (new Decimal(b.value).lt(0) || new Decimal(b.value).gt(100) || new Decimal(b.value).decimalPlaces() > 4)) throw new ProblemException(400, 'validation', 'A rate between 0 and 100', {}, [{ path: 'value', message: 'rate' }]);
    if (b.value !== null && l.unit !== 'percent' && new Decimal(b.value).decimalPlaces() > book.decimals) throw new ProblemException(400, 'validation', 'An amount in the book currency', {}, [{ path: 'value', message: 'amount' }]);
    const row = await this.draftRow(r.db, le, y);
    if (row?.state === 'final') throw new ProblemException(409, 'invalid-state', 'The declaration is final: reopen it first');
    if ((row ? Number(row.version) : 0) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const adj = json<Record<string, Adjustment>>(row?.adjustments, {});
    const key = `${b.table}.${b.line}.${b.measure}`;
    if (b.value === null) delete adj[key]; else adj[key] = { value: l.unit === 'percent' ? new Decimal(b.value).toString() : new Decimal(b.value).toFixed(book.decimals), reason: b.reason, by: r.me, at: now() };
    await r.db.transaction().execute(async (trx) => {
      if (row) {
        const u = await trx.updateTable('fin_tax_returns').set((eb) => ({ adjustments: JSON.stringify(adj), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', row.id).where('version', '=', b.expectedVersion).executeTakeFirst();
        if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      } else await trx.insertInto('fin_tax_returns').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), fiscal_year_id: y.id, form: IR_RETURN_FORM, state: 'draft', adjustments: JSON.stringify(adj), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.tax-return.adjusted', objectModule: 'finance', objectType: 'tax-return', objectId: yearId, changes: { key, value: b.value, reason: b.reason } });
    });
  }

  async setMapping(ctx: RequestContext, le: string, b: { table: string; line: string; prefixes: string[] | null }): Promise<void> {
    const r = await this.finance.rights(ctx, le);
    if (!r.chart) throw new ProblemException(403, 'permission-denied', 'The chart and its mappings');
    await this.applicable(r, le);
    const l = IR_RETURN_TABLES.find((x) => x.key === b.table)?.lines.find((x) => x.key === b.line);
    if (!l || l.kind !== 'sum') throw new ProblemException(400, 'validation', 'A line of the form that sums accounts', {}, [{ path: 'line', message: 'unknown' }]);
    const key = `${b.table}.${b.line}`;
    await r.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('fin_report_mappings').where('legal_entity_id', '=', toBin(le)).where('form', '=', IR_RETURN_FORM).where('line_key', '=', key).execute();
      if (b.prefixes) await trx.insertInto('fin_report_mappings').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), form: IR_RETURN_FORM, line_key: key, prefixes: JSON.stringify(b.prefixes), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.report-mapping.saved', objectModule: 'finance', objectType: 'report-mapping', objectId: le, changes: { form: IR_RETURN_FORM, key, prefixes: b.prefixes, default: l.prefixes ?? [] } });
    });
  }

  async finalize(ctx: RequestContext, le: string, yearId: string, expectedVersion: number): Promise<void> {
    const r = await this.finance.rights(ctx, le);
    if (!r.post) throw new ProblemException(403, 'permission-denied', 'Making the declaration final');
    await this.applicable(r, le);
    const y = await this.year(r.db, le, yearId);
    const row = await this.draftRow(r.db, le, y);
    if (row?.state === 'final') throw new ProblemException(409, 'invalid-state', 'The declaration is final already');
    if ((row ? Number(row.version) : 0) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const adjustments = json<Record<string, Adjustment>>(row?.adjustments, {});
    if (Object.values(adjustments).some((a) => a.by === r.me)) throw new ProblemException(403, 'permission-denied', 'Someone who made no adjustment makes the declaration final');
    const snapshot = await this.compute(r.db, le, y, adjustments);
    await r.db.transaction().execute(async (trx) => {
      if (row) {
        const u = await trx.updateTable('fin_tax_returns').set((eb) => ({ state: 'final', snapshot: JSON.stringify(snapshot), finalized_by: toBin(r.me), finalized_at: now(), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', row.id).where('version', '=', expectedVersion).executeTakeFirst();
        if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      } else await trx.insertInto('fin_tax_returns').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), fiscal_year_id: y.id, form: IR_RETURN_FORM, state: 'final', adjustments: JSON.stringify({}), snapshot: JSON.stringify(snapshot), finalized_by: toBin(r.me), finalized_at: now(), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.tax-return.finalized', objectModule: 'finance', objectType: 'tax-return', objectId: yearId, changes: { year: Number(y.year), warnings: snapshot.warnings.length } });
    });
  }

  async reopen(ctx: RequestContext, le: string, yearId: string, reason: string, expectedVersion: number): Promise<void> {
    const r = await this.finance.rights(ctx, le);
    if (!r.post) throw new ProblemException(403, 'permission-denied', 'Reopening the declaration');
    await this.applicable(r, le);
    const y = await this.year(r.db, le, yearId);
    const row = await this.draftRow(r.db, le, y);
    if (row?.state !== 'final') throw new ProblemException(409, 'invalid-state', 'The declaration is not final');
    if (Number(row.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_tax_returns').set((eb) => ({ state: 'draft', snapshot: null, finalized_by: null, finalized_at: null, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', row.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.tax-return.reopened', objectModule: 'finance', objectType: 'tax-return', objectId: yearId, changes: { reason } });
    });
  }
}
