import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { AmortizationService } from '../application/amortization.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const acct = z.string().trim().regex(/^\d{2,20}$/);
const body = z.strictObject({ kind: z.enum(['expense', 'income']), description: z.string().trim().min(3).max(300), total: z.string().regex(/^\d{1,20}(\.\d{1,4})?$/), periods: z.number().int().min(2).max(120), startDate: date, balanceAccount: acct, resultAccount: acct, details: z.array(z.string().trim().max(20).nullable()).max(4) });

/* Amortization of prepaid expenses and deferred income (ADR-069) */
@Controller('v1/finance/entities/:le/amortizations')
export class AmortizationController {
  constructor(@Inject(AmortizationService) private readonly amort: AmortizationService) {}

  @Get() @Authenticated()
  list(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.amort.list(ctx, le); }
  @Post() @Authenticated()
  create(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(body)) b: z.infer<typeof body>) { return this.amort.create(ctx, le, b); }
  @Post('book') @Authenticated() @HttpCode(200)
  book(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ through: date }))) b: { through: string }) { return this.amort.bookThrough(ctx, le, b.through); }
}
