/* Payment requests and batches, step F-4b (ADR-068; FINANCE_DESIGN.md §9). A request (payee, amount, due date, reason,
   optionally the purchase invoices it pays, never more than they still owe) is approved or rejected with a reason by
   someone other than its requester (finance.payment.approve). The treasurer gathers approved requests for one bank in a
   batch (a payee without an approved IBAN, or with a bank change waiting, is refused), takes its bank file (the batch
   is then fixed), and once the bank has paid marks it paid: one treasury payment per request (a system voucher),
   allocated to its invoices; never by someone who approved one of its requests. Nothing here moves money.
   F-9k (TR-28): a request is paid in stages: each batch takes part of what is left of it (one batch line); it is paid
   when its stages add up to it. An approver holds a request (with a reason) and releases it; a held request takes no
   new stage. A batch is refused when the bank's balance, less what the batches not yet paid will take, does not cover
   it, unless whoever sets up the treasury overrides with a reason. */
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { bankFile, batchIssue, fundsShortfall, mayApprovePayment, mayPayBatch, requestRemaining, splitOverInvoices, stageIssue, type PaymentRequestState } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';
import { TreasuryService } from './treasury.service';
import { InvoiceHoldRegistry } from './invoice-holds';

type Row = Record<string, any>;
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);

