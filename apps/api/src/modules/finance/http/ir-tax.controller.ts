import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { IrTaxService } from '../application/ir-tax.service';
import { InvoiceService } from '../application/invoice.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const period = z.string().regex(/^\d{4}-Q[1-4]$/);
const amount = z.string().regex(/^-?\d{1,20}(\.\d{1,4})?$/);
const reason = z.string().trim().min(5).max(500);
const version = z.number().int();
const form = z.enum(['vat', 'ttms']);
const settingsBody = z.strictObject({ enabled: z.boolean(), companyType: z.enum(['private-joint-stock', 'public-joint-stock', 'limited', 'other']).nullable(), defaultItemId: z.string().trim().max(20).nullable(), sellerLegalId: z.string().trim().max(20).nullable(), economicCode: z.string().trim().max(20).nullable(), memoryId: z.string().trim().max(10).nullable(), expectedVersion: version });
const receiptRow = z.strictObject({ taxNumber: z.string().trim().max(30).nullable().optional(), documentId: uuid.nullable().optional(), status: z.enum(['accepted', 'rejected']), reference: z.string().trim().max(80).nullable(), reason: z.string().trim().max(500).nullable() });
const inboxRow = z.strictObject({ taxNumber: z.string().trim().min(5).max(30), sellerId: z.string().trim().min(5).max(20), sellerName: z.string().trim().max(300).nullable(), date, net: z.string().regex(/^\d{1,20}(\.\d{1,4})?$/), vat: z.string().regex(/^\d{1,20}(\.\d{1,4})?$/), type: z.union([z.literal(1), z.literal(2), z.literal(3)]) });

/* Iranian tax and statutory, F-12 (ADR-098): the service checks the rights and that the legal entity is Iranian */
@Controller('v1/finance')
export class IrTaxController {
  constructor(@Inject(IrTaxService) private readonly tax: IrTaxService, @Inject(InvoiceService) private readonly invoices: InvoiceService) {}

