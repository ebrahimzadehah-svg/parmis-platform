/* Weekly work plans API (PC-9): the commitments of a week and its PPC. */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { closePlanBody, idParam, weeklyPlanBody, type ClosePlanBody, type RequestContext, type WeeklyPlanBody } from '@pax/shared';
import { z } from 'zod';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { PlanService } from '../application/plan.service';

const id = new ZodPipe(idParam);
const week = new ZodPipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/));
const userOf = (ctx: RequestContext) => (ctx.actor.kind === 'user' ? ctx.actor.userId : '');

@Controller('v1/project-controls/projects/:projectId/plans')
export class PlanController {
  constructor(@Inject(PlanService) private readonly plans: PlanService) {}

  @Get() @RequirePermission('project-controls.schedule.view')
  list(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) { return this.plans.list(ctx, projectId); }

  @Put(':week') @RequirePermission('project-controls.progress.update') @HttpCode(204)
  async commit(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('week', week) weekStart: string, @Body(new ZodPipe(weeklyPlanBody)) b: WeeklyPlanBody) {
    await this.plans.commit(ctx, projectId, weekStart, b, userOf(ctx));
  }

  @Post(':week/close') @RequirePermission('project-controls.progress.update') @HttpCode(204)
  async close(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('week', week) weekStart: string, @Body(new ZodPipe(closePlanBody)) b: ClosePlanBody) {
    await this.plans.close(ctx, projectId, weekStart, b, userOf(ctx));
  }
}
