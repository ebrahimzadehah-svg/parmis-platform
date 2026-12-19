/* Change management API (PC-8b): the register of trends and change requests, the client's decision and applying an
   approved change. Access on the project is decided in the service. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import {
  applyChangeBody, changeBody, changeTransitionBody, createChangeBody, idParam,
  type ApplyChangeBody, type ChangeBody, type ChangeTransitionBody, type CreateChangeBody, type RequestContext,
} from '@pax/shared';
import { z } from 'zod';
import { RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ChangeService } from '../application/change.service';

const id = new ZodPipe(idParam);
const versionQ = new ZodPipe(z.coerce.number().int().min(1));
const contractRevisionBody = z.strictObject({ contractId: z.string().regex(/^[0-9a-f-]{36}$/i), contractCode: z.string().trim().min(1).max(60), revisionId: z.string().regex(/^[0-9a-f-]{36}$/i), number: z.number().int().min(1) });
const userOf = (ctx: RequestContext) => (ctx.actor.kind === 'user' ? ctx.actor.userId : '');

@Controller('v1/project-controls/projects/:projectId/changes')
export class ChangeController {
  constructor(@Inject(ChangeService) private readonly changes: ChangeService) {}

  @Get() @RequirePermission('project-controls.schedule.view')
  list(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string) { return this.changes.list(ctx, projectId); }

  @Post() @RequirePermission('project-controls.change.manage') @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Body(new ZodPipe(createChangeBody)) b: CreateChangeBody) { return this.changes.create(ctx, projectId, b, userOf(ctx)); }

  @Put(':id') @RequirePermission('project-controls.change.manage') @HttpCode(204)
  async update(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('id', id) cid: string, @Query('version', versionQ) version: number, @Body(new ZodPipe(changeBody)) b: ChangeBody) {
    await this.changes.update(ctx, projectId, cid, b, version, userOf(ctx));
  }

  @Post(':id/transition') @RequirePermission('project-controls.change.manage') @HttpCode(204)
  async transition(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('id', id) cid: string, @Body(new ZodPipe(changeTransitionBody)) b: ChangeTransitionBody) {
    await this.changes.transition(ctx, projectId, cid, b, userOf(ctx));
  }

  @Post(':id/apply') @RequirePermission('project-controls.change.manage')
  apply(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('id', id) cid: string, @Body(new ZodPipe(applyChangeBody)) b: ApplyChangeBody) { return this.changes.apply(ctx, projectId, cid, b, userOf(ctx)); }

  /* F-011: the revision proposed in the contracts module for this approved change */
  @Post(':id/contract-revision') @RequirePermission('project-controls.change.manage') @HttpCode(204)
  async contractRevision(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('id', id) cid: string, @Body(new ZodPipe(contractRevisionBody)) b: z.infer<typeof contractRevisionBody>) {
    await this.changes.linkContractRevision(ctx, projectId, cid, b, userOf(ctx));
  }

  @Delete(':id') @RequirePermission('project-controls.change.manage') @HttpCode(204)
  async remove(@Ctx() ctx: RequestContext, @Param('projectId', id) projectId: string, @Param('id', id) cid: string) { await this.changes.remove(ctx, projectId, cid); }
}
