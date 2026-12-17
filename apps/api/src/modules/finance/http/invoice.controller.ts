import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { InvoiceService } from '../application/invoice.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const acct = z.string().trim().regex(/^\d{2,20}$/);
const dec = z.string().regex(/^\d{1,20}(\.\d{1,6})?$/);
const code = z.string().trim().min(1).max(20);
const partyBody = z.strictObject({ code, name: z.string().trim().min(1).max(300), role: z.enum(['customer', 'supplier', 'both']), nationalId: z.string().trim().max(40).nullable().optional(), economicCode: z.string().trim().max(40).nullable().optional(), siret: z.string().trim().max(20).nullable().optional(), vatNo: z.string().trim().max(30).nullable().optional(), iban: z.string().trim().max(40).nullable().optional(), paymentDays: z.number().int().min(0).max(365).optional(), active: z.boolean().optional() , buyerType: z.enum(['natural', 'legal', 'civil-partnership', 'foreign', 'final-consumer']).nullable().optional(), postalCode: z.string().trim().max(20).nullable().optional(), branchCode: z.string().trim().max(10).nullable().optional(), outsideSystem: z.boolean().optional() });
const codeBody = z.strictObject({ code, name: z.string().trim().min(1).max(200), kind: z.enum(['tax', 'deduction']), rate: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/), salesAccount: acct, purchaseAccount: acct, base: z.enum(['net', 'gross']), active: z.boolean() });
const lineBody = z.strictObject({ description: z.string().trim().min(1).max(300), quantity: dec, unitPrice: dec, account: acct, details: z.array(z.string().trim().max(20).nullable()).max(4).optional(), taxes: z.array(code).max(5), discount: z.string().regex(/^\d{1,20}(\.\d{1,6})?$/).nullable().optional(), itemId: z.string().trim().max(20).nullable().optional(), unit: z.string().trim().max(20).nullable().optional(), exempt: z.enum(['exempt', 'out-of-scope']).nullable().optional() });
const invoiceBody = z.strictObject({ kind: z.enum(['sales', 'purchase']), partyCode: code, partyAccount: acct, date, dueDate: date.nullable().optional(), reference: z.string().trim().max(120).nullable().optional(), description: z.string().trim().max(500).nullable().optional(), lines: z.array(lineBody).min(1).max(200), deductions: z.array(code).max(5) });

/* Parties, invoices, taxes and deductions, settlement and aging (ADR-066): the service checks the rights */
@Controller('v1/finance')
export class InvoiceController {
  constructor(@Inject(InvoiceService) private readonly invoices: InvoiceService) {}

  @Get('entities/:le/tax-codes') @Authenticated()
  codes(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.invoices.codes(ctx, le); }
  @Put('entities/:le/tax-codes') @Authenticated() @HttpCode(204)
  async saveCode(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(codeBody)) b: z.infer<typeof codeBody>) { await this.invoices.saveCode(ctx, le, b); }

  @Get('entities/:le/parties') @Authenticated()
  parties(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.invoices.parties(ctx, le); }
  @Put('entities/:le/parties') @Authenticated()
  saveParty(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(partyBody)) b: z.infer<typeof partyBody>) { return this.invoices.saveParty(ctx, le, b); }
  @Post('entities/:le/parties/:code/bank') @Authenticated() @HttpCode(204)
  async decideBank(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('code') c: string, @Body(new ZodPipe(z.strictObject({ approve: z.boolean() }))) b: { approve: boolean }) { await this.invoices.decideBank(ctx, le, c, b.approve); }

  @Get('entities/:le/invoices') @Authenticated()
  list(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ kind: z.enum(['sales', 'purchase']).optional(), state: z.enum(['draft', 'issued']).optional(), party: code.optional() }))) q: { kind?: 'sales' | 'purchase'; state?: string; party?: string }) { return this.invoices.list(ctx, le, q); }
  @Post('entities/:le/invoices') @Authenticated()
  create(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(invoiceBody)) b: z.infer<typeof invoiceBody>) { return this.invoices.create(ctx, le, b); }
  @Get('invoices/:id') @Authenticated()
  get(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.invoices.get(ctx, id); }
  @Put('invoices/:id') @Authenticated() @HttpCode(204)
  async update(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(invoiceBody.extend({ expectedVersion: z.number().int() }))) b: z.infer<typeof invoiceBody> & { expectedVersion: number }) { await this.invoices.update(ctx, id, b); }
  @Post('invoices/:id/issue') @Authenticated() @HttpCode(200)
  issue(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: z.number().int() }))) b: { expectedVersion: number }) { return this.invoices.issue(ctx, id, b.expectedVersion); }
  /* F-9l (AU-10) */
  @Post('invoices/:id/discounts/:did/cancel') @Authenticated() @HttpCode(200)
  cancelDiscount(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Param('did', new ZodPipe(uuid)) did: string, @Body(new ZodPipe(z.strictObject({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(3).max(500) }))) b: { date: string; reason: string }) { return this.invoices.cancelDiscount(ctx, id, did, b); }
  /* F-9j (TR-07) */
  @Post('invoices/:id/discount') @Authenticated()
  discount(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), amount: z.string().regex(/^\d{1,20}(\.\d{1,4})?$/), account: z.string().trim().regex(/^\d{2,20}$/).nullable().optional(), note: z.string().trim().max(500).nullable().optional(), expectedVersion: z.number().int() }))) b: { date: string; amount: string; account?: string | null; note?: string | null; expectedVersion: number }) { return this.invoices.discount(ctx, id, b); }
  @Post('invoices/:id/credit-note') @Authenticated()
  credit(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ date, reason: z.string().trim().min(5).max(500), lines: z.array(z.strictObject({ index: z.number().int().min(0), quantity: dec })).min(1), subject: z.enum(['correction', 'return']).nullable().optional() }))) b: { date: string; reason: string; lines: { index: number; quantity: string }[]; subject?: 'correction' | 'return' | null }) { return this.invoices.creditNote(ctx, id, b); }

  @Post('entities/:le/allocations') @Authenticated() @HttpCode(204)
  async allocate(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ txnId: uuid, parts: z.array(z.strictObject({ invoiceId: uuid, amount: z.string().regex(/^\d{1,20}(\.\d{1,4})?$/) })).min(1).max(50) }))) b: { txnId: string; parts: { invoiceId: string; amount: string }[] }) { await this.invoices.allocate(ctx, le, b.txnId, b.parts); }

  @Get('entities/:le/aging') @Authenticated()
  aging(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ kind: z.enum(['sales', 'purchase']), at: date }))) q: { kind: 'sales' | 'purchase'; at: string }) { return this.invoices.aging(ctx, le, q.kind, q.at); }
}
