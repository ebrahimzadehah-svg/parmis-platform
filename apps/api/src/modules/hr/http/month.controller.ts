import { Body, Controller, Get, Header, HttpCode, Inject, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { MonthService } from '../application/month.service';

/* ADR-097 (HR-1): a Gregorian month or a Persian one (P1405-09) */
const month = z.string().regex(/^(P\d{4}|\d{4})-\d{2}$/);
const ref = z.string().regex(/^(emp:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

/* Monthly time records (ADR-059): the service checks who may approve, lock and export */
@Controller('v1/hr/months')
export class MonthController {
  constructor(@Inject(MonthService) private readonly months: MonthService) {}

  /* ADR-097 (HR-1): the company's HR calendar and current month */
  @Get('calendar') @Authenticated()
  calendar(@Ctx() ctx: RequestContext) { return this.months.calendar(ctx); }

  @Get() @Authenticated()
  list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ month, view: z.enum(['mine', 'team', 'all']).default('mine') }))) q: { month: string; view: 'mine' | 'team' | 'all' }) { return this.months.list(ctx, q.month, q.view); }

  @Post('approve') @Authenticated() @HttpCode(204)
  async approve(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ month, person: ref }))) b: { month: string; person: string }) { await this.months.approve(ctx, b.month, b.person); }

  /* ADR-074: an approval made by mistake is withdrawn, with its reason, before HR certifies the month */
  @Post('withdraw') @Authenticated() @HttpCode(204)
  async withdraw(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ month, person: ref, reason: z.string().trim().min(5).max(500) }))) b: { month: string; person: string; reason: string }) { await this.months.withdraw(ctx, b.month, b.person, b.reason); }

  @Post('lock') @Authenticated() @HttpCode(204)
  async lock(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ month }))) b: { month: string }) { await this.months.lock(ctx, b.month); }

  @Post('unlock') @Authenticated() @HttpCode(204)
  async unlock(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ month, reason: z.string().trim().min(5).max(500) }))) b: { month: string; reason: string }) { await this.months.unlock(ctx, b.month, b.reason); }

  /* ADR-062 stage 2: HR certifies a month for payroll */
  @Post('certify') @Authenticated() @HttpCode(204)
  async certify(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ month, person: ref }))) b: { month: string; person: string }) { await this.months.certify(ctx, b.month, b.person); }

  @Get('exports') @Authenticated()
  exports(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ month }))) q: { month: string }) { return this.months.exports(ctx, q.month); }

  /* the locked month for payroll */
  @Get('export') @Authenticated() @Header('content-type', 'text/csv; charset=utf-8')
  export(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ month }))) q: { month: string }) { return this.months.export(ctx, q.month); }
}
