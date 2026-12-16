/* F-9b (TR-23, TR-24): guarantees given and received — bank guarantees, guarantee cheques and promissory notes — apart
   from cash cheques (rules: @pax/domain guarantees.ts). Each one is kept in the memo accounts through a system voucher
   (a draft accounting checks and posts); a bank guarantee given may block a cash collateral and cost a fee. Its steps:
   extend (a later expiry, no entry), reduce, release (the collateral returns), forfeit (what is really paid or collected
   is booked). Rights at the legal entity: the treasury right records; reading needs any finance right. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { guaranteeExpiring, guaranteeMemo, guaranteeOpenLines, guaranteeStepLines, type GuaranteeDirection, type GuaranteeKind, type GuaranteePurpose, type GuaranteeState, type GuaranteeStep, type PostTo, localDay } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const details = (d: (string | null)[] | undefined | null) => [0, 1, 2, 3].map((i) => d?.[i]?.trim() || null);
/* the day where the company is (ledger audit A-07b) */
const today = (country: string) => localDay(country);
const COLLATERAL_IR = '111303';
const FEE_IR = '621006';

export interface GuaranteeInput {
  direction: GuaranteeDirection; kind: GuaranteeKind; purpose: GuaranteePurpose; number: string; issuer?: string | null; treasuryId?: string | null;
  partyAccount: string; partyDetails?: (string | null)[]; projectId?: string | null; amount: string; issuedOn: string; expiresOn?: string | null;
  collateral?: string | null; fee?: string | null; description?: string | null;
}
export interface GuaranteeStepBody { step: GuaranteeStep; date: string; amount?: string | null; collateralUsed?: string | null; claimWithdrawn?: boolean; expiresOn?: string | null; resultAccount?: string | null; resultDetails?: (string | null)[]; treasuryId?: string | null; note?: string | null; expectedVersion: number }

@Injectable()
export class GuaranteeService {
  constructor(@Inject(FinanceService) private readonly fin: FinanceService, @Inject(AuditService) private readonly audit: AuditService) {}

