/* Site API (docs/modules/site.md). The module's entitlement is checked at the door (site); the project, the unit
   membership and the record's own scope in the service (404 outside it). */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import {
  addendumBody, certificateBody, createStoppageBody, followBody, materialsBody, resolveStoppageBody,
  type CertificateBody, type CreateStoppageBody, type FollowBody, type MaterialsBody,
  cancelReportBody, createReportBody, idParam, redateReportBody, reportQuery, reportVersionBody, unitBody, unitMembersBody, updateReportBody, workItemsBody,
  type CreateReportBody, type ReportQuery, type RequestContext, type UnitBody, type WorkItemsBody,
  componentsBody, locationsBody, tagsBody, type ComponentsBody, type LocationsBody, type TagsBody,
} from '@pax/shared';
import type { DailyReportContent } from '@pax/domain';
import { z } from 'zod';
import { Authenticated, RequirePermission } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { SiteService } from '../application/site.service';
import { SiteDayService } from '../application/day.service';
import { SiteClientReportService } from '../application/client-report.service';
import { SiteExtrasService } from '../application/extras.service';

const id = new ZodPipe(idParam);
const date = new ZodPipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/));
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/site')
export class SiteController {
  constructor(@Inject(SiteService) private readonly site: SiteService, @Inject(SiteExtrasService) private readonly x: SiteExtrasService, @Inject(SiteDayService) private readonly dayFeed: SiteDayService, @Inject(SiteClientReportService) private readonly reports: SiteClientReportService) {}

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

