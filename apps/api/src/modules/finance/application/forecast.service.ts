/* F-9e (TR-21, TR-19): what the cash forecast and the due calendar are made of. Today's cash: each bank, cash box and
   petty cash in the book's currency, from every recorded voucher (drafts included: a receipt or payment recorded today
   is money that has moved; void vouchers and notes aside). The dated money still to come in (+) or go out (−) up to a
   date, each with where it comes from so the page can open it:
     cheques received in hand or at the bank, and issued cheques not yet cleared (at their due date);
     open loan instalments (borrowed: out; lent: in);
     the open amount of issued invoices (sales: in; purchase: out — except those an approved payment request covers);
     approved and batched payment requests (out);
     card receipts awaiting settlement (in, the next day).
   Guarantees expiring are listed for the calendar (no money). The bucketing is the shared rule (@pax/domain
   cash-forecast.ts), run by the page. Reading needs any finance right. */
import { localDay } from '@pax/domain';
import { Inject, Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { fromBin, toBin } from '@pax/db';
import type { CashKind } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => String(v).slice(0, 10);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
/* the day where the company is (ledger audit A-07b) */
const today = (country: string) => localDay(country);
const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export interface ForecastEvent { date: string; kind: CashKind; amount: string; ref: string; party: string | null; bank: string | null; view: string; id: string }

@Injectable()
export class ForecastService {
  constructor(@Inject(FinanceService) private readonly fin: FinanceService) {}

  async events(ctx: RequestContext, le: string, q: { to?: string }) {
    const r = await this.fin.rights(ctx, le);
    if (!r.view && !r.treasury) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const book = await this.fin.bookOf(r.db, le);
    const dec = book.decimals;
    const t = today(r.entity.country);
    const to = q.to && q.to > t ? q.to : plusDays(t, 90);
    if (to > plusDays(t, 731)) throw new ProblemException(400, 'validation', 'Two years at most', {}, [{ path: 'to', message: 'range' }]);
    const L = toBin(le);
    const f = (v: unknown) => new Decimal(String(v ?? 0)).toFixed(dec);
    const banks = await r.db.selectFrom('fin_treasury_accounts').selectAll().where('legal_entity_id', '=', L).where('active', '=', true).orderBy('code').execute();
    const code = new Map(banks.map((b: Row) => [fromBin(b.id), b.code as string]));
    const bal = banks.length ? await r.db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id')
      .select(['l.account', 'l.d1', (eb) => eb.fn.sum<string>('l.debit').as('d'), (eb) => eb.fn.sum<string>('l.credit').as('c')])
      .where('l.legal_entity_id', '=', L).where('v.state', 'not in', ['void', 'note']).where('l.d1', 'in', banks.map((b: Row) => b.code)).groupBy(['l.account', 'l.d1']).execute() : [];
    const accounts = banks.map((b: Row) => { const x = bal.find((y: Row) => y.account === b.ledger_account && y.d1 === b.code); return { code: b.code as string, name: b.name as string, kind: b.kind as string, currency: b.currency as string, balance: f(x ? new Decimal(x.d ?? 0).minus(x.c ?? 0) : 0) }; });
    const opening = accounts.reduce((a, x) => a.plus(x.balance), new Decimal(0)).toFixed(dec);
    const events: ForecastEvent[] = [];
    /* cheques */
    const cq = await r.db.selectFrom('fin_cheques').select(['id', 'direction', 'number', 'due_date', 'amount', 'party_details', 'treasury_id', 'state']).where('legal_entity_id', '=', L).where('state', 'in', ['in-hand', 'in-collection', 'issued']).where('due_date', '<=', to).execute();
    for (const c of cq) events.push({ date: day(c.due_date), kind: c.direction === 'received' ? 'cheque-in' : 'cheque-out', amount: f(c.direction === 'received' ? c.amount : new Decimal(c.amount).neg()), ref: c.number, party: json<(string | null)[]>(c.party_details, [])[0] ?? null, bank: c.treasury_id ? code.get(fromBin(c.treasury_id)) ?? null : null, view: 'cheques', id: fromBin(c.id) });
    /* loan instalments */
    const li = await r.db.selectFrom('fin_loan_instalments as i').innerJoin('fin_loans as l', 'l.id', 'i.loan_id').select(['i.id', 'i.seq', 'i.due_on', 'i.principal', 'i.interest', 'l.direction', 'l.number', 'l.party_code', 'l.lender', 'l.treasury_id']).where('i.legal_entity_id', '=', L).where('i.state', '=', 'open').where('i.due_on', '<=', to).execute();
    for (const i of li) { const amt = new Decimal(i.principal).plus(i.interest); events.push({ date: day(i.due_on), kind: i.direction === 'lent' ? 'instalment-in' : 'instalment-out', amount: f(i.direction === 'lent' ? amt : amt.neg()), ref: `${i.number} #${i.seq}`, party: i.party_code ?? i.lender ?? null, bank: code.get(fromBin(i.treasury_id)) ?? null, view: 'loans', id: fromBin(i.id) }); }
    /* approved payment requests; the invoices they cover are not counted again */
    const pr = await r.db.selectFrom('fin_payment_requests').select(['id', 'number', 'party_code', 'amount', 'paid_amount', 'due_date', 'invoice_ids']).where('legal_entity_id', '=', L).where('state', 'in', ['approved', 'batched']).where('due_date', '<=', to).execute();
    const covered = new Set<string>();
    /* F-9m (audit AU-E2): a request paid in part is forecast at what is left */
    for (const p of pr) { for (const x of json<string[]>(p.invoice_ids, [])) covered.add(x); events.push({ date: day(p.due_date), kind: 'payment', amount: f(new Decimal(p.amount).minus(p.paid_amount ?? 0).neg()), ref: `PR-${p.number}`, party: p.party_code, bank: null, view: 'payments', id: fromBin(p.id) }); }
    /* open invoices */
    const inv = await r.db.selectFrom('fin_invoices').select(['id', 'kind', 'number', 'party_code', 'due_date', 'payable']).where('legal_entity_id', '=', L).where('state', '=', 'issued').where('credit', '=', false).where('due_date', '<=', to).execute();
    if (inv.length) {
      const al = await r.db.selectFrom('fin_allocations').select(['invoice_id', (eb) => eb.fn.sum<string>('amount').as('a')]).where('invoice_id', 'in', inv.map((i: Row) => i.id)).groupBy('invoice_id').execute();
      const paid = new Map(al.map((a: Row) => [fromBin(a.invoice_id), new Decimal(a.a ?? 0)]));
      for (const i of inv) {
        const id = fromBin(i.id);
        const open = new Decimal(i.payable).minus(paid.get(id) ?? 0);
        if (open.lte(0) || (i.kind === 'purchase' && covered.has(id))) continue;
        events.push({ date: day(i.due_date), kind: i.kind === 'sales' ? 'invoice-in' : 'invoice-out', amount: f(i.kind === 'sales' ? open : open.neg()), ref: `${i.kind === 'sales' ? 'S' : 'P'}-${i.number ?? '?'}`, party: i.party_code, bank: null, view: 'invoices', id });
      }
    }
    /* card receipts awaiting settlement: in the next day, at the terminal's bank */
    const pos = await r.db.selectFrom('fin_treasury_txns as x').innerJoin('fin_pos_terminals as p', 'p.id', 'x.pos_terminal_id').select(['x.id', 'x.date', 'x.amount', 'x.reference', 'p.code', 'p.treasury_id']).where('x.legal_entity_id', '=', L).where('x.pos_settlement_id', 'is', null).execute();
    for (const x of pos) events.push({ date: plusDays(day(x.date), 1), kind: 'card', amount: f(x.amount), ref: x.reference ?? x.code, party: null, bank: code.get(fromBin(x.treasury_id)) ?? null, view: 'pos', id: fromBin(x.id) });
    events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.kind.localeCompare(b.kind)));
    /* for the calendar: guarantees expiring by then (no money) */
    const gs = await r.db.selectFrom('fin_guarantees').select(['id', 'direction', 'number', 'expires_on', 'current_amount']).where('legal_entity_id', '=', L).where('state', '=', 'active').where('expires_on', 'is not', null).where('expires_on', '<=', to).execute();
    const notes = gs.map((g: Row) => ({ date: day(g.expires_on), kind: 'guarantee' as const, direction: g.direction as 'given' | 'received', ref: g.number as string, amount: f(g.current_amount), view: 'guarantees', id: fromBin(g.id) }));
    return { today: t, to, calendar: book.calendar, currency: book.currency, decimals: dec, opening, accounts, events, notes };
  }
}
