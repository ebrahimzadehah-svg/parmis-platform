import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { FxRevaluationService } from '../application/fx-revaluation.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const acct = z.string().trim().regex(/^\d{2,20}$/);
const rate = z.strictObject({ currency: z.string().regex(/^[A-Z]{3}$/), date, rate: z.string().regex(/^\d{1,14}(\.\d{1,10})?$/), source: z.string().trim().max(200).nullable() });
const run = z.strictObject({ date, gainAccount: acct, lossAccount: acct });

/* Exchange rates and the revaluation of foreign-currency accounts (ADR-072) */
@Controller('v1/finance/entities/:le/fx')
export class FxRevaluationController {
  constructor(@Inject(FxRevaluationService) private readonly fx: FxRevaluationService) {}

  @Get() @Authenticated()
  rates(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.fx.rates(ctx, le); }
  @Post('rates') @Authenticated() @HttpCode(204)
  saveRate(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(rate)) b: z.infer<typeof rate>) { return this.fx.saveRate(ctx, le, b); }
  @Get('preview') @Authenticated()
  preview(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query('date', new ZodPipe(date)) d: string) { return this.fx.preview(ctx, le, d); }
  @Post('revalue') @Authenticated() @HttpCode(200)
  revalue(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(run)) b: z.infer<typeof run>) { return this.fx.run(ctx, le, b); }
}
