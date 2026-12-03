import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { BalanceService } from '../application/balance.service';
import { LeaveService } from '../application/leave.service';

const viewQuery = z.strictObject({ view: z.enum(['mine', 'team', 'all']).default('mine') });
const personRef = z.string().regex(/^(emp:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const policyBody = z.strictObject({ annualDays: z.number().min(0).max(366), accrual: z.enum(['monthly', 'yearly']), countHolidays: z.boolean(), enforce: z.enum(['warn', 'block']), expectedVersion: z.number().int().min(0) });
const adjustBody = z.strictObject({ person: personRef, type: z.string().regex(/^[a-z][a-z0-9-]{0,29}$/), days: z.number().min(-366).max(366).refine((x) => x !== 0), kind: z.enum(['opening', 'adjustment']), reason: z.string().trim().min(3).max(500) });

/* The leave register (ADR-056): the service decides what each person may see */
@Controller('v1/staff')
export class LeaveController {
  constructor(@Inject(LeaveService) private readonly leave: LeaveService, @Inject(BalanceService) private readonly balance: BalanceService) {}

  @Get('leave') @Authenticated()
  list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(viewQuery)) q: z.infer<typeof viewQuery>) { return this.leave.list(ctx, q.view); }

  /* ADR-057 H-1: a person's balance (themselves, their manager, HR) */
  @Get('leave/balance') @Authenticated()
  one(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ person: personRef.optional() }))) q: { person?: string }) {
    return this.balance.balance(ctx, q.person ?? (ctx.actor.kind === 'user' ? ctx.actor.userId : ''));
  }

  @Get('leave/balances') @Authenticated()
  async all(@Ctx() ctx: RequestContext) { const r = await this.balance.balances(ctx); return r; }

  @Get('leave/policies') @Authenticated()
  policies(@Ctx() ctx: RequestContext) { return this.balance.listPolicies(ctx); }

  @Put('leave/policies/:type') @Authenticated() @HttpCode(204)
  async setPolicy(@Ctx() ctx: RequestContext, @Param('type', new ZodPipe(z.string().regex(/^[a-z][a-z0-9-]{0,29}$/))) type: string, @Body(new ZodPipe(policyBody)) b: z.infer<typeof policyBody>) { await this.balance.setPolicy(ctx, type, b); }

  @Post('leave/adjustments') @Authenticated() @HttpCode(204)
  async adjust(@Ctx() ctx: RequestContext, @Body(new ZodPipe(adjustBody)) b: z.infer<typeof adjustBody>) { await this.balance.adjust(ctx, b); }
}
