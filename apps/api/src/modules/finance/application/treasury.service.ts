/* Treasury, step F-2a (ADR-064; FINANCE_DESIGN.md). Banks and cash boxes of each legal entity (on a ledger account and a
   "bank" detail); receipts, payments and transfers; received and issued cheques through their allowed steps. Every
   event makes one system voucher (a draft that accounting checks and posts; its source key is unique, so an event is
   never booked twice). Rights at the legal entity: finance.treasury.write records, finance.treasury.manage sets up;
   reading needs any finance right. Rules: @pax/domain treasury.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { DEFAULT_CHEQUE_ACCOUNTS, chequeOpenLines, chequeStepLines, chequeSteps, postable, treasuryLines, type ChequeAccounts, type ChequeDirection, type ChequeState, type ChequeStep, type PostTo, type TreasuryKind } from '@pax/domain';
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
export interface TxnInput { kind: TreasuryKind; date: string; treasuryId: string; toTreasuryId?: string | null; counterAccount?: string | null; counterDetails?: (string | null)[]; amount: string; method: 'cash' | 'transfer' | 'card' | 'other'; reference?: string | null; description?: string | null }
export interface ChequeInput { direction: ChequeDirection; number: string; bankName: string | null; dueDate: string; date: string; amount: string; partyAccount: string; partyDetails?: (string | null)[]; treasuryId?: string | null; description?: string | null }
export interface ChequeStepInput { step: ChequeStep; date: string; treasuryId?: string | null; endorseeAccount?: string | null; endorseeDetails?: (string | null)[]; note?: string | null; expectedVersion: number }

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
      book: { currency: r.book.currency, decimals: r.book.decimals, standard: r.book.standard },
      accounts: accounts.map((a: Row) => ({ id: fromBin(a.id), code: a.code, name: a.name, kind: a.kind, custodianUserId: a.custodian_user_id ? fromBin(a.custodian_user_id) : null, ceiling: a.ceiling === null || a.ceiling === undefined ? null : new Decimal(a.ceiling).toString(), ledgerAccount: a.ledger_account, bankName: a.bank_name ?? null, accountNo: a.account_no ?? null, iban: a.iban ?? null, currency: a.currency, active: !!a.active, balance: balanceOf(a), version: Number(a.version) })),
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
    const t = await this.treasury(trx, le, b.treasuryId);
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
    const lines = treasuryLines(b.kind, new Decimal(b.amount).toFixed(decimals), this.postTo(t), counter, description);
    const vid = await this.finance.systemVoucher(trx, ctx, le, me, { date: b.date, description: description ?? b.kind, reference: b.reference ?? null, lines, sourceType: `treasury-${b.kind}`, sourceKey: id });
    await trx.insertInto('fin_treasury_txns').values({ id: toBin(id), legal_entity_id: toBin(le), kind: b.kind, date: b.date, treasury_id: t.id, to_treasury_id: b.kind === 'transfer' ? toBin(b.toTreasuryId!) : null, counter_account: b.kind === 'transfer' ? null : counter.account, counter_details: b.kind === 'transfer' ? null : JSON.stringify(counter.details), amount: lines[0]!.debit, method: b.method, reference: b.reference ?? null, description, voucher_id: toBin(vid), created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(trx, ctx, { action: `finance.treasury.${b.kind}`, objectModule: 'finance', objectType: 'treasury-txn', objectId: id, changes: { entity: le, date: b.date, amount: lines[0]!.debit, treasury: t.code, voucher: vid } });
    return { id, voucherId: vid };
  }

  async txns(ctx: RequestContext, le: string, q: { from?: string; to?: string }) {
    const r = await this.may(ctx, le, 'read');
    let s = r.db.selectFrom('fin_treasury_txns as x').innerJoin('fin_treasury_accounts as t', 't.id', 'x.treasury_id').leftJoin('fin_treasury_accounts as u', 'u.id', 'x.to_treasury_id').leftJoin('fin_vouchers as v', 'v.id', 'x.voucher_id')
      .select(['x.id', 'x.kind', 'x.date', 'x.amount', 'x.method', 'x.reference', 'x.description', 'x.counter_account', 'x.counter_details', 'x.voucher_id', 't.code as tcode', 't.name as tname', 'u.code as ucode', 'v.state as vstate', 'v.number as vnumber', 'v.draft_no as vdraft'])
      .where('x.legal_entity_id', '=', toBin(le));
    if (q.from) s = s.where('x.date', '>=', q.from);
    if (q.to) s = s.where('x.date', '<=', q.to);
    const rows = await s.orderBy('x.date', 'desc').limit(500).execute();
    return { items: rows.map((x: Row) => ({ id: fromBin(x.id), kind: x.kind, date: day(x.date), amount: String(x.amount), method: x.method, reference: x.reference ?? null, description: x.description ?? null, treasury: { code: x.tcode, name: x.tname }, toTreasury: x.ucode ?? null, counterAccount: x.counter_account ?? null, counterDetails: json<(string | null)[]>(x.counter_details, []), voucher: { id: fromBin(x.voucher_id), state: x.vstate, number: x.vnumber === null ? null : Number(x.vnumber), draftNo: Number(x.vdraft) } })) };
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
    if (!amountOk(b.amount, r.book.decimals)) throw new ProblemException(400, 'validation', 'A positive amount in the book currency', {}, [{ path: 'amount', message: 'amount' }]);
    const party: PostTo = { account: b.partyAccount.trim(), details: details(b.partyDetails) };
    let bank: Row | null = null;
    if (b.direction === 'issued') { if (!b.treasuryId) throw new ProblemException(400, 'validation', 'The bank the cheque is drawn on', {}, [{ path: 'treasuryId', message: 'required' }]); bank = await this.treasury(r.db, le, b.treasuryId); if (bank.kind !== 'bank') throw new ProblemException(400, 'validation', 'A bank, not a cash box', {}, [{ path: 'treasuryId', message: 'kind' }]); }
    const dup = await r.db.selectFrom('fin_cheques').select('id').where('legal_entity_id', '=', toBin(le)).where('direction', '=', b.direction).where('number', '=', b.number.trim()).where('bank_name', b.bankName ? '=' : 'is', b.bankName ?? null).executeTakeFirst();
    if (dup) throw new ProblemException(409, 'duplicate', 'This cheque is already recorded', {}, [{ path: 'number', message: 'taken' }]);
    const acc = await this.chequeAccounts(r.db, le, r.book.standard, party, bank ? this.postTo(bank) : null);
    const amount = new Decimal(b.amount).toFixed(r.book.decimals);
    const id = uuidv7();
    const description = b.description?.trim() || `${b.direction === 'received' ? '⇠' : '⇢'} ${b.number}`;
    const lines = chequeOpenLines({ direction: b.direction, amount, party, bank: bank ? this.postTo(bank) : null, endorsee: null }, acc, description);
    const state: ChequeState = b.direction === 'received' ? 'in-hand' : 'issued';
    const voucherId = await r.db.transaction().execute(async (trx) => {
      const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: b.date, description, reference: b.number, lines, sourceType: 'cheque-open', sourceKey: id });
      await trx.insertInto('fin_cheques').values({ id: toBin(id), legal_entity_id: toBin(le), direction: b.direction, number: b.number.trim(), bank_name: b.bankName ?? (bank?.bank_name ?? null), due_date: b.dueDate, amount, party_account: party.account, party_details: JSON.stringify(party.details), treasury_id: bank ? bank.id : null, state, description, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await trx.insertInto('fin_cheque_events').values({ id: toBin(uuidv7()), cheque_id: toBin(id), step: b.direction === 'received' ? 'receive' : 'issue', from_state: null, to_state: state, date: b.date, voucher_id: toBin(vid), note: null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: `finance.cheque.${b.direction}`, objectModule: 'finance', objectType: 'cheque', objectId: id, changes: { entity: le, number: b.number, amount, due: b.dueDate, voucher: vid } });
      return vid;
    });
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
    const endorsee = b.endorseeAccount ? { account: b.endorseeAccount.trim(), details: details(b.endorseeDetails) } : null;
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
      await trx.insertInto('fin_cheque_events').values({ id: toBin(uuidv7()), cheque_id: c.id, step: b.step, from_state: c.state, to_state: res.to, date: b.date, voucher_id: toBin(vid), note: b.note?.trim() || null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: `finance.cheque.${b.step}`, objectModule: 'finance', objectType: 'cheque', objectId: id, changes: { from: c.state, to: res.to, date: b.date, voucher: vid, note: b.note ?? null } });
      return vid;
    });
    return { state: res.to, voucherId };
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
    return {
      items: rows.map((c: Row) => ({
        id: fromBin(c.id), direction: c.direction, number: c.number, bankName: c.bank_name ?? null, dueDate: day(c.due_date), amount: String(c.amount), partyAccount: c.party_account, partyDetails: json<(string | null)[]>(c.party_details, []),
        state: c.state as ChequeState, steps: chequeSteps(c.state as ChequeState), description: c.description ?? null, version: Number(c.version),
        history: ev.filter((e: Row) => fromBin(e.cheque_id) === fromBin(c.id)).map((e: Row) => ({ step: e.step, from: e.from_state ?? null, to: e.to_state, date: day(e.date), voucherId: fromBin(e.voucher_id), note: e.note ?? null })),
      })),
      can: { write: r.treasury },
    };
  }
}
