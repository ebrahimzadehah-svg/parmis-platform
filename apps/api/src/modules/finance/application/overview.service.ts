/* The home of finance (ADR-078): for a legal entity, the figures a finance person opens the books for (cash at the banks
   and boxes, receivables and payables with what is overdue, the year's result to date) and the work waiting, each with
   where it is done. Each part reads through the service that owns it and its rights: a part the person may not see is
   left out, never an error. */
import { Inject, Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { toBin } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { FinanceService } from './finance.service';
import { InvoiceService } from './invoice.service';
import { TreasuryService } from './treasury.service';

type Row = Record<string, any>;
const today = () => new Date(Date.now() + 3.5 * 3600_000).toISOString().slice(0, 10);
const quiet = async <T>(p: Promise<T>): Promise<T | null> => { try { return await p; } catch { return null; } };
const count = async (q: any): Promise<number> => Number(((await q.select((eb: any) => eb.fn.countAll().as('n')).executeTakeFirst()) as { n: number } | undefined)?.n ?? 0);

export interface WorkItem { key: string; count: number; view: string; query?: Record<string, string> }

@Injectable()
export class FinanceOverviewService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(TreasuryService) private readonly treasury: TreasuryService,
    @Inject(InvoiceService) private readonly invoices: InvoiceService,
  ) {}

  async overview(ctx: RequestContext, le: string) {
    const r = await this.finance.rights(ctx, le);
    if (!(r.view || r.treasury || r.treasuryManage)) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const book = await this.finance.bookOf(r.db, le);
    const at = today();
    const f = (x: Decimal.Value) => new Decimal(x).toFixed(book.decimals);
    const [tr, sales, purchases, stm] = await Promise.all([
      quiet(this.treasury.overview(ctx, le)),
      quiet(this.invoices.aging(ctx, le, 'sales', at)),
      quiet(this.invoices.aging(ctx, le, 'purchase', at)),
      r.view ? quiet(this.finance.statements(ctx, le, at)) : Promise.resolve(null),
    ]);
    const cash = tr ? tr.accounts.filter((a: Row) => a.kind !== 'petty').reduce((s: Decimal, a: Row) => s.plus(a.balance), new Decimal(0)) : null;
    const overdue = (a: { totals: Record<string, string>; total: string } | null) => (a ? new Decimal(a.total).minus(a.totals.current ?? 0) : null);
    const figures = {
      cash: cash === null ? null : f(cash),
      banks: tr ? tr.accounts.filter((a: Row) => a.kind !== 'petty').length : null,
      receivable: sales ? f(sales.total) : null, receivableOverdue: overdue(sales) === null ? null : f(overdue(sales)!),
      payable: purchases ? f(purchases.total) : null, payableOverdue: overdue(purchases) === null ? null : f(overdue(purchases)!),
      result: stm ? f(stm.result) : null, yearStart: stm ? stm.yearStart : null,
    };

    /* the work waiting, for the rights the person holds */
    const db = r.db; const L = toBin(le);
    const work: WorkItem[] = [];
    if (r.write) work.push({ key: 'vouchers-to-check', view: 'vouchers', query: { state: 'draft' }, count: await count(db.selectFrom('fin_vouchers').where('legal_entity_id', '=', L).where('state', '=', 'draft')) });
    if (r.post) work.push({ key: 'vouchers-to-post', view: 'vouchers', query: { state: 'checked' }, count: await count(db.selectFrom('fin_vouchers').where('legal_entity_id', '=', L).where('state', '=', 'checked')) });
    if (await this.finance.can(ctx, le, 'finance.payment.approve')) work.push({ key: 'payments-to-approve', view: 'payments', count: await count(db.selectFrom('fin_payment_requests').where('legal_entity_id', '=', L).where('state', '=', 'submitted')) });
    if (r.treasury) work.push({ key: 'payments-to-batch', view: 'payments', count: await count(db.selectFrom('fin_payment_requests').where('legal_entity_id', '=', L).where('state', '=', 'approved')) });
    if (r.write) work.push({ key: 'petty-to-review', view: 'petty', count: await count(db.selectFrom('fin_petty_claims').where('legal_entity_id', '=', L).where('state', '=', 'submitted')) });
    if (sales) work.push({ key: 'receivables-overdue', view: 'aging', count: sales.parties.filter((p) => new Decimal(p.total).minus(p.buckets.current ?? 0).gt(0)).length });
    if (r.period) work.push({ key: 'periods-to-close', view: 'periods', count: await count(db.selectFrom('fin_periods as p').innerJoin('fin_fiscal_years as y', 'y.id', 'p.fiscal_year_id').where('y.legal_entity_id', '=', L).where('p.state', '=', 'open').where('p.ends_on', '<', at)) });
    return { at, book: { currency: book.currency, decimals: book.decimals, standard: book.standard }, figures, work };
  }
}
