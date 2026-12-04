import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ProjectPnlService } from '../application/project-pnl.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/* Profit and loss per project (ADR-075) */
@Controller('v1/finance/entities/:le/project-pnl')
export class ProjectPnlController {
  constructor(@Inject(ProjectPnlService) private readonly pnl: ProjectPnlService) {}

  @Get() @Authenticated()
  report(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(z.string().uuid())) le: string, @Query(new ZodPipe(z.strictObject({ from: date, to: date }))) q: { from: string; to: string }) { return this.pnl.report(ctx, le, q.from, q.to); }
}
