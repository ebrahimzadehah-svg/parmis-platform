import { Controller, Get, Inject, Param } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { FinanceOverviewService } from '../application/overview.service';

/* The home of finance (ADR-078) */
@Controller('v1/finance/entities/:le/overview')
export class FinanceOverviewController {
  constructor(@Inject(FinanceOverviewService) private readonly overview: FinanceOverviewService) {}

  @Get() @Authenticated()
  get(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(z.string().uuid())) le: string) { return this.overview.overview(ctx, le); }
}
