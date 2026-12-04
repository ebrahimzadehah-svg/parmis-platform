import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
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
  assetAccount: acct, accumulatedAccount: acct, expenseAccount: acct, details: z.array(z.string().trim().max(20).nullable()).max(4),
  cost: money, residual: money, method: z.enum(['straight', 'declining']), lifeMonths: z.number().int().min(1).max(1200).nullable(), rate: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).nullable(),
  inService: date, startRule: z.enum(['same', 'next']),
});
const disposal = z.strictObject({ date, proceeds: money, proceedsAccount: acct.nullable(), gainAccount: acct, lossAccount: acct, expectedVersion: z.number().int() });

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
  @Post('assets/:id/dispose') @Authenticated() @HttpCode(200)
  dispose(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(disposal)) b: z.infer<typeof disposal>) { return this.assets.dispose(ctx, id, b); }
}
