import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { FixedAssetService } from '../application/fixed-asset.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const acct = z.string().trim().regex(/^\d{2,20}$/);
const money = z.string().regex(/^\d{1,20}(\.\d{1,4})?$/);
const asset = z.strictObject({
  code: z.string().trim().min(1).max(40), name: z.string().trim().min(2).max(200), category: z.string().trim().max(100).nullable(),
  assetAccount: acct, accumulatedAccount: acct.or(z.literal('')), expenseAccount: acct.or(z.literal('')), details: z.array(z.string().trim().max(20).nullable()).max(4),
  cost: money, residual: money, method: z.enum(['straight', 'declining', 'units']), unitsTotal: money.nullable().optional(), lifeMonths: z.number().int().min(1).max(1200).nullable(), rate: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).nullable(),
  inService: date, startRule: z.enum(['same', 'next']),
  /* F-10a */
  classId: uuid.nullable().optional(), tag: z.string().trim().max(40).nullable().optional(), depreciable: z.boolean().optional(), openingAccumulated: money.nullable().optional(), openingMonths: z.number().int().min(0).max(1200).nullable().optional(), depreciateFrom: date.nullable().optional(),
  custodian: z.string().trim().max(200).nullable().optional(), location: z.string().trim().max(200).nullable().optional(),
});
const assetClass = z.strictObject({ code: z.string().trim().min(1).max(20), name: z.string().trim().min(2).max(200), assetAccount: acct, accumulatedAccount: acct.nullable(), expenseAccount: acct.nullable(), depreciable: z.boolean(), method: z.enum(['straight', 'declining']).nullable(), lifeMonths: z.number().int().min(1).max(1200).nullable(), rate: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).nullable(), tagPrefix: z.string().trim().min(1).max(12), active: z.boolean().optional(), expectedVersion: z.number().int().optional() });
const move = z.strictObject({ date, custodian: z.string().trim().max(200).nullable().optional(), location: z.string().trim().max(200).nullable().optional(), details: z.array(z.string().trim().max(20).nullable()).max(4).nullable().optional(), note: z.string().trim().max(500).nullable().optional(), expectedVersion: z.number().int() });
const pasted = z.strictObject({ code: z.string().trim().min(1).max(40), name: z.string().trim().min(2).max(200), cls: z.string().trim().min(1).max(20), cost: money, accumulated: money, monthsUsed: z.number().int().min(0).max(1200), inService: date, custodian: z.string().trim().max(200).nullable(), location: z.string().trim().max(200).nullable() });
const opening = z.strictObject({ rows: z.array(pasted).min(1).max(500), depreciateFrom: date });
const detail = z.string().trim().max(40).nullable().optional();
const disposal = z.strictObject({ date, reason: z.enum(['sale', 'scrap', 'theft', 'fire', 'donation', 'exchange']).optional(), proceeds: money, proceedsAccount: acct.nullable(), proceedsDetail: detail, gainAccount: acct, lossAccount: acct, note: z.string().trim().max(1000).nullable().optional(), expectedVersion: z.number().int(),
  received: z.strictObject({ code: z.string().trim().min(1).max(40), name: z.string().trim().min(2).max(200), classId: uuid, value: money }).nullable().optional(),
  cash: z.strictObject({ amount: money, direction: z.enum(['in', 'out']), account: acct, detail }).nullable().optional() });
/* F-10b */
const improvement = z.strictObject({ date, amount: money, voucher: z.boolean(), creditAccount: acct.nullable(), creditDetail: detail, lifeAdd: z.number().int().min(0).max(600), note: z.string().trim().max(1000).nullable().optional(), expectedVersion: z.number().int() });
const change = z.strictObject({ date, method: z.enum(['straight', 'declining', 'units']), lifeMonths: z.number().int().min(1).max(1200).nullable(), rate: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).nullable(), units: money.nullable(), note: z.string().trim().max(1000).nullable().optional(), expectedVersion: z.number().int() });
const idle = z.strictObject({ from: date, note: z.string().trim().min(3).max(1000), expectedVersion: z.number().int() });
const reuse = z.strictObject({ date, expectedVersion: z.number().int() });
const units = z.strictObject({ periodEnd: date, units: money });

/* Fixed assets and depreciation (ADR-073) */
@Controller('v1/finance')
export class FixedAssetController {
  constructor(@Inject(FixedAssetService) private readonly assets: FixedAssetService) {}

  @Get('entities/:le/assets') @Authenticated()
  list(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.assets.list(ctx, le); }
  @Post('entities/:le/assets') @Authenticated()
  create(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(asset)) b: z.infer<typeof asset>) { return this.assets.create(ctx, le, b); }
  @Post('entities/:le/assets/depreciate') @Authenticated() @HttpCode(200)
  depreciate(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ through: date }))) b: { through: string }) { return this.assets.bookThrough(ctx, le, b.through); }
  @Post('entities/:le/asset-classes') @Authenticated()
  classAdd(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(assetClass)) b: z.infer<typeof assetClass>) { return this.assets.saveClass(ctx, le, null, b); }
  @Put('entities/:le/asset-classes/:id') @Authenticated()
  classSet(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(assetClass)) b: z.infer<typeof assetClass>) { return this.assets.saveClass(ctx, le, id, b); }
  @Post('entities/:le/assets/import') @Authenticated()
  importOpening(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(opening)) b: z.infer<typeof opening>) { return this.assets.importOpening(ctx, le, b); }
  @Post('assets/:id/move') @Authenticated() @HttpCode(200)
  move(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(move)) b: z.infer<typeof move>) { return this.assets.move(ctx, id, b); }
  @Post('assets/:id/improvements') @Authenticated()
  improve(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(improvement)) b: z.infer<typeof improvement>) { return this.assets.improve(ctx, id, b); }
  @Post('assets/:id/changes') @Authenticated()
  change(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(change)) b: z.infer<typeof change>) { return this.assets.change(ctx, id, b); }
  @Post('assets/:id/idle') @Authenticated()
  idle(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(idle)) b: z.infer<typeof idle>) { return this.assets.idle(ctx, id, b); }
  @Post('assets/:id/reuse') @Authenticated() @HttpCode(200)
  reuse(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(reuse)) b: z.infer<typeof reuse>) { return this.assets.reuse(ctx, id, b); }
  @Put('assets/:id/units') @Authenticated() @HttpCode(200)
  units(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(units)) b: z.infer<typeof units>) { return this.assets.setUnits(ctx, id, b); }
  @Get('assets/:id/card') @Authenticated()
  card(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.assets.card(ctx, id); }
  @Get('entities/:le/assets/rollforward') @Authenticated()
  rollForward(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ from: date, to: date }))) q: { from: string; to: string }) { return this.assets.rollForward(ctx, le, q.from, q.to); }
  @Post('assets/:id/dispose') @Authenticated() @HttpCode(200)
  dispose(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(disposal)) b: z.infer<typeof disposal>) { return this.assets.dispose(ctx, id, b); }
}
