/* Site API (docs/modules/site.md). The module's entitlement is checked at the door (site); the project, the unit
   membership and the record's own scope in the service (404 outside it). */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import {
  cancelReportBody, createReportBody, idParam, redateReportBody, reportQuery, reportVersionBody, unitBody, unitMembersBody, updateReportBody, workItemsBody,
  type CreateReportBody, type ReportQuery, type RequestContext, type UnitBody, type WorkItemsBody,
} from '@pax/shared';
import type { DailyReportContent } from '@pax/domain';
import { z } from 'zod';
import { Authenticated, RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { SiteService } from '../application/site.service';

const id = new ZodPipe(idParam);
const date = new ZodPipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/));
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/site')
export class SiteController {
  constructor(@Inject(SiteService) private readonly site: SiteService) {}

  @Get('projects/:projectId') @Authenticated()
  overview(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string) { return this.site.overview(ctx, pid); }

  @Get('projects/:projectId/activities') @Authenticated()
  activities(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string) { return this.site.activities(ctx, pid); }

  @Put('projects/:projectId/units') @RequirePermission('site.settings.manage')
  saveUnit(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(unitBody)) b: UnitBody) { return this.site.saveUnit(ctx, pid, b); }

  @Put('projects/:projectId/units/:unitId/members') @RequirePermission('site.settings.manage') @HttpCode(204)
  async members(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('unitId', id) uid: string, @Body(new ZodPipe(unitMembersBody)) b: { members: { userId: string; role: 'reporter' | 'approver' }[] }) { await this.site.setMembers(ctx, pid, uid, b.members); }

  @Put('projects/:projectId/items') @RequirePermission('site.settings.manage') @HttpCode(204)
  async items(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(workItemsBody)) b: WorkItemsBody) { await this.site.saveItems(ctx, pid, b); }

  @Get('projects/:projectId/reports') @Authenticated()
  list(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Query(new ZodPipe(reportQuery)) q: ReportQuery) { return this.site.list(ctx, pid, q); }

  @Get('projects/:projectId/days/:date') @Authenticated()
  day(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('date', date) d: string) { return this.site.day(ctx, pid, d); }

  @Post('projects/:projectId/reports') @RequirePermission('site.report.create') @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(createReportBody)) b: CreateReportBody) { return this.site.create(ctx, pid, b); }

  @Get('reports/:id') @Authenticated()
  get(@Ctx() ctx: RequestContext, @Param('id', id) rid: string) { return this.site.get(ctx, rid); }

  @Put('reports/:id') @RequirePermission('site.report.create')
  update(@Ctx() ctx: RequestContext, @Param('id', id) rid: string, @Body(new ZodPipe(updateReportBody)) b: { content: unknown; expectedVersion: number }) { return this.site.update(ctx, rid, b.content as DailyReportContent, b.expectedVersion); }

  @Post('reports/:id/submit') @RequirePermission('site.report.create') @HttpCode(200)
  submit(@Ctx() ctx: RequestContext, @Param('id', id) rid: string, @Body(new ZodPipe(reportVersionBody)) b: { expectedVersion: number }) { return this.site.submit(ctx, rid, b.expectedVersion); }

  @Post('reports/:id/withdraw') @RequirePermission('site.report.create') @HttpCode(204)
  async withdraw(@Ctx() ctx: RequestContext, @Param('id', id) rid: string) { await this.site.withdraw(ctx, rid); }

  @Post('reports/:id/unapprove') @Authenticated() @HttpCode(204)
  async unapprove(@Ctx() ctx: RequestContext, @Param('id', id) rid: string, @Body(new ZodPipe(z.strictObject({ reason: z.string().trim().min(3).max(1000) }))) b: { reason: string }) { await this.site.unapprove(ctx, rid, b.reason); }

  @Post('reports/:id/cancel') @Authenticated() @HttpCode(204)
  async cancel(@Ctx() ctx: RequestContext, @Param('id', id) rid: string, @Body(new ZodPipe(cancelReportBody)) b: { reason: string; expectedVersion: number }) { await this.site.cancel(ctx, rid, b.reason, b.expectedVersion); }

  @Post('reports/:id/redate') @RequirePermission('site.report.create') @HttpCode(200)
  redate(@Ctx() ctx: RequestContext, @Param('id', id) rid: string, @Body(new ZodPipe(redateReportBody)) b: { date: string; expectedVersion: number }) { return this.site.redate(ctx, rid, b.date, b.expectedVersion); }

  @Delete('reports/:id') @RequirePermission('site.report.create') @HttpCode(204)
  async remove(@Ctx() ctx: RequestContext, @Param('id', id) rid: string) { await this.site.remove(ctx, rid); }

  @Get('reports/:id/photos/:fileId') @Authenticated()
  async photo(@Ctx() ctx: RequestContext, @Param('id', id) rid: string, @Param('fileId', id) fid: string, @Res() reply: Reply) {
    const f = await this.site.photo(ctx, rid, fid);
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }
}
