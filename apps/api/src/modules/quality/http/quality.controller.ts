/* Quality assurance and control API (ADR-049; docs/modules/QUALITY_DESIGN.md). The module's entitlement is checked at the
   door (quality); the place and the record's own scope in the service (404 outside it). */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import {
  actionDetailsBody, actionEvidenceBody, extensionBody, extensionDecisionBody, hseActionBody, hseActionStepBody, hseReasonBody, idParam,
  inspectionBody, inspectionResultBody, itpBody, ncrBody, ncrDetailsBody, ncrStepBody, punchBody, punchStepBody,
  auditBody, auditStepBody, checklistBody, checklistTemplateBody, findingBody, receivingBody, receivingResultBody,
  type AuditBody, type AuditStepBody, type ChecklistBody, type ChecklistTemplateBody, type FindingBody, type ReceivingBody, type ReceivingResultBody,
  type ActionDetailsBody, type ExtensionBody, type HseActionBody, type HseActionStepBody, type InspectionBody, type InspectionResultBody, type ItpBody, type NcrBody, type NcrDetailsBody, type NcrStepBody, type PunchBody, type RequestContext,
} from '@pax/shared';
import { z } from 'zod';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { QualityService } from '../application/quality.service';
import { QualityRecordsService } from '../application/quality-records.service';

const id = new ZodPipe(idParam);
const placeKind = new ZodPipe(z.enum(['projects', 'units']));
type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };

@Controller('v1/quality')
export class QualityController {
  constructor(@Inject(QualityService) private readonly quality: QualityService, @Inject(QualityRecordsService) private readonly records: QualityRecordsService) {}

