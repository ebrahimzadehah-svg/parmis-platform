import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { BudgetService } from '../application/budget.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const money = z.string().regex(/^\d{1,20}(\.\d{1,4})?$/);
const line = z.strictObject({ account: z.string().trim().regex(/^\d{2,20}$/), project: z.string().trim().min(1).max(20).nullable(), annual: money.nullable(), amounts: z.array(money).min(1).max(24).nullable() });

/* Budgets and budget against actual (ADR-076) */
@Controller('v1/finance')
export class BudgetController {
  constructor(@Inject(BudgetService) private readonly budgets: BudgetService) {}

  @Get('entities/:le/budgets') @Authenticated()
  list(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.budgets.list(ctx, le); }
  @Post('entities/:le/budgets') @Authenticated()
  create(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ fiscalYearId: uuid, name: z.string().trim().min(2).max(120) }))) b: { fiscalYearId: string; name: string }) { return this.budgets.create(ctx, le, b); }
  @Get('budgets/:id') @Authenticated()
  get(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.budgets.get(ctx, id); }
  @Put('budgets/:id/lines') @Authenticated() @HttpCode(204)
  saveLines(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ lines: z.array(line).max(500), expectedVersion: z.number().int() }))) b: { lines: z.infer<typeof line>[]; expectedVersion: number }) { return this.budgets.saveLines(ctx, id, b); }
  @Post('budgets/:id/approve') @Authenticated() @HttpCode(204)
  approve(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: z.number().int() }))) b: { expectedVersion: number }) { return this.budgets.approve(ctx, id, b.expectedVersion); }
  @Post('budgets/:id/revise') @Authenticated()
  revise(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ reason: z.string().trim().min(5).max(500) }))) b: { reason: string }) { return this.budgets.revise(ctx, id, b.reason); }
  @Get('budgets/:id/compare') @Authenticated()
  compare(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ through: date }))) q: { through: string }) { return this.budgets.compare(ctx, id, q.through); }
}
