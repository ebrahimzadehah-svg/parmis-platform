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
import { assetTag, depreciationLines, disposalLines, nextDepreciation, openingIssue, postable, type AssetLine, type DepreciationMethod, type PastedAsset } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => String(v).slice(0, 10);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const invalid = (path: string, message: string, title: string) => new ProblemException(400, 'validation', title, {}, [{ path, message }]);
export const ASSET_DEFAULTS = { ir: { gain: '621102', loss: '621102' }, fr: { gain: null, loss: null } } as const;

export interface AssetInput {
  code: string; name: string; category: string | null; assetAccount: string; accumulatedAccount: string; expenseAccount: string; details: (string | null)[]; cost: string; residual: string; method: DepreciationMethod; lifeMonths: number | null; rate: string | null; inService: string; startRule: 'same' | 'next';
  /* F-10a: class and tag, land (not depreciated), an opening asset, custodian and location */
  classId?: string | null; tag?: string | null; depreciable?: boolean; openingAccumulated?: string | null; openingMonths?: number | null; depreciateFrom?: string | null; custodian?: string | null; location?: string | null;
}
export interface AssetClassInput { code: string; name: string; assetAccount: string; accumulatedAccount: string | null; expenseAccount: string | null; depreciable: boolean; method: DepreciationMethod | null; lifeMonths: number | null; rate: string | null; tagPrefix: string; active?: boolean; expectedVersion?: number }
export interface AssetMoveInput { date: string; custodian?: string | null; location?: string | null; details?: (string | null)[] | null; note?: string | null; expectedVersion: number }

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
    /* an opening asset goes on from its first period in PAX */
    const from = a.depreciate_from ? day(a.depreciate_from) : day(a.in_service);
    const i = periods.findIndex((p) => p.start <= from && from <= p.end);
    return i < 0 ? -1 : i + (!a.depreciate_from && a.start_rule === 'next' ? 1 : 0);
  }
  /* the depreciation accumulated before PAX and the months it used */
  private opening(a: Row) { return { acc: new Decimal(a.opening_accumulated ?? 0), months: Number(a.opening_months ?? 0) }; }
  private terms(a: Row) { return { cost: String(a.cost), residual: String(a.residual), method: a.method as DepreciationMethod, lifeMonths: a.life_months === null ? null : Number(a.life_months), rate: a.rate === null ? null : String(a.rate) }; }

  async list(ctx: RequestContext, le: string) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const book = await this.finance.bookOf(r.db, le);
    const assets = await r.db.selectFrom('fin_assets').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    const classes = await r.db.selectFrom('fin_asset_classes').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    const moves = assets.length ? await r.db.selectFrom('fin_asset_moves').selectAll().where('asset_id', 'in', assets.map((a: Row) => a.id)).orderBy('date').orderBy('created_at').execute() : [];
    const deps = assets.length ? await r.db.selectFrom('fin_asset_depreciation').select(['asset_id', 'idx', 'period_end', 'amount', 'voucher_id']).where('asset_id', 'in', assets.map((a: Row) => a.id)).orderBy('period_end').execute() : [];
    const f = (x: Decimal.Value) => new Decimal(x).toFixed(book.decimals);
    return {
      book: { standard: book.standard, decimals: book.decimals }, defaults: ASSET_DEFAULTS[book.standard], can: { write: r.write },
      classes: classes.map((c: Row) => ({ id: fromBin(c.id), code: c.code as string, name: c.name as string, assetAccount: c.asset_account as string, accumulatedAccount: c.accumulated_account ?? null, expenseAccount: c.expense_account ?? null, depreciable: !!c.depreciable, method: c.method ?? null, lifeMonths: c.life_months === null ? null : Number(c.life_months), rate: c.rate === null ? null : new Decimal(c.rate).toString(), tagPrefix: c.tag_prefix as string, nextTag: assetTag(c.tag_prefix, Number(c.next_tag)), active: !!c.active, version: Number(c.version) })),
      items: assets.map((a: Row) => {
        const mine = deps.filter((d: Row) => fromBin(d.asset_id) === fromBin(a.id));
        const acc = mine.reduce((s, d: Row) => s.plus(d.amount), this.opening(a).acc);
        return {
          id: fromBin(a.id), code: a.code, name: a.name, category: a.category ?? null, assetAccount: a.asset_account, accumulatedAccount: a.accumulated_account, expenseAccount: a.expense_account, details: json<(string | null)[]>(a.details, []),
          cost: f(a.cost), residual: f(a.residual), method: a.method, lifeMonths: a.life_months === null ? null : Number(a.life_months), rate: a.rate === null ? null : new Decimal(a.rate).toString(), inService: day(a.in_service), startRule: a.start_rule,
          version: Number(a.version), state: a.state, disposedOn: a.disposed_on ? day(a.disposed_on) : null, disposalVoucherId: a.disposal_voucher_id ? fromBin(a.disposal_voucher_id) : null,
          classId: a.class_id ? fromBin(a.class_id) : null, tag: a.tag ?? null, depreciable: a.depreciable === undefined ? true : !!a.depreciable, custodian: a.custodian ?? null, location: a.location ?? null,
          openingAccumulated: f(a.opening_accumulated ?? 0), openingMonths: Number(a.opening_months ?? 0), depreciateFrom: a.depreciate_from ? day(a.depreciate_from) : null,
          moves: moves.filter((m: Row) => fromBin(m.asset_id) === fromBin(a.id)).map((m: Row) => ({ date: day(m.date), fromCustodian: m.from_custodian ?? null, toCustodian: m.to_custodian ?? null, fromLocation: m.from_location ?? null, toLocation: m.to_location ?? null, fromDetails: json<(string | null)[]>(m.from_details, []), toDetails: json<(string | null)[]>(m.to_details, []), note: m.note ?? null })),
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

  async create(ctx: RequestContext, le: string, b: AssetInput): Promise<{ id: string; tag: string | null }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    const book = await this.finance.bookOf(r.db, le);
    return r.db.transaction().execute((trx) => this.createIn(trx, ctx, le, r.me, book, b));
  }

  /* one asset inside a transaction (the paste import makes many at once, all or none) */
  private async createIn(trx: Kysely<any>, ctx: RequestContext, le: string, me: string, book: { standard: 'ir' | 'fr'; decimals: number }, b: AssetInput, path = ''): Promise<{ id: string; tag: string | null }> {
    const r = { db: trx };
    const at = (k: string) => `${path}${k}`;
    const depreciable = b.depreciable !== false;
    const cost = new Decimal(b.cost); const residual = new Decimal(b.residual);
    if (cost.lte(0) || cost.decimalPlaces() > book.decimals) throw invalid('cost', 'amount', 'A positive amount in the book currency');
    if (residual.lt(0) || residual.gte(cost) || residual.decimalPlaces() > book.decimals) throw invalid(at('residual'), 'range', 'A residual value below the cost');
    if (depreciable && b.method === 'straight' && !(Number.isInteger(b.lifeMonths) && b.lifeMonths! >= 1 && b.lifeMonths! <= 1200)) throw invalid(at('lifeMonths'), 'range', 'A life between 1 and 1200 months');
    if (depreciable && b.method === 'declining' && !(b.rate && new Decimal(b.rate).gt(0) && new Decimal(b.rate).lte(100))) throw invalid(at('rate'), 'range', 'A yearly rate above 0 and at most 100');
    if (depreciable && b.method !== 'straight' && b.method !== 'declining') throw invalid(at('method'), 'required', 'A depreciation method');
    await this.checkAccount(r.db, le, book.standard, b.assetAccount, 'balance', at('assetAccount'));
    if (depreciable) {
      await this.checkAccount(r.db, le, book.standard, b.accumulatedAccount, 'balance', at('accumulatedAccount'));
      await this.checkAccount(r.db, le, book.standard, b.expenseAccount, 'result', at('expenseAccount'));
    }
    /* an opening asset: what was depreciated before PAX, and the first period in PAX */
    const openAcc = new Decimal(b.openingAccumulated || 0); const openMonths = b.openingMonths ?? 0;
    const isOpening = openAcc.gt(0) || openMonths > 0 || !!b.depreciateFrom;
    if (isOpening) {
      const oi = openingIssue({ cost: cost.toString(), residual: residual.toString(), accumulated: openAcc.toString(), monthsUsed: openMonths, lifeMonths: depreciable && b.method === 'straight' ? b.lifeMonths : null, depreciable });
      if (oi) throw invalid(at(oi === 'accumulated' ? 'openingAccumulated' : 'openingMonths'), 'range', oi === 'accumulated' ? 'At most the depreciable amount' : 'At most the life');
      if (openAcc.decimalPlaces() > book.decimals) throw invalid(at('openingAccumulated'), 'amount', 'An amount in the book currency');
      if (!b.depreciateFrom || b.depreciateFrom < b.inService) throw invalid(at('depreciateFrom'), 'date', 'The first day in PAX, on or after the date in service');
    }
    if (await r.db.selectFrom('fin_assets').select('id').where('legal_entity_id', '=', toBin(le)).where('code', '=', b.code).executeTakeFirst()) throw invalid(at('code'), 'taken', 'This code is used by another asset');
    /* the tag: as written, else the class prefix and its next number */
    let tag = b.tag?.trim() || null;
    let cls: Row | undefined;
    if (b.classId) {
      cls = await r.db.selectFrom('fin_asset_classes').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(b.classId)).forUpdate().executeTakeFirst();
      if (!cls || !cls.active) throw invalid(at('classId'), 'unknown', 'An active class of this company');
      if (!tag) { tag = assetTag(cls.tag_prefix, Number(cls.next_tag)); await r.db.updateTable('fin_asset_classes').set((eb) => ({ next_tag: eb('next_tag', '+', 1) })).where('id', '=', cls!.id).execute(); }
    }
    if (tag && await r.db.selectFrom('fin_assets').select('id').where('legal_entity_id', '=', toBin(le)).where('tag', '=', tag).executeTakeFirst()) throw invalid(at('tag'), 'taken', 'This tag is on another asset');
    const id = uuidv7();
    await r.db.insertInto('fin_assets').values({ id: toBin(id), legal_entity_id: toBin(le), code: b.code, name: b.name, category: b.category ?? cls?.name ?? null, asset_account: b.assetAccount, accumulated_account: depreciable ? b.accumulatedAccount : '', expense_account: depreciable ? b.expenseAccount : '', details: JSON.stringify(b.details.slice(0, 4)), cost: cost.toString(), residual: residual.toString(),
      method: depreciable ? b.method : 'none', life_months: depreciable && b.method === 'straight' ? b.lifeMonths : null, rate: depreciable && b.method === 'declining' ? b.rate : null, in_service: b.inService, start_rule: b.startRule, state: 'active',
      class_id: cls ? cls.id : null, tag, depreciable, custodian: b.custodian?.trim() || null, location: b.location?.trim() || null, opening_accumulated: openAcc.toString(), opening_months: openMonths, depreciate_from: isOpening ? b.depreciateFrom : null, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(trx, ctx, { action: 'finance.asset.created', objectModule: 'finance', objectType: 'asset', objectId: id, changes: { ...b, tag } });
    return { id, tag };
  }

  /* ---------------------------------------------------------------- F-10a: classes, moves, the paste import */
  async saveClass(ctx: RequestContext, le: string, id: string | null, b: AssetClassInput): Promise<{ id: string }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    const book = await this.finance.bookOf(r.db, le);
    await this.checkAccount(r.db, le, book.standard, b.assetAccount, 'balance', 'assetAccount');
    if (b.depreciable) {
      if (!b.accumulatedAccount || !b.expenseAccount || !b.method) throw invalid(!b.method ? 'method' : !b.accumulatedAccount ? 'accumulatedAccount' : 'expenseAccount', 'required', 'A depreciated class needs its accounts and method');
      await this.checkAccount(r.db, le, book.standard, b.accumulatedAccount, 'balance', 'accumulatedAccount');
      await this.checkAccount(r.db, le, book.standard, b.expenseAccount, 'result', 'expenseAccount');
      if (b.method === 'straight' && !(Number.isInteger(b.lifeMonths) && b.lifeMonths! >= 1 && b.lifeMonths! <= 1200)) throw invalid('lifeMonths', 'range', 'A life between 1 and 1200 months');
      if (b.method === 'declining' && !(b.rate && new Decimal(b.rate).gt(0) && new Decimal(b.rate).lte(100))) throw invalid('rate', 'range', 'A yearly rate above 0 and at most 100');
    }
    if (!/^[A-Za-z0-9]{1,12}$/.test(b.tagPrefix)) throw invalid('tagPrefix', 'format', 'Letters and digits, at most 12');
    const dup = await r.db.selectFrom('fin_asset_classes').select('id').where('legal_entity_id', '=', toBin(le)).where('code', '=', b.code).executeTakeFirst();
    if (dup && (!id || fromBin(dup.id) !== id)) throw invalid('code', 'taken', 'This code is used by another class');
    const values = { code: b.code, name: b.name, asset_account: b.assetAccount, accumulated_account: b.depreciable ? b.accumulatedAccount : null, expense_account: b.depreciable ? b.expenseAccount : null, depreciable: b.depreciable, method: b.depreciable ? b.method : null, life_months: b.depreciable && b.method === 'straight' ? b.lifeMonths : null, rate: b.depreciable && b.method === 'declining' ? b.rate : null, tag_prefix: b.tagPrefix, active: b.active ?? true, updated_by: toBin(r.me) };
    const cid = id ?? uuidv7();
    await r.db.transaction().execute(async (trx) => {
      if (id) {
        const u = await trx.updateTable('fin_asset_classes').set((eb) => ({ ...values, version: eb('version', '+', 1) })).where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(id)).where('version', '=', b.expectedVersion ?? -1).executeTakeFirst();
        if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      } else await trx.insertInto('fin_asset_classes').values({ id: toBin(cid), legal_entity_id: toBin(le), ...values, next_tag: 1, created_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: id ? 'finance.asset-class.update' : 'finance.asset-class.create', objectModule: 'finance', objectType: 'asset-class', objectId: cid, changes: { ...b } });
    });
    return { id: cid };
  }

  /* hand an asset to another custodian, place or cost centre; the history keeps every move, and the depreciation of
     later periods goes to the new cost centre */
  async move(ctx: RequestContext, id: string, b: AssetMoveInput): Promise<void> {
    const a = await this.finance.tenantDb(ctx).selectFrom('fin_assets').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!a) throw new ProblemException(404, 'not-found', 'Not found');
    const le = fromBin(a.legal_entity_id);
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    if (a.state !== 'active') throw new ProblemException(409, 'invalid-state', 'The asset is disposed');
    if (Number(a.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const from = { custodian: a.custodian ?? null, location: a.location ?? null, details: json<(string | null)[]>(a.details, []) };
    const to = { custodian: b.custodian === undefined ? from.custodian : b.custodian?.trim() || null, location: b.location === undefined ? from.location : b.location?.trim() || null, details: b.details ? [0, 1, 2, 3].map((i) => b.details?.[i]?.trim() || null) : from.details };
    if (to.custodian === from.custodian && to.location === from.location && JSON.stringify(to.details.slice(0, 4)) === JSON.stringify([0, 1, 2, 3].map((i) => from.details[i] ?? null))) throw invalid('custodian', 'same', 'Nothing changes');
    await r.db.transaction().execute(async (trx) => {
      const u = await trx.updateTable('fin_assets').set((eb) => ({ custodian: to.custodian, location: to.location, details: JSON.stringify(to.details), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', a.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await trx.insertInto('fin_asset_moves').values({ id: toBin(uuidv7()), asset_id: a.id, legal_entity_id: a.legal_entity_id, date: b.date, from_custodian: from.custodian, to_custodian: to.custodian, from_location: from.location, to_location: to.location, from_details: JSON.stringify(from.details), to_details: JSON.stringify(to.details), note: b.note?.trim() || null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.asset.moved', objectModule: 'finance', objectType: 'asset', objectId: id, changes: { date: b.date, from, to, note: b.note ?? null } });
    });
  }

  /* opening assets pasted from a spreadsheet: each row's class gives its accounts and method; all are made, or none */
  async importOpening(ctx: RequestContext, le: string, b: { rows: PastedAsset[]; depreciateFrom: string }): Promise<{ created: number }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    const book = await this.finance.bookOf(r.db, le);
    const classes = new Map((await r.db.selectFrom('fin_asset_classes').selectAll().where('legal_entity_id', '=', toBin(le)).where('active', '=', true).execute()).map((c: Row) => [c.code as string, c]));
    for (const [i, x] of b.rows.entries()) if (!classes.has(x.cls)) throw invalid(`rows.${i}.class`, 'unknown', `Row ${i + 1}: no active class "${x.cls}"`);
    return r.db.transaction().execute(async (trx) => {
      for (const [i, x] of b.rows.entries()) {
        const c = classes.get(x.cls)!;
        const inService = x.inService > b.depreciateFrom ? b.depreciateFrom : x.inService;
        await this.createIn(trx, ctx, le, r.me, book, { code: x.code, name: x.name, category: null, classId: fromBin(c.id), assetAccount: c.asset_account, accumulatedAccount: c.accumulated_account ?? '', expenseAccount: c.expense_account ?? '', details: [], cost: x.cost, residual: '0',
          method: (c.method ?? 'straight') as DepreciationMethod, lifeMonths: c.life_months === null ? null : Number(c.life_months), rate: c.rate === null ? null : String(c.rate), inService, startRule: 'same', depreciable: !!c.depreciable,
          openingAccumulated: x.accumulated, openingMonths: x.monthsUsed, depreciateFrom: b.depreciateFrom, custodian: x.custodian, location: x.location }, `rows.${i}.`);
      }
      return { created: b.rows.length };
    });
  }

  /* book the depreciation of every due period through a date: one voucher per period for every asset due in it */
  async bookThrough(ctx: RequestContext, le: string, through: string): Promise<{ vouchers: number; lines: number; closed: number; waiting: number }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    const book = await this.finance.bookOf(r.db, le);
    const periods = await this.periods(r.db, le);
    const assets = (await r.db.selectFrom('fin_assets').selectAll().where('legal_entity_id', '=', toBin(le)).where('state', '=', 'active').orderBy('code').execute()).filter((a: Row) => a.depreciable === undefined || !!a.depreciable);
    const byPeriod = new Map<string, { asset: Row; idx: number; amount: string }[]>();
    let closed = 0; let waiting = 0;
    for (const a of assets as Row[]) {
      const first = this.firstIndex(periods, a);
      if (first < 0 || first >= periods.length) { waiting++; continue; }
      const done = await r.db.selectFrom('fin_asset_depreciation').select(['period_end', 'amount']).where('asset_id', '=', a.id).execute();
      const booked = new Set(done.map((d: Row) => day(d.period_end)));
      let acc = done.reduce((s, d: Row) => s.plus(d.amount), this.opening(a).acc);
      for (let i = first; i < periods.length; i++) {
        const p = periods[i]!;
        if (p.end > through) break;
        const idx = i - first + this.opening(a).months;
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
    let acc = done.reduce((s, d: Row) => s.plus(d.amount), this.opening(a).acc);
    const depreciable = a.depreciable === undefined || !!a.depreciable;
    if (first >= 0 && depreciable) for (let i = first; i < periods.length && periods[i]!.end < b.date; i++) {
      if (booked.has(periods[i]!.end)) continue;
      if (!new Decimal(nextDepreciation(this.terms(a), i - first + this.opening(a).months, acc.toString(), book.decimals)).isZero()) throw new ProblemException(409, 'depreciation-due', `Book the depreciation through ${periods[i]!.end} first`);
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
