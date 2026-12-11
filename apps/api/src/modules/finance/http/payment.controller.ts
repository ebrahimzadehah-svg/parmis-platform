import { Body, Controller, Get, Header, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { PaymentService } from '../application/payment.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const requestBody = z.strictObject({ partyCode: z.string().trim().min(1).max(20), partyAccount: z.string().trim().regex(/^\d{2,20}$/), amount: z.string().regex(/^\d{1,20}(\.\d{1,4})?$/), dueDate: date, reason: z.string().trim().min(3).max(500), invoiceIds: z.array(uuid).max(50) });

/* F-9k: a batch names its requests (each paid in full of what is left) or its lines (the stage of each paid now) */
const batchBody = z.strictObject({ treasuryId: uuid, requestIds: z.array(uuid).min(1).max(500).optional(), lines: z.array(z.strictObject({ requestId: uuid, amount: z.string().regex(/^\d{1,20}(\.\d{1,4})?$/).nullable().optional() })).min(1).max(500).optional(), overrideReason: z.string().trim().max(500).nullable().optional() }).refine((b) => !!b.requestIds !== !!b.lines, { message: 'requestIds or lines' });

/* Payment requests and batches (ADR-068): the service checks requester, approver and payer */
@Controller('v1/finance')
export class PaymentController {
  constructor(@Inject(PaymentService) private readonly payments: PaymentService) {}

  @Get('entities/:le/payment-requests') @Authenticated()
  list(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ state: z.enum(['submitted', 'approved', 'rejected', 'batched', 'paid']).optional() }))) q: { state?: string }) { return this.payments.requests(ctx, le, q.state); }
  @Post('entities/:le/payment-requests') @Authenticated()
  request(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(requestBody)) b: z.infer<typeof requestBody>) { return this.payments.request(ctx, le, b); }
  @Post('payment-requests/:id/decide') @Authenticated() @HttpCode(204)
  async decide(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ approve: z.boolean(), reason: z.string().trim().max(500).nullable(), expectedVersion: z.number().int() }))) b: { approve: boolean; reason: string | null; expectedVersion: number }) { await this.payments.decide(ctx, id, b.approve, b.reason, b.expectedVersion); }

  @Get('entities/:le/payment-batches') @Authenticated()
  batches(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.payments.batches(ctx, le); }
  @Post('entities/:le/payment-batches') @Authenticated()
  createBatch(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(batchBody)) b: z.infer<typeof batchBody>) { return this.payments.createBatch(ctx, le, b); }
  /* F-9k (TR-28): an approver holds or releases a request */
  @Post('payment-requests/:id/hold') @Authenticated() @HttpCode(204)
  async hold(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ hold: z.boolean(), reason: z.string().trim().max(500).nullable().optional(), expectedVersion: z.number().int() }))) b: { hold: boolean; reason?: string | null; expectedVersion: number }) { await this.payments.hold(ctx, id, b); }
  @Get('payment-batches/:id/file') @Authenticated() @Header('content-type', 'text/csv; charset=utf-8')
  file(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.payments.exportFile(ctx, id); }
  @Post('payment-batches/:id/paid') @Authenticated() @HttpCode(200)
  paid(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ date, expectedVersion: z.number().int() }))) b: { date: string; expectedVersion: number }) { return this.payments.markPaid(ctx, id, b); }
}
