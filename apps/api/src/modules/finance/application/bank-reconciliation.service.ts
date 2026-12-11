/* Bank reconciliation, step F-2b (ADR-065). A bank's statement (CSV) is previewed, then imported: a line already kept
   (same key) is skipped, so importing a file again changes nothing. Statement lines are matched one to one with the
   posted lines of the bank's ledger account and detail (automatically after each import and on request; by hand with
   the same amount). The reconciliation at a date shows the book balance, what is open on each side and the bank
   balance it implies against the statement's. Nothing is booked silently: an open bank line is booked as a treasury
   receipt or payment, and matches once its voucher is posted. Right: finance.treasury.write. Rules: @pax/domain.
   F-9i (TR-15): many statement lines with many book lines as one group of the same total; a statement line the books do
   not have (a fee, interest) booked from here as a draft voucher, once, that matches when posted; the reconciliation
   statement grouped (deposits in transit, cheques not yet paid, credits and debits of the bank not in the books). */
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { autoMatch, groupMatchIssue, postable, readStatement, reconcile, reconciliationGroups, statementBookingLines, type StatementMapping } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const day = (v: unknown) => String(v).slice(0, 10);
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const dec = (v: unknown) => new Decimal(v === null || v === undefined ? 0 : String(v));

export interface StatementSummary { lines: number; newLines: number; duplicates: number; rejected: number; from: string | null; to: string | null; matched: number }

