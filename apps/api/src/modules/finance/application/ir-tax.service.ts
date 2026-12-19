/* Iranian tax and statutory, step F-12 (ADR-098; docs/research/rnd/F-12-iran-tax.md). Only for an Iranian legal entity
   with Iranian books (ADR-079), and only once the company switches F-12 on: until then invoices are as they were.
   - Rates: the library's dated rules (legal.ir.tax) and the company's own dated rows; the rate of the invoice date.
   - E-invoice records: issuing a sales invoice checks the buyer and lines first (refused with the reasons when not
     right) and makes its record in the e-document gateway (ADR-088) with its unique tax number; a credit note makes the
     correction, cancellation or return record of the chain, or withdraws an original never in the system; an invoice of
     another module (a contract certificate, R-6) gets its record with the issues to fix before export.
   - Manual export (the only adapter; the direct ones stay off: ADR-088) and the import of the system's receipts.
   - The purchase inbox imported from the tax system, paired with the books, decided with a reason; the input credit.
   - The quarterly VAT return and the article-169 transactions file: drafts from the records, adjusted with a reason,
     made final by someone who did not adjust (ADR-077), with a frozen snapshot; reopened with a reason.
   - The statutory journal in pages, the seal tracking code of each year, the electronic books export with its
     fingerprint; the year-end tax provision and legal reserve as proposed vouchers; the tax calendar.
   Rights: finance.tax.view (read), .prepare (export, receipts, inbox import, adjust a draft, books export),
   .decide (inbox decisions), .finalize (finalize, reopen, settings, the company's rates). PAX sends nothing to any
   outside system and gives no tax advice: every legal figure shows its source and whether it is a draft. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  BUYER_TYPES, IR_TTMS_FORM, IR_VAT_FORM, MOADIAN_MAPPING, VAT_ADJUSTABLE, creditOf, deadlineState, daysAfter, edocLines, edocTotals, followUpOf, idDigits, invoiceTotals, itemIdValid,
  journalPages, kindOf, legalIdValid, legalReserve, matchInbox, moadianRows, previousQuarter, preIssueCheck, quarterByKey, quarterDeadlines, quarterOf, rateAt, ruleAt, rulePeriods,
  statutoryApplies, taxProvision, ttmsClassify, vatReturn, ebookRows, exportStale, localDay,
  type BuyerType, type CompanyType, type EdocContent, type EdocSubject, type InvoiceLineIn, type InvoiceTotals, type TaxRule, type RatePeriod, type TaxCode, type TtmsItem,
} from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { EdocService, fingerprintOf, type EdocIssue, type EdocView, type ReceiptRow } from '../../edoc/public-api';
import { GlobalLibraryService } from '../../platform/public-api';
import { FinanceService } from './finance.service';
import { TaxReturnService } from './tax-return.service';

type Row = Record<string, any>;
type Adjustment = { value: string; reason: string; by: string; at: string };
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const label = (i: Row) => `${i.kind === 'sales' ? 'S' : 'P'}${i.credit ? 'C' : ''}-${i.number ?? 'draft'}`;
export const LEGAL_ITEM = 'legal.ir.tax';
/* the tax code whose library rate is the standard VAT rate (the Iranian starting code, ADR-066) */
const VAT_CODE = 'VAT';
const COMPANY_TYPES = ['private-joint-stock', 'public-joint-stock', 'limited', 'other'] as const;

export interface TaxSettings { enabled: boolean; companyType: CompanyType | null; defaultItemId: string | null; sellerLegalId: string | null; economicCode: string | null; memoryId: string | null; version: number }

