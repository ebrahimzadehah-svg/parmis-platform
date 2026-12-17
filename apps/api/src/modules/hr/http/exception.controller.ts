import { Body, Controller, Get, HttpCode, Inject, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ExceptionService } from '../application/exception.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ref = z.string().regex(/^(emp:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const listQuery = z.strictObject({ month: z.string().regex(/^(P\d{4}|\d{4})-\d{2}$/), view: z.enum(['mine', 'team', 'all']).default('mine'), settled: z.enum(['0', '1']).default('0') });
const explainBody = z.strictObject({ ref, date, text: z.string().trim().min(3).max(1000) });
const decideBody = z.strictObject({ ref, date, status: z.enum(['present', 'absent', 'sick', 'leave', 'mission', 'off']), hours: z.number().min(0).max(24).nullable(), reason: z.string().trim().min(5).max(500) });

/* Attendance exceptions (ADR-061): the service checks who may see, explain and decide */
@Controller('v1/hr/exceptions')
export class ExceptionController {
  constructor(@Inject(ExceptionService) private readonly exceptions: ExceptionService) {}

  @Get() @Authenticated()
  list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) { return this.exceptions.list(ctx, q.month, q.view, q.settled === '1'); }

  @Put('explanation') @Authenticated() @HttpCode(204)
  async explain(@Ctx() ctx: RequestContext, @Body(new ZodPipe(explainBody)) b: z.infer<typeof explainBody>) { await this.exceptions.explain(ctx, b.ref, b.date, b.text); }

  @Post('decision') @Authenticated() @HttpCode(204)
  async decide(@Ctx() ctx: RequestContext, @Body(new ZodPipe(decideBody)) b: z.infer<typeof decideBody>) { await this.exceptions.decide(ctx, b.ref, b.date, b.status, b.hours, b.reason); }
}
