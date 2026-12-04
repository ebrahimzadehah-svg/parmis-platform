/* Payment requests and batches, step F-4b (ADR-068; FINANCE_DESIGN.md §9). A request (payee, amount, due date, reason,
   optionally the purchase invoices it pays, never more than they still owe) is approved or rejected with a reason by
   someone other than its requester (finance.payment.approve). The treasurer gathers approved requests for one bank in a
   batch (a payee without an approved IBAN, or with a bank change waiting, is refused), takes its bank file (the batch
   is then fixed), and once the bank has paid marks it paid: one treasury payment per request (a system voucher),
   allocated to its invoices; never by someone who approved one of its requests. Nothing here moves money. */
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { bankFile, batchIssue, mayApprovePayment, mayPayBatch, splitOverInvoices, type PaymentRequestState } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';
import { TreasuryService } from './treasury.service';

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
  ) {}

  private async rights(ctx: RequestContext, le: string) {
    const r = await this.finance.rights(ctx, le);
    const [request, approve] = await Promise.all([this.finance.can(ctx, le, 'finance.payment.request'), this.finance.can(ctx, le, 'finance.payment.approve')]);
    return { ...r, request, approve, book: await this.finance.bookOf(r.db, le) };
  }
  /* the open amount of purchase invoices of a party: payable less allocations */
  private async openInvoices(db: Kysely<any>, le: string, party: string, ids: string[]): Promise<{ id: string; open: string }[]> {
    if (!ids.length) return [];
    const inv = await db.selectFrom('fin_invoices').select(['id', 'payable', 'party_code', 'kind', 'state', 'credit']).where('legal_entity_id', '=', toBin(le)).where('id', 'in', ids.map(toBin)).execute();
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
    return {
      me: r.me, can: { request: r.request, approve: r.approve, batch: r.treasury },
      items: rows.map((p: Row) => ({ id: fromBin(p.id), number: Number(p.number), partyCode: p.party_code, partyName: p.party_name ?? null, iban: p.iban ?? null, bankChangePending: p.pending_iban !== null && p.pending_iban !== undefined, amount: new Decimal(p.amount).toFixed(r.book.decimals), dueDate: day(p.due_date), reason: p.reason, invoiceIds: json<string[]>(p.invoice_ids, []), state: p.state as PaymentRequestState, requestedBy: fromBin(p.created_by), decidedBy: p.decided_by ? fromBin(p.decided_by) : null, rejectReason: p.reject_reason ?? null, batchId: p.batch_id ? fromBin(p.batch_id) : null, version: Number(p.version) })),
    };
  }

  /* ---------------------------------------------------------------- batches */
  async createBatch(ctx: RequestContext, le: string, b: { treasuryId: string; requestIds: string[] }): Promise<{ id: string; number: number }> {
    const r = await this.rights(ctx, le);
    if (!r.treasury) throw denied('Making a payment batch needs the treasury right');
    const bank = await r.db.selectFrom('fin_treasury_accounts').select(['id', 'kind', 'active']).where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(b.treasuryId)).executeTakeFirst();
    if (!bank || bank.kind !== 'bank' || !bank.active) throw new ProblemException(400, 'validation', 'An active bank', {}, [{ path: 'treasuryId', message: 'unknown' }]);
    const rows = await r.db.selectFrom('fin_payment_requests').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', 'in', b.requestIds.map(toBin)).execute();
    if (rows.length !== b.requestIds.length) throw new ProblemException(400, 'validation', 'Requests of this company', {}, [{ path: 'requestIds', message: 'unknown' }]);
    const problems: { path: string; message: string }[] = [];
    for (const p of rows as Row[]) {
      const y = await r.db.selectFrom('fin_parties').select(['iban', 'pending_iban']).where('legal_entity_id', '=', toBin(le)).where('code', '=', p.party_code).executeTakeFirst();
      const issue = batchIssue({ state: p.state }, { iban: y?.iban ?? null, pendingIban: y?.pending_iban ?? null });
      if (issue) problems.push({ path: `request ${p.number}`, message: issue });
    }
    if (problems.length) throw new ProblemException(409, 'batch-refused', 'Some requests cannot be paid yet', {}, problems);
    const id = uuidv7();
    const number = await r.db.transaction().execute(async (trx) => {
      const n = Number((await trx.selectFrom('fin_payment_batches').select((eb) => eb.fn.max('number').as('n')).where('legal_entity_id', '=', toBin(le)).forUpdate().executeTakeFirst())?.n ?? 0) + 1;
      await trx.insertInto('fin_payment_batches').values({ id: toBin(id), legal_entity_id: toBin(le), number: n, treasury_id: bank.id, state: 'open', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      const u = await trx.updateTable('fin_payment_requests').set((eb) => ({ state: 'batched', batch_id: toBin(id), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', 'in', b.requestIds.map(toBin)).where('state', '=', 'approved').executeTakeFirst();
      if (Number(u.numUpdatedRows) !== b.requestIds.length) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await this.audit.record(trx, ctx, { action: 'finance.payment.batch-created', objectModule: 'finance', objectType: 'payment-batch', objectId: id, changes: { number: n, requests: b.requestIds.length } });
      return n;
    });
    return { id, number };
  }

  private async batchRow(ctx: RequestContext, id: string) {
    const db = this.finance.tenantDb(ctx);
    const bt = await db.selectFrom('fin_payment_batches').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!bt) throw new ProblemException(404, 'not-found', 'Not found');
    return { bt, le: fromBin(bt.legal_entity_id) };
  }
  private async batchLines(db: Kysely<any>, le: string, batchId: Buffer) {
    const rows = await db.selectFrom('fin_payment_requests as p').innerJoin('fin_parties as y', (j) => j.onRef('y.code', '=', 'p.party_code').onRef('y.legal_entity_id', '=', 'p.legal_entity_id')).select(['p.id', 'p.number', 'p.amount', 'p.party_code', 'p.party_account', 'p.invoice_ids', 'p.decided_by', 'y.name', 'y.iban', 'y.pending_iban']).where('p.batch_id', '=', batchId).orderBy('p.number').execute();
    return rows as Row[];
  }

  /* the bank file of a batch; once taken, the batch is fixed (exported) */
  async exportFile(ctx: RequestContext, id: string): Promise<string> {
    const { bt, le } = await this.batchRow(ctx, id);
    const r = await this.rights(ctx, le);
    if (!r.treasury) throw denied('The bank file needs the treasury right');
    if (bt.state === 'paid') throw new ProblemException(409, 'invalid-state', 'This batch is already paid');
    const lines = await this.batchLines(r.db, le, bt.id);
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
    const lines = await this.batchLines(r.db, le, bt.id);
    if (!mayPayBatch(lines.map((l) => fromBin(l.decided_by)), r.me)) throw denied('Someone other than the approvers of these payments records them as paid');
    await r.db.transaction().execute(async (trx) => {
      for (const l of lines) {
        const txn = await this.treasury.recordIn(trx, ctx, le, r.me, r.book.decimals, { kind: 'payment', date: b.date, treasuryId: fromBin(bt.treasury_id), counterAccount: l.party_account, counterDetails: [l.party_code], amount: String(new Decimal(l.amount).toFixed(r.book.decimals)), method: 'transfer', reference: `PR-${l.number}`, description: `PR-${l.number} · ${l.name}` });
        const open = await this.openInvoices(trx, le, l.party_code, json<string[]>(l.invoice_ids, []));
        for (const s of splitOverInvoices(String(l.amount), open)) await trx.insertInto('fin_allocations').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), txn_id: toBin(txn.id), invoice_id: toBin(s.id), amount: s.amount, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
        await trx.updateTable('fin_payment_requests').set((eb) => ({ state: 'paid', txn_id: toBin(txn.id), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', l.id).execute();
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
    return { items: out, can: { batch: r.treasury } };
  }
}