@Injectable()
export class IrTaxService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(EdocService) private readonly edoc: EdocService,
    @Inject(GlobalLibraryService) private readonly library: GlobalLibraryService,
    @Inject(TaxReturnService) private readonly returns: TaxReturnService,
  ) {}

  /* ---------------------------------------------------------------- access */
  private async access(ctx: RequestContext, le: string, need: 'view' | 'prepare' | 'decide' | 'finalize') {
    const r = await this.finance.rights(ctx, le);
    const book = await this.finance.bookOf(r.db, le);
    if (!statutoryApplies(r.entity.country, book.standard, 'ir-tax-return')) throw new ProblemException(409, 'not-applicable', 'Iranian tax applies only to an Iranian legal entity with Iranian books');
    const [view, prepare, decide, finalize] = await Promise.all(['finance.tax.view', 'finance.tax.prepare', 'finance.tax.decide', 'finance.tax.finalize'].map((p) => this.finance.can(ctx, le, p)));
    const can = { view: !!(view || prepare || decide || finalize || r.view), prepare: !!prepare, decide: !!decide, finalize: !!finalize };
    if (!can[need]) throw denied(`Iranian tax: ${need}`);
    return { ...r, book, can };
  }
  /* the library's dated rules (an environment without the item has none: every figure then says "no rule") */
  /* the library's dated rules (item legal.ir.tax of the legal-rules category, shared with payroll's pack), as the pure
     rules read them; an environment without the item has none: every figure then says "no rule" */
  async rules(): Promise<{ rules: TaxRule[]; version: number | null; validity: string | null }> {
    const p = await this.library.legalPack(LEGAL_ITEM).catch(() => null);
    if (!p) return { rules: [], version: null, validity: null };
    type PackRow = { key: string; lr: string | null; value?: string; unit: string; validFrom: string; validTo: string | null; period?: string | null; status: 'source-read' | 'draft'; confidence: 'high' | 'medium' | 'low'; source: { document: string; via: string; url?: string | null }; note?: { fa: string; en: string; fr: string } | null };
    const rows = ((p.payload as { rules?: PackRow[] } | null)?.rules ?? []).filter((r) => r.value !== undefined);
    return { rules: rows.map((r): TaxRule => ({ id: r.lr ?? r.key, key: r.key, value: r.value!, unit: r.unit as TaxRule['unit'], from: r.validFrom, to: r.validTo, period: r.period ?? null, source: r.source.document, url: r.source.url ?? null, confidence: r.confidence, status: r.status, note: r.note?.fa || r.note?.en || null })), version: p.versionNo, validity: p.validity };
  }
  async settingsOf(db: Kysely<any>, le: string): Promise<TaxSettings> {
    const s = await db.selectFrom('fin_tax_settings').selectAll().where('legal_entity_id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    const e = await this.edoc.settings(db, le);
    return { enabled: !!s?.enabled, companyType: (s?.company_type ?? null) as CompanyType | null, defaultItemId: s?.default_item_id ?? null, sellerLegalId: s?.seller_legal_id ?? null, economicCode: s?.economic_code ?? null, memoryId: e.memoryId, version: Number(s?.version ?? 0) };
  }
  /* F-12 applies to this legal entity's invoices: Iranian, Iranian books, switched on */
  async enabledFor(db: Kysely<any>, le: string): Promise<boolean> {
    const s = await db.selectFrom('fin_tax_settings').select('enabled').where('legal_entity_id', '=', toBin(le)).executeTakeFirst();
    if (!s?.enabled) return false;
    const e = await db.selectFrom('core_legal_entities').select('country').where('id', '=', toBin(le)).executeTakeFirst();
    const b = await db.selectFrom('fin_books').select('standard').where('legal_entity_id', '=', toBin(le)).executeTakeFirst();
    return statutoryApplies(e?.country as string, b?.standard as 'ir', 'ir-tax-return');
  }
  async saveSettings(ctx: RequestContext, le: string, b: { enabled: boolean; companyType: CompanyType | null; defaultItemId: string | null; sellerLegalId: string | null; economicCode: string | null; memoryId: string | null; expectedVersion: number }): Promise<void> {
    const r = await this.access(ctx, le, 'finalize');
    if (b.defaultItemId && !itemIdValid(b.defaultItemId)) throw new ProblemException(400, 'validation', 'A goods or service ID of 13 digits', {}, [{ path: 'defaultItemId', message: 'item-id' }]);
    if (b.sellerLegalId && !legalIdValid(b.sellerLegalId)) throw new ProblemException(400, 'validation', 'The company\'s national ID (11 digits)', {}, [{ path: 'sellerLegalId', message: 'legal-id-checksum' }]);
    if (b.companyType && !COMPANY_TYPES.includes(b.companyType)) throw new ProblemException(400, 'validation', 'A company type', {}, [{ path: 'companyType', message: 'unknown' }]);
    const cur = await r.db.selectFrom('fin_tax_settings').selectAll().where('legal_entity_id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    if (Number(cur?.version ?? 0) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const v = { enabled: b.enabled, company_type: b.companyType, default_item_id: b.defaultItemId ? idDigits(b.defaultItemId) : null, seller_legal_id: b.sellerLegalId ? idDigits(b.sellerLegalId) : null, economic_code: b.economicCode ? idDigits(b.economicCode) : null };
    await r.db.transaction().execute(async (trx) => {
      if (cur) await trx.updateTable('fin_tax_settings').set((eb) => ({ ...v, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('fin_tax_settings').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), ...v, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.edoc.setMemoryId(trx, r.me, le, 'IR', b.memoryId);
      await this.audit.record(trx, ctx, { action: 'finance.tax.settings-saved', objectModule: 'finance', objectType: 'tax-settings', objectId: le, changes: { ...v, memoryId: b.memoryId } });
    });
  }

  /* ---------------------------------------------------------------- dated rates (T-01) */
  private async periodsOf(db: Kysely<any>, le: string, code: string, rules: TaxRule[]): Promise<RatePeriod[]> {
    const own = await db.selectFrom('fin_tax_rates').select(['rate', 'valid_from', 'reason']).where('legal_entity_id', '=', toBin(le)).where('code', '=', code).execute();
    const lib = code === VAT_CODE ? rulePeriods(rules, 'ir.vat-rate').map((x): RatePeriod => ({ rate: x.value, from: x.from, to: x.to, origin: 'library', ref: x.id })) : [];
    return [...lib, ...own.map((o: Row): RatePeriod => ({ rate: new Decimal(o.rate).toString(), from: day(o.valid_from)!, to: null, origin: 'company', ref: String(o.reason) }))];
  }
  /* the codes of an invoice with the rate of its date; a code with dated periods none of which covers the date is an
     issue (no-rate-for-date). F-12 off: the codes as they are. */
  async codesAt(db: Kysely<any>, le: string, codes: TaxCode[], date: string): Promise<{ codes: TaxCode[]; missing: string[]; refs: Record<string, string> }> {
    if (!(await this.enabledFor(db, le))) return { codes, missing: [], refs: {} };
    const { rules } = await this.rules();
    const missing: string[] = []; const refs: Record<string, string> = {};
    const out: TaxCode[] = [];
    for (const c of codes) {
      if (c.kind !== 'tax') { out.push(c); continue; }
      const periods = await this.periodsOf(db, le, c.code, rules);
      if (!periods.length) { out.push(c); continue; }
      const p = rateAt(periods, date);
      if (!p) { missing.push(c.code); out.push(c); continue; }
      refs[c.code] = `${p.origin}:${p.ref}`;
      out.push({ ...c, rate: p.rate });
    }
    return { codes: out, missing, refs };
  }
  async rates(ctx: RequestContext, le: string) {
    const r = await this.access(ctx, le, 'view');
    const lib = await this.rules();
    const own = await r.db.selectFrom('fin_tax_rates').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('code').orderBy('valid_from').execute();
    return {
      library: { version: lib.version, validity: lib.validity, rules: lib.rules },
      company: own.map((o: Row) => ({ code: o.code, rate: new Decimal(o.rate).toString(), validFrom: day(o.valid_from), reason: o.reason, by: o.updated_by ? fromBin(o.updated_by) : null })),
      can: { manage: r.can.finalize },
    };
  }
  async saveRate(ctx: RequestContext, le: string, b: { code: string; rate: string; validFrom: string; reason: string }): Promise<void> {
    const r = await this.access(ctx, le, 'finalize');
    const rate = new Decimal(b.rate);
    if (rate.lt(0) || rate.gt(100)) throw new ProblemException(400, 'validation', 'A rate between 0 and 100', {}, [{ path: 'rate', message: 'range' }]);
    const code = await r.db.selectFrom('fin_tax_codes').select(['kind']).where('legal_entity_id', '=', toBin(le)).where('code', '=', b.code).executeTakeFirst();
    if (code?.kind !== 'tax') throw new ProblemException(400, 'validation', 'A tax code of the company', {}, [{ path: 'code', message: 'unknown' }]);
    const issued = await r.db.selectFrom('fin_invoices').select('id').where('legal_entity_id', '=', toBin(le)).where('state', '=', 'issued').where('date', '>=', b.validFrom).executeTakeFirst();
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_tax_rates').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), code: b.code, rate: rate.toString(), valid_from: b.validFrom, reason: b.reason, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.tax.rate-added', objectModule: 'finance', objectType: 'tax-rate', objectId: le, changes: { ...b, issuedAfter: !!issued } });
    });
  }

  /* ---------------------------------------------------------------- the record of an invoice */
  private partyFacts(p: Row | undefined): { type: BuyerType | null; nationalId: string | null; postalCode: string | null } {
    return { type: (BUYER_TYPES as readonly string[]).includes(p?.buyer_type) ? p!.buyer_type : null, nationalId: p?.national_id ?? null, postalCode: p?.postal_code ?? null };
  }
  /* the content and the open issues of an invoice's record, from the invoice and the party as they are now */
  private async build(db: Kysely<any>, le: string, inv: Row, subject: EdocSubject, refTaxNumber: string | null, settings: TaxSettings, decimals: number, entityName: string): Promise<{ content: EdocContent; issues: EdocIssue[]; type: 1 | 2 }> {
    const party = await db.selectFrom('fin_parties').selectAll().where('legal_entity_id', '=', toBin(le)).where('code', '=', inv.party_code).executeTakeFirst() as Row | undefined;
    const lines0 = json<InvoiceLineIn[]>(inv.lines, []);
    /* a line without its goods or service ID takes the company's default (contract invoices, ADR-098) */
    const lines = lines0.map((l) => ({ ...l, taxes: l.taxes ?? [], itemId: l.itemId || settings.defaultItemId || null }));
    const totals = json<InvoiceTotals>(inv.totals, null as never);
    const codes = await db.selectFrom('fin_tax_codes').select(['code', 'kind']).where('legal_entity_id', '=', toBin(le)).execute();
    const taxCodes = new Set(codes.filter((c: Row) => c.kind === 'tax').map((c: Row) => String(c.code)));
    const vatT = (totals?.taxes ?? []).find((t) => taxCodes.has(t.code)) ?? null;
    const rate = vatT && !new Decimal(vatT.base).isZero() ? new Decimal(vatT.amount).div(vatT.base).times(100).toDecimalPlaces(2).toString() : '0';
    const pre = preIssueCheck(this.partyFacts(party), lines);
    const sign = inv.credit ? -1 : 1;
    const el = edocLines(lines, (totals?.lines ?? []).map((l) => l.net), vatT ? { code: vatT.code, rate, amount: vatT.amount } : null, decimals, sign as 1 | -1);
    const content: EdocContent = {
      schema: 'ir-einvoice@1', type: pre.type, pattern: inv.source_module === 'contracts' ? 'contracting' : 'sales', subject, issueDate: day(inv.date)!, invoiceLabel: label(inv),
      seller: { name: entityName, legalId: settings.sellerLegalId, economicCode: settings.economicCode, branch: null },
      buyer: party ? { code: party.code, name: party.name, type: this.partyFacts(party).type, nationalId: party.national_id ? idDigits(party.national_id) : null, economicCode: party.economic_code ? idDigits(party.economic_code) : null, postalCode: party.postal_code ? idDigits(party.postal_code) : null, branch: party.branch_code ?? null } : null,
      lines: el, totals: edocTotals(el, decimals), refTaxNumber,
    };
    const issues: EdocIssue[] = [...pre.issues];
    if (!settings.sellerLegalId) issues.push({ path: 'seller.legalId', issue: 'seller-id' });
    return { content, issues, type: pre.type };
  }
  /* before a sales invoice of F-12 is issued: the date's rate covers it and the record would be complete (prevention,
     not the system's refusal afterwards) */
  async beforeIssue(db: Kysely<any>, le: string, inv: Row): Promise<void> {
    if (inv.kind !== 'sales' || inv.credit || inv.source_module || !(await this.enabledFor(db, le))) return;
    const s = await this.settingsOf(db, le);
    const party = await db.selectFrom('fin_parties').selectAll().where('legal_entity_id', '=', toBin(le)).where('code', '=', inv.party_code).executeTakeFirst() as Row | undefined;
    const lines = json<InvoiceLineIn[]>(inv.lines, []).map((l) => ({ ...l, itemId: l.itemId || s.defaultItemId || null }));
    const pre = preIssueCheck(this.partyFacts(party), lines);
    if (pre.issues.length) throw new ProblemException(400, 'tax-invalid', 'The invoice is not complete for the tax system', {}, pre.issues.map((i) => ({ path: i.path, message: i.issue })));
  }
  private async entityName(db: Kysely<any>, le: string) { return String((await db.selectFrom('core_legal_entities').select('name').where('id', '=', toBin(le)).executeTakeFirst())?.name ?? ''); }
  /* after an invoice is issued (in its transaction): its record, or for a credit note the record of the chain */
  async afterIssue(trx: Kysely<any>, ctx: RequestContext, me: string, le: string, invId: Buffer, credit?: { originalId: Buffer; subject: EdocSubject | null; withdraw: boolean; reason: string }): Promise<void> {
    const inv = await trx.selectFrom('fin_invoices').selectAll().where('id', '=', invId).executeTakeFirst() as Row;
    if (inv.kind !== 'sales' || !(await this.enabledFor(trx, le))) return;
    const s = await this.settingsOf(trx, le); const book = await this.finance.bookOf(trx, le); const name = await this.entityName(trx, le);
    if (credit) {
      const orig = (await this.edoc.bySource(trx, le, 'finance', 'invoice', [fromBin(credit.originalId)])).get(fromBin(credit.originalId));
      if (!orig) return;
      if (credit.withdraw) { await this.edoc.withdraw(trx, me, orig.id, credit.reason); return; }
      if (!credit.subject) return;
      const b = await this.build(trx, le, inv, credit.subject, orig.taxNumber, s, book.decimals, name);
      await this.edoc.create(trx, me, { le, country: 'IR', source: { module: 'finance', type: 'invoice', key: fromBin(inv.id) }, subject: credit.subject, refId: orig.id, type: b.type, pattern: b.content.pattern, issueDate: day(inv.date)!, content: b.content, issues: b.issues });
      return;
    }
    const b = await this.build(trx, le, inv, 'original', null, s, book.decimals, name);
    const d = await this.edoc.create(trx, me, { le, country: 'IR', source: { module: 'finance', type: 'invoice', key: fromBin(inv.id) }, subject: 'original', refId: null, type: b.type, pattern: b.content.pattern, issueDate: day(inv.date)!, content: b.content, issues: b.issues });
    await this.audit.record(trx, ctx, { action: 'finance.tax.record-made', objectModule: 'finance', objectType: 'edoc', objectId: d.id, changes: { invoice: label(inv), taxNumber: d.taxNumber, issues: d.issues.map((i) => i.issue) } });
  }
  /* what a credit note of an invoice will do to its record (checked before the credit note is made) */
  async creditPlan(db: Kysely<any>, le: string, inv: Row, full: boolean, asked: 'correction' | 'return' | null): Promise<{ subject: EdocSubject | null; withdraw: boolean } | null> {
    if (inv.kind !== 'sales' || !(await this.enabledFor(db, le))) return null;
    const orig = (await this.edoc.bySource(db, le, 'finance', 'invoice', [fromBin(inv.id)])).get(fromBin(inv.id));
    if (!orig) return null;
    const f = followUpOf(orig.state, full, asked);
    if ('refused' in f) throw new ProblemException(409, f.refused, f.refused === 'awaiting-receipt' ? 'The original record waits for its receipt from the tax system' : f.refused === 'original-withdrawn' ? 'The original record was withdrawn' : 'Only an original the tax system accepted is corrected: correct and resend the original, or credit it in full');
    return f;
  }

  /* ---------------------------------------------------------------- the centre of records (T-03, T-04) */
  async overview(ctx: RequestContext, le: string) {
    const r = await this.access(ctx, le, 'view');
    const s = await this.settingsOf(r.db, le); const lib = await this.rules();
    const today = localDay('IR');
    const docs = await this.edoc.list(r.db, le);
    const sendDays = ruleAt(lib.rules, 'ir.einvoice-send-days', today);
    const counts = { ready: 0, incomplete: 0, sent: 0, accepted: 0, rejected: 0, late: 0 };
    for (const d of docs) {
      if (d.state === 'ready') { if (d.issues.length) counts.incomplete += 1; else counts.ready += 1; if (deadlineState(daysAfter(d.issueDate, sendDays?.value), today) === 'overdue') counts.late += 1; }
      if (d.state === 'sent') counts.sent += 1; if (d.state === 'accepted') counts.accepted += 1; if (d.state === 'rejected') counts.rejected += 1;
    }
    const inbox = await r.db.selectFrom('fin_tax_inbox').select(['decision', 'reply_due', 'vat']).where('legal_entity_id', '=', toBin(le)).execute();
    const open = inbox.filter((x: Row) => !x.decision);
    const nearInbox = open.filter((x: Row) => ['near', 'overdue'].includes(deadlineState(day(x.reply_due), today))).length;
    const pending = await this.pendingCredit(r.db, le);
    const hasItems = await r.db.selectFrom('fin_invoices').select('lines').where('legal_entity_id', '=', toBin(le)).where('kind', '=', 'sales').where('state', '=', 'draft').limit(50).execute();
    const parties = await r.db.selectFrom('fin_parties').select(['postal_code', 'role']).where('legal_entity_id', '=', toBin(le)).where('role', '!=', 'supplier').execute();
    const setup = [
      { key: 'memory-id', done: !!s.memoryId },
      { key: 'seller-id', done: !!s.sellerLegalId },
      { key: 'item-ids', done: !!s.defaultItemId || hasItems.some((i: Row) => json<InvoiceLineIn[]>(i.lines, []).every((l) => itemIdValid(l.itemId))) },
      { key: 'postal-codes', done: parties.length > 0 && parties.every((p: Row) => !!p.postal_code) },
      { key: 'adapter', done: true },
    ];
    const q = quarterOf(today);
    const deadlines = [...quarterDeadlines(lib.rules, previousQuarter(q.key)), ...quarterDeadlines(lib.rules, q.key)].map((d) => ({ ...d, state: deadlineState(d.due, today) }));
    return {
      today, settings: s, enabled: s.enabled, library: { version: lib.version, validity: lib.validity, found: lib.rules.length > 0 }, counts, inbox: { open: open.length, near: nearInbox }, pendingCredit: pending,
      setup, setupDone: Math.round((setup.filter((x) => x.done).length / setup.length) * 100), deadlines, adapters: [{ key: 'manual-export', on: true }, { key: 'direct', on: false }, { key: 'trusted-provider', on: false }],
      can: r.can,
    };
  }
  private async pendingCredit(db: Kysely<any>, le: string): Promise<string> {
    const purchases = await db.selectFrom('fin_invoices').select(['id', 'totals', 'party_code']).where('legal_entity_id', '=', toBin(le)).where('kind', '=', 'purchase').where('credit', '=', false).where('state', '=', 'issued').execute();
    const inbox = await db.selectFrom('fin_tax_inbox').select(['invoice_id']).where('legal_entity_id', '=', toBin(le)).where('decision', '=', 'accept').execute();
    const ok = new Set(inbox.filter((x: Row) => x.invoice_id).map((x: Row) => fromBin(x.invoice_id)));
    return purchases.filter((p: Row) => !ok.has(fromBin(p.id))).reduce((a: Decimal, p: Row) => a.plus(this.vatOf(json<InvoiceTotals>(p.totals, null as never))), new Decimal(0)).toString();
  }
  private vatOf(t: InvoiceTotals | null): Decimal { return (t?.taxes ?? []).reduce((a, x) => a.plus(x.amount), new Decimal(0)); }

  async documents(ctx: RequestContext, le: string, q: { state?: 'ready' | 'sent' | 'accepted' | 'rejected' | 'withdrawn' }) {
    const r = await this.access(ctx, le, 'view');
    const lib = await this.rules(); const today = localDay('IR');
    const docs = await this.edoc.list(r.db, le, q);
    const keys = docs.filter((d) => d.source.module === 'finance').map((d) => d.source.key);
    const invs = keys.length ? await r.db.selectFrom('fin_invoices').select(['id', 'source_module', 'source_type', 'source_key']).where('id', 'in', keys.map(toBin)).execute() : [];
    const src = new Map(invs.map((i: Row) => [fromBin(i.id), i.source_module ? `${i.source_module}:${i.source_type}` : null]));
    const send = ruleAt(lib.rules, 'ir.einvoice-send-days', today); const follow = ruleAt(lib.rules, 'ir.einvoice-followup-days', today);
    return {
      today, rule: send ? { id: send.id, days: send.value, status: send.status } : null,
      items: docs.map((d) => {
        const due = d.state === 'ready' ? daysAfter(d.issueDate, (d.subject === 'original' ? send : follow)?.value) : null;
        return { ...d, invoiceId: d.source.module === 'finance' ? d.source.key : null, from: src.get(d.source.key) ?? null, due, dueState: deadlineState(due, today) };
      }),
      batches: await this.edoc.batches(r.db, le), can: r.can,
    };
  }
  async document(ctx: RequestContext, id: string) {
    const db = this.finance.tenantDb(ctx);
    const g = await this.edoc.get(db, id);
    const r = await this.access(ctx, g.le, 'view');
    const names = await this.finance.peopleNames(g.events.map((e) => e.by).filter((x): x is string => !!x));
    return { ...g, events: g.events.map((e) => ({ ...e, name: e.by ? names[e.by] ?? null : null })), can: r.can };
  }
  /* the export rows of records (the draft mapping; a pattern code not found stays empty for the person to choose) */
  private rowsOf(docs: EdocView[]) { return docs.flatMap((d) => moadianRows({ taxNumber: d.taxNumber, content: d.content }, () => null)); }
  async exportBatch(ctx: RequestContext, le: string, ids: string[]) {
    const r = await this.access(ctx, le, 'prepare');
    const res = await r.db.transaction().execute(async (trx) => {
      const x = await this.edoc.export(trx, r.me, le, ids, MOADIAN_MAPPING.version);
      await this.audit.record(trx, ctx, { action: 'finance.tax.exported', objectModule: 'finance', objectType: 'edoc-batch', objectId: x.batchId, changes: { count: x.docs.length, fingerprint: x.fingerprint } });
      return x;
    });
    return { batchId: res.batchId, fingerprint: res.fingerprint, mapping: MOADIAN_MAPPING, rows: this.rowsOf(res.docs), documents: res.docs.map((d) => ({ id: d.id, taxNumber: d.taxNumber, content: d.content })) };
  }
  async batch(ctx: RequestContext, le: string, batchId: string) {
    const r = await this.access(ctx, le, 'view');
    const b = await this.edoc.batch(r.db, le, batchId);
    return { batchId: b.batchId, state: b.state, fingerprint: b.fingerprint, at: b.at, mapping: MOADIAN_MAPPING, rows: this.rowsOf(b.docs), documents: b.docs.map((d) => ({ id: d.id, taxNumber: d.taxNumber, content: d.content })) };
  }
  async cancelBatch(ctx: RequestContext, le: string, batchId: string): Promise<void> {
    const r = await this.access(ctx, le, 'prepare');
    await r.db.transaction().execute(async (trx) => { await this.edoc.cancelBatch(trx, r.me, le, batchId); await this.audit.record(trx, ctx, { action: 'finance.tax.export-cancelled', objectModule: 'finance', objectType: 'edoc-batch', objectId: batchId, changes: {} }); });
  }
  async receipts(ctx: RequestContext, le: string, rows: ReceiptRow[]) {
    const r = await this.access(ctx, le, 'prepare');
    return r.db.transaction().execute(async (trx) => {
      const res = await this.edoc.receipts(trx, r.me, le, rows);
      const count = (k: string) => res.filter((x) => x.result === k).length;
      await this.audit.record(trx, ctx, { action: 'finance.tax.receipts-imported', objectModule: 'finance', objectType: 'edoc', objectId: le, changes: { rows: rows.length, applied: count('applied'), duplicate: count('duplicate'), conflict: count('conflict'), unknown: count('unknown'), wrongEntity: count('wrong-entity') } });
      return { results: res };
    });
  }
  /* a refused record prepared again, or a ready one checked again, from the invoice and party as they are now */
  async recheck(ctx: RequestContext, id: string) {
    const db = this.finance.tenantDb(ctx);
    const g = await this.edoc.get(db, id);
    const r = await this.access(ctx, g.le, 'prepare');
    if (g.doc.source.module !== 'finance') throw new ProblemException(409, 'invalid-state', 'Not an invoice record');
    const inv = await r.db.selectFrom('fin_invoices').selectAll().where('id', '=', toBin(g.doc.source.key)).executeTakeFirst() as Row;
    const s = await this.settingsOf(r.db, g.le);
    const b = await this.build(r.db, g.le, inv, g.doc.subject, g.doc.refTaxNumber, s, r.book.decimals, r.entity.name);
    return r.db.transaction().execute(async (trx) => {
      const d = g.doc.state === 'rejected' ? await this.edoc.prepareAgain(trx, r.me, id, b.content, b.issues) : await this.edoc.refresh(trx, r.me, id, b.content, b.issues);
      await this.audit.record(trx, ctx, { action: 'finance.tax.record-checked', objectModule: 'finance', objectType: 'edoc', objectId: id, changes: { state: d.state, attempt: d.attempt, issues: d.issues.map((i) => i.issue) } });
      return { state: d.state, issues: d.issues, attempt: d.attempt };
    });
  }
  /* an invoice outside the tax system (reportable in the quarterly file) or excluded from the file, with its reason */
  async setScope(ctx: RequestContext, invoiceId: string, b: { scope: 'system' | 'outside' | 'excluded'; reason: string | null }): Promise<void> {
    const db = this.finance.tenantDb(ctx);
    const inv = await db.selectFrom('fin_invoices').selectAll().where('id', '=', toBin(invoiceId)).executeTakeFirst() as Row | undefined;
    if (!inv) throw new ProblemException(404, 'not-found', 'Not found');
    const le = fromBin(inv.legal_entity_id);
    const r = await this.access(ctx, le, 'prepare');
    if (b.scope !== 'system' && (!b.reason || b.reason.trim().length < 5)) throw new ProblemException(400, 'validation', 'A reason', {}, [{ path: 'reason', message: 'required' }]);
    const doc = (await this.edoc.bySource(r.db, le, 'finance', 'invoice', [invoiceId])).get(invoiceId);
    if (b.scope === 'outside' && doc && (doc.state === 'accepted' || doc.state === 'sent')) throw new ProblemException(409, 'in-system', 'This invoice is in the tax system already');
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_invoices').set({ tax_scope: b.scope === 'system' ? null : b.scope, tax_scope_reason: b.scope === 'system' ? null : b.reason, updated_by: toBin(r.me) }).where('id', '=', inv.id).execute();
      if (b.scope !== 'system' && doc && doc.state === 'ready') await this.edoc.withdraw(trx, r.me, doc.id, `scope:${b.scope}: ${b.reason}`);
      await this.audit.record(trx, ctx, { action: 'finance.tax.scope-set', objectModule: 'finance', objectType: 'invoice', objectId: invoiceId, changes: b });
    });
  }

  /* ---------------------------------------------------------------- the purchase inbox (T-05) */
  private async purchaseFacts(db: Kysely<any>, le: string) {
    const rows = await db.selectFrom('fin_invoices as i').leftJoin('fin_parties as p', (j) => j.onRef('p.code', '=', 'i.party_code').onRef('p.legal_entity_id', '=', 'i.legal_entity_id'))
      .select(['i.id', 'i.kind', 'i.credit', 'i.number', 'i.reference', 'i.date', 'i.totals', 'i.party_code', 'p.name as party_name', 'p.national_id', 'p.economic_code', 'p.outside_system'])
      .where('i.legal_entity_id', '=', toBin(le)).where('i.kind', '=', 'purchase').where('i.credit', '=', false).where('i.state', '=', 'issued').execute();
    return rows.map((i: Row) => { const t = json<InvoiceTotals>(i.totals, null as never); return { id: fromBin(i.id), label: label(i), sellerIds: [i.national_id, i.economic_code].filter(Boolean).map(String), reference: i.reference ?? null, date: day(i.date)!, net: t?.net ?? '0', vat: this.vatOf(t).toString(), party: String(i.party_code), partyName: i.party_name ?? null, outside: !!i.outside_system }; });
  }
  async importInbox(ctx: RequestContext, le: string, rows: { taxNumber: string; sellerId: string; sellerName: string | null; date: string; net: string; vat: string; type: 1 | 2 | 3 }[]) {
    const r = await this.access(ctx, le, 'prepare');
    const lib = await this.rules();
    const existing = new Set((await r.db.selectFrom('fin_tax_inbox').select('tax_number').where('legal_entity_id', '=', toBin(le)).execute()).map((x: Row) => String(x.tax_number)));
    const fresh = rows.filter((x, i) => !existing.has(x.taxNumber.trim().toUpperCase()) && rows.findIndex((y) => y.taxNumber.trim().toUpperCase() === x.taxNumber.trim().toUpperCase()) === i);
    const taken = new Set((await r.db.selectFrom('fin_tax_inbox').select('invoice_id').where('legal_entity_id', '=', toBin(le)).where('invoice_id', 'is not', null).execute()).map((x: Row) => fromBin(x.invoice_id)));
    const purchases = (await this.purchaseFacts(r.db, le)).filter((p) => !taken.has(p.id));
    const m = matchInbox(fresh.map((x) => ({ ...x, taxNumber: x.taxNumber.trim().toUpperCase() })), purchases);
    await r.db.transaction().execute(async (trx) => {
      for (const [i, x] of fresh.entries()) {
        const mm = m.matches[i]!;
        const reply = ruleAt(lib.rules, 'ir.inbox-reply-days', x.date);
        await trx.insertInto('fin_tax_inbox').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), tax_number: x.taxNumber.trim().toUpperCase(), seller_id: idDigits(x.sellerId), seller_name: x.sellerName?.slice(0, 300) ?? null, doc_type: x.type, issue_date: x.date,
          net: x.net, vat: x.vat, reply_due: daysAfter(x.date, reply?.value), invoice_id: mm.invoiceId ? toBin(mm.invoiceId) : null, match_kind: mm.kind, suggestion: mm.suggestion, history: JSON.stringify([{ at: now(), by: r.me, step: 'imported', why: mm.why }]), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'finance.tax.inbox-imported', objectModule: 'finance', objectType: 'tax-inbox', objectId: le, changes: { rows: rows.length, added: fresh.length, kept: rows.length - fresh.length } });
    });
    return { added: fresh.length, kept: rows.length - fresh.length };
  }
  /* pair again the inbox invoices still without a purchase invoice (one was drafted or issued meanwhile) */
  async rematch(ctx: RequestContext, le: string) {
    const r = await this.access(ctx, le, 'prepare');
    const all = await r.db.selectFrom('fin_tax_inbox').selectAll().where('legal_entity_id', '=', toBin(le)).execute();
    const open = all.filter((x: Row) => !x.invoice_id && !x.decision);
    const taken = new Set(all.filter((x: Row) => x.invoice_id).map((x: Row) => fromBin(x.invoice_id)));
    const purchases = (await this.purchaseFacts(r.db, le)).filter((p) => !taken.has(p.id));
    const m = matchInbox(open.map((x: Row) => ({ taxNumber: x.tax_number, sellerId: x.seller_id, sellerName: x.seller_name, date: day(x.issue_date)!, net: String(x.net), vat: String(x.vat), type: Number(x.doc_type) as 1 })), purchases);
    let paired = 0;
    await r.db.transaction().execute(async (trx) => {
      for (const [i, x] of open.entries()) {
        const mm = m.matches[i]!; if (!mm.invoiceId) continue; paired += 1;
        await trx.updateTable('fin_tax_inbox').set((eb) => ({ invoice_id: toBin(mm.invoiceId!), match_kind: mm.kind, suggestion: mm.suggestion, history: JSON.stringify([...json<unknown[]>(x.history, []), { at: now(), by: r.me, step: 'paired', why: mm.why }]), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      }
    });
    return { paired };
  }
  async inbox(ctx: RequestContext, le: string) {
    const r = await this.access(ctx, le, 'view');
    const today = localDay('IR');
    const rows = await r.db.selectFrom('fin_tax_inbox').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('issue_date', 'desc').limit(2000).execute();
    const purchases = await this.purchaseFacts(r.db, le);
    const byId = new Map(purchases.map((p) => [p.id, p]));
    const paired = new Set(rows.filter((x: Row) => x.invoice_id).map((x: Row) => fromBin(x.invoice_id)));
    const names = await this.finance.peopleNames(rows.map((x: Row) => (x.decided_by ? fromBin(x.decided_by) : '')).filter(Boolean));
    return {
      today,
      items: rows.map((x: Row) => {
        const p = x.invoice_id ? byId.get(fromBin(x.invoice_id)) : undefined;
        return { taxNumber: x.tax_number, sellerId: x.seller_id, sellerName: x.seller_name ?? null, type: Number(x.doc_type), date: day(x.issue_date), net: new Decimal(x.net).toFixed(r.book.decimals), vat: new Decimal(x.vat).toFixed(r.book.decimals),
          replyDue: day(x.reply_due), dueState: x.decision ? 'none' : deadlineState(day(x.reply_due), today), invoice: p ? { id: p.id, label: p.label, net: p.net, vat: p.vat, party: p.party } : null, match: x.match_kind, suggestion: x.suggestion,
          decision: x.decision ?? null, reason: x.reason ?? null, decidedBy: x.decided_by ? names[fromBin(x.decided_by)] ?? fromBin(x.decided_by) : null, decidedAt: x.decided_at ? String(x.decided_at) : null, history: json<unknown[]>(x.history, []), version: Number(x.version) };
      }),
      onlyInBooks: purchases.filter((p) => !paired.has(p.id) && !new Decimal(p.vat).isZero()).map((p) => ({ ...p, credit: creditOf(p.vat, null, p.outside) })),
      can: r.can,
    };
  }
  /* accept or refuse an inbox invoice with its reason (refusing needs one), revisable before its deadline, with history */
  async decide(ctx: RequestContext, le: string, taxNumber: string, b: { decision: 'accept' | 'reject'; reason: string | null; expectedVersion: number }): Promise<void> {
    const r = await this.access(ctx, le, 'decide');
    const x = await r.db.selectFrom('fin_tax_inbox').selectAll().where('legal_entity_id', '=', toBin(le)).where('tax_number', '=', taxNumber).executeTakeFirst() as Row | undefined;
    if (!x) throw new ProblemException(404, 'not-found', 'Not found');
    if (Number(x.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    if (b.decision === 'reject' && (!b.reason || b.reason.trim().length < 3)) throw new ProblemException(400, 'validation', 'A reason to refuse', {}, [{ path: 'reason', message: 'required' }]);
    if (x.decision && deadlineState(day(x.reply_due), localDay('IR')) === 'overdue') throw new ProblemException(409, 'deadline-passed', 'The deadline to answer has passed: the decision stays');
    await r.db.transaction().execute(async (trx) => {
      const u = await trx.updateTable('fin_tax_inbox').set((eb) => ({ decision: b.decision, reason: b.reason?.trim() || null, decided_by: toBin(r.me), decided_at: now(), history: JSON.stringify([...json<unknown[]>(x.history, []), { at: now(), by: r.me, step: b.decision, reason: b.reason ?? null, before: x.decision ?? null }]), updated_by: toBin(r.me), version: eb('version', '+', 1) }))
        .where('id', '=', x.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await this.audit.record(trx, ctx, { action: 'finance.tax.inbox-decided', objectModule: 'finance', objectType: 'tax-inbox', objectId: le, changes: { taxNumber, decision: b.decision, reason: b.reason, before: x.decision ?? null } });
    });
  }
  /* "accept all exact pairs": only the undecided ones the amount and tax agree on */
  async acceptExact(ctx: RequestContext, le: string): Promise<{ accepted: number }> {
    const r = await this.access(ctx, le, 'decide');
    const xs = await r.db.selectFrom('fin_tax_inbox').selectAll().where('legal_entity_id', '=', toBin(le)).where('match_kind', '=', 'exact').where('decision', 'is', null).execute();
    await r.db.transaction().execute(async (trx) => {
      for (const x of xs) await trx.updateTable('fin_tax_inbox').set((eb) => ({ decision: 'accept', reason: null, decided_by: toBin(r.me), decided_at: now(), history: JSON.stringify([...json<unknown[]>(x.history, []), { at: now(), by: r.me, step: 'accept', reason: 'exact pair' }]), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.tax.inbox-accepted-exact', objectModule: 'finance', objectType: 'tax-inbox', objectId: le, changes: { count: xs.length } });
    });
    return { accepted: xs.length };
  }

  /* ---------------------------------------------------------------- the quarterly filings (T-06, T-07) */
  private async filingRow(db: Kysely<any>, le: string, form: string, period: string) {
    return await db.selectFrom('fin_tax_filings').selectAll().where('legal_entity_id', '=', toBin(le)).where('form', '=', form).where('period', '=', period).executeTakeFirst() as Row | undefined;
  }
  private async quarterInvoices(db: Kysely<any>, le: string, from: string, to: string) {
    const rows = await db.selectFrom('fin_invoices as i').leftJoin('fin_parties as p', (j) => j.onRef('p.code', '=', 'i.party_code').onRef('p.legal_entity_id', '=', 'i.legal_entity_id'))
      .select(['i.id', 'i.kind', 'i.credit', 'i.credit_of', 'i.number', 'i.date', 'i.totals', 'i.party_code', 'i.tax_scope', 'p.name as party_name', 'p.national_id', 'p.postal_code', 'p.buyer_type', 'p.outside_system'])
      .where('i.legal_entity_id', '=', toBin(le)).where('i.state', '=', 'issued').where('i.date', '>=', from).where('i.date', '<=', to).orderBy('i.date').execute();
    const ids = rows.map((x: Row) => fromBin(x.id));
    const docs = await this.edoc.bySource(db, le, 'finance', 'invoice', ids);
    const origIds = rows.filter((x: Row) => x.credit && x.credit_of).map((x: Row) => fromBin(x.credit_of));
    const origDocs = await this.edoc.bySource(db, le, 'finance', 'invoice', origIds);
    const inbox = ids.length ? await db.selectFrom('fin_tax_inbox').select(['invoice_id', 'decision', 'doc_type']).where('legal_entity_id', '=', toBin(le)).where('invoice_id', 'in', ids.map(toBin)).execute() : [];
    const inboxOf = new Map(inbox.map((x: Row) => [fromBin(x.invoice_id), { decision: (x.decision ?? null) as 'accept' | 'reject' | null, type: Number(x.doc_type) as 1 | 2 | 3 }]));
    return { rows, docs, origDocs, inboxOf };
  }
  private async vatCompute(db: Kysely<any>, le: string, period: string, adjustments: Record<string, Adjustment>, decimals: number) {
    const qt = quarterByKey(period)!;
    const { rows, docs, origDocs, inboxOf } = await this.quarterInvoices(db, le, qt.from, qt.to);
    const sign = (x: Row) => (x.credit ? -1 : 1);
    const amt = (x: Row, v: Decimal | string) => new Decimal(v).times(sign(x)).toString();
    const sales = rows.filter((x: Row) => x.kind === 'sales').map((x: Row) => { const t = json<InvoiceTotals>(x.totals, null as never); return { id: fromBin(x.id), label: label(x), net: amt(x, t?.net ?? '0'), vat: amt(x, this.vatOf(t)), registered: docs.get(fromBin(x.id))?.state === 'accepted' }; });
    const purchases = rows.filter((x: Row) => x.kind === 'purchase').map((x: Row) => {
      const t = json<InvoiceTotals>(x.totals, null as never); const base = x.credit && x.credit_of ? fromBin(x.credit_of) : fromBin(x.id);
      const c = creditOf(this.vatOf(t).toString(), inboxOf.get(base) ?? null, !!x.outside_system);
      return { id: fromBin(x.id), label: label(x), party: String(x.party_code), net: amt(x, t?.net ?? '0'), vat: amt(x, this.vatOf(t)), credit: c.state, reason: c.reason };
    });
    void origDocs;
    /* the credit carried: the previous quarter's final return; none (and said so) when it is not final */
    const prev = await this.filingRow(db, le, IR_VAT_FORM, previousQuarter(period));
    const carried = prev?.state === 'final' ? String(json<{ values?: Record<string, string> }>(prev.snapshot, {}).values?.['credit-next'] ?? '0') : '0';
    /* the books: the VAT code's accounts over the quarter, posted vouchers only */
    const code = await db.selectFrom('fin_tax_codes').select(['sales_account', 'purchase_account']).where('legal_entity_id', '=', toBin(le)).where('code', '=', VAT_CODE).executeTakeFirst() as Row | undefined;
    const mov = async (account: string | undefined) => {
      if (!account) return new Decimal(0);
      const ls = await db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id').select(['l.debit', 'l.credit']).where('l.legal_entity_id', '=', toBin(le)).where('l.account', '=', account).where('v.state', '=', 'posted').where('v.date', '>=', qt.from).where('v.date', '<=', qt.to).execute();
      return ls.reduce((a: Decimal, l: Row) => a.plus(l.debit).minus(l.credit), new Decimal(0));
    };
    const ledger = { output: (await mov(code?.sales_account)).neg().toString(), input: (await mov(code?.purchase_account)).toString() };
    const res = vatReturn({ sales, purchases, carried, ledger, adjustments: Object.fromEntries(Object.entries(adjustments).map(([k, a]) => [k, a.value])), decimals });
    return { form: IR_VAT_FORM, period, from: qt.from, to: qt.to, ...res, carriedFrom: { period: previousQuarter(period), final: prev?.state === 'final' }, accounts: { output: code?.sales_account ?? null, input: code?.purchase_account ?? null }, adjustments: Object.entries(adjustments).map(([key, a]) => ({ key, ...a })) };
  }
  private async ttmsCompute(db: Kysely<any>, le: string, period: string, decimals: number) {
    const qt = quarterByKey(period)!;
    const { rows, docs, inboxOf } = await this.quarterInvoices(db, le, qt.from, qt.to);
    /* an original withdrawn (credited in full before the system had it) and its credit notes cancel out: left out */
    const withdrawn = new Set(rows.filter((x: Row) => docs.get(fromBin(x.id))?.state === 'withdrawn' && !x.tax_scope).map((x: Row) => fromBin(x.id)));
    const items: TtmsItem[] = rows.filter((x: Row) => !withdrawn.has(fromBin(x.id)) && !(x.credit && x.credit_of && withdrawn.has(fromBin(x.credit_of)) && !docs.get(fromBin(x.id)))).map((x: Row) => {
      const t = json<InvoiceTotals>(x.totals, null as never); const s = x.credit ? -1 : 1;
      const base = x.credit && x.credit_of ? fromBin(x.credit_of) : fromBin(x.id);
      const ib = inboxOf.get(base);
      const scope = (x.tax_scope ?? (x.kind === 'purchase' && x.outside_system ? 'outside' : 'system')) as TtmsItem['scope'];
      return { id: fromBin(x.id), label: label(x), side: x.kind, date: day(x.date)!, net: new Decimal(t?.net ?? 0).times(s).toString(), vat: this.vatOf(t).times(s).toString(),
        party: { code: String(x.party_code), name: String(x.party_name ?? x.party_code), nationalId: x.national_id ?? null, postalCode: x.postal_code ?? null, type: x.buyer_type ?? null }, scope, edoc: docs.get(fromBin(x.id))?.state ?? null, inbox: ib ? (ib.decision ?? 'undecided') : null };
    });
    const res = ttmsClassify(items, decimals);
    return { form: IR_TTMS_FORM, period, from: qt.from, to: qt.to, ...res };
  }
  async filing(ctx: RequestContext, le: string, form: 'vat' | 'ttms', period: string) {
    const r = await this.access(ctx, le, 'view');
    if (!quarterByKey(period)) throw new ProblemException(400, 'validation', 'A quarter like 1405-Q3', {}, [{ path: 'period', message: 'format' }]);
    const key = form === 'vat' ? IR_VAT_FORM : IR_TTMS_FORM;
    const row = await this.filingRow(r.db, le, key, period);
    const lib = await this.rules();
    const deadline = quarterDeadlines(lib.rules, period).find((d) => d.kind === (form === 'vat' ? 'vat-return' : 'ttms')) ?? null;
    const live = form === 'vat' ? await this.vatCompute(r.db, le, period, json<Record<string, Adjustment>>(row?.adjustments, {}), r.book.decimals) : await this.ttmsCompute(r.db, le, period, r.book.decimals);
    if (row?.state === 'final' && row.snapshot) {
      const snap = json<Record<string, unknown>>(row.snapshot, {});
      /* the snapshot stays; a change in the records since (a late receipt, for example) is only said */
      const changed = fingerprintOf(this.essence(form, snap)) !== fingerprintOf(this.essence(form, live as never));
      return { ...snap, state: 'final', finalizedBy: row.finalized_by ? fromBin(row.finalized_by) : null, finalizedAt: String(row.finalized_at), version: Number(row.version), changedSince: changed, deadline, today: localDay('IR'), can: { adjust: false, finalize: false, reopen: r.can.finalize } };
    }
    return { ...live, state: 'draft', version: row ? Number(row.version) : 0, changedSince: false, deadline, today: localDay('IR'), can: { adjust: r.can.prepare, finalize: r.can.finalize, reopen: false } };
  }
  private essence(form: 'vat' | 'ttms', x: Record<string, any>) { return form === 'vat' ? { values: x.values } : { totals: x.totals, file: (x.file ?? []).map((f: { id: string }) => f.id) }; }
  async adjustVat(ctx: RequestContext, le: string, period: string, b: { line: string; value: string | null; reason: string; expectedVersion: number }): Promise<void> {
    const r = await this.access(ctx, le, 'prepare');
    if (!quarterByKey(period)) throw new ProblemException(400, 'validation', 'A quarter', {}, [{ path: 'period', message: 'format' }]);
    /* DEF-229: the reason is the service's rule, not only the form's */
    if (b.reason.trim().length < 5) throw new ProblemException(400, 'validation', 'A reason', {}, [{ path: 'reason', message: 'required' }]);
    if (!(VAT_ADJUSTABLE as readonly string[]).includes(b.line)) throw new ProblemException(400, 'validation', 'A line of the return that takes a figure', {}, [{ path: 'line', message: 'unknown' }]);
    if (b.value !== null && new Decimal(b.value).decimalPlaces() > r.book.decimals) throw new ProblemException(400, 'validation', 'An amount in the book currency', {}, [{ path: 'value', message: 'amount' }]);
    const row = await this.filingRow(r.db, le, IR_VAT_FORM, period);
    if (row?.state === 'final') throw new ProblemException(409, 'invalid-state', 'The return is final: reopen it first');
    if ((row ? Number(row.version) : 0) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const adj = json<Record<string, Adjustment>>(row?.adjustments, {});
    if (b.value === null) delete adj[b.line]; else adj[b.line] = { value: new Decimal(b.value).toFixed(r.book.decimals), reason: b.reason, by: r.me, at: now() };
    await r.db.transaction().execute(async (trx) => {
      if (row) {
        const u = await trx.updateTable('fin_tax_filings').set((eb) => ({ adjustments: JSON.stringify(adj), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', row.id).where('version', '=', b.expectedVersion).executeTakeFirst();
        if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      } else await trx.insertInto('fin_tax_filings').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), form: IR_VAT_FORM, period, state: 'draft', adjustments: JSON.stringify(adj), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.tax.vat-adjusted', objectModule: 'finance', objectType: 'tax-filing', objectId: le, changes: { form: IR_VAT_FORM, period, line: b.line, value: b.value, reason: b.reason } });
    });
  }
  async finalize(ctx: RequestContext, le: string, form: 'vat' | 'ttms', period: string, expectedVersion: number): Promise<void> {
    const r = await this.access(ctx, le, 'finalize');
    const key = form === 'vat' ? IR_VAT_FORM : IR_TTMS_FORM;
    const row = await this.filingRow(r.db, le, key, period);
    if (row?.state === 'final') throw new ProblemException(409, 'invalid-state', 'Final already');
    if ((row ? Number(row.version) : 0) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const adjustments = json<Record<string, Adjustment>>(row?.adjustments, {});
    if (Object.values(adjustments).some((a) => a.by === r.me)) throw denied('Someone who made no adjustment makes the filing final');
    const snapshot = form === 'vat' ? await this.vatCompute(r.db, le, period, adjustments, r.book.decimals) : await this.ttmsCompute(r.db, le, period, r.book.decimals);
    if (form === 'ttms' && (snapshot as { blocking: number }).blocking > 0) throw new ProblemException(409, 'file-blocked', 'Some reportable rows have no party ID: complete the parties first');
    await r.db.transaction().execute(async (trx) => {
      if (row) {
        const u = await trx.updateTable('fin_tax_filings').set((eb) => ({ state: 'final', snapshot: JSON.stringify(snapshot), finalized_by: toBin(r.me), finalized_at: now(), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', row.id).where('version', '=', expectedVersion).executeTakeFirst();
        if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      } else await trx.insertInto('fin_tax_filings').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), form: key, period, state: 'final', adjustments: JSON.stringify({}), snapshot: JSON.stringify(snapshot), finalized_by: toBin(r.me), finalized_at: now(), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.tax.filing-finalized', objectModule: 'finance', objectType: 'tax-filing', objectId: le, changes: { form: key, period, fingerprint: fingerprintOf(snapshot) } });
    });
  }
  async reopen(ctx: RequestContext, le: string, form: 'vat' | 'ttms', period: string, reason: string, expectedVersion: number): Promise<void> {
    const r = await this.access(ctx, le, 'finalize');
    if (reason.trim().length < 5) throw new ProblemException(400, 'validation', 'A reason', {}, [{ path: 'reason', message: 'required' }]);
    const key = form === 'vat' ? IR_VAT_FORM : IR_TTMS_FORM;
    const row = await this.filingRow(r.db, le, key, period);
    if (row?.state !== 'final') throw new ProblemException(409, 'invalid-state', 'Not final');
    if (Number(row.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_tax_filings').set((eb) => ({ state: 'draft', snapshot: null, finalized_by: null, finalized_at: null, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', row.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.tax.filing-reopened', objectModule: 'finance', objectType: 'tax-filing', objectId: le, changes: { form: key, period, reason } });
    });
  }
  /* the VAT of each quarter of the year, for the chart (output against deductible input) */
  async quarters(ctx: RequestContext, le: string, year: number) {
    const r = await this.access(ctx, le, 'view');
    const out = [];
    for (const q of [1, 2, 3, 4]) {
      const period = `${year}-Q${q}`;
      const row = await this.filingRow(r.db, le, IR_VAT_FORM, period);
      const v = row?.state === 'final' ? json<{ values: Record<string, string> }>(row.snapshot, { values: {} }) : await this.vatCompute(r.db, le, period, json<Record<string, Adjustment>>(row?.adjustments, {}), r.book.decimals);
      out.push({ period, state: row?.state ?? 'draft', output: v.values['output-vat'] ?? '0', input: v.values['input-deductible'] ?? '0', payable: v.values.payable ?? '0' });
    }
    return { year, quarters: out };
  }

  /* ---------------------------------------------------------------- statutory books (T-08) */
  private async posted(db: Kysely<any>, le: string, from: string, to: string) {
    return await db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id').leftJoin('fin_accounts as a', (j) => j.onRef('a.code', '=', 'l.account').onRef('a.legal_entity_id', '=', 'l.legal_entity_id'))
      .select(['v.date', 'v.number', 'v.posted_at', 'v.description as vdesc', 'l.seq', 'l.account', 'a.name', 'l.d1', 'l.d2', 'l.debit', 'l.credit', 'l.description'])
      .where('l.legal_entity_id', '=', toBin(le)).where('v.state', '=', 'posted').where('v.date', '>=', from).where('v.date', '<=', to).orderBy('v.date').orderBy('v.number').orderBy('l.seq').execute() as Row[];
  }
  async journal(ctx: RequestContext, le: string, q: { from: string; to: string; perPage: number }) {
    const r = await this.access(ctx, le, 'view');
    const lines = await this.posted(r.db, le, q.from, q.to);
    /* the page numbers run on through the fiscal year: the pages of the months before come first */
    const y = await r.db.selectFrom('fin_fiscal_years').select(['starts_on']).where('legal_entity_id', '=', toBin(le)).where('starts_on', '<=', q.from).where('ends_on', '>=', q.from).executeTakeFirst();
    const before = y && day(y.starts_on)! < q.from ? (await this.posted(r.db, le, day(y.starts_on)!, new Date(Date.parse(`${q.from}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10))).length : 0;
    const rows = lines.map((l) => ({ date: day(l.date)!, voucher: String(l.number ?? ''), account: String(l.account), name: String(l.name ?? ''), description: String(l.description ?? l.vdesc ?? ''), debit: new Decimal(l.debit).toFixed(r.book.decimals), credit: new Decimal(l.credit).toFixed(r.book.decimals) }));
    const firstPage = Math.floor(before / q.perPage) + 1;
    const j = journalPages(rows, q.perPage, r.book.decimals, firstPage);
    const seal = y ? await r.db.selectFrom('fin_legal_books as b').innerJoin('fin_fiscal_years as f', 'f.id', 'b.fiscal_year_id').select(['b.seal_code', 'b.sealed_on']).where('b.legal_entity_id', '=', toBin(le)).where('f.starts_on', '=', y.starts_on).executeTakeFirst() : undefined;
    return { from: q.from, to: q.to, perPage: q.perPage, ...j, seal: seal ? { code: seal.seal_code, on: day(seal.sealed_on) } : null, entity: r.entity.name };
  }
  /* the general ledger book: each general account (the first level below the group) with the month's turnover */
  async ledgerBook(ctx: RequestContext, le: string, q: { from: string; to: string }) {
    const r = await this.access(ctx, le, 'view');
    const lines = await this.posted(r.db, le, q.from, q.to);
    const by = new Map<string, { debit: Decimal; credit: Decimal }>();
    for (const l of lines) { const k = String(l.account).slice(0, 4); const c = by.get(k) ?? { debit: new Decimal(0), credit: new Decimal(0) }; c.debit = c.debit.plus(l.debit); c.credit = c.credit.plus(l.credit); by.set(k, c); }
    const names = new Map((await r.db.selectFrom('fin_accounts').select(['code', 'name']).where('legal_entity_id', '=', toBin(le)).execute()).map((a: Row) => [String(a.code), String(a.name)]));
    return { from: q.from, to: q.to, accounts: [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([code, v]) => ({ code, name: names.get(code) ?? '', debit: v.debit.toFixed(r.book.decimals), credit: v.credit.toFixed(r.book.decimals) })) };
  }
  async books(ctx: RequestContext, le: string) {
    const r = await this.access(ctx, le, 'view');
    const years = await r.db.selectFrom('fin_fiscal_years as f').leftJoin('fin_legal_books as b', 'b.fiscal_year_id', 'f.id').select(['f.id', 'f.year', 'f.starts_on', 'f.ends_on', 'b.seal_code', 'b.sealed_on', 'b.note']).where('f.legal_entity_id', '=', toBin(le)).orderBy('f.year', 'desc').execute();
    const exports = await r.db.selectFrom('fin_book_exports').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('created_at', 'desc').limit(30).execute();
    const out = [];
    for (const e of exports) {
      const posted = await r.db.selectFrom('fin_vouchers').select('posted_at').where('legal_entity_id', '=', toBin(le)).where('state', '=', 'posted').where('date', '>=', day(e.period_from)!).where('date', '<=', day(e.period_to)!).execute();
      out.push({ id: fromBin(e.id), from: day(e.period_from), to: day(e.period_to), layout: e.layout, fingerprint: e.fingerprint, rows: Number(e.row_count), at: String(e.created_at), stale: exportStale(String(e.created_at), posted.map((p: Row) => String(p.posted_at ?? ''))) });
    }
    return { years: years.map((y: Row) => ({ id: fromBin(y.id), year: Number(y.year), startsOn: day(y.starts_on), endsOn: day(y.ends_on), seal: y.seal_code ? { code: y.seal_code, on: day(y.sealed_on), note: y.note ?? null } : null })), exports: out, can: r.can };
  }
  async seal(ctx: RequestContext, le: string, yearId: string, b: { code: string; sealedOn: string; note: string | null }): Promise<void> {
    const r = await this.access(ctx, le, 'prepare');
    const y = await r.db.selectFrom('fin_fiscal_years').select('id').where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(yearId)).executeTakeFirst();
    if (!y) throw new ProblemException(404, 'not-found', 'Not found');
    const cur = await r.db.selectFrom('fin_legal_books').selectAll().where('legal_entity_id', '=', toBin(le)).where('fiscal_year_id', '=', y.id).executeTakeFirst() as Row | undefined;
    await r.db.transaction().execute(async (trx) => {
      if (cur) await trx.updateTable('fin_legal_books').set((eb) => ({ seal_code: b.code, sealed_on: b.sealedOn, note: b.note, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('fin_legal_books').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), fiscal_year_id: y.id, seal_code: b.code, sealed_on: b.sealedOn, note: b.note, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.tax.seal-saved', objectModule: 'finance', objectType: 'legal-books', objectId: yearId, changes: { ...b, before: cur?.seal_code ?? null } });
    });
  }
  /* the electronic books of a period (draft layout until the official sample): the same books give the same file */
  async ebooks(ctx: RequestContext, le: string, q: { from: string; to: string }) {
    const r = await this.access(ctx, le, 'prepare');
    const lines = await this.posted(r.db, le, q.from, q.to);
    const rows = ebookRows(lines.map((l) => ({ date: day(l.date)!, voucher: String(l.number ?? ''), line: Number(l.seq), account: String(l.account), details: [l.d1 ?? null, l.d2 ?? null], debit: String(l.debit), credit: String(l.credit), description: l.description ?? l.vdesc ?? null })), r.book.decimals);
    const fingerprint = fingerprintOf(rows);
    const y = await r.db.selectFrom('fin_fiscal_years as f').leftJoin('fin_legal_books as b', 'b.fiscal_year_id', 'f.id').select(['b.seal_code']).where('f.legal_entity_id', '=', toBin(le)).where('f.starts_on', '<=', q.from).where('f.ends_on', '>=', q.from).executeTakeFirst();
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_book_exports').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), period_from: q.from, period_to: q.to, layout: 'ir-ebooks-draft-1', fingerprint, row_count: rows.length, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.tax.ebooks-exported', objectModule: 'finance', objectType: 'legal-books', objectId: le, changes: { ...q, fingerprint, rows: rows.length } });
    });
    return { from: q.from, to: q.to, layout: { version: 'ir-ebooks-draft-1', status: 'draft' }, columns: ['date', 'voucher', 'line', 'account', 'detail1', 'detail2', 'debit', 'credit', 'description'], rows, fingerprint, sealMissing: !y?.seal_code };
  }

  /* ---------------------------------------------------------------- year end (T-11) */
  private async yearFigures(db: Kysely<any>, le: string, yearId: string, decimals: number) {
    const y = await db.selectFrom('fin_fiscal_years').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(yearId)).executeTakeFirst() as Row | undefined;
    if (!y) throw new ProblemException(404, 'not-found', 'Not found');
    const start = day(y.starts_on)!; const end = day(y.ends_on)!;
    const ls = await db.selectFrom('fin_voucher_lines as l').innerJoin('fin_vouchers as v', 'v.id', 'l.voucher_id').select(['l.account', 'l.debit', 'l.credit', 'v.date', 'v.kind', 'v.source_type'])
      .where('l.legal_entity_id', '=', toBin(le)).where('v.state', '=', 'posted').where('v.date', '<=', end).execute() as Row[];
    let result = new Decimal(0); let capital = new Decimal(0); let reserve = new Decimal(0); let tax = new Decimal(0);
    for (const l of ls) {
      const net = new Decimal(l.debit).minus(l.credit); const inYear = day(l.date)! >= start;
      if (l.kind === 'closing' && inYear) continue;
      if (inYear && kindOf(String(l.account), 'ir') === 'result') result = result.minus(net);
      if (String(l.account).startsWith('3110')) capital = capital.minus(net);
      if (String(l.account).startsWith('3111') && l.source_type !== 'year-end-reserve') reserve = reserve.minus(net);
      if (inYear && String(l.account).startsWith('2113')) tax = tax.minus(net);
    }
    const f = (v: Decimal) => v.toFixed(decimals);
    return { y, year: Number(y.year), end, netProfit: f(result), capital: f(capital), reserveBefore: f(reserve), taxBooked: f(tax) };
  }
  async yearEnd(ctx: RequestContext, le: string, yearId: string) {
    const r = await this.access(ctx, le, 'view');
    const s = await this.settingsOf(r.db, le); const lib = await this.rules();
    const fg = await this.yearFigures(r.db, le, yearId, r.book.decimals);
    const fr = ruleAt(lib.rules, 'ir.legal-reserve-fraction', fg.end); const cap = ruleAt(lib.rules, 'ir.legal-reserve-cap', fg.end);
    const reserve = fr && cap ? legalReserve({ netProfit: fg.netProfit, capital: fg.capital, reserveBefore: fg.reserveBefore, companyType: s.companyType, fraction: fr.value, capFraction: cap.value, decimals: r.book.decimals }) : null;
    let declared: string | null = null;
    try {
      const d = await this.returns.view(ctx, le, yearId) as { tables?: { key: string; lines: { key: string; values: Record<string, string> }[] }[] };
      declared = d.tables?.find((t) => t.key === 'b')?.lines.find((l) => l.key === 'tax')?.values.movement ?? null;
    } catch { declared = null; }
    const made = await r.db.selectFrom('fin_vouchers').select(['id', 'source_type', 'state']).where('legal_entity_id', '=', toBin(le)).where('source_type', 'in', ['year-end-tax', 'year-end-reserve']).where('source_key', '=', yearId).execute();
    return {
      year: fg.year, end: fg.end, netProfit: fg.netProfit, capital: fg.capital, reserveBefore: fg.reserveBefore, companyType: s.companyType,
      reserve: reserve ? { ...reserve, rule: reserve.rule, sources: [fr!.id, cap!.id] } : null,
      tax: { declared, booked: fg.taxBooked, provision: declared === null ? null : taxProvision(declared, fg.taxBooked, r.book.decimals), source: ruleAt(lib.rules, 'ir.corporate-tax-rate', fg.end)?.id ?? null },
      proposals: made.map((m: Row) => ({ id: fromBin(m.id), kind: m.source_type === 'year-end-tax' ? 'tax' : 'reserve', state: m.state })),
      can: { propose: r.can.prepare && r.write },
    };
  }
  /* the proposed voucher (a draft for accounting to check and post, before the closing voucher), once per year and kind */
  async propose(ctx: RequestContext, le: string, yearId: string, b: { kind: 'tax' | 'reserve'; debit: string; credit: string }): Promise<{ voucherId: string }> {
    const r = await this.access(ctx, le, 'prepare');
    if (!r.write) throw denied('Writing vouchers');
    const v = await this.yearEnd(ctx, le, yearId);
    const amount = b.kind === 'tax' ? v.tax.provision : v.reserve?.amount ?? null;
    if (!amount || new Decimal(amount).lte(0)) throw new ProblemException(409, 'nothing-to-propose', b.kind === 'tax' ? 'No tax to provide (the draft declaration\'s tax is booked already, or there is none)' : `No legal reserve to propose (${v.reserve?.rule ?? 'no rule'})`);
    const done = v.proposals.find((p) => p.kind === b.kind && p.state !== 'void');
    if (done) throw new ProblemException(409, 'proposed', 'Proposed already');
    return r.db.transaction().execute(async (trx) => {
      const voucherId = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: v.end, description: b.kind === 'tax' ? `ذخیره‌ی مالیات عملکرد ${v.year} (پیشنهادی، از پیش‌نویس اظهارنامه)` : `اندوخته‌ی قانونی ${v.year} (پیشنهادی)`, reference: `YE-${v.year}-${b.kind}`,
        lines: [{ account: b.debit, details: [], debit: amount, credit: '0', description: null }, { account: b.credit, details: [], debit: '0', credit: amount, description: null }] as never, sourceType: b.kind === 'tax' ? 'year-end-tax' : 'year-end-reserve', sourceKey: yearId });
      await this.audit.record(trx, ctx, { action: 'finance.tax.year-end-proposed', objectModule: 'finance', objectType: 'voucher', objectId: voucherId, changes: { kind: b.kind, amount, debit: b.debit, credit: b.credit } });
      return { voucherId };
    });
  }

  /* ---------------------------------------------------------------- the tax calendar (T-09) */
  async calendar(ctx: RequestContext, le: string) {
    const r = await this.access(ctx, le, 'view');
    const lib = await this.rules(); const today = localDay('IR');
    const q = quarterOf(today);
    const periods = [previousQuarter(previousQuarter(q.key)), previousQuarter(q.key), q.key];
    const items: { kind: string; period: string | null; due: string | null; state: string; open: number; rule: string | null; status: string | null; extended: boolean }[] = [];
    for (const p of periods) {
      for (const d of quarterDeadlines(lib.rules, p)) {
        const f = await this.filingRow(r.db, le, d.kind === 'vat-return' ? IR_VAT_FORM : IR_TTMS_FORM, p);
        items.push({ kind: d.kind, period: p, due: d.due, state: f?.state === 'final' ? 'done' : deadlineState(d.due, today), open: f?.state === 'final' ? 0 : 1, rule: d.rule, status: d.status, extended: d.extended });
      }
    }
    const docs = await this.edoc.list(r.db, le, { state: 'ready' });
    const send = ruleAt(lib.rules, 'ir.einvoice-send-days', today);
    const sendDue = docs.map((d) => daysAfter(d.issueDate, send?.value)).filter((x): x is string => !!x).sort()[0] ?? null;
    if (docs.length) items.push({ kind: 'einvoice-send', period: null, due: sendDue, state: deadlineState(sendDue, today), open: docs.length, rule: send?.id ?? null, status: send?.status ?? null, extended: false });
    const inbox = await r.db.selectFrom('fin_tax_inbox').select(['reply_due']).where('legal_entity_id', '=', toBin(le)).where('decision', 'is', null).execute();
    const inboxDue = inbox.map((x: Row) => day(x.reply_due)).filter((x): x is string => !!x).sort()[0] ?? null;
    const rep = ruleAt(lib.rules, 'ir.inbox-reply-days', today);
    if (inbox.length) items.push({ kind: 'inbox-reply', period: null, due: inboxDue, state: deadlineState(inboxDue, today), open: inbox.length, rule: rep?.id ?? null, status: rep?.status ?? null, extended: false });
    return { today, quarter: q, items: items.sort((a, b) => String(a.due ?? '9999').localeCompare(String(b.due ?? '9999'))), library: { version: lib.version, found: lib.rules.length > 0 } };
  }
}
