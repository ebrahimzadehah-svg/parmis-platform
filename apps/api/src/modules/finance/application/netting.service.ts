/* F-9c (TR-17): netting a party's receivable against its payable. The page shows, for one party, its debit balance on
   the receivable account and its credit balance on the payable account (from the books, void vouchers aside) and its
   open sales and purchase invoices; one netting closes an amount on both sides in one system voucher and may settle
   many sales invoices against many purchase invoices (allocations, as a receipt or payment would). Rules: @pax/domain
   netting.ts. Rights at the legal entity: the treasury right nets; reading needs any finance right. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { nettingIssue, nettingLines, type NettingPart } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => String(v).slice(0, 10);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const DEFAULTS: Record<'ir' | 'fr', { receivable: string; payable: string }> = { ir: { receivable: '111201', payable: '211001' }, fr: { receivable: '411000', payable: '401000' } };

export interface NettingInput { partyCode: string; date: string; amount: string; receivableAccount: string; payableAccount: string; sales: { invoiceId: string; amount: string }[]; purchases: { invoiceId: string; amount: string }[]; note?: string | null }

@Injectable()
export class NettingService {
  constructor(@Inject(FinanceService) private readonly fin: FinanceService, @Inject(AuditService) private readonly audit: AuditService) {}

  private async may(ctx: RequestContext, le: string, write: boolean) {
    const r = await this.fin.rights(ctx, le);
    if (write && !r.treasury) throw new ProblemException(403, 'permission-denied', 'Netting needs the treasury right');
    if (!write && !r.view && !r.treasury) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    return { ...r, book: await this.fin.bookOf(r.db, le) };
  }
  /* the party's balance on an account (debit minus credit), void vouchers and notes aside */
  private async balance(db: Kysely<any>, le: string, account: string, party: string): Promise<Decimal> {
    const x = await db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id').select([(eb) => eb.fn.sum<string>('l.debit').as('d'), (eb) => eb.fn.sum<string>('l.credit').as('c')])
      .where('l.legal_entity_id', '=', toBin(le)).where('l.account', '=', account).where('l.d1', '=', party).where('v.state', 'not in', ['void', 'note']).executeTakeFirst();
    return new Decimal(x?.d ?? 0).minus(x?.c ?? 0);
  }
  /* the issued, non-credit invoices of the party on one side with what is still open */
  private async openInvoices(db: Kysely<any>, le: string, party: string, kind: 'sales' | 'purchase') {
    const inv = await db.selectFrom('fin_invoices').select(['id', 'number', 'date', 'due_date', 'payable', 'party_account']).where('legal_entity_id', '=', toBin(le)).where('party_code', '=', party).where('kind', '=', kind).where('state', '=', 'issued').where('credit', '=', false).orderBy('due_date').limit(500).execute();
    if (!inv.length) return [];
    const al = await db.selectFrom('fin_allocations').select(['invoice_id', (eb) => eb.fn.sum<string>('amount').as('a')]).where('invoice_id', 'in', inv.map((i: Row) => i.id)).groupBy('invoice_id').execute();
    const paid = new Map(al.map((a: Row) => [fromBin(a.invoice_id), new Decimal(a.a ?? 0)]));
    return inv.map((i: Row) => ({ id: fromBin(i.id), number: i.number === null ? null : Number(i.number), date: day(i.date), dueDate: day(i.due_date), account: i.party_account as string, payable: new Decimal(i.payable), open: new Decimal(i.payable).minus(paid.get(fromBin(i.id)) ?? 0) })).filter((i) => i.open.gt(0));
  }

  /* what can be netted for a party: both balances, open invoices of both sides, and the accounts proposed */
  async position(ctx: RequestContext, le: string, q: { party: string; receivable?: string; payable?: string }) {
    const r = await this.may(ctx, le, false);
    const dec = r.book.decimals;
    const party = await r.db.selectFrom('fin_parties').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).where('code', '=', q.party).executeTakeFirst();
    if (!party) throw new ProblemException(404, 'not-found', 'Unknown party');
    const [sales, purchases] = await Promise.all([this.openInvoices(r.db, le, q.party, 'sales'), this.openInvoices(r.db, le, q.party, 'purchase')]);
    const d = DEFAULTS[r.book.standard];
    /* the accounts: as asked, else those the party's invoices use, else the chart's */
    const receivable = q.receivable || sales[0]?.account || d.receivable;
    const payable = q.payable || purchases[0]?.account || d.payable;
    const [rb, pb] = await Promise.all([this.balance(r.db, le, receivable, q.party), this.balance(r.db, le, payable, q.party)]);
    const recOpen = Decimal.max(rb, 0); const payOpen = Decimal.max(pb.neg(), 0);
    const hist = await r.db.selectFrom('fin_nettings as n').leftJoin('fin_vouchers as v', 'v.id', 'n.voucher_id').select(['n.id', 'n.date', 'n.amount', 'n.receivable_account', 'n.payable_account', 'n.invoices', 'n.note', 'n.voucher_id', 'v.state as vstate']).where('n.legal_entity_id', '=', toBin(le)).where('n.party_code', '=', q.party).orderBy('n.date', 'desc').limit(100).execute();
    const inv = (i: { id: string; number: number | null; date: string; dueDate: string; payable: Decimal; open: Decimal }) => ({ id: i.id, number: i.number, date: i.date, dueDate: i.dueDate, payable: i.payable.toFixed(dec), open: i.open.toFixed(dec) });
    return {
      party: { code: party.code as string, name: party.name as string }, receivable, payable,
      receivableOpen: recOpen.toFixed(dec), payableOpen: payOpen.toFixed(dec), nettable: Decimal.min(recOpen, payOpen).toFixed(dec),
      sales: sales.filter((i) => i.account === receivable).map(inv), purchases: purchases.filter((i) => i.account === payable).map(inv),
      history: hist.map((n: Row) => ({ id: fromBin(n.id), date: day(n.date), amount: new Decimal(n.amount).toFixed(dec), receivable: n.receivable_account as string, payable: n.payable_account as string, invoices: json<{ invoiceId: string; amount: string }[]>(n.invoices, []).length, note: n.note ?? null, voucher: { id: fromBin(n.voucher_id), state: n.vstate ?? null } })),
      can: { write: r.treasury },
    };
  }

  async create(ctx: RequestContext, le: string, b: NettingInput): Promise<{ id: string; voucherId: string }> {
    const r = await this.may(ctx, le, true);
    const dec = r.book.decimals;
    const party = await r.db.selectFrom('fin_parties').select('code').where('legal_entity_id', '=', toBin(le)).where('code', '=', b.partyCode).executeTakeFirst();
    if (!party) throw new ProblemException(400, 'validation', 'A party of this company', {}, [{ path: 'partyCode', message: 'unknown' }]);
    if (b.receivableAccount === b.payableAccount) throw new ProblemException(400, 'validation', 'Two different accounts', {}, [{ path: 'payableAccount', message: 'same' }]);
    let amount: string;
    try { amount = new Decimal(b.amount).toFixed(dec); if (new Decimal(b.amount).decimalPlaces() > dec) throw new Error(); } catch { throw new ProblemException(400, 'validation', 'An amount in the book currency', {}, [{ path: 'amount', message: 'amount' }]); }
    const id = uuidv7();
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      /* F-9l (AU-07): the invoices it settles are locked, then the balances and open invoices are read as they are now */
      await this.fin.lockInvoices(trx, [...b.sales, ...b.purchases].map((x) => x.invoiceId));
      const [rb, pb, sales, purchases] = await Promise.all([this.balance(trx, le, b.receivableAccount, b.partyCode), this.balance(trx, le, b.payableAccount, b.partyCode), this.openInvoices(trx, le, b.partyCode, 'sales'), this.openInvoices(trx, le, b.partyCode, 'purchase')]);
      const parts = (want: { invoiceId: string; amount: string }[], have: typeof sales, path: string): NettingPart[] => want.map((w) => {
        const i = have.find((h) => h.id === w.invoiceId);
        if (!i) throw new ProblemException(400, 'validation', 'An open invoice of this party on this side', {}, [{ path, message: w.invoiceId }]);
        return { id: i.id, open: i.open.toString(), amount: w.amount };
      });
      const s = parts(b.sales, sales, 'sales'); const p = parts(b.purchases, purchases, 'purchases');
      const issue = nettingIssue({ amount, receivableOpen: Decimal.max(rb, 0).toString(), payableOpen: Decimal.max(pb.neg(), 0).toString(), sales: s, purchases: p });
      if (issue) throw new ProblemException(409, `netting-${issue}`, issue === 'over-receivable' ? 'More than the party owes' : issue === 'over-payable' ? 'More than the company owes the party' : issue === 'over-invoice' ? 'More than an invoice still owes' : issue === 'over-amount' ? 'The invoices of a side exceed the amount' : 'A positive amount', {}, [{ path: issue.startsWith('over-') && issue !== 'over-invoice' ? 'amount' : 'invoices', message: issue }]);
      const note = b.note?.trim() || null;
      const d = note ?? `⇄ ${b.partyCode}`;
      const lines = nettingLines(amount, { account: b.receivableAccount, details: [b.partyCode] }, { account: b.payableAccount, details: [b.partyCode] }, d);
      const vid = await this.fin.systemVoucher(trx, ctx, le, r.me, { date: b.date, description: d, reference: null, lines, sourceType: 'netting', sourceKey: id });
      const invoices = [...b.sales, ...b.purchases].map((x) => ({ invoiceId: x.invoiceId, amount: new Decimal(x.amount).toFixed(dec) }));
      await trx.insertInto('fin_nettings').values({ id: toBin(id), legal_entity_id: toBin(le), party_code: b.partyCode, date: b.date, amount, receivable_account: b.receivableAccount, payable_account: b.payableAccount, invoices: JSON.stringify(invoices), note, voucher_id: toBin(vid), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      /* the invoices it settles, as a receipt or a payment would (fin_allocations.txn_id is this netting) */
      for (const x of invoices) await trx.insertInto('fin_allocations').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), txn_id: toBin(id), invoice_id: toBin(x.invoiceId), amount: x.amount, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.netting', objectModule: 'finance', objectType: 'netting', objectId: id, changes: { entity: le, party: b.partyCode, amount, receivable: b.receivableAccount, payable: b.payableAccount, invoices, voucher: vid } });
      return { id, voucherId: vid };
    });
  }
}
