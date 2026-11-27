/* Resources API (PC-6): the company's resource library and a project's resources with its overhead rows. The project's
   resources are read with the schedule (GET .../schedule); access on the project is decided in the service. */
import { Body, Controller, Get, Inject, Param, Put } from '@nestjs/common';
import { idParam, saveProjectResourcesBody, saveResourceLibraryBody, type RequestContext, type SaveProjectResourcesBody, type SaveResourceLibraryBody } from '@pax/shared';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ResourceService } from '../application/resource.service';

const id = new ZodPipe(idParam);
const userOf = (ctx: RequestContext) => (ctx.actor.kind === 'user' ? ctx.actor.userId : '');

@Controller('v1/project-controls')
export class ResourceController {
  constructor(@Inject(ResourceService) private readonly resources: ResourceService) {}

  @Get('resource-library') @RequirePermission('project-controls.resources.manage')
  async library(@Ctx() ctx: RequestContext) { return this.resources.library(ctx); }

  @Put('resource-library') @RequirePermission('project-controls.resources.manage')
  async saveLibrary(@Ctx() ctx: RequestContext, @Body(new ZodPipe(saveResourceLibraryBody)) b: SaveResourceLibraryBody) {
    return this.resources.saveLibrary(ctx, b, userOf(ctx));
  }

  @Put('projects/:projectId/resources') @RequirePermission('project-controls.resources.manage')
  async saveProject(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(saveProjectResourcesBody)) b: SaveProjectResourcesBody) {
    return this.resources.saveProject(ctx, projectId, b, userOf(ctx));
  }
}
