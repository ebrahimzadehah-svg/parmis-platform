/* The CEO view of every project the caller may see (F-110). Each project is checked in the service. */
import { Controller, Get, Inject } from '@nestjs/common';
import type { RequestContext } from '@pax/shared';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { PortfolioService } from '../application/portfolio.service';

@Controller('v1/project-controls/portfolio')
export class PortfolioController {
  constructor(@Inject(PortfolioService) private readonly portfolio: PortfolioService) {}

  @Get() @RequirePermission('project-controls.schedule.view')
  get(@Ctx() ctx: RequestContext) { return this.portfolio.portfolio(ctx); }
}
