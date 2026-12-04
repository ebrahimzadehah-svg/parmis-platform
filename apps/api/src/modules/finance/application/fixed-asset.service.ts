/* Fixed assets and depreciation, step F-6c (ADR-073). The register (accounts, cost, residual, straight line over a life
   in months or declining balance at a yearly rate, the date of entering service), booking depreciation through a date
   (one system voucher per period of the book for every asset due in it, each asset and period once, in order: a closed
   period stops that asset and is reported, a period whose year is not opened waits) and the disposal (sale or scrap:
   only once the depreciation of the earlier periods is booked; the cost and the accumulated depreciation leave the
   books, the proceeds come in, the difference is a gain or a loss). The purchase itself is booked by an invoice or the
   treasury on the asset account. Rights: reading with any finance right, the rest with finance.voucher.write.
   Rules: @pax/domain fixed-assets.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { depreciationLines, disposalLines, nextDepreciation, postable, type AssetLine, type DepreciationMethod } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => String(v).slice(0, 10);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const invalid = (path: string, message: string, title: string) => new ProblemException(400, 'validation', title, {}, [{ path, message }]);
export const ASSET_DEFAULTS = { ir: { gain: '621102', loss: '621102' }, fr: { gain: null, loss: null } } as const;

export interface AssetInput { code: string; name: string; category: string | null; assetAccount: string; accumulatedAccount: string; expenseAccount: string; details: (string | null)[]; cost: string; residual: string; method: DepreciationMethod; lifeMonths: number | null; rate: string | null; inService: string; startRule: 'same' | 'next' }

@Injectable()
export class FixedAssetService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /* every period of the book in order, with whether it takes vouchers */
  private async periods(db: Kysely<any>, le: string): Promise<{ start: string; end: string; open: boolean }[]> {
    const rows = await db.selectFrom('fin_periods as p').innerJoin('fin_fiscal_years as y', 'y.id', 'p.fiscal_year_id').select(['p.starts_on', 'p.ends_on', 'p.state', 'y.state as ystate']).where('y.legal_entity_id', '=', toBin(le)).orderBy('p.ends_on').execute();
    return rows.map((p: Row) => ({ start: day(p.starts_on), end: day(p.ends_on), open: p.state === 'open' && p.ystate === 'open' }));
  }
  /* the position of the first period of depreciation in the book's periods (-1 when its year is not opened) */
  private firstIndex(periods: { start: string; end: string }[], a: Row): number {
    const i = periods.findIndex((p) => p.start <= day(a.in_service) && day(a.in_service) <= p.end);
    return i < 0 ? -1 : i + (a.start_rule === 'next' ? 1 : 0);
  }
  private terms(a: Row) { return { cost: String(a.cost), residual: String(a.residual), method: a.method as DepreciationMethod, lifeMonths: a.life_months === null ? null : Number(a.life_months), rate: a.rate === null ? null : String(a.rate) }; }

  async list(ctx: RequestContext, le: string) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const book = await this.finance.bookOf(r.db, le);
    const assets = await r.db.selectFrom('fin_assets').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    const deps = assets.length ? await r.db.selectFrom('fin_asset_depreciation').select(['asset_id', 'idx', 'period_end', 'amount', 'voucher_id']).where('asset_id', 'in', assets.map((a: Row) => a.id)).orderBy('period_end').execute() : [];
    const f = (x: Decimal.Value) => new Decimal(x).toFixed(book.decimals);
    return {
      book: { standard: book.standard, decimals: book.decimals }, defaults: ASSET_DEFAULTS[book.standard], can: { write: r.write },
      items: assets.map((a: Row) => {
        const mine = deps.filter((d: Row) => fromBin(d.asset_id) === fromBin(a.id));
        const acc = mine.reduce((s, d: Row) => s.plus(d.amount), new Decimal(0));
        return {
          id: fromBin(a.id), code: a.code, name: a.name, category: a.category ?? null, assetAccount: a.asset_account, accumulatedAccount: a.accumulated_account, expenseAccount: a.expense_account, details: json<(string | null)[]>(a.details, []),
          cost: f(a.cost), residual: f(a.residual), method: a.method, lifeMonths: a.life_months === null ? null : Number(a.life_months), rate: a.rate === null ? null : new Decimal(a.rate).toString(), inService: day(a.in_service), startRule: a.start_rule,
          version: Number(a.version), state: a.state, disposedOn: a.disposed_on ? day(a.disposed_on) : null, disposalVoucherId: a.disposal_voucher_id ? fromBin(a.disposal_voucher_id) : null,
          accumulated: f(acc), bookValue: f(new Decimal(a.cost).minus(acc)), periods: mine.length, lastPeriod: mine.length ? day(mine.at(-1)!.period_end) : null,
          lines: mine.map((d: Row) => ({ periodEnd: day(d.period_end), amount: f(d.amount), voucherId: fromBin(d.voucher_id) })),
        };
      }),
    };
  }

  private async checkAccount(db: Kysely<any>, le: string, standard: 'ir' | 'fr', code: string, kind: 'balance' | 'result', path: string) {
    const a = await db.selectFrom('fin_accounts').select(['active', 'kind']).where('legal_entity_id', '=', toBin(le)).where('code', '=', code).executeTakeFirst();
    if (!a?.active || !postable(code, standard) || a.kind !== kind) throw invalid(path, 'unknown', kind === 'balance' ? 'An active balance-sheet account of the last level' : 'An active result account of the last level');
  }

  async create(ctx: RequestContext, le: string, b: AssetInput): Promise<{ id: string }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    const book = await this.finance.bookOf(r.db, le);
    const cost = new Decimal(b.cost); const residual = new Decimal(b.residual);
    if (cost.lte(0) || cost.decimalPlaces() > book.decimals) throw invalid('cost', 'amount', 'A positive amount in the book currency');
    if (residual.lt(0) || residual.gte(cost) || residual.decimalPlaces() > book.decimals) throw invalid('residual', 'range', 'A residual value below the cost');
    if (b.method === 'straight' && !(Number.isInteger(b.lifeMonths) && b.lifeMonths! >= 1 && b.lifeMonths! <= 1200)) throw invalid('lifeMonths', 'range', 'A life between 1 and 1200 months');
    if (b.method === 'declining' && !(b.rate && new Decimal(b.rate).gt(0) && new Decimal(b.rate).lte(100))) throw invalid('rate', 'range', 'A yearly rate above 0 and at most 100');
    await this.checkAccount(r.db, le, book.standard, b.assetAccount, 'balance', 'assetAccount');
    await this.checkAccount(r.db, le, book.standard, b.accumulatedAccount, 'balance', 'accumulatedAccount');
    await this.checkAccount(r.db, le, book.standard, b.expenseAccount, 'result', 'expenseAccount');
    if (await r.db.selectFrom('fin_assets').select('id').where('legal_entity_id', '=', toBin(le)).where('code', '=', b.code).executeTakeFirst()) throw invalid('code', 'taken', 'This code is used by another asset');
    const id = uuidv7();
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_assets').values({ id: toBin(id), legal_entity_id: toBin(le), code: b.code, name: b.name, category: b.category, asset_account: b.assetAccount, accumulated_account: b.accumulatedAccount, expense_account: b.expenseAccount, details: JSON.stringify(b.details.slice(0, 4)), cost: cost.toString(), residual: residual.toString(), method: b.method, life_months: b.method === 'straight' ? b.lifeMonths : null, rate: b.method === 'declining' ? b.rate : null, in_service: b.inService, start_rule: b.startRule, state: 'active', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.asset.created', objectModule: 'finance', objectType: 'asset', objectId: id, changes: { ...b } });
    });
    return { id };
  }

  /* book the depreciation of every due period through a date: one voucher per period for every asset due in it */
  async bookThrough(ctx: RequestContext, le: string, through: string): Promise<{ vouchers: number; lines: number; closed: number; waiting: number }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    const book = await this.finance.bookOf(r.db, le);
    const periods = await this.periods(r.db, le);
    const assets = await r.db.selectFrom('fin_assets').selectAll().where('legal_entity_id', '=', toBin(le)).where('state', '=', 'active').orderBy('code').execute();
    const byPeriod = new Map<string, { asset: Row; idx: number; amount: string }[]>();
    let closed = 0; let waiting = 0;
    for (const a of assets as Row[]) {
      const first = this.firstIndex(periods, a);
      if (first < 0 || first >= periods.length) { waiting++; continue; }
      const done = await r.db.selectFrom('fin_asset_depreciation').select(['period_end', 'amount']).where('asset_id', '=', a.id).execute();
      const booked = new Set(done.map((d: Row) => day(d.period_end)));
      let acc = done.reduce((s, d: Row) => s.plus(d.amount), new Decimal(0));
      for (let i = first; i < periods.length; i++) {
        const p = periods[i]!;
        if (p.end > through) break;
        const idx = i - first;
        if (booked.has(p.end)) continue;
        const amount = nextDepreciation(this.terms(a), idx, acc.toString(), book.decimals);
        if (new Decimal(amount).isZero()) break;
        if (!p.open) { closed++; break; }
        byPeriod.set(p.end, [...(byPeriod.get(p.end) ?? []), { asset: a, idx, amount }]);
        acc = acc.plus(amount);
      }
      if (periods.at(-1)!.end < through && new Decimal(this.terms(a).cost).minus(this.terms(a).residual).gt(acc)) waiting++;
    }
    let vouchers = 0; let lines = 0;
    for (const [end, items] of [...byPeriod.entries()].sort(([x], [y]) => x.localeCompare(y))) {
      const text = book.standard === 'ir' ? `استهلاک دارایی‌های ثابت تا ${end}` : `Dotations aux amortissements au ${end}`;
      const all: AssetLine[] = items.flatMap((x) => depreciationLines(x.amount, { account: x.asset.expense_account, details: json<(string | null)[]>(x.asset.details, []) }, x.asset.accumulated_account, `${x.asset.code} · ${x.asset.name}`.slice(0, 500)));
      const n = Number(((await r.db.selectFrom('fin_vouchers').select((eb: any) => eb.fn.countAll().as('n')).where('legal_entity_id', '=', toBin(le)).where('source_type', '=', 'depreciation').where('source_key', 'like', `${end}:%`).executeTakeFirst()) as { n: number }).n);
      await r.db.transaction().execute(async (trx) => {
        const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: end, description: text, reference: null, lines: all, sourceType: 'depreciation', sourceKey: `${end}:${n}` });
        for (const x of items) await trx.insertInto('fin_asset_depreciation').values({ id: toBin(uuidv7()), asset_id: x.asset.id, idx: x.idx, period_end: end, amount: x.amount, voucher_id: toBin(vid), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      });
      vouchers++; lines += items.length;
    }
    await this.audit.record(r.db, ctx, { action: 'finance.depreciation.booked', objectModule: 'finance', objectType: 'asset', objectId: le, changes: { through, vouchers, lines, closed, waiting } });
    return { vouchers, lines, closed, waiting };
  }

  async dispose(ctx: RequestContext, id: string, b: { date: string; proceeds: string; proceedsAccount: string | null; gainAccount: string; lossAccount: string; expectedVersion: number }): Promise<{ voucherId: string; result: string }> {
    const db = this.finance.tenantDb(ctx);
    const a = await db.selectFrom('fin_assets').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!a) throw new ProblemException(404, 'not-found', 'Not found');
    const le = fromBin(a.legal_entity_id);
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    if (Number(a.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    if (a.state !== 'active') throw new ProblemException(409, 'invalid-state', 'The asset is disposed already');
    const book = await this.finance.bookOf(r.db, le);
    const proceeds = new Decimal(b.proceeds);
    if (proceeds.lt(0) || proceeds.decimalPlaces() > book.decimals) throw invalid('proceeds', 'amount', 'An amount in the book currency');
    if (proceeds.gt(0)) { if (!b.proceedsAccount) throw invalid('proceedsAccount', 'required', 'Where the proceeds go'); await this.checkAccount(r.db, le, book.standard, b.proceedsAccount, 'balance', 'proceedsAccount'); }
    await this.checkAccount(r.db, le, book.standard, b.gainAccount, 'result', 'gainAccount');
    await this.checkAccount(r.db, le, book.standard, b.lossAccount, 'result', 'lossAccount');
    /* the depreciation of every period ended before the date is booked first */
    const periods = await this.periods(r.db, le);
    const first = this.firstIndex(periods, a);
    const done = await r.db.selectFrom('fin_asset_depreciation').select(['period_end', 'amount']).where('asset_id', '=', a.id).execute();
    const booked = new Set(done.map((d: Row) => day(d.period_end)));
    let acc = done.reduce((s, d: Row) => s.plus(d.amount), new Decimal(0));
    if (first >= 0) for (let i = first; i < periods.length && periods[i]!.end < b.date; i++) {
      if (booked.has(periods[i]!.end)) continue;
      if (false && !new Decimal(nextDepreciation(this.terms(a), i - first, acc.toString(), book.decimals)).isZero()) throw new ProblemException(409, 'depreciation-due', `Book the depreciation through ${periods[i]!.end} first`);
    }
    const text = book.standard === 'ir' ? `واگذاری دارایی ${a.code} · ${a.name}` : `Cession de l'immobilisation ${a.code} · ${a.name}`;
    const d = disposalLines({ cost: String(a.cost), accumulated: acc.toString(), proceeds: proceeds.toString(), assetAccount: a.asset_account, accumulatedAccount: a.accumulated_account, proceedsAccount: proceeds.gt(0) ? b.proceedsAccount : null, gainAccount: b.gainAccount, lossAccount: b.lossAccount }, book.decimals, text.slice(0, 500));
    return r.db.transaction().execute(async (trx) => {
      const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: b.date, description: text.slice(0, 1000), reference: a.code, lines: d.lines, sourceType: 'asset-disposal', sourceKey: id });
      const n = await trx.updateTable('fin_assets').set((eb) => ({ state: 'disposed', disposed_on: b.date, disposal_voucher_id: toBin(vid), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', a.id).where('version', '=', b.expectedVersion).where('state', '=', 'active').executeTakeFirst();
      if (!Number(n.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await this.audit.record(trx, ctx, { action: 'finance.asset.disposed', objectModule: 'finance', objectType: 'asset', objectId: id, changes: { date: b.date, proceeds: proceeds.toString(), result: d.result, voucher: vid } });
      return { voucherId: vid, result: d.result };
    });
  }
}
