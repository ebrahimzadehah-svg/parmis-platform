/* Risk management API (F-012): the project risk register, the simulation settings and the Monte Carlo runs. Access on
   the project is decided in the service. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { idParam, riskBody, riskSettingsBody, type RequestContext, type RiskBody, type RiskSettingsBody } from '@pax/shared';
import { z } from 'zod';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { RiskService } from '../application/risk.service';

const id = new ZodPipe(idParam);
const versionQ = new ZodPipe(z.coerce.number().int().min(1));
const userOf = (ctx: RequestContext) => (ctx.actor.kind === 'user' ? ctx.actor.userId : '');

@Controller('v1/project-controls/projects/:projectId/risks')
export class RiskController {
  constructor(@Inject(RiskService) private readonly risks: RiskService) {}

  @Get() @RequirePermission('project-controls.schedule.view')
  get(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) { return this.risks.get(ctx, projectId); }

  @Post() @RequirePermission('project-controls.risk.manage') @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(riskBody)) b: RiskBody) { return this.risks.create(ctx, projectId, b, userOf(ctx)); }

  @Put('settings') @RequirePermission('project-controls.risk.manage') @HttpCode(204)
  async settings(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(riskSettingsBody)) b: RiskSettingsBody) { await this.risks.saveSettings(ctx, projectId, b, userOf(ctx)); }

  @Post('simulate') @RequirePermission('project-controls.risk.manage') @HttpCode(201)
  simulate(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) { return this.risks.simulate(ctx, projectId, userOf(ctx)); }

  @Put(':id') @RequirePermission('project-controls.risk.manage') @HttpCode(204)
  async update(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('id', id) rid: string, @Query('version', versionQ) version: number, @Body(new ZodPipe(riskBody)) b: RiskBody) {
    await this.risks.update(ctx, projectId, rid, version, b, userOf(ctx));
  }

  @Delete(':id') @RequirePermission('project-controls.risk.manage') @HttpCode(204)
  async remove(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('id', id) rid: string) { await this.risks.remove(ctx, projectId, rid); }
}
