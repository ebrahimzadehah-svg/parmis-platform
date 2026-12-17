import { Body, Controller, Get, HttpCode, Inject, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { AttendanceService } from '../application/attendance.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ref = z.string().regex(/^(emp:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const sheetBody = z.strictObject({ date, lines: z.array(z.strictObject({ ref, kind: z.enum(['present', 'absent', 'sick']), hours: z.number().min(0).max(24).nullable() })).max(2000) });
const monthQuery = z.strictObject({ month: z.string().regex(/^(P\d{4}|\d{4})-\d{2}$/), view: z.enum(['mine', 'team', 'all']).default('mine') });

/* Daily attendance (ADR-058): the service checks hr.attendance.view / manage and who may see whom */
@Controller('v1/hr/attendance')
export class AttendanceController {
  constructor(@Inject(AttendanceService) private readonly attendance: AttendanceService) {}

  @Get('month') @Authenticated()
  month(@Ctx() ctx: RequestContext, @Query(new ZodPipe(monthQuery)) q: z.infer<typeof monthQuery>) { return this.attendance.month(ctx, q.month, q.view); }

  @Get('sheet') @Authenticated()
  sheet(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ date }))) q: { date: string }) { return this.attendance.sheet(ctx, q.date); }

  @Put('sheet') @Authenticated() @HttpCode(204)
  async save(@Ctx() ctx: RequestContext, @Body(new ZodPipe(sheetBody)) b: z.infer<typeof sheetBody>) { await this.attendance.saveSheet(ctx, b.date, b.lines); }
}
