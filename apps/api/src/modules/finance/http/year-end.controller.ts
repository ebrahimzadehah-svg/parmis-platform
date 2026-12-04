import { Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { YearEndService } from '../application/year-end.service';

const uuid = z.string().uuid();

/* Closing a fiscal year and opening the next (ADR-071) */
@Controller('v1/finance/entities/:le/years/:year/closing')
export class YearEndController {
  constructor(@Inject(YearEndService) private readonly ye: YearEndService) {}

  @Get() @Authenticated()
  status(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(uuid)) year: string) { return this.ye.status(ctx, le, year); }
  @Post('prepare') @Authenticated() @HttpCode(200)
  prepare(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(uuid)) year: string) { return this.ye.prepare(ctx, le, year); }
  @Post('withdraw') @Authenticated() @HttpCode(204)
  withdraw(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(uuid)) year: string) { return this.ye.withdraw(ctx, le, year); }
  @Post('close') @Authenticated() @HttpCode(204)
  close(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('year', new ZodPipe(uuid)) year: string) { return this.ye.close(ctx, le, year); }
}
