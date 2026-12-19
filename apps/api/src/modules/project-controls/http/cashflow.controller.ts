/* Project cash flow API (F-009): the assumptions of a project's cash flow. Access on the project is decided in the service. */
import { Body, Controller, Get, HttpCode, Inject, Param, Put } from '@nestjs/common';
import { cashflowBody, idParam, type CashflowBody, type RequestContext } from '@pax/shared';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { CashflowService } from '../application/cashflow.service';

const id = new ZodPipe(idParam);
const userOf = (ctx: RequestContext) => (ctx.actor.kind === 'user' ? ctx.actor.userId : '');

@Controller('v1/project-controls/projects/:projectId/cashflow')
export class CashflowController {
  constructor(@Inject(CashflowService) private readonly cashflow: CashflowService) {}

  @Get() @RequirePermission('project-controls.cost.view')
  get(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) { return this.cashflow.get(ctx, projectId); }

  @Put() @RequirePermission('project-controls.cost.manage') @HttpCode(204)
  async save(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(cashflowBody)) b: CashflowBody) { await this.cashflow.save(ctx, projectId, b, userOf(ctx)); }
}
