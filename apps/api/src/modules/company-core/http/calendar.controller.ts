/* Work calendars (ADR-047): read by every member (deadlines are shown in them), changed by the company's or the unit's managers */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Put } from '@nestjs/common';
import { idParam, workCalendarBody, type RequestContext, type WorkCalendarBody } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { CalendarService } from '../application/calendar.service';

const id = new ZodPipe(idParam);

@Controller('v1/company-core/calendars')
export class CalendarController {
  constructor(@Inject(CalendarService) private readonly calendars: CalendarService) {}

  @Get() @Authenticated()
  list(@Ctx() ctx: RequestContext) { return this.calendars.list(ctx); }

  @Put('company') @Authenticated() @HttpCode(204)
  async company(@Ctx() ctx: RequestContext, @Body(new ZodPipe(workCalendarBody)) b: WorkCalendarBody) { await this.calendars.set(ctx, null, b); }

  @Put('units/:id') @Authenticated() @HttpCode(204)
  async unit(@Ctx() ctx: RequestContext, @Param('id', id) uid: string, @Body(new ZodPipe(workCalendarBody)) b: WorkCalendarBody) { await this.calendars.set(ctx, uid, b); }

  @Delete('units/:id') @Authenticated() @HttpCode(204)
  async removeUnit(@Ctx() ctx: RequestContext, @Param('id', id) uid: string) { await this.calendars.remove(ctx, uid); }
}
