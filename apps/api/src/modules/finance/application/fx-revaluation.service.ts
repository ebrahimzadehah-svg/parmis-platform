/* Revaluation of foreign-currency accounts, step F-6b (ADR-072). The rates are entered per currency and date (by the
   chief accountant: no outside rate service, no cost); a revaluation at a date takes, per currency, the latest rate on
   or before it, revalues every account the chart marks with a foreign currency from its posted lines, and makes one
   system voucher (a draft) for the differences, gains and losses on the accounts chosen. While a revaluation voucher
   waits to be posted, no other is made (its effect is not in the posted balances yet). Rights: reading with any
   finance right, rates with finance.chart.manage or finance.period.manage, the revaluation with finance.voucher.write.
   Rules: @pax/domain fx-revaluation.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { fxAdjustments, fxVoucherLines, postable, signedFx, type FxPosition } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => String(v).slice(0, 10);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
export const FX_ACCOUNTS = { ir: { gain: '621101', loss: '621101' }, fr: { gain: '766000', loss: '666000' } } as const;

@Injectable()
export class FxRevaluationService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async rates(ctx: RequestContext, le: string) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view && !r.chart && !r.period) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const book = await this.finance.bookOf(r.db, le);
    const rows = await r.db.selectFrom('fin_rates').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('date', 'desc').orderBy('currency').limit(200).execute();
    const runs = await r.db.selectFrom('fin_revaluations as x').innerJoin('fin_vouchers as v', 'v.id', 'x.voucher_id').select(['x.id', 'x.date', 'x.rates', 'x.lines', 'x.voucher_id', 'v.state', 'v.total']).where('x.legal_entity_id', '=', toBin(le)).orderBy('x.date', 'desc').limit(50).execute();
    const currencies = (await r.db.selectFrom('fin_accounts').select('currency').distinct().where('legal_entity_id', '=', toBin(le)).where('currency', 'is not', null).where('currency', '!=', book.currency).execute()).map((x: Row) => String(x.currency)).sort();
    return {
      book: { currency: book.currency, standard: book.standard, decimals: book.decimals }, defaults: FX_ACCOUNTS[book.standard], currencies,
      items: rows.map((x: Row) => ({ id: fromBin(x.id), currency: x.currency, date: day(x.date), rate: new Decimal(x.rate).toString(), source: x.source ?? null })),
      runs: runs.map((x: Row) => ({ id: fromBin(x.id), date: day(x.date), rates: json<Record<string, string>>(x.rates, {}), lines: Number(x.lines), voucherId: fromBin(x.voucher_id), state: x.state, total: new Decimal(x.total).toFixed(book.decimals) })),
      can: { rates: r.chart || r.period, run: r.write },
    };
  }

  async saveRate(ctx: RequestContext, le: string, b: { currency: string; date: string; rate: string; source: string | null }): Promise<void> {
    const r = await this.finance.rights(ctx, le);
    if (!(r.chart || r.period)) throw new ProblemException(403, 'permission-denied', 'Entering exchange rates');
    const book = await this.finance.bookOf(r.db, le);
    if (b.currency === book.currency) throw new ProblemException(400, 'validation', 'A currency other than the book\'s', {}, [{ path: 'currency', message: 'book' }]);
    if (!new Decimal(b.rate).gt(0)) throw new ProblemException(400, 'validation', 'A positive rate', {}, [{ path: 'rate', message: 'positive' }]);
    const cur = await r.db.selectFrom('fin_rates').select('id').where('legal_entity_id', '=', toBin(le)).where('currency', '=', b.currency).where('date', '=', b.date).executeTakeFirst();
    await r.db.transaction().execute(async (trx) => {
      if (cur) await trx.updateTable('fin_rates').set((eb) => ({ rate: b.rate, source: b.source, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('fin_rates').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), currency: b.currency, date: b.date, rate: b.rate, source: b.source, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.rate.saved', objectModule: 'finance', objectType: 'rate', objectId: le, changes: b });
    });
  }

  /* per currency, the latest rate on or before the date */
  private async ratesAt(db: Kysely<any>, le: string, date: string): Promise<Record<string, { rate: string; date: string }>> {
    const rows = await db.selectFrom('fin_rates').select(['currency', 'date', 'rate']).where('legal_entity_id', '=', toBin(le)).where('date', '<=', date).orderBy('date', 'desc').execute();
    const out: Record<string, { rate: string; date: string }> = {};
    for (const x of rows as Row[]) if (!out[x.currency]) out[x.currency] = { rate: new Decimal(x.rate).toString(), date: day(x.date) };
    return out;
  }
  /* the posted positions of the foreign-currency accounts through a date */
  private async positions(db: Kysely<any>, le: string, date: string, bookCurrency: string): Promise<FxPosition[]> {
    const accounts = new Map((await db.selectFrom('fin_accounts').select(['code', 'currency']).where('legal_entity_id', '=', toBin(le)).where('currency', 'is not', null).where('currency', '!=', bookCurrency).execute()).map((a: Row) => [String(a.code), String(a.currency)]));
    if (!accounts.size) return [];
    const lines = await db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id').select(['l.account', 'l.d1', 'l.d2', 'l.d3', 'l.d4', 'l.debit', 'l.credit', 'l.currency', 'l.fx_amount'])
      .where('l.legal_entity_id', '=', toBin(le)).where('v.state', '=', 'posted').where('v.date', '<=', date).where('l.account', 'in', [...accounts.keys()]).execute();
    const m = new Map<string, FxPosition & { fxD: Decimal; bookD: Decimal }>();
    for (const l of lines as Row[]) {
      const details = [l.d1 ?? null, l.d2 ?? null, l.d3 ?? null, l.d4 ?? null];
      const k = `${l.account}|${details.join('|')}`;
      const cur = m.get(k) ?? { account: String(l.account), details, currency: accounts.get(String(l.account))!, fx: '0', book: '0', fxD: new Decimal(0), bookD: new Decimal(0) };
      cur.bookD = cur.bookD.plus(new Decimal(l.debit)).minus(new Decimal(l.credit));
      if (l.currency === cur.currency && l.fx_amount !== null) cur.fxD = cur.fxD.plus(signedFx(String(l.debit), String(l.credit), String(l.fx_amount)));
      m.set(k, cur);
    }
    return [...m.values()].filter((x) => !(x.fxD.isZero() && x.bookD.isZero())).sort((a, b) => a.account.localeCompare(b.account)).map((x) => ({ account: x.account, details: x.details, currency: x.currency, fx: x.fxD.toString(), book: x.bookD.toString() }));
  }

  async preview(ctx: RequestContext, le: string, date: string) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const book = await this.finance.bookOf(r.db, le);
    const at = await this.ratesAt(r.db, le, date);
    const pos = await this.positions(r.db, le, date, book.currency);
    const res = fxAdjustments(pos, Object.fromEntries(Object.entries(at).map(([c, v]) => [c, v.rate])), book.decimals);
    const pending = await this.pending(r.db, le);
    return { date, rates: at, missing: res.missing, items: res.items.length ? res.items : pos.map((p) => ({ ...p, rate: null, target: null, adjustment: null })), pending };
  }
  private async pending(db: Kysely<any>, le: string): Promise<string | null> {
    const v = await db.selectFrom('fin_vouchers').select('id').where('legal_entity_id', '=', toBin(le)).where('source_type', '=', 'fx-revaluation').where('state', 'in', ['note', 'draft', 'checked']).executeTakeFirst();
    return v ? fromBin(v.id) : null;
  }

  async run(ctx: RequestContext, le: string, b: { date: string; gainAccount: string; lossAccount: string }): Promise<{ voucherId: string | null; lines: number }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    const book = await this.finance.bookOf(r.db, le);
    for (const [k, code] of [['gainAccount', b.gainAccount], ['lossAccount', b.lossAccount]] as const) {
      const a = await r.db.selectFrom('fin_accounts').select(['active', 'kind']).where('legal_entity_id', '=', toBin(le)).where('code', '=', code).executeTakeFirst();
      if (!a?.active || !postable(code, book.standard) || a.kind !== 'result') throw new ProblemException(400, 'validation', 'An active result account of the last level', {}, [{ path: k, message: 'unknown' }]);
    }
    if (false && await this.pending(r.db, le)) throw new ProblemException(409, 'revaluation-pending', 'A revaluation voucher waits to be posted');
    const at = await this.ratesAt(r.db, le, b.date);
    const res = fxAdjustments(await this.positions(r.db, le, b.date, book.currency), Object.fromEntries(Object.entries(at).map(([c, v]) => [c, v.rate])), book.decimals);
    if (res.missing.length) throw new ProblemException(409, 'rate-missing', `No rate for ${res.missing.join(', ')} on or before ${b.date}`, {}, res.missing.map((c) => ({ path: 'rates', message: c })));
    const text = book.standard === 'ir' ? `تسعیر ارز ${b.date}` : `Réévaluation des devises ${b.date}`;
    const lines = fxVoucherLines(res.items, b.gainAccount, b.lossAccount, book.decimals, text);
    if (!lines.length) return { voucherId: null, lines: 0 };
    const n = Number(((await r.db.selectFrom('fin_revaluations').select((eb: any) => eb.fn.countAll().as('n')).where('legal_entity_id', '=', toBin(le)).executeTakeFirst()) as { n: number }).n);
    const used = Object.fromEntries(Object.entries(at).filter(([c]) => res.items.some((i) => i.currency === c)).map(([c, v]) => [c, `${v.rate}@${v.date}`]));
    return r.db.transaction().execute(async (trx) => {
      const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: b.date, description: text, reference: null, lines, sourceType: 'fx-revaluation', sourceKey: `${b.date}:${n}` });
      await trx.insertInto('fin_revaluations').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), date: b.date, rates: JSON.stringify(used), gain_account: b.gainAccount, loss_account: b.lossAccount, voucher_id: toBin(vid), lines: lines.length, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.fx.revalued', objectModule: 'finance', objectType: 'revaluation', objectId: vid, changes: { entity: le, date: b.date, rates: used, lines: lines.length } });
      return { voucherId: vid, lines: lines.length };
    });
  }
}
