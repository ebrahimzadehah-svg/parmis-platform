/* Treasury, step F-2a (ADR-064; FINANCE_DESIGN.md). Banks and cash boxes of each legal entity (on a ledger account and a
   "bank" detail); receipts, payments and transfers; received and issued cheques through their allowed steps. Every
   event makes one system voucher (a draft that accounting checks and posts; its source key is unique, so an event is
   never booked twice). Rights at the legal entity: finance.treasury.write records, finance.treasury.manage sets up;
   reading needs any finance right. Rules: @pax/domain treasury.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { carryAllocations, chequeStepReleases, chequeSeries, layoutIssue, type ChequeLayout, type SeriesInput, DEFAULT_CHEQUE_ACCOUNTS, bookLeaves, chequeReplaceLines, leafCheck, normalizeSayad, validSayad, type ChequeBook, chequeOpenLines, chequeStepLines, chequeSteps, postable, treasuryLines, type ChequeAccounts, type ChequeDirection, type ChequeState, type ChequeStep, type PostTo, type TreasuryKind } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const day = (v: unknown) => String(v).slice(0, 10);
const amountOk = (a: string, decimals: number) => { try { const d = new Decimal(a); return d.gt(0) && d.decimalPlaces() <= decimals; } catch { return false; } };
const details = (d: (string | null)[] | undefined | null) => [0, 1, 2, 3].map((i) => d?.[i]?.trim() || null);

export interface TreasuryAccountInput { code: string; name: string; kind: 'bank' | 'cash' | 'petty'; ledgerAccount: string; bankName?: string | null; accountNo?: string | null; iban?: string | null; active?: boolean; custodianUserId?: string | null; ceiling?: string | null }
export interface TxnInput { kind: TreasuryKind; date: string; treasuryId: string; toTreasuryId?: string | null; counterAccount?: string | null; counterDetails?: (string | null)[]; amount: string; method: 'cash' | 'transfer' | 'card' | 'other'; reference?: string | null; description?: string | null; posTerminalId?: string | null }
export interface ChequeInput extends ChequeFields { direction: ChequeDirection; number: string; bankName: string | null; dueDate: string; date: string; amount: string; partyAccount: string; partyDetails?: (string | null)[]; treasuryId?: string | null; description?: string | null }
export interface ChequeFields { sayadId?: string | null; series?: string | null; branch?: string | null; accountNo?: string | null; drawer?: string | null }
export interface ChequeReplaceInput extends ChequeFields { number: string; bankName?: string | null; dueDate: string; date: string; amount: string; note?: string | null; expectedVersion: number }
export interface ChequeStepInput { step: ChequeStep; date: string; treasuryId?: string | null; endorseeAccount?: string | null; endorseeDetails?: (string | null)[]; note?: string | null; expectedVersion: number;
  /* F-9g (TR-11): for a cheque the endorsee gives back, the ownership in the Sayad system (recorded, not checked: no connection) */
  ownership?: 'confirmed' | 'pending' | 'not-applicable' | null }

