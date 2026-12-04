/* Petty cash and its settlement, step F-4a (ADR-067). A fund is a treasury account of kind "petty" with a custodian and
   a ceiling (topped up by a treasury transfer). The custodian (finance.pettycash.claim, own funds only; no right on the
   books) writes an expense claim, never more than the fund holds, and submits it; accounting (finance.voucher.write,
   never the custodian) accepts or rejects each line with a reason and approves (one system voucher of the accepted
   lines: expenses debited, the fund credited) or returns it for correction. Rules: @pax/domain petty-cash.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { claimIssues, claimTotal, claimVoucherLines, needsTopUp, reviewIssues, type ClaimLine } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);

@Injectable()
export class PettyCashService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}
  private me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw denied('Petty cash is kept by people'); return ctx.actor.userId; }

  private async fundRow(db: Kysely<any>, fundId: string) {
    const f = await db.selectFrom('fin_treasury_accounts').selectAll().where('id', '=', toBin(fundId)).where('kind', '=', 'petty').executeTakeFirst();
    if (!f) throw new ProblemException(404, 'not-found', 'Not found');
    return f;
  }
  /* who may do what on a fund: its custodian (with the claim right), accounting (write), readers (any finance right) */
  private async on(ctx: RequestContext, f: Row) {
    const me = this.me(ctx); const le = fromBin(f.legal_entity_id);
    const custodian = !!f.custodian_user_id && fromBin(f.custodian_user_id) === me && await this.finance.can(ctx, le, 'finance.pettycash.claim');
    const r = await this.finance.rights(ctx, le).catch(() => null);
    if (!custodian && !r) throw new ProblemException(404, 'not-found', 'Not found');
    return { me, le, custodian, review: !!r?.write, read: custodian || !!r };
  }
  private async balance(db: Kysely<any>, f: Row): Promise<Decimal> {
    const b = await db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id').select([(eb) => eb.fn.sum<string>('l.debit').as('d'), (eb) => eb.fn.sum<string>('l.credit').as('c')])
      .where('l.legal_entity_id', '=', f.legal_entity_id).where('v.state', '=', 'posted').where('l.account', '=', f.ledger_account).where('l.d1', '=', f.code).executeTakeFirst();
    return new Decimal(b?.d ?? 0).minus(b?.c ?? 0);
  }
  /* what the fund holds less what is claimed and not yet decided (other than this claim) */
  private async available(db: Kysely<any>, f: Row, except: string | null): Promise<Decimal> {
    let q = db.selectFrom('fin_petty_claims').select((eb) => eb.fn.sum<string>('total').as('t')).where('fund_id', '=', f.id).where('state', 'in', ['submitted']);
    if (except) q = q.where('id', '!=', toBin(except));
    const pending = new Decimal((await q.executeTakeFirst())?.t ?? 0);
    return (await this.balance(db, f)).minus(pending);
  }

  /* the funds I hold, or every fund of the companies whose books I read */
  async funds(ctx: RequestContext) {
    const me = this.me(ctx);
    const db = this.finance.tenantDb(ctx);
    const rows = await db.selectFrom('fin_treasury_accounts as t').innerJoin('core_legal_entities as e', 'e.id', 't.legal_entity_id').select(['t.id', 't.legal_entity_id', 't.code', 't.name', 't.ledger_account', 't.custodian_user_id', 't.ceiling', 't.active', 'e.name as entity']).where('t.kind', '=', 'petty').orderBy('t.code').execute();
    const out = [];
    for (const f of rows as Row[]) {
      const a = await this.on(ctx, { ...f, kind: 'petty' }).catch(() => null);
      if (!a) continue;
      const full = await db.selectFrom('fin_treasury_accounts').selectAll().where('id', '=', f.id).executeTakeFirst();
      const bal = await this.balance(db, full!);
      const ceiling = f.ceiling === null ? null : new Decimal(f.ceiling).toString();
      out.push({ id: fromBin(f.id), legalEntityId: fromBin(f.legal_entity_id), entity: f.entity as string, code: f.code, name: f.name, custodian: f.custodian_user_id ? fromBin(f.custodian_user_id) : null, mine: a.custodian, ceiling, balance: bal.toString(), needsTopUp: needsTopUp(bal.toString(), ceiling), active: !!f.active, can: { claim: a.custodian, review: a.review } });
    }
    return { me, items: out };
  }

  async claims(ctx: RequestContext, fundId: string) {
    const db = this.finance.tenantDb(ctx);
    const f = await this.fundRow(db, fundId);
    const a = await this.on(ctx, f);
    const rows = await db.selectFrom('fin_petty_claims').selectAll().where('fund_id', '=', f.id).orderBy('number', 'desc').limit(200).execute();
    return { fund: { id: fundId, code: f.code, name: f.name, available: (await this.available(db, f, null)).toString() }, can: { claim: a.custodian, review: a.review && !a.custodian }, items: rows.map((c: Row) => ({ id: fromBin(c.id), number: Number(c.number), state: c.state, lines: json<ClaimLine[]>(c.lines, []), total: new Decimal(c.total).toString(), accepted: c.accepted === null ? null : new Decimal(c.accepted).toString(), note: c.note ?? null, voucherId: c.voucher_id ? fromBin(c.voucher_id) : null, version: Number(c.version) })) };
  }

  /* the custodian writes (or corrects a returned) claim; never more than the fund holds */
  async save(ctx: RequestContext, fundId: string, b: { id: string | null; lines: ClaimLine[]; expectedVersion: number | null }): Promise<{ id: string }> {
    const db = this.finance.tenantDb(ctx);
    const f = await this.fundRow(db, fundId);
    const a = await this.on(ctx, f);
    if (!a.custodian) throw denied('Only the custodian of this fund writes its claims');
    const book = await this.finance.bookOf(db, a.le);
    const lines = b.lines.map((l) => ({ date: l.date, description: l.description.trim(), amount: new Decimal(l.amount || 0).toString(), account: l.account.trim(), details: l.details ?? [], receipt: l.receipt?.trim() || null, decision: null, reason: null }));
    const issues = claimIssues(lines, book.decimals);
    if (!lines.length || issues.length) throw new ProblemException(400, 'claim-invalid', 'Some lines are not valid', {}, issues.map((x) => ({ path: `lines.${x.index}`, message: x.issue })));
    const total = new Decimal(claimTotal(lines));
    if (total.gt(await this.available(db, f, b.id))) throw new ProblemException(409, 'over-fund', 'More than the fund holds', { available: (await this.available(db, f, b.id)).toString() });
    const id = b.id ?? uuidv7();
    await db.transaction().execute(async (trx) => {
      if (b.id) {
        const u = await trx.updateTable('fin_petty_claims').set((eb) => ({ lines: JSON.stringify(lines), total: total.toString(), state: 'draft', updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', toBin(b.id!)).where('fund_id', '=', f.id).where('state', 'in', ['draft', 'returned']).where('version', '=', b.expectedVersion ?? -1).executeTakeFirst();
        if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile, or no longer editable');
      } else {
        const n = Number((await trx.selectFrom('fin_petty_claims').select((eb) => eb.fn.max('number').as('n')).where('fund_id', '=', f.id).executeTakeFirst())?.n ?? 0) + 1;
        await trx.insertInto('fin_petty_claims').values({ id: toBin(id), legal_entity_id: f.legal_entity_id, fund_id: f.id, number: n, state: 'draft', lines: JSON.stringify(lines), total: total.toString(), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'finance.petty.claim-saved', objectModule: 'finance', objectType: 'petty-claim', objectId: id, changes: { fund: f.code, lines: lines.length, total: total.toString() } });
    });
    return { id };
  }

  async submit(ctx: RequestContext, id: string, expectedVersion: number): Promise<void> {
    const db = this.finance.tenantDb(ctx);
    const c = await db.selectFrom('fin_petty_claims').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!c) throw new ProblemException(404, 'not-found', 'Not found');
    const f = await this.fundRow(db, fromBin(c.fund_id));
    const a = await this.on(ctx, f);
    if (!a.custodian) throw denied('Only the custodian submits a claim');
    if (new Decimal(c.total).gt(await this.available(db, f, id))) throw new ProblemException(409, 'over-fund', 'More than the fund holds');
    const u = await db.updateTable('fin_petty_claims').set((eb) => ({ state: 'submitted', submitted_at: now(), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', c.id).where('state', 'in', ['draft', 'returned']).where('version', '=', expectedVersion).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile, or already submitted');
    await this.audit.record(db, ctx, { action: 'finance.petty.claim-submitted', objectModule: 'finance', objectType: 'petty-claim', objectId: id, changes: { fund: f.code, total: String(c.total) } });
  }

  /* accounting decides each line (a rejected one with its reason) and approves (the voucher of the accepted lines) or
     returns the claim to its custodian; never the custodian */
  async review(ctx: RequestContext, id: string, b: { decisions: { decision: 'accepted' | 'rejected'; reason: string | null }[]; action: 'approve' | 'return'; note: string | null; expectedVersion: number }): Promise<{ voucherId: string | null }> {
    const db = this.finance.tenantDb(ctx);
    const c = await db.selectFrom('fin_petty_claims').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!c) throw new ProblemException(404, 'not-found', 'Not found');
    const f = await this.fundRow(db, fromBin(c.fund_id));
    const a = await this.on(ctx, f);
    if (!a.review) throw denied('Reviewing a claim needs the right to write vouchers');
    if (a.custodian || fromBin(c.created_by) === a.me) throw denied('The custodian does not review their own claim');
    if (c.state !== 'submitted') throw new ProblemException(409, 'invalid-state', 'Only a submitted claim is reviewed');
    if (Number(c.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    if (b.action === 'return') {
      if (!(b.note ?? '').trim()) throw new ProblemException(400, 'validation', 'The reason it is returned', {}, [{ path: 'note', message: 'required' }]);
      await db.transaction().execute(async (trx) => {
        await trx.updateTable('fin_petty_claims').set((eb) => ({ state: 'returned', note: b.note!.trim().slice(0, 500), decided_by: toBin(a.me), decided_at: now(), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', c.id).execute();
        await this.audit.record(trx, ctx, { action: 'finance.petty.claim-returned', objectModule: 'finance', objectType: 'petty-claim', objectId: id, changes: { note: b.note } });
      });
      return { voucherId: null };
    }
    const lines: ClaimLine[] = json<ClaimLine[]>(c.lines, []).map((l, i) => ({ ...l, decision: b.decisions[i]?.decision ?? null, reason: b.decisions[i]?.reason?.trim() || null }));
    const issues = reviewIssues(lines);
    if (issues.length || b.decisions.length !== lines.length) throw new ProblemException(400, 'review-invalid', 'Decide every line; a rejected line needs its reason', {}, issues.map((x) => ({ path: `lines.${x.index}`, message: x.issue })));
    const accepted = claimTotal(lines, 'accepted');
    const date = [...lines.filter((l) => l.decision === 'accepted').map((l) => l.date)].sort().at(-1) ?? null;
    return db.transaction().execute(async (trx) => {
      let voucherId: string | null = null;
      if (date && new Decimal(accepted).gt(0)) {
        voucherId = await this.finance.systemVoucher(trx, ctx, a.le, a.me, { date, description: `${f.code} · #${c.number}`, reference: `${f.code}-${c.number}`, lines: claimVoucherLines(lines, { account: f.ledger_account, details: [f.code] }, `${f.code} · #${c.number}`), sourceType: 'petty-claim', sourceKey: id });
      }
      await trx.updateTable('fin_petty_claims').set((eb) => ({ state: 'approved', lines: JSON.stringify(lines), accepted, note: b.note?.trim() || null, voucher_id: voucherId ? toBin(voucherId) : null, decided_by: toBin(a.me), decided_at: now(), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', c.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.petty.claim-approved', objectModule: 'finance', objectType: 'petty-claim', objectId: id, changes: { fund: f.code, accepted, rejected: lines.filter((l) => l.decision === 'rejected').length, voucher: voucherId } });
      return { voucherId };
    });
  }
}
