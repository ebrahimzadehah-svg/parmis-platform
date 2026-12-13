/* PC-x: the credit weights of the parts of works measured by place, and what each work has earned */
import { Body, Controller, Get, HttpCode, Inject, Param, Put } from '@nestjs/common';
import { idParam, type RequestContext } from '@pax/shared';
import { z } from 'zod';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ProgressCellService } from '../application/progress-cells';

const id = new ZodPipe(idParam);
const userOf = (ctx: RequestContext) => (ctx.actor.kind === 'user' ? ctx.actor.userId : '');
const weightsBody = z.strictObject({ weights: z.record(z.string().uuid(), z.number().min(0).max(100000)), reason: z.string().trim().max(500).nullable().optional(), expected: z.record(z.string().uuid(), z.number().nullable()).nullable().optional() });

@Controller('v1/project-controls/projects/:projectId/credit')
export class CreditController {
  constructor(@Inject(ProgressCellService) private readonly cells: ProgressCellService) {}

  @Get() @RequirePermission('project-controls.schedule.view')
  view(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) { return this.cells.view(ctx, projectId); }

  @Put(':workItemId') @RequirePermission('project-controls.schedule.manage') @HttpCode(204)
  async save(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('workItemId', id) workItemId: string, @Body(new ZodPipe(weightsBody)) b: z.infer<typeof weightsBody>) {
    await this.cells.saveWeights(ctx, projectId, workItemId, b.weights, b.reason ?? null, userOf(ctx), b.expected ?? null);
  }
}