@Injectable()
export class TreasuryService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async may(ctx: RequestContext, le: string, need: 'read' | 'write' | 'manage') {
    const r = await this.finance.rights(ctx, le);
    if (need === 'write' && !r.treasury) throw denied('Recording treasury needs the treasury right');
    if (need === 'manage' && !r.treasuryManage) throw denied('Setting up the treasury needs its right');
    const book = await this.finance.bookOf(r.db, le);
    return { ...r, book };
  }
  private async treasury(db: Kysely<any>, le: string, id: string) {
    const t = await db.selectFrom('fin_treasury_accounts').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(id)).executeTakeFirst();
    if (!t) throw new ProblemException(400, 'validation', 'A bank or cash box of this company', {}, [{ path: 'treasuryId', message: 'unknown' }]);
    if (!t.active) throw new ProblemException(409, 'invalid-state', 'This bank or cash box is inactive');
    return t;
  }
  private postTo(t: Row): PostTo { return { account: t.ledger_account, details: [t.code] }; }
  private async settings(db: Kysely<any>, le: string, standard: 'ir' | 'fr') {
    const s = await db.selectFrom('fin_treasury_settings').selectAll().where('legal_entity_id', '=', toBin(le)).executeTakeFirst();
    const d = DEFAULT_CHEQUE_ACCOUNTS[standard];
    return { receivable: s?.receivable_account ?? d?.receivable ?? null, inCollection: s?.in_collection_account ?? d?.inCollection ?? null, payable: s?.payable_account ?? d?.payable ?? null, saved: !!s };
  }

  /* ---------------------------------------------------------------- set-up */
  async overview(ctx: RequestContext, le: string) {
    const r = await this.may(ctx, le, 'read');
    const accounts = await r.db.selectFrom('fin_treasury_accounts').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    /* the balance of each bank or box from posted lines (its ledger account and detail) */
    const bal = await r.db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id')
      .select(['l.account', 'l.d1', (eb) => eb.fn.sum<string>('l.debit').as('d'), (eb) => eb.fn.sum<string>('l.credit').as('c')])
      .where('l.legal_entity_id', '=', toBin(le)).where('v.state', '=', 'posted').groupBy(['l.account', 'l.d1']).execute();
    const balanceOf = (a: Row) => { const b = bal.find((x: Row) => x.account === a.ledger_account && x.d1 === a.code); return b ? new Decimal(b.d ?? 0).minus(b.c ?? 0).toFixed(r.book.decimals) : new Decimal(0).toFixed(r.book.decimals); };
    const s = await this.settings(r.db, le, r.book.standard);
    return {
      book: { currency: r.book.currency, decimals: r.book.decimals, standard: r.book.standard, calendar: r.book.calendar },
      accounts: accounts.map((a: Row) => ({ id: fromBin(a.id), code: a.code, name: a.name, kind: a.kind, chequeLayout: a.cheque_layout ? json<ChequeLayout>(a.cheque_layout, null as never) : null, custodianUserId: a.custodian_user_id ? fromBin(a.custodian_user_id) : null, ceiling: a.ceiling === null || a.ceiling === undefined ? null : new Decimal(a.ceiling).toString(), ledgerAccount: a.ledger_account, bankName: a.bank_name ?? null, accountNo: a.account_no ?? null, iban: a.iban ?? null, currency: a.currency, active: !!a.active, balance: balanceOf(a), version: Number(a.version) })),
      settings: { receivable: s.receivable, inCollection: s.inCollection, payable: s.payable },
      can: { write: r.treasury, manage: r.treasuryManage },
    };
  }

  async saveAccount(ctx: RequestContext, le: string, b: TreasuryAccountInput): Promise<{ id: string }> {
    const r = await this.may(ctx, le, 'manage');
    if (!postable(b.ledgerAccount, r.book.standard)) throw new ProblemException(400, 'validation', 'A ledger account of the last level', {}, [{ path: 'ledgerAccount', message: 'level' }]);
    const acc = await r.db.selectFrom('fin_accounts').select(['active']).where('legal_entity_id', '=', toBin(le)).where('code', '=', b.ledgerAccount).executeTakeFirst();
    if (!acc?.active) throw new ProblemException(400, 'validation', 'An active ledger account', {}, [{ path: 'ledgerAccount', message: 'unknown' }]);
    if (b.iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(b.iban.replace(/\s+/g, ''))) throw new ProblemException(400, 'validation', 'An IBAN (country, check digits, account)', {}, [{ path: 'iban', message: 'format' }]);
    const cur = await r.db.selectFrom('fin_treasury_accounts').selectAll().where('legal_entity_id', '=', toBin(le)).where('code', '=', b.code).executeTakeFirst();
    const id = cur ? fromBin(cur.id) : uuidv7();
    await r.db.transaction().execute(async (trx) => {
      await this.finance.ensureDetail(trx, le, r.me, b.code, b.name);
      if (b.kind === 'petty' && !b.custodianUserId) throw new ProblemException(400, 'validation', 'The custodian of the fund', {}, [{ path: 'custodianUserId', message: 'required' }]);
      const v = { kind: b.kind, name: b.name, ledger_account: b.ledgerAccount, bank_name: b.bankName ?? null, account_no: b.accountNo ?? null, iban: b.iban ? b.iban.replace(/\s+/g, '') : null, active: b.active ?? true, custodian_user_id: b.kind === 'petty' && b.custodianUserId ? toBin(b.custodianUserId) : null, ceiling: b.kind === 'petty' ? b.ceiling ?? null : null };
      if (cur) await trx.updateTable('fin_treasury_accounts').set((eb) => ({ ...v, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('fin_treasury_accounts').values({ id: toBin(id), legal_entity_id: toBin(le), code: b.code, currency: r.book.currency, ...v, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      /* a change of bank details is audited with what it was (FINANCE_DESIGN §9, D-80) */
      await this.audit.record(trx, ctx, { action: cur ? 'finance.treasury.account.changed' : 'finance.treasury.account.added', objectModule: 'finance', objectType: 'treasury-account', objectId: id, changes: { entity: le, code: b.code, kind: b.kind, before: cur ? { iban: cur.iban, accountNo: cur.account_no, ledger: cur.ledger_account, custodian: cur.custodian_user_id ? fromBin(cur.custodian_user_id) : null } : null, after: { iban: v.iban, accountNo: v.account_no, ledger: v.ledger_account, custodian: b.custodianUserId ?? null, ceiling: v.ceiling } } });
    });
    return { id };
  }

  async saveSettings(ctx: RequestContext, le: string, b: { receivable: string; inCollection: string; payable: string }): Promise<void> {
    const r = await this.may(ctx, le, 'manage');
    for (const [k, code] of Object.entries(b)) {
      const a = await r.db.selectFrom('fin_accounts').select('active').where('legal_entity_id', '=', toBin(le)).where('code', '=', code).executeTakeFirst();
      if (!a?.active || !postable(code, r.book.standard)) throw new ProblemException(400, 'validation', 'An active ledger account of the last level', {}, [{ path: k, message: 'unknown' }]);
    }
    await r.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('fin_treasury_settings').where('legal_entity_id', '=', toBin(le)).execute();
      await trx.insertInto('fin_treasury_settings').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), receivable_account: b.receivable, in_collection_account: b.inCollection, payable_account: b.payable, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.treasury.settings', objectModule: 'finance', objectType: 'treasury-settings', objectId: le, changes: b });
    });
  }

  /* ---------------------------------------------------------------- receipts, payments, transfers */
  async record(ctx: RequestContext, le: string, b: TxnInput): Promise<{ id: string; voucherId: string }> {
    const r = await this.may(ctx, le, 'write');
    return r.db.transaction().execute((trx) => this.recordIn(trx, ctx, le, r.me, r.book.decimals, b));
  }
  /* a receipt, payment or transfer inside a transaction (the payment batches of ADR-068 record several at once) */
  async recordIn(trx: Kysely<any>, ctx: RequestContext, le: string, me: string, decimals: number, b: TxnInput): Promise<{ id: string; voucherId: string }> {
    if (!amountOk(b.amount, decimals)) throw new ProblemException(400, 'validation', 'A positive amount in the book currency', {}, [{ path: 'amount', message: 'amount' }]);
    /* F-9c (TR-03): a card receipt on a terminal waits on the terminal's clearing account until it is settled into the bank */
    const pos = b.posTerminalId ? await trx.selectFrom('fin_pos_terminals').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(b.posTerminalId)).executeTakeFirst() : null;
    if (b.posTerminalId && (!pos || !pos.active)) throw new ProblemException(400, 'validation', 'An active card terminal of this company', {}, [{ path: 'posTerminalId', message: 'unknown' }]);
    if (pos && b.kind !== 'receipt') throw new ProblemException(400, 'validation', 'A card terminal takes receipts only', {}, [{ path: 'posTerminalId', message: 'kind' }]);
    const t = pos ? await this.treasury(trx, le, fromBin(pos.treasury_id)) : await this.treasury(trx, le, b.treasuryId);
    let counter: PostTo;
    if (b.kind === 'transfer') {
      if (!b.toTreasuryId || b.toTreasuryId === b.treasuryId) throw new ProblemException(400, 'validation', 'Another bank or cash box', {}, [{ path: 'toTreasuryId', message: 'required' }]);
      counter = this.postTo(await this.treasury(trx, le, b.toTreasuryId));
    } else {
      if (!b.counterAccount) throw new ProblemException(400, 'validation', 'The account on the other side', {}, [{ path: 'counterAccount', message: 'required' }]);
      counter = { account: b.counterAccount.trim(), details: details(b.counterDetails) };
    }
    const id = uuidv7();
    const description = b.description?.trim() || null;
    const lines = treasuryLines(b.kind, new Decimal(b.amount).toFixed(decimals), pos ? { account: pos.clearing_account, details: [pos.code] } : this.postTo(t), counter, description);
    const vid = await this.finance.systemVoucher(trx, ctx, le, me, { date: b.date, description: description ?? b.kind, reference: b.reference ?? null, lines, sourceType: `treasury-${b.kind}`, sourceKey: id });
    await trx.insertInto('fin_treasury_txns').values({ id: toBin(id), legal_entity_id: toBin(le), kind: b.kind, date: b.date, treasury_id: t.id, to_treasury_id: b.kind === 'transfer' ? toBin(b.toTreasuryId!) : null, counter_account: b.kind === 'transfer' ? null : counter.account, counter_details: b.kind === 'transfer' ? null : JSON.stringify(counter.details), amount: lines[0]!.debit, method: pos ? 'card' : b.method, pos_terminal_id: pos ? pos.id : null, reference: b.reference ?? null, description, voucher_id: toBin(vid), created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(trx, ctx, { action: `finance.treasury.${b.kind}`, objectModule: 'finance', objectType: 'treasury-txn', objectId: id, changes: { entity: le, date: b.date, amount: lines[0]!.debit, treasury: t.code, voucher: vid } });
    return { id, voucherId: vid };
  }

  async txns(ctx: RequestContext, le: string, q: { from?: string; to?: string }) {
    const r = await this.may(ctx, le, 'read');
    let s = r.db.selectFrom('fin_treasury_txns as x').innerJoin('fin_treasury_accounts as t', 't.id', 'x.treasury_id').leftJoin('fin_treasury_accounts as u', 'u.id', 'x.to_treasury_id').leftJoin('fin_vouchers as v', 'v.id', 'x.voucher_id').leftJoin('fin_pos_terminals as p', 'p.id', 'x.pos_terminal_id')
      .select(['p.code as pcode', 'x.pos_settlement_id', 'x.id', 'x.kind', 'x.date', 'x.amount', 'x.method', 'x.reference', 'x.description', 'x.counter_account', 'x.counter_details', 'x.voucher_id', 't.code as tcode', 't.name as tname', 'u.code as ucode', 'v.state as vstate', 'v.number as vnumber', 'v.draft_no as vdraft'])
      .where('x.legal_entity_id', '=', toBin(le));
    if (q.from) s = s.where('x.date', '>=', q.from);
    if (q.to) s = s.where('x.date', '<=', q.to);
    const rows = await s.orderBy('x.date', 'desc').limit(500).execute();
    return { items: rows.map((x: Row) => ({ id: fromBin(x.id), kind: x.kind, date: day(x.date), amount: String(x.amount), method: x.method, reference: x.reference ?? null, description: x.description ?? null, treasury: { code: x.tcode, name: x.tname }, toTreasury: x.ucode ?? null, counterAccount: x.counter_account ?? null, counterDetails: json<(string | null)[]>(x.counter_details, []), pos: x.pcode ? { code: x.pcode as string, settled: !!x.pos_settlement_id } : null, voucher: { id: fromBin(x.voucher_id), state: x.vstate, number: x.vnumber === null ? null : Number(x.vnumber), draftNo: Number(x.vdraft) } })) };
  }

  /* ---------------------------------------------------------------- cheques */
  private async chequeAccounts(db: Kysely<any>, le: string, standard: 'ir' | 'fr', party: PostTo, bank: PostTo | null): Promise<ChequeAccounts> {
    const s = await this.settings(db, le, standard);
    if (!s.receivable || !s.inCollection || !s.payable) throw new ProblemException(409, 'treasury-settings', 'Set the cheque accounts of this company first');
    /* the receivable and payable notes carry the party's details; in collection carries the bank's */
    return { receivable: { account: s.receivable, details: party.details }, inCollection: { account: s.inCollection, details: bank?.details ?? [] }, payable: { account: s.payable, details: party.details } };
  }

  async addCheque(ctx: RequestContext, le: string, b: ChequeInput): Promise<{ id: string; voucherId: string }> {
    const r = await this.may(ctx, le, 'write');
    return r.db.transaction().setIsolationLevel('read committed').execute((trx) => this.openCheque(trx, ctx, le, r, b));
  }

  /* F-9h (TR-06): a series of cheques, received or issued, in one go: every one or none */
  async addSeries(ctx: RequestContext, le: string, b: Omit<ChequeInput, 'number' | 'dueDate' | 'amount' | 'sayadId'> & { plan: SeriesInput }): Promise<{ created: { id: string; number: string; voucherId: string }[] }> {
    const r = await this.may(ctx, le, 'write');
    const res = chequeSeries(b.plan, r.book.decimals, r.book.calendar);
    if ('issue' in res) throw new ProblemException(400, 'validation', res.issue === 'amount' ? 'An amount (or a total) in the book currency, for every cheque' : `The series: ${res.issue}`, {}, [{ path: `plan.${res.issue === 'months' ? 'everyMonths' : res.issue === 'date' ? 'firstDue' : res.issue === 'number' ? 'firstNumber' : res.issue}`, message: res.issue }]);
    const { plan: _p, ...rest } = b;
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const created: { id: string; number: string; voucherId: string }[] = [];
      for (const [i, x] of res.rows.entries()) {
        try { created.push({ ...(await this.openCheque(trx, ctx, le, r, { ...rest, number: x.number, dueDate: x.dueDate, amount: x.amount })), number: x.number }); }
        catch (e) { if (e instanceof ProblemException) (e as ProblemException & { detail?: string }).message = `Cheque ${i + 1} (${x.number}): ${e.message}`; throw e; }
      }
      return { created };
    });
  }

  /* F-9h (TR-10): one step for many cheques (deposit to a bank, cleared, bounced…): each its own voucher; those that
     cannot take it are reported with the reason and the others go on */
  async batchStep(ctx: RequestContext, le: string, b: { items: { id: string; expectedVersion: number }[]; step: ChequeStep; date: string; treasuryId?: string | null; note?: string | null }): Promise<{ done: { id: string; voucherId: string }[]; failed: { id: string; reason: string }[] }> {
    await this.may(ctx, le, 'write');
    const done: { id: string; voucherId: string }[] = []; const failed: { id: string; reason: string }[] = [];
    for (const x of b.items) {
      const c = await this.finance.tenantDb(ctx).selectFrom('fin_cheques').select('legal_entity_id').where('id', '=', toBin(x.id)).executeTakeFirst();
      if (!c || fromBin(c.legal_entity_id) !== le) { failed.push({ id: x.id, reason: 'not-found' }); continue; }
      try { const s = await this.chequeStep(ctx, x.id, { step: b.step, date: b.date, treasuryId: b.treasuryId ?? null, note: b.note ?? null, expectedVersion: x.expectedVersion }); done.push({ id: x.id, voucherId: s.voucherId }); }
      catch (e) { failed.push({ id: x.id, reason: (e as { slug?: string }).slug ?? 'error' }); }
    }
    return { done, failed };
  }

  /* one cheque's first entry, inside the caller's transaction */
  private async openCheque(db: Kysely<any>, ctx: RequestContext, le: string, r: Awaited<ReturnType<TreasuryService['may']>>, b: ChequeInput): Promise<{ id: string; voucherId: string }> {
    if (!amountOk(b.amount, r.book.decimals)) throw new ProblemException(400, 'validation', 'A positive amount in the book currency', {}, [{ path: 'amount', message: 'amount' }]);
    const party: PostTo = { account: b.partyAccount.trim(), details: details(b.partyDetails) };
    let bank: Row | null = null;
    if (b.direction === 'issued') { if (!b.treasuryId) throw new ProblemException(400, 'validation', 'The bank the cheque is drawn on', {}, [{ path: 'treasuryId', message: 'required' }]); bank = await this.treasury(db, le, b.treasuryId); if (bank.kind !== 'bank') throw new ProblemException(400, 'validation', 'A bank, not a cash box', {}, [{ path: 'treasuryId', message: 'kind' }]); }
    /* F-9n (audit AU-H2): our cheques of one bank are numbered one after the other: the bank is locked before its leaves
       and the duplicates are read, so two at once never take the same leaf */
    if (bank) await db.selectFrom('fin_treasury_accounts').select('id').where('id', '=', bank.id).forUpdate().executeTakeFirst();
    const dup = await db.selectFrom('fin_cheques').select('id').where('legal_entity_id', '=', toBin(le)).where('direction', '=', b.direction).where('number', '=', b.number.trim()).where('bank_name', b.bankName ? '=' : 'is', b.bankName ?? null).executeTakeFirst();
    if (dup) throw new ProblemException(409, 'duplicate', 'This cheque is already recorded', {}, [{ path: 'number', message: 'taken' }]);
    const sayad = await this.sayadOf(db, le, b.sayadId);
    const bookId = bank ? await this.leafOf(db, le, fromBin(bank.id), b.number) : null;
    const acc = await this.chequeAccounts(db, le, r.book.standard, party, bank ? this.postTo(bank) : null);
    const amount = new Decimal(b.amount).toFixed(r.book.decimals);
    const id = uuidv7();
    const description = b.description?.trim() || `${b.direction === 'received' ? '⇠' : '⇢'} ${b.number}`;
    const lines = chequeOpenLines({ direction: b.direction, amount, party, bank: bank ? this.postTo(bank) : null, endorsee: null }, acc, description);
    const state: ChequeState = b.direction === 'received' ? 'in-hand' : 'issued';
    const trx = db;
    const voucherId = await (async () => {
      const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: b.date, description, reference: b.number, lines, sourceType: 'cheque-open', sourceKey: id });
      await trx.insertInto('fin_cheques').values({ id: toBin(id), legal_entity_id: toBin(le), direction: b.direction, number: b.number.trim(), bank_name: b.bankName ?? (bank?.bank_name ?? null), due_date: b.dueDate, amount, party_account: party.account, party_details: JSON.stringify(party.details), treasury_id: bank ? bank.id : null, state, description, ...this.fields(b, sayad), book_id: bookId ? toBin(bookId) : null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await trx.insertInto('fin_cheque_events').values({ id: toBin(uuidv7()), cheque_id: toBin(id), step: b.direction === 'received' ? 'receive' : 'issue', from_state: null, to_state: state, date: b.date, voucher_id: toBin(vid), note: null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: `finance.cheque.${b.direction}`, objectModule: 'finance', objectType: 'cheque', objectId: id, changes: { entity: le, number: b.number, amount, due: b.dueDate, voucher: vid } });
      return vid;
    })();
    return { id, voucherId };
  }

  async chequeStep(ctx: RequestContext, id: string, b: ChequeStepInput): Promise<{ state: ChequeState; voucherId: string }> {
    const db0 = this.finance.tenantDb(ctx);
    const c = await db0.selectFrom('fin_cheques').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!c) throw notFound();
    const le = fromBin(c.legal_entity_id);
    const r = await this.may(ctx, le, 'write');
    if (b.expectedVersion !== Number(c.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const party: PostTo = { account: c.party_account, details: json<(string | null)[]>(c.party_details, []) };
    /* the bank of this step: given (deposit, clearing from hand) or the one it was deposited to / drawn on */
    let bankRow: Row | null = null;
    if (b.treasuryId) bankRow = await this.treasury(r.db, le, b.treasuryId);
    else if (c.treasury_id) bankRow = await r.db.selectFrom('fin_treasury_accounts').selectAll().where('id', '=', c.treasury_id).executeTakeFirst() ?? null;
    if (b.step === 'deposit' && !b.treasuryId) throw new ProblemException(400, 'validation', 'The bank it is deposited to', {}, [{ path: 'treasuryId', message: 'required' }]);
    const bank = bankRow ? this.postTo(bankRow) : null;
    let endorsee: PostTo | null = b.endorseeAccount ? { account: b.endorseeAccount.trim(), details: details(b.endorseeDetails) } : null;
    /* F-9g (AUD-008 TR-11): given back by the endorsee, the inverse goes to the supplier and details of the endorsement
       itself, read from its voucher; an endorsement whose voucher was voided goes to the accountant instead */
    let ownership: string | null = null;
    if (b.step === 'unendorse') {
      const e = await r.db.selectFrom('fin_cheque_events as e').innerJoin('fin_vouchers as v', 'v.id', 'e.voucher_id').select(['e.voucher_id', 'v.state', 'v.reversed_by_id']).where('e.cheque_id', '=', c.id).where('e.step', '=', 'endorse').orderBy('e.created_at', 'desc').executeTakeFirst() as Row | undefined;
      /* F-9m (audit AU-G1): a reversed endorsement voucher is no longer valid either: undoing it would credit the supplier twice */
      if (!e || e.state === 'void' || e.reversed_by_id) throw new ProblemException(409, 'cheque-review', 'The endorsement of this cheque has no valid voucher: the accountant corrects it by hand');
      const dl = (await r.db.selectFrom('fin_voucher_lines').selectAll().where('voucher_id', '=', e.voucher_id).execute() as Row[]).filter((l) => new Decimal(String(l.debit)).gt(0));
      if (dl.length !== 1) throw new ProblemException(409, 'cheque-review', 'The endorsement of this cheque has no single supplier line: the accountant corrects it by hand');
      endorsee = { account: dl[0]!.account, details: [dl[0]!.d1 ?? null, dl[0]!.d2 ?? null, dl[0]!.d3 ?? null, dl[0]!.d4 ?? null] };
      ownership = b.ownership ?? (c.sayad_id ? null : 'not-applicable');
      if (c.sayad_id && (ownership !== 'confirmed' && ownership !== 'pending')) throw new ProblemException(400, 'validation', 'A Sayad cheque: say whether the transfer back is confirmed in the Sayad system or pending', {}, [{ path: 'ownership', message: 'required' }]);
    }
    const acc = await this.chequeAccounts(r.db, le, r.book.standard, party, bank);
    const description = `${c.direction === 'received' ? '⇠' : '⇢'} ${c.number} · ${b.step}`;
    const res = chequeStepLines(c.state as ChequeState, b.step, { direction: c.direction, amount: String(new Decimal(c.amount).toFixed(r.book.decimals)), party, bank, endorsee }, acc, description);
    if ('issue' in res) {
      if (res.issue === 'step') throw new ProblemException(409, 'invalid-state', `"${b.step}" is not possible from "${c.state}"`, { allowed: chequeSteps(c.state as ChequeState).join(',') });
      throw new ProblemException(400, 'validation', res.issue === 'bank' ? 'The bank of this step' : 'The supplier it is endorsed to', {}, [{ path: res.issue === 'bank' ? 'treasuryId' : 'endorseeAccount', message: 'required' }]);
    }
    const n = Number((await r.db.selectFrom('fin_cheque_events').select((eb) => eb.fn.countAll().as('n')).where('cheque_id', '=', c.id).executeTakeFirst())?.n ?? 0);
    const voucherId = await r.db.transaction().execute(async (trx) => {
      const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: b.date, description, reference: c.number, lines: res.lines, sourceType: 'cheque-step', sourceKey: `${id}:${n}` });
      const upd = await trx.updateTable('fin_cheques').set((eb) => ({ state: res.to, ...(b.step === 'deposit' && bankRow ? { treasury_id: bankRow.id } : {}), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', c.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(upd.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await trx.insertInto('fin_cheque_events').values({ id: toBin(uuidv7()), cheque_id: c.id, step: b.step, from_state: c.state, to_state: res.to, date: b.date, voucher_id: toBin(vid), note: b.note?.trim() || null, ownership, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      /* F-9n (audit AU-E1): a cheque that bounces, is given back or is cancelled no longer settles its invoices */
      if (chequeStepReleases(b.step)) await trx.deleteFrom('fin_allocations').where('txn_id', '=', c.id).execute();
      await this.audit.record(trx, ctx, { action: `finance.cheque.${b.step}`, objectModule: 'finance', objectType: 'cheque', objectId: id, changes: { from: c.state, to: res.to, date: b.date, voucher: vid, note: b.note ?? null } });
      return vid;
    });
    return { state: res.to, voucherId };
  }

  /* ---------------------------------------------------------------- F-9a: Sayad identifier, cheque books, replacement */
  private fields(b: ChequeFields, sayad: string | null) {
    const t = (v: string | null | undefined, n: number) => (v?.trim() ? v.trim().slice(0, n) : null);
    return { sayad_id: sayad, series: t(b.series, 20), branch: t(b.branch, 120), account_no: t(b.accountNo, 60), drawer: t(b.drawer, 200) };
  }
  /* TR-05: sixteen digits, once per company */
  private async sayadOf(db: Kysely<any>, le: string, raw: string | null | undefined): Promise<string | null> {
    const s = normalizeSayad(raw);
    if (!validSayad(s)) throw new ProblemException(400, 'validation', 'The Sayad identifier has sixteen digits', {}, [{ path: 'sayadId', message: 'sayad' }]);
    if (s && await db.selectFrom('fin_cheques').select('id').where('legal_entity_id', '=', toBin(le)).where('sayad_id', '=', s).executeTakeFirst()) throw new ProblemException(409, 'duplicate-sayad', 'A cheque with this Sayad identifier is already recorded', {}, [{ path: 'sayadId', message: 'taken' }]);
    return s;
  }
  private async booksOf(db: Kysely<any>, le: string, treasuryId: string) {
    const books = await db.selectFrom('fin_cheque_books').selectAll().where('legal_entity_id', '=', toBin(le)).where('treasury_id', '=', toBin(treasuryId)).orderBy('first_no').execute();
    const ids = books.map((b) => b.id);
    const used = ids.length ? await db.selectFrom('fin_cheques').select(['number', 'book_id']).where('book_id', 'in', ids).execute() : [];
    const spoiled = ids.length ? await db.selectFrom('fin_cheque_spoiled').select(['number', 'book_id']).where('book_id', 'in', ids).execute() : [];
    const key = (n: unknown) => String(Number(n));
    return { books, used: new Set(used.map((x) => key(x.number))), spoiled: new Set(spoiled.map((x) => key(x.number))), usedOf: (id: Buffer) => new Set(used.filter((x) => fromBin(x.book_id) === fromBin(id)).map((x) => key(x.number))), spoiledOf: (id: Buffer) => new Set(spoiled.filter((x) => fromBin(x.book_id) === fromBin(id)).map((x) => key(x.number))) };
  }
  private asBook(b: Row): ChequeBook { return { id: fromBin(b.id), firstNo: Number(b.first_no), leaves: Number(b.leaves), state: b.state }; }
  /* TR-02: a cheque drawn on a bank that has books is a free leaf of one of its open books */
  private async leafOf(db: Kysely<any>, le: string, treasuryId: string, number: string): Promise<string | null> {
    const k = await this.booksOf(db, le, treasuryId);
    const res = leafCheck(number, k.books.map((b) => this.asBook(b)), k.used, k.spoiled);
    if ('issue' in res) throw new ProblemException(409, 'cheque-leaf', `This number is not a free leaf of an open cheque book of this bank (${res.issue})`, { issue: res.issue }, [{ path: 'number', message: res.issue }]);
    return res.bookId;
  }

  async books(ctx: RequestContext, le: string) {
    const r = await this.may(ctx, le, 'read');
    const banks = await r.db.selectFrom('fin_treasury_accounts').select(['id', 'code', 'name']).where('legal_entity_id', '=', toBin(le)).where('kind', '=', 'bank').execute();
    const out = [];
    for (const t of banks) {
      const k = await this.booksOf(r.db, le, fromBin(t.id));
      for (const b of k.books) out.push({ id: fromBin(b.id), treasuryId: fromBin(t.id), bank: `${t.code} · ${t.name}`, series: b.series ?? null, firstNo: String(b.first_no), leaves: Number(b.leaves), sayad: Boolean(b.sayad), receivedOn: b.received_on ? day(b.received_on) : null, state: b.state as 'active' | 'closed', note: b.note ?? null, ...bookLeaves(this.asBook(b), k.usedOf(b.id), k.spoiledOf(b.id)) });
    }
    return { items: out, can: { manage: r.treasuryManage, write: r.treasury } };
  }
  async addBook(ctx: RequestContext, le: string, b: { treasuryId: string; series?: string | null; firstNo: string; leaves: number; sayad: boolean; receivedOn?: string | null; note?: string | null }): Promise<{ id: string }> {
    const r = await this.may(ctx, le, 'manage');
    const bank = await this.treasury(r.db, le, b.treasuryId);
    if (bank.kind !== 'bank') throw new ProblemException(400, 'validation', 'A bank, not a cash box', {}, [{ path: 'treasuryId', message: 'kind' }]);
    const first = Number(b.firstNo);
    const k = await this.booksOf(r.db, le, b.treasuryId);
    if (k.books.some((x) => first < Number(x.first_no) + Number(x.leaves) && Number(x.first_no) < first + b.leaves)) throw new ProblemException(409, 'book-overlap', 'These leaves overlap another cheque book of this bank', {}, [{ path: 'firstNo', message: 'overlap' }]);
    const id = uuidv7();
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_cheque_books').values({ id: toBin(id), legal_entity_id: toBin(le), treasury_id: bank.id, series: b.series?.trim() || null, first_no: first, leaves: b.leaves, sayad: b.sayad, received_on: b.receivedOn ?? null, state: 'active', note: b.note?.trim() || null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.cheque-book.added', objectModule: 'finance', objectType: 'cheque-book', objectId: id, changes: { entity: le, bank: bank.code, first, leaves: b.leaves } });
    });
    return { id };
  }
  private async bookRow(ctx: RequestContext, id: string, need: 'write' | 'manage') {
    const db0 = this.finance.tenantDb(ctx);
    const b = await db0.selectFrom('fin_cheque_books').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!b) throw notFound();
    const r = await this.may(ctx, fromBin(b.legal_entity_id), need);
    return { b, r, le: fromBin(b.legal_entity_id) };
  }
  async setBook(ctx: RequestContext, id: string, state: 'active' | 'closed'): Promise<void> {
    const { b, r } = await this.bookRow(ctx, id, 'manage');
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_cheque_books').set((eb) => ({ state, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', b.id).execute();
      await this.audit.record(trx, ctx, { action: `finance.cheque-book.${state}`, objectModule: 'finance', objectType: 'cheque-book', objectId: id, changes: { state } });
    });
  }
  /* a spoiled leaf (torn, mis-written) is recorded with its reason, so it is never used and is accounted for */
  async spoilLeaf(ctx: RequestContext, id: string, b: { number: string; reason: string; date: string }): Promise<void> {
    const { b: book, r, le } = await this.bookRow(ctx, id, 'write');
    const k = await this.booksOf(r.db, le, fromBin(book.treasury_id));
    const res = leafCheck(b.number, [this.asBook(book)], k.usedOf(book.id), k.spoiledOf(book.id));
    if ('issue' in res) throw new ProblemException(409, 'cheque-leaf', `This leaf cannot be spoiled (${res.issue})`, { issue: res.issue }, [{ path: 'number', message: res.issue }]);
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_cheque_spoiled').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), book_id: book.id, number: String(Number(b.number)), reason: b.reason.trim(), spoiled_on: b.date, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.cheque-book.spoiled', objectModule: 'finance', objectType: 'cheque-book', objectId: id, changes: { number: b.number, reason: b.reason } });
    });
  }

  /* TR-12: the cheque is replaced by a new one (another date, number or amount); the old one is kept, linked to the new */
  async replaceCheque(ctx: RequestContext, id: string, b: ChequeReplaceInput): Promise<{ id: string; voucherId: string }> {
    const db0 = this.finance.tenantDb(ctx);
    const c = await db0.selectFrom('fin_cheques').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!c) throw notFound();
    const le = fromBin(c.legal_entity_id);
    const r = await this.may(ctx, le, 'write');
    if (b.expectedVersion !== Number(c.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    if (!amountOk(b.amount, r.book.decimals)) throw new ProblemException(400, 'validation', 'A positive amount in the book currency', {}, [{ path: 'amount', message: 'amount' }]);
    const party: PostTo = { account: c.party_account, details: json<(string | null)[]>(c.party_details, []) };
    const bankRow = c.treasury_id ? await r.db.selectFrom('fin_treasury_accounts').selectAll().where('id', '=', c.treasury_id).executeTakeFirst() ?? null : null;
    const bank = c.direction === 'issued' && bankRow ? this.postTo(bankRow) : null;
    const acc = await this.chequeAccounts(r.db, le, r.book.standard, party, bank);
    const amount = new Decimal(b.amount).toFixed(r.book.decimals);
    const description = `${c.direction === 'received' ? '⇠' : '⇢'} ${c.number} → ${b.number.trim()}`;
    const lines = chequeReplaceLines(c.state as ChequeState, { direction: c.direction, amount: String(new Decimal(c.amount).toFixed(r.book.decimals)), party, bank, endorsee: null }, { direction: c.direction, amount, party, bank, endorsee: null }, acc, description);
    if (!lines) throw new ProblemException(409, 'invalid-state', `"replace" is not possible from "${c.state}"`, { allowed: chequeSteps(c.state as ChequeState).join(',') });
    const sayad = await this.sayadOf(r.db, le, b.sayadId);
    const bookId = c.direction === 'issued' && bankRow ? await this.leafOf(r.db, le, fromBin(bankRow.id), b.number) : null;
    const n = Number((await r.db.selectFrom('fin_cheque_events').select((eb) => eb.fn.countAll().as('n')).where('cheque_id', '=', c.id).executeTakeFirst())?.n ?? 0);
    const nid = uuidv7();
    const state: ChequeState = c.direction === 'received' ? 'in-hand' : 'issued';
    const voucherId = await r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      /* F-9n (audit AU-H2): the leaf of the new cheque is checked again under the bank's lock */
      if (c.direction === 'issued' && bankRow) { await trx.selectFrom('fin_treasury_accounts').select('id').where('id', '=', bankRow.id).forUpdate().executeTakeFirst(); await this.leafOf(trx, le, fromBin(bankRow.id), b.number); }
      const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: b.date, description, reference: b.number.trim(), lines, sourceType: 'cheque-step', sourceKey: `${id}:${n}` });
      const upd = await trx.updateTable('fin_cheques').set((eb) => ({ state: 'replaced', replaced_by_id: toBin(nid), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', c.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(upd.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await trx.insertInto('fin_cheques').values({ id: toBin(nid), legal_entity_id: c.legal_entity_id, direction: c.direction, number: b.number.trim(), bank_name: b.bankName ?? c.bank_name ?? null, due_date: b.dueDate, amount, party_account: c.party_account, party_details: JSON.stringify(json<(string | null)[]>(c.party_details, [])), treasury_id: c.direction === 'issued' ? c.treasury_id : null, state, description: `${c.direction === 'received' ? '⇠' : '⇢'} ${b.number.trim()}`, ...this.fields(b, sayad), book_id: bookId ? toBin(bookId) : null, replaces_id: c.id, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await trx.insertInto('fin_cheque_events').values({ id: toBin(uuidv7()), cheque_id: c.id, step: 'replace', from_state: c.state, to_state: 'replaced', date: b.date, voucher_id: toBin(vid), note: b.note?.trim() || null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await trx.insertInto('fin_cheque_events').values({ id: toBin(uuidv7()), cheque_id: toBin(nid), step: 'replaces', from_state: null, to_state: state, date: b.date, voucher_id: toBin(vid), note: c.number, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      /* F-9n (audit AU-E1): the replacing cheque takes over the invoices the old one settled, up to its amount */
      const olds = await trx.selectFrom('fin_allocations').selectAll().where('txn_id', '=', c.id).orderBy('created_at').execute() as Row[];
      if (olds.length) {
        const { keep } = carryAllocations(olds.map((a) => ({ le: a.legal_entity_id as unknown, invoice: a.invoice_id as unknown, amount: String(a.amount) })), String(amount));
        await trx.deleteFrom('fin_allocations').where('txn_id', '=', c.id).execute();
        for (const a of keep) await trx.insertInto('fin_allocations').values({ id: toBin(uuidv7()), legal_entity_id: a.le as never, txn_id: toBin(nid), invoice_id: a.invoice as never, amount: a.amount, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'finance.cheque.replace', objectModule: 'finance', objectType: 'cheque', objectId: id, changes: { from: c.state, by: nid, number: b.number, amount, due: b.dueDate, voucher: vid } });
      return vid;
    });
    return { id: nid, voucherId };
  }

  async cheques(ctx: RequestContext, le: string, q: { direction?: ChequeDirection; state?: string; dueTo?: string }) {
    const r = await this.may(ctx, le, 'read');
    let s = r.db.selectFrom('fin_cheques').selectAll().where('legal_entity_id', '=', toBin(le));
    if (q.direction) s = s.where('direction', '=', q.direction);
    if (q.state === 'open') s = s.where('state', 'in', ['in-hand', 'in-collection', 'bounced', 'issued']);
    else if (q.state) s = s.where('state', '=', q.state);
    if (q.dueTo) s = s.where('due_date', '<=', q.dueTo);
    const rows = await s.orderBy('due_date').limit(1000).execute();
    const ids = rows.map((c: Row) => c.id);
    const ev = ids.length ? await r.db.selectFrom('fin_cheque_events').selectAll().where('cheque_id', 'in', ids).orderBy('created_at').execute() : [];
    /* F-9j: the name of each cheque's party (its first detail), to print on the cheque */
    const codes = [...new Set(rows.map((c: Row) => json<(string | null)[]>(c.party_details, [])[0]).filter((x): x is string => !!x))];
    const names = new Map<string, string>();
    if (codes.length) {
      for (const d of await r.db.selectFrom('fin_details').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).where('code', 'in', codes).execute() as Row[]) names.set(d.code, d.name);
      for (const p of await r.db.selectFrom('fin_parties').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).where('code', 'in', codes).execute() as Row[]) names.set(p.code, p.name);
    }
    return {
      items: rows.map((c: Row) => ({
        id: fromBin(c.id), direction: c.direction, number: c.number, bankName: c.bank_name ?? null, dueDate: day(c.due_date), amount: String(c.amount), partyAccount: c.party_account, partyDetails: json<(string | null)[]>(c.party_details, []),
        printCount: Number(c.print_count ?? 0), printedPayee: c.printed_payee ?? null,
        partyName: names.get(json<(string | null)[]>(c.party_details, [])[0] ?? '') ?? null, treasuryId: c.treasury_id ? fromBin(c.treasury_id) : null,
        state: c.state as ChequeState, steps: chequeSteps(c.state as ChequeState), description: c.description ?? null, version: Number(c.version),
        sayadId: c.sayad_id ?? null, series: c.series ?? null, branch: c.branch ?? null, accountNo: c.account_no ?? null, drawer: c.drawer ?? null, bookId: c.book_id ? fromBin(c.book_id) : null,
        replacesId: c.replaces_id ? fromBin(c.replaces_id) : null, replacedById: c.replaced_by_id ? fromBin(c.replaced_by_id) : null,
        history: ev.filter((e: Row) => fromBin(e.cheque_id) === fromBin(c.id)).map((e: Row) => ({ step: e.step, from: e.from_state ?? null, to: e.to_state, date: day(e.date), voucherId: fromBin(e.voucher_id), note: e.note ?? null, ownership: e.ownership ?? null })),
      })),
      can: { write: r.treasury },
    };
  }

  /* F-9j (TR-14): the print layout of a bank's cheque leaf (millimetres), or none for the default of its kind */
  async setChequeLayout(ctx: RequestContext, le: string, treasuryId: string, layout: ChequeLayout | null): Promise<void> {
    const r = await this.may(ctx, le, 'manage');
    const t = await this.treasury(r.db, le, treasuryId);
    if (t.kind !== 'bank') throw new ProblemException(400, 'validation', 'A bank, not a cash box', {}, [{ path: 'treasuryId', message: 'kind' }]);
    const issue = layout ? layoutIssue(layout) : null;
    if (issue) throw new ProblemException(400, 'validation', issue === 'size' ? 'A leaf between 100×50 and 250×120 mm' : `The field "${issue}" is outside the leaf`, {}, [{ path: `layout.${issue}`, message: 'range' }]);
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_treasury_accounts').set({ cheque_layout: layout ? JSON.stringify(layout) : null, updated_by: toBin(r.me) }).where('id', '=', t.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.treasury.cheque-layout', objectModule: 'finance', objectType: 'treasury-account', objectId: treasuryId, changes: { layout } });
    });
  }

  /* F-9l (AU-11): printing a cheque is a controlled act: the treasury right, a record of each print (payee as printed,
     count); a reprint needs its reason */
  async recordPrint(ctx: RequestContext, id: string, b: { payee: string; reason?: string | null }): Promise<{ count: number }> {
    const c = await this.finance.tenantDb(ctx).selectFrom('fin_cheques').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!c) throw notFound();
    const le = fromBin(c.legal_entity_id);
    const r = await this.may(ctx, le, 'write');
    if (c.direction !== 'issued' || c.state !== 'issued') throw new ProblemException(409, 'invalid-state', 'An issued cheque not yet cleared');
    const n = Number(c.print_count ?? 0);
    if (n > 0 && !b.reason?.trim()) throw new ProblemException(400, 'validation', 'The reason of the reprint', {}, [{ path: 'reason', message: 'required' }]);
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_cheques').set({ print_count: n + 1, printed_at: new Date(), printed_payee: b.payee.trim().slice(0, 200), updated_by: toBin(r.me) }).where('id', '=', c.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.cheque.printed', objectModule: 'finance', objectType: 'cheque', objectId: id, changes: { number: c.number, payee: b.payee.trim(), print: n + 1, reason: b.reason ?? null } });
    });
    return { count: n + 1 };
  }
}
