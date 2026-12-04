/* Prepaid expenses and deferred income spread over the book's periods, step F-4c (ADR-069). A schedule: kind, total,
   number of periods from the period of its start date, the balance account (prepayment or deferred income) and the
   result account (expense or revenue). Booking through a date makes, for each due period not yet booked, one system
   voucher dated on that period's last day (a draft for accounting to post); a closed period is skipped and reported;
   a period whose fiscal year is not opened yet waits. Right: finance.voucher.write. Rules: @pax/domain amortization.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { amortizationLines, amortizationPlan, postable, type AmortizationKind } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const day = (v: unknown) => String(v).slice(0, 10);

@Injectable()
export class AmortizationService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /* the book's periods in order (every fiscal year opened), from the one containing a date */
  private async periodsFrom(db: Kysely<any>, le: string, date: string): Promise<{ end: string; open: boolean }[]> {
    const rows = await db.selectFrom('fin_periods as p').innerJoin('fin_fiscal_years as y', 'y.id', 'p.fiscal_year_id').select(['p.starts_on', 'p.ends_on', 'p.state', 'y.state as ystate']).where('y.legal_entity_id', '=', toBin(le)).where('p.ends_on', '>=', date).orderBy('p.ends_on').execute();
    return rows.map((p: Row) => ({ end: day(p.ends_on), open: p.state === 'open' && p.ystate === 'open' }));
  }

  async list(ctx: RequestContext, le: string) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const book = await this.finance.bookOf(r.db, le);
    const rows = await r.db.selectFrom('fin_amortizations').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('start_date', 'desc').execute();
    const out = [];
    for (const a of rows as Row[]) {
      const lines = await r.db.selectFrom('fin_amortization_lines').select(['idx', 'period_end', 'amount', 'voucher_id']).where('amortization_id', '=', a.id).orderBy('idx').execute();
      const booked = lines.reduce((s, l: Row) => s.plus(l.amount), new Decimal(0));
      out.push({ id: fromBin(a.id), kind: a.kind, description: a.description, total: new Decimal(a.total).toFixed(book.decimals), periods: Number(a.periods), startDate: day(a.start_date), balanceAccount: a.balance_account, resultAccount: a.result_account, details: json<(string | null)[]>(a.details, []), active: !!a.active, bookedPeriods: lines.length, booked: booked.toFixed(book.decimals), remaining: new Decimal(a.total).minus(booked).toFixed(book.decimals), lines: lines.map((l: Row) => ({ idx: Number(l.idx), periodEnd: day(l.period_end), amount: new Decimal(l.amount).toFixed(book.decimals), voucherId: fromBin(l.voucher_id) })) });
    }
    return { items: out, can: { write: r.write } };
  }

  async create(ctx: RequestContext, le: string, b: { kind: AmortizationKind; description: string; total: string; periods: number; startDate: string; balanceAccount: string; resultAccount: string; details: (string | null)[] }): Promise<{ id: string }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    const book = await this.finance.bookOf(r.db, le);
    const total = new Decimal(b.total);
    if (total.lte(0) || total.decimalPlaces() > book.decimals) throw new ProblemException(400, 'validation', 'A positive amount in the book currency', {}, [{ path: 'total', message: 'amount' }]);
    if (!Number.isInteger(b.periods) || b.periods < 2 || b.periods > 120) throw new ProblemException(400, 'validation', 'Between 2 and 120 periods', {}, [{ path: 'periods', message: 'range' }]);
    for (const [k, code] of [['balanceAccount', b.balanceAccount], ['resultAccount', b.resultAccount]] as const) {
      const a = await r.db.selectFrom('fin_accounts').select('active').where('legal_entity_id', '=', toBin(le)).where('code', '=', code).executeTakeFirst();
      if (!a?.active || !postable(code, book.standard)) throw new ProblemException(400, 'validation', 'An active ledger account of the last level', {}, [{ path: k, message: 'unknown' }]);
    }
    if (!(await this.periodsFrom(r.db, le, b.startDate)).length) throw new ProblemException(400, 'no-fiscal-year', 'No fiscal year covers the start date', {}, [{ path: 'startDate', message: 'year' }]);
    const id = uuidv7();
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_amortizations').values({ id: toBin(id), legal_entity_id: toBin(le), kind: b.kind, description: b.description.slice(0, 300), total: total.toString(), periods: b.periods, start_date: b.startDate, balance_account: b.balanceAccount, result_account: b.resultAccount, details: JSON.stringify(b.details.slice(0, 4)), active: true, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.amortization.created', objectModule: 'finance', objectType: 'amortization', objectId: id, changes: b });
    });
    return { id };
  }

  /* book every due period not yet booked, through a date */
  async bookThrough(ctx: RequestContext, le: string, through: string): Promise<{ booked: number; closed: number; waiting: number }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    const book = await this.finance.bookOf(r.db, le);
    const rows = await r.db.selectFrom('fin_amortizations').selectAll().where('legal_entity_id', '=', toBin(le)).where('active', '=', true).execute();
    let booked = 0; let closed = 0; let waiting = 0;
    for (const a of rows as Row[]) {
      const plan = amortizationPlan(String(a.total), Number(a.periods), book.decimals);
      const periods = await this.periodsFrom(r.db, le, day(a.start_date));
      const done = new Set((await r.db.selectFrom('fin_amortization_lines').select('idx').where('amortization_id', '=', a.id).execute()).map((x: Row) => Number(x.idx)));
      for (let i = 0; i < plan.length; i++) {
        if (done.has(i)) continue;
        const p = periods[i];
        if (!p) { waiting++; continue; }
        if (p.end > through) continue;
        if (!p.open) { closed++; continue; }
        const details = json<(string | null)[]>(a.details, []);
        const lines = amortizationLines(a.kind, plan[i]!, { account: a.balance_account, details: [] }, { account: a.result_account, details }, `${a.description} · ${i + 1}/${plan.length}`);
        await r.db.transaction().execute(async (trx) => {
          const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: p.end, description: `${a.description} · ${i + 1}/${plan.length}`.slice(0, 1000), reference: null, lines, sourceType: 'amortization', sourceKey: `${fromBin(a.id)}:${i}` });
          await trx.insertInto('fin_amortization_lines').values({ id: toBin(uuidv7()), amortization_id: a.id, idx: i, period_end: p.end, amount: plan[i]!, voucher_id: toBin(vid), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
        });
        booked++;
      }
    }
    await this.audit.record(r.db, ctx, { action: 'finance.amortization.booked', objectModule: 'finance', objectType: 'amortization', objectId: le, changes: { through, booked, closed, waiting } });
    return { booked, closed, waiting };
  }
}
