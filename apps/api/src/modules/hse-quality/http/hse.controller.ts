/* Health and safety API (docs/modules/hse-quality.md). The module's entitlement is checked at the door (hse-quality);
   the project and the record's own scope in the service (404 outside it). */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import {
  itpBody, inspectionBody, inspectionResultBody, ncrBody, ncrDetailsBody, ncrStepBody, punchBody, punchStepBody, type ItpBody, type InspectionBody, type InspectionResultBody, type NcrBody, type NcrDetailsBody, type NcrStepBody, type PunchBody,
  validationReviewBody, type ValidationReviewBody, lessonAckBody, lessonBody, lessonQuery, lessonStepBody, type LessonBody, type LessonStepBody,
  actionDetailsBody, actionEvidenceBody, evidenceHoldBody, obligationDecisionBody, obligationSubmitBody, periodQuery, procedureDecisionBody, procedureExtensionBody, procedureStageBody, classificationBody, extensionBody, extensionDecisionBody, reportStepBody, workspaceBody, exposureBody, hseActionBody, hseActionStepBody, hseReasonBody, idParam, incidentDetailsBody, incidentStepBody, observationBody, observationCloseBody, personsBody, processSafetyBody, quickReportBody, regulatoryBody,
  type ActionDetailsBody, type ClassificationBody, type ExtensionBody, type WorkspaceBody, type ExposureBody, type HseActionBody, type HseActionStepBody, type IncidentDetailsBody, type IncidentStepBody, type ObservationBody, type ObservationCloseBody,
  type PersonsBody, type ProcessSafetyBody, type QuickReportBody, type RegulatoryBody, type RequestContext,
} from '@pax/shared';
import { z } from 'zod';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { HseService } from '../application/hse.service';
import { IncidentService } from '../application/incident.service';
import { InvestigationService } from '../application/investigation.service';
import { LessonService } from '../application/lesson.service';
import { ValidationService } from '../application/validation.service';
import { QualityService } from '../application/quality.service';

const id = new ZodPipe(idParam);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const group = new ZodPipe(z.enum(['regulatory', 'kpi', 'classification', 'procedure', 'scenario']));
const placeKind = new ZodPipe(z.enum(['projects', 'units']));
const item = new ZodPipe(z.string().regex(/^[A-Za-z0-9._-]{1,80}$/));
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/hse')
export class HseController {
  constructor(@Inject(HseService) private readonly hse: HseService, @Inject(IncidentService) private readonly cases: IncidentService, @Inject(InvestigationService) private readonly inv: InvestigationService, @Inject(LessonService) private readonly lessons: LessonService, @Inject(ValidationService) private readonly validation: ValidationService, @Inject(QualityService) private readonly quality: QualityService) {}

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

  /* ADR-047 phase 5: the company's safety across every project and site the reader sees */
  @Get('overview') @Authenticated()
  overview(@Ctx() ctx: RequestContext, @Query(new ZodPipe(periodQuery)) q: { from: string; to: string }) { return this.cases.overview(ctx, q); }

  @Get('units/:uid/dashboard') @Authenticated()
  unitDashboard(@Ctx() ctx: RequestContext, @Param('uid', id) uid: string, @Query(new ZodPipe(periodQuery)) q: { from: string; to: string }) { return this.hse.dashboard(ctx, { unitId: uid }, q); }

  @Get('incidents/:id/obligations') @Authenticated()
  obligations(@Ctx() ctx: RequestContext, @Param('id', id) iid: string) { return this.cases.obligations(ctx, iid); }

