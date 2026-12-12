/* Parties, invoices, taxes and deductions, settlement and aging, step F-3a (ADR-066; FINANCE_DESIGN.md). A party is a
   record on a "party" detail; its bank change waits for a second person. Tax and deduction codes start from a draft for
   the company's standard. A sales or purchase invoice is a draft until issued: issuing numbers it gap-free in its series
   and fiscal year and makes one system voucher (a draft for accounting to check and post); an issued invoice never
   changes, a credit note corrects it. Treasury receipts and payments are allocated to invoices; the open amounts give
   the aging. Nothing is sent to any outside system. Rights: finance.invoice.write (drafts, parties, allocations),
   finance.invoice.issue (issue, credit notes, codes, approve a bank change). Rules: @pax/domain invoicing.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { chequeSettles, type ChequeState, DISCOUNT_DEFAULTS, discountIssue, discountLines, DEFAULT_TAX_CODES, aging, allocationIssue, invoiceTotals, invoiceVoucherLines, postable, type InvoiceKind, type InvoiceLineIn, type InvoiceTotals, type TaxCode } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const IBAN = /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/;

export interface PartyInput { code: string; name: string; role: 'customer' | 'supplier' | 'both'; nationalId?: string | null; economicCode?: string | null; siret?: string | null; vatNo?: string | null; iban?: string | null; paymentDays?: number; active?: boolean }
export interface InvoiceInput { kind: InvoiceKind; partyCode: string; partyAccount: string; date: string; dueDate?: string | null; reference?: string | null; description?: string | null; lines: InvoiceLineIn[]; deductions: string[] }

@Injectable()
export class InvoiceService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async rights(ctx: RequestContext, le: string, need: 'read' | 'write' | 'issue') {
    const r = await this.finance.rights(ctx, le);
    const write = await this.finance.can(ctx, le, 'finance.invoice.write');
    const issue = await this.finance.can(ctx, le, 'finance.invoice.issue');
    if (need === 'write' && !write) throw denied('Writing invoices needs its right');
    if (need === 'issue' && !issue) throw denied('Issuing invoices needs its right');
    const book = await this.finance.bookOf(r.db, le);
    return { ...r, book, invWrite: write, invIssue: issue };
  }

  /* ---------------------------------------------------------------- codes */
  async codes(ctx: RequestContext, le: string): Promise<{ items: (TaxCode & { name: string; active: boolean; draft: boolean; version: number })[]; can: { manage: boolean } }> {
    const r = await this.rights(ctx, le, 'read');
    let rows = await r.db.selectFrom('fin_tax_codes').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    if (!rows.length) {
      /* the draft starting codes of the book's standard, written once */
      await r.db.transaction().execute(async (trx) => {
        for (const c of DEFAULT_TAX_CODES[r.book.standard]) await trx.insertInto('fin_tax_codes').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), code: c.code, name: c.name, kind: c.kind, rate: c.rate, sales_account: c.salesAccount, purchase_account: c.purchaseAccount, base: c.base, active: c.active ?? true, draft: true, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      });
      rows = await r.db.selectFrom('fin_tax_codes').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    }
    return { can: { manage: r.invIssue }, items: rows.map((c: Row) => ({ code: c.code, name: c.name, kind: c.kind, rate: new Decimal(c.rate).toString(), salesAccount: c.sales_account, purchaseAccount: c.purchase_account, base: c.base, active: !!c.active, draft: !!c.draft, version: Number(c.version) })) };
  }
  async saveCode(ctx: RequestContext, le: string, b: TaxCode & { name: string; active: boolean }): Promise<void> {
    const r = await this.rights(ctx, le, 'issue');
    const rate = new Decimal(b.rate);
    if (rate.lt(0) || rate.gt(100)) throw new ProblemException(400, 'validation', 'A rate between 0 and 100', {}, [{ path: 'rate', message: 'range' }]);
    for (const [k, code] of [['salesAccount', b.salesAccount], ['purchaseAccount', b.purchaseAccount]] as const) {
      const a = await r.db.selectFrom('fin_accounts').select('active').where('legal_entity_id', '=', toBin(le)).where('code', '=', code).executeTakeFirst();
      if (!a?.active || !postable(code, r.book.standard)) throw new ProblemException(400, 'validation', 'An active ledger account of the last level', {}, [{ path: k, message: 'unknown' }]);
    }
    const cur = await r.db.selectFrom('fin_tax_codes').selectAll().where('legal_entity_id', '=', toBin(le)).where('code', '=', b.code).executeTakeFirst();
    await r.db.transaction().execute(async (trx) => {
      const v = { name: b.name, kind: b.kind, rate: rate.toString(), sales_account: b.salesAccount, purchase_account: b.purchaseAccount, base: b.base, active: b.active, draft: false };
      if (cur) await trx.updateTable('fin_tax_codes').set((eb) => ({ ...v, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('fin_tax_codes').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), code: b.code, ...v, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.tax-code.saved', objectModule: 'finance', objectType: 'tax-code', objectId: le, changes: { code: b.code, before: cur ? { rate: String(cur.rate), sales: cur.sales_account, purchase: cur.purchase_account } : null, after: v } });
    });
  }
  private async codeList(db: Kysely<any>, le: string): Promise<TaxCode[]> {
    const rows = await db.selectFrom('fin_tax_codes').selectAll().where('legal_entity_id', '=', toBin(le)).where('active', '=', true).execute();
    return rows.map((c: Row) => ({ code: c.code, kind: c.kind, rate: new Decimal(c.rate).toString(), salesAccount: c.sales_account, purchaseAccount: c.purchase_account, base: c.base }));
  }

  /* ---------------------------------------------------------------- parties */
  async parties(ctx: RequestContext, le: string) {
    const r = await this.rights(ctx, le, 'read');
    const rows = await r.db.selectFrom('fin_parties').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    return { can: { write: r.invWrite, approve: r.invIssue }, me: r.me, items: rows.map((p: Row) => ({ code: p.code, name: p.name, role: p.role, nationalId: p.national_id ?? null, economicCode: p.economic_code ?? null, siret: p.siret ?? null, vatNo: p.vat_no ?? null, iban: p.iban ?? null, pendingIban: p.pending_iban ?? null, pendingBy: p.pending_by ? fromBin(p.pending_by) : null, paymentDays: Number(p.payment_days), active: !!p.active, version: Number(p.version) })) };
  }
  async saveParty(ctx: RequestContext, le: string, b: PartyInput): Promise<{ pendingBankChange: boolean }> {
    const r = await this.rights(ctx, le, 'write');
    const iban = b.iban ? b.iban.replace(/\s+/g, '').toUpperCase() : null;
    if (iban && !IBAN.test(iban)) throw new ProblemException(400, 'validation', 'An IBAN (country, check digits, account)', {}, [{ path: 'iban', message: 'format' }]);
    const cur = await r.db.selectFrom('fin_parties').selectAll().where('legal_entity_id', '=', toBin(le)).where('code', '=', b.code).executeTakeFirst();
    /* D-80: a new or changed bank account of an existing party waits for a second person; a new party starts with its own */
    const bankChange = !!cur && (cur.iban ?? null) !== iban;
    await r.db.transaction().execute(async (trx) => {
      await this.finance.saveDetailIn(trx, le, r.me, b.code, b.name, 'party', b.nationalId ?? null);
      const v = { name: b.name, role: b.role, national_id: b.nationalId ?? null, economic_code: b.economicCode ?? null, siret: b.siret ?? null, vat_no: b.vatNo ?? null, payment_days: b.paymentDays ?? 30, active: b.active ?? true };
      if (cur) await trx.updateTable('fin_parties').set((eb) => ({ ...v, ...(bankChange ? { pending_iban: iban ?? '', pending_by: toBin(r.me), pending_at: now() } : {}), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('fin_parties').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), code: b.code, ...v, iban, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: cur ? 'finance.party.changed' : 'finance.party.added', objectModule: 'finance', objectType: 'party', objectId: le, changes: { code: b.code, name: b.name, bankChange: bankChange ? { from: cur?.iban ?? null, to: iban, pending: true } : null } });
    });
    return { pendingBankChange: bankChange };
  }
  /* the second person approves (or refuses) a party's bank change; never the one who asked for it */
  async decideBank(ctx: RequestContext, le: string, code: string, approve: boolean): Promise<void> {
    const r = await this.rights(ctx, le, 'issue');
    const p = await r.db.selectFrom('fin_parties').selectAll().where('legal_entity_id', '=', toBin(le)).where('code', '=', code).executeTakeFirst();
    if (!p || p.pending_iban === null || p.pending_iban === undefined) throw new ProblemException(409, 'invalid-state', 'No bank change waits for this party');
    if (p.pending_by && fromBin(p.pending_by) === r.me) throw denied('Someone other than the person who changed it approves a bank change');
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_parties').set((eb) => ({ ...(approve ? { iban: p.pending_iban || null } : {}), pending_iban: null, pending_by: null, pending_at: null, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
      await this.audit.record(trx, ctx, { action: approve ? 'finance.party.bank-approved' : 'finance.party.bank-refused', objectModule: 'finance', objectType: 'party', objectId: le, changes: { code, from: p.iban ?? null, to: p.pending_iban || null } });
    });
  }

  /* ---------------------------------------------------------------- invoices */
  private async check(db: Kysely<any>, le: string, b: InvoiceInput, decimals: number): Promise<{ totals: InvoiceTotals; party: Row }> {
    const party = await db.selectFrom('fin_parties').selectAll().where('legal_entity_id', '=', toBin(le)).where('code', '=', b.partyCode).executeTakeFirst();
    if (!party?.active) throw new ProblemException(400, 'validation', 'An active party', {}, [{ path: 'partyCode', message: 'unknown' }]);
    if (b.kind === 'sales' && party.role === 'supplier') throw new ProblemException(400, 'validation', 'A customer', {}, [{ path: 'partyCode', message: 'role' }]);
    if (b.kind === 'purchase' && party.role === 'customer') throw new ProblemException(400, 'validation', 'A supplier', {}, [{ path: 'partyCode', message: 'role' }]);
    const { totals, issues } = invoiceTotals(b.lines, b.deductions, await this.codeList(db, le), decimals);
    if (issues.length) throw new ProblemException(400, 'invoice-invalid', 'Some lines are not valid', {}, issues.map((i) => ({ path: i.path, message: i.issue })));
    return { totals, party };
  }
  async create(ctx: RequestContext, le: string, b: InvoiceInput): Promise<{ id: string }> {
    const r = await this.rights(ctx, le, 'write');
    const { totals, party } = await this.check(r.db, le, b, r.book.decimals);
    const id = uuidv7();
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_invoices').values({ id: toBin(id), legal_entity_id: toBin(le), kind: b.kind, credit: false, state: 'draft', party_code: b.partyCode, party_account: b.partyAccount, date: b.date, due_date: b.dueDate ?? addDays(b.date, Number(party.payment_days)), reference: b.reference ?? null, description: b.description ?? null, lines: JSON.stringify(b.lines), deductions: JSON.stringify(b.deductions), totals: JSON.stringify(totals), payable: totals.payable, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.invoice.drafted', objectModule: 'finance', objectType: 'invoice', objectId: id, changes: { kind: b.kind, party: b.partyCode, payable: totals.payable } });
    });
    return { id };
  }
  async update(ctx: RequestContext, id: string, b: InvoiceInput & { expectedVersion: number }): Promise<void> {
    const { inv, le } = await this.row(ctx, id);
    const r = await this.rights(ctx, le, 'write');
    if (inv.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'An issued invoice never changes: issue a credit note');
    if (inv.credit) throw new ProblemException(409, 'invalid-state', 'A credit note is issued from its invoice');
    const { totals, party } = await this.check(r.db, le, { ...b, kind: inv.kind }, r.book.decimals);
    await r.db.transaction().execute(async (trx) => {
      const u = await trx.updateTable('fin_invoices').set((eb) => ({ party_code: b.partyCode, party_account: b.partyAccount, date: b.date, due_date: b.dueDate ?? addDays(b.date, Number(party.payment_days)), reference: b.reference ?? null, description: b.description ?? null, lines: JSON.stringify(b.lines), deductions: JSON.stringify(b.deductions), totals: JSON.stringify(totals), payable: totals.payable, updated_by: toBin(r.me), version: eb('version', '+', 1) }))
        .where('id', '=', inv.id).where('version', '=', b.expectedVersion).where('state', '=', 'draft').executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    });
  }
  private async row(ctx: RequestContext, id: string) {
    const inv = await this.finance.tenantDb(ctx).selectFrom('fin_invoices').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!inv) throw new ProblemException(404, 'not-found', 'Not found');
    return { inv, le: fromBin(inv.legal_entity_id) };
  }

  /* issue: number in its series and fiscal year, one system voucher; permanent */
  async issue(ctx: RequestContext, id: string, expectedVersion: number): Promise<{ number: number; voucherId: string }> {
    const { inv, le } = await this.row(ctx, id);
    const r = await this.rights(ctx, le, 'issue');
    if (inv.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'This invoice is already issued');
    if (Number(inv.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    return r.db.transaction().execute(async (trx) => this.issueIn(trx, ctx, r.me, le, inv));
  }
  private async issueIn(trx: Kysely<any>, ctx: RequestContext, me: string, le: string, inv: Row): Promise<{ number: number; voucherId: string }> {
    const date = day(inv.date)!;
    const fy = await trx.selectFrom('fin_fiscal_years').select(['id']).where('legal_entity_id', '=', toBin(le)).where('starts_on', '<=', date).where('ends_on', '>=', date).executeTakeFirst();
    if (!fy) throw new ProblemException(400, 'no-fiscal-year', 'No fiscal year covers this date', {}, [{ path: 'date', message: 'year' }]);
    const series = `${inv.kind}${inv.credit ? '-credit' : ''}`;
    let s = await trx.selectFrom('fin_invoice_series').select(['id', 'last_number']).where('legal_entity_id', '=', toBin(le)).where('fiscal_year_id', '=', fy.id).where('series', '=', series).forUpdate().executeTakeFirst();
    if (!s) { await trx.insertInto('fin_invoice_series').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), fiscal_year_id: fy.id, series, last_number: 0, created_by: toBin(me), updated_by: toBin(me) }).execute(); s = await trx.selectFrom('fin_invoice_series').select(['id', 'last_number']).where('legal_entity_id', '=', toBin(le)).where('fiscal_year_id', '=', fy.id).where('series', '=', series).forUpdate().executeTakeFirst(); }
    const number = Number(s!.last_number) + 1;
    await trx.updateTable('fin_invoice_series').set({ last_number: number }).where('id', '=', s!.id).execute();
    const lines = json<InvoiceLineIn[]>(inv.lines, []); const totals = json<InvoiceTotals>(inv.totals, null as never);
    const codes = await this.codeList(trx, le);
    const label = `${inv.kind === 'sales' ? 'S' : 'P'}${inv.credit ? 'C' : ''}-${number}`;
    const vlines = invoiceVoucherLines(inv.kind, !!inv.credit, { account: inv.party_account, details: [inv.party_code] }, lines, totals, codes, inv.description ?? label);
    const voucherId = await this.finance.systemVoucher(trx, ctx, le, me, { date, description: `${label} · ${inv.description ?? inv.party_code}`.slice(0, 1000), reference: inv.reference ?? label, lines: vlines, sourceType: inv.credit ? 'credit-note' : 'invoice', sourceKey: fromBin(inv.id) });
    await trx.updateTable('fin_invoices').set((eb) => ({ state: 'issued', number, fiscal_year_id: fy.id, voucher_id: toBin(voucherId), issued_by: toBin(me), issued_at: now(), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', inv.id).execute();
    await this.audit.record(trx, ctx, { action: inv.credit ? 'finance.credit-note.issued' : 'finance.invoice.issued', objectModule: 'finance', objectType: 'invoice', objectId: fromBin(inv.id), changes: { label, payable: String(inv.payable), voucher: voucherId } });
    return { number, voucherId };
  }

  /* a credit note of an issued invoice: some or all of its lines (quantities at most the invoice's), issued at once */
  async creditNote(ctx: RequestContext, id: string, b: { date: string; lines: { index: number; quantity: string }[]; reason: string }): Promise<{ id: string; number: number; voucherId: string }> {
    const { inv, le } = await this.row(ctx, id);
    const r = await this.rights(ctx, le, 'issue');
    if (inv.state !== 'issued' || inv.credit) throw new ProblemException(409, 'invalid-state', 'A credit note corrects an issued invoice');
    const src = json<InvoiceLineIn[]>(inv.lines, []);
    const credited = await r.db.selectFrom('fin_invoices').select(['lines']).where('credit_of', '=', inv.id).execute();
    const already = src.map((_, i) => credited.reduce((a, c: Row) => a.plus(json<InvoiceLineIn[]>(c.lines, []).find((l) => (l as InvoiceLineIn & { from?: number }).from === i)?.quantity ?? 0), new Decimal(0)));
    const lines: (InvoiceLineIn & { from: number })[] = [];
    for (const l of b.lines) {
      const s = src[l.index];
      if (!s || new Decimal(l.quantity).lte(0) || new Decimal(l.quantity).plus(already[l.index]!).gt(s.quantity)) throw new ProblemException(400, 'validation', 'At most the quantity of the invoice not yet credited', {}, [{ path: `lines.${l.index}`, message: 'quantity' }]);
      lines.push({ ...s, quantity: l.quantity, from: l.index });
    }
    const { totals, issues } = invoiceTotals(lines, json<string[]>(inv.deductions, []), await this.codeList(r.db, le), r.book.decimals);
    if (issues.length) throw new ProblemException(400, 'invoice-invalid', 'Some lines are not valid', {}, issues.map((i) => ({ path: i.path, message: i.issue })));
    const cid = uuidv7();
    const res = await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_invoices').values({ id: toBin(cid), legal_entity_id: toBin(le), kind: inv.kind, credit: true, credit_of: inv.id, state: 'draft', party_code: inv.party_code, party_account: inv.party_account, date: b.date, due_date: b.date, reference: inv.number ? `${inv.kind === 'sales' ? 'S' : 'P'}-${inv.number}` : null, description: b.reason.slice(0, 500), lines: JSON.stringify(lines), deductions: JSON.stringify(json<string[]>(inv.deductions, [])), totals: JSON.stringify(totals), payable: totals.payable, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      const row = await trx.selectFrom('fin_invoices').selectAll().where('id', '=', toBin(cid)).executeTakeFirst();
      return this.issueIn(trx, ctx, r.me, le, row!);
    });
    return { id: cid, ...res };
  }

  /* the open amount of each invoice: its payable less allocations; a credit note is open against its party */
  private async openOf(db: Kysely<any>, le: string): Promise<Map<string, Decimal>> {
    const al = await db.selectFrom('fin_allocations').select(['invoice_id', (eb) => eb.fn.sum<string>('amount').as('a')]).where('legal_entity_id', '=', toBin(le)).groupBy('invoice_id').execute();
    return new Map(al.map((x: Row) => [fromBin(x.invoice_id), new Decimal(x.a ?? 0)]));
  }
  async list(ctx: RequestContext, le: string, q: { kind?: InvoiceKind; state?: string; party?: string }) {
    const r = await this.rights(ctx, le, 'read');
    let s = r.db.selectFrom('fin_invoices as i').leftJoin('fin_parties as p', (j) => j.onRef('p.code', '=', 'i.party_code').onRef('p.legal_entity_id', '=', 'i.legal_entity_id')).leftJoin('fin_vouchers as v', 'v.id', 'i.voucher_id')
      .select(['i.id', 'i.kind', 'i.credit', 'i.number', 'i.state', 'i.party_code', 'p.name as party_name', 'i.date', 'i.due_date', 'i.reference', 'i.description', 'i.payable', 'i.totals', 'i.version', 'i.voucher_id', 'v.state as vstate', 'i.credit_of']).where('i.legal_entity_id', '=', toBin(le));
    if (q.kind) s = s.where('i.kind', '=', q.kind);
    if (q.state) s = s.where('i.state', '=', q.state);
    if (q.party) s = s.where('i.party_code', '=', q.party);
    const rows = await s.orderBy('i.date', 'desc').limit(500).execute();
    const alloc = await this.openOf(r.db, le);
    return {
      can: { write: r.invWrite, issue: r.invIssue },
      items: rows.map((i: Row) => {
        const paid = alloc.get(fromBin(i.id)) ?? new Decimal(0);
        const payable = new Decimal(i.payable);
        return { id: fromBin(i.id), kind: i.kind, credit: !!i.credit, creditOf: i.credit_of ? fromBin(i.credit_of) : null, number: i.number === null ? null : Number(i.number), state: i.state, partyCode: i.party_code, partyName: i.party_name ?? null, date: day(i.date), dueDate: day(i.due_date), reference: i.reference ?? null, description: i.description ?? null, payable: payable.toFixed(r.book.decimals), open: i.state === 'issued' && !i.credit ? payable.minus(paid).toFixed(r.book.decimals) : null, totals: json<InvoiceTotals>(i.totals, null as never), version: Number(i.version), voucher: i.voucher_id ? { id: fromBin(i.voucher_id), state: i.vstate } : null };
      }),
    };
  }
  async get(ctx: RequestContext, id: string) {
    const { inv, le } = await this.row(ctx, id);
    const r = await this.rights(ctx, le, 'read');
    const alloc = await r.db.selectFrom('fin_allocations').select(['txn_id', 'amount', 'created_at']).where('invoice_id', '=', inv.id).execute();
    const discounts = await r.db.selectFrom('fin_invoice_discounts').selectAll().where('invoice_id', '=', inv.id).orderBy('date').execute();
    const credits = await r.db.selectFrom('fin_invoices').select(['id', 'number', 'payable', 'date']).where('credit_of', '=', inv.id).execute();
    return {
      id, legalEntityId: le, kind: inv.kind, credit: !!inv.credit, number: inv.number === null ? null : Number(inv.number), state: inv.state, partyCode: inv.party_code, partyAccount: inv.party_account, date: day(inv.date), dueDate: day(inv.due_date), reference: inv.reference ?? null, description: inv.description ?? null,
      lines: json<InvoiceLineIn[]>(inv.lines, []), deductions: json<string[]>(inv.deductions, []), totals: json<InvoiceTotals>(inv.totals, null as never), version: Number(inv.version), voucherId: inv.voucher_id ? fromBin(inv.voucher_id) : null,
      allocations: alloc.map((a: Row) => ({ txnId: fromBin(a.txn_id), amount: new Decimal(a.amount).toFixed(r.book.decimals) })),
      /* F-9j: the cash discounts on it, and the default discount account of the book */
      discounts: discounts.map((d: Row) => ({ id: fromBin(d.id), date: day(d.date), amount: new Decimal(d.amount).toFixed(r.book.decimals), account: d.account as string, voucherId: fromBin(d.voucher_id), note: d.note ?? null })),
      discountAccount: DISCOUNT_DEFAULTS[r.book.standard][inv.kind === 'sales' ? 'granted' : 'received'],
      open: new Decimal(inv.payable).minus(alloc.reduce((t: Decimal, a: Row) => t.plus(a.amount), new Decimal(0))).toFixed(r.book.decimals), creditNotes: credits.map((c: Row) => ({ id: fromBin(c.id), number: Number(c.number), payable: new Decimal(c.payable).toFixed(r.book.decimals), date: day(c.date) })),
      can: { edit: inv.state === 'draft' && !inv.credit && r.invWrite, issue: inv.state === 'draft' && r.invIssue, credit: inv.state === 'issued' && !inv.credit && r.invIssue },
    };
  }

  /* allocate a receipt (to sales invoices) or a payment (to purchase invoices) of the same party */
  async allocate(ctx: RequestContext, le: string, txnId: string, parts: { invoiceId: string; amount: string }[]): Promise<void> {
    const r = await this.rights(ctx, le, 'write');
    const txn0 = await r.db.selectFrom('fin_treasury_txns').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(txnId)).executeTakeFirst();
    /* F-9n (audit AU-E1): a cheque settles invoices too (received: sales, issued: purchase), while it stands */
    const chq0 = txn0 ? null : await r.db.selectFrom('fin_cheques').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(txnId)).executeTakeFirst();
    if ((!txn0 && !chq0) || txn0?.kind === 'transfer') throw new ProblemException(400, 'validation', 'A receipt, a payment or a cheque', {}, [{ path: 'txnId', message: 'unknown' }]);
    if (chq0 && !r.treasury) throw new ProblemException(403, 'permission-denied', 'Settling invoices with a cheque needs the treasury right');
    await r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      /* F-9l (AU-07): the payment and its invoices are locked, then what is open is read */
      const txn = (txn0
        ? await trx.selectFrom('fin_treasury_txns').selectAll().where('id', '=', txn0.id).forUpdate().executeTakeFirst()
        : await trx.selectFrom('fin_cheques').select(['id', 'amount', 'state', 'direction', 'party_details as counter_details']).where('id', '=', chq0!.id).forUpdate().executeTakeFirst()) as Row;
      if (chq0) {
        if (!chequeSettles(txn.state as ChequeState)) throw new ProblemException(409, 'invalid-state', 'A bounced, returned, cancelled or replaced cheque settles nothing');
        txn.kind = txn.direction === 'received' ? 'receipt' : 'payment';
      }
      await this.finance.lockInvoices(trx, parts.map((p) => p.invoiceId));
      const party = json<(string | null)[]>(txn.counter_details, [])[0];
      const already = (await trx.selectFrom('fin_allocations').select((eb) => eb.fn.sum<string>('amount').as('a')).where('txn_id', '=', txn.id).executeTakeFirst())?.a ?? '0';
      const open = await this.openOf(trx, le);
      const items: { inv: Row; open: string; amount: string }[] = [];
      for (const p of parts) {
        const inv = await trx.selectFrom('fin_invoices').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(p.invoiceId)).executeTakeFirst();
        if (!inv || inv.state !== 'issued' || inv.credit) throw new ProblemException(400, 'validation', 'An issued invoice', {}, [{ path: 'invoiceId', message: p.invoiceId }]);
        if ((txn.kind === 'receipt') !== (inv.kind === 'sales') || inv.party_code !== party) throw new ProblemException(400, 'validation', 'An invoice of the same party and side (receipt: sales; payment: purchase)', {}, [{ path: 'invoiceId', message: 'party' }]);
        items.push({ inv, open: new Decimal(inv.payable).minus(open.get(fromBin(inv.id)) ?? 0).toString(), amount: p.amount });
      }
      const issue = allocationIssue(String(txn.amount), String(already), items);
      if (issue) throw new ProblemException(409, issue === 'over-payment' ? 'over-allocation' : issue === 'over-invoice' ? 'over-invoice' : 'validation', issue === 'over-payment' ? 'More than the payment' : issue === 'over-invoice' ? 'More than the open amount of an invoice' : 'A positive amount in the book currency');
      for (const it of items) await trx.insertInto('fin_allocations').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), txn_id: txn.id, invoice_id: it.inv.id, amount: new Decimal(it.amount).toFixed(r.book.decimals), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.allocation', objectModule: 'finance', objectType: chq0 ? 'cheque' : 'treasury-txn', objectId: txnId, changes: { parts } });
    });
  }

  /* receivables (sales) or payables (purchase) by party and by days past due, at a date */
  async aging(ctx: RequestContext, le: string, kind: InvoiceKind, at: string) {
    const r = await this.rights(ctx, le, 'read');
    const rows = await r.db.selectFrom('fin_invoices').select(['id', 'party_code', 'due_date', 'payable', 'credit', 'date']).where('legal_entity_id', '=', toBin(le)).where('kind', '=', kind).where('state', '=', 'issued').where('date', '<=', at).execute();
    const alloc = await this.openOf(r.db, le);
    const items = rows.map((i: Row) => ({ party: i.party_code as string, dueDate: day(i.due_date)!, open: (i.credit ? new Decimal(i.payable).neg() : new Decimal(i.payable).minus(alloc.get(fromBin(i.id)) ?? 0)).toString() }));
    const names = new Map((await r.db.selectFrom('fin_parties').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).execute()).map((p: Row) => [p.code as string, p.name as string]));
    const a = aging(items, at);
    return { kind, at, ...a, parties: a.parties.map((p) => ({ ...p, name: names.get(p.party) ?? null })) };
  }

  /* F-9j (TR-07): a cash discount granted (sales) or received (purchase) for prompt payment: part of the open amount
     settled by a voucher on the discount account, recorded like an allocation; never more than is open */
  async discount(ctx: RequestContext, id: string, b: { date: string; amount: string; account?: string | null; note?: string | null; expectedVersion: number }): Promise<{ id: string; voucherId: string }> {
    const { inv, le } = await this.row(ctx, id);
    const r = await this.rights(ctx, le, 'issue');
    if (inv.state !== 'issued' || inv.credit) throw new ProblemException(409, 'invalid-state', 'An issued invoice');
    if (Number(inv.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const account = b.account?.trim() || DISCOUNT_DEFAULTS[r.book.standard][inv.kind === 'sales' ? 'granted' : 'received'];
    const acc = await r.db.selectFrom('fin_accounts').select(['active']).where('legal_entity_id', '=', toBin(le)).where('code', '=', account).executeTakeFirst();
    if (!acc?.active || !postable(account, r.book.standard)) throw new ProblemException(400, 'validation', 'An active account of the last level', {}, [{ path: 'account', message: 'unknown' }]);
    if (b.date < day(inv.date)!) throw new ProblemException(400, 'validation', 'On or after the invoice', {}, [{ path: 'date', message: 'date' }]);
    const did = uuidv7();
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      /* the invoice is locked while its open amount is read, so two discounts cannot both take the same open amount */
      await this.finance.lockInvoices(trx, [inv.id]);
      const locked = await trx.selectFrom('fin_invoices').select(['version']).where('id', '=', inv.id).executeTakeFirst();
      if (Number(locked?.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      const paid = (await trx.selectFrom('fin_allocations').select((eb) => eb.fn.sum<string>('amount').as('a')).where('invoice_id', '=', inv.id).executeTakeFirst())?.a ?? '0';
      const open = new Decimal(inv.payable).minus(paid).toFixed(r.book.decimals);
      const issue = discountIssue(b.amount, open, r.book.decimals);
      if (issue) throw new ProblemException(issue === 'open' ? 409 : 400, issue === 'open' ? 'over-invoice' : 'validation', issue === 'open' ? 'More than the open amount of the invoice' : 'A positive amount in the book currency', {}, [{ path: 'amount', message: issue }]);
      const amount = new Decimal(b.amount).toFixed(r.book.decimals);
      const text = `${inv.kind === 'sales' ? (r.book.standard === 'ir' ? 'تخفیف نقدی فروش' : 'Escompte accordé') : (r.book.standard === 'ir' ? 'تخفیف نقدی خرید' : 'Escompte obtenu')} · ${inv.number ?? ''}`;
      const lines = discountLines(inv.kind, amount, { account: inv.party_account, details: [inv.party_code] }, account, (b.note?.trim() || text).slice(0, 500));
      const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: b.date, description: text, reference: inv.number === null ? null : String(inv.number), lines, sourceType: 'invoice-discount', sourceKey: did });
      await trx.insertInto('fin_invoice_discounts').values({ id: toBin(did), legal_entity_id: toBin(le), invoice_id: inv.id, date: b.date, amount, account, voucher_id: toBin(vid), note: b.note?.trim() || null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await trx.insertInto('fin_allocations').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), txn_id: toBin(did), invoice_id: inv.id, amount, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await trx.updateTable('fin_invoices').set((eb) => ({ version: eb('version', '+', 1), updated_by: toBin(r.me) })).where('id', '=', inv.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.invoice.discount', objectModule: 'finance', objectType: 'invoice', objectId: id, changes: { date: b.date, amount, account, voucher: vid } });
      return { id: did, voucherId: vid };
    });
  }

  /* F-9l (AU-10): a discount given by mistake is cancelled: its voucher voided while a draft, or reversed once posted,
     and its share of the invoice open again, in one transaction */
  async cancelDiscount(ctx: RequestContext, id: string, discountId: string, b: { date: string; reason: string }): Promise<{ voucherId: string | null }> {
    const { inv, le } = await this.row(ctx, id);
    const r = await this.rights(ctx, le, 'issue');
    if (!b.reason?.trim()) throw new ProblemException(400, 'validation', 'The reason', {}, [{ path: 'reason', message: 'required' }]);
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      await this.finance.lockInvoices(trx, [inv.id]);
      const d = await trx.selectFrom('fin_invoice_discounts').selectAll().where('id', '=', toBin(discountId)).where('invoice_id', '=', inv.id).forUpdate().executeTakeFirst() as Row | undefined;
      if (!d) throw new ProblemException(404, 'not-found', 'Not a discount of this invoice');
      const v = await trx.selectFrom('fin_vouchers').select(['id', 'state']).where('id', '=', d.voucher_id).executeTakeFirst() as Row | undefined;
      let rid: string | null = null;
      if (v && v.state === 'posted') {
        const lines = await trx.selectFrom('fin_voucher_lines').selectAll().where('voucher_id', '=', v.id).orderBy('seq').execute() as Row[];
        rid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: b.date, description: `${b.reason.trim()}`.slice(0, 500), reference: inv.number === null ? null : String(inv.number), sourceType: 'invoice-discount-cancel', sourceKey: discountId,
          lines: lines.map((l) => ({ account: l.account as string, details: [l.d1 ?? null, l.d2 ?? null, l.d3 ?? null, l.d4 ?? null], debit: new Decimal(String(l.credit)).toString(), credit: new Decimal(String(l.debit)).toString(), description: b.reason.trim().slice(0, 500) })) });
      } else if (v && v.state !== 'void') {
        await trx.updateTable('fin_vouchers').set({ state: 'void', updated_by: toBin(r.me) }).where('id', '=', v.id).execute();
      }
      await trx.deleteFrom('fin_allocations').where('txn_id', '=', d.id).execute();
      await trx.deleteFrom('fin_invoice_discounts').where('id', '=', d.id).execute();
      await trx.updateTable('fin_invoices').set((eb) => ({ version: eb('version', '+', 1), updated_by: toBin(r.me) })).where('id', '=', inv.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.invoice.discount-cancelled', objectModule: 'finance', objectType: 'invoice', objectId: id, changes: { discount: discountId, amount: String(d.amount), voucher: fromBin(d.voucher_id), reversal: rid, reason: b.reason.trim() } });
      return { voucherId: rid };
    });
  }
}
