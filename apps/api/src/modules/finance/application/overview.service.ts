/* The home of finance (ADR-078): for a legal entity, the figures a finance person opens the books for (cash at the banks
   and boxes, receivables and payables with what is overdue, the year's result to date) and the work waiting, each with
   where it is done. Each part reads through the service that owns it and its rights: a part the person may not see is
   left out, never an error. */
import { Inject, Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { fromBin, toBin } from '@pax/db';
import { voucherProgress, type VoucherState } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { FinanceService } from './finance.service';
import { InvoiceService } from './invoice.service';
import { TreasuryService } from './treasury.service';

type Row = Record<string, any>;
const today = () => new Date(Date.now() + 3.5 * 3600_000).toISOString().slice(0, 10);
const day = (v: unknown) => String(v).slice(0, 10);
const monthEnd = (d: string) => { const x = new Date(`${d.slice(0, 8)}01T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() + 1); x.setUTCDate(0); return x.toISOString().slice(0, 10); };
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
    /* F-9b: guarantees given or received that expire within thirty days (to extend, release or call in time) */
    if (r.treasury) work.push({ key: 'guarantees-expiring', view: 'guarantees', count: await count(db.selectFrom('fin_guarantees').where('legal_entity_id', '=', L).where('state', '=', 'active').where('expires_on', 'is not', null).where('expires_on', '<=', new Date(Date.parse(`${at}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10))) });
    /* GL-16: recurring vouchers whose day has come; a person makes them */
    /* F-9d (TR-19): instalments due within 7 days or overdue */
    if (r.treasury) work.push({ key: 'instalments-due', view: 'loans', count: await count(db.selectFrom('fin_loan_instalments').where('legal_entity_id', '=', L).where('state', '=', 'open').where('due_on', '<=', new Date(Date.parse(`${at}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10))) });
    if (r.write) work.push({ key: 'templates-due', view: 'templates', count: await count(db.selectFrom('fin_voucher_templates').where('legal_entity_id', '=', L).where('active', '=', true).where('next_on', '<=', at)) });
    if (r.write) work.push({ key: 'vouchers-to-check', view: 'vouchers', query: { state: 'draft' }, count: await count(db.selectFrom('fin_vouchers').where('legal_entity_id', '=', L).where('state', '=', 'draft')) });
    if (r.post) work.push({ key: 'vouchers-to-post', view: 'vouchers', query: { state: 'checked' }, count: await count(db.selectFrom('fin_vouchers').where('legal_entity_id', '=', L).where('state', '=', 'checked')) });
    if (await this.finance.can(ctx, le, 'finance.payment.approve')) work.push({ key: 'payments-to-approve', view: 'payments', count: await count(db.selectFrom('fin_payment_requests').where('legal_entity_id', '=', L).where('state', '=', 'submitted')) });
    if (r.treasury) work.push({ key: 'payments-to-batch', view: 'payments', count: await count(db.selectFrom('fin_payment_requests').where('legal_entity_id', '=', L).where('state', '=', 'approved')) });
    if (r.write) work.push({ key: 'petty-to-review', view: 'petty', count: await count(db.selectFrom('fin_petty_claims').where('legal_entity_id', '=', L).where('state', '=', 'submitted')) });
    if (sales) work.push({ key: 'receivables-overdue', view: 'aging', count: sales.parties.filter((p) => new Decimal(p.total).minus(p.buckets.current ?? 0).gt(0)).length });
    if (r.period) work.push({ key: 'periods-to-close', view: 'periods', count: await count(db.selectFrom('fin_periods as p').innerJoin('fin_fiscal_years as y', 'y.id', 'p.fiscal_year_id').where('y.legal_entity_id', '=', L).where('p.state', '=', 'open').where('p.ends_on', '<', at)) });
    /* ADR-081: how this period's vouchers move to posted, and what happened last in the books (for those who read them) */
    let progress: (ReturnType<typeof voucherProgress> & { from: string; to: string }) | null = null;
    let activity: { id: string; number: number | null; draftNo: number; description: string | null; step: string; by: string; at: string }[] = [];
    let names: Record<string, string | null> = {};
    if (r.view) {
      const p = await db.selectFrom('fin_periods as p').innerJoin('fin_fiscal_years as y', 'y.id', 'p.fiscal_year_id').select(['p.starts_on', 'p.ends_on'])
        .where('y.legal_entity_id', '=', L).where('p.starts_on', '<=', at).where('p.ends_on', '>=', at).executeTakeFirst() as Row | undefined;
      const from = p ? day(p.starts_on) : `${at.slice(0, 8)}01`; const to = p ? day(p.ends_on) : monthEnd(at);
      const rows = await db.selectFrom('fin_vouchers').select(['date', 'state']).where('legal_entity_id', '=', L).where('date', '>=', from).where('date', '<=', to).execute() as Row[];
      progress = { from, to, ...voucherProgress(rows.map((x) => ({ date: day(x.date), state: x.state as VoucherState })), from, to, at) };
      const last = await db.selectFrom('fin_vouchers').select(['id', 'number', 'draft_no', 'description', 'history', 'updated_at']).where('legal_entity_id', '=', L).orderBy('updated_at', 'desc').limit(6).execute() as Row[];
      activity = last.map((v) => {
        const h = (() => { try { const a = typeof v.history === 'string' ? JSON.parse(v.history) : v.history; return Array.isArray(a) ? a : []; } catch { return []; } })() as { at: string; by: string; step: string }[];
        const e = h[h.length - 1] ?? { at: new Date(v.updated_at).toISOString(), by: '', step: 'draft' };
        return { id: fromBin(v.id), number: v.number === null ? null : Number(v.number), draftNo: Number(v.draft_no), description: v.description ?? null, step: e.step, by: e.by, at: e.at };
      });
      names = await this.finance.peopleNames(activity.map((a) => a.by));
    }
    return { at, book: { currency: book.currency, decimals: book.decimals, standard: book.standard }, figures, work, progress, activity, names };
  }
}
