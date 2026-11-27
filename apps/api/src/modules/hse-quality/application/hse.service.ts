/* Health and safety, step H-1 (docs/modules/hse-quality.md; LEGACY_HSE_QUALITY_INVENTORY). Incidents with their
   classification (OSHA 1904.7) and investigation, safety observations with their close-out, corrective and preventive
   actions whose effectiveness someone other than their owner verifies (ISO 45001 10.2), manual man-hours, and the
   safety statistics of a period (one engine in @pax/domain hse.ts; legacy errors H-D1 to H-D6 corrected). Every member
   of the project reports; the safety officers classify, investigate and close; a private case shows the person's name
   only to them and to the reporter. Nothing numbered is deleted: it is voided with a reason. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { checkExtension, extensionNeedsApproval, hoursByDay, hseStats, incidentCategory, type ActionType, type ControlLevel, type Extension, type Priority, isHighPotential, worst, worstPerson, type AffectedPerson, type IncidentKind, type InjuryClass, type Potential, type SeveritySet } from '@pax/domain';
import {
  hasEntitlement, type ActionDetailsBody, type ExtensionBody, type ExposureBody, type HseActionBody, type HseActionStepBody, type ObservationBody, type ObservationCloseBody, type RequestContext,
} from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService, ProfileService } from '../../company-core/public-api';
import { DocumentsService } from '../../documents/public-api';
import { IdentityService } from '../../identity/public-api';
import { NotificationService } from '../../notification/public-api';
import { NumberingService } from '../../numbering/public-api';
import { PlatformService } from '../../platform/public-api';
import { SiteService } from '../../site/public-api';
import { ProcedureService } from '../../workflow/public-api';

type Row = Record<string, any>;
type Scope = { projectId: string | null; legalEntityId: string | null; orgUnitId: string | null; operationalUnitId?: string | null };
/* where a record is: a project, or a site, factory or plant without a project (ADR-047) */
export type Where = { projectId?: string | null; unitId?: string | null };
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const state = (m: string) => new ProblemException(409, 'invalid-state', m);
/* the company's day may run ahead of UTC (Tehran +3:30): one day of tolerance */
const today = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const P = { create: 'hse-quality.report.create', view: 'hse-quality.record.view', manage: 'hse-quality.record.manage' } as const;

interface Step { at: string; by: string; step: string; note: string | null }

