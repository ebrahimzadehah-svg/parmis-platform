/* Project controls API (API_STRATEGY: /api/v1/project-controls/...). Thin: validation and mapping; access on the project
   is decided in the service. The module entitlement is checked by the kernel guard for every route (manifest). */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import {
  baselineResponseBody, closePeriodBody, progressDecisionBody, progressPolicyBody, type ProgressDecisionBody, type ProgressPolicyBody, createBaselineBody, idParam, reopenPeriodBody, type ClosePeriodBody, type ReopenPeriodBody, saveProgressBody, saveScheduleBody, type BaselineResponseBody, type CreateBaselineBody, type RequestContext, type SaveProgressBody, type SaveScheduleBody,
} from '@pax/shared';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { PeriodService } from '../application/period.service';
import { ScheduleService } from '../application/schedule.service';

const id = new ZodPipe(idParam);
const userOf = (ctx: RequestContext) => (ctx.actor.kind === 'user' ? ctx.actor.userId : '');

@Controller('v1/project-controls')
export class ScheduleController {
  constructor(@Inject(ScheduleService) private readonly schedules: ScheduleService, @Inject(PeriodService) private readonly periods: PeriodService) {}

  /* period closing (PC-8): the reported figures through a date become fixed */
  @Post('projects/:projectId/schedule/period/close') @RequirePermission('project-controls.period.close') @HttpCode(204)
  async closePeriod(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(closePeriodBody)) b: ClosePeriodBody) {
    await this.periods.close(ctx, projectId, b.through, b.reason ?? null, userOf(ctx));
  }

  @Post('projects/:projectId/schedule/period/reopen') @RequirePermission('project-controls.period.close') @HttpCode(204)
  async reopenPeriod(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(reopenPeriodBody)) b: ReopenPeriodBody) {
    await this.periods.reopen(ctx, projectId, b.reason, userOf(ctx));
  }

  @Get('projects/:projectId/schedule') @RequirePermission('project-controls.schedule.view')
  async get(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) { return this.schedules.get(ctx, projectId); }

  @Put('projects/:projectId/schedule') @RequirePermission('project-controls.schedule.manage')
  async save(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(saveScheduleBody)) b: SaveScheduleBody) {
    return this.schedules.save(ctx, projectId, b, userOf(ctx));
  }

  /* progress at a data date without changing the plan (PC-3) */
  @Put('projects/:projectId/schedule/progress') @RequirePermission('project-controls.progress.update')
  async progress(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(saveProgressBody)) b: SaveProgressBody) {
    return this.schedules.saveProgress(ctx, projectId, b, userOf(ctx));
  }

  /* progress proposed by other modules, waiting for project controls (ADR-089) */
  @Get('projects/:projectId/schedule/proposals') @RequirePermission('project-controls.schedule.view')
  async proposals(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) {
    return this.schedules.proposals(ctx, projectId);
  }
  @Post('projects/:projectId/schedule/proposals/decide') @RequirePermission('project-controls.progress.approve')
  async decide(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(progressDecisionBody)) b: ProgressDecisionBody) {
    return this.schedules.decideProposals(ctx, projectId, b, userOf(ctx));
  }
  @Put('projects/:projectId/schedule/proposals/policy') @RequirePermission('project-controls.progress.approve') @HttpCode(204)
  async policy(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(progressPolicyBody)) b: ProgressPolicyBody) {
    await this.schedules.setPolicy(ctx, projectId, b, userOf(ctx));
  }

  /* baselines and revisions (PC-4) */
  @Post('projects/:projectId/schedule/baselines') @RequirePermission('project-controls.baseline.manage') @HttpCode(201)
  async createBaseline(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(createBaselineBody)) b: CreateBaselineBody) {
    return this.schedules.createBaseline(ctx, projectId, b, userOf(ctx));
  }

  @Get('projects/:projectId/schedule/baselines/:baselineId') @RequirePermission('project-controls.schedule.view')
  async baseline(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('baselineId', id) baselineId: string) {
    return this.schedules.getBaseline(ctx, projectId, baselineId);
  }

  @Post('projects/:projectId/schedule/baselines/:baselineId/current') @RequirePermission('project-controls.baseline.manage') @HttpCode(204)
  async makeCurrent(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('baselineId', id) baselineId: string) {
    await this.schedules.setCurrentBaseline(ctx, projectId, baselineId);
  }

  @Post('projects/:projectId/schedule/baselines/:baselineId/response') @RequirePermission('project-controls.baseline.manage') @HttpCode(204)
  async respond(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('baselineId', id) baselineId: string, @Body(new ZodPipe(baselineResponseBody)) b: BaselineResponseBody) {
    await this.schedules.respondBaseline(ctx, projectId, baselineId, b, userOf(ctx));
  }
}