  private file(reply: Reply, f: { name: string; mime: string; bytes: Uint8Array }) {
    reply.header('content-type', f.mime);
    reply.header('content-disposition', `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('cache-control', 'private, max-age=300');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.send(Buffer.from(f.bytes));
  }
  private w(kind: string, pid: string) { return kind === 'projects' ? { projectId: pid } : { unitId: pid }; }

  /* ---------- the register of a place, its plans, requests, nonconformities and punch items ---------- */
  @Get(':kind/:pid') @Authenticated()
  register(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string) { return this.quality.register(ctx, this.w(k, pid)); }

  @Get(':kind/:pid/plan') @Authenticated()
  plan(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Query(new ZodPipe(z.strictObject({ work: z.string().min(3).max(220) }))) q: { work: string }) { return this.quality.plan(ctx, this.w(k, pid), q.work); }

  /* Q-x: the acceptance grid of a work measured by place (component × place) */
  @Get(':kind/:pid/acceptance') @Authenticated()
  acceptance(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Query(new ZodPipe(z.strictObject({ work: z.string().uuid() }))) q: { work: string }) { return this.quality.acceptance(ctx, this.w(k, pid), q.work); }
  @Put(':kind/:pid/plan') @Authenticated() @HttpCode(204)
  async savePlan(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Body(new ZodPipe(itpBody)) b: ItpBody) { await this.quality.savePlan(ctx, this.w(k, pid), b); }

  @Post(':kind/:pid/inspections') @Authenticated() @HttpCode(201)
  request(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Body(new ZodPipe(inspectionBody)) b: InspectionBody) { return this.quality.request(ctx, this.w(k, pid), b); }

  @Post(':kind/:pid/ncrs') @Authenticated() @HttpCode(201)
  raise(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Body(new ZodPipe(ncrBody)) b: NcrBody) { return this.quality.raiseNcr(ctx, this.w(k, pid), b); }

  @Post(':kind/:pid/punch') @Authenticated() @HttpCode(201)
  punch(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Body(new ZodPipe(punchBody)) b: PunchBody) { return this.quality.addPunch(ctx, this.w(k, pid), b); }

  /* ---------- inspection requests ---------- */
  @Post('inspections/:iid/result') @Authenticated()
  result(@Ctx() ctx: RequestContext, @Param('iid', id) iid: string, @Body(new ZodPipe(inspectionResultBody)) b: InspectionResultBody) { return this.quality.result(ctx, iid, b); }

  @Post('inspections/:iid/cancel') @Authenticated() @HttpCode(204)
  async cancel(@Ctx() ctx: RequestContext, @Param('iid', id) iid: string, @Body(new ZodPipe(hseReasonBody)) b: { reason: string }) { await this.quality.cancelInspection(ctx, iid, b.reason); }

  /* ---------- nonconformities ---------- */
  @Get('ncrs/:nid') @Authenticated()
  ncr(@Ctx() ctx: RequestContext, @Param('nid', id) nid: string) { return this.quality.ncr(ctx, nid); }

  @Put('ncrs/:nid') @Authenticated() @HttpCode(204)
  async ncrUpdate(@Ctx() ctx: RequestContext, @Param('nid', id) nid: string, @Body(new ZodPipe(ncrDetailsBody)) b: NcrDetailsBody) { await this.quality.updateNcr(ctx, nid, b); }

  @Post('ncrs/:nid/step') @Authenticated() @HttpCode(204)
  async ncrStep(@Ctx() ctx: RequestContext, @Param('nid', id) nid: string, @Body(new ZodPipe(ncrStepBody)) b: NcrStepBody) { await this.quality.ncrStep(ctx, nid, b); }

  @Post('ncrs/:nid/actions') @Authenticated() @HttpCode(201)
  ncrAction(@Ctx() ctx: RequestContext, @Param('nid', id) nid: string, @Body(new ZodPipe(hseActionBody)) b: HseActionBody) { return this.quality.ncrAction(ctx, nid, { title: b.title, owner: b.owner, dueOn: b.dueOn, kind: b.kind, priority: b.priority, effectivenessCriteria: b.effectivenessCriteria ?? null }); }

  @Get('ncrs/:nid/files/:fid') @Authenticated()
  async ncrFile(@Ctx() ctx: RequestContext, @Param('nid', id) nid: string, @Param('fid', id) fid: string, @Res() reply: Reply) { return this.file(reply, await this.quality.ncrFile(ctx, nid, fid)); }

  /* ---------- the corrective actions of nonconformities (the platform's action register) ---------- */
  @Get('actions/:aid') @Authenticated()
  action(@Ctx() ctx: RequestContext, @Param('aid', id) aid: string) { return this.quality.action(ctx, aid); }

  @Put('actions/:aid') @Authenticated() @HttpCode(204)
  async actionUpdate(@Ctx() ctx: RequestContext, @Param('aid', id) aid: string, @Body(new ZodPipe(actionDetailsBody)) b: ActionDetailsBody) { await this.quality.updateAction(ctx, aid, b); }

  @Post('actions/:aid/step') @Authenticated() @HttpCode(204)
  async actionStep(@Ctx() ctx: RequestContext, @Param('aid', id) aid: string, @Body(new ZodPipe(hseActionStepBody)) b: HseActionStepBody) { await this.quality.actionStep(ctx, aid, b); }

  @Post('actions/:aid/extension') @Authenticated() @HttpCode(204)
  async extension(@Ctx() ctx: RequestContext, @Param('aid', id) aid: string, @Body(new ZodPipe(extensionBody)) b: ExtensionBody) { await this.quality.requestExtension(ctx, aid, b); }

  @Post('actions/:aid/extension/decide') @Authenticated() @HttpCode(204)
  async decide(@Ctx() ctx: RequestContext, @Param('aid', id) aid: string, @Body(new ZodPipe(extensionDecisionBody)) b: { approve: boolean; note?: string | null }) { await this.quality.decideExtension(ctx, aid, b.approve, b.note ?? null); }

  @Put('actions/:aid/evidence') @Authenticated() @HttpCode(204)
  async evidence(@Ctx() ctx: RequestContext, @Param('aid', id) aid: string, @Body(new ZodPipe(actionEvidenceBody)) b: { fileIds: string[]; note?: string | null }) { await this.quality.actionEvidence(ctx, aid, b.fileIds, b.note ?? null); }

  @Get('actions/:aid/files/:fid') @Authenticated()
  async actionFile(@Ctx() ctx: RequestContext, @Param('aid', id) aid: string, @Param('fid', id) fid: string, @Res() reply: Reply) { return this.file(reply, await this.quality.actionFile(ctx, aid, fid)); }

  /* ---------- punch items ---------- */
  @Post('punch/:xid/step') @Authenticated() @HttpCode(204)
  async punchStep(@Ctx() ctx: RequestContext, @Param('xid', id) xid: string, @Body(new ZodPipe(punchStepBody)) b: { step: 'ready' | 'close' | 'return' | 'void'; note?: string | null }) { await this.quality.punchStep(ctx, xid, b.step, b.note ?? null); }

  /* ---------- step Q-2: checklist templates of the company ---------- */
  @Get('templates') @Authenticated()
  templates(@Ctx() ctx: RequestContext) { return this.records.templates(ctx); }

  @Get('templates/:tid') @Authenticated()
  template(@Ctx() ctx: RequestContext, @Param('tid', id) tid: string, @Query(new ZodPipe(z.strictObject({ version: z.coerce.number().int().min(1).optional() }))) q: { version?: number }) { return this.records.template(ctx, tid, q.version); }

  @Post('templates') @Authenticated() @HttpCode(201)
  newTemplate(@Ctx() ctx: RequestContext, @Body(new ZodPipe(checklistTemplateBody)) b: ChecklistTemplateBody) { return this.records.saveTemplate(ctx, null, b); }

  @Put('templates/:tid') @Authenticated()
  saveTemplate(@Ctx() ctx: RequestContext, @Param('tid', id) tid: string, @Body(new ZodPipe(checklistTemplateBody)) b: ChecklistTemplateBody) { return this.records.saveTemplate(ctx, tid, b); }

  @Post('templates/:tid/retire') @Authenticated() @HttpCode(204)
  async retire(@Ctx() ctx: RequestContext, @Param('tid', id) tid: string, @Body(new ZodPipe(z.strictObject({ retire: z.boolean() }))) b: { retire: boolean }) { await this.records.retireTemplate(ctx, tid, b.retire); }

  /* ---------- step Q-2: checklists, audits and incoming materials of a place ---------- */
  @Get(':kind/:pid/records') @Authenticated()
  records2(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string) { return this.records.register(ctx, this.w(k, pid)); }

  @Post(':kind/:pid/checklists') @Authenticated() @HttpCode(201)
  newChecklist(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Body(new ZodPipe(checklistBody)) b: ChecklistBody) { return this.records.saveChecklist(ctx, this.w(k, pid), null, b); }

  @Get('checklists/:cid') @Authenticated()
  checklist(@Ctx() ctx: RequestContext, @Param('cid', id) cid: string) { return this.records.checklist(ctx, cid); }

  @Put('checklists/:cid') @Authenticated()
  async saveChecklist(@Ctx() ctx: RequestContext, @Param('cid', id) cid: string, @Body(new ZodPipe(checklistBody)) b: ChecklistBody) {
    const c = await this.records.checklist(ctx, cid);
    return this.records.saveChecklist(ctx, c.projectId ? { projectId: c.projectId } : c.unitId ? { unitId: c.unitId } : {}, cid, b);
  }

  @Post('checklists/:cid/void') @Authenticated() @HttpCode(204)
  async voidChecklist(@Ctx() ctx: RequestContext, @Param('cid', id) cid: string, @Body(new ZodPipe(hseReasonBody)) b: { reason: string }) { await this.records.voidChecklist(ctx, cid, b.reason); }

  @Get(':kind/:pid/audits') @Authenticated()
  audits(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string) { return this.records.audits(ctx, this.w(k, pid)); }

  @Post(':kind/:pid/audits') @Authenticated() @HttpCode(201)
  planAudit(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Body(new ZodPipe(auditBody)) b: AuditBody) { return this.records.planAudit(ctx, this.w(k, pid), b); }

  /* audits of the company's management system (no project or site) */
  @Get('audits') @Authenticated()
  companyAudits(@Ctx() ctx: RequestContext) { return this.records.audits(ctx, {}); }

  @Post('audits') @Authenticated() @HttpCode(201)
  planCompanyAudit(@Ctx() ctx: RequestContext, @Body(new ZodPipe(auditBody)) b: AuditBody) { return this.records.planAudit(ctx, {}, b); }

  @Get('audits/:aid') @Authenticated()
  audit(@Ctx() ctx: RequestContext, @Param('aid', id) aid: string) { return this.records.auditGet(ctx, aid); }

  @Post('audits/:aid/step') @Authenticated() @HttpCode(204)
  async auditStep(@Ctx() ctx: RequestContext, @Param('aid', id) aid: string, @Body(new ZodPipe(auditStepBody)) b: AuditStepBody) { await this.records.auditStep(ctx, aid, b); }

  @Post('audits/:aid/findings') @Authenticated() @HttpCode(201)
  finding(@Ctx() ctx: RequestContext, @Param('aid', id) aid: string, @Body(new ZodPipe(findingBody)) b: FindingBody) { return this.records.addFinding(ctx, aid, b); }

  @Post('findings/:fid/actions') @Authenticated() @HttpCode(201)
  findingAction(@Ctx() ctx: RequestContext, @Param('fid', id) fid: string, @Body(new ZodPipe(hseActionBody)) b: HseActionBody) { return this.records.findingAction(ctx, fid, b); }

  @Post(':kind/:pid/receiving') @Authenticated() @HttpCode(201)
  receive(@Ctx() ctx: RequestContext, @Param('kind', placeKind) k: string, @Param('pid', id) pid: string, @Body(new ZodPipe(receivingBody)) b: ReceivingBody) { return this.records.receive(ctx, this.w(k, pid), b); }

  @Post('receiving/:rid/result') @Authenticated()
  receivingResult(@Ctx() ctx: RequestContext, @Param('rid', id) rid: string, @Body(new ZodPipe(receivingResultBody)) b: ReceivingResultBody) { return this.records.receivingResult(ctx, rid, b); }
}
