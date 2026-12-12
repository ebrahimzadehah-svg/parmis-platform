/* Fixed assets and depreciation, step F-6c (ADR-073). The register (accounts, cost, residual, straight line over a life
   in months or declining balance at a yearly rate, the date of entering service), booking depreciation through a date
   (one system voucher per period of the book for every asset due in it, each asset and period once, in order: a closed
   period stops that asset and is reported, a period whose year is not opened waits) and the disposal (sale or scrap:
   only once the depreciation of the earlier periods is booked; the cost and the accumulated depreciation leave the
   books, the proceeds come in, the difference is a gain or a loss). The purchase itself is booked by an invoice or the
   treasury on the asset account. Rights: reading with any finance right, the rest with finance.voucher.write.
   Rules: @pax/domain fixed-assets.ts.
   F-10b (FA-06/07/08/09/11/12): depreciation is planned by assetPlan (@pax/domain asset-life.ts) from what is booked and
   what happened to the asset since: improvements, a change of method at the start of a year, idleness, the units of
   each period; an asset leaves the books by sale, scrap, theft, fire, donation or exchange; the card and the
   roll-forward. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { assetPlan, assetTag, detailsAt, depreciationLines, effectiveFrom, exitLines, idleIssue, openingIssue, postable, rollForward, type AssetLine, type DepreciationMethod, type ExitReason, type LifeBooked, type LifeEvent, type LifeIdle, type LifeMethod, type LifePlan, type PastedAsset, localDay } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => String(v).slice(0, 10);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const invalid = (path: string, message: string, title: string) => new ProblemException(400, 'validation', title, {}, [{ path, message }]);
export const ASSET_DEFAULTS = { ir: { gain: '621102', loss: '621102' }, fr: { gain: null, loss: null } } as const;
/* the day where the company is (ledger audit A-07b) */
const today = (country: string) => localDay(country);