@Injectable()
export class HseService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ProcedureService) private readonly procedures: ProcedureService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(SiteService) private readonly site: SiteService,
    @Inject(ProfileService) private readonly profiles: ProfileService,
  ) {}

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { if (ctx.actor.kind !== 'user') throw denied('Safety records are written by people'); return ctx.actor.userId; }
  private async can(ctx: RequestContext, permission: string, scope: Scope) { return (await this.authz.check(ctx, permission, scope)).allowed; }
  async names(ids: string[]) { const n = await this.identity.namesOf([...new Set(ids.filter((x) => UUID_RE.test(x)))]); return Object.fromEntries([...n].map(([k, v]) => [k, v.displayName ?? null])); }
  scopeOf(r: Row): Scope { return { projectId: r.project_id ? fromBin(r.project_id) : null, legalEntityId: r.legal_entity_id ? fromBin(r.legal_entity_id) : null, orgUnitId: r.org_unit_id ? fromBin(r.org_unit_id) : null, operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null }; }
  where(r: Row): Where { return { projectId: r.project_id ? fromBin(r.project_id) : null, unitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null }; }
  pid(r: Row): string | undefined { return r.project_id ? fromBin(r.project_id) : undefined; }

  /* the person's rights where a record is: its project, else its site or plant (the unit's legal entity and org unit) */
  async accessAt(ctx: RequestContext, w: Where) {
    if (w.projectId) return this.access(ctx, w.projectId);
    if (!w.unitId) throw notFound();
    const me = this.me(ctx);
    const db = this.db(ctx);
    const u = await db.selectFrom('core_operational_units').select(['id', 'code', 'name', 'legal_entity_id', 'org_unit_id', 'status']).where('id', '=', toBin(w.unitId)).executeTakeFirst();
    if (!u) throw notFound();
    const scope = { projectId: null as string | null, legalEntityId: fromBin(u.legal_entity_id) as string | null, orgUnitId: (u.org_unit_id ? fromBin(u.org_unit_id) : null) as string | null, operationalUnitId: w.unitId as string | null };
    const manage = await this.can(ctx, P.manage, scope);
    const view = manage || (await this.can(ctx, P.view, scope));
    const create = manage || (await this.can(ctx, P.create, scope));
    if (!create && !view) throw denied('Not on this site\'s safety records');
    return { p: { id: null as string | null, code: u.code as string, name: u.name as string, legalEntityId: scope.legalEntityId!, orgUnitId: scope.orgUnitId, operationalUnitId: w.unitId as string | null }, scope, me, db, manage, view, create };
  }

  /* the project, read with the person's project access, and his rights in it */
  async access(ctx: RequestContext, projectId: string) {
    const me = this.me(ctx);
    const p = await this.company.getProject(ctx, projectId);
    const scope: Scope = { projectId: p.id, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    const manage = await this.can(ctx, P.manage, scope);
    const view = manage || (await this.can(ctx, P.view, scope));
    const create = manage || (await this.can(ctx, P.create, scope));
    if (!create && !view) throw denied('Not on this project\'s safety records');
    const place = { id: p.id as string | null, code: p.code as string, name: p.name as string, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId, operationalUnitId: p.operationalUnitId };
    return { p: place, scope: { ...scope, operationalUnitId: p.operationalUnitId }, me, db: this.db(ctx), manage, view, create };
  }
  /* the profile of the project and the state of the module's controls (ADR-046) */
  async controls(db: Kysely<any>, at: string | Where) {
    const w: Where = typeof at === 'string' ? { projectId: at } : at;
    const e = await this.profiles.effective(db, 'hse-quality', { projectId: w.projectId ?? null, unitId: w.projectId ? null : w.unitId ?? null });
    return { profile: e.profile, on: e.active, map: Object.fromEntries(e.controls.map((c) => [c.id, c.active])) as Record<string, boolean> };
  }

  private async withSite(ctx: RequestContext) { const s = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null; return !!s && hasEntitlement(s, 'site'); }

  /* the safety officers and the project managers of the project hear of a new incident at once */
  async alert(db: Kysely<any>, scope: Scope, except: string, title: string, body: string, link: string) {
    const record = { projectId: scope.projectId, legalEntityId: scope.legalEntityId, orgUnitId: scope.orgUnitId, operationalUnitId: scope.operationalUnitId ?? null } as never;
    const to = new Set([...(await this.company.holdersOf(db, 'hse-officer', record)), ...(await this.company.holdersOf(db, 'project-manager', record))]);
    to.delete(except);
    for (const u of to) await this.notifications.notify(db, { recipientUserId: u, kind: 'hse.incident', title, body, link });
  }

  /* ---------------------------------------------------------------- incidents (the case itself: incident.service.ts) */

  async incidentRow(ctx: RequestContext, id: string) {
    const r = await this.db(ctx).selectFrom('hse_incidents').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = await this.accessAt(ctx, this.where(r)).catch(() => { throw notFound(); });
    if (!a.view && fromBin(r.reported_by) !== a.me) throw notFound();
    return { r, a };
  }
  async notify(db: Kysely<any>, to: string, kind: string, title: string, body: string | undefined, link: string) { await this.notifications.notify(db, { recipientUserId: to, kind, title, body, link }); }

  /* ---------------------------------------------------------------- actions (CAPA) */

  private actionView(x: Row) {
    const extensions = x.extensions ? json<Extension[]>(x.extensions) : [];
    return {
      id: fromBin(x.id), reference: x.reference ?? null, sourceType: x.source_type as 'incident' | 'observation', sourceId: fromBin(x.source_id), title: x.title, kind: x.kind as 'corrective' | 'preventive',
      actionType: (x.action_type ?? (x.kind === 'preventive' ? 'preventive' : 'corrective')) as ActionType, priority: (x.priority ?? 'medium') as Priority, controlLevel: (x.control_level ?? null) as ControlLevel | null,
      causeId: x.cause_id ?? null, riskObjective: x.risk_objective ?? null, responsibleOrg: x.responsible_org ?? null,
      owner: fromBin(x.owner_user_id), dueOn: day(x.due_on)!, originalDue: day(x.original_due) ?? day(x.due_on)!, extensions, extensionPending: extensions.some((e) => e.status === 'pending'),
      estimatedCost: x.estimated_cost === null || x.estimated_cost === undefined ? null : Number(x.estimated_cost), actualCost: x.actual_cost === null || x.actual_cost === undefined ? null : Number(x.actual_cost), currency: x.currency ?? null,
      effectivenessCriteria: x.effectiveness_criteria ?? null, effectivenessDue: day(x.effectiveness_due), evidenceNote: x.evidence_note ?? null,
      status: x.status as 'open' | 'done' | 'verified' | 'cancelled', history: x.history ? json<Step[]>(x.history) : [],
      doneAt: iso(x.done_at), verifiedBy: x.verified_by ? fromBin(x.verified_by) : null, verifiedAt: iso(x.verified_at), overdue: x.status === 'open' && day(x.due_on)! < today(),
    };
  }
  private async actionRow(ctx: RequestContext, actionId: string) {
    const x = await this.db(ctx).selectFrom('hse_actions').selectAll().where('id', '=', toBin(actionId)).executeTakeFirst();
    if (!x) throw notFound();
    const a = await this.accessAt(ctx, this.where(x)).catch(() => { throw notFound(); });
    const owner = fromBin(x.owner_user_id) === a.me;
    if (!owner && !a.view) throw notFound();
    return { x, a, owner };
  }
  async action(ctx: RequestContext, actionId: string) {
    const { x, a } = await this.actionRow(ctx, actionId);
    const v = this.actionView(x);
    return { ...v, files: await this.documents.list(a.db, { module: 'hse-quality', type: 'action', id: actionId }, 'attachment'), can: { manage: a.manage, owner: v.owner === a.me },
      names: await this.names([v.owner, v.verifiedBy ?? '', ...v.history.map((h) => h.by), ...v.extensions.flatMap((e) => [e.by, e.decidedBy ?? ''])]) };
  }
  async actionsOf(db: Kysely<any>, type: 'incident' | 'observation', id: string) {
    return (await db.selectFrom('hse_actions').selectAll().where('source_type', '=', type).where('source_id', '=', toBin(id)).orderBy('created_at').execute()).map((x) => this.actionView(x));
  }

  async addAction(ctx: RequestContext, type: 'incident' | 'observation', sourceId: string, b: HseActionBody): Promise<{ id: string }> {
    const src = type === 'incident' ? (await this.incidentRow(ctx, sourceId)) : (await this.observationRow(ctx, sourceId));
    const { r, a } = src;
    if (!a.manage) throw denied('The safety officers assign actions');
    if (['closed', 'archived', 'void'].includes(r.status)) throw state('Nothing is added to a closed record: reopen the incident or record a new observation');
    const member = await a.db.selectFrom('core_memberships').select('id').where('user_id', '=', toBin(b.owner)).where('status', '=', 'active').executeTakeFirst();
    if (!member) throw new ProblemException(400, 'validation', 'The owner must be an active member', {}, [{ path: 'owner', message: 'member' }]);
    const id = uuidv7();
    await a.db.transaction().execute(async (trx) => {
      const reference = await this.numbering.next(trx, {
        documentType: 'hse.action', scope: { ...a.scope, operationalUnitId: a.scope.projectId ? null : a.scope.operationalUnitId ?? null }, date: today(), vars: { PRJ: a.p.code }, owner: { module: 'hse-quality', type: 'action', id },
        fallback: { scope: { type: 'project', id: a.scope.projectId }, pattern: '{PRJ}-CAPA-{SEQ:4}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
      });
      await trx.insertInto('hse_actions').values({ id: toBin(id), project_id: r.project_id, operational_unit_id: r.operational_unit_id ?? null, source_type: type, source_id: r.id, title: b.title, kind: b.kind, owner_user_id: toBin(b.owner), due_on: b.dueOn, original_due: b.dueOn, status: 'open', history: JSON.stringify([]),
        reference, action_type: b.actionType ?? (b.kind === 'preventive' ? 'preventive' : 'corrective'), priority: b.priority ?? 'medium', control_level: b.controlLevel ?? null, cause_id: b.causeId ?? null, effectiveness_criteria: b.effectivenessCriteria ?? null,
        created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      /* a recommendation of the investigation now points to its action */
      if (type === 'incident' && b.recommendationId) {
        const w = await trx.selectFrom('hse_investigations').select(['id', 'data']).where('incident_id', '=', r.id).executeTakeFirst();
        if (w) { const d = json<{ recommendations?: { id: string; actionId?: string | null }[] }>(w.data); for (const rec of d.recommendations ?? []) if (rec.id === b.recommendationId) rec.actionId = id; await trx.updateTable('hse_investigations').set({ data: JSON.stringify(d) }).where('id', '=', w.id).execute(); }
      }
      /* ADR-047: an incident with actions needs its action plan approved and their effectiveness verified */
      if (type === 'incident') await this.procedures.updateContext(trx, ctx, { module: 'hse-quality', type: 'incident', id: sourceId }, { hasActions: true });
      await this.audit.record(trx, ctx, { action: 'hse.action.assigned', objectModule: 'hse-quality', objectType: 'action', objectId: id, projectId: this.pid(r), changes: { source: `${type}:${sourceId}`, owner: b.owner, dueOn: b.dueOn } });
      if (b.owner !== a.me) await this.notifications.notify(trx, { recipientUserId: b.owner, kind: 'hse.action', title: b.title, body: [r.number, b.dueOn].join(' · '), link: `/hse/${type === 'incident' ? 'inc' : 'obs'}/${sourceId}` });
    });
    return { id };
  }

  /* done: its owner (or a safety officer); verify: a safety officer who is not its owner; reopen (not effective) and cancel: a safety officer */
  async actionStep(ctx: RequestContext, actionId: string, b: HseActionStepBody): Promise<void> {
    const { x, a, owner } = await this.actionRow(ctx, actionId);
    const note = b.note?.trim() || null;
    const now = instant(new Date());
    let set: Record<string, unknown>;
    if (b.step === 'done') {
      if (!owner && !a.manage) throw denied('The owner of the action marks it done');
      if (x.status !== 'open') throw state('Only an open action is marked done');
      if (!note) throw new ProblemException(400, 'validation', 'Say what was done', {}, [{ path: 'note', message: 'required' }]);
      /* Professional and above: a high or critical action is marked done with its evidence (files or a reference) */
      if ((x.priority === 'high' || x.priority === 'critical') && (await this.controls(a.db, this.where(x))).on('hse.action-evidence')) {
        const files = await this.documents.list(a.db, { module: 'hse-quality', type: 'action', id: actionId }, 'attachment');
        if (!files.length && !x.evidence_note) throw new ProblemException(400, 'evidence-required', 'Attach the evidence of implementation first', {}, [{ path: 'evidence', message: 'required' }]);
      }
      set = { status: 'done', done_at: now };
    } else if (b.step === 'verify') {
      if (!a.manage) throw denied('A safety officer verifies an action');
      /* Professional and above (and at high-risk places): someone other than the owner verifies; in Essentials a safety officer may verify his own */
      if (owner && (await this.controls(a.db, this.where(x))).on('hse.independent-verification')) throw denied('Nobody verifies his own action');
      if (x.status !== 'done') throw state('Only a done action is verified');
      set = { status: 'verified', verified_by: toBin(a.me), verified_at: now };
    } else if (b.step === 'reopen') {
      if (!a.manage) throw denied('A safety officer reopens an action');
      if (!['done', 'verified'].includes(x.status)) throw state('Only a done or verified action is reopened');
      if (!note) throw new ProblemException(400, 'validation', 'Say why it was not effective', {}, [{ path: 'note', message: 'required' }]);
      set = { status: 'open', done_at: null, verified_by: null, verified_at: null };
    } else {
      if (!a.manage) throw denied('A safety officer cancels an action');
      if (!['open', 'done'].includes(x.status)) throw state('Only an open or done action is cancelled');
      if (!note) throw new ProblemException(400, 'validation', 'Give the reason', {}, [{ path: 'note', message: 'required' }]);
      set = { status: 'cancelled' };
    }
    const history: Step[] = [...(x.history ? json<Step[]>(x.history) : []), { at: new Date().toISOString(), by: a.me, step: b.step, note }].slice(-50);
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_actions').set((eb) => ({ ...set, history: JSON.stringify(history), updated_by: toBin(a.me), updated_at: now, version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      await this.audit.record(trx, ctx, { action: `hse.action.${b.step}`, objectModule: 'hse-quality', objectType: 'action', objectId: actionId, projectId: this.pid(x), changes: { note } });
      /* ADR-047: once every action of an incident is verified or cancelled, the effectiveness stage of its procedure is done */
      if ((b.step === 'verify' || b.step === 'cancel') && x.source_type === 'incident') {
        const left = await trx.selectFrom('hse_actions').select('id').where('source_type', '=', 'incident').where('source_id', '=', x.source_id).where('status', 'in', ['open', 'done']).execute();
        if (!left.length) await this.procedures.finish(trx, ctx, { module: 'hse-quality', type: 'incident', id: fromBin(x.source_id) }, 'effect', 'done', 'All actions verified or cancelled');
      }
      if (b.step === 'reopen' && !owner) await this.notifications.notify(trx, { recipientUserId: fromBin(x.owner_user_id), kind: 'hse.action', title: x.title, body: note ?? undefined, link: `/hse/${x.source_type === 'incident' ? 'inc' : 'obs'}/${fromBin(x.source_id)}` });
    });
  }

  /* details of an action (safety officers) */
  async updateAction(ctx: RequestContext, actionId: string, b: ActionDetailsBody): Promise<void> {
    const { x, a } = await this.actionRow(ctx, actionId);
    if (!a.manage) throw denied('The safety officers change an action');
    if (['verified', 'cancelled'].includes(x.status)) throw state('A verified or cancelled action does not change');
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_actions').set((eb) => ({ title: b.title, action_type: b.actionType, priority: b.priority, control_level: b.controlLevel ?? null, cause_id: b.causeId ?? null, risk_objective: b.riskObjective ?? null, responsible_org: b.responsibleOrg ?? null,
        estimated_cost: b.estimatedCost ?? null, actual_cost: b.actualCost ?? null, currency: b.currency ?? null, effectiveness_criteria: b.effectivenessCriteria ?? null, effectiveness_due: b.effectivenessDue ?? null,
        updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      await this.audit.record(trx, ctx, { action: 'hse.action.changed', objectModule: 'hse-quality', objectType: 'action', objectId: actionId, projectId: this.pid(x), changes: { priority: b.priority, actionType: b.actionType, controlLevel: b.controlLevel ?? null } });
    });
  }

  /* a later due date, with its reason: high and critical actions wait for a safety officer who is not the requester
     (hse.critical-extension-approval, mandatory); others apply at once when a safety officer asks, wait otherwise */
  async requestExtension(ctx: RequestContext, actionId: string, b: ExtensionBody): Promise<{ status: 'approved' | 'pending' }> {
    const { x, a, owner } = await this.actionRow(ctx, actionId);
    if (!owner && !a.manage) throw denied('The owner of the action or a safety officer asks for more time');
    if (x.status !== 'open') throw state('Only an open action gets more time');
    const extensions = x.extensions ? json<Extension[]>(x.extensions) : [];
    const issue = checkExtension(day(x.due_on)!, b.to, b.reason, extensions.some((e) => e.status === 'pending'));
    if (issue) throw new ProblemException(issue === 'pending' ? 409 : 400, issue === 'pending' ? 'extension-pending' : 'validation', issue === 'pending' ? 'A request is already waiting' : 'A later date with its reason', {}, [{ path: issue === 'order' ? 'to' : 'reason', message: issue }]);
    const direct = a.manage && !extensionNeedsApproval((x.priority ?? 'medium') as Priority);
    const now = new Date().toISOString();
    const ext: Extension = { id: uuidv7().slice(-12), from: day(x.due_on)!, to: b.to, reason: b.reason, by: a.me, at: now, status: direct ? 'approved' : 'pending', decidedBy: direct ? a.me : null, decidedAt: direct ? now : null };
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_actions').set((eb) => ({ extensions: JSON.stringify([...extensions, ext]), ...(direct ? { due_on: b.to } : {}), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      await this.audit.record(trx, ctx, { action: 'hse.action.extension', objectModule: 'hse-quality', objectType: 'action', objectId: actionId, projectId: this.pid(x), changes: { from: ext.from, to: b.to, status: ext.status, reason: b.reason } });
      if (!direct) await this.alert(trx, this.scopeOf({ project_id: x.project_id, operational_unit_id: x.operational_unit_id, legal_entity_id: null, org_unit_id: null }), a.me, `${x.reference ?? ''} ${x.title}`.trim(), `${ext.from} → ${b.to}`, `/hse/${x.source_type === 'incident' ? 'inc' : 'obs'}/${fromBin(x.source_id)}`);
    });
    return { status: ext.status as 'approved' | 'pending' };
  }

  async decideExtension(ctx: RequestContext, actionId: string, approve: boolean, note: string | null): Promise<void> {
    const { x, a } = await this.actionRow(ctx, actionId);
    if (!a.manage) throw denied('A safety officer decides on more time');
    const extensions = x.extensions ? json<Extension[]>(x.extensions) : [];
    const p = extensions.find((e) => e.status === 'pending');
    if (!p) throw state('No request is waiting');
    if (p.by === a.me && extensionNeedsApproval((x.priority ?? 'medium') as Priority)) throw denied('Nobody approves his own request for more time on a high or critical action');
    p.status = approve ? 'approved' : 'rejected'; p.decidedBy = a.me; p.decidedAt = new Date().toISOString(); p.note = note;
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_actions').set((eb) => ({ extensions: JSON.stringify(extensions), ...(approve ? { due_on: p.to } : {}), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      await this.audit.record(trx, ctx, { action: `hse.action.extension-${approve ? 'approved' : 'rejected'}`, objectModule: 'hse-quality', objectType: 'action', objectId: actionId, projectId: this.pid(x), changes: { to: p.to, note } });
      if (p.by !== a.me) await this.notifications.notify(trx, { recipientUserId: p.by, kind: 'hse.action', title: x.title, body: approve ? `→ ${p.to}` : note ?? undefined, link: `/hse/${x.source_type === 'incident' ? 'inc' : 'obs'}/${fromBin(x.source_id)}` });
    });
  }

  /* the evidence of implementation: files and a reference */
  async setActionEvidence(ctx: RequestContext, actionId: string, fileIds: string[], note: string | null): Promise<void> {
    const { x, a, owner } = await this.actionRow(ctx, actionId);
    if (!owner && !a.manage) throw denied('The owner of the action or a safety officer adds its evidence');
    if (['verified', 'cancelled'].includes(x.status)) throw state('A verified or cancelled action does not change');
    await a.db.transaction().execute(async (trx) => {
      await this.documents.sync(trx, ctx, { module: 'hse-quality', type: 'action', id: actionId }, 'attachment', fileIds);
      await trx.updateTable('hse_actions').set((eb) => ({ evidence_note: note, updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      await this.audit.record(trx, ctx, { action: 'hse.action.evidence', objectModule: 'hse-quality', objectType: 'action', objectId: actionId, projectId: this.pid(x), changes: { files: fileIds.length } });
    });
  }

  async actionFile(ctx: RequestContext, actionId: string, fileId: string) {
    await this.actionRow(ctx, actionId);
    return this.documents.read(ctx, fileId, { module: 'hse-quality', type: 'action', id: actionId });
  }

  /* the actions of the project (all for those who see the safety records, otherwise mine) */
  async actions(ctx: RequestContext, projectId: string, mine: boolean) {
    const a = await this.access(ctx, projectId);
    let s = a.db.selectFrom('hse_actions').selectAll().where('project_id', '=', toBin(projectId));
    if (mine || !a.view) s = s.where('owner_user_id', '=', toBin(a.me));
    const items = (await s.orderBy('due_on').limit(2000).execute()).map((x) => this.actionView(x));
    const incs = items.filter((i) => i.sourceType === 'incident').map((i) => toBin(i.sourceId));
    const obs = items.filter((i) => i.sourceType === 'observation').map((i) => toBin(i.sourceId));
    const src = new Map<string, string>();
    if (incs.length) for (const r of await a.db.selectFrom('hse_incidents').select(['id', 'number']).where('id', 'in', incs).execute()) src.set(fromBin(r.id), r.number);
    if (obs.length) for (const r of await a.db.selectFrom('hse_observations').select(['id', 'number']).where('id', 'in', obs).execute()) src.set(fromBin(r.id), r.number);
    const c = await this.controls(a.db, projectId);
    return { items: items.map((i) => ({ ...i, sourceNumber: src.get(i.sourceId) ?? null })), can: { manage: a.manage }, controls: { profile: c.profile, ...c.map }, me: a.me, names: await this.names(items.flatMap((i) => [i.owner, i.verifiedBy ?? ''])) };
  }

  /* ---------------------------------------------------------------- observations */

  private observationView(r: Row) {
    return {
      id: fromBin(r.id), projectId: this.pid(r), number: r.number, kind: r.kind, category: r.category, observedOn: day(r.observed_on)!, location: r.location ?? null, description: r.description,
      risk: r.risk, stopWork: Boolean(r.stop_work), assignee: r.assignee_user_id ? fromBin(r.assignee_user_id) : null, dueOn: day(r.due_on), status: r.status as 'open' | 'closed' | 'void',
      closeNote: r.close_note ?? null, closedBy: r.closed_by ? fromBin(r.closed_by) : null, closedAt: iso(r.closed_at), voidReason: r.void_reason ?? null, reportedBy: fromBin(r.reported_by),
      overdue: r.status === 'open' && !!r.due_on && day(r.due_on)! < today(),
    };
  }

  private async observationRow(ctx: RequestContext, id: string) {
    const r = await this.db(ctx).selectFrom('hse_observations').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = await this.accessAt(ctx, this.where(r)).catch(() => { throw notFound(); });
    const mine = fromBin(r.reported_by) === a.me || (r.assignee_user_id && fromBin(r.assignee_user_id) === a.me);
    if (!a.view && !mine) throw notFound();
    return { r, a };
  }

  async observations(ctx: RequestContext, projectId: string, q: { status?: string }) {
    const a = await this.access(ctx, projectId);
    let s = a.db.selectFrom('hse_observations').selectAll().where('project_id', '=', toBin(projectId));
    if (!a.view) s = s.where((eb) => eb.or([eb('reported_by', '=', toBin(a.me)), eb('assignee_user_id', '=', toBin(a.me))]));
    if (q.status) s = s.where('status', '=', q.status);
    const items = (await s.orderBy('observed_on', 'desc').orderBy('number', 'desc').limit(2000).execute()).map((r) => this.observationView(r));
    return { items, can: { create: a.create, manage: a.manage }, me: a.me, names: await this.names(items.flatMap((i) => [i.reportedBy, i.assignee ?? '', i.closedBy ?? ''])) };
  }

  async observation(ctx: RequestContext, id: string) {
    const { r, a } = await this.observationRow(ctx, id);
    const v = this.observationView(r);
    const actions = await this.actionsOf(a.db, 'observation', id);
    return {
      ...v, actions, photos: await this.documents.list(a.db, { module: 'hse-quality', type: 'observation', id }, 'photo'),
      closePhotos: await this.documents.list(a.db, { module: 'hse-quality', type: 'observation', id }, 'attachment'),
      can: { close: v.status === 'open' && (a.manage || v.assignee === a.me), manage: a.manage }, controls: await this.controls(a.db, v.projectId!).then((c) => ({ profile: c.profile, ...c.map })),
      names: await this.names([v.reportedBy, v.assignee ?? '', v.closedBy ?? '', ...actions.flatMap((x) => [x.owner, x.verifiedBy ?? ''])]),
    };
  }

  async createObservation(ctx: RequestContext, projectId: string, b: ObservationBody): Promise<{ id: string; number: string }> {
    const a = await this.access(ctx, projectId);
    if (!a.create) throw denied('Recording an observation needs the right to report safety records');
    if (b.observedOn > today()) throw new ProblemException(400, 'validation', 'An observation is of today or before', {}, [{ path: 'observedOn', message: 'future' }]);
    const positive = b.kind === 'positive';
    if (!positive && b.dueOn && b.dueOn < b.observedOn) throw new ProblemException(400, 'validation', 'The due date is after the observation', {}, [{ path: 'dueOn', message: 'order' }]);
    if (b.assignee) {
      const member = await a.db.selectFrom('core_memberships').select('id').where('user_id', '=', toBin(b.assignee)).where('status', '=', 'active').executeTakeFirst();
      if (!member) throw new ProblemException(400, 'validation', 'The assignee must be an active member', {}, [{ path: 'assignee', message: 'member' }]);
    }
    return a.db.transaction().execute(async (trx) => {
      const id = uuidv7();
      const number = await this.numbering.next(trx, {
        documentType: 'hse.observation', scope: { ...a.scope, operationalUnitId: null }, date: b.observedOn, vars: { PRJ: a.p.code }, owner: { module: 'hse-quality', type: 'observation', id },
        fallback: { scope: { type: 'project', id: a.scope.projectId }, pattern: '{PRJ}-OBS-{SEQ:4}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
      });
      await trx.insertInto('hse_observations').values({
        id: toBin(id), project_id: toBin(projectId), legal_entity_id: a.scope.legalEntityId && toBin(a.scope.legalEntityId), org_unit_id: a.scope.orgUnitId && toBin(a.scope.orgUnitId),
        number, kind: b.kind, category: b.category, observed_on: b.observedOn, location: b.location ?? null, description: b.description, risk: positive ? 'low' : b.risk, stop_work: !positive && !!b.stopWork,
        assignee_user_id: !positive && b.assignee ? toBin(b.assignee) : null, due_on: positive ? null : b.dueOn ?? null,
        /* a good practice seen needs no close-out */
        status: positive ? 'closed' : 'open', closed_by: positive ? toBin(a.me) : null, closed_at: positive ? instant(new Date()) : null,
        reported_by: toBin(a.me), created_by: toBin(a.me), updated_by: toBin(a.me),
      }).execute();
      await this.documents.sync(trx, ctx, { module: 'hse-quality', type: 'observation', id }, 'photo', b.photos);
      await this.audit.record(trx, ctx, { action: 'hse.observation.recorded', objectModule: 'hse-quality', objectType: 'observation', objectId: id, projectId, changes: { number, kind: b.kind, risk: b.risk, stopWork: !!b.stopWork } });
      if (!positive && b.assignee && b.assignee !== a.me) await this.notifications.notify(trx, { recipientUserId: b.assignee, kind: 'hse.observation', title: `${number} — ${b.description.slice(0, 120)}`, body: b.dueOn ?? undefined, link: `/hse/obs/${id}` });
      if (!positive && (b.risk === 'high' || b.stopWork)) await this.alert(trx, a.scope, a.me, `${number} — ${b.description.slice(0, 120)}`, a.p.code, `/hse/obs/${id}`);
      return { id, number };
    });
  }

  /* closed by its assignee or a safety officer, with what was done; a high risk needs a photo of the fix */
  async closeObservation(ctx: RequestContext, id: string, b: ObservationCloseBody): Promise<void> {
    const { r, a } = await this.observationRow(ctx, id);
    if (!(a.manage || (r.assignee_user_id && fromBin(r.assignee_user_id) === a.me))) throw denied('The person it is assigned to or a safety officer closes it');
    if (r.status !== 'open') throw state('Only an open observation is closed');
    if (r.risk === 'high' && !b.photos.length && (await this.controls(a.db, this.where(r))).on('hse.photo-for-high-risk-close')) throw new ProblemException(400, 'validation', 'A high risk is closed with a photo of the fix', {}, [{ path: 'photos', message: 'required' }]);
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_observations').set((eb) => ({ status: 'closed', close_note: b.note, closed_by: toBin(a.me), closed_at: instant(new Date()), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.documents.sync(trx, ctx, { module: 'hse-quality', type: 'observation', id }, 'attachment', b.photos);
      await this.audit.record(trx, ctx, { action: 'hse.observation.closed', objectModule: 'hse-quality', objectType: 'observation', objectId: id, projectId: this.pid(r), changes: { photos: b.photos.length } });
    });
  }

  async voidObservation(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const { r, a } = await this.observationRow(ctx, id);
    if (!a.manage) throw denied('The safety officers void an observation');
    if (r.status === 'void') throw state('Already void');
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_observations').set((eb) => ({ status: 'void', void_reason: reason, updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.numbering.void(trx, 'hse-quality', id);
      await this.audit.record(trx, ctx, { action: 'hse.observation.voided', objectModule: 'hse-quality', objectType: 'observation', objectId: id, projectId: this.pid(r), changes: { reason } });
    });
  }

  async observationFile(ctx: RequestContext, id: string, fileId: string) {
    await this.observationRow(ctx, id);
    return this.documents.read(ctx, fileId, { module: 'hse-quality', type: 'observation', id });
  }

  /* ---------------------------------------------------------------- man-hours and statistics */

  async exposure(ctx: RequestContext, projectId: string) {
    const a = await this.access(ctx, projectId);
    if (!a.view) throw denied('Reading the man-hours needs the right to see the safety records');
    const rows = await a.db.selectFrom('hse_exposure').selectAll().where('project_id', '=', toBin(projectId)).orderBy('from_on', 'desc').execute();
    return { items: rows.map((x) => ({ id: fromBin(x.id), from: day(x.from_on)!, to: day(x.to_on)!, hours: Number(x.hours), people: x.people === null ? null : Number(x.people), note: x.note ?? null })), can: { manage: a.manage }, site: await this.withSite(ctx) };
  }

  async addExposure(ctx: RequestContext, projectId: string, b: ExposureBody): Promise<{ id: string }> {
    const a = await this.access(ctx, projectId);
    if (!a.manage) throw denied('The safety officers record man-hours');
    if (b.to < b.from || b.to > today()) throw new ProblemException(400, 'validation', 'The period runs forward and ends today at the latest', {}, [{ path: 'to', message: 'order' }]);
    const overlap = await a.db.selectFrom('hse_exposure').select('id').where('project_id', '=', toBin(projectId)).where('from_on', '<=', b.to).where('to_on', '>=', b.from).executeTakeFirst();
    if (overlap) throw new ProblemException(409, 'overlap', 'Another manual figure covers some of these days');
    const id = uuidv7();
    await a.db.insertInto('hse_exposure').values({ id: toBin(id), project_id: toBin(projectId), from_on: b.from, to_on: b.to, hours: b.hours, people: b.people ?? null, note: b.note ?? null, created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
    await this.audit.record(a.db, ctx, { action: 'hse.exposure.recorded', objectModule: 'hse-quality', objectType: 'exposure', objectId: id, projectId, changes: { from: b.from, to: b.to, hours: b.hours } });
    return { id };
  }

  async removeExposure(ctx: RequestContext, projectId: string, id: string): Promise<void> {
    const a = await this.access(ctx, projectId);
    if (!a.manage) throw denied('The safety officers record man-hours');
    const x = await a.db.selectFrom('hse_exposure').selectAll().where('id', '=', toBin(id)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!x) throw notFound();
    await a.db.deleteFrom('hse_exposure').where('id', '=', x.id).execute();
    await this.audit.record(a.db, ctx, { action: 'hse.exposure.removed', objectModule: 'hse-quality', objectType: 'exposure', objectId: id, projectId, changes: { from: day(x.from_on), to: day(x.to_on), hours: Number(x.hours) } });
  }

  /* the statistics of [from, to] and its days (the browser groups them by the reader's months with the same engine) */
  async dashboard(ctx: RequestContext, projectId: string, q: { from: string; to: string; allUnits?: boolean }) {
    const a = await this.access(ctx, projectId);
    if (!a.view) throw denied('The safety statistics need the right to see the safety records');
    if (q.to < q.from) throw new ProblemException(400, 'validation', 'The period runs forward', {}, [{ path: 'to', message: 'order' }]);
    const site = await this.withSite(ctx);
    /* the hours since the project's first report: the days without a lost-time injury may start before the period */
    const start = '2000-01-01';
    const reported = site ? await this.site.exposure(ctx, projectId, start, q.to, !!q.allUnits) : [];
    /* a manual figure keeps its daily share even when it runs past the end of the period */
    const manual = (await a.db.selectFrom('hse_exposure').selectAll().where('project_id', '=', toBin(projectId)).where('from_on', '<=', q.to).execute())
      .map((x) => ({ from: day(x.from_on)!, to: day(x.to_on)!, hours: Number(x.hours) }));
    const hours = hoursByDay(reported.map((r) => ({ date: r.date, hours: r.hours })), manual);
    for (const d of [...hours.keys()]) if (d > q.to) hours.delete(d);
    /* every incident with its people (one case each, counted once) and whether it was high-potential; persons are read
       only for their outcome here: no name or medical detail leaves this function */
    const rows = await a.db.selectFrom('hse_incidents').selectAll().where('project_id', '=', toBin(projectId)).where('occurred_on', '<=', q.to).execute();
    const people = new Map<string, AffectedPerson[]>();
    for (const p of await a.db.selectFrom('hse_incident_persons').select(['incident_id', 'employer', 'injury_class', 'illness', 'permanent', 'days_away', 'days_restricted']).where('project_id', '=', toBin(projectId)).execute()) {
      const k = fromBin(p.incident_id); const l = people.get(k) ?? [];
      l.push({ id: String(l.length), person: '-', employer: p.employer, injuryClass: p.injury_class ?? null, illness: Boolean(p.illness), permanent: Boolean(p.permanent), daysAway: Number(p.days_away), daysRestricted: Number(p.days_restricted) });
      people.set(k, l);
    }
    const incidents = rows.map((r) => {
      const id = fromBin(r.id); const sev = r.severity ? json<{ potential?: Partial<SeveritySet> }>(r.severity) : {}; const ps = r.process_safety ? json<{ confirmedTier?: 0 | 1 | 2 | 3 | null }>(r.process_safety) : null;
      const persons = people.get(id) ?? []; const w = worstPerson(persons);
      return { id, number: r.number as string, title: r.title as string, occurredOn: day(r.occurred_on)!, kind: r.kind as IncidentKind, potential: r.potential as Potential, status: r.status as string,
        injuryClass: (w?.injuryClass ?? r.injury_class ?? null) as InjuryClass | null, permanent: !!(w?.permanent ?? r.permanent), daysAway: Number(r.days_away), daysRestricted: Number(r.days_restricted),
        persons, hipo: isHighPotential(sev.potential), potentialSeverity: worst(sev.potential), pseTier: ps?.confirmedTier ?? null,
        category: incidentCategory({ kind: (w?.injuryClass ? 'injury' : r.kind) as IncidentKind, injuryClass: w?.injuryClass ?? r.injury_class, permanent: !!(w?.permanent ?? r.permanent) }) };
    });
    const observations = (await a.db.selectFrom('hse_observations').select(['observed_on', 'kind', 'status', 'closed_at']).where('project_id', '=', toBin(projectId)).where('observed_on', '>=', q.from).where('observed_on', '<=', q.to).execute())
      .map((o) => ({ createdOn: day(o.observed_on)!, kind: o.kind, status: o.status, closedOn: day(o.closed_at) }));
    const actions = (await a.db.selectFrom('hse_actions').select(['due_on', 'status']).where('project_id', '=', toBin(projectId)).execute()).map((x) => ({ dueOn: day(x.due_on), status: x.status }));
    const inRange = reported.filter((r) => r.date >= q.from && r.date <= q.to);
    const lead = { toolbox: inRange.reduce((x, r) => x + r.toolbox, 0), toolboxPeople: inRange.reduce((x, r) => x + r.toolboxPeople, 0), inspections: inRange.reduce((x, r) => x + r.inspections, 0), trainingHours: inRange.reduce((x, r) => x + r.trainingHours, 0) };
    const stats = hseStats({ from: q.from, to: q.to, hours, incidents, observations, actions, lead, today: today() });
    return {
      from: q.from, to: q.to, site, stats, lead,
      days: [...hours.entries()].filter(([d]) => d >= q.from).sort(([x], [y]) => x.localeCompare(y)).map(([date, h]) => ({ date, hours: Math.round(h * 10) / 10 })),
      incidents: incidents.filter((i) => i.occurredOn >= q.from && i.status !== 'void').map(({ persons, ...i }) => ({ ...i, persons: persons.map((p) => ({ employer: p.employer, injuryClass: p.injuryClass, permanent: p.permanent, daysAway: p.daysAway, daysRestricted: p.daysRestricted })) })),
      observations: observations.map((o) => ({ ...o })),
    };
  }
}
