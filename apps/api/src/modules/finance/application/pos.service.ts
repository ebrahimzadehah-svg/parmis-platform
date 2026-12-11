/* F-9c (TR-03): card terminals (POS). A terminal belongs to a bank account of the company and has a clearing account
   (in transit) and a fee account and rate. A card receipt on it (a treasury receipt, TreasuryService.recordIn) debits
   the clearing account under the terminal; the settlement of a batch of open card receipts moves their gross into the
   bank less the acquirer's fee, in one system voucher (rules: @pax/domain pos.ts). Rights at the legal entity: the
   treasury-manage right sets terminals up, the treasury right settles; reading needs any finance right.
   F-9f (AUD-008 POS-03…08): a cutoff day picks the receipts; a settlement is reversed by a compensating voucher (never a
   delete), its receipts open again, and not while its bank line is reconciled; a terminal's code (the detail of its open
   receipts) and clearing account stay while receipts are open; totals are summed by the database, not over a capped
   list, and the whole history of settlements can be read page by page. */
import { Inject, Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { POS_DEFAULTS, posFee, posSettlementLines, postable, reversalLines } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => String(v).slice(0, 10);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };

export interface PosTerminalInput { code: string; name: string; terminalNo?: string | null; acquirer?: string | null; treasuryId: string; clearingAccount?: string | null; feeAccount?: string | null; feeRate?: string | null; feeCap?: string | null; active?: boolean }
export interface PosSettleInput { date: string; receiptIds: string[]; fee?: string | null; reference?: string | null; cutoff?: string | null }

@Injectable()
export class PosService {
  constructor(@Inject(FinanceService) private readonly fin: FinanceService, @Inject(AuditService) private readonly audit: AuditService) {}

  private async may(ctx: RequestContext, le: string, need: 'read' | 'write' | 'manage') {
    const r = await this.fin.rights(ctx, le);
    if (need === 'write' && !r.treasury) throw new ProblemException(403, 'permission-denied', 'Settling card terminals needs the treasury right');
    if (need === 'manage' && !r.treasuryManage) throw new ProblemException(403, 'permission-denied', 'Setting up card terminals needs its right');
    if (need === 'read' && !r.view && !r.treasury) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    return { ...r, book: await this.fin.bookOf(r.db, le) };
  }

