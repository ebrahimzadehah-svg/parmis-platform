/* F-9d (TR-22, TR-25): loans borrowed (bank loans and facilities) and lent (staff loans, sales in instalments). A loan
   has its schedule of instalments (rules: @pax/domain instalments.ts); the money paid out or received at the start is
   one system voucher (or none, for a loan already in the books); each instalment, paid or collected in order, is one
   voucher with its principal, its interest (the schedule's, or the bank's own figure) and any late penalty; an early
   settlement pays all the principal left at once. The list shows what is left, the next due date, what is overdue and
   the current portion (principal due within twelve months). Rights at the legal entity: the treasury right records;
   reading needs any finance right. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { currentPortion, instalmentLines, loanAccounts, loanOpenLines, loanSchedule, postable, scheduleIssue, type LoanDirection, type LoanKind, type LoanMethod, type PostTo, localDay } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
/* the day where the company is (ledger audit A-07b) */
const today = (country: string) => localDay(country);
const bad = (path: string, message: string, text = 'Not valid') => new ProblemException(400, 'validation', text, {}, [{ path, message }]);

export interface LoanInput {
  direction: LoanDirection; kind: LoanKind; number: string; lender?: string | null; partyCode?: string | null; treasuryId: string;
  principal: string; ratePct: string; method: LoanMethod; count: number; everyMonths: number; startOn: string; firstDue: string;
  principalAccount?: string | null; interestAccount?: string | null; penaltyAccount?: string | null; disbursed: boolean; description?: string | null;
}
export interface InstalmentPayInput { date: string; interest?: string | null; penalty?: string | null; treasuryId?: string | null; expectedVersion: number }

@Injectable()
export class LoanService {
  constructor(@Inject(FinanceService) private readonly fin: FinanceService, @Inject(AuditService) private readonly audit: AuditService) {}

