/* Profit and loss per project, step F-7a (ADR-075). From the posted vouchers of a range, the closing vouchers of the
   year left out (as in the statements, so a closed year does not show zero): per project detail its income, expense,
   result and margin, with the accounts behind them, and the row of what carries no project, so that the rows add up
   to the company's result. Read with any finance right. Rules: @pax/domain project-pnl.ts. */
import { Inject, Injectable } from '@nestjs/common';
import { toBin } from '@pax/db';
import { projectPnl } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;

@Injectable()
export class ProjectPnlService {
  constructor(@Inject(FinanceService) private readonly finance: FinanceService) {}

  async report(ctx: RequestContext, le: string, from: string, to: string) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    if (from > to) throw new ProblemException(400, 'validation', 'The start comes before the end', {}, [{ path: 'from', message: 'range' }]);
    const book = await this.finance.bookOf(r.db, le);
    const details = await r.db.selectFrom('fin_details').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).where('type', '=', 'project').execute();
    const lines = await r.db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id').select(['l.account', 'l.debit', 'l.credit', 'l.d1', 'l.d2', 'l.d3', 'l.d4'])
      .where('l.legal_entity_id', '=', toBin(le)).where('v.state', '=', 'posted').where('v.kind', '!=', 'closing').where('v.date', '>=', from).where('v.date', '<=', to).execute();
    const res = projectPnl(lines.map((l: Row) => ({ account: String(l.account), details: [l.d1 ?? null, l.d2 ?? null, l.d3 ?? null, l.d4 ?? null], debit: String(l.debit), credit: String(l.credit) })), new Set(details.map((d: Row) => String(d.code))), book.standard, book.decimals);
    const names = new Map(details.map((d: Row) => [String(d.code), String(d.name)]));
    const accounts = new Map((await r.db.selectFrom('fin_accounts').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).execute()).map((a: Row) => [String(a.code), String(a.name)]));
    return {
      from, to, book: { currency: book.currency, decimals: book.decimals },
      rows: res.rows.map((x) => ({ ...x, name: x.project ? names.get(x.project) ?? null : null, accounts: x.accounts.map((a) => ({ ...a, name: accounts.get(a.account) ?? null })) })),
      total: res.total,
    };
  }
}
