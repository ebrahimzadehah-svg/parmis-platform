/* Physical progress weights and stage progress API (F-006). Access on the project is decided in the service. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { approveWeightsBody, idParam, STAGE_KINDS, stageMarkBody, stageTableBody, weightSetBody, type ApproveWeightsBody, type RequestContext, type StageMarkBody, type StageTableBody, type WeightSetBody } from '@pax/shared';
import { z } from 'zod';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { WeightService } from '../application/weights.service';

const id = new ZodPipe(idParam);
const kindP = new ZodPipe(z.enum(STAGE_KINDS));
const userOf = (ctx: RequestContext) => (ctx.actor.kind === 'user' ? ctx.actor.userId : '');

@Controller('v1/project-controls/projects/:projectId/progress-weights')
export class WeightsController {
  constructor(@Inject(WeightService) private readonly weights: WeightService) {}

  @Get() @RequirePermission('project-controls.schedule.view')
  get(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) { return this.weights.get(ctx, projectId); }

  @Put('draft') @RequirePermission('project-controls.schedule.manage')
  draft(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(weightSetBody)) b: WeightSetBody) { return this.weights.saveDraft(ctx, projectId, b, userOf(ctx)); }

  @Delete('draft') @RequirePermission('project-controls.schedule.manage') @HttpCode(204)
  async discard(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) { await this.weights.discardDraft(ctx, projectId); }

  @Post('approve') @RequirePermission('project-controls.baseline.manage') @HttpCode(201)
  approve(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(approveWeightsBody)) b: ApproveWeightsBody) { return this.weights.approve(ctx, projectId, b, userOf(ctx)); }

  @Post('stage-tables/:kind') @RequirePermission('project-controls.schedule.manage') @HttpCode(201)
  table(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('kind', kindP) kind: (typeof STAGE_KINDS)[number], @Body(new ZodPipe(stageTableBody)) b: StageTableBody) { return this.weights.saveStageTable(ctx, projectId, kind, b, userOf(ctx)); }

  @Post('stage-marks') @RequirePermission('project-controls.progress.update') @HttpCode(201)
  mark(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(stageMarkBody)) b: StageMarkBody) { return this.weights.recordMark(ctx, projectId, b, userOf(ctx)); }
}
