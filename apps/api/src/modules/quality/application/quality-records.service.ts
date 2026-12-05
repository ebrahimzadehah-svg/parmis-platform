/* Quality assurance and control, step Q-2 (docs/modules/QUALITY_DESIGN.md): checklist templates of the company and the
   checklists filled from them (a failed item may raise a nonconformity or a punch item at once), quality audits of a place
   or of the company with graded findings and their corrective actions, and inspection of incoming materials (a rejected
   lot raises a supplier nonconformity). Places and rights are QualityService's. Rules: @pax/domain quality-audit.ts. */
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  auditTarget, checkAuditStep, checkReceiving, checkTemplate, costOfPoorQuality, evaluateChecklist, findingNeedsAction, findingsOpen, supplierScores,
  type Answers, type AuditState, type ChecklistTemplate, type FindingGrade, type ReceivingResult,
} from '@pax/domain';
import type { AuditBody, AuditStepBody, ChecklistBody, ChecklistTemplateBody, FindingBody, HseActionBody, ReceivingBody, ReceivingResultBody, RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { LibraryService, LibraryTargets, type MaterializeInput } from '../../library/public-api';
import { NotificationService } from '../../notification/public-api';
import { CapaService } from '../../workflow/public-api';
import { QualityService, type Access, type Where } from './quality.service';

type Row = Record<string, any>;
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (m: string, path: string) => new ProblemException(400, 'validation', m, {}, [{ path, message: 'invalid' }]);
const state = (m: string) => new ProblemException(409, 'invalid-state', m);
const CLOSED = ['effective', 'partially-effective', 'completed', 'superseded', 'cancelled'];

@Injectable()
export class QualityRecordsService implements OnModuleInit {
  constructor(
    @Inject(QualityService) private readonly q: QualityService,
    @Inject(CapaService) private readonly capa: CapaService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(LibraryTargets) private readonly libraryTargets: LibraryTargets,
    @Inject(LibraryService) private readonly library: LibraryService,
  ) {}

  /* ADR-054: quality runs the library's checklists. An adopted version becomes a company checklist template (or the next
     version of the one adopted before); the template's own rules apply, as when quality control writes one. */
  onModuleInit(): void {
    this.libraryTargets.register({ category: 'checklist', module: 'quality', payloadType: 'checklist@1', materialize: (trx, ctx, actor, input) => this.materializeTemplate(trx, ctx, actor, input),
      /* checklists still in draft on that template version */
      inFlight: async (db, ctx, ref, before, page) => {
        let q = db.selectFrom('qc_checklists').selectAll().where('template_id', '=', toBin(String(ref.templateId))).where('template_version', '>=', Number(ref.version)).where('state', '=', 'draft');
        if (before !== null) q = q.where('template_version', '<', before);
        /* AUD-001: counted and named only where the reader may open them (the checklist page's own rule: access to its
           place); access is asked once per place */
        const rows = await q.orderBy('created_at').limit(5000).execute();
        const byPlace = new Map<string, boolean>();
        const seen: typeof rows = [];
        for (const r of rows) {
          const w = this.q.whereOf(r); const k = JSON.stringify(w);
          if (!byPlace.has(k)) byPlace.set(k, await this.q.access(ctx, w).then(() => true, () => false));
          if (byPlace.get(k)) seen.push(r);
        }
        return { total: seen.length, items: seen.slice(page.offset, page.offset + page.limit).map((r) => ({ label: String(r.number ?? r.title), link: `/quality/checklist/${fromBin(r.id)}` })) };
      } });
  }
  private async materializeTemplate(trx: Kysely<any>, ctx: RequestContext, actor: string, input: MaterializeInput): Promise<{ engineKey: string; ref: Record<string, unknown> }> {
    const sections = (input.payload as { sections: ChecklistTemplateBody['sections'] }).sections;
    const issues = checkTemplate({ sections });
    if (issues.length) throw new ProblemException(400, 'validation', 'The template is not valid', {}, issues.map((i) => ({ path: i.path, message: i.code })));
    const t = instant(new Date());
    const name = (input.title[ctx.locale as 'fa' | 'en' | 'fr'] || input.title.en || input.title.fa || input.title.fr).slice(0, 200);
    let tid = input.engineKey; let version = 1;
    if (tid) {
      const r = await trx.selectFrom('qc_checklist_templates').selectAll().where('id', '=', toBin(tid)).forUpdate().executeTakeFirst();
      if (!r) throw notFound();
      version = Number(r.current_version) + 1;
      /* the company's own name for it is kept; the content becomes the next version */
      await trx.updateTable('qc_checklist_templates').set({ current_version: version, status: 'active', updated_by: toBin(actor), updated_at: t }).where('id', '=', r.id).execute();
    } else {
      tid = uuidv7();
      const summary = input.summary ? (input.summary[ctx.locale as 'fa' | 'en' | 'fr'] || input.summary.en || input.summary.fa) : null;
      await trx.insertInto('qc_checklist_templates').values({ id: toBin(tid), name, description: summary ? summary.slice(0, 1000) : null, tags: JSON.stringify(input.tags.slice(0, 20)), status: 'active', current_version: 1, created_by: toBin(actor), updated_by: toBin(actor) }).execute();
    }
    await trx.insertInto('qc_checklist_template_versions').values({ id: toBin(uuidv7()), template_id: toBin(tid), version, sections: JSON.stringify(sections), created_by: toBin(actor), created_at: t }).execute();
    return { engineKey: tid, ref: { templateId: tid, version } };
  }

  /* ---------------------------------------------------------------- checklist templates (company) */
  private templateView(r: Row, v?: Row) {
    return { id: fromBin(r.id), name: r.name as string, description: r.description ?? null, tags: json<string[]>(r.tags, []), status: r.status as 'active' | 'retired', version: Number(r.current_version), sections: v ? json<ChecklistTemplate['sections']>(v.sections, []) : undefined, updatedAt: iso(r.updated_at) };
  }
  async templates(ctx: RequestContext) {
    const a = await this.q.access(ctx, {});
    const rows = await a.db.selectFrom('qc_checklist_templates').selectAll().orderBy('name').execute();
    return { items: rows.map((r) => this.templateView(r)), can: { manage: a.manage } };
  }
  async template(ctx: RequestContext, id: string, version?: number) {
    const db = this.dbOf(ctx);
    const r = await db.selectFrom('qc_checklist_templates').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const v = await db.selectFrom('qc_checklist_template_versions').selectAll().where('template_id', '=', r.id).where('version', '=', version ?? Number(r.current_version)).executeTakeFirst();
    return this.templateView(r, v);
  }
  async saveTemplate(ctx: RequestContext, id: string | null, b: ChecklistTemplateBody): Promise<{ id: string; version: number }> {
    const a = await this.q.access(ctx, {});
    if (!a.manage) throw denied('Quality control of the company writes the checklist templates');
    const issues = checkTemplate({ sections: b.sections });
    if (issues.length) throw new ProblemException(400, 'validation', 'The template is not valid', {}, issues.map((i) => ({ path: i.path, message: i.code })));
    const now = instant(new Date());
    return a.db.transaction().execute(async (trx) => {
      let tid = id; let version = 1;
      if (tid) {
        const r = await trx.selectFrom('qc_checklist_templates').selectAll().where('id', '=', toBin(tid)).forUpdate().executeTakeFirst();
        if (!r) throw notFound();
        version = Number(r.current_version) + 1;
        await trx.updateTable('qc_checklist_templates').set((eb) => ({ name: b.name, description: b.description ?? null, tags: JSON.stringify(b.tags), current_version: version, status: 'active', updated_by: toBin(a.me), updated_at: now, version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      } else {
        tid = uuidv7();
        await trx.insertInto('qc_checklist_templates').values({ id: toBin(tid), name: b.name, description: b.description ?? null, tags: JSON.stringify(b.tags), status: 'active', current_version: 1, created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      }
      /* an adopted library template edited by the company is now its own (a newer PAX version will say so) */
      if (id) await this.library.noteEngineEdit(trx, 'quality', tid);
      /* a filled checklist keeps the version it was filled with: a change makes a new version */
      await trx.insertInto('qc_checklist_template_versions').values({ id: toBin(uuidv7()), template_id: toBin(tid), version, sections: JSON.stringify(b.sections), created_by: toBin(a.me), created_at: now }).execute();
      await this.audit.record(trx, ctx, { action: 'quality.template.saved', objectModule: 'quality', objectType: 'checklist-template', objectId: tid, changes: { name: b.name, version, items: b.sections.reduce((n, s) => n + s.items.length, 0) } });
      return { id: tid, version };
    });
  }
  async retireTemplate(ctx: RequestContext, id: string, retire: boolean): Promise<void> {
    const a = await this.q.access(ctx, {});
    if (!a.manage) throw denied('Quality control of the company manages the checklist templates');
    await a.db.updateTable('qc_checklist_templates').set({ status: retire ? 'retired' : 'active', updated_by: toBin(a.me), updated_at: instant(new Date()) }).where('id', '=', toBin(id)).execute();
  }

  /* ---------------------------------------------------------------- checklists (at a place) */
  private checklistView(r: Row) {
    return {
      id: fromBin(r.id), number: r.number ?? null, title: r.title as string, templateId: fromBin(r.template_id), templateVersion: Number(r.template_version), workItemId: r.work_item_id ? fromBin(r.work_item_id) : null, workLabel: r.work_label ?? null,
      location: r.location ?? null, answers: json<Answers>(r.answers, {}), state: r.state as 'draft' | 'submitted' | 'void', result: (r.result ?? null) as 'pass' | 'fail' | null, score: r.score === null ? null : Number(r.score),
      projectId: r.project_id ? fromBin(r.project_id) : null, unitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null,
      submittedBy: r.submitted_by ? fromBin(r.submitted_by) : null, submittedAt: iso(r.submitted_at), createdBy: fromBin(r.created_by), createdAt: iso(r.created_at), voidReason: r.void_reason ?? null, version: Number(r.version),
    };
  }
  async saveChecklist(ctx: RequestContext, w: Where, id: string | null, b: ChecklistBody): Promise<{ id: string; result: 'pass' | 'fail' | null; raised: { itemId: string; id: string; as: 'ncr' | 'punch' }[] }> {
    const a = await this.q.access(ctx, w);
    if (!a.request) throw denied('Filling a checklist needs the right to request quality inspections');
    const tpl = await a.db.selectFrom('qc_checklist_templates').selectAll().where('id', '=', toBin(b.templateId)).executeTakeFirst();
    if (!tpl) throw invalid('Unknown template', 'templateId');
    const now = instant(new Date());
    return a.db.transaction().execute(async (trx) => {
      let row: Row | undefined;
      if (id) {
        row = await trx.selectFrom('qc_checklists').selectAll().where('id', '=', toBin(id)).forUpdate().executeTakeFirst();
        if (!row) throw notFound();
        if (row.state !== 'draft') throw state('A submitted checklist does not change');
        if (fromBin(row.created_by) !== a.me && !a.manage) throw denied('Its author or quality control changes it');
        if (b.expectedVersion !== undefined && b.expectedVersion !== Number(row.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      } else if (tpl.status !== 'active') throw state('This template is retired');
      const version = row ? Number(row.template_version) : Number(tpl.current_version);
      const v = await trx.selectFrom('qc_checklist_template_versions').select('sections').where('template_id', '=', tpl.id).where('version', '=', version).executeTakeFirst();
      const t: ChecklistTemplate = { sections: json(v?.sections, []) };
      const ev = evaluateChecklist(t, b.answers);
      if (b.submit) {
        if (ev.missing.length) throw new ProblemException(400, 'checklist-incomplete', 'Answer every required item', {}, ev.missing.map((x) => ({ path: `answers.${x}`, message: 'required' })));
        if (ev.needs.length) throw new ProblemException(400, 'checklist-incomplete', 'A failed item needs its note or photo', {}, ev.needs.map((x) => ({ path: `answers.${x.itemId}.${x.what}`, message: 'required' })));
      }
      const cid = id ?? uuidv7();
      const set = { location: b.location ?? null, answers: JSON.stringify(b.answers), ...(b.submit ? { state: 'submitted', result: ev.result, score: ev.score, submitted_by: toBin(a.me), submitted_at: now } : {}), updated_by: toBin(a.me), updated_at: now };
      if (row) await trx.updateTable('qc_checklists').set((eb) => ({ ...set, version: eb('version', '+', 1) })).where('id', '=', row!.id).execute();
      else {
        const work = this.q.workOf(b);
        await trx.insertInto('qc_checklists').values({ id: toBin(cid), ...this.q.placeCols(a), work_item_id: work?.work_item_id ?? null, work_label: work?.work_label ?? null, number: null, template_id: tpl.id, template_version: version, title: tpl.name, state: 'draft', history: JSON.stringify([]), created_by: toBin(a.me), ...set }).execute();
      }
      const raised: { itemId: string; id: string; as: 'ncr' | 'punch' }[] = [];
      if (b.submit) {
        const number = await this.q.number(trx, a, 'checklist', cid);
        await trx.updateTable('qc_checklists').set({ number }).where('id', '=', toBin(cid)).execute();
        const items = t.sections.flatMap((s) => s.items);
        for (const r of b.raise ?? []) {
          if (!ev.failed.includes(r.itemId)) continue;
          const it = items.find((x) => x.id === r.itemId)!;
          const text = `${number}: ${it.text}${b.answers[r.itemId]?.note ? ` — ${b.answers[r.itemId]!.note}` : ''}`.slice(0, 290);
          const work = { workItemId: b.workItemId ?? null, workLabel: b.workLabel ?? null };
          if (r.as === 'ncr') raised.push({ itemId: r.itemId, as: 'ncr', id: await this.q.insertNcr(trx, ctx, a, { ...work, source: 'inspection', severity: 'minor', title: text, description: null, requirement: it.text, containment: null }) });
          else {
            const pid = uuidv7();
            const pnum = await this.q.number(trx, a, 'punch', pid);
            await trx.insertInto('qc_punch_items').values({ id: toBin(pid), ...this.q.placeCols(a), work_item_id: work.workItemId ? toBin(work.workItemId) : null, work_label: work.workItemId ? null : work.workLabel, number: pnum, area: b.location ?? null, category: 'B', description: text, owner_user_id: toBin(a.me), owner_name: null, due_on: null, state: 'open', history: JSON.stringify([{ at: new Date().toISOString(), by: a.me, step: 'add', note: number }]), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
            raised.push({ itemId: r.itemId, as: 'punch', id: pid });
          }
        }
        await this.audit.record(trx, ctx, { action: 'quality.checklist.submitted', objectModule: 'quality', objectType: 'checklist', objectId: cid, projectId: a.place.projectId ?? undefined, changes: { template: b.templateId, version, result: ev.result, score: ev.score, failed: ev.failed.length, raised: raised.length } });
      }
      return { id: cid, result: b.submit ? ev.result : null, raised };
    });
  }
  async checklist(ctx: RequestContext, id: string) {
    const r = await this.dbOf(ctx).selectFrom('qc_checklists').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = await this.q.access(ctx, this.q.whereOf(r)).catch(() => { throw notFound(); });
    const v = await a.db.selectFrom('qc_checklist_template_versions').select('sections').where('template_id', '=', r.template_id).where('version', '=', r.template_version).executeTakeFirst();
    const sections = json<ChecklistTemplate['sections']>(v?.sections, []);
    const c = this.checklistView(r);
    return { ...c, sections, evaluation: evaluateChecklist({ sections }, c.answers), can: { edit: c.state === 'draft' && (c.createdBy === a.me || a.manage), void: a.manage && c.state === 'submitted' }, names: await this.q.names([c.createdBy, c.submittedBy ?? '']) };
  }
  private dbOf(ctx: RequestContext) { return this.q.dbOf(ctx); }
  async voidChecklist(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const r = await this.dbOf(ctx).selectFrom('qc_checklists').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = await this.q.access(ctx, this.q.whereOf(r)).catch(() => { throw notFound(); });
    if (!a.manage) throw denied('Quality control voids a checklist');
    await a.db.updateTable('qc_checklists').set((eb: any) => ({ state: 'void', void_reason: reason, history: this.q.hist(r, a.me, 'void', reason), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
    await this.audit.record(a.db, ctx, { action: 'quality.checklist.void', objectModule: 'quality', objectType: 'checklist', objectId: id, changes: { reason } });
  }

  /* ---------------------------------------------------------------- quality audits (a place, or the company) */
  private auditView(r: Row) {
    return {
      id: fromBin(r.id), number: r.number ?? null, title: r.title as string, standard: r.standard ?? null, scope: r.scope ?? null, criteria: r.criteria ?? null, area: r.area ?? null, plannedOn: day(r.planned_on)!,
      auditor: r.auditor_user_id ? fromBin(r.auditor_user_id) : null, auditorName: r.auditor_name ?? null, auditee: r.auditee_user_id ? fromBin(r.auditee_user_id) : null, auditeeName: r.auditee_name ?? null,
      state: r.state as AuditState, summary: r.summary ?? null, conclusion: r.conclusion ?? null, projectId: r.project_id ? fromBin(r.project_id) : null, unitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null,
      history: json<{ at: string; by: string; step: string; note: string | null }[]>(r.history, []), version: Number(r.version),
    };
  }
  async planAudit(ctx: RequestContext, w: Where, b: AuditBody): Promise<{ id: string }> {
    const a = await this.q.access(ctx, w);
    if (!a.manage) throw denied('Quality control plans the audits');
    if (!b.auditor && !b.auditorName?.trim()) throw invalid('Name the auditor', 'auditor');
    if (b.auditor && b.auditee && b.auditor === b.auditee) throw new ProblemException(400, 'impartiality', 'An auditor does not audit their own work or area', {}, [{ path: 'auditee', message: 'impartiality' }]);
    const id = uuidv7();
    return a.db.transaction().execute(async (trx) => {
      const number = await this.q.number(trx, a, 'audit', id);
      await trx.insertInto('qc_audits').values({
        id: toBin(id), ...this.q.placeCols(a), number, title: b.title, standard: b.standard ?? null, scope: b.scope ?? null, criteria: b.criteria ?? null, area: b.area ?? null, planned_on: b.plannedOn,
        auditor_user_id: b.auditor ? toBin(b.auditor) : null, auditor_name: b.auditor ? null : b.auditorName?.trim() || null, auditee_user_id: b.auditee ? toBin(b.auditee) : null, auditee_name: b.auditee ? null : b.auditeeName?.trim() || null,
        state: 'planned', history: JSON.stringify([{ at: new Date().toISOString(), by: a.me, step: 'plan', note: null }]), created_by: toBin(a.me), updated_by: toBin(a.me),
      }).execute();
      await this.audit.record(trx, ctx, { action: 'quality.audit.planned', objectModule: 'quality', objectType: 'audit', objectId: id, projectId: a.place.projectId ?? undefined, changes: { number, plannedOn: b.plannedOn, standard: b.standard ?? null } });
      if (b.auditor && b.auditor !== a.me) await this.notifications.notify(trx, { recipientUserId: b.auditor, kind: 'quality.audit', title: `${number} — ${b.title}`, body: b.plannedOn, link: `/quality/audit/${id}` });
      if (b.auditee && b.auditee !== a.me) await this.notifications.notify(trx, { recipientUserId: b.auditee, kind: 'quality.audit', title: `${number} — ${b.title}`, body: b.plannedOn, link: `/quality/audit/${id}` });
      return { id };
    });
  }
  async audits(ctx: RequestContext, w: Where) {
    const a = await this.q.access(ctx, w);
    const rows = await this.q.at(a)(a.db.selectFrom('qc_audits').selectAll()).orderBy('planned_on', 'desc').execute() as Row[];
    const findings = rows.length ? await a.db.selectFrom('qc_audit_findings').select(['audit_id', 'grade']).where('audit_id', 'in', rows.map((r) => r.id)).execute() : [];
    return { items: rows.map((r) => { const v = this.auditView(r); const f = findings.filter((x) => fromBin(x.audit_id) === v.id); return { ...v, history: undefined, findings: { major: f.filter((x) => x.grade === 'major').length, minor: f.filter((x) => x.grade === 'minor').length, other: f.filter((x) => x.grade !== 'major' && x.grade !== 'minor').length } }; }), can: { manage: a.manage }, names: await this.q.names(rows.flatMap((r) => [r.auditor_user_id ? fromBin(r.auditor_user_id) : '', r.auditee_user_id ? fromBin(r.auditee_user_id) : ''])) };
  }
  private async auditRow(ctx: RequestContext, id: string) {
    const r = await this.dbOf(ctx).selectFrom('qc_audits').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = await this.q.access(ctx, this.q.whereOf(r)).catch(() => { throw notFound(); });
    return { r, a };
  }
  private async findingsOf(a: Access, auditId: Buffer) {
    const rows = await a.db.selectFrom('qc_audit_findings').selectAll().where('audit_id', '=', auditId).orderBy('seq').execute();
    const out = [];
    for (const f of rows) {
      const actions = (await this.capa.ofSource(a.db, { module: 'quality', type: 'audit-finding', id: fromBin(f.id) })).map((x) => this.capa.view(x));
      out.push({ id: fromBin(f.id), seq: Number(f.seq), grade: f.grade as FindingGrade, clause: f.clause ?? null, statement: f.statement as string, evidence: f.evidence ?? null, needsAction: findingNeedsAction(f.grade), actions, openActions: actions.filter((x) => !CLOSED.includes(x.state)).length });
    }
    return out;
  }
  async auditGet(ctx: RequestContext, id: string) {
    const { r, a } = await this.auditRow(ctx, id);
    const v = this.auditView(r);
    const findings = await this.findingsOf(a, r.id);
    const auditor = v.auditor === a.me;
    const facts = { state: v.state, manage: a.manage, auditor, auditorIsAuditee: !!v.auditor && v.auditor === v.auditee, findings: findings.map((f) => ({ grade: f.grade, actions: f.actions.length, openActions: f.openActions })), hasSummary: true };
    const steps = (['start', 'report', 'close', 'reopen', 'cancel'] as const).filter((s) => { const i = checkAuditStep(s, { ...facts, findings: [] }); return i === null; });
    return { ...v, findings, place: a.place, can: { manage: a.manage, steps, findings: findingsOpen(v.state) && (a.manage || auditor) }, blockers: { missingActions: findings.filter((f) => f.needsAction && f.actions.length === 0).length, openActions: findings.reduce((n, f) => n + f.openActions, 0) },
      names: await this.q.names([v.auditor ?? '', v.auditee ?? '', ...v.history.map((h) => h.by), ...findings.flatMap((f) => f.actions.map((x) => x.owner))]) };
  }
  async auditStep(ctx: RequestContext, id: string, b: AuditStepBody): Promise<void> {
    const { r, a } = await this.auditRow(ctx, id);
    if (b.expectedVersion !== Number(r.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const v = this.auditView(r);
    const findings = await this.findingsOf(a, r.id);
    const summary = b.step === 'report' ? b.summary?.trim() || v.summary : v.summary;
    const issue = checkAuditStep(b.step, { state: v.state, manage: a.manage, auditor: v.auditor === a.me, auditorIsAuditee: !!v.auditor && v.auditor === v.auditee || (!!v.auditorName && !!v.auditeeName && v.auditorName.trim().toLowerCase() === v.auditeeName.trim().toLowerCase()), findings: findings.map((f) => ({ grade: f.grade, actions: f.actions.length, openActions: f.openActions })), hasSummary: !!summary });
    if (issue === 'not-allowed') throw denied('The auditor or quality control takes this step');
    if (issue === 'impartiality') throw new ProblemException(409, 'impartiality', 'An auditor does not audit their own work or area');
    if (issue === 'summary') throw invalid('Write the summary of the audit', 'summary');
    if (issue === 'actions-missing') throw new ProblemException(409, 'actions-missing', 'Every nonconformity found needs its corrective action');
    if (issue === 'actions-open') throw new ProblemException(409, 'actions-open', 'Its corrective actions are still open');
    if (issue) throw state(`"${b.step}" is not possible from "${v.state}"`);
    if ((b.step === 'cancel' || b.step === 'reopen') && !b.note?.trim()) throw invalid('Give the reason', 'note');
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('qc_audits').set((eb: any) => ({ state: auditTarget(b.step), ...(b.step === 'report' ? { summary, conclusion: b.conclusion ?? v.conclusion } : {}), history: this.q.hist(r, a.me, b.step, b.note ?? null), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: `quality.audit.${b.step}`, objectModule: 'quality', objectType: 'audit', objectId: id, projectId: v.projectId ?? undefined, changes: { from: v.state, findings: findings.length, note: b.note ?? null } });
      if (b.step === 'report' && v.auditee && v.auditee !== a.me) await this.notifications.notify(trx, { recipientUserId: v.auditee, kind: 'quality.audit', title: `${r.number} — ${v.title}`, body: `${findings.length}`, link: `/quality/audit/${id}` });
    });
  }
  async addFinding(ctx: RequestContext, id: string, b: FindingBody): Promise<{ id: string }> {
    const { r, a } = await this.auditRow(ctx, id);
    const auditor = !!r.auditor_user_id && fromBin(r.auditor_user_id) === a.me;
    if (!(a.manage || auditor)) throw denied('The auditor or quality control records the findings');
    if (!findingsOpen(r.state)) throw state('Findings are recorded while the audit is done or reported');
    const fid = uuidv7();
    /* Two auditors adding findings at once took the same number (DEF-022 review): the audit row is locked first and the
       last number read with a locking read, in one transaction */
    await a.db.transaction().execute(async (trx: any) => {
      await trx.selectFrom('qc_audits').select('id').where('id', '=', r.id).forUpdate().executeTakeFirst();
      const seq = Number((await trx.selectFrom('qc_audit_findings').select((eb: any) => eb.fn.max('seq').as('m')).where('audit_id', '=', r.id).forUpdate().executeTakeFirst() as { m?: number } | undefined)?.m ?? 0) + 1;
      await trx.insertInto('qc_audit_findings').values({ id: toBin(fid), audit_id: r.id, seq, grade: b.grade, clause: b.clause ?? null, statement: b.statement, evidence: b.evidence ?? null, created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'quality.audit.finding', objectModule: 'quality', objectType: 'audit', objectId: id, changes: { grade: b.grade, clause: b.clause ?? null } });
    });
    return { id: fid };
  }
  async findingAction(ctx: RequestContext, findingId: string, b: HseActionBody): Promise<{ id: string }> {
    const f = await this.dbOf(ctx).selectFrom('qc_audit_findings').selectAll().where('id', '=', toBin(findingId)).executeTakeFirst();
    if (!f) throw notFound();
    const { r, a } = await this.auditRow(ctx, fromBin(f.audit_id));
    if (!a.manage) throw denied('Quality control assigns the corrective actions');
    if (r.state === 'closed' || r.state === 'cancelled') throw state('Nothing is added to a closed audit');
    return a.db.transaction().execute(async (trx) => ({
      id: await this.capa.create(trx, ctx, { module: 'quality', type: 'audit-finding', id: findingId, ref: { audit: r.number, seq: Number(f.seq) } }, { projectId: a.place.projectId, operationalUnitId: a.place.unitId, legalEntityId: a.place.legalEntityId, orgUnitId: a.place.orgUnitId }, {
        reference: `${r.number}/F${f.seq}`, title: b.title, kind: b.kind, priority: b.priority ?? (f.grade === 'major' ? 'high' : 'medium'), ownerUserId: b.owner, dueOn: b.dueOn, effectivenessCriteria: b.effectivenessCriteria ?? null, verification: true,
      }, a.me, { title: b.title, body: `${r.number} · ${b.dueOn}`, href: `/quality/audit/${fromBin(r.id)}` }),
    }));
  }

  /* ---------------------------------------------------------------- incoming materials */
  private receivingView(r: Row) {
    return {
      id: fromBin(r.id), number: r.number ?? null, supplier: r.supplier as string, material: r.material as string, poRef: r.po_ref ?? null, deliveryRef: r.delivery_ref ?? null, quantity: r.quantity === null ? null : Number(r.quantity), unit: r.unit ?? null,
      certificateRequired: Boolean(r.certificate_required), certificateRef: r.certificate_ref ?? null, certificateOk: Boolean(r.certificate_ok), result: (r.result ?? null) as ReceivingResult | null, concession: r.concession ?? null, comments: r.comments ?? null,
      inspectedBy: r.inspected_by ? fromBin(r.inspected_by) : null, inspectedAt: iso(r.inspected_at), ncrId: r.ncr_id ? fromBin(r.ncr_id) : null, createdBy: fromBin(r.created_by), createdAt: iso(r.created_at)!,
    };
  }
  async receive(ctx: RequestContext, w: Where, b: ReceivingBody): Promise<{ id: string; number: string }> {
    const a = await this.q.access(ctx, w);
    if (!a.request) throw denied('Recording a delivery needs the right to request quality inspections');
    const id = uuidv7();
    return a.db.transaction().execute(async (trx) => {
      const number = await this.q.number(trx, a, 'receiving', id);
      await trx.insertInto('qc_receiving').values({ id: toBin(id), ...this.q.placeCols(a), number, supplier: b.supplier, material: b.material, po_ref: b.poRef ?? null, delivery_ref: b.deliveryRef ?? null, quantity: b.quantity ?? null, unit: b.unit ?? null, certificate_required: b.certificateRequired, certificate_ref: b.certificateRef ?? null, history: JSON.stringify([]), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'quality.receiving.recorded', objectModule: 'quality', objectType: 'receiving', objectId: id, projectId: a.place.projectId ?? undefined, changes: { supplier: b.supplier, material: b.material } });
      return { id, number };
    });
  }
  async receivingResult(ctx: RequestContext, id: string, b: ReceivingResultBody): Promise<{ ncrId: string | null }> {
    const r = await this.dbOf(ctx).selectFrom('qc_receiving').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = await this.q.access(ctx, this.q.whereOf(r)).catch(() => { throw notFound(); });
    if (!a.manage) throw denied('Quality control records the result of an incoming inspection');
    if (r.result && r.result !== 'quarantine') throw state('This delivery is already decided');
    const issue = checkReceiving({ result: b.result, certificateRequired: Boolean(r.certificate_required), certificateOk: b.certificateOk, concession: b.concession ?? null, comments: b.comments ?? null });
    if (issue === 'certificate') throw new ProblemException(400, 'certificate-required', 'The material certificate is checked before acceptance', {}, [{ path: 'certificateOk', message: 'required' }]);
    if (issue === 'concession') throw invalid('Give the agreement of the concession', 'concession');
    if (issue === 'comments') throw invalid('Say why', 'comments');
    let ncrId: string | null = null;
    await a.db.transaction().execute(async (trx) => {
      if (b.result === 'rejected') ncrId = await this.q.insertNcr(trx, ctx, a, { workItemId: null, workLabel: null, source: 'supplier', severity: b.severity ?? 'major', title: `${r.number}: ${r.material} — ${r.supplier}`.slice(0, 300), description: b.comments ?? null, requirement: r.certificate_ref ? `Certificate ${r.certificate_ref}` : null, containment: 'Lot rejected at receiving', supplier: r.supplier, receivingId: id });
      await trx.updateTable('qc_receiving').set((eb: any) => ({ result: b.result, certificate_ok: b.certificateOk, concession: b.concession ?? null, comments: b.comments ?? null, inspected_by: toBin(a.me), inspected_at: instant(new Date()), ncr_id: ncrId ? toBin(ncrId) : r.ncr_id, history: this.q.hist(r, a.me, `result:${b.result}`, b.comments ?? null), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'quality.receiving.inspected', objectModule: 'quality', objectType: 'receiving', objectId: id, projectId: a.place.projectId ?? undefined, changes: { result: b.result, certificateOk: b.certificateOk, ncr: ncrId } });
    });
    return { ncrId };
  }

  /* ---------------------------------------------------------------- the Q-2 registers of a place */
  async register(ctx: RequestContext, w: Where) {
    const a = await this.q.access(ctx, w);
    const sel = (t: string) => this.q.at(a)(a.db.selectFrom(t).selectAll()).execute() as Promise<Row[]>;
    const [cls, recs, ncrs] = await Promise.all([sel('qc_checklists'), sel('qc_receiving'), sel('qc_ncrs')]);
    const receiving = recs.map((r) => this.receivingView(r)).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    const templates = (await a.db.selectFrom('qc_checklist_templates').select(['id', 'name', 'current_version']).where('status', '=', 'active').orderBy('name').execute()).map((t) => ({ id: fromBin(t.id), name: t.name as string, version: Number(t.current_version) }));
    return {
      checklists: cls.filter((c) => c.state !== 'void' || a.manage).map((r) => { const { answers, ...c } = this.checklistView(r); void answers; return c; }).sort((x, y) => (y.createdAt ?? '').localeCompare(x.createdAt ?? '')),
      receiving, templates, suppliers: supplierScores(receiving, ncrs.map((n) => ({ supplier: n.supplier ?? null }))),
      copq: costOfPoorQuality(ncrs.map((n) => ({ cost: n.cost === null ? null : Number(n.cost), currency: n.currency ?? null, state: n.state }))),
      can: { request: a.request, manage: a.manage }, names: await this.q.names([...cls.map((c) => fromBin(c.created_by)), ...recs.map((x) => (x.inspected_by ? fromBin(x.inspected_by) : ''))]),
    };
  }
}
