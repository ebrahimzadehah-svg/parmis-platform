/* The action register of the platform (ADR-047 phase 4; docs/architecture/CAPA_MANAGEMENT_FRAMEWORK.md). Every module's
   corrective and preventive actions and follow-up items live here, with their source (an incident, an observation, a
   form…), place, owner, due dates and extensions, evidence, and the steps of @pax/domain actions.ts. The source module
   decides who may manage an action (its own permissions) and its policy (verification, independence, evidence); this
   service applies the steps, keeps the history, tells the people and keeps temporary controls in force until their
   permanent action is effective. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  CLOSED_STATES, actionSteps, actionTarget, checkActionStep, checkExtension, extensionNeedsApproval, followUpFor, isClosed, legacyOf, localParts, mocBlocks,
  type CapaKind, type MocReason, type CapaPolicy, type CapaState, type CapaStep, type ControlLevel, type Extension, type Priority, type Residual,
} from '@pax/domain';
import { systemContext, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { CalendarService, CompanyService } from '../../company-core/public-api';
import { DocumentsService } from '../../documents/public-api';
import { NotificationService } from '../../notification/public-api';

type Row = Record<string, any>;
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const json = <T>(v: unknown): T => { if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return v as T; } };
const today = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const state = (m: string) => new ProblemException(409, 'invalid-state', m);
export const CAPA_OWNER = (id: string) => ({ module: 'workflow', type: 'capa-action', id });

export interface CapaSource { module: string; type: string; id: string; ref?: Record<string, unknown> | null }
export interface CapaPlace { projectId?: string | null; operationalUnitId?: string | null; legalEntityId?: string | null; orgUnitId?: string | null }
/* what the source module decided about the reader */
export interface CapaRights { me: string; manage: boolean }
export interface NewCapa {
  reference?: string | null; title: string; description?: string | null; kind: CapaKind; priority?: Priority; controlLevel?: ControlLevel | null; causeId?: string | null; findingIds?: string[];
  ownerUserId?: string | null; ownerName?: string | null; dueOn?: string | null; effectivenessCriteria?: string | null; effectivenessDue?: string | null; riskObjective?: string | null;
  temporary?: boolean; permanentActionId?: string | null; verification: boolean; note?: string | null;
  mocRequired?: boolean; mocReason?: MocReason | null; mocReference?: string | null;
}
export interface CapaDetails {
  title: string; kind: CapaKind; priority: Priority; controlLevel?: ControlLevel | null; causeId?: string | null; riskObjective?: string | null; responsibleOrg?: string | null; resources?: string | null;
  estimatedCost?: number | null; actualCost?: number | null; currency?: string | null; effectivenessCriteria?: string | null; effectivenessDue?: string | null; temporary?: boolean; permanentActionId?: string | null;
  mocRequired?: boolean; mocReason?: MocReason | null; mocReference?: string | null;
}
type Step = { at: string; by: string; step: string; note: string | null; round?: number };

