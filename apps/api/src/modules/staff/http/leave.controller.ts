import { Controller, Get, Inject, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { LeaveService } from '../application/leave.service';

const viewQuery = z.strictObject({ view: z.enum(['mine', 'team', 'all']).default('mine') });

/* The leave register (ADR-056): the service decides what each person may see */
@Controller('v1/staff')
export class LeaveController {
  constructor(@Inject(LeaveService) private readonly leave: LeaveService) {}

  @Get('leave') @Authenticated()
  list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(viewQuery)) q: z.infer<typeof viewQuery>) { return this.leave.list(ctx, q.view); }
}
