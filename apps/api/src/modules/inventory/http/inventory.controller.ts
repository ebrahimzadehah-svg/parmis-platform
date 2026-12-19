import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { DOC_KINDS, InventoryService } from '../application/inventory.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const code = z.string().trim().min(1).max(40);
const version = z.number().int();
const qty = z.number().positive().max(1e12);
const money = z.number().min(0).max(1e15);
const itemBody = z.strictObject({ unitTracked: z.boolean().optional(), heatTraced: z.boolean().optional(), code, name: z.string().trim().min(1).max(300), unit: z.string().trim().min(1).max(20), group: z.string().trim().max(60).nullable().optional(), stocked: z.boolean().optional(),
  taxCode: z.string().trim().max(20).nullable().optional(), reorder: z.strictObject({ dailyUse: z.number().min(0).max(1e9), leadDays: z.number().int().min(0).max(3650), safetyDays: z.number().int().min(0).max(3650) }).nullable().optional() });
const whBody = z.strictObject({ legalEntityId: uuid, projectId: uuid.nullable().optional(), code, name: z.string().trim().min(1).max(200), kind: z.enum(['central', 'site', 'transit', 'quarantine', 'consigned']), keepers: z.array(uuid).max(50).optional() });
/* INV-x: the units of a line of an item tracked by unit: new units on a receipt, named units otherwise */
const unitIn = z.strictObject({ serial: z.string().trim().min(1).max(60), qty, marksStart: z.number().min(0).max(1e7).nullable().optional(), countsDown: z.boolean().nullable().optional(), maker: z.string().trim().max(120).nullable().optional(), batch: z.string().trim().max(60).nullable().optional(), certificate: z.string().trim().max(120).nullable().optional(), heat: z.string().trim().max(60).nullable().optional(), mark: z.string().trim().max(80).nullable().optional() });
const unitOut = z.strictObject({ unitId: uuid, qty, reservationId: uuid.nullable().optional() });
const lineUnits = z.strictObject({ in: z.array(unitIn).max(200).nullable().optional(), out: z.array(unitOut).max(200).nullable().optional() });
const line = z.strictObject({ itemId: uuid, qty, unitCost: money.nullable().optional(), orderLineId: uuid.nullable().optional(), sourceLineId: uuid.nullable().optional(), note: z.string().trim().max(500).nullable().optional(), units: lineUnits.nullable().optional() });
const docFields = { warehouseId: uuid, kind: z.enum(DOC_KINDS as unknown as [string, ...string[]]), docDate: date, toWarehouseId: uuid.nullable().optional(), projectId: uuid.nullable().optional(), activityId: uuid.nullable().optional(),
  partyCode: z.string().trim().max(40).nullable().optional(), partyName: z.string().trim().max(200).nullable().optional(), deliveryRef: z.string().trim().max(100).nullable().optional(), reason: z.string().trim().max(1000).nullable().optional(),
  note: z.string().trim().max(4000).nullable().optional(), orderId: uuid.nullable().optional(), lines: z.array(line).min(1).max(500) };
export const docBody = z.strictObject(docFields);
const docUpdate = z.strictObject({ ...docFields, expectedVersion: version });
const versionBody = z.strictObject({ expectedVersion: version });
const reverseBody = z.strictObject({ reason: z.string().trim().min(5).max(1000), expectedVersion: version });
/* AUD-RD #20: a cut in whole millimetres, a quality decision, a certificate with the heats it covers, a revocation */
const mm = z.number().int().min(0).max(1e9);
const piece = z.strictObject({ serial: z.string().trim().min(1).max(60), mm: mm.min(1), mark: z.string().trim().max(80).nullable().optional(), markVerified: z.boolean() });
const cutBody = z.strictObject({ children: z.array(piece).min(1).max(50), remnant: piece.nullable().optional(), kerfMm: mm, scrapMm: mm, cutOn: date, note: z.string().trim().max(300).nullable().optional() });
const qualityBody = z.strictObject({ to: z.enum(['released', 'hold', 'rejected']), reason: z.string().trim().max(500).nullable().optional() });
const certBody = z.strictObject({ legalEntityId: uuid, fileId: uuid.nullable().optional(), issuer: z.string().trim().min(1).max(120), number: z.string().trim().min(1).max(80), revision: z.string().trim().max(20).nullable().optional(), type: z.string().trim().max(40).nullable().optional(), issuedOn: date.nullable().optional(),
  sha256: z.string().regex(/^[0-9a-fA-F]{64}$/).nullable().optional(), heats: z.array(z.strictObject({ maker: z.string().trim().max(120).nullable().optional(), heatNo: z.string().trim().min(1).max(60), grade: z.string().trim().max(60).nullable().optional() })).min(1).max(200) });

/* Inventory (INVENTORY-PURCHASING.md): the service checks the rights at the warehouse's place */
@Controller('v1/inventory')
export class InventoryController {
  constructor(@Inject(InventoryService) private readonly inv: InventoryService) {}

