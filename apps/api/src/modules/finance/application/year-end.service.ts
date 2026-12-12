/* Closing a fiscal year and opening the next, step F-6a (ADR-071). Three acts, each with finance.period.manage:
   prepare (every period closed, nothing waiting to be posted: the system writes the result voucher and the closing
   voucher on the year's last day and the opening voucher on the next year's first day, opening that year when missing),
   withdraw (before any of them is posted: they become void), and close (the closing vouchers posted and every balance
   through the year's end at zero: the year is closed for good). In between, the vouchers are checked and posted as any
   other; nothing new can enter the year, its periods being closed and not reopened while the closing is prepared.
   Rules: @pax/domain year-end.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin } from '@pax/db';
import { keyedBalances, yearEndPlan, type YearEndPlan } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => String(v).slice(0, 10);
const texts = (standard: 'ir' | 'fr', y: number) => standard === 'ir'
  ? { result: `بستن حساب‌های موقت سال ${y}`, closing: `سند اختتامیه‌ی سال ${y}`, opening: `سند افتتاحیه‌ی سال ${y + 1}` }
  : { result: `Détermination du résultat ${y}`, closing: `Clôture des comptes ${y}`, opening: `À-nouveaux ${y + 1}` };

@Injectable()
export class YearEndService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async year(db: Kysely<any>, le: string, yearId: string) {
    const y = await db.selectFrom('fin_fiscal_years').selectAll().where('id', '=', toBin(yearId)).where('legal_entity_id', '=', toBin(le)).executeTakeFirst();
    if (!y) throw new ProblemException(404, 'not-found', 'Not found');
    return y as Row;
  }
  /* the year-end vouchers of a year that are not void: the closing ones (in the year) and the opening one (next year) */
  private async vouchersOf(db: Kysely<any>, le: string, yearId: string) {
    const rows = await db.selectFrom('fin_vouchers').select(['id', 'kind', 'state', 'date', 'number', 'draft_no', 'total', 'source_key']).where('legal_entity_id', '=', toBin(le)).where('source_type', '=', 'year-end').where('source_key', 'like', `${yearId}:%`).where('state', '!=', 'void').orderBy('date').orderBy('draft_no').execute();
    return rows.map((v: Row) => ({ id: fromBin(v.id), kind: v.kind as 'closing' | 'opening', part: String(v.source_key).split(':')[1] as 'result' | 'closing' | 'opening', state: v.state as string, date: day(v.date), number: v.number === null ? null : Number(v.number), total: String(v.total) }));
  }
  private async attempt(db: Kysely<any>, le: string, yearId: string) {
    const n = await db.selectFrom('fin_vouchers').select((eb: any) => eb.fn.countAll().as('n')).where('legal_entity_id', '=', toBin(le)).where('source_type', '=', 'year-end').where('source_key', 'like', `${yearId}:%`).executeTakeFirst() as { n: number };
    return Number(n.n);
  }
  private async plan(db: Kysely<any>, le: string, y: Row): Promise<YearEndPlan> {
    const book = await this.finance.bookOf(db, le);
    return yearEndPlan(keyedBalances(await this.finance.postedThrough(db, le, day(y.ends_on))), book.standard, book.resultAccount, book.decimals, texts(book.standard, Number(y.year)));
  }
  private async readiness(db: Kysely<any>, le: string, y: Row) {
    const periods = await db.selectFrom('fin_periods').select(['state']).where('fiscal_year_id', '=', y.id).execute();
    const waiting = await db.selectFrom('fin_vouchers').select((eb: any) => eb.fn.countAll().as('n')).where('legal_entity_id', '=', toBin(le)).where('state', 'in', ['note', 'draft', 'checked']).where('kind', '!=', 'closing').where('date', '>=', day(y.starts_on)).where('date', '<=', day(y.ends_on)).executeTakeFirst() as { n: number };
    return { openPeriods: periods.filter((p: Row) => p.state === 'open').length, waiting: Number(waiting.n) };
  }

  async status(ctx: RequestContext, le: string, yearId: string) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view && !r.period) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const y = await this.year(r.db, le, yearId);
    const vouchers = await this.vouchersOf(r.db, le, yearId);
    const ready = await this.readiness(r.db, le, y);
    const p = await this.plan(r.db, le, y);
    const prepared = vouchers.some((v) => v.kind === 'closing');
    return {
      year: Number(y.year), state: y.state as 'open' | 'closed', startsOn: day(y.starts_on), endsOn: day(y.ends_on), ...ready, prepared, vouchers,
      plan: { result: p.result, resultLines: p.resultLines.length, closingLines: p.closingLines.length, balanced: p.balanced },
      can: { manage: r.period },
    };
  }

  async prepare(ctx: RequestContext, le: string, yearId: string): Promise<{ vouchers: number; nextYearOpened: boolean }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.period) throw new ProblemException(403, 'permission-denied', 'Closing the year');
    const y = await this.year(r.db, le, yearId);
    /* B-11: years close in order: one with an earlier year still open would take that year's result too */
    if (await r.db.selectFrom('fin_fiscal_years').select('id').where('legal_entity_id', '=', toBin(le)).where('year', '<', Number(y.year)).where('state', '!=', 'closed').executeTakeFirst()) throw new ProblemException(409, 'previous-year-open', 'An earlier fiscal year is still open: close it first');
    if (y.state !== 'open') throw new ProblemException(409, 'invalid-state', 'The year is closed');
    const ready = await this.readiness(r.db, le, y);
    if (ready.openPeriods) throw new ProblemException(409, 'periods-open', `${ready.openPeriods} period(s) of the year are still open`);
    if (ready.waiting) throw new ProblemException(409, 'open-vouchers', `${ready.waiting} voucher(s) of the year are not posted yet`);
    if ((await this.vouchersOf(r.db, le, yearId)).some((v) => v.kind === 'closing')) throw new ProblemException(409, 'year-closing-prepared', 'The closing of this year is already prepared');
    const p = await this.plan(r.db, le, y);
    if (!p.balanced) throw new ProblemException(409, 'books-unbalanced', 'The posted vouchers of the year do not balance');
    const n = await this.attempt(r.db, le, yearId);
    const book = await this.finance.bookOf(r.db, le);
    const t = texts(book.standard, Number(y.year));
    return r.db.transaction().execute(async (trx) => {
      const next = await this.finance.ensureYear(trx, ctx, le, Number(y.year) + 1, r.me);
      const first = await trx.selectFrom('fin_periods').select('state').where('fiscal_year_id', '=', next.id).where('no', '=', 1).executeTakeFirst();
      if (first?.state !== 'open') throw new ProblemException(409, 'period-closed', 'The first period of the next year is closed');
      let made = 0;
      const end = day(y.ends_on);
      if (p.resultLines.length) { await this.finance.yearEndVoucher(trx, ctx, le, r.me, { kind: 'closing', fiscalYearId: y.id, date: end, description: t.result, lines: p.resultLines, sourceKey: `${yearId}:result:${n}` }); made++; }
      if (p.closingLines.length) {
        await this.finance.yearEndVoucher(trx, ctx, le, r.me, { kind: 'closing', fiscalYearId: y.id, date: end, description: t.closing, lines: p.closingLines, sourceKey: `${yearId}:closing:${n}` });
        await this.finance.yearEndVoucher(trx, ctx, le, r.me, { kind: 'opening', fiscalYearId: next.id, date: next.startsOn, description: t.opening, lines: p.openingLines, sourceKey: `${yearId}:opening:${n}` });
        made += 2;
      }
      await this.audit.record(trx, ctx, { action: 'finance.year.closing-prepared', objectModule: 'finance', objectType: 'fiscal-year', objectId: yearId, changes: { entity: le, year: Number(y.year), result: p.result, vouchers: made, nextYearOpened: next.created } });
      return { vouchers: made, nextYearOpened: next.created };
    });
  }

  async withdraw(ctx: RequestContext, le: string, yearId: string): Promise<void> {
    const r = await this.finance.rights(ctx, le);
    if (!r.period) throw new ProblemException(403, 'permission-denied', 'Closing the year');
    const y = await this.year(r.db, le, yearId);
    if (y.state !== 'open') throw new ProblemException(409, 'invalid-state', 'The year is closed');
    const vs = await this.vouchersOf(r.db, le, yearId);
    if (!vs.length) throw new ProblemException(409, 'invalid-state', 'Nothing is prepared');
    if (vs.some((v) => v.state === 'posted')) throw new ProblemException(409, 'closing-posted', 'A voucher of the closing is posted already: the year is closed instead');
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_vouchers').set((eb) => ({ state: 'void', updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', 'in', vs.map((v) => toBin(v.id))).execute();
      await this.audit.record(trx, ctx, { action: 'finance.year.closing-withdrawn', objectModule: 'finance', objectType: 'fiscal-year', objectId: yearId, changes: { entity: le, year: Number(y.year), vouchers: vs.length } });
    });
  }

  async close(ctx: RequestContext, le: string, yearId: string): Promise<void> {
    const r = await this.finance.rights(ctx, le);
    if (!r.period) throw new ProblemException(403, 'permission-denied', 'Closing the year');
    const y = await this.year(r.db, le, yearId);
    /* B-11: years close in order: one with an earlier year still open would take that year's result too */
    if (await r.db.selectFrom('fin_fiscal_years').select('id').where('legal_entity_id', '=', toBin(le)).where('year', '<', Number(y.year)).where('state', '!=', 'closed').executeTakeFirst()) throw new ProblemException(409, 'previous-year-open', 'An earlier fiscal year is still open: close it first');
    if (y.state !== 'open') throw new ProblemException(409, 'invalid-state', 'The year is closed');
    const ready = await this.readiness(r.db, le, y);
    if (ready.openPeriods || ready.waiting) throw new ProblemException(409, 'periods-open', 'Every period closed and every voucher posted first');
    const closing = (await this.vouchersOf(r.db, le, yearId)).filter((v) => v.kind === 'closing');
    if (closing.some((v) => v.state !== 'posted')) throw new ProblemException(409, 'closing-not-posted', 'The closing vouchers are not all posted');
    /* every balance through the year's end is now zero, or the closing does not match the books */
    const left = keyedBalances(await this.finance.postedThrough(r.db, le, day(y.ends_on)));
    if (left.length) throw new ProblemException(409, 'closing-stale', `${left.length} balance(s) are not closed: prepare the closing first`);
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_fiscal_years').set((eb) => ({ state: 'closed', updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', y.id).where('state', '=', 'open').execute();
      await this.audit.record(trx, ctx, { action: 'finance.year.closed', objectModule: 'finance', objectType: 'fiscal-year', objectId: yearId, changes: { entity: le, year: Number(y.year) } });
    });
  }
}