@Injectable()
export class PaymentService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(TreasuryService) private readonly treasury: TreasuryService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(InvoiceHoldRegistry) private readonly holds: InvoiceHoldRegistry,
  ) {}

  private async rights(ctx: RequestContext, le: string) {
    const r = await this.finance.rights(ctx, le);
    const [request, approve] = await Promise.all([this.finance.can(ctx, le, 'finance.payment.request'), this.finance.can(ctx, le, 'finance.payment.approve')]);
    return { ...r, request, approve, book: await this.finance.bookOf(r.db, le) };
  }
  /* the open amount of purchase invoices of a party: payable less allocations */
  private async openInvoices(db: Kysely<any>, le: string, party: string, ids: string[]): Promise<{ id: string; open: string }[]> {
    if (!ids.length) return [];
    const inv = await db.selectFrom('fin_invoices').select(['id', 'payable', 'party_code', 'kind', 'state', 'credit', 'source_module', 'source_type', 'source_key']).where('legal_entity_id', '=', toBin(le)).where('id', 'in', ids.map(toBin)).execute();
    /* C-09: an invoice its module holds (a final installment waiting for its clearance) is not paid */
    const held = await this.holds.holdsOf(db, le, inv as Row[]);
    if (held.size) throw new ProblemException(409, 'invoice-held', 'An invoice is held by its module', {}, [...held].map(([id, why]) => ({ path: 'invoiceIds', message: `${id}:${why}` })));
    const al = await db.selectFrom('fin_allocations').select(['invoice_id', (eb) => eb.fn.sum<string>('amount').as('a')]).where('invoice_id', 'in', ids.map(toBin)).groupBy('invoice_id').execute();
    return ids.map((id) => {
      const i = inv.find((x: Row) => fromBin(x.id) === id);
      if (!i || i.kind !== 'purchase' || i.state !== 'issued' || i.credit || i.party_code !== party) throw new ProblemException(400, 'validation', 'An issued purchase invoice of this payee', {}, [{ path: 'invoiceIds', message: id }]);
      const paid = al.find((x: Row) => fromBin(x.invoice_id) === id)?.a ?? '0';
      return { id, open: new Decimal(i.payable).minus(paid).toString() };
    });
  }

  async request(ctx: RequestContext, le: string, b: { partyCode: string; partyAccount: string; amount: string; dueDate: string; reason: string; invoiceIds: string[] }): Promise<{ id: string; number: number }> {
    const r = await this.rights(ctx, le);
    if (!r.request) throw denied('Requesting a payment needs its right');
    const amount = new Decimal(b.amount);
    if (amount.lte(0) || amount.decimalPlaces() > r.book.decimals) throw new ProblemException(400, 'validation', 'A positive amount in the book currency', {}, [{ path: 'amount', message: 'amount' }]);
    const party = await r.db.selectFrom('fin_parties').select(['code', 'active', 'role']).where('legal_entity_id', '=', toBin(le)).where('code', '=', b.partyCode).executeTakeFirst();
    if (!party?.active || party.role === 'customer') throw new ProblemException(400, 'validation', 'An active supplier', {}, [{ path: 'partyCode', message: 'unknown' }]);
    const open = await this.openInvoices(r.db, le, b.partyCode, b.invoiceIds);
    if (open.length && amount.gt(open.reduce((a, i) => a.plus(i.open), new Decimal(0)))) throw new ProblemException(409, 'over-invoice', 'More than these invoices still owe');
    const id = uuidv7();
    const number = await r.db.transaction().execute(async (trx) => {
      const n = Number((await trx.selectFrom('fin_payment_requests').select((eb) => eb.fn.max('number').as('n')).where('legal_entity_id', '=', toBin(le)).forUpdate().executeTakeFirst())?.n ?? 0) + 1;
      await trx.insertInto('fin_payment_requests').values({ id: toBin(id), legal_entity_id: toBin(le), number: n, party_code: b.partyCode, party_account: b.partyAccount, amount: amount.toString(), due_date: b.dueDate, reason: b.reason.slice(0, 500), invoice_ids: JSON.stringify(b.invoiceIds), state: 'submitted', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.payment.requested', objectModule: 'finance', objectType: 'payment-request', objectId: id, changes: { number: n, party: b.partyCode, amount: amount.toString(), invoices: b.invoiceIds.length } });
      return n;
    });
    return { id, number };
  }

  private async requestRow(ctx: RequestContext, id: string) {
    const db = this.finance.tenantDb(ctx);
    const p = await db.selectFrom('fin_payment_requests').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!p) throw new ProblemException(404, 'not-found', 'Not found');
    return { p, le: fromBin(p.legal_entity_id) };
  }
  async decide(ctx: RequestContext, id: string, approve: boolean, reason: string | null, expectedVersion: number): Promise<void> {
    const { p, le } = await this.requestRow(ctx, id);
    const r = await this.rights(ctx, le);
    if (!r.approve) throw denied('Approving payments needs its right');
    if (!mayApprovePayment(fromBin(p.created_by), r.me)) throw denied('Someone other than the requester approves a payment');
    if (p.state !== 'submitted') throw new ProblemException(409, 'invalid-state', 'This request is already decided');
    if (!approve && !(reason ?? '').trim()) throw new ProblemException(400, 'validation', 'The reason of the rejection', {}, [{ path: 'reason', message: 'required' }]);
    const u = await r.db.updateTable('fin_payment_requests').set((eb) => ({ state: approve ? 'approved' : 'rejected', decided_by: toBin(r.me), decided_at: now(), reject_reason: approve ? null : reason!.trim().slice(0, 500), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', p.id).where('version', '=', expectedVersion).where('state', '=', 'submitted').executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    await this.audit.record(r.db, ctx, { action: approve ? 'finance.payment.approved' : 'finance.payment.rejected', objectModule: 'finance', objectType: 'payment-request', objectId: id, changes: { number: Number(p.number), reason } });
  }

  async requests(ctx: RequestContext, le: string, state?: string) {
    const r = await this.rights(ctx, le);
    let q = r.db.selectFrom('fin_payment_requests as p').leftJoin('fin_parties as y', (j) => j.onRef('y.code', '=', 'p.party_code').onRef('y.legal_entity_id', '=', 'p.legal_entity_id')).selectAll('p').select(['y.name as party_name', 'y.iban as iban', 'y.pending_iban as pending_iban']).where('p.legal_entity_id', '=', toBin(le));
    if (state) q = q.where('p.state', '=', state);
    const rows = await q.orderBy('p.number', 'desc').limit(500).execute();
    const reserved = await this.reservedOf(r.db, (rows as Row[]).map((p) => p.id));
    /* F-9k: each bank's balance and what the batches not yet paid will take from it */
    const banks = await this.bankFunds(ctx, r.db, le, true);
    return {
      banks,
      me: r.me, can: { request: r.request, approve: r.approve, batch: r.treasury },
      items: rows.map((p: Row) => ({ paidAmount: new Decimal(p.paid_amount ?? 0).toFixed(r.book.decimals), reserved: (reserved.get(fromBin(p.id)) ?? new Decimal(0)).toFixed(r.book.decimals), remaining: new Decimal(requestRemaining(String(p.amount), String(p.paid_amount ?? 0), (reserved.get(fromBin(p.id)) ?? new Decimal(0)).toString())).toFixed(r.book.decimals), held: !!p.held, holdReason: p.hold_reason ?? null, id: fromBin(p.id), number: Number(p.number), partyCode: p.party_code, partyName: p.party_name ?? null, iban: p.iban ?? null, bankChangePending: p.pending_iban !== null && p.pending_iban !== undefined, amount: new Decimal(p.amount).toFixed(r.book.decimals), dueDate: day(p.due_date), reason: p.reason, invoiceIds: json<string[]>(p.invoice_ids, []), state: p.state as PaymentRequestState, requestedBy: fromBin(p.created_by), decidedBy: p.decided_by ? fromBin(p.decided_by) : null, rejectReason: p.reject_reason ?? null, batchId: p.batch_id ? fromBin(p.batch_id) : null, version: Number(p.version) })),
    };
  }

  /* ---------------------------------------------------------------- batches */
  /* F-9k: what waits for each request in batches not yet paid */
  private async reservedOf(db: Kysely<any>, ids: Buffer[]): Promise<Map<string, Decimal>> {
    if (!ids.length) return new Map();
    const rows = await db.selectFrom('fin_payment_batch_lines as l').innerJoin('fin_payment_batches as b', 'b.id', 'l.batch_id').select(['l.request_id', (eb) => eb.fn.sum<string>('l.amount').as('a')]).where('l.request_id', 'in', ids).where('b.state', '!=', 'paid').groupBy('l.request_id').execute();
    return new Map(rows.map((x: Row) => [fromBin(x.request_id), new Decimal(x.a ?? 0)]));
  }
  /* each active bank: its balance (as the treasury shows it) and what the batches not yet paid will take */
  private async bankFunds(ctx: RequestContext, db: Kysely<any>, le: string, failOpen = false) {
    /* F-9l (AU-04): a batch is never checked against nothing: an error here stops the batch (only the list shows none) */
    const ov = failOpen ? await this.treasury.overview(ctx, le).catch(() => null) : await this.treasury.overview(ctx, le);
    const res = await db.selectFrom('fin_payment_batch_lines as l').innerJoin('fin_payment_batches as b', 'b.id', 'l.batch_id').select(['b.treasury_id', (eb) => eb.fn.sum<string>('l.amount').as('a')]).where('b.legal_entity_id', '=', toBin(le)).where('b.state', '!=', 'paid').groupBy('b.treasury_id').execute();
    return (ov?.accounts ?? []).filter((a) => a.kind === 'bank' && a.active).map((a) => {
      const reserved = new Decimal(res.find((x: Row) => fromBin(x.treasury_id) === a.id)?.a ?? 0);
      return { id: a.id, code: a.code, name: a.name, balance: String(a.balance), reserved: reserved.toString(), available: new Decimal(a.balance).minus(reserved).toString() };
    });
  }

  /* a batch for one bank: each request with the stage of it paid now (by default all that is left); refused when the
     bank's balance less the batches not yet paid does not cover it, unless overridden with a reason */
  async createBatch(ctx: RequestContext, le: string, b: { treasuryId: string; requestIds?: string[]; lines?: { requestId: string; amount?: string | null }[]; overrideReason?: string | null }): Promise<{ id: string; number: number }> {
    const r = await this.rights(ctx, le);
    if (!r.treasury) throw denied('Making a payment batch needs the treasury right');
    const bank = await r.db.selectFrom('fin_treasury_accounts').select(['id', 'kind', 'active']).where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(b.treasuryId)).executeTakeFirst();
    if (!bank || bank.kind !== 'bank' || !bank.active) throw new ProblemException(400, 'validation', 'An active bank', {}, [{ path: 'treasuryId', message: 'unknown' }]);
    const wanted = b.lines ?? (b.requestIds ?? []).map((requestId) => ({ requestId, amount: null }));
    if (!wanted.length || new Set(wanted.map((w) => w.requestId)).size !== wanted.length) throw new ProblemException(400, 'validation', 'Each request once', {}, [{ path: 'lines', message: 'required' }]);
    const id = uuidv7();
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      /* F-9l (AU-04): the bank first, so two batches on one bank are checked one after the other */
      await trx.selectFrom('fin_treasury_accounts').select('id').where('id', '=', bank.id).forUpdate().executeTakeFirst();
      /* the requests are locked while what is left of them is read, so two batches cannot take the same stage */
      const rows = await trx.selectFrom('fin_payment_requests').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', 'in', wanted.map((w) => toBin(w.requestId))).forUpdate().execute() as Row[];
      if (rows.length !== wanted.length) throw new ProblemException(400, 'validation', 'Requests of this company', {}, [{ path: 'requestIds', message: 'unknown' }]);
      const reserved = await this.reservedOf(trx, rows.map((p) => p.id));
      const problems: { path: string; message: string }[] = [];
      const lines: { p: Row; amount: string; remaining: string }[] = [];
      for (const w of wanted) {
        const p = rows.find((x) => fromBin(x.id) === w.requestId)!;
        const y = await trx.selectFrom('fin_parties').select(['iban', 'pending_iban']).where('legal_entity_id', '=', toBin(le)).where('code', '=', p.party_code).executeTakeFirst();
        const issue = batchIssue({ state: p.state }, { iban: y?.iban ?? null, pendingIban: y?.pending_iban ?? null });
        if (issue) { problems.push({ path: `request ${p.number}`, message: issue }); continue; }
        const remaining = requestRemaining(String(p.amount), String(p.paid_amount ?? 0), (reserved.get(w.requestId) ?? new Decimal(0)).toString());
        const amount = w.amount ? new Decimal(w.amount).toString() : remaining;
        const st = stageIssue({ held: !!p.held }, amount, remaining, r.book.decimals);
        if (st) { problems.push({ path: `request ${p.number}`, message: st }); continue; }
        /* F-9l (AU-06): a request naming invoices never pays more than they still owe (a discount may have lowered them) */
        const invIds = json<string[]>(p.invoice_ids, []);
        if (invIds.length) {
          await this.finance.lockInvoices(trx, invIds);
          const owed = (await this.openInvoices(trx, le, p.party_code, invIds)).reduce((a, i) => a.plus(i.open), new Decimal(0)).minus(reserved.get(w.requestId) ?? 0);
          if (new Decimal(amount).gt(owed)) { problems.push({ path: `request ${p.number}`, message: 'invoice' }); continue; }
        }
        lines.push({ p, amount: new Decimal(amount).toFixed(r.book.decimals), remaining });
      }
      if (problems.length) throw new ProblemException(409, 'batch-refused', 'Some requests cannot be paid yet', {}, problems);
      const total = lines.reduce((a, l) => a.plus(l.amount), new Decimal(0));
      const funds = (await this.bankFunds(ctx, trx, le)).find((x) => x.id === b.treasuryId);
      const short = funds ? fundsShortfall(funds.balance, funds.reserved, total.toString()) : null;
      if (short) {
        if (!b.overrideReason?.trim()) throw new ProblemException(409, 'insufficient-funds', `The bank's balance less the batches not yet paid does not cover this batch: ${new Decimal(short).toFixed(r.book.decimals)} short`, { shortfall: new Decimal(short).toFixed(r.book.decimals) });
        if (!r.treasuryManage) throw denied('Only whoever sets up the treasury pays beyond the balance');
      }
      const n = Number((await trx.selectFrom('fin_payment_batches').select((eb) => eb.fn.max('number').as('n')).where('legal_entity_id', '=', toBin(le)).forUpdate().executeTakeFirst())?.n ?? 0) + 1;
      await trx.insertInto('fin_payment_batches').values({ id: toBin(id), legal_entity_id: toBin(le), number: n, treasury_id: bank.id, state: 'open', override_reason: short ? b.overrideReason!.trim().slice(0, 500) : null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      for (const l of lines) {
        await trx.insertInto('fin_payment_batch_lines').values({ id: toBin(uuidv7()), batch_id: toBin(id), request_id: l.p.id, amount: l.amount, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
        /* all that is left now waits in batches: the request is batched; otherwise it stays approved for its next stage */
        const whole = new Decimal(l.amount).gte(l.remaining);
        await trx.updateTable('fin_payment_requests').set((eb) => ({ state: whole ? 'batched' : 'approved', batch_id: toBin(id), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', l.p.id).execute();
      }
      await this.audit.record(trx, ctx, { action: 'finance.payment.batch-created', objectModule: 'finance', objectType: 'payment-batch', objectId: id, changes: { number: n, requests: lines.length, total: total.toString(), override: short ? { shortfall: short, reason: b.overrideReason } : null } });
      return { id, number: n };
    });
  }

  /* F-9k: an approver holds an approved request (it takes no new stage) and releases it */
  async hold(ctx: RequestContext, id: string, b: { hold: boolean; reason?: string | null; expectedVersion: number }): Promise<void> {
    const { p, le } = await this.requestRow(ctx, id);
    const r = await this.rights(ctx, le);
    if (!r.approve) throw denied('Holding a payment needs the approval right');
    /* F-9l (AU-14): as an approval, never by the requester; whoever releases it may not pay it */
    if (!mayApprovePayment(fromBin(p.created_by), r.me)) throw denied('Someone other than the requester holds or releases a payment');
    if (p.state !== 'approved' && p.state !== 'batched') throw new ProblemException(409, 'invalid-state', 'An approved request not yet paid');
    if (b.hold && !b.reason?.trim()) throw new ProblemException(400, 'validation', 'The reason of the hold', {}, [{ path: 'reason', message: 'required' }]);
    if (!!p.held === b.hold) throw new ProblemException(409, 'invalid-state', b.hold ? 'Held already' : 'Not held');
    await r.db.transaction().execute(async (trx) => {
      const u = await trx.updateTable('fin_payment_requests').set((eb) => ({ held: b.hold, hold_reason: b.hold ? b.reason!.trim().slice(0, 500) : null, ...(b.hold ? {} : { released_by: toBin(r.me) }), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', p.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await this.audit.record(trx, ctx, { action: b.hold ? 'finance.payment.held' : 'finance.payment.released', objectModule: 'finance', objectType: 'payment-request', objectId: id, changes: { number: Number(p.number), reason: b.reason ?? null } });
    });
  }


  private async batchRow(ctx: RequestContext, id: string) {
    const db = this.finance.tenantDb(ctx);
    const bt = await db.selectFrom('fin_payment_batches').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!bt) throw new ProblemException(404, 'not-found', 'Not found');
    return { bt, le: fromBin(bt.legal_entity_id) };
  }
  private async batchLines(db: Kysely<any>, le: string, batchId: Buffer) {
    const rows = await db.selectFrom('fin_payment_batch_lines as l').innerJoin('fin_payment_requests as p', 'p.id', 'l.request_id').innerJoin('fin_parties as y', (j) => j.onRef('y.code', '=', 'p.party_code').onRef('y.legal_entity_id', '=', 'p.legal_entity_id'))
      .select(['l.id as line_id', 'l.amount', 'l.txn_id as line_txn', 'p.id', 'p.number', 'p.amount as request_amount', 'p.paid_amount', 'p.held', 'p.released_by', 'p.party_code', 'p.party_account', 'p.invoice_ids', 'p.decided_by', 'y.name', 'y.iban', 'y.pending_iban'])
      .where('l.batch_id', '=', batchId).where('p.legal_entity_id', '=', toBin(le)).orderBy('p.number').execute();
    return rows as Row[];
  }

  /* the bank file of a batch; once taken, the batch is fixed (exported) */
  async exportFile(ctx: RequestContext, id: string): Promise<string> {
    const { bt, le } = await this.batchRow(ctx, id);
    const r = await this.rights(ctx, le);
    if (!r.treasury) throw denied('The bank file needs the treasury right');
    if (bt.state === 'paid') throw new ProblemException(409, 'invalid-state', 'This batch is already paid');
    const lines = await this.batchLines(r.db, le, bt.id);
    /* F-9l (AU-05): a request held since it was batched is not sent to the bank while its batch is still open */
    const heldNow = bt.state === 'open' ? lines.filter((l) => !!l.held) : [];
    if (heldNow.length) throw new ProblemException(409, 'batch-refused', 'A request of this batch is held', {}, heldNow.map((l) => ({ path: `request ${l.number}`, message: 'held' })));
    for (const l of lines) if (!l.iban || (l.pending_iban !== null && l.pending_iban !== undefined)) throw new ProblemException(409, 'batch-refused', 'A payee has no approved IBAN or a bank change waiting', {}, [{ path: `request ${l.number}`, message: 'bank' }]);
    const csv = bankFile(lines.map((l) => ({ payee: l.name, iban: l.iban, amount: String(l.amount), reference: `PR-${l.number}` })), r.book.decimals);
    const hash = createHash('sha256').update(csv).digest('hex');
    if (bt.state === 'open') {
      await r.db.updateTable('fin_payment_batches').set((eb) => ({ state: 'exported', file_sha256: hash, exported_at: now(), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', bt.id).execute();
      await this.audit.record(r.db, ctx, { action: 'finance.payment.batch-exported', objectModule: 'finance', objectType: 'payment-batch', objectId: id, changes: { number: Number(bt.number), payments: lines.length, sha256: hash } });
    } else if (bt.file_sha256 !== hash) throw new ProblemException(409, 'batch-changed', 'The bank file would differ from the one already taken');
    return csv;
  }

  /* the bank has paid: one treasury payment per request, allocated to its invoices; never by one of its approvers */
  async markPaid(ctx: RequestContext, id: string, b: { date: string; expectedVersion: number }): Promise<{ payments: number }> {
    const { bt, le } = await this.batchRow(ctx, id);
    const r = await this.rights(ctx, le);
    if (!r.treasury) throw denied('Recording payments needs the treasury right');
    if (bt.state !== 'exported') throw new ProblemException(409, 'invalid-state', 'Take the bank file first; a paid batch is not paid twice');
    if (Number(bt.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const lines0 = await this.batchLines(r.db, le, bt.id);
    /* F-9l (AU-14): neither its approvers nor whoever released a hold on one of its requests records it paid */
    if (!mayPayBatch([...lines0.map((l) => fromBin(l.decided_by)), ...lines0.filter((l) => l.released_by).map((l) => fromBin(l.released_by))], r.me)) throw denied('Someone other than the approvers of these payments records them as paid');
    let lines = lines0;
    await r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      /* F-9l (AU-01): the batch, then its requests (in id order) and their invoices are locked, and everything is read
         again inside the transaction, so two batches holding stages of one request are recorded one after the other */
      const locked = await trx.selectFrom('fin_payment_batches').select(['state', 'version']).where('id', '=', bt.id).forUpdate().executeTakeFirst() as Row | undefined;
      if (!locked || locked.state !== 'exported' || Number(locked.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      lines = await this.batchLines(trx, le, bt.id);
      const reqIds = [...new Set(lines.map((l) => fromBin(l.id)))].sort();
      if (reqIds.length) await trx.selectFrom('fin_payment_requests').select('id').where('id', 'in', reqIds.map(toBin)).orderBy('id').forUpdate().execute();
      await this.finance.lockInvoices(trx, lines.flatMap((l) => json<string[]>(l.invoice_ids, [])));
      for (const l of lines) {
        if (l.line_txn) continue;
        const txn = await this.treasury.recordIn(trx, ctx, le, r.me, r.book.decimals, { kind: 'payment', date: b.date, treasuryId: fromBin(bt.treasury_id), counterAccount: l.party_account, counterDetails: [l.party_code], amount: String(new Decimal(l.amount).toFixed(r.book.decimals)), method: 'transfer', reference: `PR-${l.number}`, description: `PR-${l.number} · ${l.name}`.slice(0, 500) });
        const open = await this.openInvoices(trx, le, l.party_code, json<string[]>(l.invoice_ids, []));
        for (const x of splitOverInvoices(String(l.amount), open)) await trx.insertInto('fin_allocations').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), txn_id: toBin(txn.id), invoice_id: toBin(x.id), amount: x.amount, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
        await trx.updateTable('fin_payment_batch_lines').set({ txn_id: toBin(txn.id), updated_by: toBin(r.me) }).where('id', '=', l.line_id).execute();
        /* what is paid is the sum of the paid stages, read now; the state from what still waits now */
        const req = await trx.selectFrom('fin_payment_requests').select(['amount']).where('id', '=', l.id).executeTakeFirst() as Row;
        const paidNow = new Decimal((await trx.selectFrom('fin_payment_batch_lines').select((eb) => eb.fn.sum<string>('amount').as('a')).where('request_id', '=', l.id).where('txn_id', 'is not', null).executeTakeFirst())?.a ?? 0);
        const waiting = (await this.reservedOf(trx, [l.id])).get(fromBin(l.id)) ?? new Decimal(0);
        const still = waiting.minus(l.amount);
        const state = paidNow.gte(req.amount) ? 'paid' : still.gt(0) && paidNow.plus(still).gte(req.amount) ? 'batched' : 'approved';
        await trx.updateTable('fin_payment_requests').set((eb) => ({ state, paid_amount: paidNow.toString(), txn_id: toBin(txn.id), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', l.id).execute();
      }
      const u = await trx.updateTable('fin_payment_batches').set((eb) => ({ state: 'paid', paid_on: b.date, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', bt.id).where('state', '=', 'exported').where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await this.audit.record(trx, ctx, { action: 'finance.payment.batch-paid', objectModule: 'finance', objectType: 'payment-batch', objectId: id, changes: { number: Number(bt.number), payments: lines.length, date: b.date } });
    });
    return { payments: lines.length };
  }

  async batches(ctx: RequestContext, le: string) {
    const r = await this.rights(ctx, le);
    const rows = await r.db.selectFrom('fin_payment_batches as b').innerJoin('fin_treasury_accounts as t', 't.id', 'b.treasury_id').select(['b.id', 'b.number', 'b.state', 'b.exported_at', 'b.paid_on', 'b.version', 't.code', 't.name']).where('b.legal_entity_id', '=', toBin(le)).orderBy('b.number', 'desc').limit(100).execute();
    const out = [];
    for (const b of rows as Row[]) {
      const lines = await this.batchLines(r.db, le, b.id);
      out.push({ id: fromBin(b.id), number: Number(b.number), state: b.state, bank: { code: b.code, name: b.name }, exportedAt: b.exported_at ? String(b.exported_at) : null, paidOn: day(b.paid_on), total: lines.reduce((a, l) => a.plus(l.amount), new Decimal(0)).toFixed(r.book.decimals), count: lines.length, version: Number(b.version) });
    }
    return { items: out, can: { batch: r.treasury, override: r.treasuryManage } };
  }
}
