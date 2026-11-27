/* Project controls API (API_STRATEGY: /api/v1/project-controls/...). Thin: validation and mapping; access on the project
   is decided in the service. The module entitlement is checked by the kernel guard for every route (manifest). */
import { Body, Controller, Get, Inject, Param, Put } from '@nestjs/common';
import { idParam, saveScheduleBody, type RequestContext, type SaveScheduleBody } from '@pax/shared';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ScheduleService } from '../application/schedule.service';

const id = new ZodPipe(idParam);
const userOf = (ctx: RequestContext) => (ctx.actor.kind === 'user' ? ctx.actor.userId : '');

@Controller('v1/project-controls')
export class ScheduleController {
  constructor(@Inject(ScheduleService) private readonly schedules: ScheduleService) {}

  @Get('projects/:projectId/schedule') @RequirePermission('project-controls.schedule.view')
  async get(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) { return this.schedules.get(ctx, projectId); }

  @Put('projects/:projectId/schedule') @RequirePermission('project-controls.schedule.manage')
  async save(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(saveScheduleBody)) b: SaveScheduleBody) {
    return this.schedules.save(ctx, projectId, b, userOf(ctx));
  }
}