  @Get('entities/:le/tax/overview') @Authenticated()
  overview(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.tax.overview(ctx, le); }
  @Put('entities/:le/tax/settings') @Authenticated() @HttpCode(204)
  async settings(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(settingsBody)) b: z.infer<typeof settingsBody>) { await this.tax.saveSettings(ctx, le, b); }
  @Get('entities/:le/tax/rates') @Authenticated()
  rates(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.tax.rates(ctx, le); }
  @Post('entities/:le/tax/rates') @Authenticated() @HttpCode(204)
  async rate(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ code: z.string().trim().min(1).max(20), rate: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/), validFrom: date, reason }))) b: { code: string; rate: string; validFrom: string; reason: string }) { await this.tax.saveRate(ctx, le, b); }

  @Get('entities/:le/tax/documents') @Authenticated()
  documents(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ state: z.enum(['ready', 'sent', 'accepted', 'rejected', 'withdrawn']).optional() }))) q: { state?: 'ready' | 'sent' | 'accepted' | 'rejected' | 'withdrawn' }) { return this.tax.documents(ctx, le, q); }
  @Get('tax/documents/:id') @Authenticated()
  document(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.tax.document(ctx, id); }
  @Post('tax/documents/:id/recheck') @Authenticated() @HttpCode(200)
  recheck(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.tax.recheck(ctx, id); }
  @Post('entities/:le/tax/exports') @Authenticated()
  exportBatch(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ ids: z.array(uuid).min(1).max(500) }))) b: { ids: string[] }) { return this.tax.exportBatch(ctx, le, b.ids); }
  @Get('entities/:le/tax/exports/:batch') @Authenticated()
  batch(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('batch', new ZodPipe(uuid)) batch: string) { return this.tax.batch(ctx, le, batch); }
  @Post('entities/:le/tax/exports/:batch/cancel') @Authenticated() @HttpCode(204)
  async cancelBatch(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('batch', new ZodPipe(uuid)) batch: string) { await this.tax.cancelBatch(ctx, le, batch); }
  @Post('entities/:le/tax/receipts') @Authenticated() @HttpCode(200)
  receipts(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ rows: z.array(receiptRow).min(1).max(2000) }))) b: { rows: z.infer<typeof receiptRow>[] }) { return this.tax.receipts(ctx, le, b.rows); }
  @Put('invoices/:id/tax-scope') @Authenticated() @HttpCode(204)
  async scope(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ scope: z.enum(['system', 'outside', 'excluded']), reason: z.string().trim().max(300).nullable() }))) b: { scope: 'system' | 'outside' | 'excluded'; reason: string | null }) { await this.tax.setScope(ctx, id, b); }

  @Get('entities/:le/tax/inbox') @Authenticated()
  inbox(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.tax.inbox(ctx, le); }
  @Post('entities/:le/tax/inbox') @Authenticated() @HttpCode(200)
  importInbox(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ rows: z.array(inboxRow).min(1).max(2000) }))) b: { rows: z.infer<typeof inboxRow>[] }) { return this.tax.importInbox(ctx, le, b.rows); }
  @Post('entities/:le/tax/inbox/rematch') @Authenticated() @HttpCode(200)
  rematch(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.tax.rematch(ctx, le); }
  @Post('entities/:le/tax/inbox/accept-exact') @Authenticated() @HttpCode(200)
  acceptExact(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.tax.acceptExact(ctx, le); }
  @Post('entities/:le/tax/inbox/:tn/decide') @Authenticated() @HttpCode(204)
  async decide(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('tn', new ZodPipe(z.string().trim().min(5).max(30))) tn: string, @Body(new ZodPipe(z.strictObject({ decision: z.enum(['accept', 'reject']), reason: z.string().trim().max(500).nullable(), expectedVersion: version }))) b: { decision: 'accept' | 'reject'; reason: string | null; expectedVersion: number }) { await this.tax.decide(ctx, le, tn, b); }
  /* "make a draft purchase invoice" from an inbox invoice not in the books: the purchase invoice carries its tax number, so
     the inbox pairs it at once */
  @Post('entities/:le/tax/inbox/:tn/draft') @Authenticated()
  async draft(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('tn', new ZodPipe(z.string().trim().min(5).max(30))) tn: string, @Body(new ZodPipe(z.strictObject({ partyCode: z.string().trim().min(1).max(20), partyAccount: z.string().regex(/^\d{2,20}$/), account: z.string().regex(/^\d{2,20}$/), taxCode: z.string().trim().min(1).max(20).nullable() }))) b: { partyCode: string; partyAccount: string; account: string; taxCode: string | null }) {
    const x = (await this.tax.inbox(ctx, le)).items.find((i) => i.taxNumber === tn);
    if (!x || x.invoice) return { id: null };
    const res = await this.invoices.create(ctx, le, { kind: 'purchase', partyCode: b.partyCode, partyAccount: b.partyAccount, date: x.date!, reference: tn, description: x.sellerName ?? tn, lines: [{ description: x.sellerName ?? tn, quantity: '1', unitPrice: x.net, account: b.account, taxes: b.taxCode ? [b.taxCode] : [] }], deductions: [] });
    return res;
  }

  @Get('entities/:le/tax/filings/:form/:period') @Authenticated()
  filing(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('form', new ZodPipe(form)) f: 'vat' | 'ttms', @Param('period', new ZodPipe(period)) p: string) { return this.tax.filing(ctx, le, f, p); }
  @Put('entities/:le/tax/filings/vat/:period/adjustments') @Authenticated() @HttpCode(204)
  async adjust(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('period', new ZodPipe(period)) p: string, @Body(new ZodPipe(z.strictObject({ line: z.string().max(30), value: amount.nullable(), reason, expectedVersion: version }))) b: { line: string; value: string | null; reason: string; expectedVersion: number }) { await this.tax.adjustVat(ctx, le, p, b); }
  @Post('entities/:le/tax/filings/:form/:period/finalize') @Authenticated() @HttpCode(204)
  async finalize(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('form', new ZodPipe(form)) f: 'vat' | 'ttms', @Param('period', new ZodPipe(period)) p: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: version }))) b: { expectedVersion: number }) { await this.tax.finalize(ctx, le, f, p, b.expectedVersion); }
  @Post('entities/:le/tax/filings/:form/:period/reopen') @Authenticated() @HttpCode(204)
  async reopen(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('form', new ZodPipe(form)) f: 'vat' | 'ttms', @Param('period', new ZodPipe(period)) p: string, @Body(new ZodPipe(z.strictObject({ reason, expectedVersion: version }))) b: { reason: string; expectedVersion: number }) { await this.tax.reopen(ctx, le, f, p, b.reason, b.expectedVersion); }
  @Get('entities/:le/tax/quarters/:year') @Authenticated()
  quarters(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(z.coerce.number().int().min(1390).max(1500))) y: number) { return this.tax.quarters(ctx, le, y); }

  @Get('entities/:le/tax/books') @Authenticated()
  books(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.tax.books(ctx, le); }
  @Get('entities/:le/tax/journal') @Authenticated()
  journal(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ from: date, to: date, perPage: z.coerce.number().int().min(5).max(200).default(30) }))) q: { from: string; to: string; perPage: number }) { return this.tax.journal(ctx, le, q); }
  @Get('entities/:le/tax/ledger') @Authenticated()
  ledger(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ from: date, to: date }))) q: { from: string; to: string }) { return this.tax.ledgerBook(ctx, le, q); }
  @Put('entities/:le/tax/books/:year/seal') @Authenticated() @HttpCode(204)
  async seal(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(uuid)) y: string, @Body(new ZodPipe(z.strictObject({ code: z.string().trim().min(4).max(60), sealedOn: date, note: z.string().trim().max(300).nullable() }))) b: { code: string; sealedOn: string; note: string | null }) { await this.tax.seal(ctx, le, y, b); }
  @Post('entities/:le/tax/ebooks') @Authenticated() @HttpCode(200)
  ebooks(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ from: date, to: date }))) b: { from: string; to: string }) { return this.tax.ebooks(ctx, le, b); }

  @Get('entities/:le/tax/year-end/:year') @Authenticated()
  yearEnd(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(uuid)) y: string) { return this.tax.yearEnd(ctx, le, y); }
  @Post('entities/:le/tax/year-end/:year/propose') @Authenticated()
  propose(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(uuid)) y: string, @Body(new ZodPipe(z.strictObject({ kind: z.enum(['tax', 'reserve']), debit: z.string().regex(/^\d{2,20}$/), credit: z.string().regex(/^\d{2,20}$/) }))) b: { kind: 'tax' | 'reserve'; debit: string; credit: string }) { return this.tax.propose(ctx, le, y, b); }

  @Get('entities/:le/tax/calendar') @Authenticated()
  calendar(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.tax.calendar(ctx, le); }
}
