/* Cost control API (PC-7): settings, cost accounts, commitments and recorded costs of a project. The figures (CBS, EVM)
   are calculated from these by @pax/domain; access on the project is decided in the service. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import {
  commitmentBody, costAccountsBody, costEntryBody, costSettingsBody, idParam,
  type CommitmentBody, type CostAccountsBody, type CostEntryBody, type CostSettingsBody, type RequestContext,
} from '@pax/shared';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { CostService } from '../application/cost.service';

const id = new ZodPipe(idParam);
const userOf = (ctx: RequestContext) => (ctx.actor.kind === 'user' ? ctx.actor.userId : '');

@Controller('v1/project-controls/projects/:projectId/cost')
export class CostController {
  constructor(@Inject(CostService) private readonly cost: CostService) {}

  @Get() @RequirePermission('project-controls.cost.view')
  get(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) { return this.cost.get(ctx, projectId); }

  @Put('settings') @RequirePermission('project-controls.cost.manage') @HttpCode(204)
  async settings(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(costSettingsBody)) b: CostSettingsBody) { await this.cost.saveSettings(ctx, projectId, b, userOf(ctx)); }

  @Put('accounts') @RequirePermission('project-controls.cost.manage') @HttpCode(204)
  async accounts(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(costAccountsBody)) b: CostAccountsBody) { await this.cost.saveAccounts(ctx, projectId, b, userOf(ctx)); }

  @Post('commitments') @RequirePermission('project-controls.cost.manage') @HttpCode(201)
  createCommitment(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(commitmentBody)) b: CommitmentBody) { return this.cost.saveCommitment(ctx, projectId, null, b, userOf(ctx)); }

  @Put('commitments/:id') @RequirePermission('project-controls.cost.manage')
  updateCommitment(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('id', id) cid: string, @Body(new ZodPipe(commitmentBody)) b: CommitmentBody) { return this.cost.saveCommitment(ctx, projectId, cid, b, userOf(ctx)); }

  @Delete('commitments/:id') @RequirePermission('project-controls.cost.manage') @HttpCode(204)
  async deleteCommitment(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('id', id) cid: string) { await this.cost.deleteCommitment(ctx, projectId, cid); }

  @Post('entries') @RequirePermission('project-controls.cost.manage') @HttpCode(201)
  createCost(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(costEntryBody)) b: CostEntryBody) { return this.cost.saveCost(ctx, projectId, null, b, userOf(ctx)); }

  @Put('entries/:id') @RequirePermission('project-controls.cost.manage')
  updateCost(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('id', id) cid: string, @Body(new ZodPipe(costEntryBody)) b: CostEntryBody) { return this.cost.saveCost(ctx, projectId, cid, b, userOf(ctx)); }

  @Delete('entries/:id') @RequirePermission('project-controls.cost.manage') @HttpCode(204)
  async deleteCost(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('id', id) cid: string) { await this.cost.deleteCost(ctx, projectId, cid); }
}
