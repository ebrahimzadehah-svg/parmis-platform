/* The general ledger of each legal entity, step F-1 (ADR-050; docs/modules/FINANCE_DESIGN.md). A book is set up once per
   legal entity (standard, calendar, currency, starting chart); vouchers go note → draft → checked → posted, are numbered
   permanently and gap-free per fiscal year when posted, never change once posted and are corrected by their reversal; a
   closed period takes nothing; balances, ledgers, the trial balance and the statements come from posted lines only.
   Rights are checked at the legal entity. Rules: @pax/domain ledger.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { DEFAULT_ROLE_ACCOUNTS, DETAIL_REQUIRED_ACCOUNTS, type PostingRole } from '@pax/domain';
export interface PostingDims { party?: string | null; project?: string | null; unit?: string | null; costCenter?: string | null; contract?: string | null }
export interface PostingQualifiers { direction?: string | null; contractKind?: string | null; itemGroup?: string | null; currency?: string | null }
import {
  FR_CHART, IR_CHART, checkChart, checkVoucher, checkVoucherStep, dn2iso, fiscalPeriods, j2dn, jMonthLen, kindOf, levelOf, natureOf, postable, reverseLines, statements, trialBalance, voucherTarget,
  type Account, type ChartStandard, type DetailUse, type FiscalCalendar, type PostedLine, type VoucherLine, type VoucherState, type VoucherStep, bookStandardOf, localDay, nextDue, voucherFilesChange } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, ProfileService } from '../../company-core/public-api';
import { IdentityService } from '../../identity/public-api';
import { DocumentsService } from '../../documents/public-api';

type Row = Record<string, any>;
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (m: string, path: string) => new ProblemException(400, 'validation', m, {}, [{ path, message: 'invalid' }]);
const state = (m: string) => new ProblemException(409, 'invalid-state', m);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const P = { view: 'finance.ledger.view', write: 'finance.voucher.write', post: 'finance.voucher.post', chart: 'finance.chart.manage', period: 'finance.period.manage', treasury: 'finance.treasury.write', treasuryManage: 'finance.treasury.manage' } as const;
const RESULT: Record<ChartStandard, string> = { ir: '311301', fr: '120000' };
const num = (v: unknown) => new Decimal(v === null || v === undefined ? 0 : String(v));

export interface BookSetup { standard: ChartStandard; calendar: FiscalCalendar; currency: string; decimals: number; firstYear: number; template: 'standard' | 'empty' }
export interface LineInput { account: string; details?: (string | null)[]; debit: string; credit: string; currency?: string | null; fxAmount?: string | null; rate?: string | null; description?: string | null; followNo?: string | null; followDate?: string | null }
export interface VoucherInput { date: string; description?: string | null; reference?: string | null; lines: LineInput[]; state?: 'note' | 'draft'; expectedVersion?: number; templateId?: string | null }

@Injectable()
export class FinanceService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(ProfileService) private readonly profiles: ProfileService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  private me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw denied('The books are kept by people'); return ctx.actor.userId; }
  /** people's display names, for pages that read through this service (the finance home's activity) */
  async peopleNames(ids: string[]) { return this.names(ids); }
  private async names(ids: string[]) { const n = await this.identity.namesOf([...new Set(ids.filter((x) => UUID_RE.test(x)))]); return Object.fromEntries([...n].map(([k, v]) => [k, v.displayName ?? null])); }
  /* the person's rights on the books of a legal entity */
  async rights(ctx: RequestContext, le: string) {
    const me = this.me(ctx);
    const db = this.database.tenant(ctx);
    const e = await db.selectFrom('core_legal_entities').select(['id', 'name', 'country', 'currency']).where('id', '=', toBin(le)).executeTakeFirst();
    if (!e) throw notFound();
    const scope = { projectId: null, legalEntityId: le, orgUnitId: null } as never;
    const ok = async (p: string) => (await this.authz.check(ctx, p, scope)).allowed;
    const [view, write, post, chart, period, treasury, treasuryManage] = await Promise.all([ok(P.view), ok(P.write), ok(P.post), ok(P.chart), ok(P.period), ok(P.treasury), ok(P.treasuryManage)]);
    if (!(view || write || post || chart || period || treasury || treasuryManage)) throw denied('Not on the books of this company');
    return { me, db, entity: { id: le, name: e.name as string, country: e.country as string, currency: e.currency as string }, view: view || write || post, write, post, chart, period, treasury, treasuryManage };
  }
  private async book(db: Kysely<any>, le: string) {
    const b = await db.selectFrom('fin_books').selectAll().where('legal_entity_id', '=', toBin(le)).executeTakeFirst();
    return b ? { standard: b.standard as ChartStandard, calendar: b.calendar as FiscalCalendar, currency: b.currency as string, decimals: Number(b.decimals), resultAccount: b.result_account as string, detailTitles: json<string[]>(b.detail_titles, []) } : null;
  }
  private async needBook(db: Kysely<any>, le: string) { const b = await this.book(db, le); if (!b) throw state('The books of this company are not set up yet'); return b; }
  private async independent(db: Kysely<any>) { return (await this.profiles.effective(db, 'finance', { projectId: null, unitId: null }).catch(() => null))?.active('finance.independent-posting') ?? true; }

  /* ---------------------------------------------------------------- the legal entities and their books */
  async entities(ctx: RequestContext) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    const rows = await db.selectFrom('core_legal_entities').select(['id', 'name', 'country', 'currency']).orderBy('name').execute();
    const out = [];
    for (const r of rows) {
      const le = fromBin(r.id);
      const ri = await this.rights(ctx, le).catch(() => null);
      if (!ri) continue;
      out.push({ id: le, name: r.name as string, country: r.country as string, currency: r.currency as string, book: await this.book(db, le), can: { write: ri.write, post: ri.post, chart: ri.chart, period: ri.period, treasury: ri.treasury, treasuryManage: ri.treasuryManage } });
    }
    return { items: out };
  }

  async setup(ctx: RequestContext, le: string, b: BookSetup): Promise<void> {
    const r = await this.rights(ctx, le);
    if (!r.chart) throw denied('Setting up the books needs the right to manage the chart of accounts');
    if (await this.book(r.db, le)) throw state('The books of this company are already set up');
    /* FIN-LOC-01 (ADR-079): the books follow the legal entity's country: its pack's standard, or none yet */
    const expected = bookStandardOf(r.entity.country);
    if (!expected) throw new ProblemException(409, 'country-not-supported', `PAX has no accounting pack for ${r.entity.country || 'this country'} yet`);
    if (b.standard !== expected) throw new ProblemException(409, 'standard-country-mismatch', `The books of a legal entity in ${r.entity.country} use the ${expected} standard`);
    const template = b.template === 'empty' ? [] : b.standard === 'ir' ? IR_CHART : FR_CHART;
    const resultAccount = RESULT[b.standard];
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_books').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), standard: b.standard, calendar: b.calendar, currency: b.currency, decimals: b.decimals, result_account: resultAccount, detail_titles: JSON.stringify([]), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      for (const [code, name] of template) {
        await trx.insertInto('fin_accounts').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), code, name, nature: natureOf(code, b.standard), kind: kindOf(code, b.standard), active: true, details: JSON.stringify([DETAIL_REQUIRED_ACCOUNTS[b.standard].includes(code) ? 'required' : 'optional', 'optional', 'optional', 'optional']), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      }
      await this.insertYear(trx, le, b.firstYear, b.calendar, r.me);
      await this.audit.record(trx, ctx, { action: 'finance.book.setup', objectModule: 'finance', objectType: 'book', objectId: le, changes: { standard: b.standard, calendar: b.calendar, currency: b.currency, accounts: template.length, firstYear: b.firstYear } });
    });
  }
  private async insertYear(trx: Kysely<any>, le: string, year: number, calendar: FiscalCalendar, me: string) {
    const periods = fiscalPeriods(year, calendar, { j2iso: (y, m, d) => dn2iso(j2dn(y, m, d)), jMonthLen });
    const yid = uuidv7();
    await trx.insertInto('fin_fiscal_years').values({ id: toBin(yid), legal_entity_id: toBin(le), year, starts_on: periods[0]!.from, ends_on: periods[11]!.to, state: 'open', created_by: toBin(me), updated_by: toBin(me) }).execute();
    for (const p of periods) await trx.insertInto('fin_periods').values({ id: toBin(uuidv7()), fiscal_year_id: toBin(yid), no: p.no, starts_on: p.from, ends_on: p.to, state: 'open', created_by: toBin(me), updated_by: toBin(me) }).execute();
    return yid;
  }

  /* ---------------------------------------------------------------- chart and details */
  async chart(ctx: RequestContext, le: string) {
    const r = await this.rights(ctx, le);
    const b = await this.needBook(r.db, le);
    const rows = await r.db.selectFrom('fin_accounts').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    const used = new Set((await r.db.selectFrom('fin_voucher_lines').select('account').distinct().where('legal_entity_id', '=', toBin(le)).execute()).map((x) => x.account as string));
    return { book: b, items: rows.map((a) => ({ code: a.code as string, name: a.name as string, level: levelOf(a.code, b.standard), postable: postable(a.code, b.standard), nature: a.nature, kind: a.kind, active: Boolean(a.active), details: json<DetailUse[]>(a.details, []), currency: a.currency ?? null, used: used.has(a.code) })), can: { chart: r.chart } };
  }
  async saveAccount(ctx: RequestContext, le: string, b: { code: string; name: string; nature?: 'debit' | 'credit' | 'either'; active?: boolean; details?: DetailUse[]; currency?: string | null }): Promise<void> {
    const r = await this.rights(ctx, le);
    if (!r.chart) throw denied('Managing the chart of accounts');
    const book = await this.needBook(r.db, le);
    const all = (await r.db.selectFrom('fin_accounts').select('code').where('legal_entity_id', '=', toBin(le)).execute()).map((x) => ({ code: x.code as string }));
    const cur = await r.db.selectFrom('fin_accounts').selectAll().where('legal_entity_id', '=', toBin(le)).where('code', '=', b.code).executeTakeFirst();
    if (!cur) {
      const issues = checkChart([...all, { code: b.code }], book.standard).filter((i) => i.code === b.code);
      if (issues.length) throw new ProblemException(400, 'validation', 'The code does not fit the chart', {}, issues.map((i) => ({ path: 'code', message: i.issue })));
    }
    const details = b.details ?? (cur ? json<DetailUse[]>(cur.details, []) : ['optional', 'optional', 'optional', 'optional']);
    await r.db.transaction().execute(async (trx) => {
      if (cur) await trx.updateTable('fin_accounts').set((eb) => ({ name: b.name, ...(b.nature ? { nature: b.nature } : {}), ...(b.active !== undefined ? { active: b.active } : {}), details: JSON.stringify(details), currency: b.currency ?? null, updated_by: toBin(r.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('fin_accounts').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), code: b.code, name: b.name, nature: b.nature ?? natureOf(b.code, book.standard), kind: kindOf(b.code, book.standard), active: b.active ?? true, details: JSON.stringify(details), currency: b.currency ?? null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: cur ? 'finance.account.changed' : 'finance.account.added', objectModule: 'finance', objectType: 'account', changes: { entity: le, code: b.code, name: b.name, active: b.active ?? null, details } });
    });
  }
  async details(ctx: RequestContext, le: string) {
    const r = await this.rights(ctx, le);
    const rows = await r.db.selectFrom('fin_details').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    return { items: rows.map((d) => ({ code: d.code as string, name: d.name as string, type: d.type as string, nationalId: d.national_id ?? null, active: Boolean(d.active) })), can: { chart: r.chart } };
  }
  async saveDetail(ctx: RequestContext, le: string, b: { code: string; name: string; type: string; nationalId?: string | null; active?: boolean }): Promise<void> {
    const r = await this.rights(ctx, le);
    if (!(r.chart || r.write)) throw denied('Adding a detail account');
    const cur = await r.db.selectFrom('fin_details').select(['id']).where('legal_entity_id', '=', toBin(le)).where('code', '=', b.code).executeTakeFirst();
    if (cur) await r.db.updateTable('fin_details').set((eb) => ({ name: b.name, type: b.type, national_id: b.nationalId ?? null, ...(b.active !== undefined ? { active: b.active } : {}), updated_by: toBin(r.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
    else await r.db.insertInto('fin_details').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), code: b.code, name: b.name, type: b.type, national_id: b.nationalId ?? null, active: b.active ?? true, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
  }

  /* ---------------------------------------------------------------- fiscal years and periods */
  async years(ctx: RequestContext, le: string) {
    const r = await this.rights(ctx, le);
    await this.needBook(r.db, le);
    const ys = await r.db.selectFrom('fin_fiscal_years').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('year', 'desc').execute();
    const ps = ys.length ? await r.db.selectFrom('fin_periods').selectAll().where('fiscal_year_id', 'in', ys.map((y) => y.id)).orderBy('no').execute() : [];
    return { items: ys.map((y) => ({ id: fromBin(y.id), year: Number(y.year), startsOn: day(y.starts_on)!, endsOn: day(y.ends_on)!, state: y.state, lastNumber: Number(y.last_number), periods: ps.filter((p) => fromBin(p.fiscal_year_id) === fromBin(y.id)).map((p) => ({ id: fromBin(p.id), no: Number(p.no), from: day(p.starts_on)!, to: day(p.ends_on)!, state: p.state })) })), can: { period: r.period } };
  }
  async addYear(ctx: RequestContext, le: string): Promise<{ year: number }> {
    const r = await this.rights(ctx, le);
    if (!r.period) throw denied('Opening a fiscal year');
    const b = await this.needBook(r.db, le);
    const last = await r.db.selectFrom('fin_fiscal_years').select(['year']).where('legal_entity_id', '=', toBin(le)).orderBy('year', 'desc').executeTakeFirst();
    const year = Number(last?.year ?? 0) + 1;
    await r.db.transaction().execute(async (trx) => { await this.insertYear(trx, le, year, b.calendar, r.me); await this.audit.record(trx, ctx, { action: 'finance.year.opened', objectModule: 'finance', objectType: 'fiscal-year', changes: { entity: le, year } }); });
    return { year };
  }
  async setPeriod(ctx: RequestContext, le: string, periodId: string, close: boolean, reason: string | null): Promise<void> {
    const r = await this.rights(ctx, le);
    if (!r.period) throw denied('Closing and reopening periods');
    const p = await r.db.selectFrom('fin_periods as p').innerJoin('fin_fiscal_years as y', 'y.id', 'p.fiscal_year_id').select(['p.id', 'p.state', 'p.no', 'p.starts_on', 'p.ends_on', 'p.fiscal_year_id', 'y.state as ystate', 'y.legal_entity_id']).where('p.id', '=', toBin(periodId)).executeTakeFirst();
    if (!p || fromBin(p.legal_entity_id) !== le) throw notFound();
    if (p.ystate === 'closed') throw state('The fiscal year is closed');
    if (!close && !reason?.trim()) throw invalid('Say why the period is reopened', 'reason');
    if (!close) {
      /* ADR-071: no period reopens while the closing of its year is prepared (withdraw it first) */
      const prepared = await r.db.selectFrom('fin_vouchers').select('id').where('fiscal_year_id', '=', p.fiscal_year_id).where('kind', '=', 'closing').where('state', '!=', 'void').executeTakeFirst();
      if (prepared) throw new ProblemException(409, 'year-closing-prepared', 'The closing of this year is prepared: withdraw it before reopening a period');
    }
    await r.db.transaction().execute(async (trx) => {
      /* A-10: the period row is locked first, so a post or a new voucher in flight finishes before the count (or waits
         and then sees the period closed) */
      const locked = await trx.selectFrom('fin_periods').select(['state']).where('id', '=', p.id).forUpdate().executeTakeFirst();
      if (!locked) throw notFound();
      if (close) {
        /* nothing waits half-done in a period that closes */
        const open = await trx.selectFrom('fin_vouchers').select((eb: any) => eb.fn.countAll().as('n')).where('legal_entity_id', '=', toBin(le)).where('state', 'in', ['draft', 'checked']).where('date', '>=', day(p.starts_on)).where('date', '<=', day(p.ends_on)).executeTakeFirst() as { n: number };
        if (Number(open.n) > 0) throw new ProblemException(409, 'open-vouchers', `${open.n} voucher(s) of the period are not posted yet`);
      }
      await trx.updateTable('fin_periods').set({ state: close ? 'closed' : 'open', closed_by: close ? toBin(r.me) : null, closed_at: close ? instant(new Date()) : null, updated_by: toBin(r.me), updated_at: instant(new Date()) }).where('id', '=', p.id).execute();
      await this.audit.record(trx, ctx, { action: close ? 'finance.period.closed' : 'finance.period.reopened', objectModule: 'finance', objectType: 'period', objectId: periodId, changes: { entity: le, no: Number(p.no), reason } });
    });
  }
  private async yearAt(db: Kysely<any>, le: string, date: string) {
    const y = await db.selectFrom('fin_fiscal_years').selectAll().where('legal_entity_id', '=', toBin(le)).where('starts_on', '<=', date).where('ends_on', '>=', date).executeTakeFirst();
    if (!y) throw new ProblemException(400, 'no-fiscal-year', 'No fiscal year covers this date', {}, [{ path: 'date', message: 'year' }]);
    const p = await db.selectFrom('fin_periods').select(['state']).where('fiscal_year_id', '=', y.id).where('starts_on', '<=', date).where('ends_on', '>=', date).executeTakeFirst();
    return { y, open: y.state === 'open' && p?.state === 'open' };
  }
  /* for other modules (equipment's monthly hire, ADR-095): the accounting period of a date in the book's own calendar (a
     Persian month for an Iranian book), and whether it is open; null when no fiscal year covers it */
  async periodAt(db: Kysely<any>, le: string, date: string): Promise<{ startsOn: string; endsOn: string; open: boolean } | null> {
    const y = await db.selectFrom('fin_fiscal_years').select(['id', 'state']).where('legal_entity_id', '=', toBin(le)).where('starts_on', '<=', date).where('ends_on', '>=', date).executeTakeFirst();
    if (!y) return null;
    const p = await db.selectFrom('fin_periods').select(['starts_on', 'ends_on', 'state']).where('fiscal_year_id', '=', y.id).where('starts_on', '<=', date).where('ends_on', '>=', date).executeTakeFirst();
    return p ? { startsOn: day(p.starts_on)!, endsOn: day(p.ends_on)!, open: y.state === 'open' && p.state === 'open' } : null;
  }
  /** for other modules that keep what they asked finance to post (equipment's hire, HIRE-02): the voucher ids that still
      stand: not void, and not reversed by a reversal that stands (a draft counts, it still holds its amount) */
  async liveVouchers(db: Kysely<any>, le: string, ids: string[]): Promise<Set<string>> {
    const list = [...new Set(ids.filter((x) => UUID_RE.test(x)))];
    if (!list.length) return new Set();
    const rows = await db.selectFrom('fin_vouchers as v').leftJoin('fin_vouchers as r', 'r.id', 'v.reversed_by_id').select(['v.id', 'v.state', 'v.reversed_by_id', 'r.state as rstate'])
      .where('v.legal_entity_id', '=', toBin(le)).where('v.id', 'in', list.map(toBin)).execute();
    return new Set(rows.filter((v) => v.state !== 'void' && (!v.reversed_by_id || v.rstate === 'void')).map((v) => fromBin(v.id)));
  }
  /** the first day on or after `from` that falls in an open period of an open year (where a late difference is dated); null if none */
  async firstOpenDate(db: Kysely<any>, le: string, from: string): Promise<string | null> {
    const p = await db.selectFrom('fin_periods as p').innerJoin('fin_fiscal_years as y', 'y.id', 'p.fiscal_year_id').select(['p.starts_on', 'p.ends_on']).where('y.legal_entity_id', '=', toBin(le)).where('y.state', '=', 'open').where('p.state', '=', 'open').where('p.ends_on', '>=', from).orderBy('p.starts_on').limit(1).executeTakeFirst();
    if (!p) return null;
    const start = day(p.starts_on)!;
    return start > from ? start : from;
  }
  /* A-10: the period of a date, locked in the transaction that writes into it, so closing it waits for (or is waited by)
     a post or a new voucher, and nothing enters a period that has just closed */
  private async lockedPeriod(trx: Kysely<any>, le: string, date: string) {
    const { y } = await this.yearAt(trx, le, date);
    const p = await trx.selectFrom('fin_periods').select(['id', 'state']).where('fiscal_year_id', '=', y.id).where('starts_on', '<=', date).where('ends_on', '>=', date).forUpdate().executeTakeFirst();
    return { y, open: y.state === 'open' && p?.state === 'open' };
  }

  /* ---------------------------------------------------------------- vouchers */
  private async accountsMap(db: Kysely<any>, le: string) {
    const rows = await db.selectFrom('fin_accounts').selectAll().where('legal_entity_id', '=', toBin(le)).execute();
    return new Map<string, Account>(rows.map((a) => [a.code as string, { code: a.code, name: a.name, active: Boolean(a.active), details: json<DetailUse[]>(a.details, []), nature: a.nature, kind: a.kind, currency: a.currency ?? null }]));
  }
  private lines(b: LineInput[]): VoucherLine[] {
    return b.map((l) => ({ account: l.account.trim(), details: [0, 1, 2, 3].map((i) => l.details?.[i]?.trim() || null), debit: l.debit || '0', credit: l.credit || '0', currency: l.currency || null, fxAmount: l.fxAmount || null, rate: l.rate || null, description: l.description ?? null, followNo: l.followNo?.trim() || null, followDate: l.followNo?.trim() ? l.followDate || null : null }));
  }
  /* `byHand`: keyed by a person (manual vouchers, the opening wizard), so a line on a foreign-currency account must be in
     that currency (A-09); the system's own vouchers are not asked */
  private async validate(db: Kysely<any>, le: string, lines: VoucherLine[], book: Awaited<ReturnType<FinanceService['needBook']>>, strict: boolean, byHand = false) {
    const check = checkVoucher(lines, { accounts: await this.accountsMap(db, le), standard: book.standard, bookCurrency: book.currency, decimals: book.decimals, currencies: byHand });
    /* a detail named must exist and be active */
    const codes = [...new Set(lines.flatMap((l) => l.details.filter((x): x is string => !!x)))];
    const known = codes.length ? new Set((await db.selectFrom('fin_details').select('code').where('legal_entity_id', '=', toBin(le)).where('code', 'in', codes).where('active', '=', true).execute()).map((x) => x.code as string)) : new Set<string>();
    const unknownDetails = codes.filter((c) => !known.has(c));
    const valid = check.lines.length === 0 && check.balanced && check.enough && unknownDetails.length === 0;
    if (strict && !valid) throw new ProblemException(400, 'voucher-invalid', check.balanced ? 'Some lines are not valid' : `Debits and credits differ by ${check.difference}`, {}, [
      ...check.lines.map((x) => ({ path: `lines.${x.index}`, message: `${x.issue}${x.level ? `:${x.level}` : ''}` })), ...unknownDetails.map((c) => ({ path: 'details', message: `unknown:${c}` })), ...(!check.enough ? [{ path: 'lines', message: 'two' }] : []), ...(!check.balanced ? [{ path: 'balance', message: check.difference }] : []),
    ]);
    return { check, valid, unknownDetails };
  }
  private async insertLines(trx: Kysely<any>, vid: string, le: string, lines: VoucherLine[]) {
    await trx.deleteFrom('fin_voucher_lines').where('voucher_id', '=', toBin(vid)).execute();
    for (const [i, l] of lines.entries()) await trx.insertInto('fin_voucher_lines').values({ id: toBin(uuidv7()), voucher_id: toBin(vid), legal_entity_id: toBin(le), seq: i + 1, account: l.account, d1: l.details[0] ?? null, d2: l.details[1] ?? null, d3: l.details[2] ?? null, d4: l.details[3] ?? null, debit: l.debit, credit: l.credit, currency: l.currency ?? null, fx_amount: l.fxAmount ?? null, rate: l.rate ?? null, description: l.description ?? null, follow_no: l.followNo ?? null, follow_date: l.followDate ?? null }).execute();
  }
  async createVoucher(ctx: RequestContext, le: string, b: VoucherInput): Promise<{ id: string; draftNo: number }> {
    const r = await this.rights(ctx, le);
    if (!r.write) throw denied('Writing vouchers');
    const book = await this.needBook(r.db, le);
    const lines = this.lines(b.lines);
    const st = b.state ?? 'draft';
    const { check } = await this.validate(r.db, le, lines, book, st === 'draft', true);
    const id = uuidv7();
    return r.db.transaction().execute(async (trx) => {
      const { y, open } = await this.lockedPeriod(trx, le, b.date);
      if (y.state === 'closed') throw new ProblemException(409, 'year-closed', 'The fiscal year of this date is closed');
      /* A-17: nothing new is written into a closed period (nor into a year whose closing is prepared: its periods are closed) */
      if (!open) throw new ProblemException(409, 'period-closed', 'The period of this date is closed');
      const fy = await trx.selectFrom('fin_fiscal_years').select(['id', 'last_draft']).where('id', '=', y.id).forUpdate().executeTakeFirst();
      const draftNo = Number(fy!.last_draft) + 1;
      await trx.updateTable('fin_fiscal_years').set({ last_draft: draftNo }).where('id', '=', y.id).execute();
      await trx.insertInto('fin_vouchers').values({ id: toBin(id), legal_entity_id: toBin(le), fiscal_year_id: y.id, draft_no: draftNo, date: b.date, description: b.description ?? null, reference: b.reference ?? null, state: st, kind: 'manual', author: toBin(r.me), total: check.debit, history: JSON.stringify([{ at: new Date().toISOString(), by: r.me, step: st, note: null }]), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.insertLines(trx, id, le, lines);
      /* GL-16: made from a template; a recurring one that is due moves to its next due date, once (a second voucher made
         from it before then does not move it again) */
      if (b.templateId) {
        const t = await trx.selectFrom('fin_voucher_templates').selectAll().where('id', '=', toBin(b.templateId)).where('legal_entity_id', '=', toBin(le)).forUpdate().executeTakeFirst();
        if (!t) throw invalid('The template is not one of this company', 'templateId');
        const next = day(t.next_on);
        const due = !!(t.every_months && next && next <= localDay(r.entity.country));
        await trx.updateTable('fin_voucher_templates').set({ last_voucher_id: toBin(id), ...(due ? { next_on: nextDue(next!, { everyMonths: Number(t.every_months), day: Number(t.day) }, book.calendar) } : {}), updated_by: toBin(r.me) }).where('id', '=', t.id).execute();
      }
      await this.audit.record(trx, ctx, { action: 'finance.voucher.created', objectModule: 'finance', objectType: 'voucher', objectId: id, changes: { entity: le, date: b.date, state: st, total: check.debit, lines: lines.length, template: b.templateId ?? null } });
      return { id, draftNo };
    });
  }
  /* ADR-064: a voucher made by the system for an event of another part of finance (treasury, …): one per source key,
     strictly valid, a draft that accounting checks and posts as any other; never changed by hand */
  async systemVoucher(trx: Kysely<any>, ctx: RequestContext, le: string, me: string, b: { date: string; description: string | null; reference: string | null; lines: LineInput[]; sourceType: string; sourceKey: string; sourceModule?: string }): Promise<string> {
    const book = await this.needBook(trx, le);
    const lines = this.lines(b.lines);
    const { check } = await this.validate(trx, le, lines, book, true);
    const { y, open } = await this.yearAt(trx, le, b.date);
    if (!open) throw new ProblemException(409, 'period-closed', 'The period of this date is closed');
    const fy = await trx.selectFrom('fin_fiscal_years').select(['id', 'last_draft']).where('id', '=', y.id).forUpdate().executeTakeFirst();
    const draftNo = Number(fy!.last_draft) + 1;
    await trx.updateTable('fin_fiscal_years').set({ last_draft: draftNo }).where('id', '=', y.id).execute();
    const id = uuidv7();
    await trx.insertInto('fin_vouchers').values({ id: toBin(id), legal_entity_id: toBin(le), fiscal_year_id: y.id, draft_no: draftNo, date: b.date, description: b.description, reference: b.reference, state: 'draft', kind: 'system', source_module: b.sourceModule ?? 'finance', source_type: b.sourceType, source_key: b.sourceKey, author: toBin(me), total: check.debit, history: JSON.stringify([{ at: new Date().toISOString(), by: me, step: 'draft', note: b.sourceType }]), created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.insertLines(trx, id, le, lines);
    await this.audit.record(trx, ctx, { action: 'finance.voucher.created', objectModule: 'finance', objectType: 'voucher', objectId: id, changes: { entity: le, date: b.date, state: 'draft', kind: 'system', source: `${b.sourceType}:${b.sourceKey}`, total: check.debit } });
    return id;
  }
  /* ---------------------------------------------------------------- F-11a: requestPosting (ADR-090, AUD-009 §5.2)
     The one command by which another module asks for a voucher: amounts by role, each role mapped to the company's
     account (fin_posting_roles) or the default of its standard. Behind it the same systemVoucher: a draft the accountant
     checks and posts, once per source (uq_fin_voucher_source), in the caller's transaction. Null when the legal entity
     keeps no books here (the caller works on without them). */
  async hasBooks(db: Kysely<any>, le: string): Promise<boolean> {
    return !!(await db.selectFrom('fin_books').select('legal_entity_id').where('legal_entity_id', '=', toBin(le)).executeTakeFirst());
  }
  /* the account of a role: the company's most specific rule (a rule may be narrowed by direction, contract kind, item
     group or currency; nulls match anything, the one with the most matching qualifiers wins), else the default of the
     standard (internal audit X-04: room for the account determination trade and retail will need) */
  async roleAccount(db: Kysely<any>, le: string, role: PostingRole, q: PostingQualifiers = {}): Promise<string> {
    const book = await this.needBook(db, le);
    const rules = await db.selectFrom('fin_posting_roles').selectAll().where('legal_entity_id', '=', toBin(le)).where('role', '=', role).execute() as Row[];
    const keys = ['direction', 'contract_kind', 'item_group', 'currency'] as const;
    const asked: Record<(typeof keys)[number], string | null | undefined> = { direction: q.direction, contract_kind: q.contractKind, item_group: q.itemGroup, currency: q.currency };
    const fits = rules.filter((r) => keys.every((k) => r[k] === null || r[k] === undefined || r[k] === asked[k]))
      .sort((a, b) => keys.filter((k) => b[k] !== null && b[k] !== undefined).length - keys.filter((k) => a[k] !== null && a[k] !== undefined).length);
    return (fits[0]?.account as string | undefined) ?? DEFAULT_ROLE_ACCOUNTS[book.standard as 'ir' | 'fr'][role];
  }
  /* named dimensions placed in the account's detail levels (internal audit X-02): the caller says what it knows (the
     party, project, unit, cost centre, contract), finance fills the levels the account uses, in that order of priority,
     only with codes the books know */
  private async placeDims(db: Kysely<any>, le: string, account: string, dims: PostingDims | undefined): Promise<(string | null)[]> {
    if (!dims) return [];
    const acc = await db.selectFrom('fin_accounts').select('details').where('legal_entity_id', '=', toBin(le)).where('code', '=', account).executeTakeFirst() as Row | undefined;
    const uses = (typeof acc?.details === 'string' ? JSON.parse(acc.details) : acc?.details ?? []) as string[];
    const wanted = [dims.party, dims.project, dims.contract, dims.unit, dims.costCenter].filter((x): x is string => !!x);
    const known = wanted.length ? new Set((await db.selectFrom('fin_details').select('code').where('legal_entity_id', '=', toBin(le)).where('code', 'in', wanted).where('active', '=', true).execute()).map((x: Row) => x.code as string)) : new Set<string>();
    const queue = wanted.filter((c) => known.has(c));
    const out: (string | null)[] = [];
    /* a level the account does not declare is free (only 'none' forbids a detail, @pax/domain ledger.ts) */
    for (let k = 0; k < 4; k++) out.push(uses[k] !== 'none' && queue.length ? queue.shift()! : null);
    while (out.length && out[out.length - 1] === null) out.pop();
    return out;
  }
  async requestPosting(trx: Kysely<any>, ctx: RequestContext, le: string, me: string, e: {
    sourceModule: string; sourceType: string; sourceKey: string; date: string; description: string | null; reference: string | null; qualifiers?: PostingQualifiers;
    /* currency and fxAmount (internal audit X-07): a line in a foreign currency on a currency account keeps its amount */
    lines: { role: PostingRole; debit: string; credit: string; dims?: PostingDims; currency?: string | null; fxAmount?: string | null; rate?: string | null; description?: string | null; qualifiers?: PostingQualifiers }[];
  }): Promise<string | null> {
    if (!(await this.hasBooks(trx, le))) return null;
    const done = await trx.selectFrom('fin_vouchers').select('id').where('legal_entity_id', '=', toBin(le)).where('source_module', '=', e.sourceModule).where('source_type', '=', e.sourceType).where('source_key', '=', e.sourceKey).executeTakeFirst();
    if (done) return fromBin(done.id);
    const lines: LineInput[] = [];
    for (const l of e.lines) {
      /* a line's own qualifiers (e.g. its item group) override the request's */
      const account = await this.roleAccount(trx, le, l.role, { ...e.qualifiers, ...l.qualifiers, currency: l.currency ?? l.qualifiers?.currency ?? e.qualifiers?.currency });
      lines.push({ account, details: await this.placeDims(trx, le, account, l.dims), debit: l.debit, credit: l.credit, currency: l.currency ?? null, fxAmount: l.fxAmount ?? null, rate: l.rate ?? null, description: l.description ?? e.description });
    }
    return this.systemVoucher(trx, ctx, le, me, { date: e.date, description: e.description, reference: e.reference, sourceModule: e.sourceModule, sourceType: e.sourceType, sourceKey: e.sourceKey, lines });
  }

  /* the exact mirror of a system voucher (accounts, details, currency and amounts, debit and credit swapped), for the
     module that asked for it to undo it even if the posting rules changed since; once per new source; a voucher still a
     draft is voided instead (nothing to mirror), one reversed already is refused */
  async reverseVoucher(trx: Kysely<any>, ctx: RequestContext, le: string, me: string, voucherId: string, e: { sourceModule: string; sourceType: string; sourceKey: string; date: string; description?: string | null }): Promise<{ voucherId: string | null; voided: boolean }> {
    const done = await trx.selectFrom('fin_vouchers').select('id').where('legal_entity_id', '=', toBin(le)).where('source_module', '=', e.sourceModule).where('source_type', '=', e.sourceType).where('source_key', '=', e.sourceKey).executeTakeFirst();
    if (done) return { voucherId: fromBin(done.id), voided: false };
    const v = await trx.selectFrom('fin_vouchers').selectAll().where('id', '=', toBin(voucherId)).where('legal_entity_id', '=', toBin(le)).forUpdate().executeTakeFirst() as Row | undefined;
    if (!v) throw new ProblemException(404, 'not-found', 'Not a voucher of this legal entity');
    if (v.state === 'void') return { voucherId: null, voided: true };
    if (v.state !== 'posted') {
      if (v.reverses_id) await trx.updateTable('fin_vouchers').set((eb) => ({ reversed_by_id: null, version: eb('version', '+', 1) })).where('id', '=', v.reverses_id).where('reversed_by_id', '=', v.id).execute();
      await trx.updateTable('fin_vouchers').set((eb) => ({ state: 'void', updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', v.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.voucher.voided', objectModule: 'finance', objectType: 'voucher', objectId: voucherId, changes: { source: `${e.sourceModule}:${e.sourceType}:${e.sourceKey}` } });
      return { voucherId: null, voided: true };
    }
    if (v.reversed_by_id) throw new ProblemException(409, 'invalid-state', 'This voucher is reversed already');
    if (v.source_type === 'year-end') throw new ProblemException(409, 'invalid-state', 'A year-end voucher is corrected by a corrective voucher, not reversed');
    const lines = await trx.selectFrom('fin_voucher_lines').selectAll().where('voucher_id', '=', v.id).orderBy('seq').execute() as Row[];
    const id = await this.systemVoucher(trx, ctx, le, me, { date: e.date, description: e.description ?? `↺ ${v.description ?? ''}`.slice(0, 1000), reference: v.reference ?? null, sourceModule: e.sourceModule, sourceType: e.sourceType, sourceKey: e.sourceKey,
      lines: lines.map((l) => ({ account: l.account as string, details: [l.d1 ?? null, l.d2 ?? null, l.d3 ?? null, l.d4 ?? null], debit: String(l.credit), credit: String(l.debit), currency: l.currency ?? null, fxAmount: l.fx_amount === null || l.fx_amount === undefined ? null : String(l.fx_amount), rate: l.rate === null || l.rate === undefined ? null : String(l.rate), description: l.description ?? null })) });
    /* audit RV-01: the original is marked reversed at once, so a hand reversal in the ledger is refused (no double
       reversal), and the mirror names what it reverses */
    await trx.updateTable('fin_vouchers').set({ kind: 'reversal', reverses_id: v.id }).where('id', '=', toBin(id)).execute();
    const marked = await trx.updateTable('fin_vouchers').set((eb) => ({ reversed_by_id: toBin(id), version: eb('version', '+', 1) })).where('id', '=', v.id).where('reversed_by_id', 'is', null).where('state', '=', 'posted').executeTakeFirst();
    if (Number(marked.numUpdatedRows) !== 1) throw new ProblemException(409, 'invalid-state', 'This voucher is reversed already');
    await this.audit.record(trx, ctx, { action: 'finance.voucher.mirrored', objectModule: 'finance', objectType: 'voucher', objectId: voucherId, changes: { reversal: id, source: `${e.sourceModule}:${e.sourceType}:${e.sourceKey}` } });
    return { voucherId: id, voided: false };
  }

  /* F-9l (AU-07): every writer of fin_allocations (receipt or payment allocation, cash discount, payment batch, netting)
     locks the invoices it settles, in id order, before it reads what is open, so two writers never both take the same
     open amount */
  /* The transactions that lock with this (and the batch, request and bank locks) run in READ COMMITTED (F-9l fix-up):
     under MariaDB's REPEATABLE READ a plain read before the lock would fix the snapshot and miss what the transaction
     it waited for has just written. */
  async lockInvoices(trx: Kysely<any>, ids: readonly (string | Buffer)[]): Promise<void> {
    const bins = [...new Map(ids.map((i) => { const b = typeof i === 'string' ? toBin(i) : i; return [b.toString('hex'), b] as const; })).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, b]) => b);
    if (bins.length) await trx.selectFrom('fin_invoices').select('id').where('id', 'in', bins).orderBy('id').forUpdate().execute();
  }
  /* the detail of a bank or box (type "bank"), created when missing */
  async ensureDetail(trx: Kysely<any>, le: string, me: string, code: string, name: string): Promise<void> {
    const cur = await trx.selectFrom('fin_details').select('id').where('legal_entity_id', '=', toBin(le)).where('code', '=', code).executeTakeFirst();
    if (!cur) await trx.insertInto('fin_details').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), code, name, type: 'bank', active: true, created_by: toBin(me), updated_by: toBin(me) }).execute();
  }
  async bookOf(db: Kysely<any>, le: string) { return this.needBook(db, le); }
  /** the stored row of a voucher template (VoucherTemplateService checks the rights on its legal entity) */
  async rawTemplate(ctx: RequestContext, id: string) { return this.database.tenant(ctx).selectFrom('fin_voucher_templates').selectAll().where('id', '=', toBin(id)).executeTakeFirst(); }
  /* ADR-071: every posted line through a date (all kinds), per account and details */
  async postedThrough(db: Kysely<any>, le: string, to: string) { return (await this.posted(db, le, to)).map((l) => ({ account: l.account, details: l.details ?? [], debit: l.debit, credit: l.credit })); }
  /* ADR-071: the fiscal year of a number, opened when missing */
  async ensureYear(trx: Kysely<any>, ctx: RequestContext, le: string, year: number, me: string): Promise<{ id: Buffer; startsOn: string; created: boolean }> {
    const cur = await trx.selectFrom('fin_fiscal_years').select(['id', 'starts_on']).where('legal_entity_id', '=', toBin(le)).where('year', '=', year).executeTakeFirst();
    if (cur) return { id: cur.id, startsOn: day(cur.starts_on)!, created: false };
    const book = await this.needBook(trx, le);
    const yid = await this.insertYear(trx, le, year, book.calendar, me);
    await this.audit.record(trx, ctx, { action: 'finance.year.opened', objectModule: 'finance', objectType: 'fiscal-year', changes: { entity: le, year, by: 'year-end' } });
    const y = await trx.selectFrom('fin_fiscal_years').select(['id', 'starts_on']).where('id', '=', toBin(yid)).executeTakeFirstOrThrow();
    return { id: y.id, startsOn: day(y.starts_on)!, created: true };
  }
  /* ADR-071: a closing or opening voucher made by the system (strictly valid, a draft): the closing one may fall in a
     closed period of an open year */
  async yearEndVoucher(trx: Kysely<any>, ctx: RequestContext, le: string, me: string, b: { kind: 'closing' | 'opening'; fiscalYearId: Buffer; date: string; description: string; lines: LineInput[]; sourceKey: string }): Promise<string> {
    const book = await this.needBook(trx, le);
    const lines = this.lines(b.lines);
    const { check } = await this.validate(trx, le, lines, book, true);
    const fy = await trx.selectFrom('fin_fiscal_years').select(['id', 'last_draft', 'state']).where('id', '=', b.fiscalYearId).forUpdate().executeTakeFirst();
    if (!fy || fy.state !== 'open') throw state('The fiscal year is closed');
    const draftNo = Number(fy.last_draft) + 1;
    await trx.updateTable('fin_fiscal_years').set({ last_draft: draftNo }).where('id', '=', fy.id).execute();
    const id = uuidv7();
    await trx.insertInto('fin_vouchers').values({ id: toBin(id), legal_entity_id: toBin(le), fiscal_year_id: fy.id, draft_no: draftNo, date: b.date, description: b.description, reference: null, state: 'draft', kind: b.kind, source_module: 'finance', source_type: 'year-end', source_key: b.sourceKey, author: toBin(me), total: check.debit, history: JSON.stringify([{ at: new Date().toISOString(), by: me, step: 'draft', note: b.kind }]), created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.insertLines(trx, id, le, lines);
    await this.audit.record(trx, ctx, { action: 'finance.voucher.created', objectModule: 'finance', objectType: 'voucher', objectId: id, changes: { entity: le, date: b.date, state: 'draft', kind: b.kind, total: check.debit } });
    return id;
  }
  tenantDb(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }

  /* GL-20 (F-8): the opening balances of the first fiscal year of the books, for a company that starts PAX with balances
     kept elsewhere. One opening voucher per first year, dated its first day; saved again while it is a draft (its lines
     replaced); once checked or posted it is changed only by reversing it. A later year's opening comes from closing the
     year before (ADR-071), never from here. */
  private async firstYear(db: Kysely<any>, le: string) {
    return db.selectFrom('fin_fiscal_years').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('year').limit(1).executeTakeFirst();
  }
  async opening(ctx: RequestContext, le: string) {
    const r = await this.rights(ctx, le);
    if (!r.view) throw denied('Reading the books');
    const book = await this.needBook(r.db, le);
    const y = await this.firstYear(r.db, le);
    if (!y) return { book, year: null, voucher: null, can: { write: false }, blocked: 'no-year' as const };
    const v = await r.db.selectFrom('fin_vouchers').select(['id', 'state', 'version', 'reversed_by_id']).where('legal_entity_id', '=', toBin(le)).where('source_module', '=', 'finance').where('source_type', '=', 'opening-wizard').where('source_key', '=', fromBin(y.id)).executeTakeFirst();
    const lines = v ? await this.storedLines(r.db, fromBin(v.id)) : [];
    const spent = !!v && (v.state === 'void' || (v.state === 'posted' && !!v.reversed_by_id));
    const blocked = y.state !== 'open' ? 'year-closed' : v && !spent && v.state !== 'draft' && v.state !== 'note' ? 'opening-locked' : null;
    return { book, year: { id: fromBin(y.id), year: Number(y.year), startsOn: day(y.starts_on)! }, voucher: v && !spent ? { id: fromBin(v.id), state: v.state as VoucherState, lines } : null, can: { write: r.write && !blocked }, blocked };
  }
  async saveOpening(ctx: RequestContext, le: string, input: LineInput[]): Promise<{ id: string }> {
    const r = await this.rights(ctx, le);
    if (!r.write) throw denied('Writing vouchers');
    const book = await this.needBook(r.db, le);
    const y = await this.firstYear(r.db, le);
    if (!y) throw state('The books have no fiscal year');
    if (y.state !== 'open') throw new ProblemException(409, 'year-closed', 'The first fiscal year is closed');
    const lines = this.lines(input);
    const { check } = await this.validate(r.db, le, lines, book, true, true);
    const key = fromBin(y.id);
    return r.db.transaction().execute(async (trx) => {
      const v = await trx.selectFrom('fin_vouchers').selectAll().where('legal_entity_id', '=', toBin(le)).where('source_module', '=', 'finance').where('source_type', '=', 'opening-wizard').where('source_key', '=', key).forUpdate().executeTakeFirst();
      const now = instant(new Date());
      /* A-11: a posted opening that was reversed is spent, as a voided one: a new opening may be written */
      const spent = !!v && (v.state === 'void' || (v.state === 'posted' && !!v.reversed_by_id));
      if (v && !spent && v.state !== 'draft' && v.state !== 'note') throw new ProblemException(409, 'opening-locked', 'The opening voucher is checked or posted; reverse it to change it');
      if (v && !spent) {
        const hist = JSON.stringify([...json<unknown[]>(v.history, []), { at: new Date().toISOString(), by: r.me, step: 'draft', note: 'opening balances replaced' }].slice(-60));
        await trx.updateTable('fin_vouchers').set((eb) => ({ total: check.debit, history: hist, editors: JSON.stringify([...new Set([...json<string[]>(v.editors, []), r.me])]), updated_by: toBin(r.me), updated_at: now, version: eb('version', '+', 1) })).where('id', '=', v.id).execute();
        await this.insertLines(trx, fromBin(v.id), le, lines);
        await this.audit.record(trx, ctx, { action: 'finance.opening.changed', objectModule: 'finance', objectType: 'voucher', objectId: fromBin(v.id), changes: { entity: le, total: check.debit, lines: lines.length } });
        return { id: fromBin(v.id) };
      }
      /* a voided (or reversed) one gives up its key, renamed aside, and the new voucher takes the year's key */
      const sourceKey = v ? `${key}:${Date.now()}` : key;
      if (v) await trx.updateTable('fin_vouchers').set({ source_key: sourceKey }).where('id', '=', v.id).execute();
      const fy = await trx.selectFrom('fin_fiscal_years').select(['id', 'last_draft']).where('id', '=', y.id).forUpdate().executeTakeFirst();
      const draftNo = Number(fy!.last_draft) + 1;
      await trx.updateTable('fin_fiscal_years').set({ last_draft: draftNo }).where('id', '=', y.id).execute();
      const id = uuidv7();
      await trx.insertInto('fin_vouchers').values({ id: toBin(id), legal_entity_id: toBin(le), fiscal_year_id: y.id, draft_no: draftNo, date: day(y.starts_on)!, description: 'Opening balances', reference: null, state: 'draft', kind: 'opening', source_module: 'finance', source_type: 'opening-wizard', source_key: key, author: toBin(r.me), total: check.debit, history: JSON.stringify([{ at: new Date().toISOString(), by: r.me, step: 'draft', note: 'opening balances' }]), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.insertLines(trx, id, le, lines);
      await this.audit.record(trx, ctx, { action: 'finance.opening.created', objectModule: 'finance', objectType: 'voucher', objectId: id, changes: { entity: le, year: Number(y.year), total: check.debit, lines: lines.length } });
      return { id };
    });
  }
  /* one permission at the legal entity (for the other parts of finance) */
  async can(ctx: RequestContext, le: string, permission: string): Promise<boolean> { return (await this.authz.check(ctx, permission, { projectId: null, legalEntityId: le, orgUnitId: null } as never)).allowed; }
  /* a detail account written in a transaction (created or renamed) */
  async saveDetailIn(trx: Kysely<any>, le: string, me: string, code: string, name: string, type: string, nationalId: string | null): Promise<void> {
    const cur = await trx.selectFrom('fin_details').select('id').where('legal_entity_id', '=', toBin(le)).where('code', '=', code).executeTakeFirst();
    if (cur) await trx.updateTable('fin_details').set((eb) => ({ name, type, national_id: nationalId, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
    else await trx.insertInto('fin_details').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), code, name, type, national_id: nationalId, active: true, created_by: toBin(me), updated_by: toBin(me) }).execute();
  }

  private async voucherRow(ctx: RequestContext, id: string) {
    const db = this.database.tenant(ctx);
    const v = await db.selectFrom('fin_vouchers').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!v) throw notFound();
    const r = await this.rights(ctx, fromBin(v.legal_entity_id)).catch(() => { throw notFound(); });
    return { v, r, le: fromBin(v.legal_entity_id) };
  }
  async updateVoucher(ctx: RequestContext, id: string, b: VoucherInput): Promise<void> {
    const { v, r, le } = await this.voucherRow(ctx, id);
    if (!r.write) throw denied('Writing vouchers');
    if (v.state !== 'note' && v.state !== 'draft') throw state('Only a note or a draft is changed; a posted voucher is reversed');
    if (v.kind !== 'manual') throw state('A voucher made by the system is not changed by hand');
    if (b.expectedVersion !== undefined && b.expectedVersion !== Number(v.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const book = await this.needBook(r.db, le);
    const lines = this.lines(b.lines);
    const { check } = await this.validate(r.db, le, lines, book, v.state === 'draft', true);
    const { y } = await this.yearAt(r.db, le, b.date);
    if (fromBin(y.id) !== fromBin(v.fiscal_year_id)) throw invalid('A voucher stays in its fiscal year', 'date');
    if (y.state === 'closed') throw new ProblemException(409, 'year-closed', 'The fiscal year of this date is closed');
    await r.db.transaction().execute(async (trx) => {
      /* A-17: not into a closed period (the period is locked, A-10) */
      if (!(await this.lockedPeriod(trx, le, b.date)).open) throw new ProblemException(409, 'period-closed', 'The period of this date is closed');
      /* A-02: the voucher is locked and re-checked here; the checks above were on a row read before */
      const cur = await trx.selectFrom('fin_vouchers').select(['state', 'version', 'editors']).where('id', '=', v.id).forUpdate().executeTakeFirst();
      if (!cur || Number(cur.version) !== Number(v.version) || (cur.state !== 'note' && cur.state !== 'draft')) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      /* A-03: who changed the lines counts as their author for the self-posting rule */
      const editors = [...new Set([...json<string[]>(cur.editors, []), r.me])];
      const u = await trx.updateTable('fin_vouchers').set((eb) => ({ date: b.date, description: b.description ?? null, reference: b.reference ?? null, total: check.debit, editors: JSON.stringify(editors), updated_by: toBin(r.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', v.id).where('version', '=', Number(v.version)).executeTakeFirst();
      if (Number(u.numUpdatedRows) !== 1) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await this.insertLines(trx, id, le, lines);
      await this.audit.record(trx, ctx, { action: 'finance.voucher.changed', objectModule: 'finance', objectType: 'voucher', objectId: id, changes: { total: check.debit, lines: lines.length } });
    });
  }
  async step(ctx: RequestContext, id: string, step: VoucherStep, note: string | null, expectedVersion: number): Promise<{ number: number | null; reversalId: string | null }> {
    const { v, r, le } = await this.voucherRow(ctx, id);
    if (expectedVersion !== Number(v.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    /* A-06/B-12: the year-end vouchers are corrected by a corrective voucher, never reversed (ADR-071); said first, before
       any period check, so the reason is the real one */
    if (step === 'reverse' && v.source_type === 'year-end') throw state('A year-end voucher is corrected by a corrective voucher, not reversed');
    const book = await this.needBook(r.db, le);
    const lines = await this.storedLines(r.db, id);
    const byHand = v.kind === 'manual' || v.source_type === 'opening-wizard';
    const { valid } = await this.validate(r.db, le, lines, book, false, byHand);
    /* a reversal is dated on the original's date when its period is open, else today where the company is (A-07) */
    const today = localDay(r.entity.country);
    const own = await this.yearAt(r.db, le, day(v.date)!).catch(() => ({ open: false }));
    const todayOpen = step === 'reverse' && !own.open ? (await this.yearAt(r.db, le, today).catch(() => ({ open: false }))).open : false;
    /* ADR-071: the closing vouchers of a year whose periods are all closed (the year itself still open) */
    const closingOk = v.kind === 'closing' && (own as { y?: { state: string } }).y?.state === 'open' && step !== 'reverse';
    const open = own.open || todayOpen || closingOk;
    const date = own.open ? day(v.date)! : today;
    const issue = checkVoucherStep(step, { state: v.state as VoucherState, author: (fromBin(v.author) === r.me || json<string[]>(v.editors, []).includes(r.me)) && !((v.kind === 'closing' || v.kind === 'opening') && v.source_type === 'year-end'), post: r.post, write: r.write, independent: await this.independent(r.db), periodOpen: open, valid, system: v.kind !== 'manual' && v.source_type !== 'opening-wizard' });
    if (issue === 'not-allowed') throw denied(step === 'post' || step === 'reverse' ? 'Posting needs the right to post vouchers' : 'Writing vouchers');
    if (issue === 'self-posting') throw denied('Someone other than its author posts it');
    if (issue === 'period') throw new ProblemException(409, 'period-closed', 'The period of this voucher is closed');
    if (issue === 'invalid') await this.validate(r.db, le, lines, book, true, byHand);
    if (issue) throw state(`"${step}" is not possible from "${v.state}"`);
    if (step === 'reverse' && v.reversed_by_id) throw state('This voucher is already reversed');
    const now = instant(new Date());
    return r.db.transaction().execute(async (trx) => {
      /* A-01/A-02: lock the voucher and re-check it here; every write raises its version, so the same version means the
         checks above still hold. Every update below is guarded and must change exactly one row, else nothing is kept. */
      const cur = await trx.selectFrom('fin_vouchers').select(['state', 'version', 'reversed_by_id']).where('id', '=', v.id).forUpdate().executeTakeFirst();
      if (!cur || Number(cur.version) !== Number(v.version) || cur.state !== v.state) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      if (step === 'reverse' && cur.reversed_by_id) throw state('This voucher is already reversed');
      const one = (x: { numUpdatedRows: bigint }) => { if (Number(x.numUpdatedRows) !== 1) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile'); };
      let number: number | null = null; let reversalId: string | null = null;
      const hist = JSON.stringify([...json<unknown[]>(v.history, []), { at: new Date().toISOString(), by: r.me, step, note }].slice(-60));
      if (step === 'post') {
        /* A-10: the period is locked and re-read here, so a close in flight is not passed by */
        if (!closingOk && !(await this.lockedPeriod(trx, le, day(v.date)!)).open) throw new ProblemException(409, 'period-closed', 'The period of this voucher is closed');
        const fy = await trx.selectFrom('fin_fiscal_years').select(['id', 'last_number']).where('id', '=', v.fiscal_year_id).forUpdate().executeTakeFirst();
        number = Number(fy!.last_number) + 1;
        await trx.updateTable('fin_fiscal_years').set({ last_number: number }).where('id', '=', v.fiscal_year_id).execute();
        await trx.updateTable('fin_vouchers').set((eb) => ({ state: 'posted', number, posted_by: toBin(r.me), posted_at: now, history: hist, updated_by: toBin(r.me), updated_at: now, version: eb('version', '+', 1) })).where('id', '=', v.id).where('state', '=', 'checked').where('version', '=', Number(v.version)).executeTakeFirst().then(one);
      } else if (step === 'reverse') {
        /* the reversal is a new posted voucher dated in an open period (the original's date if open, else today) */
        const rdate = date;
        const ry = await this.lockedPeriod(trx, le, rdate);
        if (!ry.open) throw new ProblemException(409, 'period-closed', 'No open period to post the reversal');
        const fy = await trx.selectFrom('fin_fiscal_years').select(['id', 'last_number', 'last_draft']).where('id', '=', ry.y.id).forUpdate().executeTakeFirst();
        number = Number(fy!.last_number) + 1;
        reversalId = uuidv7();
        await trx.updateTable('fin_fiscal_years').set({ last_number: number, last_draft: Number(fy!.last_draft) + 1 }).where('id', '=', ry.y.id).execute();
        await trx.insertInto('fin_vouchers').values({ id: toBin(reversalId), legal_entity_id: toBin(le), fiscal_year_id: ry.y.id, number, draft_no: Number(fy!.last_draft) + 1, date: rdate, description: `↺ ${v.description ?? ''}`.slice(0, 1000), reference: v.number ? String(v.number) : null, state: 'posted', kind: 'reversal', reverses_id: v.id, author: toBin(r.me), posted_by: toBin(r.me), posted_at: now, total: v.total, history: JSON.stringify([{ at: new Date().toISOString(), by: r.me, step: 'reverse', note }]), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
        await this.insertLines(trx, reversalId, le, reverseLines(lines));
        await trx.updateTable('fin_vouchers').set((eb) => ({ reversed_by_id: toBin(reversalId!), history: hist, updated_by: toBin(r.me), updated_at: now, version: eb('version', '+', 1) })).where('id', '=', v.id).where('state', '=', 'posted').where('reversed_by_id', 'is', null).where('version', '=', Number(v.version)).executeTakeFirst().then(one);
      } else {
        const to = voucherTarget(step);
        /* a mirror of reverseVoucher voided before posting frees its original again (audit RV-01) */
        if (to === 'void' && v.reverses_id) await trx.updateTable('fin_vouchers').set((eb) => ({ reversed_by_id: null, version: eb('version', '+', 1) })).where('id', '=', v.reverses_id).where('reversed_by_id', '=', v.id).execute();
        await trx.updateTable('fin_vouchers').set((eb) => ({ state: to, ...(step === 'check' ? { checked_by: toBin(r.me), checked_at: now } : step === 'uncheck' ? { checked_by: null, checked_at: null } : {}), history: hist, updated_by: toBin(r.me), updated_at: now, version: eb('version', '+', 1) })).where('id', '=', v.id).where('state', '=', v.state).where('version', '=', Number(v.version)).executeTakeFirst().then(one);
      }
      await this.audit.record(trx, ctx, { action: `finance.voucher.${step}`, objectModule: 'finance', objectType: 'voucher', objectId: id, changes: { entity: le, from: v.state, number, reversal: reversalId, note } });
      return { number, reversalId };
    });
  }
  private async storedLines(db: Kysely<any>, id: string): Promise<VoucherLine[]> {
    const rows = await db.selectFrom('fin_voucher_lines').selectAll().where('voucher_id', '=', toBin(id)).orderBy('seq').execute();
    return rows.map((l) => ({ account: l.account, details: [l.d1, l.d2, l.d3, l.d4], debit: num(l.debit).toString(), credit: num(l.credit).toString(), currency: l.currency ?? null, fxAmount: l.fx_amount === null ? null : num(l.fx_amount).toString(), rate: l.rate === null ? null : num(l.rate).toString(), description: l.description ?? null, followNo: l.follow_no ?? null, followDate: day(l.follow_date) }));
  }
  async voucher(ctx: RequestContext, id: string) {
    const { v, r, le } = await this.voucherRow(ctx, id);
    /* A-13: reading a voucher is reading the books */
    if (!r.view) throw denied('Reading the books');
    const book = await this.needBook(r.db, le);
    const lines = await this.storedLines(r.db, id);
    const { check, unknownDetails } = await this.validate(r.db, le, lines, book, false, v.kind === 'manual' || v.source_type === 'opening-wizard');
    const accounts = await this.accountsMap(r.db, le);
    const { open } = await this.yearAt(r.db, le, day(v.date)!).catch(() => ({ open: false }));
    const independent = await this.independent(r.db);
    const author = fromBin(v.author) === r.me || json<string[]>(v.editors, []).includes(r.me);
    /* A-21: a posted voucher of a closed period is still reversed, dated today, when today's period is open (as step() does) */
    const todayOpen = !open && v.state === 'posted' ? (await this.yearAt(r.db, le, localDay(r.entity.country)).catch(() => ({ open: false }))).open : false;
    const steps = (['draft', 'check', 'uncheck', 'post', 'reverse', 'void'] as const).filter((s) => checkVoucherStep(s, { state: v.state as VoucherState, author, post: r.post, write: r.write, independent, periodOpen: open || (s === 'reverse' && todayOpen), valid: true, system: v.kind !== 'manual' && v.source_type !== 'opening-wizard' }) === null && !(s === 'reverse' && (v.reversed_by_id || v.source_type === 'year-end')));
    return {
      id, entity: r.entity, book, number: v.number === null ? null : Number(v.number), draftNo: Number(v.draft_no), date: day(v.date)!, description: v.description ?? null, reference: v.reference ?? null, state: v.state as VoucherState, kind: v.kind as string,
      reversesId: v.reverses_id ? fromBin(v.reverses_id) : null, reversedById: v.reversed_by_id ? fromBin(v.reversed_by_id) : null, author: fromBin(v.author), checkedBy: v.checked_by ? fromBin(v.checked_by) : null, postedBy: v.posted_by ? fromBin(v.posted_by) : null, postedAt: iso(v.posted_at),
      lines: lines.map((l) => ({ ...l, accountName: accounts.get(l.account)?.name ?? null })), check, unknownDetails, periodOpen: open, version: Number(v.version), history: json<{ at: string; by: string; step: string; note: string | null }[]>(v.history, []),
      files: await this.documents.list(r.db, { module: 'finance', type: 'voucher', id }, 'attachment'),
      /* GL-15: where a system voucher came from, so the page links back to it */
      source: v.source_type ? { module: String(v.source_module ?? 'finance'), type: String(v.source_type) } : null,
      can: { edit: (v.state === 'note' || v.state === 'draft') && r.write && v.kind === 'manual', steps, selfPosting: independent && author && v.state === 'checked', attach: r.write, detach: r.write && v.state !== 'posted' && v.state !== 'void' },
      names: await this.names([fromBin(v.author), v.checked_by ? fromBin(v.checked_by) : '', v.posted_by ? fromBin(v.posted_by) : '', ...json<{ by: string }[]>(v.history, []).map((h) => h.by)]),
    };
  }
  /* GL-07 (F-8): post every checked voucher up to a date at once, oldest first, so the permanent numbers follow the
     dates. Each one goes through the same step as by hand (rights, independence, open period, validity); one that cannot
     be posted is left as it is and reported with its reason, the others still go. */
  async postBatch(ctx: RequestContext, le: string, to: string): Promise<{ posted: { id: string; number: number | null }[]; skipped: { id: string; draftNo: number; reason: string }[] }> {
    const r = await this.rights(ctx, le);
    if (!r.post) throw denied('Posting needs the right to post vouchers');
    const rows = await r.db.selectFrom('fin_vouchers').select(['id', 'draft_no', 'version']).where('legal_entity_id', '=', toBin(le)).where('state', '=', 'checked').where('date', '<=', to)
      .orderBy('date').orderBy('draft_no').limit(500).execute();
    const posted: { id: string; number: number | null }[] = []; const skipped: { id: string; draftNo: number; reason: string }[] = [];
    for (const v of rows) {
      const id = fromBin(v.id);
      try { posted.push({ id, number: (await this.step(ctx, id, 'post', null, Number(v.version))).number }); }
      catch (e) { skipped.push({ id, draftNo: Number(v.draft_no), reason: e instanceof ProblemException ? e.slug : 'error' }); }
    }
    await this.audit.record(r.db, ctx, { action: 'finance.voucher.post-batch', objectModule: 'finance', objectType: 'voucher', objectId: le, changes: { entity: le, to, posted: posted.length, skipped: skipped.length } });
    return { posted, skipped };
  }
  /* GL-12: the supporting documents of a voucher (rule: @pax/domain voucher-files.ts) */
  async setVoucherFiles(ctx: RequestContext, id: string, fileIds: string[]): Promise<void> {
    const { v, r } = await this.voucherRow(ctx, id);
    const owner = { module: 'finance', type: 'voucher', id };
    await r.db.transaction().execute(async (trx) => {
      /* the voucher row is locked so two people changing its files see each other */
      const cur = await trx.selectFrom('fin_vouchers').select('state').where('id', '=', v.id).forUpdate().executeTakeFirst();
      const have = (await this.documents.list(trx, owner, 'attachment')).map((x) => x.id);
      const issue = voucherFilesChange(String(cur?.state ?? v.state), have, fileIds.map((x) => x.toLowerCase()), r.write);
      if (issue === 'not-allowed') throw denied('Writing vouchers');
      if (issue === 'evidence-kept') throw new ProblemException(409, 'evidence-kept', 'The documents of a posted voucher are kept; a late one may be added');
      if (issue === 'too-many') throw invalid('Too many files', 'fileIds');
      await this.documents.sync(trx, ctx, owner, 'attachment', fileIds);
    });
  }
  async voucherFile(ctx: RequestContext, id: string, fileId: string) {
    const { r } = await this.voucherRow(ctx, id);
    if (!r.view) throw denied('Reading the books');
    return this.documents.read(ctx, fileId, { module: 'finance', type: 'voucher', id });
  }
  /* GL-09: the descriptions this company writes most, offered while typing */
  async descriptions(ctx: RequestContext, le: string): Promise<{ voucher: string[]; line: string[] }> {
    const r = await this.rights(ctx, le);
    if (!r.view) throw denied('Reading the books');
    const top = async (table: 'fin_vouchers' | 'fin_voucher_lines') => (await r.db.selectFrom(table).select(['description']).select((eb) => eb.fn.countAll().as('n'))
      .where('legal_entity_id', '=', toBin(le)).where('description', 'is not', null).where('description', '!=', '').groupBy('description').orderBy('n', 'desc').limit(40).execute())
      .map((x) => String(x.description)).filter((x) => !x.startsWith('↺'));
    return { voucher: await top('fin_vouchers'), line: await top('fin_voucher_lines') };
  }
  async vouchers(ctx: RequestContext, le: string, q: { from?: string; to?: string; state?: string; q?: string }) {
    const r = await this.rights(ctx, le);
    if (!r.view) throw denied('Reading the books');
    await this.needBook(r.db, le);
    let sel = r.db.selectFrom('fin_vouchers').selectAll().where('legal_entity_id', '=', toBin(le));
    if (q.from) sel = sel.where('date', '>=', q.from);
    if (q.to) sel = sel.where('date', '<=', q.to);
    if (q.state) sel = sel.where('state', '=', q.state);
    if (q.q) sel = sel.where((eb) => eb.or([eb('description', 'like', `%${q.q}%`), eb('reference', 'like', `%${q.q}%`)]));
    const rows = await sel.orderBy('date', 'desc').orderBy('draft_no', 'desc').limit(500).execute();
    return { items: rows.map((v) => ({ id: fromBin(v.id), number: v.number === null ? null : Number(v.number), draftNo: Number(v.draft_no), date: day(v.date)!, description: v.description ?? null, reference: v.reference ?? null, state: v.state, kind: v.kind, total: num(v.total).toString(), author: fromBin(v.author), reversed: !!v.reversed_by_id })), can: { write: r.write, post: r.post }, names: await this.names(rows.map((v) => fromBin(v.author))) };
  }

  /* ---------------------------------------------------------------- reports (posted lines only) */
  private async posted(db: Kysely<any>, le: string, to: string, closingFrom: string | null = null): Promise<PostedLine[]> {
    const rows = (await db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id').select(['l.account', 'l.debit', 'l.credit', 'l.d1', 'l.d2', 'l.d3', 'l.d4', 'v.date', 'v.kind', 'v.source_type'])
      .where('l.legal_entity_id', '=', toBin(le)).where('v.state', '=', 'posted').where('v.date', '<=', to).execute())
      /* ADR-071: the closing vouchers of the period shown are left out, so its result is not shown as zero; A-04: so is
         the next year's year-end opening voucher inside the range, which mirrors them (else every balance counts twice) */
      .filter((x) => !(closingFrom && ((x.kind === 'closing' && day(x.date)! >= closingFrom) || (x.kind === 'opening' && x.source_type === 'year-end' && day(x.date)! > closingFrom))));
    return rows.map((x) => ({ account: x.account, date: day(x.date)!, debit: num(x.debit).toString(), credit: num(x.credit).toString(), details: [x.d1, x.d2, x.d3, x.d4] }));
  }
  async trial(ctx: RequestContext, le: string, q: { from: string; to: string; level?: number; detail?: number }) {
    const r = await this.rights(ctx, le);
    if (!r.view) throw denied('Reading the books');
    const book = await this.needBook(r.db, le);
    const rows = trialBalance(await this.posted(r.db, le, q.to, q.from), book.standard, q.from, q.to, { level: q.level, decimals: book.decimals, detailLevel: q.detail });
    const names = new Map((await r.db.selectFrom('fin_accounts').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).execute()).map((a) => [a.code as string, a.name as string]));
    const dnames = new Map((await r.db.selectFrom('fin_details').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).execute()).map((a) => [a.code as string, a.name as string]));
    return { book, from: q.from, to: q.to, rows: rows.map((x) => { const [code, det] = x.account.split('|'); return { ...x, code: code!, detail: det ?? null, name: names.get(code!) ?? null, detailName: det ? dnames.get(det) ?? null : null }; }) };
  }
  async ledger(ctx: RequestContext, le: string, q: { account: string; from: string; to: string; detail?: string; follow?: string }) {
    const r = await this.rights(ctx, le);
    if (!r.view) throw denied('Reading the books');
    const book = await this.needBook(r.db, le);
    let sel = r.db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id')
      .select(['v.id', 'v.number', 'v.date', 'v.description as vdesc', 'l.description', 'l.debit', 'l.credit', 'l.d1', 'l.d2', 'l.d3', 'l.d4', 'l.account', 'l.currency', 'l.fx_amount', 'l.follow_no', 'l.follow_date'])
      .where('l.legal_entity_id', '=', toBin(le)).where('v.state', '=', 'posted').where('l.account', 'like', `${q.account}%`).where('v.date', '<=', q.to);
    if (q.detail) sel = sel.where((eb) => eb.or([eb('l.d1', '=', q.detail!), eb('l.d2', '=', q.detail!), eb('l.d3', '=', q.detail!), eb('l.d4', '=', q.detail!)]));
    /* GL-05: the lines of one tracking number; the balance then shows whether the matter is settled */
    if (q.follow) sel = sel.where('l.follow_no', '=', q.follow);
    const rows = await sel.orderBy('v.date').orderBy('v.number').execute();
    let opening = new Decimal(0);
    let run = new Decimal(0);
    const out = [];
    for (const x of rows) {
      const v = num(x.debit).minus(num(x.credit));
      if (day(x.date)! < q.from) { opening = opening.plus(v); continue; }
      if (!out.length) run = opening;
      run = run.plus(v);
      out.push({ voucherId: fromBin(x.id), number: x.number === null ? null : Number(x.number), date: day(x.date)!, account: x.account, description: x.description ?? x.vdesc ?? null, details: [x.d1, x.d2, x.d3, x.d4], debit: num(x.debit).toFixed(book.decimals), credit: num(x.credit).toFixed(book.decimals), balance: run.toFixed(book.decimals), currency: x.currency ?? null, fxAmount: x.fx_amount === null ? null : num(x.fx_amount).toString(), followNo: x.follow_no ?? null, followDate: day(x.follow_date) });
    }
    return { book, account: q.account, opening: opening.toFixed(book.decimals), closing: (out.length ? run : opening).toFixed(book.decimals), rows: out };
  }
  async statements(ctx: RequestContext, le: string, at: string) {
    const r = await this.rights(ctx, le);
    if (!r.view) throw denied('Reading the books');
    const book = await this.needBook(r.db, le);
    const { y } = await this.yearAt(r.db, le, at);
    const s = statements(await this.posted(r.db, le, at, day(y.starts_on)!), book.standard, day(y.starts_on)!, at, book.decimals);
    const names = new Map((await r.db.selectFrom('fin_accounts').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).where('code', 'in', s.classes.map((c) => c.class).concat(['0'])).execute()).map((a) => [a.code as string, a.name as string]));
    return { book, at, yearStart: day(y.starts_on)!, ...s, classes: s.classes.map((c) => ({ ...c, name: names.get(c.class) ?? null })) };
  }
}