  /* S-3d-1 (ADR-093): locations, the parts of a work and the tag register */
  @Get('projects/:projectId/measurement') @Authenticated()
  measurement(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string) { return this.site.measurementSetup(ctx, pid); }
  @Put('projects/:projectId/locations') @RequirePermission('site.settings.manage') @HttpCode(204)
  async locations(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(locationsBody)) b: LocationsBody) { await this.site.saveLocations(ctx, pid, b); }
  @Put('projects/:projectId/items/:itemId/components') @RequirePermission('site.settings.manage') @HttpCode(204)
  async components(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('itemId', id) iid: string, @Body(new ZodPipe(componentsBody)) b: ComponentsBody) { await this.site.saveComponents(ctx, pid, iid, b); }
  @Post('projects/:projectId/tags') @RequirePermission('site.settings.manage')
  tags(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(tagsBody)) b: TagsBody) { return this.site.addTags(ctx, pid, b); }

  @Get('projects/:projectId/reports') @Authenticated()
  list(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Query(new ZodPipe(reportQuery)) q: ReportQuery) { return this.site.list(ctx, pid, q); }

  @Post('projects/:projectId/days/:date/approve') @Authenticated()
  approveDay(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('date', new ZodPipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))) date: string, @Body(new ZodPipe(z.strictObject({ note: z.string().trim().max(2000).nullable().optional(), expectedVersion: z.number().int() }))) b: { note?: string | null; expectedVersion: number }) { return this.site.approveDay(ctx, pid, date, b); }
  @Post('projects/:projectId/days/:date/reopen') @Authenticated() @HttpCode(204)
  async reopenDay(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('date', new ZodPipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))) date: string, @Body(new ZodPipe(z.strictObject({ reason: z.string().trim().min(5).max(1000) }))) b: { reason: string }) { await this.site.reopenDay(ctx, pid, date, b); }
  @Post('projects/:projectId/days/:date/remind') @Authenticated()
  remind(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('date', new ZodPipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))) date: string) { return this.site.remindMissing(ctx, pid, date); }
  @Get('projects/:projectId/days/:date/diary') @Authenticated()
  diary(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('date', new ZodPipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))) date: string) { return this.site.diary(ctx, pid, date); }
  @Post('projects/:projectId/days/:date/diary') @Authenticated() @HttpCode(201)
  addDiary(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('date', new ZodPipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))) date: string, @Body(new ZodPipe(z.strictObject({ at: z.string().datetime({ offset: true }), kind: z.string().max(16), text: z.string().trim().min(1).max(4000), party: z.string().trim().max(200).nullable().optional(), reference: z.string().trim().max(120).nullable().optional() }))) b: { at: string; kind: string; text: string; party?: string | null; reference?: string | null }) { return this.site.addDiary(ctx, pid, date, b); }
  @Delete('projects/:projectId/diary/:entryId') @Authenticated() @HttpCode(204)
  async removeDiary(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('entryId', id) eid: string) { await this.site.removeDiary(ctx, pid, eid); }
  @Put('projects/:projectId/day-mode') @Authenticated() @HttpCode(204)
  async dayMode(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(z.strictObject({ mode: z.enum(['unit', 'day']) }))) b: { mode: 'unit' | 'day' }) { await this.site.setDayMode(ctx, pid, b.mode); }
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

  /* ---------- S-2 ---------- */
  private file(reply: Reply, f: { name: string; mime: string; bytes: Uint8Array }) {
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }

  @Put('projects/:projectId/materials') @RequirePermission('site.settings.manage') @HttpCode(204)
  async materials(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(materialsBody)) b: MaterialsBody) { await this.x.saveMaterials(ctx, pid, b); }

  @Get('projects/:projectId/balance') @Authenticated()
  balance(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string) { return this.x.balance(ctx, pid); }

  @Get('projects/:projectId/dashboard') @Authenticated()
  dashboard(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Query(new ZodPipe(z.strictObject({ days: z.coerce.number().int().min(7).max(120).optional() }))) q: { days?: number }) { return this.x.dashboard(ctx, pid, q.days ?? 30); }

  @Get('projects/:projectId/discrepancies') @Authenticated()
  discrepancies(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string) { return this.x.discrepancies(ctx, pid); }

  @Get('projects/:projectId/stoppages') @Authenticated()
  stoppages(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string) { return this.x.stoppages(ctx, pid); }

  @Post('projects/:projectId/stoppages') @Authenticated() @HttpCode(201)
  createStoppage(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(createStoppageBody)) b: CreateStoppageBody) { return this.x.createStoppage(ctx, pid, b); }

  @Post('projects/:projectId/stoppages/:sid/resolve') @Authenticated() @HttpCode(204)
  async resolve(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('sid', id) sid: string, @Body(new ZodPipe(resolveStoppageBody)) b: { endedOn: string; note?: string | null }) { await this.x.resolveStoppage(ctx, pid, sid, b.endedOn, b.note ?? null); }

  @Post('projects/:projectId/stoppages/:sid/confirm') @Authenticated() @HttpCode(204)
  async confirm(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('sid', id) sid: string) { await this.x.confirmStoppage(ctx, pid, sid); }

  @Post('projects/:projectId/stoppages/:sid/void') @Authenticated() @HttpCode(204)
  async voidStoppage(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('sid', id) sid: string, @Body(new ZodPipe(z.strictObject({ reason: z.string().trim().min(3).max(1000) }))) b: { reason: string }) { await this.x.voidStoppage(ctx, pid, sid, b.reason); }

  /* F-013/F-028/F-111: the client reports of a project: a period's sections (month) and the weekly report */
  @Get('projects/:projectId/client-report/period') @Authenticated()
  periodReport(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Query(new ZodPipe(z.strictObject({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))) q: { from: string; to: string }) { return this.reports.period(ctx, pid, q.from, q.to); }
  @Get('projects/:projectId/client-report/week') @Authenticated()
  weekReport(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Query(new ZodPipe(z.strictObject({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))) q: { date: string }) { return this.reports.weekly(ctx, pid, q.date); }

  /* F-020: what the other modules did on the report's day, by its nature (read only) */
  @Get('reports/:id/day') @Authenticated()
  dayFeedOf(@Ctx() ctx: RequestContext, @Param('id', id) rid: string) { return this.dayFeed.feed(ctx, rid); }

  @Get('reports/:id/extras') @Authenticated()
  extras(@Ctx() ctx: RequestContext, @Param('id', id) rid: string) { return this.x.addenda(ctx, rid); }

  @Post('reports/:id/addenda') @Authenticated() @HttpCode(201)
  addAddendum(@Ctx() ctx: RequestContext, @Param('id', id) rid: string, @Body(new ZodPipe(addendumBody)) b: { note: string; photos: string[] }) { return this.x.addAddendum(ctx, rid, b); }

  @Get('reports/:id/addenda/:aid/photos/:fileId') @Authenticated()
  async addendumPhoto(@Ctx() ctx: RequestContext, @Param('id', id) rid: string, @Param('aid', id) aid: string, @Param('fileId', id) fid: string, @Res() reply: Reply) { return this.file(reply, await this.x.addendumPhoto(ctx, rid, aid, fid)); }

  @Put('reports/:id/certificate') @Authenticated() @HttpCode(204)
  async certify(@Ctx() ctx: RequestContext, @Param('id', id) rid: string, @Body(new ZodPipe(certificateBody)) b: CertificateBody) { await this.x.certify(ctx, rid, b); }

  @Get('reports/:id/certificate/scans/:fileId') @Authenticated()
  async scan(@Ctx() ctx: RequestContext, @Param('id', id) rid: string, @Param('fileId', id) fid: string, @Res() reply: Reply) { return this.file(reply, await this.x.certificateScan(ctx, rid, fid)); }

  @Put('reports/:id/discrepancies/:cid') @Authenticated() @HttpCode(204)
  async follow(@Ctx() ctx: RequestContext, @Param('id', id) rid: string, @Param('cid', new ZodPipe(z.string().min(1).max(40))) cid: string, @Body(new ZodPipe(followBody)) b: FollowBody) { await this.x.follow(ctx, rid, cid, b); }
}
