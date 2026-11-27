/* Health and safety API (docs/modules/hse-quality.md). The module's entitlement is checked at the door (hse-quality);
   the project and the record's own scope in the service (404 outside it). */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import {
  classificationBody, exposureBody, hseActionBody, hseActionStepBody, hseReasonBody, idParam, incidentDetailsBody, incidentStepBody, investigationBody, observationBody, observationCloseBody, personsBody, processSafetyBody, quickReportBody, regulatoryBody,
  type ClassificationBody, type ExposureBody, type HseActionBody, type HseActionStepBody, type IncidentDetailsBody, type IncidentStepBody, type InvestigationBody, type ObservationBody, type ObservationCloseBody,
  type PersonsBody, type ProcessSafetyBody, type QuickReportBody, type RegulatoryBody, type RequestContext,
} from '@pax/shared';
import { z } from 'zod';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { HseService } from '../application/hse.service';
import { IncidentService } from '../application/incident.service';

const id = new ZodPipe(idParam);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/hse')
export class HseController {
  constructor(@Inject(HseService) private readonly hse: HseService, @Inject(IncidentService) private readonly cases: IncidentService) {}

  private file(reply: Reply, f: { name: string; mime: string; bytes: Uint8Array }) {
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }

  /* ---------- incidents: quick report and the professional case ---------- */
  @Get('projects/:projectId/incidents') @Authenticated()
  incidents(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Query(new ZodPipe(z.strictObject({ status: z.enum(['open', 'draft', 'reported', 'assessed', 'investigating', 'review', 'actions', 'closed', 'archived', 'void']).optional(), kind: z.enum(['injury', 'near-miss', 'environment', 'property']).optional() }))) q: { status?: string; kind?: string }) { return this.cases.list(ctx, pid, q); }

  @Post('projects/:projectId/incidents') @Authenticated() @HttpCode(201)
  report(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(quickReportBody)) b: QuickReportBody) { return this.cases.quickReport(ctx, pid, b); }

  @Get('incidents/:id') @Authenticated()
  incident(@Ctx() ctx: RequestContext, @Param('id', id) iid: string) { return this.cases.get(ctx, iid); }

  @Put('incidents/:id') @Authenticated()
  details(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(incidentDetailsBody)) b: IncidentDetailsBody) { return this.cases.saveDetails(ctx, iid, b); }

  @Put('incidents/:id/persons') @Authenticated()
  persons(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(personsBody)) b: PersonsBody) { return this.cases.savePersons(ctx, iid, b); }

  @Put('incidents/:id/classification') @Authenticated()
  classify(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(classificationBody)) b: ClassificationBody) { return this.cases.classify(ctx, iid, b); }

  @Put('incidents/:id/process-safety') @Authenticated()
  processSafety(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(processSafetyBody)) b: ProcessSafetyBody) { return this.cases.saveProcessSafety(ctx, iid, b); }

  @Put('incidents/:id/regulatory') @Authenticated()
  regulatory(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(regulatoryBody)) b: RegulatoryBody) { return this.cases.saveRegulatory(ctx, iid, b); }

  @Put('incidents/:id/investigation') @Authenticated()
  investigate(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(investigationBody)) b: InvestigationBody) { return this.cases.investigate(ctx, iid, b); }

  @Post('incidents/:id/step') @Authenticated()
  step(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(incidentStepBody)) b: IncidentStepBody) { return this.cases.step(ctx, iid, b); }

  @Post('incidents/:id/void') @Authenticated() @HttpCode(204)
  async voidIncident(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(hseReasonBody)) b: { reason: string }) { await this.cases.void(ctx, iid, b.reason); }

  @Post('incidents/:id/actions') @Authenticated() @HttpCode(201)
  incidentAction(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(hseActionBody)) b: HseActionBody) { return this.hse.addAction(ctx, 'incident', iid, b); }

  @Get('incidents/:id/photos/:fileId') @Authenticated()
  async incidentPhoto(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Param('fileId', id) fid: string, @Res() reply: Reply) { return this.file(reply, await this.cases.photo(ctx, iid, fid)); }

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
  async actionStep(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(hseActionStepBody)) b: HseActionStepBody) { await this.hse.actionStep(ctx, aid, b); }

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