  private async may(ctx: RequestContext, le: string, write: boolean) {
    const r = await this.fin.rights(ctx, le);
    if (write && !r.treasury) throw new ProblemException(403, 'permission-denied', 'Recording loans needs the treasury right');
    if (!write && !r.view && !r.treasury) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    return { ...r, book: await this.fin.bookOf(r.db, le) };
  }
  private async money(db: Kysely<any>, le: string, id: string) {
    const t = await db.selectFrom('fin_treasury_accounts').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(id)).executeTakeFirst();
    if (!t || !t.active || t.kind === 'petty') throw bad('treasuryId', 'unknown', 'An active bank or cash box of this company');
    return t;
  }
  private amountOk(a: string | null | undefined, decimals: number) { if (a === null || a === undefined || a === '') return true; try { const d = new Decimal(a); return d.gte(0) && d.decimalPlaces() <= decimals; } catch { return false; } }
  /* the posting of the principal: under the party (staff, customer) or, for a bank loan, under the bank */
  private loanTo(l: Row, bankCode: string): PostTo { return { account: l.principal_account, details: [l.party_code || bankCode] }; }

  async create(ctx: RequestContext, le: string, b: LoanInput): Promise<{ id: string; voucherId: string | null }> {
    const r = await this.may(ctx, le, true);
    const dec = r.book.decimals;
    const issue = scheduleIssue({ principal: b.principal, ratePct: b.ratePct, count: b.count, everyMonths: b.everyMonths, firstDue: b.firstDue, method: b.method, decimals: dec, calendar: r.book.calendar });
    if (issue) throw bad(issue === 'principal' ? 'principal' : issue === 'rate' ? 'ratePct' : issue === 'count' ? 'count' : issue === 'every' ? 'everyMonths' : 'firstDue', issue);
    if (b.firstDue <= b.startOn) throw bad('firstDue', 'date', 'The first instalment is after the start');
    const bank = await this.money(r.db, le, b.treasuryId);
    const d = loanAccounts(b.direction, b.kind, r.book.standard);
    const acc = { principal: b.principalAccount?.trim() || d.principal, interest: b.interestAccount?.trim() || d.interest, penalty: b.penaltyAccount?.trim() || d.penalty };
    for (const [k, c] of Object.entries(acc)) {
      if (!c) throw bad(`${k}Account`, 'required', 'The account of the loan');
      const a = await r.db.selectFrom('fin_accounts').select('active').where('legal_entity_id', '=', toBin(le)).where('code', '=', c).executeTakeFirst();
      if (!a?.active || !postable(c, r.book.standard)) throw bad(`${k}Account`, 'unknown', 'An active ledger account of the last level');
    }
    const party = b.partyCode?.trim() || null;
    if (party && !(await r.db.selectFrom('fin_details').select('id').where('legal_entity_id', '=', toBin(le)).where('code', '=', party).where('active', '=', true).executeTakeFirst())) throw bad('partyCode', 'unknown', 'A detail account of this company');
    if (b.direction === 'lent' && !party) throw bad('partyCode', 'required', 'Who the loan is lent to');
    const number = b.number.trim();
    if (await r.db.selectFrom('fin_loans').select('id').where('legal_entity_id', '=', toBin(le)).where('direction', '=', b.direction).where('number', '=', number).executeTakeFirst()) throw new ProblemException(409, 'duplicate', 'This loan is already recorded', {}, [{ path: 'number', message: 'taken' }]);
    const principal = new Decimal(b.principal).toFixed(dec);
    const schedule = loanSchedule({ principal, ratePct: b.ratePct, count: b.count, everyMonths: b.everyMonths, firstDue: b.firstDue, method: b.method, decimals: dec, calendar: r.book.calendar });
    const id = uuidv7();
    const description = b.description?.trim() || `${b.direction === 'borrowed' ? '⇠' : '⇢'} ${number}`;
    return r.db.transaction().execute(async (trx) => {
      const row = { principal_account: acc.principal, party_code: party };
      const vid = b.disbursed ? await this.fin.systemVoucher(trx, ctx, le, r.me, { date: b.startOn, description, reference: number, lines: loanOpenLines(b.direction, principal, this.loanTo(row, bank.code), { account: bank.ledger_account, details: [bank.code] }, description), sourceType: 'loan', sourceKey: `${id}:0` }) : null;
      await trx.insertInto('fin_loans').values({ id: toBin(id), legal_entity_id: toBin(le), direction: b.direction, kind: b.kind, number, lender: b.lender?.trim() || null, party_code: party, treasury_id: bank.id, principal, rate: b.ratePct, method: b.method, instalments: b.count, every_months: b.everyMonths,
        start_on: b.startOn, first_due: b.firstDue, principal_account: acc.principal!, interest_account: acc.interest, penalty_account: acc.penalty, disbursed: b.disbursed, state: 'active', voucher_id: vid ? toBin(vid) : null, description, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      for (const x of schedule) await trx.insertInto('fin_loan_instalments').values({ id: toBin(uuidv7()), loan_id: toBin(id), legal_entity_id: toBin(le), seq: x.seq, due_on: x.dueOn, principal: x.principal, interest: x.interest, state: 'open', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: `finance.loan.${b.direction}`, objectModule: 'finance', objectType: 'loan', objectId: id, changes: { entity: le, number, principal, rate: b.ratePct, method: b.method, count: b.count, every: b.everyMonths, firstDue: b.firstDue, voucher: vid } });
      return { id, voucherId: vid };
    });
  }

  private async loanRow(ctx: RequestContext, id: string) {
    const l = await this.fin.tenantDb(ctx).selectFrom('fin_loans').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!l) throw new ProblemException(404, 'not-found', 'Not found');
    return l;
  }

  /* F-077 (payroll): the open instalments, due by a day, of the interest-free staff loans of these people (their detail
     codes), for the payroll to deduct; and those with interest, which stay with the treasury */
  async openStaffInstalments(db: Kysely<any>, le: string, partyCodes: string[], until: string): Promise<{ id: string; loanId: string; number: string; party: string; seq: number; dueOn: string; principal: string; interest: string }[]> {
    if (!partyCodes.length) return [];
    const rows = await db.selectFrom('fin_loan_instalments as i').innerJoin('fin_loans as l', 'l.id', 'i.loan_id').select(['i.id', 'i.loan_id', 'i.seq', 'i.due_on', 'i.principal', 'i.interest', 'l.number', 'l.party_code'])
      .where('l.legal_entity_id', '=', toBin(le)).where('l.kind', '=', 'employee').where('l.direction', '=', 'lent').where('l.state', '=', 'active').where('l.party_code', 'in', partyCodes)
      .where('i.state', '=', 'open').where('i.due_on', '<=', until).orderBy('l.number').orderBy('i.seq').execute() as Row[];
    return rows.map((r) => ({ id: fromBin(r.id), loanId: fromBin(r.loan_id), number: String(r.number), party: String(r.party_code), seq: Number(r.seq), dueOn: day(r.due_on)!, principal: new Decimal(String(r.principal)).toFixed(0), interest: new Decimal(String(r.interest)).toFixed(0) }));
  }

  /* F-077: instalments the payroll deducted are paid by its voucher (no treasury voucher of their own: the payroll voucher
     already credits the staff receivable); refused when one was collected meanwhile; a loan with nothing left is settled */
  async collectByPayroll(trx: Kysely<any>, ctx: RequestContext, le: string, me: string, ids: string[], voucherId: string, date: string): Promise<void> {
    if (!ids.length) return;
    const n = await trx.updateTable('fin_loan_instalments').set({ state: 'paid', paid_on: date, paid_interest: '0', penalty: '0', voucher_id: toBin(voucherId), updated_by: toBin(me) })
      .where('id', 'in', ids.map(toBin)).where('legal_entity_id', '=', toBin(le)).where('state', '=', 'open').executeTakeFirst();
    if (Number(n.numUpdatedRows) !== ids.length) throw new ProblemException(409, 'stale-input', 'A loan instalment was collected meanwhile: calculate the payroll again');
    const loans = [...new Set((await trx.selectFrom('fin_loan_instalments').select('loan_id').where('id', 'in', ids.map(toBin)).execute() as Row[]).map((r) => fromBin(r.loan_id)))];
    for (const l of loans) {
      const left = await trx.selectFrom('fin_loan_instalments').select('id').where('loan_id', '=', toBin(l)).where('state', '=', 'open').executeTakeFirst();
      if (!left) await trx.updateTable('fin_loans').set((eb) => ({ state: 'settled', updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', toBin(l)).execute();
    }
    await this.audit.record(trx, ctx, { action: 'finance.loan.payroll-collected', objectModule: 'finance', objectType: 'voucher', objectId: voucherId, changes: { instalments: ids.length } });
  }

  /* pay (borrowed) or collect (lent) the next open instalment, or — settle — all the principal left at once */
  async pay(ctx: RequestContext, id: string, b: InstalmentPayInput, settle = false): Promise<{ voucherId: string; total: string; state: 'active' | 'settled' }> {
    const l = await this.loanRow(ctx, id);
    const le = fromBin(l.legal_entity_id);
    const r = await this.may(ctx, le, true);
    const dec = r.book.decimals;
    if (l.state !== 'active') throw new ProblemException(409, 'invalid-state', 'This loan is settled');
    if (b.expectedVersion !== Number(l.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    for (const k of ['interest', 'penalty'] as const) if (!this.amountOk(b[k], dec)) throw bad(k, 'amount', 'An amount in the book currency');
    const bank = await this.money(r.db, le, b.treasuryId ?? fromBin(l.treasury_id));
    return r.db.transaction().execute(async (trx) => {
      const open = await trx.selectFrom('fin_loan_instalments').selectAll().where('loan_id', '=', l.id).where('state', '=', 'open').orderBy('seq').forUpdate().execute();
      if (!open.length) throw new ProblemException(409, 'invalid-state', 'Nothing left to pay');
      const first = open[0]!;
      if (b.date < String(day(l.start_on))) throw bad('date', 'date', 'On or after the start of the loan');
      const take = settle ? open : [first];
      const principal = take.reduce((a: Decimal, x: Row) => a.plus(String(x.principal)), new Decimal(0)).toFixed(dec);
      /* the interest: as given (the bank's figure), else the schedule's — of this instalment; none when settling early */
      const interest = b.interest !== null && b.interest !== undefined && b.interest !== '' ? new Decimal(b.interest).toFixed(dec) : settle ? new Decimal(0).toFixed(dec) : new Decimal(first.interest).toFixed(dec);
      const penalty = new Decimal(b.penalty || 0).toFixed(dec);
      const d = `${l.number} · ${settle ? 'settle' : `#${first.seq}`}`;
      const res = instalmentLines(l.direction, { principal, interest, penalty }, { loan: this.loanTo(l, (await trx.selectFrom('fin_treasury_accounts').select('code').where('id', '=', l.treasury_id).executeTakeFirst())?.code ?? bank.code), interest: { account: l.interest_account, details: [] }, penalty: { account: l.penalty_account, details: [] }, bank: { account: bank.ledger_account, details: [bank.code] } }, d);
      if ('issue' in res) throw bad('interest', 'amount', 'A positive amount');
      const vid = await this.fin.systemVoucher(trx, ctx, le, r.me, { date: b.date, description: d, reference: l.number, lines: res.lines, sourceType: 'loan', sourceKey: `${id}:${first.seq}${settle ? 's' : ''}` });
      for (const [k, x] of take.entries()) await trx.updateTable('fin_loan_instalments').set({ state: 'paid', paid_on: b.date, paid_interest: k === 0 ? interest : '0', penalty: k === 0 ? penalty : '0', voucher_id: toBin(vid), updated_by: toBin(r.me) }).where('id', '=', x.id).execute();
      const state = take.length === open.length ? 'settled' : 'active';
      const u = await trx.updateTable('fin_loans').set((eb) => ({ state, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', l.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await this.audit.record(trx, ctx, { action: settle ? 'finance.loan.settle' : 'finance.loan.instalment', objectModule: 'finance', objectType: 'loan', objectId: id, changes: { seq: first.seq, count: take.length, principal, interest, penalty, voucher: vid, state } });
      return { voucherId: vid, total: res.total, state };
    });
  }

  async list(ctx: RequestContext, le: string, q: { direction?: LoanDirection }) {
    const r = await this.may(ctx, le, false);
    const dec = r.book.decimals;
    let s = r.db.selectFrom('fin_loans as l').innerJoin('fin_treasury_accounts as t', 't.id', 'l.treasury_id').select(['l.id', 'l.direction', 'l.kind', 'l.number', 'l.lender', 'l.party_code', 'l.treasury_id', 'l.principal', 'l.rate', 'l.method', 'l.instalments', 'l.every_months', 'l.start_on', 'l.first_due', 'l.principal_account', 'l.interest_account', 'l.penalty_account', 'l.disbursed', 'l.state', 'l.voucher_id', 'l.description', 'l.version', 't.code as bcode', 't.name as bname']).where('l.legal_entity_id', '=', toBin(le));
    if (q.direction) s = s.where('l.direction', '=', q.direction);
    const loans = await s.orderBy('l.start_on', 'desc').limit(500).execute();
    const inst = loans.length ? await r.db.selectFrom('fin_loan_instalments').selectAll().where('loan_id', 'in', loans.map((l: Row) => l.id)).orderBy('seq').execute() : [];
    const t = today(r.entity.country);
    const f = (v: unknown) => new Decimal(String(v ?? 0)).toFixed(dec);
    const items = loans.map((l: Row) => {
      const mine = inst.filter((x: Row) => fromBin(x.loan_id) === fromBin(l.id)).map((x: Row) => ({ seq: Number(x.seq), dueOn: day(x.due_on)!, principal: f(x.principal), interest: f(x.interest), total: new Decimal(x.principal).plus(x.interest).toFixed(dec), state: x.state as 'open' | 'paid' | 'waived', paidOn: day(x.paid_on), paidInterest: x.paid_interest === null ? null : f(x.paid_interest), penalty: x.penalty === null ? null : f(x.penalty), voucherId: x.voucher_id ? fromBin(x.voucher_id) : null }));
      const open = mine.filter((x) => x.state === 'open');
      const left = open.reduce((a, x) => a.plus(x.principal), new Decimal(0));
      return { id: fromBin(l.id), direction: l.direction as LoanDirection, kind: l.kind as LoanKind, number: l.number as string, lender: l.lender ?? null, partyCode: l.party_code ?? null, treasuryId: fromBin(l.treasury_id), bank: { code: l.bcode as string, name: l.bname as string },
        principal: f(l.principal), ratePct: new Decimal(l.rate).toString(), method: l.method as LoanMethod, count: Number(l.instalments), everyMonths: Number(l.every_months), startOn: day(l.start_on)!, firstDue: day(l.first_due)!,
        accounts: { principal: l.principal_account as string, interest: l.interest_account as string, penalty: l.penalty_account as string }, disbursed: !!l.disbursed, state: l.state as 'active' | 'settled', voucherId: l.voucher_id ? fromBin(l.voucher_id) : null, description: l.description ?? null, version: Number(l.version),
        left: left.toFixed(dec), next: open[0] ?? null, overdue: open.filter((x) => x.dueOn < t).length, dueSoon: open.filter((x) => x.dueOn <= new Date(Date.parse(`${t}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)).length,
        currentPortion: new Decimal(currentPortion(open, t)).toFixed(dec), instalments: mine };
    });
    return { items, can: { write: r.treasury }, today: t, totals: { borrowed: items.filter((x) => x.direction === 'borrowed').reduce((a, x) => a.plus(x.left), new Decimal(0)).toFixed(dec), lent: items.filter((x) => x.direction === 'lent').reduce((a, x) => a.plus(x.left), new Decimal(0)).toFixed(dec) } };
  }
}