  /* create (no id) or change a terminal; the clearing and fee accounts default to the chart's */
  async save(ctx: RequestContext, le: string, id: string | null, b: PosTerminalInput & { expectedVersion?: number }): Promise<{ id: string }> {
    const r = await this.may(ctx, le, 'manage');
    const bank = await r.db.selectFrom('fin_treasury_accounts').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(b.treasuryId)).executeTakeFirst();
    if (!bank || bank.kind !== 'bank') throw new ProblemException(400, 'validation', 'A bank of this company', {}, [{ path: 'treasuryId', message: 'unknown' }]);
    const d = POS_DEFAULTS[r.book.standard];
    const clearing = b.clearingAccount?.trim() || d.clearing;
    const fee = b.feeAccount?.trim() || d.fee;
    if (!clearing) throw new ProblemException(400, 'validation', 'The clearing account of the terminal', {}, [{ path: 'clearingAccount', message: 'required' }]);
    for (const [k, c] of [['clearingAccount', clearing], ['feeAccount', fee]] as const) {
      const a = await r.db.selectFrom('fin_accounts').select(['code', 'active']).where('legal_entity_id', '=', toBin(le)).where('code', '=', c).executeTakeFirst();
      if (!a?.active || !postable(c, r.book.standard)) throw new ProblemException(400, 'validation', 'An active ledger account of the last level', {}, [{ path: k, message: 'unknown' }]);
    }
    if (b.feeRate && (new Decimal(b.feeRate).lt(0) || new Decimal(b.feeRate).gt(100))) throw new ProblemException(400, 'validation', 'A rate between 0 and 100', {}, [{ path: 'feeRate', message: 'rate' }]);
    const code = b.code.trim();
    const dup = await r.db.selectFrom('fin_pos_terminals').select('id').where('legal_entity_id', '=', toBin(le)).where('code', '=', code).executeTakeFirst();
    if (dup && (!id || fromBin(dup.id) !== id)) throw new ProblemException(409, 'duplicate', 'This code is taken', {}, [{ path: 'code', message: 'taken' }]);
    const values = { code, name: b.name.trim(), terminal_no: b.terminalNo?.trim() || null, acquirer: b.acquirer?.trim() || null, treasury_id: bank.id, clearing_account: clearing, fee_account: fee, fee_rate: b.feeRate || null, fee_cap: b.feeCap || null, active: b.active ?? true, updated_by: toBin(r.me) };
    const tid = id ?? uuidv7();
    await r.db.transaction().execute(async (trx) => {
      if (id) {
        const cur = await trx.selectFrom('fin_pos_terminals').select(['version', 'clearing_account', 'code']).where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(id)).forUpdate().executeTakeFirst();
        if (!cur) throw new ProblemException(404, 'not-found', 'Not found');
        /* the clearing account and the code (the detail the open receipts were debited under, POS-08) stay while any wait */
        if ((cur.clearing_account !== clearing || cur.code !== code) && (await trx.selectFrom('fin_treasury_txns').select('id').where('pos_terminal_id', '=', toBin(id)).where('pos_settlement_id', 'is', null).executeTakeFirst())) throw new ProblemException(409, 'pos-open-receipts', 'Settle the open receipts before changing the clearing account or the code');
        const u = await trx.updateTable('fin_pos_terminals').set((eb) => ({ ...values, version: eb('version', '+', 1) })).where('id', '=', toBin(id)).where('version', '=', b.expectedVersion ?? -1).executeTakeFirst();
        if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      } else {
        await trx.insertInto('fin_pos_terminals').values({ id: toBin(tid), legal_entity_id: toBin(le), ...values, created_by: toBin(r.me) }).execute();
      }
      /* the terminal is the detail of its clearing line (DEF-073), as a bank is of its account */
      await this.fin.ensureDetail(trx, le, r.me, code, values.name);
      await this.audit.record(trx, ctx, { action: id ? 'finance.pos.update' : 'finance.pos.create', objectModule: 'finance', objectType: 'pos-terminal', objectId: tid, changes: { entity: le, code, bank: bank.code, clearing, fee, rate: b.feeRate ?? null, cap: b.feeCap ?? null, active: values.active } });
    });
    return { id: tid };
  }

  /* the terminals with their open (unsettled) card receipts and their settlements */
  async list(ctx: RequestContext, le: string) {
    const r = await this.may(ctx, le, 'read');
    const dec = r.book.decimals;
    const terms = await r.db.selectFrom('fin_pos_terminals as p').innerJoin('fin_treasury_accounts as t', 't.id', 'p.treasury_id').select(['p.id', 'p.code', 'p.name', 'p.terminal_no', 'p.acquirer', 'p.treasury_id', 'p.clearing_account', 'p.fee_account', 'p.fee_rate', 'p.fee_cap', 'p.active', 'p.version', 't.code as bcode', 't.name as bname']).where('p.legal_entity_id', '=', toBin(le)).orderBy('p.code').execute();
    /* POS-07: the open count and total by the database; each terminal's open receipts up to OPEN_ROWS, its last settlements */
    const totals = await r.db.selectFrom('fin_treasury_txns').select((eb: any) => ['pos_terminal_id', eb.fn.countAll().as('n'), eb.fn.sum('amount').as('total')]).where('legal_entity_id', '=', toBin(le)).where('pos_terminal_id', 'is not', null).where('pos_settlement_id', 'is', null).groupBy('pos_terminal_id').execute() as Row[];
    const open: Row[] = [];
    for (const p of terms as Row[]) open.push(...await r.db.selectFrom('fin_treasury_txns').select(['id', 'pos_terminal_id', 'date', 'amount', 'reference', 'counter_details', 'description']).where('pos_terminal_id', '=', p.id).where('pos_settlement_id', 'is', null).orderBy('date').orderBy('id').limit(PosService.OPEN_ROWS).execute());
    const setCounts = await r.db.selectFrom('fin_pos_settlements').select((eb: any) => ['terminal_id', eb.fn.countAll().as('n')]).where('legal_entity_id', '=', toBin(le)).groupBy('terminal_id').execute() as Row[];
    const sets: Row[] = [];
    for (const p of terms as Row[]) sets.push(...await this.settlementRows(r.db, p.id, 0, 5));
    const f = (v: unknown) => new Decimal(String(v ?? 0)).toFixed(dec);
    const tot = (p: Row) => totals.find((x) => fromBin(x.pos_terminal_id) === fromBin(p.id));
    return {
      can: { write: r.treasury, manage: r.treasuryManage },
      defaults: POS_DEFAULTS[r.book.standard],
      items: terms.map((p: Row) => {
        const mine = open.filter((x: Row) => fromBin(x.pos_terminal_id) === fromBin(p.id));
        return { id: fromBin(p.id), code: p.code as string, name: p.name as string, terminalNo: p.terminal_no ?? null, acquirer: p.acquirer ?? null, treasuryId: fromBin(p.treasury_id), bank: { code: p.bcode as string, name: p.bname as string },
          clearingAccount: p.clearing_account as string, feeAccount: p.fee_account as string, feeRate: p.fee_rate === null ? null : new Decimal(p.fee_rate).toString(), feeCap: p.fee_cap === null ? null : f(p.fee_cap), active: !!p.active, version: Number(p.version),
          open: mine.map((x: Row) => ({ id: fromBin(x.id), date: day(x.date), amount: f(x.amount), reference: x.reference ?? null, party: json<(string | null)[]>(x.counter_details, [])[0] ?? null, description: x.description ?? null })),
          openTotal: f(tot(p)?.total ?? 0), openCount: Number(tot(p)?.n ?? 0),
          settlementCount: Number(setCounts.find((x) => fromBin(x.terminal_id) === fromBin(p.id))?.n ?? 0),
          settlements: sets.filter((s: Row) => fromBin(s.terminal_id) === fromBin(p.id)).map((s) => this.settlementOut(s, dec)) };
      }),
    };
  }

  static readonly OPEN_ROWS = 1000;
  private settlementRows(db: any, terminal: unknown, offset: number, limit: number): Promise<Row[]> {
    return db.selectFrom('fin_pos_settlements as s').leftJoin('fin_vouchers as v', 'v.id', 's.voucher_id').leftJoin('fin_vouchers as rv', 'rv.id', 's.reversal_voucher_id')
      .select(['s.id', 's.terminal_id', 's.date', 's.receipts', 's.gross', 's.fee', 's.net', 's.reference', 's.voucher_id', 's.state', 's.cutoff', 's.reversed_on', 's.reverse_reason', 's.reversal_voucher_id', 'v.state as vstate', 'rv.state as rvstate'])
      .where('s.terminal_id', '=', terminal).orderBy('s.date', 'desc').orderBy('s.id', 'desc').offset(offset).limit(limit).execute();
  }
  private settlementOut(s: Row, dec: number) {
    const f = (v: unknown) => new Decimal(String(v ?? 0)).toFixed(dec);
    return { id: fromBin(s.id), date: day(s.date), receipts: Number(s.receipts), gross: f(s.gross), fee: f(s.fee), net: f(s.net), reference: s.reference ?? null, voucher: { id: fromBin(s.voucher_id), state: s.vstate ?? null },
      state: (s.state ?? 'active') as 'active' | 'reversed', cutoff: s.cutoff ? day(s.cutoff) : null, reversedOn: s.reversed_on ? day(s.reversed_on) : null, reason: s.reverse_reason ?? null,
      reversal: s.reversal_voucher_id ? { id: fromBin(s.reversal_voucher_id), state: s.rvstate ?? null } : null };
  }

  /* POS-07: every settlement of a terminal, newest first, page by page */
  async settlements(ctx: RequestContext, id: string, offset: number, limit: number) {
    const p = await this.fin.tenantDb(ctx).selectFrom('fin_pos_terminals').select(['id', 'legal_entity_id']).where('id', '=', toBin(id)).executeTakeFirst();
    if (!p) throw new ProblemException(404, 'not-found', 'Not found');
    const r = await this.may(ctx, fromBin(p.legal_entity_id), 'read');
    const total = Number(((await r.db.selectFrom('fin_pos_settlements').select((eb: any) => eb.fn.countAll().as('n')).where('terminal_id', '=', p.id).executeTakeFirst()) as { n: number }).n);
    return { total, offset, items: (await this.settlementRows(r.db, p.id, offset, limit)).map((s) => this.settlementOut(s, r.book.decimals)) };
  }

  /* settle open card receipts of a terminal: one voucher, bank the net, fee the expense, clearing the gross */
  async settle(ctx: RequestContext, id: string, b: PosSettleInput): Promise<{ id: string; voucherId: string; gross: string; fee: string; net: string }> {
    const p = await this.fin.tenantDb(ctx).selectFrom('fin_pos_terminals').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!p) throw new ProblemException(404, 'not-found', 'Not found');
    const le = fromBin(p.legal_entity_id);
    const r = await this.may(ctx, le, 'write');
    const dec = r.book.decimals;
    const ids = [...new Set(b.receiptIds)];
    if (!ids.length) throw new ProblemException(400, 'validation', 'At least one card receipt', {}, [{ path: 'receiptIds', message: 'required' }]);
    const bank = await r.db.selectFrom('fin_treasury_accounts').selectAll().where('id', '=', p.treasury_id).executeTakeFirst();
    if (!bank?.active) throw new ProblemException(409, 'invalid-state', 'The bank of this terminal is inactive');
    const sid = uuidv7();
    return r.db.transaction().execute(async (trx) => {
      const rows = await trx.selectFrom('fin_treasury_txns').select(['id', 'amount', 'date', 'pos_settlement_id']).where('pos_terminal_id', '=', p.id).where('id', 'in', ids.map(toBin)).forUpdate().execute();
      if (rows.length !== ids.length || rows.some((x: Row) => x.pos_settlement_id)) throw new ProblemException(409, 'pos-settled', 'A receipt is not an open card receipt of this terminal');
      if (rows.some((x: Row) => day(x.date) > b.date)) throw new ProblemException(400, 'validation', 'The settlement is on or after its receipts', {}, [{ path: 'date', message: 'date' }]);
      /* POS-03: the cutoff picks the receipts; it is not after the settlement, and no picked receipt is after it */
      if (b.cutoff && (b.cutoff > b.date || rows.some((x: Row) => day(x.date) > b.cutoff!))) throw new ProblemException(400, 'validation', 'The receipts are on or before the cutoff, the cutoff on or before the settlement', {}, [{ path: 'cutoff', message: 'date' }]);
      const gross = rows.reduce((a: Decimal, x: Row) => a.plus(String(x.amount)), new Decimal(0)).toFixed(dec);
      const fee = b.fee !== null && b.fee !== undefined && b.fee !== '' ? new Decimal(b.fee).toFixed(dec) : posFee(gross, p.fee_rate === null ? null : String(p.fee_rate), p.fee_cap === null ? null : String(p.fee_cap), dec);
      const d = `${p.code} · ${rows.length}`;
      const res = posSettlementLines({ gross, fee, clearing: { account: p.clearing_account, details: [p.code] }, bank: { account: bank.ledger_account, details: [bank.code] }, feeAccount: { account: p.fee_account, details: [] } }, d);
      if ('issue' in res) throw new ProblemException(400, 'validation', res.issue === 'fee' ? 'A fee below the gross' : 'A positive gross', {}, [{ path: 'fee', message: res.issue }]);
      const net = new Decimal(res.net).toFixed(dec);
      const vid = await this.fin.systemVoucher(trx, ctx, le, r.me, { date: b.date, description: d, reference: b.reference?.trim() || null, lines: res.lines, sourceType: 'pos-settlement', sourceKey: sid });
      await trx.insertInto('fin_pos_settlements').values({ id: toBin(sid), legal_entity_id: toBin(le), terminal_id: p.id, date: b.date, receipts: rows.length, gross, fee, net, reference: b.reference?.trim() || null, cutoff: b.cutoff || null, voucher_id: toBin(vid), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await trx.updateTable('fin_treasury_txns').set({ pos_settlement_id: toBin(sid), updated_by: toBin(r.me) }).where('id', 'in', rows.map((x: Row) => x.id)).execute();
      await this.audit.record(trx, ctx, { action: 'finance.pos.settle', objectModule: 'finance', objectType: 'pos-terminal', objectId: id, changes: { settlement: sid, receipts: rows.length, gross, fee, net, voucher: vid } });
      return { id: sid, voucherId: vid, gross, fee, net };
    });
  }

  /* POS-06: reverse a settlement: a voucher with its lines swapped (or none when its voucher was voided), its receipts
     open again, once; refused while a line of its voucher is matched to a bank statement */
  async reverse(ctx: RequestContext, settlementId: string, b: { date: string; reason: string }): Promise<{ voucherId: string | null; receipts: number }> {
    const head = await this.fin.tenantDb(ctx).selectFrom('fin_pos_settlements').select(['id', 'legal_entity_id']).where('id', '=', toBin(settlementId)).executeTakeFirst();
    if (!head) throw new ProblemException(404, 'not-found', 'Not found');
    const le = fromBin(head.legal_entity_id);
    const r = await this.may(ctx, le, 'write');
    if (!b.reason?.trim()) throw new ProblemException(400, 'validation', 'The reason', {}, [{ path: 'reason', message: 'required' }]);
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const st = await trx.selectFrom('fin_pos_settlements').selectAll().where('id', '=', head.id).forUpdate().executeTakeFirst() as Row;
      if ((st.state ?? 'active') !== 'active') throw new ProblemException(409, 'pos-reversed', 'This settlement is reversed already');
      if (b.date < day(st.date)) throw new ProblemException(400, 'validation', 'On or after the settlement', {}, [{ path: 'date', message: 'date' }]);
      const v = await trx.selectFrom('fin_vouchers').select(['id', 'state']).where('id', '=', st.voucher_id).executeTakeFirst() as Row | undefined;
      const lines = await trx.selectFrom('fin_voucher_lines').selectAll().where('voucher_id', '=', st.voucher_id).orderBy('seq').execute() as Row[];
      if (lines.length && (await trx.selectFrom('fin_bank_matches').select('id').where('voucher_line_id', 'in', lines.map((l) => l.id)).executeTakeFirst() || await trx.selectFrom('fin_bank_group_lines').select('id').where('side', '=', 'book').where('line_id', 'in', lines.map((l) => l.id)).executeTakeFirst())) throw new ProblemException(409, 'pos-reconciled', 'The bank line of this settlement is reconciled: undo the match first');
      let vid: string | null = null;
      /* F-9n (audit AU-F1): a settlement voucher not posted yet is voided, not reversed: a reversal posted alone would move
         the bank for nothing */
      if (v && v.state !== 'void' && v.state !== 'posted') await trx.updateTable('fin_vouchers').set({ state: 'void', updated_by: toBin(r.me) }).where('id', '=', v.id).execute();
      else if (v && v.state === 'posted') {
        const term = await trx.selectFrom('fin_pos_terminals').select('code').where('id', '=', st.terminal_id).executeTakeFirst() as Row;
        const text = `${term.code} · ${b.reason.trim()}`.slice(0, 500);
        vid = await this.fin.systemVoucher(trx, ctx, le, r.me, { date: b.date, description: text, reference: st.reference ?? null, sourceType: 'pos-settlement-reversal', sourceKey: fromBin(st.id),
          lines: reversalLines(lines.map((l) => ({ account: l.account as string, details: [l.d1 ?? null, l.d2 ?? null, l.d3 ?? null, l.d4 ?? null], debit: new Decimal(String(l.debit)).toString(), credit: new Decimal(String(l.credit)).toString(), description: text }))) });
      }
      const n = await trx.updateTable('fin_treasury_txns').set({ pos_settlement_id: null, updated_by: toBin(r.me) }).where('pos_settlement_id', '=', st.id).executeTakeFirst();
      await trx.updateTable('fin_pos_settlements').set({ state: 'reversed', reversed_on: b.date, reverse_reason: b.reason.trim().slice(0, 500), reversal_voucher_id: vid ? toBin(vid) : null, updated_by: toBin(r.me) }).where('id', '=', st.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.pos.reverse', objectModule: 'finance', objectType: 'pos-terminal', objectId: fromBin(st.terminal_id), changes: { settlement: settlementId, date: b.date, reason: b.reason.trim(), voucher: vid, receipts: Number(n.numUpdatedRows) } });
      return { voucherId: vid, receipts: Number(n.numUpdatedRows) };
    });
  }
}