@Injectable()
export class BankReconciliationService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async bank(ctx: RequestContext, le: string, treasuryId: string, write: boolean) {
    const r = await this.finance.rights(ctx, le);
    if (write && !r.treasury) throw new ProblemException(403, 'permission-denied', 'Reconciling a bank needs the treasury right');
    if (!write && !(r.view || r.treasury)) throw new ProblemException(403, 'permission-denied', 'Not on the books of this company');
    const book = await this.finance.bookOf(r.db, le);
    const t = await r.db.selectFrom('fin_treasury_accounts').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(treasuryId)).executeTakeFirst();
    if (!t || t.kind !== 'bank') throw new ProblemException(400, 'validation', 'A bank of this company', {}, [{ path: 'treasuryId', message: 'unknown' }]);
    return { r, book, t };
  }

  private read(text: string, m: StatementMapping, decimals: number) {
    const res = readStatement(text, m);
    const bad = res.lines.filter((l) => new Decimal(l.amount).decimalPlaces() > decimals);
    if (bad.length) for (const b of bad) res.rejects.push({ line: b.line, raw: `${b.date} ${b.amount}`, reason: 'amount' });
    const lines = res.lines.filter((l) => new Decimal(l.amount).decimalPlaces() <= decimals);
    if (!lines.length) throw new ProblemException(422, 'no-line', 'No line of this file could be read with this mapping', {}, res.rejects.slice(0, 20).map((x) => ({ path: `line ${x.line}`, message: x.reason })));
    if (lines.length > 20000) throw new ProblemException(413, 'too-many-lines', 'At most 20000 lines per file');
    return { lines: lines.map((l) => ({ ...l, hash: createHash('sha256').update(l.key).digest('hex') })), rejects: res.rejects.sort((a, b) => a.line - b.line) };
  }

  async preview(ctx: RequestContext, le: string, treasuryId: string, text: string, m: StatementMapping) {
    const { r, book, t } = await this.bank(ctx, le, treasuryId, true);
    const { lines, rejects } = this.read(text, m, book.decimals);
    const kept = new Set((await r.db.selectFrom('fin_statement_lines').select('key_hash').where('treasury_id', '=', t.id).where('key_hash', 'in', lines.map((l) => l.hash)).execute()).map((x: Row) => x.key_hash as string));
    const dates = lines.map((l) => l.date).sort();
    return { summary: { lines: lines.length, newLines: lines.filter((l) => !kept.has(l.hash)).length, duplicates: lines.filter((l) => kept.has(l.hash)).length, rejected: rejects.length, from: dates[0] ?? null, to: dates.at(-1) ?? null, matched: 0 } as StatementSummary, sample: lines.slice(0, 200).map((l) => ({ line: l.line, date: l.date, amount: l.amount, description: l.description, reference: l.reference, duplicate: kept.has(l.hash) })), rejects: rejects.slice(0, 200) };
  }

  async import(ctx: RequestContext, le: string, treasuryId: string, fileName: string, text: string, m: StatementMapping): Promise<{ id: string; summary: StatementSummary }> {
    const { r, book, t } = await this.bank(ctx, le, treasuryId, true);
    const { lines, rejects } = this.read(text, m, book.decimals);
    const id = uuidv7();
    const summary = await r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      await this.lockBank(trx, t);
      const kept = new Set((await trx.selectFrom('fin_statement_lines').select('key_hash').where('treasury_id', '=', t.id).where('key_hash', 'in', lines.map((l) => l.hash)).execute()).map((x: Row) => x.key_hash as string));
      const fresh = lines.filter((l) => !kept.has(l.hash));
      for (let i = 0; i < fresh.length; i += 500) {
        await trx.insertInto('fin_statement_lines').values(fresh.slice(i, i + 500).map((l) => ({ id: toBin(uuidv7()), legal_entity_id: toBin(le), treasury_id: t.id, import_id: toBin(id), line: l.line, date: l.date, amount: l.amount, description: l.description, reference: l.reference, key_hash: l.hash, created_by: toBin(r.me), updated_by: toBin(r.me) }))).execute();
      }
      const matched = await this.runAuto(trx, le, t, r.me);
      const dates = lines.map((l) => l.date).sort();
      const s: StatementSummary = { lines: lines.length, newLines: fresh.length, duplicates: lines.length - fresh.length, rejected: rejects.length, from: dates[0] ?? null, to: dates.at(-1) ?? null, matched };
      await trx.insertInto('fin_statement_imports').values({ id: toBin(id), legal_entity_id: toBin(le), treasury_id: t.id, file_name: fileName.slice(0, 200), mapping: JSON.stringify(m), summary: JSON.stringify(s), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.bank.statement-imported', objectModule: 'finance', objectType: 'bank-statement', objectId: id, changes: { entity: le, bank: t.code, fileName, ...s } });
      return s;
    });
    return { id, summary };
  }

  /* the open lines of each side of a bank, up to a date (both sides) */
  /* F-9m (audit AU-I1): at a past date a line counts as matched only if what it is matched with is dated on or before
     that day (a cheque of May paid on the June statement is still outstanding at 31 May), and a group only if all its
     lines are */
  private async sides(db: Kysely<any>, le: string, t: Row, at: string | null) {
    const all = await this.sidesAll(db, le, t);
    if (!at) return all;
    const dates = new Map<string, string>([...all.statement.map((x) => [`s:${x.id}`, x.date] as const), ...all.book.map((x) => [`b:${x.id}`, x.date] as const)]);
    const groupEnd = new Map<string, string>();
    for (const x of [...all.statement, ...all.book]) if (x.matchedTo?.startsWith('group:') && (groupEnd.get(x.matchedTo) ?? '') < x.date) groupEnd.set(x.matchedTo, x.date);
    const valid = (m: string | null, other: 's' | 'b') => !m ? null : m.startsWith('group:') ? ((groupEnd.get(m) ?? '9999') <= at ? m : null) : ((dates.get(`${other}:${m}`) ?? '9999') <= at ? m : null);
    return {
      statement: all.statement.filter((x) => x.date <= at).map((x) => ({ ...x, matchedTo: valid(x.matchedTo, 'b') })),
      book: all.book.filter((x) => x.date <= at).map((x) => ({ ...x, matchedTo: valid(x.matchedTo, 's') })),
    };
  }
  private async sidesAll(db: Kysely<any>, le: string, t: Row) {
    const at: string | null = null;
    let st = db.selectFrom('fin_statement_lines as s').leftJoin('fin_bank_matches as m', 'm.statement_line_id', 's.id').select(['s.id', 's.date', 's.amount', 's.description', 's.reference', 's.booked_voucher_id', 'm.voucher_line_id as matchedTo', 'm.method']).where('s.treasury_id', '=', t.id);
    if (at) st = st.where('s.date', '<=', at);
    let bk = db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id').leftJoin('fin_bank_matches as m', 'm.voucher_line_id', 'l.id')
      .select(['l.id', 'v.date', 'l.debit', 'l.credit', 'l.description', 'v.reference', 'v.number', 'v.description as vdesc', 'v.id as voucherId', 'm.statement_line_id as matchedTo'])
      .where('l.legal_entity_id', '=', toBin(le)).where('v.state', '=', 'posted').where('l.account', '=', t.ledger_account).where('l.d1', '=', t.code);
    if (at) bk = bk.where('v.date', '<=', at);
    /* the lines matched in a group (F-9i) count as matched, to "group:<id>" */
    const gl = await db.selectFrom('fin_bank_group_lines as g').innerJoin('fin_bank_match_groups as m', 'm.id', 'g.group_id').select(['g.side', 'g.line_id', 'g.group_id']).where('m.treasury_id', '=', t.id).execute() as Row[];
    const inGroup = new Map(gl.map((g) => [`${g.side}:${fromBin(g.line_id)}`, `group:${fromBin(g.group_id)}`]));
    const statement = (await st.orderBy('s.date').execute()).map((x: Row) => ({ id: fromBin(x.id), date: day(x.date), amount: dec(x.amount).toString(), description: x.description ?? null, reference: x.reference ?? null, matchedTo: x.matchedTo ? fromBin(x.matchedTo) : null as string | null, method: x.method ?? null, bookedVoucherId: x.booked_voucher_id ? fromBin(x.booked_voucher_id) : null }));
    const book = (await bk.orderBy('v.date').execute()).map((x: Row) => ({ id: fromBin(x.id), date: day(x.date), amount: dec(x.debit).minus(dec(x.credit)).toString(), description: x.description ?? x.vdesc ?? null, reference: x.reference ?? null, number: x.number === null ? null : Number(x.number), voucherId: fromBin(x.voucherId), matchedTo: x.matchedTo ? fromBin(x.matchedTo) : null as string | null }));
    for (const x of statement) if (!x.matchedTo) { const g = inGroup.get(`statement:${x.id}`); if (g) x.matchedTo = g; }
    for (const x of book) if (!x.matchedTo) { const g = inGroup.get(`book:${x.id}`); if (g) x.matchedTo = g; }
    return { statement, book };
  }

  /* F-9m (audit AU-I2): every writer of the matches of a bank (by hand, in groups, automatically, on import) takes
     this lock first and reads the open lines under it, so a line is never matched twice */
  private lockBank(trx: Kysely<any>, t: Row) { return trx.selectFrom('fin_treasury_accounts').select('id').where('id', '=', t.id).forUpdate().executeTakeFirst(); }

  private async runAuto(trx: Kysely<any>, le: string, t: Row, me: string): Promise<number> {
    await this.lockBank(trx, t);
    const { statement, book } = await this.sides(trx, le, t, null);
    const pairs = autoMatch(statement.filter((s) => !s.matchedTo), book.filter((b) => !b.matchedTo));
    for (const p of pairs) await trx.insertInto('fin_bank_matches').values({ id: toBin(uuidv7()), treasury_id: t.id, statement_line_id: toBin(p.statementId), voucher_line_id: toBin(p.bookId), method: 'auto', created_by: toBin(me), updated_by: toBin(me) }).execute();
    return pairs.length;
  }

  async autoMatchNow(ctx: RequestContext, le: string, treasuryId: string): Promise<{ matched: number }> {
    const { r, t } = await this.bank(ctx, le, treasuryId, true);
    const matched = await r.db.transaction().execute((trx) => this.runAuto(trx, le, t, r.me));
    return { matched };
  }

  /* by hand: one statement line with one book line of the same bank and amount, both open */
  async match(ctx: RequestContext, le: string, treasuryId: string, statementLineId: string, voucherLineId: string): Promise<void> {
    const { r, t } = await this.bank(ctx, le, treasuryId, true);
    await r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      await this.lockBank(trx, t);
      const { statement, book } = await this.sides(trx, le, t, null);
      const s = statement.find((x) => x.id === statementLineId); const b = book.find((x) => x.id === voucherLineId);
      if (!s || !b) throw new ProblemException(404, 'not-found', 'Not a line of this bank');
      if (s.matchedTo || b.matchedTo) throw new ProblemException(409, 'invalid-state', 'One of these lines is already matched');
      if (!new Decimal(s.amount).eq(b.amount)) throw new ProblemException(409, 'amounts-differ', 'The two amounts differ');
      await trx.insertInto('fin_bank_matches').values({ id: toBin(uuidv7()), treasury_id: t.id, statement_line_id: toBin(s.id), voucher_line_id: toBin(b.id), method: 'manual', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.bank.matched', objectModule: 'finance', objectType: 'bank-match', objectId: s.id, changes: { bank: t.code, statement: s, book: { id: b.id, voucher: b.number } } });
    });
  }
  async unmatch(ctx: RequestContext, le: string, treasuryId: string, statementLineId: string): Promise<void> {
    const { r, t } = await this.bank(ctx, le, treasuryId, true);
    await r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      await this.lockBank(trx, t);
      const m = await trx.selectFrom('fin_bank_matches').selectAll().where('treasury_id', '=', t.id).where('statement_line_id', '=', toBin(statementLineId)).executeTakeFirst();
      if (!m) throw new ProblemException(404, 'not-found', 'This line is not matched');
      await trx.deleteFrom('fin_bank_matches').where('id', '=', m.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.bank.unmatched', objectModule: 'finance', objectType: 'bank-match', objectId: statementLineId, changes: { bank: t.code, method: m.method } });
    });
  }

  /* the reconciliation of a bank at a date */
  async reconciliation(ctx: RequestContext, le: string, treasuryId: string, at: string, statementBalance: string | null) {
    const { r, book: bookInfo, t } = await this.bank(ctx, le, treasuryId, false);
    const { statement, book } = await this.sides(r.db, le, t, at);
    const bookBalance = book.reduce((a, x) => a.plus(x.amount), new Decimal(0));
    const openBook = book.filter((x) => !x.matchedTo); const openStatement = statement.filter((x) => !x.matchedTo);
    const rec = reconcile(bookBalance.toString(), openBook, openStatement, statementBalance);
    const imports = await r.db.selectFrom('fin_statement_imports').select(['id', 'file_name', 'summary', 'created_at']).where('treasury_id', '=', t.id).orderBy('created_at', 'desc').limit(20).execute();
    const fx = (v: string) => new Decimal(v).toFixed(bookInfo.decimals);
    return {
      bank: { id: fromBin(t.id), code: t.code, name: t.name }, at, decimals: bookInfo.decimals,
      bookBalance: fx(bookBalance.toString()), implied: fx(rec.implied), statementBalance, difference: rec.difference === null ? null : fx(rec.difference),
      matched: statement.filter((x) => x.matchedTo).length, openBook, openStatement,
      matchedLines: statement.filter((x) => x.matchedTo && !x.matchedTo.startsWith('group:')).slice(-200).map((s) => ({ ...s, book: book.find((b) => b.id === s.matchedTo) ?? null })),
      /* F-9i: the groups, each with its lines of both sides; the reconciliation statement */
      groups: [...new Set(statement.map((x) => x.matchedTo).filter((m): m is string => !!m?.startsWith('group:')))].slice(-100).map((g) => ({ id: g.slice(6), statement: statement.filter((x) => x.matchedTo === g), book: book.filter((x) => x.matchedTo === g) })),
      statementGroups: (({ inTransit, outstanding, bankIn, bankOut }) => ({ inTransit: { ...inTransit, total: fx(inTransit.total) }, outstanding: { ...outstanding, total: fx(outstanding.total) }, bankIn: { ...bankIn, total: fx(bankIn.total) }, bankOut: { ...bankOut, total: fx(bankOut.total) } }))(reconciliationGroups(openBook, openStatement)),
      imports: imports.map((i: Row) => ({ id: fromBin(i.id), fileName: i.file_name, at: String(i.created_at), summary: json<StatementSummary>(i.summary) })),
      can: { write: r.treasury },
    };
  }

  /* ---------------------------------------------------------------- F-9i (TR-15) */
  /* many statement lines with many book lines of this bank, all open, the same total, as one group */
  async matchGroup(ctx: RequestContext, le: string, treasuryId: string, b: { statementLineIds: string[]; voucherLineIds: string[]; note?: string | null }): Promise<{ id: string }> {
    const { r, t } = await this.bank(ctx, le, treasuryId, true);
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      /* the bank's lines are read inside the transaction, under a lock on the bank, so two groups cannot take one line */
      await this.lockBank(trx, t);
      const { statement, book } = await this.sides(trx, le, t, null);
      const sIds = [...new Set(b.statementLineIds)]; const bIds = [...new Set(b.voucherLineIds)];
      const ss = sIds.map((id) => statement.find((x) => x.id === id)); const bs = bIds.map((id) => book.find((x) => x.id === id));
      if (ss.some((x) => !x) || bs.some((x) => !x)) throw new ProblemException(404, 'not-found', 'Not a line of this bank');
      if ([...ss, ...bs].some((x) => x!.matchedTo)) throw new ProblemException(409, 'invalid-state', 'One of these lines is already matched');
      const issue = groupMatchIssue(ss.map((x) => x!.amount), bs.map((x) => x!.amount));
      if (issue) throw new ProblemException(409, issue === 'sides' ? 'invalid-state' : 'amounts-differ', issue === 'sides' ? 'At least one line of each side' : 'The two totals differ');
      const id = uuidv7();
      const total = ss.reduce((a, x) => a.plus(x!.amount), new Decimal(0)).toString();
      await trx.insertInto('fin_bank_match_groups').values({ id: toBin(id), treasury_id: t.id, total, note: b.note?.trim() || null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await trx.insertInto('fin_bank_group_lines').values([...sIds.map((l) => ({ side: 'statement', l })), ...bIds.map((l) => ({ side: 'book', l }))].map((x) => ({ id: toBin(uuidv7()), group_id: toBin(id), side: x.side, line_id: toBin(x.l), created_by: toBin(r.me), updated_by: toBin(r.me) }))).execute();
      await this.audit.record(trx, ctx, { action: 'finance.bank.group-matched', objectModule: 'finance', objectType: 'bank-match', objectId: id, changes: { bank: t.code, statement: sIds, book: bIds, total } });
      return { id };
    });
  }
  async unmatchGroup(ctx: RequestContext, le: string, treasuryId: string, groupId: string): Promise<void> {
    const { r, t } = await this.bank(ctx, le, treasuryId, true);
    const g = await r.db.selectFrom('fin_bank_match_groups').select('id').where('treasury_id', '=', t.id).where('id', '=', toBin(groupId)).executeTakeFirst();
    if (!g) throw new ProblemException(404, 'not-found', 'Not a group of this bank');
    await r.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('fin_bank_group_lines').where('group_id', '=', g.id).execute();
      await trx.deleteFrom('fin_bank_match_groups').where('id', '=', g.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.bank.group-unmatched', objectModule: 'finance', objectType: 'bank-match', objectId: groupId, changes: { bank: t.code } });
    });
  }

  /* a statement line the books do not have (a fee, interest): a draft voucher on the bank and the account given, once;
     it matches the line once it is posted (automatic matching: same amount and date) */
  async bookLine(ctx: RequestContext, le: string, treasuryId: string, statementLineId: string, b: { account: string; details?: (string | null)[]; description?: string | null }): Promise<{ voucherId: string }> {
    const { r, book, t } = await this.bank(ctx, le, treasuryId, true);
    const acc = await r.db.selectFrom('fin_accounts').select(['active']).where('legal_entity_id', '=', toBin(le)).where('code', '=', b.account).executeTakeFirst();
    if (!acc?.active || !postable(b.account, book.standard)) throw new ProblemException(400, 'validation', 'An active account of the last level', {}, [{ path: 'account', message: 'unknown' }]);
    /* F-9m (audit AU-I4): a bank line is booked to an expense, income or transfer account, never to a bank or cash
       account (that is a transfer between banks) nor to a customer's or supplier's account (that is a receipt or a
       payment, which settles invoices) */
    const isBank = await r.db.selectFrom('fin_treasury_accounts').select('id').where('legal_entity_id', '=', toBin(le)).where('ledger_account', '=', b.account).executeTakeFirst();
    const isParty = await r.db.selectFrom('fin_invoices').select('id').where('legal_entity_id', '=', toBin(le)).where('party_account', '=', b.account).executeTakeFirst();
    if (isBank || isParty) throw new ProblemException(400, 'validation', isBank ? 'Use a transfer between banks for this line' : 'Use a receipt or a payment for this line: it settles the party\'s invoices', {}, [{ path: 'account', message: isBank ? 'bank-account' : 'party-account' }]);
    return r.db.transaction().execute(async (trx) => {
      const s = await trx.selectFrom('fin_statement_lines as s').leftJoin('fin_bank_matches as m', 'm.statement_line_id', 's.id').select(['s.id', 's.date', 's.amount', 's.description', 's.reference', 's.booked_voucher_id', 'm.id as mid']).where('s.treasury_id', '=', t.id).where('s.id', '=', toBin(statementLineId)).forUpdate().executeTakeFirst() as Row | undefined;
      if (!s) throw new ProblemException(404, 'not-found', 'Not a line of this bank');
      const inGroup = await trx.selectFrom('fin_bank_group_lines').select('id').where('side', '=', 'statement').where('line_id', '=', s.id).executeTakeFirst();
      if (s.mid || inGroup) throw new ProblemException(409, 'invalid-state', 'This line is matched already');
      if (s.booked_voucher_id) {
        const v = await trx.selectFrom('fin_vouchers').select('state').where('id', '=', s.booked_voucher_id).executeTakeFirst();
        if (v && v.state !== 'void') throw new ProblemException(409, 'bank-line-booked', 'This line is booked already: post its voucher, then match');
      }
      const text = (b.description?.trim() || s.description || s.reference || t.code).slice(0, 500);
      const lines = statementBookingLines(dec(s.amount).toString(), { account: t.ledger_account, details: [t.code] }, { account: b.account, details: b.details ?? [] }, text);
      if (!lines) throw new ProblemException(400, 'validation', 'A line with an amount', {}, [{ path: 'amount', message: 'zero' }]);
      const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: day(s.date), description: text, reference: s.reference ?? null, lines, sourceType: 'bank-statement-line', sourceKey: fromBin(s.id) });
      await trx.updateTable('fin_statement_lines').set({ booked_voucher_id: toBin(vid), updated_by: toBin(r.me) }).where('id', '=', s.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.bank.line-booked', objectModule: 'finance', objectType: 'bank-statement-line', objectId: statementLineId, changes: { bank: t.code, account: b.account, amount: dec(s.amount).toString(), voucher: vid } });
      return { voucherId: vid };
    });
  }
}