export interface AssetInput {
  code: string; name: string; category: string | null; assetAccount: string; accumulatedAccount: string; expenseAccount: string; details: (string | null)[]; cost: string; residual: string; method: DepreciationMethod | 'units'; lifeMonths: number | null; rate: string | null; inService: string; startRule: 'same' | 'next';
  /* F-10b: units of production, the total units of the asset's life */
  unitsTotal?: string | null;
  /* F-10a: class and tag, land (not depreciated), an opening asset, custodian and location */
  classId?: string | null; tag?: string | null; depreciable?: boolean; openingAccumulated?: string | null; openingMonths?: number | null; depreciateFrom?: string | null; custodian?: string | null; location?: string | null;
}
export interface AssetClassInput { code: string; name: string; assetAccount: string; accumulatedAccount: string | null; expenseAccount: string | null; depreciable: boolean; method: DepreciationMethod | null; lifeMonths: number | null; rate: string | null; tagPrefix: string; active?: boolean; expectedVersion?: number }
export interface ExitInput {
  date: string; reason?: ExitReason; proceeds: string; proceedsAccount: string | null; proceedsDetail?: string | null; gainAccount: string; lossAccount: string; note?: string | null; expectedVersion: number;
  /* an exchange: the asset received (its class gives its accounts) at its fair value, and the cash paid or received */
  received?: { code: string; name: string; classId: string; value: string } | null;
  cash?: { amount: string; direction: 'in' | 'out'; account: string; detail?: string | null } | null;
}
export interface ImprovementInput { date: string; amount: string; voucher: boolean; creditAccount: string | null; creditDetail?: string | null; lifeAdd: number; note?: string | null; expectedVersion: number }
export interface ChangeInput { date: string; method: LifeMethod; lifeMonths: number | null; rate: string | null; units: string | null; note?: string | null; expectedVersion: number }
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
  private depreciable(a: Row) { return (a.depreciable === undefined || !!a.depreciable) && a.method !== 'none'; }
  /* the plan of one asset: what is booked, then what would be booked now, over the periods from its first one */
  private async plan(db: Kysely<any>, periods: { start: string; end: string; open: boolean }[], a: Row, decimals: number): Promise<{ plan: LifePlan; first: number; events: Row[]; booked: Row[]; units: Row[] }> {
    const events = await db.selectFrom('fin_asset_events').selectAll().where('asset_id', '=', a.id).orderBy('effective_from').orderBy('created_at').execute() as Row[];
    const booked = await db.selectFrom('fin_asset_depreciation').selectAll().where('asset_id', '=', a.id).orderBy('period_end').execute() as Row[];
    const units = await db.selectFrom('fin_asset_units').selectAll().where('asset_id', '=', a.id).orderBy('period_end').execute() as Row[];
    const first = this.firstIndex(periods, a);
    const asset = { cost: String(a.cost), residual: String(a.residual), method: a.method as LifeMethod, lifeMonths: a.life_months === null ? null : Number(a.life_months), rate: a.rate === null ? null : String(a.rate), unitsTotal: a.units_total == null ? null : String(a.units_total), openingAccumulated: String(a.opening_accumulated ?? 0), openingMonths: Number(a.opening_months ?? 0) };
    const lifeEvents: LifeEvent[] = events.filter((e) => e.kind !== 'idle').map((e): LifeEvent => e.kind === 'improvement'
      ? { kind: 'improvement', effectiveFrom: day(e.effective_from), amount: String(e.amount), lifeAdd: Number(e.life_add ?? 0) }
      : { kind: 'change', effectiveFrom: day(e.effective_from), method: e.method, lifeMonths: e.life_months === null ? null : Number(e.life_months), rate: e.rate === null ? null : String(e.rate), units: e.units === null ? null : String(e.units) });
    const idles: LifeIdle[] = events.filter((e) => e.kind === 'idle').map((e) => ({ from: day(e.date), to: e.idle_to ? day(e.idle_to) : null }));
    const bk = new Map<string, LifeBooked>(booked.map((d) => [day(d.period_end), { amount: String(d.amount), factor: String(d.factor ?? 1), units: d.units == null ? null : String(d.units) }]));
    const um = new Map<string, string>(units.map((u) => [day(u.period_end), String(u.units)]));
    const span = first < 0 ? [] : periods.slice(first).map((p) => ({ start: p.start, end: p.end }));
    return { plan: assetPlan(asset, span, lifeEvents, idles, bk, um, decimals), first, events, booked, units };
  }
  /* an asset of this company the user may write, as it is now */
  private async writable(ctx: RequestContext, id: string, expectedVersion?: number) {
    const a = await this.finance.tenantDb(ctx).selectFrom('fin_assets').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!a) throw new ProblemException(404, 'not-found', 'Not found');
    const le = fromBin(a.legal_entity_id);
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    if (a.state !== 'active') throw new ProblemException(409, 'invalid-state', 'The asset is disposed');
    if (expectedVersion !== undefined && Number(a.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const book = await this.finance.bookOf(r.db, le);
    return { a, le, r, book };
  }

  async list(ctx: RequestContext, le: string) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const book = await this.finance.bookOf(r.db, le);
    const assets = await r.db.selectFrom('fin_assets').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    const classes = await r.db.selectFrom('fin_asset_classes').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    const moves = assets.length ? await r.db.selectFrom('fin_asset_moves').selectAll().where('asset_id', 'in', assets.map((a: Row) => a.id)).orderBy('date').orderBy('created_at').execute() : [];
    const deps = assets.length ? await r.db.selectFrom('fin_asset_depreciation').select(['asset_id', 'idx', 'period_end', 'amount', 'voucher_id']).where('asset_id', 'in', assets.map((a: Row) => a.id)).orderBy('period_end').execute() : [];
    const events = assets.length ? await r.db.selectFrom('fin_asset_events').select(['asset_id', 'kind', 'amount', 'idle_to']).where('asset_id', 'in', assets.map((a: Row) => a.id)).execute() as Row[] : [];
    const f = (x: Decimal.Value) => new Decimal(x).toFixed(book.decimals);
    return {
      book: { standard: book.standard, decimals: book.decimals }, defaults: ASSET_DEFAULTS[book.standard], can: { write: r.write },
      classes: classes.map((c: Row) => ({ id: fromBin(c.id), code: c.code as string, name: c.name as string, assetAccount: c.asset_account as string, accumulatedAccount: c.accumulated_account ?? null, expenseAccount: c.expense_account ?? null, depreciable: !!c.depreciable, method: c.method ?? null, lifeMonths: c.life_months === null ? null : Number(c.life_months), rate: c.rate === null ? null : new Decimal(c.rate).toString(), tagPrefix: c.tag_prefix as string, nextTag: assetTag(c.tag_prefix, Number(c.next_tag)), active: !!c.active, version: Number(c.version) })),
      items: assets.map((a: Row) => {
        const mine = deps.filter((d: Row) => fromBin(d.asset_id) === fromBin(a.id));
        const acc = mine.reduce((s, d: Row) => s.plus(d.amount), this.opening(a).acc);
        const ev = events.filter((e) => fromBin(e.asset_id) === fromBin(a.id));
        const cost = ev.filter((e) => e.kind === 'improvement').reduce((t: Decimal, e) => t.plus(e.amount), new Decimal(a.cost));
        return {
          id: fromBin(a.id), code: a.code, name: a.name, category: a.category ?? null, assetAccount: a.asset_account, accumulatedAccount: a.accumulated_account, expenseAccount: a.expense_account, details: json<(string | null)[]>(a.details, []),
          cost: f(a.cost), residual: f(a.residual), method: a.method, lifeMonths: a.life_months === null ? null : Number(a.life_months), rate: a.rate === null ? null : new Decimal(a.rate).toString(), inService: day(a.in_service), startRule: a.start_rule,
          version: Number(a.version), state: a.state, disposedOn: a.disposed_on ? day(a.disposed_on) : null, disposalVoucherId: a.disposal_voucher_id ? fromBin(a.disposal_voucher_id) : null,
          classId: a.class_id ? fromBin(a.class_id) : null, tag: a.tag ?? null, depreciable: a.depreciable === undefined ? true : !!a.depreciable, custodian: a.custodian ?? null, location: a.location ?? null,
          openingAccumulated: f(a.opening_accumulated ?? 0), openingMonths: Number(a.opening_months ?? 0), depreciateFrom: a.depreciate_from ? day(a.depreciate_from) : null,
          moves: moves.filter((m: Row) => fromBin(m.asset_id) === fromBin(a.id)).map((m: Row) => ({ date: day(m.date), fromCustodian: m.from_custodian ?? null, toCustodian: m.to_custodian ?? null, fromLocation: m.from_location ?? null, toLocation: m.to_location ?? null, fromDetails: json<(string | null)[]>(m.from_details, []), toDetails: json<(string | null)[]>(m.to_details, []), note: m.note ?? null })),
          unitsTotal: a.units_total == null ? null : new Decimal(a.units_total).toString(), exitReason: a.exit_reason ?? null, idle: ev.some((e) => e.kind === 'idle' && !e.idle_to), improvements: ev.filter((e) => e.kind === 'improvement').length,
          costNow: f(cost), accumulated: f(acc), bookValue: f(cost.minus(acc)), periods: mine.length, lastPeriod: mine.length ? day(mine.at(-1)!.period_end) : null,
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
    if (depreciable && b.method === 'units' && !(b.unitsTotal && new Decimal(b.unitsTotal).gt(0))) throw invalid(at('unitsTotal'), 'range', 'The units of the whole life, above 0');
    if (depreciable && b.method !== 'straight' && b.method !== 'declining' && b.method !== 'units') throw invalid(at('method'), 'required', 'A depreciation method');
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
      if (oi) throw invalid(at(oi === 'accumulated' ? 'openingAccumulated' : 'openingMonths'), oi === 'exhausted' ? 'exhausted' : 'range', oi === 'accumulated' ? 'At most the depreciable amount' : oi === 'exhausted' ? 'The life is used up but an amount is left to depreciate: correct the accumulated depreciation or give the life that is left' : 'At most the life');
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
      method: depreciable ? b.method : 'none', life_months: depreciable && b.method === 'straight' ? b.lifeMonths : null, rate: depreciable && b.method === 'declining' ? b.rate : null, units_total: depreciable && b.method === 'units' ? b.unitsTotal : null, in_service: b.inService, start_rule: b.startRule, state: 'active',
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
    /* F-10c (AUD-008 FA-05): a new cost centre acts from the period of its date; a period already booked keeps its voucher,
       so a change dated in it is refused (custody and place alone may be dated anytime) */
    if (JSON.stringify(to.details.slice(0, 4)) !== JSON.stringify([0, 1, 2, 3].map((i) => from.details[i] ?? null))) {
      const last = await r.db.selectFrom('fin_asset_depreciation').select('period_end').where('asset_id', '=', a.id).orderBy('period_end', 'desc').executeTakeFirst() as Row | undefined;
      if (last && b.date <= day(last.period_end)) throw invalid('date', 'booked', `Depreciation is booked through ${day(last.period_end)}: date the new cost centre after it, or correct the booked periods with a voucher`);
    }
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
  async bookThrough(ctx: RequestContext, le: string, through: string): Promise<{ vouchers: number; lines: number; closed: number; waiting: number; unitsMissing: number }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    const book = await this.finance.bookOf(r.db, le);
    const periods = await this.periods(r.db, le);
    const assets = (await r.db.selectFrom('fin_assets').selectAll().where('legal_entity_id', '=', toBin(le)).where('state', '=', 'active').orderBy('code').execute()).filter((a: Row) => this.depreciable(a));
    const byPeriod = new Map<string, { asset: Row; idx: number; amount: string; factor: string; units: string | null }[]>();
    let closed = 0; let waiting = 0; let unitsMissing = 0;
    const open = new Map(periods.map((p) => [p.end, p.open]));
    /* F-10c: each period's depreciation goes to the details of its date */
    const moves = assets.length ? await r.db.selectFrom('fin_asset_moves').select(['asset_id', 'date', 'from_details', 'to_details', 'created_at']).where('asset_id', 'in', (assets as Row[]).map((a) => a.id)).orderBy('date').orderBy('created_at').execute() as Row[] : [];
    const movesOf = (a: Row) => moves.filter((m) => fromBin(m.asset_id) === fromBin(a.id)).map((m) => ({ date: day(m.date), fromDetails: json<(string | null)[]>(m.from_details, []), toDetails: json<(string | null)[]>(m.to_details, []) }));
    for (const a of assets as Row[]) {
      const { plan, first } = await this.plan(r.db, periods, a, book.decimals);
      if (first < 0 || first >= periods.length) { waiting++; continue; }
      let stopped = false;
      for (const [k, x] of plan.rows.entries()) {
        if (x.end > through) { stopped = true; break; }
        if (x.booked) continue;
        if (!open.get(x.end)) { closed++; stopped = true; break; }
        /* a period of units of production with no units used books nothing */
        if (new Decimal(x.amount).isZero()) continue;
        byPeriod.set(x.end, [...(byPeriod.get(x.end) ?? []), { asset: a, idx: k + Number(a.opening_months ?? 0), amount: x.amount, factor: x.factor, units: x.units }]);
      }
      if (!stopped && plan.stop === 'units-missing' && plan.stopAt! <= through) unitsMissing++;
      if (!stopped && plan.stop === 'end' && periods.at(-1)!.end < through) waiting++;
    }
    let vouchers = 0; let lines = 0;
    for (const [end, items] of [...byPeriod.entries()].sort(([x], [y]) => x.localeCompare(y))) {
      const text = book.standard === 'ir' ? `استهلاک دارایی‌های ثابت تا ${end}` : `Dotations aux amortissements au ${end}`;
      const all: AssetLine[] = items.flatMap((x) => depreciationLines(x.amount, { account: x.asset.expense_account, details: detailsAt(end, movesOf(x.asset), json<(string | null)[]>(x.asset.details, [])) }, x.asset.accumulated_account, `${x.asset.code} · ${x.asset.name}`.slice(0, 500)));
      const n = Number(((await r.db.selectFrom('fin_vouchers').select((eb: any) => eb.fn.countAll().as('n')).where('legal_entity_id', '=', toBin(le)).where('source_type', '=', 'depreciation').where('source_key', 'like', `${end}:%`).executeTakeFirst()) as { n: number }).n);
      await r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
        /* F-9m (audit AU-A1): the assets are locked and read again; one disposed (or booked) meanwhile is left out */
        const ids = [...new Set(items.map((x) => fromBin(x.asset.id)))].sort();
        const live = new Set((await trx.selectFrom('fin_assets').select('id').where('id', 'in', ids.map(toBin)).where('state', '=', 'active').orderBy('id').forUpdate().execute()).map((x: Row) => fromBin(x.id)));
        const already = new Set((await trx.selectFrom('fin_asset_depreciation').select('asset_id').where('asset_id', 'in', ids.map(toBin)).where('period_end', '=', end).execute()).map((x: Row) => fromBin(x.asset_id)));
        if (items.some((x) => !live.has(fromBin(x.asset.id)) || already.has(fromBin(x.asset.id)))) throw new ProblemException(409, 'version-conflict', 'An asset was disposed or depreciated meanwhile: run again');
        const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: end, description: text, reference: null, lines: all, sourceType: 'depreciation', sourceKey: `${end}:${n}` });
        for (const x of items) await trx.insertInto('fin_asset_depreciation').values({ id: toBin(uuidv7()), asset_id: x.asset.id, idx: x.idx, period_end: end, amount: x.amount, factor: x.factor, units: x.units, voucher_id: toBin(vid), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      });
      vouchers++; lines += items.length;
    }
    await this.audit.record(r.db, ctx, { action: 'finance.depreciation.booked', objectModule: 'finance', objectType: 'asset', objectId: le, changes: { through, vouchers, lines, closed, waiting, unitsMissing } });
    return { vouchers, lines, closed, waiting, unitsMissing };
  }

  /* the asset leaves the books (FA-01, FA-11): sale or scrap, theft or fire (with an insurance claim as proceeds), a
     donation, or an exchange for another asset (made here, at its fair value, from its class) with cash either way */
  async dispose(ctx: RequestContext, id: string, b: ExitInput): Promise<{ voucherId: string; result: string; receivedId: string | null }> {
    const { a, le, r, book } = await this.writable(ctx, id, b.expectedVersion);
    const reason: ExitReason = b.reason ?? (new Decimal(b.proceeds).gt(0) ? 'sale' : 'scrap');
    const money = (v: string, path: string) => { const x = new Decimal(v); if (x.lt(0) || x.decimalPlaces() > book.decimals) throw invalid(path, 'amount', 'An amount in the book currency'); return x; };
    const proceeds = money(b.proceeds, 'proceeds');
    if (reason === 'donation' && proceeds.gt(0)) throw invalid('proceeds', 'range', 'A donation brings nothing in');
    if (proceeds.gt(0)) { if (!b.proceedsAccount) throw invalid('proceedsAccount', 'required', 'Where the proceeds go'); await this.checkAccount(r.db, le, book.standard, b.proceedsAccount, 'balance', 'proceedsAccount'); }
    await this.checkAccount(r.db, le, book.standard, b.gainAccount, 'result', 'gainAccount');
    await this.checkAccount(r.db, le, book.standard, b.lossAccount, 'result', 'lossAccount');
    if (b.date < day(a.in_service)) throw invalid('date', 'date', 'On or after the date in service');
    /* an exchange: the asset received and the cash */
    let cls: Row | undefined;
    if (reason === 'exchange') {
      if (!b.received) throw invalid('received', 'required', 'The asset received');
      cls = await r.db.selectFrom('fin_asset_classes').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(b.received.classId)).executeTakeFirst() as Row | undefined;
      if (!cls?.active) throw invalid('received.classId', 'unknown', 'An active class of this company');
      if (money(b.received.value, 'received.value').lte(0)) throw invalid('received.value', 'amount', 'Its fair value, above 0');
    } else if (b.received || b.cash) throw invalid('reason', 'exchange', 'Only an exchange receives an asset');
    if (b.cash) { money(b.cash.amount, 'cash.amount'); await this.checkAccount(r.db, le, book.standard, b.cash.account, 'balance', 'cash.account'); }
    /* the depreciation of every period ended before the date is booked first */
    const periods = await this.periods(r.db, le);
    const { plan, booked } = this.depreciable(a) ? await this.plan(r.db, periods, a, book.decimals) : { plan: null, booked: [] as Row[] };
    if (plan) {
      const due = plan.rows.find((x) => !x.booked && x.end < b.date && !new Decimal(x.amount).isZero());
      if (due) throw new ProblemException(409, 'depreciation-due', `Book the depreciation through ${due.end} first`);
      if (plan.stop === 'units-missing' && plan.stopAt! < b.date) throw new ProblemException(409, 'units-due', `Enter the units of ${plan.stopAt} and book its depreciation first`);
    }
    const acc = booked.reduce((t, d: Row) => t.plus(d.amount), this.opening(a).acc);
    const improvements = await r.db.selectFrom('fin_asset_events').select('amount').where('asset_id', '=', a.id).where('kind', '=', 'improvement').execute();
    const cost = improvements.reduce((t, e: Row) => t.plus(e.amount), new Decimal(a.cost));
    const labels = { ir: { sale: 'فروش', scrap: 'اسقاط', theft: 'سرقت', fire: 'آتش‌سوزی', donation: 'اهدا', exchange: 'معاوضه' }, fr: { sale: 'Cession', scrap: 'Mise au rebut', theft: 'Vol', fire: 'Sinistre', donation: 'Don', exchange: 'Échange' } }[book.standard];
    const text = book.standard === 'ir' ? `${labels[reason]} دارایی ${a.code} · ${a.name}` : `${labels[reason]} de l'immobilisation ${a.code} · ${a.name}`;
    const incoming = [
      ...(proceeds.gt(0) ? [{ account: b.proceedsAccount!, amount: proceeds.toString(), details: [b.proceedsDetail ?? null] }] : []),
      ...(cls ? [{ account: cls.asset_account as string, amount: b.received!.value }] : []),
      ...(b.cash?.direction === 'in' ? [{ account: b.cash.account, amount: b.cash.amount, details: [b.cash.detail ?? null] }] : []),
    ];
    const outgoing = b.cash?.direction === 'out' ? [{ account: b.cash.account, amount: b.cash.amount, details: [b.cash.detail ?? null] }] : [];
    const d = exitLines({ cost: cost.toString(), accumulated: acc.toString(), assetAccount: a.asset_account, accumulatedAccount: a.accumulated_account || a.asset_account, gainAccount: b.gainAccount, lossAccount: b.lossAccount, incoming, outgoing }, book.decimals, text.slice(0, 500));
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      /* F-9m (audit AU-A1): the asset is locked; a depreciation booked since it was read stops the exit (run it again) */
      await trx.selectFrom('fin_assets').select('id').where('id', '=', a.id).forUpdate().executeTakeFirst();
      const nowBooked = Number((await trx.selectFrom('fin_asset_depreciation').select((eb: any) => eb.fn.countAll().as('n')).where('asset_id', '=', a.id).executeTakeFirst() as Row)?.n ?? 0);
      if (plan && nowBooked !== booked.length) throw new ProblemException(409, 'version-conflict', 'Its depreciation changed meanwhile: try again');
      let receivedId: string | null = null;
      if (cls) receivedId = (await this.createIn(trx, ctx, le, r.me, book, { code: b.received!.code, name: b.received!.name, category: null, classId: fromBin(cls.id), assetAccount: cls.asset_account, accumulatedAccount: cls.accumulated_account ?? '', expenseAccount: cls.expense_account ?? '', details: json<(string | null)[]>(a.details, []), cost: b.received!.value, residual: '0',
        method: (cls.method ?? 'straight') as DepreciationMethod, lifeMonths: cls.life_months === null ? null : Number(cls.life_months), rate: cls.rate === null ? null : String(cls.rate), inService: b.date, startRule: 'next', depreciable: !!cls.depreciable, custodian: a.custodian ?? null, location: a.location ?? null }, 'received.')).id;
      const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: b.date, description: text.slice(0, 1000), reference: a.code, lines: d.lines, sourceType: 'asset-disposal', sourceKey: id });
      const n = await trx.updateTable('fin_assets').set((eb) => ({ state: 'disposed', disposed_on: b.date, disposal_voucher_id: toBin(vid), exit_reason: reason, exit_note: b.note?.trim() || null, exchanged_for: receivedId ? toBin(receivedId) : null, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', a.id).where('version', '=', b.expectedVersion).where('state', '=', 'active').executeTakeFirst();
      if (!Number(n.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await this.audit.record(trx, ctx, { action: 'finance.asset.disposed', objectModule: 'finance', objectType: 'asset', objectId: id, changes: { date: b.date, reason, proceeds: proceeds.toString(), result: d.result, voucher: vid, received: receivedId, cash: b.cash ?? null } });
      return { voucherId: vid, result: d.result, receivedId };
    });
  }

  /* ---------------------------------------------------------------- F-10b: what happens to an asset in its life */
  private lastBooked(booked: Row[]) { return booked.length ? day(booked.at(-1)!.period_end) : null; }

  /* FA-06: a cost after acquisition that adds to the asset (a major repair, an extension): a voucher on the asset account
     against the account given (or none, when an invoice booked it already); from the next period not booked, what is
     left is spread over the life left, with the months it adds */
  async improve(ctx: RequestContext, id: string, b: ImprovementInput): Promise<{ id: string; voucherId: string | null; effectiveFrom: string }> {
    const { a, le, r, book } = await this.writable(ctx, id, b.expectedVersion);
    const amount = new Decimal(b.amount);
    if (amount.lte(0) || amount.decimalPlaces() > book.decimals) throw invalid('amount', 'amount', 'A positive amount in the book currency');
    if (b.date < day(a.in_service)) throw invalid('date', 'date', 'On or after the date in service');
    if (!Number.isInteger(b.lifeAdd) || b.lifeAdd < 0 || b.lifeAdd > 600) throw invalid('lifeAdd', 'range', 'Between 0 and 600 months');
    if (b.voucher) {
      if (!b.creditAccount) throw invalid('creditAccount', 'required', 'The account credited');
      const c = await r.db.selectFrom('fin_accounts').select(['active']).where('legal_entity_id', '=', toBin(le)).where('code', '=', b.creditAccount).executeTakeFirst();
      if (!c?.active || !postable(b.creditAccount, book.standard)) throw invalid('creditAccount', 'unknown', 'An active account of the last level');
    }
    const periods = await this.periods(r.db, le);
    const booked = await r.db.selectFrom('fin_asset_depreciation').select('period_end').where('asset_id', '=', a.id).orderBy('period_end').execute() as Row[];
    const from = effectiveFrom(b.date, periods, this.lastBooked(booked), true);
    if (!from) throw invalid('date', 'period', 'A day in a period of the book');
    const eid = uuidv7();
    return r.db.transaction().execute(async (trx) => {
      let vid: string | null = null;
      if (b.voucher) {
        const text = book.standard === 'ir' ? `افزایش بهای دارایی ${a.code} · ${a.name}` : `Dépense immobilisée sur ${a.code} · ${a.name}`;
        vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: b.date, description: (b.note?.trim() || text).slice(0, 1000), reference: a.code, sourceType: 'asset-improvement', sourceKey: eid, lines: [
          { account: a.asset_account, details: [null, null, null, null], debit: amount.toFixed(book.decimals), credit: '0', description: text.slice(0, 500) },
          { account: b.creditAccount!, details: [b.creditDetail?.trim() || null, null, null, null], debit: '0', credit: amount.toFixed(book.decimals), description: text.slice(0, 500) },
        ] });
      }
      await trx.insertInto('fin_asset_events').values({ id: toBin(eid), asset_id: a.id, legal_entity_id: a.legal_entity_id, kind: 'improvement', date: b.date, effective_from: from, amount: amount.toString(), credit_account: b.voucher ? b.creditAccount : null, credit_detail: b.voucher ? b.creditDetail?.trim() || null : null, life_add: b.lifeAdd, voucher_id: vid ? toBin(vid) : null, note: b.note?.trim() || null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.bump(trx, a, b.expectedVersion, r.me);
      await this.audit.record(trx, ctx, { action: 'finance.asset.improved', objectModule: 'finance', objectType: 'asset', objectId: id, changes: { ...b, effectiveFrom: from, voucher: vid } });
      return { id: eid, voucherId: vid, effectiveFrom: from };
    });
  }

  private async bump(trx: Kysely<any>, a: Row, version: number, me: string) {
    const u = await trx.updateTable('fin_assets').set((eb) => ({ updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', a.id).where('version', '=', version).where('state', '=', 'active').executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
  }

  /* FA-08: a new method, life or rate, only from the first day of a fiscal year with nothing of that year booked */
  async change(ctx: RequestContext, id: string, b: ChangeInput): Promise<{ id: string }> {
    const { a, le, r } = await this.writable(ctx, id, b.expectedVersion);
    if (!this.depreciable(a)) throw invalid('method', 'land', 'This asset is not depreciated');
    const year = await r.db.selectFrom('fin_fiscal_years').select('id').where('legal_entity_id', '=', toBin(le)).where('starts_on', '=', b.date).executeTakeFirst();
    if (!year) throw invalid('date', 'year-start', 'The first day of a fiscal year');
    if (b.date <= day(a.in_service)) throw invalid('date', 'date', 'After the date in service');
    const later = await r.db.selectFrom('fin_asset_depreciation').select('period_end').where('asset_id', '=', a.id).where('period_end', '>=', b.date).executeTakeFirst();
    if (later) throw invalid('date', 'booked', 'Depreciation of that year is booked already');
    if (b.method === 'straight' && !(Number.isInteger(b.lifeMonths) && b.lifeMonths! >= 1 && b.lifeMonths! <= 1200)) throw invalid('lifeMonths', 'range', 'The months left, between 1 and 1200');
    if (b.method === 'declining' && !(b.rate && new Decimal(b.rate).gt(0) && new Decimal(b.rate).lte(100))) throw invalid('rate', 'range', 'A yearly rate above 0 and at most 100');
    if (b.method === 'units' && !(b.units && new Decimal(b.units).gt(0))) throw invalid('units', 'range', 'The units left, above 0');
    if (await r.db.selectFrom('fin_asset_events').select('id').where('asset_id', '=', a.id).where('kind', '=', 'change').where('effective_from', '=', b.date).executeTakeFirst()) throw invalid('date', 'taken', 'A change from that day exists');
    const eid = uuidv7();
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_asset_events').values({ id: toBin(eid), asset_id: a.id, legal_entity_id: a.legal_entity_id, kind: 'change', date: b.date, effective_from: b.date, method: b.method, life_months: b.method === 'straight' ? b.lifeMonths : null, rate: b.method === 'declining' ? b.rate : null, units: b.method === 'units' ? b.units : null, note: b.note?.trim() || null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.bump(trx, a, b.expectedVersion, r.me);
      await this.audit.record(trx, ctx, { action: 'finance.asset.changed', objectModule: 'finance', objectType: 'asset', objectId: id, changes: { ...b } });
    });
    return { id: eid };
  }

  /* FA-09 (Iran): a time of idleness of more than six months, with the expert's finding; the periods not booked inside it
     take 30% of their depreciation. Ended when the asset is used again. */
  async idle(ctx: RequestContext, id: string, b: { from: string; note: string; expectedVersion: number }): Promise<{ id: string }> {
    const { a, r, book } = await this.writable(ctx, id, b.expectedVersion);
    if (book.standard !== 'ir') throw invalid('from', 'standard', 'Reduced depreciation while idle is a rule of the Iranian tax law');
    if (!this.depreciable(a)) throw invalid('from', 'land', 'This asset is not depreciated');
    if (!b.note?.trim()) throw invalid('note', 'required', "The expert's finding");
    if (b.from < day(a.in_service)) throw invalid('from', 'date', 'On or after the date in service');
    const others = (await r.db.selectFrom('fin_asset_events').select(['date', 'idle_to']).where('asset_id', '=', a.id).where('kind', '=', 'idle').execute()).map((e: Row) => ({ from: day(e.date), to: e.idle_to ? day(e.idle_to) : null }));
    const issue = idleIssue({ from: b.from, to: null, today: today(r.entity.country), others });
    if (issue) throw invalid('from', issue, issue === 'too-short' ? 'Idle for more than six months up to today' : 'Another time of idleness covers it');
    const eid = uuidv7();
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_asset_events').values({ id: toBin(eid), asset_id: a.id, legal_entity_id: a.legal_entity_id, kind: 'idle', date: b.from, effective_from: b.from, note: b.note.trim(), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.bump(trx, a, b.expectedVersion, r.me);
      await this.audit.record(trx, ctx, { action: 'finance.asset.idle', objectModule: 'finance', objectType: 'asset', objectId: id, changes: { ...b } });
    });
    return { id: eid };
  }

  async reuse(ctx: RequestContext, id: string, b: { date: string; expectedVersion: number }): Promise<void> {
    const { a, r } = await this.writable(ctx, id, b.expectedVersion);
    const all = await r.db.selectFrom('fin_asset_events').select(['id', 'date', 'idle_to']).where('asset_id', '=', a.id).where('kind', '=', 'idle').execute() as Row[];
    const open = all.find((e) => !e.idle_to);
    if (!open) throw new ProblemException(409, 'invalid-state', 'The asset is not idle');
    const others = all.filter((e) => e !== open).map((e) => ({ from: day(e.date), to: e.idle_to ? day(e.idle_to) : null }));
    const issue = idleIssue({ from: day(open.date), to: b.date, today: today(r.entity.country), others });
    if (issue) throw invalid('date', issue, issue === 'order' ? 'After the first idle day' : issue === 'too-short' ? 'More than six months after the first idle day' : 'Another time of idleness covers it');
    /* the periods booked inside the time keep their share; the end cannot come before what was booked as idle */
    const lastIdle = await r.db.selectFrom('fin_asset_depreciation').select('period_end').where('asset_id', '=', a.id).where('factor', '<', 1).orderBy('period_end', 'desc').executeTakeFirst() as Row | undefined;
    if (lastIdle && b.date < day(lastIdle.period_end)) throw invalid('date', 'booked', `Booked as idle through ${day(lastIdle.period_end)}`);
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_asset_events').set({ idle_to: b.date, updated_by: toBin(r.me) }).where('id', '=', open.id).execute();
      await this.bump(trx, a, b.expectedVersion, r.me);
      await this.audit.record(trx, ctx, { action: 'finance.asset.reused', objectModule: 'finance', objectType: 'asset', objectId: id, changes: { ...b } });
    });
  }

  /* FA-07: the units produced in a period not yet booked (0 when the asset stood still) */
  async setUnits(ctx: RequestContext, id: string, b: { periodEnd: string; units: string }): Promise<void> {
    const { a, le, r } = await this.writable(ctx, id);
    const u = new Decimal(b.units);
    if (u.lt(0) || u.decimalPlaces() > 4) throw invalid('units', 'range', 'Zero or more');
    const periods = await this.periods(r.db, le);
    if (!periods.some((p) => p.end === b.periodEnd)) throw invalid('periodEnd', 'period', 'The last day of a period of the book');
    if (await r.db.selectFrom('fin_asset_depreciation').select('id').where('asset_id', '=', a.id).where('period_end', '=', b.periodEnd).executeTakeFirst()) throw invalid('periodEnd', 'booked', 'That period is booked');
    await r.db.transaction().execute(async (trx) => {
      const n = await trx.updateTable('fin_asset_units').set({ units: u.toString(), updated_by: toBin(r.me) }).where('asset_id', '=', a.id).where('period_end', '=', b.periodEnd).executeTakeFirst();
      if (!Number(n.numUpdatedRows)) await trx.insertInto('fin_asset_units').values({ id: toBin(uuidv7()), asset_id: a.id, period_end: b.periodEnd, units: u.toString(), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.asset.units', objectModule: 'finance', objectType: 'asset', objectId: id, changes: { ...b } });
    });
  }

  /* FA-12: the asset card: its terms now, its events, its periods (booked, then planned through the periods of the book) */
  async card(ctx: RequestContext, id: string) {
    const a = await this.finance.tenantDb(ctx).selectFrom('fin_assets').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!a) throw new ProblemException(404, 'not-found', 'Not found');
    const le = fromBin(a.legal_entity_id);
    const r = await this.finance.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const book = await this.finance.bookOf(r.db, le);
    const periods = await this.periods(r.db, le);
    const { plan, events, units } = await this.plan(r.db, periods, a, book.decimals);
    const f = (x: Decimal.Value) => new Decimal(x).toFixed(book.decimals);
    const received = a.exchanged_for ? await r.db.selectFrom('fin_assets').select(['id', 'code', 'name']).where('id', '=', a.exchanged_for).executeTakeFirst() as Row | undefined : undefined;
    return {
      id, depreciable: this.depreciable(a), state: a.state, exitReason: a.exit_reason ?? null, exitNote: a.exit_note ?? null, received: received ? { id: fromBin(received.id), code: received.code, name: received.name } : null,
      now: { cost: plan.cost, method: plan.method, lifeLeft: plan.lifeLeft, rate: plan.rate, unitsLeft: plan.unitsLeft, idle: events.some((e) => e.kind === 'idle' && !e.idle_to) },
      stop: plan.stop, stopAt: plan.stopAt, can: { write: r.write && a.state === 'active' }, standard: book.standard,
      events: events.map((e) => ({ id: fromBin(e.id), kind: e.kind, date: day(e.date), effectiveFrom: day(e.effective_from), amount: e.amount == null ? null : f(e.amount), creditAccount: e.credit_account ?? null, lifeAdd: e.life_add == null ? null : Number(e.life_add), voucherId: e.voucher_id ? fromBin(e.voucher_id) : null, method: e.method ?? null, lifeMonths: e.life_months == null ? null : Number(e.life_months), rate: e.rate == null ? null : new Decimal(e.rate).toString(), units: e.units == null ? null : new Decimal(e.units).toString(), idleTo: e.idle_to ? day(e.idle_to) : null, note: e.note ?? null })),
      units: units.map((u) => ({ periodEnd: day(u.period_end), units: new Decimal(u.units).toString() })),
      periods: plan.rows.map((x) => ({ ...x })),
      unbookedPeriods: periods.filter((p) => !plan.rows.some((x) => x.end === p.end && x.booked)).map((p) => p.end),
    };
  }

  /* FA-12: the roll-forward of cost and depreciation per class, from a day to a day */
  async rollForward(ctx: RequestContext, le: string, from: string, to: string) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    if (to < from) throw invalid('to', 'date', 'On or after the first day');
    const book = await this.finance.bookOf(r.db, le);
    const assets = await r.db.selectFrom('fin_assets').selectAll().where('legal_entity_id', '=', toBin(le)).execute() as Row[];
    const classes = new Map((await r.db.selectFrom('fin_asset_classes').select(['id', 'code', 'name']).where('legal_entity_id', '=', toBin(le)).execute()).map((c: Row) => [fromBin(c.id), c]));
    const ids = assets.map((a) => a.id);
    const ev = ids.length ? await r.db.selectFrom('fin_asset_events').select(['asset_id', 'date', 'amount']).where('asset_id', 'in', ids).where('kind', '=', 'improvement').execute() as Row[] : [];
    const dep = ids.length ? await r.db.selectFrom('fin_asset_depreciation').select(['asset_id', 'period_end', 'amount']).where('asset_id', 'in', ids).execute() as Row[] : [];
    const key = (a: Row) => { const c = a.class_id ? classes.get(fromBin(a.class_id)) : undefined; return c ? `${c.code} · ${c.name}` : (a.category ?? '—'); };
    const out = rollForward(assets.map((a) => ({ cls: key(a), inService: day(a.in_service), cost: String(a.cost), openingAccumulated: String(a.opening_accumulated ?? 0), exitedOn: a.disposed_on ? day(a.disposed_on) : null,
      improvements: ev.filter((e) => fromBin(e.asset_id) === fromBin(a.id)).map((e) => ({ date: day(e.date), amount: String(e.amount) })),
      depreciation: dep.filter((d) => fromBin(d.asset_id) === fromBin(a.id)).map((d) => ({ periodEnd: day(d.period_end), amount: String(d.amount) })) })), from, to, book.decimals);
    return { from, to, ...out };
  }
}
