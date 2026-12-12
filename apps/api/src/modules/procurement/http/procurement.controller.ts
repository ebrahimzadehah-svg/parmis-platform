import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ProcurementService } from '../application/procurement.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const version = z.number().int();
const text = (m: number) => z.string().trim().max(m);
const reqLine = z.strictObject({ itemId: uuid.nullable().optional(), description: text(500).min(1), unit: text(20).min(1), qty: z.number().positive().max(1e12) });
const reqFields = { legalEntityId: uuid, projectId: uuid.nullable().optional(), neededOn: date.nullable().optional(), note: text(4000).nullable().optional(), lines: z.array(reqLine).min(1).max(300) };
const reqBody = z.strictObject(reqFields);
const reqUpdate = z.strictObject({ ...reqFields, expectedVersion: version });
const orderLine = z.strictObject({ id: uuid.nullable().optional(), itemId: uuid.nullable().optional(), description: text(500).min(1), unit: text(20).min(1), qty: z.number().positive().max(1e12), unitPrice: z.number().min(0).max(1e15), requisitionLineId: uuid.nullable().optional() });
const orderFields = { legalEntityId: uuid, projectId: uuid.nullable().optional(), supplierCode: text(40).min(1), supplierName: text(200).nullable().optional(), currency: z.string().regex(/^[A-Z]{3}$/), deliveryOn: date.nullable().optional(),
  terms: text(1000).nullable().optional(), note: text(4000).nullable().optional(), lines: z.array(orderLine).min(1).max(500) };
const orderBody = z.strictObject(orderFields);
const orderUpdate = z.strictObject({ ...orderFields, expectedVersion: version });
const versionBody = z.strictObject({ expectedVersion: version });
const decideBody = z.strictObject({ approve: z.boolean(), note: text(1000).nullable().optional(), expectedVersion: version });
const reviseBody = z.strictObject({ reason: text(1000).min(5), expectedVersion: version });

/* Procurement (INVENTORY-PURCHASING.md): the service checks the rights at the place of each requisition and order */
@Controller('v1/procurement')
export class ProcurementController {
  constructor(@Inject(ProcurementService) private readonly prc: ProcurementService) {}

  @Get('places') @Authenticated()
  places(@Ctx() ctx: RequestContext) { return this.prc.places(ctx); }
  @Get('requisitions') @Authenticated()
  requisitions(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ state: z.string().max(12).optional() }))) q: { state?: string }) { return this.prc.requisitions(ctx, q); }
  @Post('requisitions') @Authenticated() @HttpCode(201)
  createRequisition(@Ctx() ctx: RequestContext, @Body(new ZodPipe(reqBody)) b: z.infer<typeof reqBody>) { return this.prc.createRequisition(ctx, b); }
  @Get('requisitions/:id') @Authenticated()
  requisition(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.prc.requisition(ctx, id); }
  @Put('requisitions/:id') @Authenticated()
  updateRequisition(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(reqUpdate)) b: z.infer<typeof reqUpdate>) { return this.prc.updateRequisition(ctx, id, b); }
  @Post('requisitions/:id/submit') @Authenticated()
  submitRequisition(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(versionBody)) b: { expectedVersion: number }) { return this.prc.submitRequisition(ctx, id, b.expectedVersion); }
  @Post('requisitions/:id/decide') @Authenticated() @HttpCode(204)
  decideRequisition(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(decideBody)) b: z.infer<typeof decideBody>) { return this.prc.decideRequisition(ctx, id, b); }

  @Get('orders') @Authenticated()
  orders(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ projectId: uuid.optional() }))) q: { projectId?: string }) { return this.prc.orders(ctx, q); }
  @Post('orders') @Authenticated() @HttpCode(201)
  createOrder(@Ctx() ctx: RequestContext, @Body(new ZodPipe(orderBody)) b: z.infer<typeof orderBody>) { return this.prc.createOrder(ctx, b); }
  @Get('orders/:id') @Authenticated()
  order(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.prc.order(ctx, id); }
  @Put('orders/:id') @Authenticated()
  updateOrder(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(orderUpdate)) b: z.infer<typeof orderUpdate>) { return this.prc.updateOrder(ctx, id, b); }
  @Post('orders/:id/submit') @Authenticated()
  submitOrder(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(versionBody)) b: { expectedVersion: number }) { return this.prc.submitOrder(ctx, id, b.expectedVersion); }
  @Post('orders/:id/revise') @Authenticated() @HttpCode(204)
  reviseOrder(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(reviseBody)) b: z.infer<typeof reviseBody>) { return this.prc.reviseOrder(ctx, id, b); }
  @Post('orders/:id/cancel') @Authenticated() @HttpCode(204)
  cancelOrder(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(versionBody)) b: { expectedVersion: number }) { return this.prc.cancelOrder(ctx, id, b.expectedVersion); }
}