  @Post('incidents/:id/obligations') @Authenticated() @HttpCode(204)
  async decideObligation(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(obligationDecisionBody)) b: { ruleId: string; applies: boolean; triggerAt?: string | null; reason?: string | null }) { await this.cases.decideObligation(ctx, iid, b); }

  @Post('incidents/:id/obligations/:rule/submitted') @Authenticated() @HttpCode(204)
  async submitObligation(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Param('rule') rule: string, @Body(new ZodPipe(obligationSubmitBody)) b: { at: string; reference?: string | null }) { await this.cases.submitObligation(ctx, iid, rule.slice(0, 80), b); }

  /* ADR-047: incidents of a site, factory or plant without a project */
  @Get('units/:uid/incidents') @Authenticated()
  unitIncidents(@Ctx() ctx: RequestContext, @Param('uid', id) uid: string, @Query('status') status?: string) { return this.cases.list(ctx, { unitId: uid }, { status }); }

  @Post('units/:uid/incidents') @Authenticated()
  unitReport(@Ctx() ctx: RequestContext, @Param('uid', id) uid: string, @Body(new ZodPipe(quickReportBody)) b: QuickReportBody) { return this.cases.quickReport(ctx, { unitId: uid }, b); }

  @Post('incidents/:id/procedure/stages/:node') @Authenticated()
  finishStage(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Param('node') node: string, @Body(new ZodPipe(procedureStageBody)) b: { note?: string | null; expectedVersion: number }) {
    return this.cases.finishStage(ctx, iid, node.slice(0, 60), b.note ?? null, b.expectedVersion);
  }

  @Post('incidents/:id/procedure/deadlines/:did/extension') @Authenticated() @HttpCode(204)
  async procExtension(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Param('did', id) did: string, @Body(new ZodPipe(procedureExtensionBody)) b: { to: string; reason: string }) { await this.cases.requestExtension(ctx, iid, did, b.to, b.reason); }

  @Post('incidents/:id/procedure/extensions/:xid/decide') @Authenticated() @HttpCode(204)
  async procDecide(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Param('xid', id) xid: string, @Body(new ZodPipe(procedureDecisionBody)) b: { approve: boolean; note?: string | null }) { await this.cases.decideExtension(ctx, iid, xid, b.approve, b.note ?? null); }

  @Get('incidents/:id/procedure') @Authenticated()
  procedure(@Ctx() ctx: RequestContext, @Param('id', id) iid: string) { return this.cases.procedure(ctx, iid); }

  /* ---------- the investigation workspace (phase C) ---------- */
  @Get('incidents/:id/investigation') @Authenticated()
  workspace(@Ctx() ctx: RequestContext, @Param('id', id) iid: string) { return this.inv.get(ctx, iid); }

  @Put('incidents/:id/investigation') @Authenticated()
  saveWorkspace(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(workspaceBody)) b: WorkspaceBody) { return this.inv.save(ctx, iid, b); }

  @Post('incidents/:id/investigation/report') @Authenticated() @HttpCode(204)
  async report2(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(reportStepBody)) b: { step: 'submit' | 'withdraw'; expectedVersion: number }) { await this.inv.reportStep(ctx, iid, b.step, b.expectedVersion); }

  @Post('incidents/:id/investigation/hold') @Authenticated() @HttpCode(204)
  async evidenceHold(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Body(new ZodPipe(evidenceHoldBody)) b: { fileIds: string[]; hold: boolean; reason: string }) { await this.inv.hold(ctx, iid, b.fileIds, b.hold, b.reason); }

  @Get('incidents/:id/investigation/access') @Authenticated()
  evidenceAccess(@Ctx() ctx: RequestContext, @Param('id', id) iid: string) { return this.inv.accessLog(ctx, iid); }

  @Get('incidents/:id/investigation/files/:fileId') @Authenticated()
  async evidence(@Ctx() ctx: RequestContext, @Param('id', id) iid: string, @Param('fileId', id) fid: string, @Res() reply: Reply) { return this.file(reply, await this.inv.file(ctx, iid, fid)); }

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

  @Get('actions/:id') @Authenticated()
  action(@Ctx() ctx: RequestContext, @Param('id', id) aid: string) { return this.hse.action(ctx, aid); }

  @Put('actions/:id') @Authenticated() @HttpCode(204)
  async updateAction(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(actionDetailsBody)) b: ActionDetailsBody) { await this.hse.updateAction(ctx, aid, b); }

  @Post('actions/:id/extension') @Authenticated()
  extension(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(extensionBody)) b: ExtensionBody) { return this.hse.requestExtension(ctx, aid, b); }

  @Post('actions/:id/extension/decide') @Authenticated() @HttpCode(204)
  async decide(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(extensionDecisionBody)) b: { approve: boolean; note?: string | null }) { await this.hse.decideExtension(ctx, aid, b.approve, b.note ?? null); }

  @Put('actions/:id/evidence') @Authenticated() @HttpCode(204)
  async actionEvidence(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(actionEvidenceBody)) b: { fileIds: string[]; note?: string | null }) { await this.hse.setActionEvidence(ctx, aid, b.fileIds, b.note ?? null); }

  @Get('actions/:id/files/:fileId') @Authenticated()
  async actionFileGet(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Param('fileId', id) fid: string, @Res() reply: Reply) { return this.file(reply, await this.hse.actionFile(ctx, aid, fid)); }

  @Post('actions/:id/step') @Authenticated() @HttpCode(204)
  async actionStep(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(hseActionStepBody)) b: HseActionStepBody) { await this.hse.actionStep(ctx, aid, b); }

  /* ---------- man-hours and statistics ---------- */
  @Get('projects/:projectId/exposure') @Authenticated()
  exposure(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string) { return this.hse.exposure(ctx, pid); }

  @Post('projects/:projectId/exposure') @Authenticated() @HttpCode(201)
  addExposure(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Body(new ZodPipe(exposureBody)) b: ExposureBody) { return this.hse.addExposure(ctx, pid, b); }

  @Delete('projects/:projectId/exposure/:eid') @Authenticated() @HttpCode(204)
  async removeExposure(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Param('eid', id) eid: string) { await this.hse.removeExposure(ctx, pid, eid); }

  /* man-hours of a site without a project (ADR-047 phase 5b) */
  @Get('units/:uid/exposure') @Authenticated()
  unitExposure(@Ctx() ctx: RequestContext, @Param('uid', id) uid: string) { return this.hse.exposure(ctx, { unitId: uid }); }

  @Post('units/:uid/exposure') @Authenticated() @HttpCode(201)
  addUnitExposure(@Ctx() ctx: RequestContext, @Param('uid', id) uid: string, @Body(new ZodPipe(exposureBody)) b: ExposureBody) { return this.hse.addExposure(ctx, { unitId: uid }, b); }

  @Delete('units/:uid/exposure/:eid') @Authenticated() @HttpCode(204)
  async removeUnitExposure(@Ctx() ctx: RequestContext, @Param('uid', id) uid: string, @Param('eid', id) eid: string) { await this.hse.removeExposure(ctx, { unitId: uid }, eid); }

  /* ---------- quality control, step Q-1 (QUALITY_DESIGN.md): /hse/quality/{projects|units}/:id/... ---------- */
  private qw(kind: string, id: string) { return kind === 'projects' ? { projectId: id } : { unitId: id }; }
  @Get('quality/:kind/:pid') @Authenticated()
  qRegister(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string) { return this.quality.register(ctx, this.qw(k, pid)); }

  @Get('quality/:kind/:pid/plan') @Authenticated()
  qPlan(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Query(new ZodPipe(z.strictObject({ work: z.string().min(3).max(220) }))) q: { work: string }) { return this.quality.plan(ctx, this.qw(k, pid), q.work); }

  @Put('quality/:kind/:pid/plan') @Authenticated() @HttpCode(204)
  async qSavePlan(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Body(new ZodPipe(itpBody)) b: ItpBody) { await this.quality.savePlan(ctx, this.qw(k, pid), b); }

  @Post('quality/:kind/:pid/inspections') @Authenticated() @HttpCode(201)
  qRequest(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Body(new ZodPipe(inspectionBody)) b: InspectionBody) { return this.quality.request(ctx, this.qw(k, pid), b); }

  @Post('quality/inspections/:iid/result') @Authenticated()
  qResult(@Ctx() ctx: RequestContext, @Param('iid', id) iid: string, @Body(new ZodPipe(inspectionResultBody)) b: InspectionResultBody) { return this.quality.result(ctx, iid, b); }

  @Post('quality/inspections/:iid/cancel') @Authenticated() @HttpCode(204)
  async qCancel(@Ctx() ctx: RequestContext, @Param('iid', id) iid: string, @Body(new ZodPipe(hseReasonBody)) b: { reason: string }) { await this.quality.cancelInspection(ctx, iid, b.reason); }

  @Post('quality/:kind/:pid/ncrs') @Authenticated() @HttpCode(201)
  qRaise(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Body(new ZodPipe(ncrBody)) b: NcrBody) { return this.quality.raiseNcr(ctx, this.qw(k, pid), b); }

  @Get('quality/ncrs/:nid') @Authenticated()
  qNcr(@Ctx() ctx: RequestContext, @Param('nid', id) nid: string) { return this.quality.ncr(ctx, nid); }

  @Put('quality/ncrs/:nid') @Authenticated() @HttpCode(204)
  async qNcrUpdate(@Ctx() ctx: RequestContext, @Param('nid', id) nid: string, @Body(new ZodPipe(ncrDetailsBody)) b: NcrDetailsBody) { await this.quality.updateNcr(ctx, nid, b); }

  @Post('quality/ncrs/:nid/step') @Authenticated() @HttpCode(204)
  async qNcrStep(@Ctx() ctx: RequestContext, @Param('nid', id) nid: string, @Body(new ZodPipe(ncrStepBody)) b: NcrStepBody) { await this.quality.ncrStep(ctx, nid, b); }

  @Post('quality/ncrs/:nid/actions') @Authenticated() @HttpCode(201)
  qNcrAction(@Ctx() ctx: RequestContext, @Param('nid', id) nid: string, @Body(new ZodPipe(hseActionBody)) b: HseActionBody) { return this.quality.ncrAction(ctx, nid, { title: b.title, owner: b.owner, dueOn: b.dueOn, kind: b.kind, priority: b.priority, effectivenessCriteria: b.effectivenessCriteria ?? null }); }

  @Get('quality/ncrs/:nid/files/:fid') @Authenticated()
  async qNcrFile(@Ctx() ctx: RequestContext, @Param('nid', id) nid: string, @Param('fid', id) fid: string, @Res() reply: Reply) { return this.file(reply, await this.quality.ncrFile(ctx, nid, fid)); }

  @Post('quality/:kind/:pid/punch') @Authenticated() @HttpCode(201)
  qPunch(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Body(new ZodPipe(punchBody)) b: PunchBody) { return this.quality.addPunch(ctx, this.qw(k, pid), b); }

  @Post('quality/punch/:xid/step') @Authenticated() @HttpCode(204)
  async qPunchStep(@Ctx() ctx: RequestContext, @Param('xid', id) xid: string, @Body(new ZodPipe(punchStepBody)) b: { step: 'ready' | 'close' | 'return' | 'void'; note?: string | null }) { await this.quality.punchStep(ctx, xid, b.step, b.note ?? null); }

  /* ---------- specialist validation register (ADR-047 phase 6) ---------- */
  @Get('validation') @Authenticated()
  validationList(@Ctx() ctx: RequestContext) { return this.validation.list(ctx); }

  @Get('validation/:group/:item') @Authenticated()
  validationItem(@Ctx() ctx: RequestContext, @Param('group', group) g: string, @Param('item', item) i: string) { return this.validation.get(ctx, g, i); }

  @Post('validation/:group/:item/reviews') @Authenticated() @HttpCode(201)
  validationRecord(@Ctx() ctx: RequestContext, @Param('group', group) g: string, @Param('item', item) i: string, @Body(new ZodPipe(validationReviewBody)) b: ValidationReviewBody) { return this.validation.record(ctx, g, i, b); }

  @Get('validation/reviews/:rid/files/:fid') @Authenticated()
  async validationFile(@Ctx() ctx: RequestContext, @Param('rid', id) rid: string, @Param('fid', id) fid: string, @Res() reply: Reply) { return this.file(reply, await this.validation.readFile(ctx, rid, fid)); }

  /* ---------- lessons learned and safety alerts (ADR-047 phase 5b) ---------- */
  @Get('lessons') @Authenticated()
  lessonList(@Ctx() ctx: RequestContext, @Query(new ZodPipe(lessonQuery)) q: { state?: string; kind?: string; q?: string; tag?: string; incident?: string }) { return this.lessons.list(ctx, q); }

  @Get('lessons/pending') @Authenticated()
  lessonsPending(@Ctx() ctx: RequestContext) { return this.lessons.pending(ctx); }

  @Post('lessons') @Authenticated() @HttpCode(201)
  lessonCreate(@Ctx() ctx: RequestContext, @Body(new ZodPipe(lessonBody)) b: LessonBody) { return this.lessons.create(ctx, b); }

  @Get('lessons/:id') @Authenticated()
  lesson(@Ctx() ctx: RequestContext, @Param('id', id) lid: string) { return this.lessons.get(ctx, lid); }

  @Put('lessons/:id') @Authenticated() @HttpCode(204)
  async lessonUpdate(@Ctx() ctx: RequestContext, @Param('id', id) lid: string, @Body(new ZodPipe(lessonBody)) b: LessonBody) { await this.lessons.update(ctx, lid, b); }

  @Post('lessons/:id/step') @Authenticated() @HttpCode(204)
  async lessonStep(@Ctx() ctx: RequestContext, @Param('id', id) lid: string, @Body(new ZodPipe(lessonStepBody)) b: LessonStepBody) { await this.lessons.step(ctx, lid, b); }

  @Post('lessons/:id/acknowledge') @Authenticated() @HttpCode(204)
  async lessonAck(@Ctx() ctx: RequestContext, @Param('id', id) lid: string, @Body(new ZodPipe(lessonAckBody)) b: { note?: string | null }) { await this.lessons.acknowledge(ctx, lid, b.note ?? null); }

  @Post('lessons/:id/remind') @Authenticated()
  lessonRemind(@Ctx() ctx: RequestContext, @Param('id', id) lid: string) { return this.lessons.remind(ctx, lid); }

  @Get('projects/:projectId/dashboard') @Authenticated()
  dashboard(@Ctx() ctx: RequestContext, @Param('projectId', id) pid: string, @Query(new ZodPipe(z.strictObject({ from: date, to: date, all: z.enum(['1']).optional() }))) q: { from: string; to: string; all?: string }) {
    return this.hse.dashboard(ctx, pid, { from: q.from, to: q.to, allUnits: q.all === '1' });
  }
}