@Injectable()
export class CapaService {
  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(Database) private readonly database: Database,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(CalendarService) private readonly calendars: CalendarService,
  ) {}

  /* AUD-003: every change decides on the row as it is now, read again inside the caller's transaction and locked until
     it commits, never on the copy the caller read before. Two requests for more time, two decisions or two steps on the
     same action are serialised: the second one sees what the first did (a pending request, a decided one, a new state)
     and is refused by the same rules, so the due date, the history, the audit trail and the notices tell one story. */
  private async locked(db: Kysely<any>, stale: Row): Promise<Row> {
    const x = await db.selectFrom('wf_capa_actions').selectAll().where('id', '=', stale.id).forUpdate().executeTakeFirst();
    if (!x) throw new ProblemException(404, 'not-found', 'Not found');
    return x;
  }

  async row(db: Kysely<any>, id: string): Promise<Row | undefined> { return db.selectFrom('wf_capa_actions').selectAll().where('id', '=', toBin(id)).executeTakeFirst(); }
  async ofSource(db: Kysely<any>, s: { module: string; type?: string; id: string }): Promise<Row[]> {
    let q = db.selectFrom('wf_capa_actions').selectAll().where('source_module', '=', s.module).where('source_id', '=', toBin(s.id));
    if (s.type) q = q.where('source_type', '=', s.type);
    return q.orderBy('created_at').execute();
  }
  /* the open ones (still expected of someone) of a source */
  async openOf(db: Kysely<any>, s: { module: string; type?: string; id: string }): Promise<number> {
    return (await this.ofSource(db, s)).filter((r) => !isClosed(r.status as CapaState)).length;
  }

  view(x: Row) {
    const extensions = x.extensions ? json<Extension[]>(x.extensions) ?? [] : [];
    const st = x.status as CapaState;
    return {
      id: fromBin(x.id), reference: x.reference ?? null, sourceModule: x.source_module as string, sourceType: x.source_type as string, sourceId: fromBin(x.source_id), sourceRef: x.source_ref ? json<Record<string, unknown>>(x.source_ref) : null,
      projectId: x.project_id ? fromBin(x.project_id) : null, operationalUnitId: x.operational_unit_id ? fromBin(x.operational_unit_id) : null,
      title: x.title as string, description: x.description ?? null, actionType: x.kind as CapaKind, kind: (x.kind === 'preventive' || x.kind === 'systemic' ? 'preventive' : 'corrective') as 'corrective' | 'preventive',
      priority: (x.priority ?? 'medium') as Priority, controlLevel: (x.control_level ?? null) as ControlLevel | null, causeId: x.cause_id ?? null, findingIds: x.finding_ids ? json<string[]>(x.finding_ids) : [],
      riskObjective: x.risk_objective ?? null, residualRisk: (x.residual_risk ?? null) as Residual | null, responsibleOrg: x.responsible_org ?? null, resources: x.resources ?? null,
      owner: x.owner_user_id ? fromBin(x.owner_user_id) : '', ownerName: x.owner_name ?? null, dueOn: day(x.due_on), originalDue: day(x.original_due) ?? day(x.due_on), extensions, extensionPending: extensions.some((e) => e.status === 'pending'),
      estimatedCost: x.estimated_cost === null || x.estimated_cost === undefined ? null : Number(x.estimated_cost), actualCost: x.actual_cost === null || x.actual_cost === undefined ? null : Number(x.actual_cost), currency: x.currency ?? null,
      effectivenessCriteria: x.effectiveness_criteria ?? null, effectivenessDue: day(x.effectiveness_due), evidenceNote: x.evidence_note ?? null,
      state: st, status: legacyOf(st), verification: Boolean(x.verification), temporary: Boolean(x.temporary), permanentActionId: x.permanent_action_id ? fromBin(x.permanent_action_id) : null, round: Number(x.round ?? 1),
      history: x.history ? json<Step[]>(x.history) ?? [] : [], note: x.note ?? null,
      doneAt: iso(x.implemented_at), verifiedBy: x.verified_by ? fromBin(x.verified_by) : null, verifiedAt: iso(x.verified_at), reviewedBy: x.reviewed_by ? fromBin(x.reviewed_by) : null, reviewedAt: iso(x.reviewed_at),
      closedAt: iso(x.closed_at), closedBy: x.closed_by ? fromBin(x.closed_by) : null,
      mocRequired: Boolean(x.moc_required), mocReason: (x.moc_reason ?? null) as MocReason | null, mocReference: x.moc_reference ?? null, followUp: x.follow_up ?? null, link: this.linkOf(x),
      overdue: !isClosed(st) && !['implemented', 'verified'].includes(st) && !!x.due_on && day(x.due_on)! < today(),
      version: Number(x.version),
    };
  }

  /* ---------------------------------------------------------------- writing (in the caller's transaction) */

  async create(db: Kysely<any>, ctx: RequestContext, src: CapaSource, place: CapaPlace, a: NewCapa, me: string, link?: { title: string; body?: string; href: string }): Promise<string> {
    const id = uuidv7();
    await db.insertInto('wf_capa_actions').values({
      id: toBin(id), reference: a.reference ?? null, source_module: src.module, source_type: src.type, source_id: toBin(src.id), source_ref: src.ref ? JSON.stringify(src.ref) : null,
      project_id: place.projectId ? toBin(place.projectId) : null, operational_unit_id: place.operationalUnitId ? toBin(place.operationalUnitId) : null,
      legal_entity_id: place.legalEntityId ? toBin(place.legalEntityId) : null, org_unit_id: place.orgUnitId ? toBin(place.orgUnitId) : null,
      title: a.title.slice(0, 500), description: a.description ?? null, kind: a.kind, priority: a.priority ?? 'medium', control_level: a.controlLevel ?? null, cause_id: a.causeId ?? null,
      finding_ids: a.findingIds?.length ? JSON.stringify(a.findingIds) : null, risk_objective: a.riskObjective ?? null, owner_user_id: a.ownerUserId ? toBin(a.ownerUserId) : null, owner_name: a.ownerName ?? null,
      due_on: a.dueOn ?? null, original_due: a.dueOn ?? null, effectiveness_criteria: a.effectivenessCriteria ?? null, effectiveness_due: a.effectivenessDue ?? null,
      moc_required: !!a.mocRequired, moc_reason: a.mocRequired ? a.mocReason ?? null : null, moc_reference: a.mocRequired ? a.mocReference?.trim() || null : null, link: link?.href ?? null,
      status: 'assigned', verification: a.verification, temporary: !!a.temporary, permanent_action_id: a.permanentActionId ? toBin(a.permanentActionId) : null, history: JSON.stringify([]), note: a.note ?? null,
      created_by: toBin(me), updated_by: toBin(me),
    }).execute();
    await this.audit.record(db, ctx, { action: 'workflow.capa.assigned', objectModule: 'workflow', objectType: 'capa-action', objectId: id, projectId: place.projectId ?? undefined, changes: { source: `${src.module}:${src.type}:${src.id}`, owner: a.ownerUserId ?? a.ownerName ?? null, dueOn: a.dueOn ?? null, kind: a.kind, priority: a.priority ?? 'medium' } });
    if (a.ownerUserId && a.ownerUserId !== me && link) await this.notifications.notify(db, { recipientUserId: a.ownerUserId, kind: `${src.module === 'hse-quality' ? 'hse' : src.module}.action`, title: link.title, body: link.body, link: link.href });
    return id;
  }

  /* a step of the action; the source module passes who manages it and its policy */
  async step(db: Kysely<any>, ctx: RequestContext, stale: Row, step: CapaStep, r: CapaRights, policy: CapaPolicy, o: { note?: string | null; outcome?: 'effective' | 'partially-effective' | 'ineffective'; residualRisk?: Residual | null; link?: string } = {}): Promise<CapaState> {
    const x = await this.locked(db, stale);
    const note = o.note?.trim() || null;
    const owner = !!x.owner_user_id && fromBin(x.owner_user_id) === r.me;
    const files = await this.documents.list(db, CAPA_OWNER(fromBin(x.id)), 'attachment');
    const facts = { state: x.status as CapaState, priority: (x.priority ?? 'medium') as Priority, hasCriteria: !!x.effectiveness_criteria, hasEvidence: files.length > 0 || !!x.evidence_note, owner, manage: r.manage };
    const issue = checkActionStep(step, facts, policy, o.outcome);
    if (issue === 'not-allowed') throw denied(step === 'implement' || step === 'complete' || step === 'start' ? 'The owner of the action marks it done' : 'The managers of the record take this step');
    if (issue === 'self-verification') throw denied('Nobody verifies their own action');
    if (issue === 'evidence') throw new ProblemException(400, 'evidence-required', 'Attach the evidence of implementation first', {}, [{ path: 'evidence', message: 'required' }]);
    if (issue === 'outcome') throw new ProblemException(400, 'validation', 'Say whether it was effective', {}, [{ path: 'outcome', message: 'required' }]);
    if (issue) throw state(`"${step}" is not possible from "${x.status}"`);
    if ((step === 'implement' || step === 'complete') && mocBlocks({ mocRequired: Boolean(x.moc_required), mocReference: x.moc_reference ?? null })) {
      throw new ProblemException(409, 'moc-required', 'This action changes plant, a process or the organisation: name its management of change record first', {}, [{ path: 'mocReference', message: 'required' }]);
    }
    if (['implement', 'complete', 'reopen', 'cancel'].includes(step) && !note) throw new ProblemException(400, 'validation', step === 'reopen' ? 'Say why it was not effective' : step === 'cancel' ? 'Give the reason' : 'Say what was done', {}, [{ path: 'note', message: 'required' }]);
    if (step === 'review' && o.outcome === 'ineffective' && !note) throw new ProblemException(400, 'validation', 'Say why it was not effective', {}, [{ path: 'note', message: 'required' }]);
    const to = actionTarget(step, facts, o.outcome);
    const now = instant(new Date());
    const set: Record<string, unknown> = { status: to };
    if (step === 'implement') set.implemented_at = now;
    if (step === 'verify') Object.assign(set, { verified_by: toBin(r.me), verified_at: now });
    if (step === 'review') Object.assign(set, { reviewed_by: toBin(r.me), reviewed_at: now, residual_risk: o.residualRisk ?? null });
    if (CLOSED_STATES.includes(to)) Object.assign(set, { closed_at: now, closed_by: toBin(r.me) });
    if (to === 'assigned' && step !== 'start') Object.assign(set, { implemented_at: null, verified_by: null, verified_at: null, reviewed_by: null, reviewed_at: null, closed_at: null, closed_by: null, round: Number(x.round ?? 1) + 1 });
    const history: Step[] = [...(x.history ? json<Step[]>(x.history) ?? [] : []), { at: new Date().toISOString(), by: r.me, step: step === 'review' ? `review:${o.outcome}` : step, note, round: Number(x.round ?? 1) }].slice(-80);
    await db.updateTable('wf_capa_actions').set((eb) => ({ ...set, history: JSON.stringify(history), updated_by: toBin(r.me), updated_at: now, version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
    await this.audit.record(db, ctx, { action: `workflow.capa.${step}`, objectModule: 'workflow', objectType: 'capa-action', objectId: fromBin(x.id), projectId: x.project_id ? fromBin(x.project_id) : undefined, changes: { from: x.status, to, note, outcome: o.outcome ?? null, residualRisk: o.residualRisk ?? null } });
    /* back to its owner: they hear why */
    if (to === 'assigned' && step !== 'start' && x.owner_user_id && !owner) await this.notifications.notify(db, { recipientUserId: fromBin(x.owner_user_id), kind: `${x.source_module === 'hse-quality' ? 'hse' : x.source_module}.action`, title: x.title, body: note ?? undefined, link: o.link });
    /* a permanent action that is effective ends the temporary controls it replaces */
    if (to === 'effective' || to === 'partially-effective') {
      await db.updateTable('wf_capa_actions').set({ status: 'superseded', closed_at: now, closed_by: toBin(r.me) }).where('permanent_action_id', '=', x.id).where('temporary', '=', true).where('status', 'not in', ['cancelled', 'superseded']).execute();
    }
    return to;
  }

  async update(db: Kysely<any>, ctx: RequestContext, stale: Row, b: CapaDetails, me: string): Promise<void> {
    const x = await this.locked(db, stale);
    if (isClosed(x.status as CapaState)) throw state('A closed action does not change');
    await db.updateTable('wf_capa_actions').set((eb) => ({
      title: b.title.slice(0, 500), kind: b.kind, priority: b.priority, control_level: b.controlLevel ?? null, cause_id: b.causeId ?? null, risk_objective: b.riskObjective ?? null, responsible_org: b.responsibleOrg ?? null, resources: b.resources ?? null,
      estimated_cost: b.estimatedCost ?? null, actual_cost: b.actualCost ?? null, currency: b.currency ?? null, effectiveness_criteria: b.effectivenessCriteria ?? null, effectiveness_due: b.effectivenessDue ?? null,
      ...(b.temporary !== undefined ? { temporary: b.temporary } : {}),
      ...(b.mocRequired !== undefined ? { moc_required: b.mocRequired, moc_reason: b.mocRequired ? b.mocReason ?? null : null, moc_reference: b.mocRequired ? b.mocReference?.trim() || null : null } : {}), ...(b.permanentActionId !== undefined ? { permanent_action_id: b.permanentActionId ? toBin(b.permanentActionId) : null } : {}),
      updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1),
    })).where('id', '=', x.id).execute();
    await this.audit.record(db, ctx, { action: 'workflow.capa.changed', objectModule: 'workflow', objectType: 'capa-action', objectId: fromBin(x.id), projectId: x.project_id ? fromBin(x.project_id) : undefined, changes: { priority: b.priority, kind: b.kind, controlLevel: b.controlLevel ?? null, ...(b.mocRequired !== undefined ? { mocRequired: b.mocRequired, mocReference: b.mocReference ?? null } : {}) } });
  }

  /* more time: high and critical actions wait for someone other than the requester; others apply at once when a manager asks */
  async requestExtension(db: Kysely<any>, ctx: RequestContext, stale: Row, to: string, reason: string, r: CapaRights): Promise<{ ext: Extension; direct: boolean }> {
    const x = await this.locked(db, stale);
    const owner = !!x.owner_user_id && fromBin(x.owner_user_id) === r.me;
    if (!owner && !r.manage) throw denied('The owner of the action or a manager asks for more time');
    if (!['assigned', 'in-progress'].includes(x.status)) throw state('Only an open action gets more time');
    if (!x.due_on) throw state('The action has no due date');
    const extensions = x.extensions ? json<Extension[]>(x.extensions) ?? [] : [];
    const issue = checkExtension(day(x.due_on)!, to, reason, extensions.some((e) => e.status === 'pending'));
    if (issue) throw new ProblemException(issue === 'pending' ? 409 : 400, issue === 'pending' ? 'extension-pending' : 'validation', issue === 'pending' ? 'A request is already waiting' : 'A later date with its reason', {}, [{ path: issue === 'order' ? 'to' : 'reason', message: issue }]);
    const direct = r.manage && !extensionNeedsApproval((x.priority ?? 'medium') as Priority);
    const now = new Date().toISOString();
    const ext: Extension = { id: uuidv7().slice(-12), from: day(x.due_on)!, to, reason, by: r.me, at: now, status: direct ? 'approved' : 'pending', decidedBy: direct ? r.me : null, decidedAt: direct ? now : null };
    await db.updateTable('wf_capa_actions').set((eb) => ({ extensions: JSON.stringify([...extensions, ext]), ...(direct ? { due_on: to } : {}), updated_by: toBin(r.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
    await this.audit.record(db, ctx, { action: 'workflow.capa.extension', objectModule: 'workflow', objectType: 'capa-action', objectId: fromBin(x.id), projectId: x.project_id ? fromBin(x.project_id) : undefined, changes: { from: ext.from, to, status: ext.status, reason } });
    return { ext, direct };
  }
  async decideExtension(db: Kysely<any>, ctx: RequestContext, stale: Row, approve: boolean, note: string | null, r: CapaRights, link?: string): Promise<void> {
    const x = await this.locked(db, stale);
    if (!r.manage) throw denied('A manager decides on more time');
    const extensions = x.extensions ? json<Extension[]>(x.extensions) ?? [] : [];
    const p = extensions.find((e) => e.status === 'pending');
    if (!p) throw state('No request is waiting');
    if (p.by === r.me && extensionNeedsApproval((x.priority ?? 'medium') as Priority)) throw denied('Nobody approves their own request for more time on a high or critical action');
    p.status = approve ? 'approved' : 'rejected'; p.decidedBy = r.me; p.decidedAt = new Date().toISOString(); p.note = note;
    await db.updateTable('wf_capa_actions').set((eb) => ({ extensions: JSON.stringify(extensions), ...(approve ? { due_on: p.to } : {}), updated_by: toBin(r.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
    await this.audit.record(db, ctx, { action: `workflow.capa.extension-${approve ? 'approved' : 'rejected'}`, objectModule: 'workflow', objectType: 'capa-action', objectId: fromBin(x.id), projectId: x.project_id ? fromBin(x.project_id) : undefined, changes: { to: p.to, note } });
    if (p.by !== r.me) await this.notifications.notify(db, { recipientUserId: p.by, kind: `${x.source_module === 'hse-quality' ? 'hse' : x.source_module}.action`, title: x.title, body: approve ? `→ ${p.to}` : note ?? undefined, link });
  }

  async setEvidence(db: Kysely<any>, ctx: RequestContext, stale: Row, fileIds: string[], note: string | null, r: CapaRights): Promise<void> {
    const x = await this.locked(db, stale);
    const owner = !!x.owner_user_id && fromBin(x.owner_user_id) === r.me;
    if (!owner && !r.manage) throw denied('The owner of the action or a manager adds its evidence');
    if (isClosed(x.status as CapaState)) throw state('A closed action does not change');
    await this.documents.sync(db, ctx, CAPA_OWNER(fromBin(x.id)), 'attachment', fileIds);
    await db.updateTable('wf_capa_actions').set((eb) => ({ evidence_note: note, updated_by: toBin(r.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
    await this.audit.record(db, ctx, { action: 'workflow.capa.evidence', objectModule: 'workflow', objectType: 'capa-action', objectId: fromBin(x.id), projectId: x.project_id ? fromBin(x.project_id) : undefined, changes: { files: fileIds.length } });
  }
  files(db: Kysely<any>, id: string) { return this.documents.list(db, CAPA_OWNER(id), 'attachment'); }
  readFile(ctx: RequestContext, id: string, fileId: string) { return this.documents.read(ctx, fileId, CAPA_OWNER(id)); }

  /* the steps the reader may take on an action now */
  stepsFor(x: Row, r: CapaRights, policy: CapaPolicy, hasEvidence: boolean): CapaStep[] {
    const owner = !!x.owner_user_id && fromBin(x.owner_user_id) === r.me;
    return actionSteps({ state: x.status as CapaState, priority: (x.priority ?? 'medium') as Priority, hasCriteria: !!x.effectiveness_criteria, hasEvidence, owner, manage: r.manage }, policy);
  }

  /* a module reads its own actions through this query (the table stays the register's) */
  base(db: Kysely<any>, module: string) { return db.selectFrom('wf_capa_actions as a').where('a.source_module', '=', module); }

  /* a simple follow-up item (no verification): its owner or a manager opens, completes or cancels it, changes its
     owner or due date; each change is in its history */
  async updateSimple(db: Kysely<any>, ctx: RequestContext, stale: Row, b: { status?: 'assigned' | 'completed' | 'cancelled'; note?: string | null; due?: string | null; owner?: { userId: string | null; name: string | null } }, me: string): Promise<void> {
    const x = await this.locked(db, stale);
    if (x.verification) throw state('This action is verified: it follows its steps');
    const now = instant(new Date());
    const set: Record<string, unknown> = { updated_by: toBin(me), updated_at: now };
    const steps: Step[] = [];
    if (b.status && b.status !== x.status) {
      set.status = b.status; set.closed_at = b.status === 'assigned' ? null : now; set.closed_by = b.status === 'assigned' ? null : toBin(me);
      steps.push({ at: new Date().toISOString(), by: me, step: b.status === 'assigned' ? 'reopen' : b.status === 'completed' ? 'complete' : 'cancel', note: b.note ?? null });
    }
    if (b.note !== undefined) set.note = b.note;
    if (b.due !== undefined) set.due_on = b.due;
    if (b.owner !== undefined) { set.owner_user_id = b.owner.userId ? toBin(b.owner.userId) : null; set.owner_name = b.owner.userId ? null : b.owner.name; }
    const history = [...(x.history ? json<Step[]>(x.history) ?? [] : []), ...steps].slice(-80);
    await db.updateTable('wf_capa_actions').set((eb) => ({ ...set, history: JSON.stringify(history), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
  }
  /* the open items of a source end with it (a voided form) */
  async cancelAll(db: Kysely<any>, s: { module: string; id: string }, reason: string, by: string): Promise<void> {
    await db.updateTable('wf_capa_actions').set((eb) => ({ status: 'cancelled', note: reason, closed_at: instant(new Date()), closed_by: toBin(by), updated_by: toBin(by), updated_at: instant(new Date()), version: eb('version', '+', 1) }))
      .where('source_module', '=', s.module).where('source_id', '=', toBin(s.id)).where('status', 'in', ['assigned', 'in-progress', 'implemented', 'verified']).execute();
  }

  /* the actions still owed by a person, every module together (My tasks) */
  async mine(db: Kysely<any>, me: string): Promise<ReturnType<CapaService['view']>[]> {
    const rows = await db.selectFrom('wf_capa_actions').selectAll().where('owner_user_id', '=', toBin(me)).where('status', 'in', ['assigned', 'in-progress']).orderBy('due_on').limit(300).execute();
    return rows.map((x) => this.view(x));
  }

  /* ---------------------------------------------------------------- follow-up of due dates (ADR-047 phase 5b)
     Run every hour from Cron; in each company, once its day has begun (07:00 local), each open action gets its reminder,
     its notice on the day, "overdue", then from a week late an escalation to the person who assigned it, every week
     (@pax/domain followUpFor). A verified action is followed up by its effectiveness review. Each stage is sent once:
     the key of the last one is kept on the action. */
  linkOf(x: Row): string | null {
    if (x.link) return x.link as string;
    if (x.source_module === 'quality') return `/quality/ncr/${fromBin(x.source_id)}`;
    if (x.source_module === 'hse-quality') return `/hse/${x.source_type === 'observation' ? 'obs' : 'inc'}/${fromBin(x.source_id)}`;
    return null;
  }
  async followUpAll(deadline: number): Promise<{ tenants: number; sent: number }> {
    let sent = 0;
    const tenants = await this.company.companiesSetUp();
    for (const tenantId of tenants) {
      if (Date.now() > deadline) break;
      try { sent += await this.followUp(tenantId); } catch { /* the next run tries again */ }
    }
    return { tenants: tenants.length, sent };
  }
  async followUp(tenantId: string, now = Date.now()): Promise<number> {
    const ctx = systemContext(`capa-follow-up:${now}`, 'cron:capa-follow-up', tenantId);
    const db = this.database.tenant(ctx);
    const cal = await this.calendars.company(db);
    const local = localParts(now, cal.timeZone);
    if (local.h < 7) return 0;
    const rows = await db.selectFrom('wf_capa_actions').selectAll()
      .where((eb) => eb.or([eb('status', 'in', ['assigned', 'in-progress']), eb.and([eb('status', '=', 'verified'), eb('effectiveness_due', 'is not', null)])]))
      .where((eb) => eb.or([eb('due_on', 'is not', null), eb('effectiveness_due', 'is not', null)])).limit(2000).execute();
    let sent = 0;
    for (const x of rows) {
      const f = followUpFor({ state: x.status as CapaState, dueOn: day(x.due_on), effectivenessDue: day(x.effectiveness_due), hasCriteria: !!x.effectiveness_criteria }, local.date, x.follow_up ?? null);
      if (!f) continue;
      const owner = x.owner_user_id ? fromBin(x.owner_user_id) : null;
      const assigner = x.created_by ? fromBin(x.created_by) : null;
      const to = new Set<string>();
      if (f.stage === 'review-soon' || f.stage === 'review-due') { if (assigner) to.add(assigner); if (x.verified_by) to.add(fromBin(x.verified_by)); }
      else { if (owner) to.add(owner); if (f.stage === 'escalated' && assigner) to.add(assigner); }
      const kind = f.stage === 'soon' || f.stage === 'due' ? 'capa.reminder' : f.stage === 'overdue' ? 'capa.overdue' : f.stage === 'escalated' ? 'capa.escalation' : 'capa.review';
      const date = f.stage.startsWith('review') ? day(x.effectiveness_due) : day(x.due_on);
      await db.transaction().execute(async (trx) => {
        /* conditional: two overlapping runs send it once */
        const r = await trx.updateTable('wf_capa_actions').set({ follow_up: f.key }).where('id', '=', x.id)
          .where((eb) => (x.follow_up ? eb('follow_up', '=', x.follow_up) : eb('follow_up', 'is', null))).executeTakeFirst();
        if (Number(r.numUpdatedRows) !== 1) return;
        for (const u of to) await this.notifications.notify(trx, { recipientUserId: u, kind, title: x.title, body: [x.reference, date, f.daysLate > 0 ? `+${f.daysLate}` : null].filter(Boolean).join(' · '), link: this.linkOf(x) ?? undefined });
        if (f.stage === 'escalated') await this.audit.record(trx, ctx, { action: 'workflow.capa.escalated', objectModule: 'workflow', objectType: 'capa-action', objectId: fromBin(x.id), projectId: x.project_id ? fromBin(x.project_id) : undefined, changes: { daysLate: f.daysLate, to: [...to] } });
        sent += to.size;
      });
    }
    return sent;
  }
}
