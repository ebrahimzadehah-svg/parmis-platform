/* Health and safety API (docs/modules/hse-quality.md). The module's entitlement is checked at the door (hse-quality);
   the project and the record's own scope in the service (404 outside it). */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import {
  exposureBody, hseActionBody, hseActionStepBody, hseReasonBody, idParam, incidentBody, investigationBody, observationBody, observationCloseBody,
  type ExposureBody, type HseActionBody, type HseActionStepBody, type IncidentBody, type InvestigationBody, type ObservationBody, type ObservationCloseBody, type RequestContext,
} from '@pax/shared';
import { z } from 'zod';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { HseService } from '../application/hse.service';

const id = new ZodPipe(idParam);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/hse')
export class HseController {
  constructor(@Inject(HseService) private readonly hse: HseService) {}

  private file(reply: Reply, f: { name: string; mime: string; bytes: Uint8Array }) {
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }

  /* ---------- incidents ---------- */
  @Get('projects/:projectId/incidents') @Authenticated()
  incidents(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Query(new ZodPipe(z.strictObject({ status: z.enum(['reported', 'investigating', 'closed', 'void']).optional(), kind: z.enum(['injury', 'near-miss', 'environment', 'property']).optional() }))) q: { status?: string; kind?: string }) { return this.hse.incidents(ctx, pid, q); }

  @Post('projects/:projectId/incidents') @Authenticated() @HttpCode(201)
  createIncident(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(incidentBody)) b: IncidentBody) { return this.hse.createIncident(ctx, pid, b); }

  @Get('incidents/:id') @Authenticated()
  incident(@Ctx() ctx: RequestContext, @Param('id', id) iid: string) { return this.hse.incident(ctx, iid); }

  @Put('incidents/:id') @Authenticated()
  updateIncident(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(incidentBody)) b: IncidentBody) { return this.hse.updateIncident(ctx, iid, b); }

  @Put('incidents/:id/investigation') @Authenticated()
  investigate(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(investigationBody)) b: InvestigationBody) { return this.hse.investigate(ctx, iid, b); }

  @Post('incidents/:id/close') @Authenticated() @HttpCode(204)
  async closeIncident(@Ctx() ctx: RequestContext, @Param('id', id) iid: string) { await this.hse.closeIncident(ctx, iid); }

  @Post('incidents/:id/void') @Authenticated() @HttpCode(204)
  async voidIncident(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(hseReasonBody)) b: { reason: string }) { await this.hse.voidIncident(ctx, iid, b.reason); }

  @Post('incidents/:id/actions') @Authenticated() @HttpCode(201)
  incidentAction(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(hseActionBody)) b: HseActionBody) { return this.hse.addAction(ctx, 'incident', iid, b); }

  @Get('incidents/:id/photos/:fileId') @Authenticated()
  async incidentPhoto(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Param('fileId', id) fid: string, @Res() reply: Reply) { return this.file(reply, await this.hse.incidentPhoto(ctx, iid, fid)); }

  /* ---------- observations ---------- */
  @Get('projects/:projectId/observations') @Authenticated()
  observations(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Query(new ZodPipe(z.strictObject({ status: z.enum(['open', 'closed', 'void']).optional() }))) q: { status?: string }) { return this.hse.observations(ctx, pid, q); }

  @Post('projects/:projectId/observations') @Authenticated() @HttpCode(201)
  createObservation(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(observationBody)) b: ObservationBody) { return this.hse.createObservation(ctx, pid, b); }

  @Get('observations/:id') @Authenticated()
  observation(@Ctx() ctx: RequestContext, @Param('id', id) oid: string) { return this.hse.observation(ctx, oid); }

  @Post('observations/:id/close') @Authenticated() @HttpCode(204)
  async closeObservation(@Ctx() ctx: RequestContext, @Param('id', id) oid: string, @Body(new ZodPipe(observationCloseBody)) b: ObservationCloseBody) { await this.hse.closeObservation(ctx, oid, b); }

  @Post('observations/:id/void') @Authenticated() @HttpCode(204)
  async voidObservation(@Ctx() ctx: RequestContext, @Param('id', id) oid: string, @Body(new ZodPipe(hseReasonBody)) b: { reason: string }) { await this.hse.voidObservation(ctx, oid, b.reason); }

  @Post('observations/:id/actions') @Authenticated() @HttpCode(201)
  observationAction(@Ctx() ctx: RequestContext, @Param('id', id) oid: string, @Body(new ZodPipe(hseActionBody)) b: HseActionBody) { return this.hse.addAction(ctx, 'observation', oid, b); }

  @Get('observations/:id/files/:fileId') @Authenticated()
  async observationFile(@Ctx() ctx: RequestContext, @Param('id', id) oid: string, @Param('fileId', id) fid: string, @Res() reply: Reply) { return this.file(reply, await this.hse.observationFile(ctx, oid, fid)); }

  /* ---------- actions ---------- */
  @Get('projects/:projectId/actions') @Authenticated()
  actions(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Query(new ZodPipe(z.strictObject({ mine: z.enum(['1']).optional() }))) q: { mine?: string }) { return this.hse.actions(ctx, pid, q.mine === '1'); }

  @Post('actions/:id/step') @Authenticated() @HttpCode(204)
  async step(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(hseActionStepBody)) b: HseActionStepBody) { await this.hse.actionStep(ctx, aid, b); }

  /* ---------- man-hours and statistics ---------- */
  @Get('projects/:projectId/exposure') @Authenticated()
  exposure(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string) { return this.hse.exposure(ctx, pid); }

  @Post('projects/:projectId/exposure') @Authenticated() @HttpCode(201)
  addExposure(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(exposureBody)) b: ExposureBody) { return this.hse.addExposure(ctx, pid, b); }

  @Delete('projects/:projectId/exposure/:eid') @Authenticated() @HttpCode(204)
  async removeExposure(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('eid', id) eid: string) { await this.hse.removeExposure(ctx, pid, eid); }

  @Get('projects/:projectId/dashboard') @Authenticated()
  dashboard(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Query(new ZodPipe(z.strictObject({ from: date, to: date, all: z.enum(['1']).optional() }))) q: { from: string; to: string; all?: string }) {
    return this.hse.dashboard(ctx, pid, { from: q.from, to: q.to, allUnits: q.all === '1' });
  }
}