  private async may(ctx: RequestContext, le: string, write: boolean) {
    const r = await this.fin.rights(ctx, le);
    if (write && !r.treasury) throw new ProblemException(403, 'permission-denied', 'Recording guarantees needs the treasury right');
    if (!write && !r.view && !r.treasury) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    return { ...r, book: await this.fin.bookOf(r.db, le) };
  }
  private async bank(db: Kysely<any>, le: string, id: string) {
    const t = await db.selectFrom('fin_treasury_accounts').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(id)).executeTakeFirst();
    if (!t || t.kind !== 'bank') throw new ProblemException(400, 'validation', 'A bank of this company', {}, [{ path: 'treasuryId', message: 'unknown' }]);
    return t;
  }
  private postTo(t: Row): PostTo { return { account: t.ledger_account, details: [t.code] }; }
  private amountOk(a: string | null | undefined, decimals: number, zero = false) { try { const d = new Decimal(a ?? ''); return (zero ? d.gte(0) : d.gt(0)) && d.decimalPlaces() <= decimals; } catch { return false; } }

  async create(ctx: RequestContext, le: string, b: GuaranteeInput): Promise<{ id: string; voucherId: string }> {
    const r = await this.may(ctx, le, true);
    if (!this.amountOk(b.amount, r.book.decimals)) throw new ProblemException(400, 'validation', 'A positive amount in the book currency', {}, [{ path: 'amount', message: 'amount' }]);
    for (const k of ['collateral', 'fee'] as const) if (b[k] && !this.amountOk(b[k], r.book.decimals, true)) throw new ProblemException(400, 'validation', 'An amount in the book currency', {}, [{ path: k, message: 'amount' }]);
    if (b.expiresOn && b.expiresOn < b.issuedOn) throw new ProblemException(400, 'validation', 'The expiry is after the issue date', {}, [{ path: 'expiresOn', message: 'date' }]);
    const memo = guaranteeMemo(b.direction, b.kind, b.purpose, r.book.standard);
    if (!memo) throw new ProblemException(409, 'guarantee-accounts', 'This company has no memo accounts for guarantees yet');
    /* a bank guarantee given names the bank that issued it; its collateral and fee are paid from that bank */
    const needBank = b.direction === 'given' && b.kind === 'bank-guarantee';
    if (needBank && !b.treasuryId) throw new ProblemException(400, 'validation', 'The bank that issued the guarantee', {}, [{ path: 'treasuryId', message: 'required' }]);
    const bank = b.treasuryId ? await this.bank(r.db, le, b.treasuryId) : null;
    const hasColl = needBank && b.collateral && new Decimal(b.collateral).gt(0);
    const hasFee = needBank && b.fee && new Decimal(b.fee).gt(0);
    if (r.book.standard !== 'ir' && (hasColl || hasFee)) throw new ProblemException(409, 'guarantee-accounts', 'This company has no collateral and fee accounts for guarantees yet');
    const party: PostTo = { account: b.partyAccount.trim(), details: details(b.partyDetails) };
    const number = b.number.trim();
    if (await r.db.selectFrom('fin_guarantees').select('id').where('legal_entity_id', '=', toBin(le)).where('direction', '=', b.direction).where('kind', '=', b.kind).where('number', '=', number).executeTakeFirst()) throw new ProblemException(409, 'duplicate', 'This guarantee is already recorded', {}, [{ path: 'number', message: 'taken' }]);
    const dec = r.book.decimals;
    const amount = new Decimal(b.amount).toFixed(dec);
    const collateral = hasColl ? new Decimal(b.collateral!).toFixed(dec) : '0';
    const description = b.description?.trim() || `${b.direction === 'given' ? '⇢' : '⇠'} ${number}`;
    const lines = guaranteeOpenLines({ direction: b.direction, memo: { account: memo.memo, details: [] }, contra: { account: memo.contra, details: party.details }, amount,
      collateral: hasColl ? { amount: collateral, account: { account: COLLATERAL_IR, details: [bank!.code] }, bank: this.postTo(bank!) } : null,
      fee: hasFee ? { amount: new Decimal(b.fee!).toFixed(dec), account: { account: FEE_IR, details: [] }, bank: this.postTo(bank!) } : null }, description);
    const id = uuidv7();
    const voucherId = await r.db.transaction().execute(async (trx) => {
      const vid = await this.fin.systemVoucher(trx, ctx, le, r.me, { date: b.issuedOn, description, reference: number, lines, sourceType: 'guarantee', sourceKey: `${id}:0` });
      await trx.insertInto('fin_guarantees').values({ id: toBin(id), legal_entity_id: toBin(le), direction: b.direction, kind: b.kind, purpose: b.purpose, number, issuer: b.issuer?.trim() || (bank?.bank_name ?? null), treasury_id: bank ? bank.id : null,
        party_account: party.account, party_details: JSON.stringify(party.details), project_id: b.projectId ? toBin(b.projectId) : null, amount, current_amount: amount, collateral, collateral_account: hasColl ? COLLATERAL_IR : null,
        memo_account: memo.memo, contra_account: memo.contra, issued_on: b.issuedOn, expires_on: b.expiresOn ?? null, state: 'active', description, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await trx.insertInto('fin_guarantee_events').values({ id: toBin(uuidv7()), guarantee_id: toBin(id), step: 'issue', date: b.issuedOn, amount, expires_on: b.expiresOn ?? null, voucher_id: toBin(vid), note: null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: `finance.guarantee.${b.direction}`, objectModule: 'finance', objectType: 'guarantee', objectId: id, changes: { entity: le, kind: b.kind, purpose: b.purpose, number, amount, expires: b.expiresOn ?? null, voucher: vid } });
      return vid;
    });
    return { id, voucherId };
  }

  async step(ctx: RequestContext, id: string, b: GuaranteeStepBody): Promise<{ state: GuaranteeState; voucherId: string | null }> {
    const g = await this.fin.tenantDb(ctx).selectFrom('fin_guarantees').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!g) throw new ProblemException(404, 'not-found', 'Not found');
    const le = fromBin(g.legal_entity_id);
    const r = await this.may(ctx, le, true);
    if (b.expectedVersion !== Number(g.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const dec = r.book.decimals;
    if (b.amount && !this.amountOk(b.amount, dec)) throw new ProblemException(400, 'validation', 'A positive amount in the book currency', {}, [{ path: 'amount', message: 'amount' }]);
    const party = json<(string | null)[]>(g.party_details, []);
    const bankRow = g.treasury_id ? await r.db.selectFrom('fin_treasury_accounts').selectAll().where('id', '=', g.treasury_id).executeTakeFirst() : null;
    const settleRow = b.treasuryId ? await this.bank(r.db, le, b.treasuryId) : null;
    const res = guaranteeStepLines({ direction: g.direction, memo: { account: g.memo_account, details: [] }, contra: { account: g.contra_account, details: party }, state: g.state, current: new Decimal(g.current_amount).toFixed(dec), expiresOn: day(g.expires_on),
      collateral: new Decimal(g.collateral).toFixed(dec), collateralAccount: g.collateral_account && bankRow ? { account: g.collateral_account, details: [bankRow.code] } : null, bank: bankRow ? this.postTo(bankRow) : null, demanded: new Decimal(g.demanded ?? 0).toFixed(dec) },
      { step: b.step, collateralUsed: b.collateralUsed ? new Decimal(b.collateralUsed).toFixed(dec) : null, amount: b.amount ? new Decimal(b.amount).toFixed(dec) : null, expiresOn: b.expiresOn ?? null, settle: settleRow ? this.postTo(settleRow) : null, result: b.resultAccount ? { account: b.resultAccount.trim(), details: details(b.resultDetails) } : null, claimWithdrawn: b.claimWithdrawn === true }, `${g.direction === 'given' ? '⇢' : '⇠'} ${g.number} · ${b.step}`);
    if ('issue' in res) {
      if (res.issue === 'state') throw new ProblemException(409, 'invalid-state', `"${b.step}" is not possible from "${g.state}"`);
      if (res.issue === 'demanded') throw new ProblemException(409, 'guarantee-demanded', 'The beneficiary has claimed part of this guarantee: settle the claim, or say that the beneficiary withdrew it');
      const path = res.issue === 'collateral' ? 'collateralUsed' : res.issue === 'expiry' ? 'expiresOn' : res.issue === 'account' ? (g.direction === 'received' && !settleRow ? 'treasuryId' : 'resultAccount') : 'amount';
      throw new ProblemException(400, 'validation', res.issue === 'collateral' ? 'At most the collateral and at most the amount paid' : res.issue === 'expiry' ? 'A later expiry date' : res.issue === 'account' ? 'The account of what is paid or collected' : 'An amount within the guarantee', {}, [{ path, message: res.issue }]);
    }
    const n = Number((await r.db.selectFrom('fin_guarantee_events').select((eb) => eb.fn.countAll().as('n')).where('guarantee_id', '=', g.id).executeTakeFirst())?.n ?? 0);
    const voucherId = await r.db.transaction().execute(async (trx) => {
      const vid = res.lines.length ? await this.fin.systemVoucher(trx, ctx, le, r.me, { date: b.date, description: `${g.number} · ${b.step}`, reference: g.number, lines: res.lines, sourceType: 'guarantee', sourceKey: `${id}:${n}` }) : null;
      const upd = await trx.updateTable('fin_guarantees').set((eb) => ({ state: res.state, current_amount: res.current, expires_on: res.expiresOn, collateral: res.collateral, demanded: res.demanded, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', g.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(upd.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await trx.insertInto('fin_guarantee_events').values({ id: toBin(uuidv7()), guarantee_id: g.id, step: b.step, date: b.date, amount: b.amount ? new Decimal(b.amount).toFixed(dec) : null, expires_on: b.step === 'extend' ? res.expiresOn : null, collateral_used: b.step === 'settle' && b.collateralUsed ? new Decimal(b.collateralUsed).toFixed(dec) : null, voucher_id: vid ? toBin(vid) : null, note: b.note?.trim() || null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: `finance.guarantee.${b.step}`, objectModule: 'finance', objectType: 'guarantee', objectId: id, changes: { from: g.state, to: res.state, amount: b.amount ?? null, expires: res.expiresOn, voucher: vid, note: b.note ?? null } });
      return vid;
    });
    return { state: res.state, voucherId };
  }

  /* read by contracts (R-3, the advance's guarantees): the guarantees named, and the active advance guarantees in a
     party's name that may back an advance. Read-only; the caller has checked its own rights on the contract */
  async briefs(db: Kysely<any>, le: string, ids: readonly string[]) {
    const out = new Map<string, { id: string; number: string; kind: GuaranteeKind; issuer: string | null; purpose: GuaranteePurpose; direction: GuaranteeDirection; current: string; expiresOn: string | null; state: GuaranteeState; partyDetails: (string | null)[] }>();
    if (!ids.length) return out;
    const rows = await db.selectFrom('fin_guarantees').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', 'in', [...new Set(ids)].map(toBin)).execute() as Row[];
    for (const g of rows) out.set(fromBin(g.id), { id: fromBin(g.id), number: g.number as string, kind: g.kind as GuaranteeKind, issuer: g.issuer ?? null, purpose: g.purpose as GuaranteePurpose, direction: g.direction as GuaranteeDirection,
      current: new Decimal(g.current_amount).toString(), expiresOn: day(g.expires_on), state: g.state as GuaranteeState, partyDetails: json<(string | null)[]>(g.party_details, []) });
    return out;
  }
  async advanceCandidates(db: Kysely<any>, le: string, direction: GuaranteeDirection, partyCode: string) {
    const rows = await db.selectFrom('fin_guarantees').select('id').where('legal_entity_id', '=', toBin(le)).where('direction', '=', direction).where('purpose', '=', 'advance').where('state', '=', 'active').orderBy('issued_on').limit(200).execute() as Row[];
    return [...(await this.briefs(db, le, rows.map((g) => fromBin(g.id)))).values()].filter((g) => g.partyDetails.includes(partyCode));
  }
  async list(ctx: RequestContext, le: string, q: { direction?: GuaranteeDirection; state?: string }) {
    const r = await this.may(ctx, le, false);
    let s = r.db.selectFrom('fin_guarantees').selectAll().where('legal_entity_id', '=', toBin(le));
    if (q.direction) s = s.where('direction', '=', q.direction);
    if (q.state === 'active' || q.state === 'released' || q.state === 'forfeited') s = s.where('state', '=', q.state);
    const rows = await s.orderBy('expires_on').limit(1000).execute();
    const ids = rows.map((g) => g.id);
    const ev = ids.length ? await r.db.selectFrom('fin_guarantee_events').selectAll().where('guarantee_id', 'in', ids).orderBy('created_at').execute() : [];
    const t = today(r.entity.country);
    const items = rows.map((g) => {
      const x = { state: g.state as GuaranteeState, expiresOn: day(g.expires_on) };
      return { id: fromBin(g.id), direction: g.direction as GuaranteeDirection, kind: g.kind as GuaranteeKind, purpose: g.purpose as GuaranteePurpose, number: g.number as string, issuer: g.issuer ?? null,
        treasuryId: g.treasury_id ? fromBin(g.treasury_id) : null, partyAccount: g.party_account as string, partyDetails: json<(string | null)[]>(g.party_details, []), projectId: g.project_id ? fromBin(g.project_id) : null,
        amount: String(new Decimal(g.amount).toFixed(r.book.decimals)), current: String(new Decimal(g.current_amount).toFixed(r.book.decimals)), collateral: String(new Decimal(g.collateral).toFixed(r.book.decimals)), demanded: String(new Decimal(g.demanded ?? 0).toFixed(r.book.decimals)),
        issuedOn: day(g.issued_on)!, expiresOn: x.expiresOn, state: x.state, expiring: guaranteeExpiring(x, t, 30), expired: x.state === 'active' && !!x.expiresOn && x.expiresOn < t, description: g.description ?? null, version: Number(g.version),
        history: ev.filter((e) => fromBin(e.guarantee_id) === fromBin(g.id)).map((e) => ({ step: e.step as string, date: day(e.date)!, amount: e.amount === null ? null : String(new Decimal(e.amount).toFixed(r.book.decimals)), expiresOn: day(e.expires_on), collateralUsed: e.collateral_used == null ? null : String(new Decimal(e.collateral_used).toFixed(r.book.decimals)), voucherId: e.voucher_id ? fromBin(e.voucher_id) : null, note: e.note ?? null })) };
    });
    return { items, expiring: items.filter((x) => x.expiring).length, can: { write: r.treasury } };
  }
}
