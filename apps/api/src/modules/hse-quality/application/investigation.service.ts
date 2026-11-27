/* The investigation workspace of an incident (ADR-046 phase C; docs/architecture/INCIDENT_INVESTIGATION_WORKFLOW.md).
   The safety officers, the investigation leader and the team members work in it while the incident is assessed or
   under investigation; only a safety officer validates or rejects a cause (a person decides a conclusion, never the
   software); confidential interviews are read by the safety officers and the leader only; evidence and interview files
   are documents linked to the investigation. The report is submitted by the leader and approved when the investigation
   is completed or at the management review (incident.service.ts). */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { checkWorkspace, minimalCutSets, emptyWorkspace, incidentCategory, investigationBlocks, isHighPotential, needsFormalInvestigation, type InvestigationWorkspace } from '@pax/domain';
import type { RequestContext, WorkspaceBody } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { DocumentsService } from '../../documents/public-api';
import { HseService } from './hse.service';

type Row = Record<string, any>;
const json = <T>(v: unknown): T => { if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return v as T; } };
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const state = (m: string) => new ProblemException(409, 'invalid-state', m);
const EDITABLE = ['assessed', 'investigating'];

@Injectable()
export class InvestigationService {
  constructor(
    @Inject(HseService) private readonly hse: HseService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  /* the workspace row of an incident (created empty the first time) */
  async load(db: Kysely<any>, r: Row): Promise<{ id: unknown | null; w: InvestigationWorkspace; version: number }> {
    const x = await db.selectFrom('hse_investigations').selectAll().where('incident_id', '=', r.id).executeTakeFirst();
    return x ? { id: x.id, w: { ...emptyWorkspace(), ...json<InvestigationWorkspace>(x.data) }, version: Number(x.version) } : { id: null, w: emptyWorkspace(), version: 0 };
  }

  private roles(r: Row, a: { manage: boolean; me: string }, w: InvestigationWorkspace) {
    const leader = !!r.investigation_owner && fromBin(r.investigation_owner) === a.me;
    const team = w.team.includes(a.me);
    return { leader, team, edit: (a.manage || leader || team) && EDITABLE.includes(r.status) && w.report.status === 'draft', confidential: a.manage || leader };
  }

  async get(ctx: RequestContext, incidentId: string) {
    const { r, a } = await this.hse.incidentRow(ctx, incidentId);
    const { w, version } = await this.load(a.db, r);
    const ro = this.roles(r, a, w);
    if (!a.view && !ro.team && !ro.leader) throw new ProblemException(404, 'not-found', 'Not found');
    const c = await this.hse.controls(a.db, this.hse.where(r));
    const category = incidentCategory({ kind: r.kind, injuryClass: r.injury_class, permanent: Boolean(r.permanent) });
    const potential = (r.severity ? json<{ potential?: Record<string, number> }>(r.severity) : {}).potential;
    const formal = needsFormalInvestigation(c.on('hse.formal-investigation-team'), isHighPotential(potential) || category === 1, category);
    /* confidential interviews: the safety officers and the leader read them; others see that they exist */
    const interviews = w.interviews.map((i) => (i.confidential && !ro.confidential ? { ...i, person: '', summary: '', fileIds: [] as string[], hidden: true } : { ...i, hidden: false }));
    /* confidential evidence: the safety officers and the leader read it; others see that it exists */
    const evidence = w.evidence.map((e) => (e.confidentiality === 'confidential' && !ro.confidential ? { ...e, description: '', location: null, fileIds: [] as string[], custody: [], annotations: [], hidden: true } : { ...e, hidden: false }));
    const files = await this.documents.list(a.db, { module: 'hse-quality', type: 'investigation', id: incidentId }, 'attachment');
    const hiddenFiles = new Set([...w.interviews.filter((i) => i.confidential && !ro.confidential).flatMap((i) => i.fileIds), ...w.evidence.filter((e) => e.confidentiality === 'confidential' && !ro.confidential).flatMap((e) => e.fileIds)]);
    return {
      ...w, interviews, evidence, version, files: files.filter((f) => !hiddenFiles.has(f.id)), formal, blocks: investigationBlocks(w, formal),
      cutSets: minimalCutSets(w.faultTree ?? []), integrity: await this.documents.integrityOf(a.db, files.filter((f) => !hiddenFiles.has(f.id)).map((f) => f.id)),
      can: { edit: ro.edit, validate: a.manage && EDITABLE.includes(r.status), submit: (a.manage || ro.leader) && EDITABLE.includes(r.status) && w.report.status === 'draft', withdraw: a.manage && w.report.status === 'submitted' && EDITABLE.includes(r.status) },
      names: await this.hse.names([...w.team, ...w.causes.map((x) => x.validatedBy ?? ''), w.report.submittedBy ?? '', w.report.approvedBy ?? '']),
    };
  }

  async save(ctx: RequestContext, incidentId: string, b: WorkspaceBody): Promise<{ version: number }> {
    const { r, a } = await this.hse.incidentRow(ctx, incidentId);
    const cur = await this.load(a.db, r);
    const ro = this.roles(r, a, cur.w);
    if (!ro.edit) throw (EDITABLE.includes(r.status) ? denied('The safety officers, the leader and the team work on the investigation; a submitted report is withdrawn first') : state('The investigation is worked on while the incident is assessed or under investigation'));
    if (b.expectedVersion !== cur.version) throw new ProblemException(409, 'version-conflict', 'Changed by someone else');
    const old = new Map(cur.w.causes.map((c) => [c.id, c]));
    const now = new Date().toISOString();
    /* a conclusion is a person's: only a safety officer validates or rejects a cause; the one who did it is kept */
    for (const c of b.causes) {
      const was = old.get(c.id);
      if (c.status !== 'hypothesis' && c.status !== was?.status && !a.manage) throw denied('A safety officer validates or rejects a cause');
    }
    /* confidential interviews the person cannot read are kept as they were */
    const keepHidden = ro.confidential ? [] : cur.w.interviews.filter((i) => i.confidential);
    const keepEvidence = ro.confidential ? [] : cur.w.evidence.filter((e) => e.confidentiality === 'confidential');
    const interviews = [...b.interviews.filter((i) => !keepHidden.some((h) => h.id === i.id)), ...keepHidden];
    const w: InvestigationWorkspace = {
      scope: b.scope ?? null, objectives: b.objectives ?? null, termsOfReference: b.termsOfReference ?? null, plan: b.plan ?? null, team: b.team, methods: b.methods,
      timeline: b.timeline, evidence: [...b.evidence.filter((e) => !keepEvidence.some((h) => h.id === e.id)).map((e) => ({ ...e, location: e.location ?? null, collectedBy: e.collectedBy ?? null, collectedAt: e.collectedAt ?? null, confidentiality: e.confidentiality ?? 'internal', annotations: e.annotations ?? [] })), ...keepEvidence], interviews: interviews.map(({ hidden, ...i }: typeof interviews[number] & { hidden?: boolean }) => { void hidden; return { ...i, role: i.role ?? null, interviewer: i.interviewer ?? null }; }),
      causes: b.causes.map((c) => { const was = old.get(c.id); const changed = c.status !== 'hypothesis' && c.status !== was?.status;
        return { ...c, parentId: c.parentId ?? null, validatedBy: c.status === 'hypothesis' ? null : changed ? a.me : was?.validatedBy ?? a.me, validatedAt: c.status === 'hypothesis' ? null : changed ? now : was?.validatedAt ?? now }; }),
      barriers: b.barriers.map((x) => ({ ...x, causeId: x.causeId ?? null, note: x.note ?? null })), findings: b.findings,
      recommendations: b.recommendations.map((x) => ({ ...x, causeId: x.causeId ?? null, actionId: x.actionId ?? cur.w.recommendations.find((y) => y.id === x.id)?.actionId ?? null })),
      topEvent: b.topEvent ?? null, threats: b.threats, consequences: b.consequences,
      faultTree: b.faultTree ?? cur.w.faultTree ?? [], eightD: b.eightD ?? cur.w.eightD ?? {}, members: b.members ?? cur.w.members ?? [],
      report: { ...cur.w.report, summary: b.summary ?? null, conclusions: b.conclusions ?? null,
        /* the preliminary findings are kept apart from the final conclusions, with when they were first written */
        preliminary: b.preliminary ?? cur.w.report.preliminary ?? null, preliminaryAt: cur.w.report.preliminaryAt ?? (b.preliminary ? new Date().toISOString() : null) },
    };
    const issues = checkWorkspace(w);
    if (issues.length) throw new ProblemException(400, 'validation', 'Check the links of the investigation', {}, issues.map((i) => ({ path: i.path, message: i.code })));
    const fileIds = [...new Set([...w.evidence.flatMap((e) => e.fileIds), ...w.interviews.flatMap((i) => i.fileIds)])];
    await a.db.transaction().execute(async (trx) => {
      if (cur.id) await trx.updateTable('hse_investigations').set((eb) => ({ data: JSON.stringify(w), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', cur.id as never).execute();
      else await trx.insertInto('hse_investigations').values({ id: toBin(uuidv7()), incident_id: r.id, project_id: r.project_id, data: JSON.stringify(w), report_status: 'draft', created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.documents.sync(trx, ctx, { module: 'hse-quality', type: 'investigation', id: incidentId }, 'attachment', fileIds);
      const validated = w.causes.filter((c) => c.status === 'validated' && old.get(c.id)?.status !== 'validated').map((c) => c.id);
      await this.audit.record(trx, ctx, { action: 'hse.investigation.saved', objectModule: 'hse-quality', objectType: 'incident', objectId: incidentId, projectId: this.hse.pid(r),
        changes: { causes: w.causes.length, validated, evidence: w.evidence.length, interviews: w.interviews.length } });
    });
    return { version: cur.version + 1 };
  }

  /* the leader (or a safety officer) submits the report; a safety officer withdraws it to change it again */
  async reportStep(ctx: RequestContext, incidentId: string, step: 'submit' | 'withdraw', expectedVersion: number): Promise<void> {
    const { r, a } = await this.hse.incidentRow(ctx, incidentId);
    const cur = await this.load(a.db, r);
    if (!cur.id) throw state('Nothing to submit yet');
    if (expectedVersion !== cur.version) throw new ProblemException(409, 'version-conflict', 'Changed by someone else');
    const ro = this.roles(r, a, cur.w);
    if (step === 'submit') {
      if (!(a.manage || ro.leader)) throw denied('The leader of the investigation submits its report');
      if (!EDITABLE.includes(r.status) || cur.w.report.status !== 'draft') throw state('Only a draft report is submitted');
      if (investigationBlocks(cur.w, false).length) throw new ProblemException(409, 'investigation-needed', 'Validate the root cause first');
    } else {
      if (!a.manage) throw denied('A safety officer withdraws a submitted report');
      if (cur.w.report.status !== 'submitted') throw state('Only a submitted report is withdrawn');
    }
    const report = step === 'submit' ? { ...cur.w.report, status: 'submitted' as const, submittedBy: a.me, submittedAt: new Date().toISOString() } : { ...cur.w.report, status: 'draft' as const, submittedBy: null, submittedAt: null };
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_investigations').set((eb) => ({ data: JSON.stringify({ ...cur.w, report }), report_status: report.status, updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', cur.id as never).execute();
      await this.audit.record(trx, ctx, { action: `hse.investigation.${step}`, objectModule: 'hse-quality', objectType: 'incident', objectId: incidentId, projectId: this.hse.pid(r), changes: {} });
    });
  }

  /* approved when the investigation is completed without review, or by the management review (called in the step's transaction) */
  async approveReport(db: Kysely<any>, r: Row, by: string): Promise<void> {
    const cur = await this.load(db, r);
    if (!cur.id) return;
    const report = { ...cur.w.report, status: 'approved' as const, approvedBy: by, approvedAt: new Date().toISOString(), submittedBy: cur.w.report.submittedBy ?? by, submittedAt: cur.w.report.submittedAt ?? new Date().toISOString() };
    await db.updateTable('hse_investigations').set((eb) => ({ data: JSON.stringify({ ...cur.w, report }), report_status: 'approved', updated_by: toBin(by), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', cur.id as never).execute();
  }
  /* back to draft when the review returns it or the case reopens */
  async reopenReport(db: Kysely<any>, r: Row, by: string): Promise<void> {
    const cur = await this.load(db, r);
    if (!cur.id || cur.w.report.status === 'draft') return;
    const report = { ...cur.w.report, status: 'draft' as const, approvedBy: null, approvedAt: null, submittedBy: null, submittedAt: null };
    await db.updateTable('hse_investigations').set((eb) => ({ data: JSON.stringify({ ...cur.w, report }), report_status: 'draft', updated_by: toBin(by), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', cur.id as never).execute();
  }

  /* evidence is read with its integrity checked and each reading logged */
  async file(ctx: RequestContext, incidentId: string, fileId: string) {
    const ws = await this.get(ctx, incidentId);
    if (!ws.files.some((f) => f.id === fileId)) throw new ProblemException(404, 'not-found', 'Not found');
    return this.documents.read(ctx, fileId, { module: 'hse-quality', type: 'investigation', id: incidentId }, { log: true });
  }

  /* legal hold: the files stay whatever happens to the record (a safety officer, with the reason) */
  async hold(ctx: RequestContext, incidentId: string, fileIds: string[], hold: boolean, reason: string): Promise<void> {
    const { r, a } = await this.hse.incidentRow(ctx, incidentId);
    if (!a.manage) throw denied('A safety officer puts evidence on legal hold');
    const linked = new Set((await this.documents.list(a.db, { module: 'hse-quality', type: 'investigation', id: incidentId }, 'attachment')).map((f) => f.id));
    if (fileIds.some((f) => !linked.has(f))) throw new ProblemException(404, 'not-found', 'Not found');
    await a.db.transaction().execute(async (trx) => {
      await this.documents.setHold(trx, ctx, fileIds, hold, reason);
      await this.audit.record(trx, ctx, { action: hold ? 'hse.evidence.held' : 'hse.evidence.released', objectModule: 'hse-quality', objectType: 'incident', objectId: incidentId, projectId: this.hse.pid(r), changes: { files: fileIds, reason } });
    });
  }

  /* who read the evidence files, and when (safety officers) */
  async accessLog(ctx: RequestContext, incidentId: string) {
    const { a } = await this.hse.incidentRow(ctx, incidentId);
    if (!a.manage) throw denied('The safety officers read the access history of evidence');
    const files = await this.documents.list(a.db, { module: 'hse-quality', type: 'investigation', id: incidentId }, 'attachment');
    const items = await this.documents.accessOf(a.db, files.map((f) => f.id));
    return { items, names: await this.hse.names(items.map((i) => i.userId)) };
  }
}
