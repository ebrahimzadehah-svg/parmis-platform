import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ClockService } from '../application/clock.service';

const col = z.number().int().min(1).max(50);
const mapping = z.strictObject({
  delimiter: z.enum([',', ';', '\t']), header: z.boolean(),
  badgeColumn: col, dateColumn: col, timeColumn: col, directionColumn: col.nullable(),
  dateFormat: z.enum(['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY/MM/DD', 'DD.MM.YYYY']),
  inCode: z.string().max(20).nullable(), outCode: z.string().max(20).nullable(),
  timeZone: z.string().min(1).max(60),
});
/* the file's text travels in the JSON body (the body limit, 1 MB, is about a month of a few hundred people) */
const fileBody = z.strictObject({ fileName: z.string().min(1).max(200), text: z.string().min(1).max(1_000_000), mapping });
const ref = z.string().regex(/^(emp:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const badgeBody = z.strictObject({ badge: z.string().trim().min(1).max(60), ref: ref.nullable() });
const uuid = z.string().uuid();

/* Time-clock file import (ADR-060): every route needs hr.clock.import (checked by the service) */
@Controller('v1/hr/clock')
export class ClockController {
  constructor(@Inject(ClockService) private readonly clock: ClockService) {}

  @Post('preview') @Authenticated() @HttpCode(200)
  preview(@Ctx() ctx: RequestContext, @Body(new ZodPipe(fileBody)) b: z.infer<typeof fileBody>) { return this.clock.preview(ctx, b.text, b.mapping); }

  @Post('imports') @Authenticated()
  import(@Ctx() ctx: RequestContext, @Body(new ZodPipe(fileBody)) b: z.infer<typeof fileBody>) { return this.clock.import(ctx, b.fileName, b.text, b.mapping); }

  @Get('imports') @Authenticated()
  imports(@Ctx() ctx: RequestContext) { return this.clock.imports(ctx); }

  @Get('imports/:id/rejects') @Authenticated()
  rejects(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.clock.rejectsOf(ctx, id); }

  @Get('badges') @Authenticated()
  badges(@Ctx() ctx: RequestContext) { return this.clock.badges(ctx); }

  @Put('badges') @Authenticated() @HttpCode(204)
  async setBadge(@Ctx() ctx: RequestContext, @Body(new ZodPipe(badgeBody)) b: z.infer<typeof badgeBody>) { await this.clock.setBadge(ctx, b.badge, b.ref); }
}