  /* INV-x: the units of a warehouse (a cable drum with its length left, reserved and free), one unit, and reservations */
  @Get('units') @Authenticated()
  units(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ warehouseId: uuid, itemId: uuid.optional(), withEmpty: z.enum(['true', 'false']).optional() }))) q: { warehouseId: string; itemId?: string; withEmpty?: string }) { return this.inv.unitsOf(ctx, { warehouseId: q.warehouseId, itemId: q.itemId ?? null, withEmpty: q.withEmpty === 'true' }); }
  @Get('units/:id') @Authenticated()
  unit(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.inv.unit(ctx, id); }
  @Post('units/:id/reservations') @Authenticated() @HttpCode(201)
  reserve(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ qty, owner: z.strictObject({ module: z.string().trim().min(1).max(40), type: z.string().trim().min(1).max(40), id: uuid, ref: z.string().trim().max(80).nullable().optional() }), note: z.string().trim().max(300).nullable().optional() }))) b: { qty: number; owner: { module: string; type: string; id: string; ref?: string | null }; note?: string | null }) { return this.inv.reserve(ctx, id, b); }
  @Post('reservations/:id/release') @Authenticated() @HttpCode(204)
  async release(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { await this.inv.releaseReservation(ctx, id); }
  /* AUD-RD #20 (MAT-1): cut a unit, its quality, its transferred mark; certificates, their impact and revocation */
  @Post('units/:id/cut') @Authenticated() @HttpCode(201)
  cut(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(cutBody)) b: z.infer<typeof cutBody>) { return this.inv.cutUnit(ctx, id, b); }
  @Post('units/:id/quality') @Authenticated()
  quality(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(qualityBody)) b: z.infer<typeof qualityBody>) { return this.inv.setUnitQuality(ctx, id, b); }
  @Post('units/:id/mark-verified') @Authenticated() @HttpCode(204)
  async markVerified(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { await this.inv.verifyUnitMark(ctx, id); }
  @Get('certificates') @Authenticated()
  certificates(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ legalEntityId: uuid }))) q: { legalEntityId: string }) { return this.inv.certificates(ctx, q.legalEntityId); }
  @Post('certificates') @Authenticated() @HttpCode(201)
  saveCertificate(@Ctx() ctx: RequestContext, @Body(new ZodPipe(certBody)) b: z.infer<typeof certBody>) { return this.inv.saveCertificate(ctx, b); }
  @Get('certificates/:id/files/:fileId') @Authenticated()
  async certificateFile(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Param('fileId', new ZodPipe(uuid)) fileId: string, @Res() reply: { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown }) {
    const f = await this.inv.certificateFile(ctx, id, fileId);
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }
  @Get('certificates/:id/impact') @Authenticated()
  impact(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.inv.certificateImpact(ctx, id); }
  @Post('certificates/:id/revoke') @Authenticated()
  revoke(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ reason: z.string().trim().min(5).max(500) }))) b: { reason: string }) { return this.inv.revokeCertificate(ctx, id, b); }
  @Get('places') @Authenticated()
  places(@Ctx() ctx: RequestContext) { return this.inv.places(ctx); }
  @Get('items') @Authenticated()
  items(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ search: z.string().max(100).optional() }))) q: { search?: string }) { return this.inv.items(ctx, q); }
  @Post('items') @Authenticated() @HttpCode(201)
  createItem(@Ctx() ctx: RequestContext, @Body(new ZodPipe(itemBody)) b: z.infer<typeof itemBody>) { return this.inv.saveItem(ctx, null, b); }
  @Put('items/:id') @Authenticated()
  updateItem(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(itemBody.extend({ expectedVersion: version }))) b: z.infer<typeof itemBody> & { expectedVersion: number }) { return this.inv.saveItem(ctx, id, b); }

  @Get('warehouses') @Authenticated()
  warehouses(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ legalEntityId: uuid.optional() }))) q: { legalEntityId?: string }) { return this.inv.warehouses(ctx, q); }
  @Post('warehouses') @Authenticated() @HttpCode(201)
  createWarehouse(@Ctx() ctx: RequestContext, @Body(new ZodPipe(whBody)) b: z.infer<typeof whBody>) { return this.inv.saveWarehouse(ctx, null, b); }
  @Put('warehouses/:id') @Authenticated()
  updateWarehouse(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(whBody.extend({ expectedVersion: version }))) b: z.infer<typeof whBody> & { expectedVersion: number }) { return this.inv.saveWarehouse(ctx, id, b); }
  @Get('warehouses/:id/stock') @Authenticated()
  stock(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.inv.stock(ctx, id); }
  @Get('warehouses/:id/items/:item/card') @Authenticated()
  card(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Param('item', new ZodPipe(uuid)) item: string) { return this.inv.card(ctx, id, item); }
  @Get('warehouses/:id/open-orders') @Authenticated()
  openOrders(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.inv.openOrders(ctx, id); }
  @Get('warehouses/:id/documents') @Authenticated()
  documents(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.inv.documents(ctx, { warehouseId: id }); }

  @Post('documents') @Authenticated() @HttpCode(201)
  createDocument(@Ctx() ctx: RequestContext, @Body(new ZodPipe(docBody)) b: z.infer<typeof docBody>) { return this.inv.createDocument(ctx, b as never); }
  @Get('documents/:id') @Authenticated()
  document(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.inv.document(ctx, id); }
  @Put('documents/:id') @Authenticated()
  updateDocument(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(docUpdate)) b: z.infer<typeof docUpdate>) { return this.inv.updateDocument(ctx, id, b as never); }
  @Post('documents/:id/post') @Authenticated()
  post(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(versionBody)) b: { expectedVersion: number }) { return this.inv.post(ctx, id, b.expectedVersion); }
  @Post('documents/:id/cancel') @Authenticated() @HttpCode(204)
  cancel(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(versionBody)) b: { expectedVersion: number }) { return this.inv.cancelDraft(ctx, id, b.expectedVersion); }
  @Post('documents/:id/reverse') @Authenticated()
  reverse(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(reverseBody)) b: z.infer<typeof reverseBody>) { return this.inv.reverse(ctx, id, b); }
}
