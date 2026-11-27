/* Health and safety, step H-1 (docs/modules/hse-quality.md; LEGACY_HSE_QUALITY_INVENTORY). Incidents with their
   classification (OSHA 1904.7) and investigation, safety observations with their close-out, corrective and preventive
   actions whose effectiveness someone other than their owner verifies (ISO 45001 10.2), manual man-hours, and the
   safety statistics of a period (one engine in @pax/domain hse.ts; legacy errors H-D1 to H-D6 corrected). Every member
   of the project reports; the safety officers classify, investigate and close; a private case shows the person's name
   only to them and to the reporter. Nothing numbered is deleted: it is voided with a reason. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { checkIncident, hoursByDay, hseStats, incidentCategory, needsInvestigation, type IncidentKind, type InjuryClass, type Potential } from '@pax/domain';
import {
  hasEntitlement, type ExposureBody, type HseActionBody, type HseActionStepBody, type IncidentBody, type InvestigationBody, type ObservationBody, type ObservationCloseBody, type RequestContext,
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

type Row = Record<string, any>;
type Scope = { projectId: string | null; legalEntityId: string | null; orgUnitId: string | null };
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

interface Investigation { method: string; whys: string[]; rootCauses: string[]; findings: string | null; team: string[]; by: string; at: string }
interface Step { at: string; by: string; step: string; note: string | null }

@Injectable()
export class HseService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(IdentityService) private readonly identity: IdentityService,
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
  private async names(ids: string[]) { const n = await this.identity.namesOf([...new Set(ids.filter((x) => UUID_RE.test(x)))]); return Object.fromEntries([...n].map(([k, v]) => [k, v.displayName ?? null])); }
  private scopeOf(r: Row): Scope { return { projectId: fromBin(r.project_id), legalEntityId: r.legal_entity_id ? fromBin(r.legal_entity_id) : null, orgUnitId: r.org_unit_id ? fromBin(r.org_unit_id) : null }; }

  /* the project, read with the person's project access, and his rights in it */
  async access(ctx: RequestContext, projectId: string) {
    const me = this.me(ctx);
    const p = await this.company.getProject(ctx, projectId);
    const scope: Scope = { projectId: p.id, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    const manage = await this.can(ctx, P.manage, scope);
    const view = manage || (await this.can(ctx, P.view, scope));
    const create = manage || (await this.can(ctx, P.create, scope));
    if (!create && !view) throw denied('Not on this project\'s safety records');
    return { p, scope, me, db: this.db(ctx), manage, view, create };
  }
  /* the profile of the project and the state of the module's controls (ADR-046) */
  private async controls(db: Kysely<any>, projectId: string) {
    const e = await this.profiles.effective(db, 'hse-quality', { projectId });
    return { profile: e.profile, on: e.active, map: Object.fromEntries(e.controls.map((c) => [c.id, c.active])) as Record<string, boolean> };
  }

  private async withSite(ctx: RequestContext) { const s = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null; return !!s && hasEntitlement(s, 'site'); }

  /* the safety officers and the project managers of the project hear of a new incident at once */
  private async alert(db: Kysely<any>, scope: Scope, except: string, title: string, body: string, link: string) {
    const record = { projectId: scope.projectId, legalEntityId: scope.legalEntityId, orgUnitId: scope.orgUnitId } as never;
    const to = new Set([...(await this.company.holdersOf(db, 'hse-officer', record)), ...(await this.company.holdersOf(db, 'project-manager', record))]);
    to.delete(except);
    for (const u of to) await this.notifications.notify(db, { recipientUserId: u, kind: 'hse.incident', title, body, link });
  }

  /* ---------------------------------------------------------------- incidents */

  private incidentView(r: Row, a: { manage: boolean; me: string }) {
    const own = fromBin(r.reported_by) === a.me;
    const hidden = Boolean(r.privacy) && !a.manage && !own;
    return {
      id: fromBin(r.id), projectId: fromBin(r.project_id), number: r.number, kind: r.kind as IncidentKind, occurredOn: day(r.occurred_on)!, occurredTime: r.occurred_time ?? null,
      title: r.title, location: r.location ?? null, activityId: r.activity_id ? fromBin(r.activity_id) : null, description: r.description ?? null, immediateAction: r.immediate_action ?? null,
      potential: r.potential as Potential, injuryClass: (r.injury_class ?? null) as InjuryClass | null, daysAway: Number(r.days_away), daysRestricted: Number(r.days_restricted),
      person: hidden ? null : r.person ?? null, personHidden: hidden, employer: r.employer ?? null, employerName: r.employer_name ?? null, jobTitle: hidden ? null : r.job_title ?? null,
      bodyPart: r.body_part ?? null, nature: r.nature ?? null, privacy: Boolean(r.privacy), permanent: Boolean(r.permanent),
      category: incidentCategory({ kind: r.kind, injuryClass: r.injury_class, permanent: Boolean(r.permanent) }),
      status: r.status as 'reported' | 'investigating' | 'closed' | 'void', investigation: r.investigation ? json<Investigation>(r.investigation) : null,
      needsInvestigation: needsInvestigation({ kind: r.kind, potential: r.potential, injuryClass: r.injury_class, permanent: Boolean(r.permanent) }),
      reportedBy: fromBin(r.reported_by), reportedAt: iso(r.created_at), closedBy: r.closed_by ? fromBin(r.closed_by) : null, closedAt: iso(r.closed_at), voidReason: r.void_reason ?? null, version: Number(r.version),
    };
  }

  async incidents(ctx: RequestContext, projectId: string, q: { status?: string; kind?: string }) {
    const a = await this.access(ctx, projectId);
    let s = a.db.selectFrom('hse_incidents').selectAll().where('project_id', '=', toBin(projectId));
    if (!a.view) s = s.where('reported_by', '=', toBin(a.me));
    if (q.status) s = s.where('status', '=', q.status);
    if (q.kind) s = s.where('kind', '=', q.kind);
    const rows = await s.orderBy('occurred_on', 'desc').orderBy('number', 'desc').limit(1000).execute();
    const items = rows.map((r) => this.incidentView(r, a));
    const open = await a.db.selectFrom('hse_actions').select(['source_id', 'status', 'due_on']).where('project_id', '=', toBin(projectId)).where('source_type', '=', 'incident').where('status', 'in', ['open', 'done']).execute();
    const t = today();
    return {
      items: items.map((i) => { const mine = open.filter((x) => fromBin(x.source_id) === i.id); return { ...i, openActions: mine.length, overdueActions: mine.filter((x) => x.status === 'open' && day(x.due_on)! < t).length }; }),
      can: { create: a.create, view: a.view, manage: a.manage }, names: await this.names(items.map((i) => i.reportedBy)),
    };
  }

  private async incidentRow(ctx: RequestContext, id: string) {
    const r = await this.db(ctx).selectFrom('hse_incidents').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = await this.access(ctx, fromBin(r.project_id)).catch(() => { throw notFound(); });
    if (!a.view && fromBin(r.reported_by) !== a.me) throw notFound();
    return { r, a };
  }

  async incident(ctx: RequestContext, id: string) {
    const { r, a } = await this.incidentRow(ctx, id);
    const v = this.incidentView(r, a);
    const actions = await this.actionsOf(a.db, 'incident', id);
    const photos = await this.documents.list(a.db, { module: 'hse-quality', type: 'incident', id }, 'photo');
    const person = v.person && UUID_RE.test(v.person) ? [v.person] : [];
    return {
      ...v, actions, photos, can: { edit: a.manage || (fromBin(r.reported_by) === a.me && r.status === 'reported'), manage: a.manage }, controls: await this.controls(a.db, v.projectId).then((c) => ({ profile: c.profile, ...c.map })),
      names: await this.names([v.reportedBy, v.closedBy ?? '', ...person, ...(v.investigation?.team ?? []), v.investigation?.by ?? '', ...actions.flatMap((x) => [x.owner, x.verifiedBy ?? '', ...x.history.map((h) => h.by)])]),
    };
  }

  private values(b: IncidentBody) {
    const injury = b.kind === 'injury';
    return {
      kind: b.kind, occurred_on: b.occurredOn, occurred_time: b.occurredTime ?? null, title: b.title, location: b.location ?? null, activity_id: b.activityId ? toBin(b.activityId) : null,
      description: b.description ?? null, immediate_action: b.immediateAction ?? null, potential: b.potential,
      injury_class: injury ? b.injuryClass ?? null : null, days_away: injury ? b.daysAway ?? 0 : 0, days_restricted: injury ? b.daysRestricted ?? 0 : 0,
      person: injury ? b.person ?? null : null, employer: injury ? b.employer ?? null : null, employer_name: injury ? b.employerName ?? null : null, job_title: injury ? b.jobTitle ?? null : null,
      body_part: injury ? b.bodyPart ?? null : null, nature: injury ? b.nature ?? null : null, privacy: injury ? !!b.privacy : false, permanent: injury ? !!b.permanent : false,
    };
  }
  private check(b: IncidentBody) {
    const issues = checkIncident({ ...b, description: b.description ?? null }, today());
    if (issues.length) throw new ProblemException(400, 'validation', 'The incident is not complete', {}, issues.map((i) => ({ path: i.path, message: i.code })));
  }

  async createIncident(ctx: RequestContext, projectId: string, b: IncidentBody): Promise<{ id: string; number: string }> {
    const a = await this.access(ctx, projectId);
    if (!a.create) throw denied('Reporting an incident needs the right to report safety records');
    this.check(b);
    return a.db.transaction().execute(async (trx) => {
      const id = uuidv7();
      const number = await this.numbering.next(trx, {
        documentType: 'hse.incident', scope: { ...a.scope, operationalUnitId: null }, date: b.occurredOn, vars: { PRJ: a.p.code }, owner: { module: 'hse-quality', type: 'incident', id },
        fallback: { scope: { type: 'project', id: a.scope.projectId }, pattern: '{PRJ}-INC-{SEQ:3}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
      });
      await trx.insertInto('hse_incidents').values({
        id: toBin(id), project_id: toBin(projectId), legal_entity_id: a.scope.legalEntityId && toBin(a.scope.legalEntityId), org_unit_id: a.scope.orgUnitId && toBin(a.scope.orgUnitId),
        number, ...this.values(b), status: 'reported', reported_by: toBin(a.me), created_by: toBin(a.me), updated_by: toBin(a.me),
      }).execute();
      await this.documents.sync(trx, ctx, { module: 'hse-quality', type: 'incident', id }, 'photo', b.photos);
      await this.audit.record(trx, ctx, { action: 'hse.incident.reported', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId, changes: { number, kind: b.kind, potential: b.potential, injuryClass: b.injuryClass ?? null } });
      await this.alert(trx, a.scope, a.me, `${number} — ${b.title}`, [a.p.code, b.occurredOn].join(' · '), `/hse/inc/${id}`);
      return { id, number };
    });
  }

  async updateIncident(ctx: RequestContext, id: string, b: IncidentBody): Promise<{ version: number }> {
    const { r, a } = await this.incidentRow(ctx, id);
    if (!(a.manage || (fromBin(r.reported_by) === a.me && r.status === 'reported'))) throw denied('The reporter changes the incident until it is under investigation; then the safety officers');
    if (r.status === 'closed' || r.status === 'void') throw state('A closed or void incident does not change');
    if (b.expectedVersion !== undefined && b.expectedVersion !== Number(r.version)) throw new ProblemException(409, 'version-conflict', 'Changed by someone else');
    this.check(b);
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_incidents').set((eb) => ({ ...this.values(b), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.documents.sync(trx, ctx, { module: 'hse-quality', type: 'incident', id }, 'photo', b.photos);
      await this.audit.record(trx, ctx, { action: 'hse.incident.changed', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: fromBin(r.project_id), changes: { kind: b.kind, potential: b.potential, injuryClass: b.injuryClass ?? null, permanent: !!b.permanent, daysAway: b.daysAway ?? 0 } });
    });
    return { version: Number(r.version) + 1 };
  }

  async investigate(ctx: RequestContext, id: string, b: InvestigationBody): Promise<{ version: number }> {
    const { r, a } = await this.incidentRow(ctx, id);
    if (!a.manage) throw denied('The safety officers investigate');
    if (r.status === 'closed' || r.status === 'void') throw state('A closed or void incident does not change');
    if (b.expectedVersion !== Number(r.version)) throw new ProblemException(409, 'version-conflict', 'Changed by someone else');
    const inv: Investigation = { method: b.method, whys: b.whys.filter(Boolean), rootCauses: b.rootCauses, findings: b.findings ?? null, team: b.team, by: a.me, at: new Date().toISOString() };
    await a.db.updateTable('hse_incidents').set((eb) => ({ investigation: JSON.stringify(inv), status: 'investigating', updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
    await this.audit.record(a.db, ctx, { action: 'hse.incident.investigated', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: fromBin(r.project_id), changes: { method: b.method, rootCauses: b.rootCauses } });
    return { version: Number(r.version) + 1 };
  }

  /* closed only with its investigation (when one is needed) and no action left open or done-but-not-verified (ISO 45001 10.2) */
  async closeIncident(ctx: RequestContext, id: string): Promise<void> {
    const { r, a } = await this.incidentRow(ctx, id);
    if (!a.manage) throw denied('The safety officers close an incident');
    if (r.status === 'closed' || r.status === 'void') throw state('Already closed or void');
    const inv = r.investigation ? json<Investigation>(r.investigation) : null;
    if (needsInvestigation({ kind: r.kind, potential: r.potential, injuryClass: r.injury_class, permanent: Boolean(r.permanent) }) && !(inv && inv.rootCauses.length)) throw new ProblemException(409, 'investigation-needed', 'Record the investigation and its root cause first');
    const pending = await a.db.selectFrom('hse_actions').select('id').where('source_type', '=', 'incident').where('source_id', '=', r.id).where('status', 'in', ['open', 'done']).execute();
    if (pending.length) throw new ProblemException(409, 'actions-open', `${pending.length} action(s) are not verified yet`, { count: String(pending.length) });
    await a.db.updateTable('hse_incidents').set((eb) => ({ status: 'closed', closed_by: toBin(a.me), closed_at: instant(new Date()), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
    await this.audit.record(a.db, ctx, { action: 'hse.incident.closed', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: fromBin(r.project_id), changes: {} });
  }

  async voidIncident(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const { r, a } = await this.incidentRow(ctx, id);
    if (!a.manage) throw denied('The safety officers void an incident');
    if (r.status === 'void') throw state('Already void');
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_incidents').set((eb) => ({ status: 'void', void_reason: reason, updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await trx.updateTable('hse_actions').set((eb) => ({ status: 'cancelled', updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('source_type', '=', 'incident').where('source_id', '=', r.id).where('status', 'in', ['open', 'done']).execute();
      await this.numbering.void(trx, 'hse-quality', id);
      await this.audit.record(trx, ctx, { action: 'hse.incident.voided', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: fromBin(r.project_id), changes: { reason } });
    });
  }

  async incidentPhoto(ctx: RequestContext, id: string, fileId: string) {
    await this.incidentRow(ctx, id);
    return this.documents.read(ctx, fileId, { module: 'hse-quality', type: 'incident', id });
  }

  /* ---------------------------------------------------------------- actions (CAPA) */

  private actionView(x: Row) {
    return {
      id: fromBin(x.id), sourceType: x.source_type as 'incident' | 'observation', sourceId: fromBin(x.source_id), title: x.title, kind: x.kind as 'corrective' | 'preventive',
      owner: fromBin(x.owner_user_id), dueOn: day(x.due_on)!, status: x.status as 'open' | 'done' | 'verified' | 'cancelled', history: x.history ? json<Step[]>(x.history) : [],
      doneAt: iso(x.done_at), verifiedBy: x.verified_by ? fromBin(x.verified_by) : null, verifiedAt: iso(x.verified_at), overdue: x.status === 'open' && day(x.due_on)! < today(),
    };
  }
  private async actionsOf(db: Kysely<any>, type: 'incident' | 'observation', id: string) {
    return (await db.selectFrom('hse_actions').selectAll().where('source_type', '=', type).where('source_id', '=', toBin(id)).orderBy('created_at').execute()).map((x) => this.actionView(x));
  }

  async addAction(ctx: RequestContext, type: 'incident' | 'observation', sourceId: string, b: HseActionBody): Promise<{ id: string }> {
    const src = type === 'incident' ? (await this.incidentRow(ctx, sourceId)) : (await this.observationRow(ctx, sourceId));
    const { r, a } = src;
    if (!a.manage) throw denied('The safety officers assign actions');
    if (r.status === 'closed' || r.status === 'void') throw state('Reopen nothing closed: record a new observation instead');
    const member = await a.db.selectFrom('core_memberships').select('id').where('user_id', '=', toBin(b.owner)).where('status', '=', 'active').executeTakeFirst();
    if (!member) throw new ProblemException(400, 'validation', 'The owner must be an active member', {}, [{ path: 'owner', message: 'member' }]);
    const id = uuidv7();
    await a.db.transaction().execute(async (trx) => {
      await trx.insertInto('hse_actions').values({ id: toBin(id), project_id: r.project_id, source_type: type, source_id: r.id, title: b.title, kind: b.kind, owner_user_id: toBin(b.owner), due_on: b.dueOn, status: 'open', history: JSON.stringify([]), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'hse.action.assigned', objectModule: 'hse-quality', objectType: 'action', objectId: id, projectId: fromBin(r.project_id), changes: { source: `${type}:${sourceId}`, owner: b.owner, dueOn: b.dueOn } });
      if (b.owner !== a.me) await this.notifications.notify(trx, { recipientUserId: b.owner, kind: 'hse.action', title: b.title, body: [r.number, b.dueOn].join(' · '), link: `/hse/${type === 'incident' ? 'inc' : 'obs'}/${sourceId}` });
    });
    return { id };
  }

  /* done: its owner (or a safety officer); verify: a safety officer who is not its owner; reopen (not effective) and cancel: a safety officer */
  async actionStep(ctx: RequestContext, actionId: string, b: HseActionStepBody): Promise<void> {
    const x = await this.db(ctx).selectFrom('hse_actions').selectAll().where('id', '=', toBin(actionId)).executeTakeFirst();
    if (!x) throw notFound();
    const a = await this.access(ctx, fromBin(x.project_id)).catch(() => { throw notFound(); });
    const owner = fromBin(x.owner_user_id) === a.me;
    if (!owner && !a.view) throw notFound();
    const note = b.note?.trim() || null;
    const now = instant(new Date());
    let set: Record<string, unknown>;
    if (b.step === 'done') {
      if (!owner && !a.manage) throw denied('The owner of the action marks it done');
      if (x.status !== 'open') throw state('Only an open action is marked done');
      if (!note) throw new ProblemException(400, 'validation', 'Say what was done', {}, [{ path: 'note', message: 'required' }]);
      set = { status: 'done', done_at: now };
    } else if (b.step === 'verify') {
      if (!a.manage) throw denied('A safety officer verifies an action');
      /* Professional and above (and at high-risk places): someone other than the owner verifies; in Essentials a safety officer may verify his own */
      if (owner && (await this.controls(a.db, fromBin(x.project_id))).on('hse.independent-verification')) throw denied('Nobody verifies his own action');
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
      await this.audit.record(trx, ctx, { action: `hse.action.${b.step}`, objectModule: 'hse-quality', objectType: 'action', objectId: actionId, projectId: fromBin(x.project_id), changes: { note } });
      if (b.step === 'reopen' && !owner) await this.notifications.notify(trx, { recipientUserId: fromBin(x.owner_user_id), kind: 'hse.action', title: x.title, body: note ?? undefined, link: `/hse/${x.source_type === 'incident' ? 'inc' : 'obs'}/${fromBin(x.source_id)}` });
    });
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
      id: fromBin(r.id), projectId: fromBin(r.project_id), number: r.number, kind: r.kind, category: r.category, observedOn: day(r.observed_on)!, location: r.location ?? null, description: r.description,
      risk: r.risk, stopWork: Boolean(r.stop_work), assignee: r.assignee_user_id ? fromBin(r.assignee_user_id) : null, dueOn: day(r.due_on), status: r.status as 'open' | 'closed' | 'void',
      closeNote: r.close_note ?? null, closedBy: r.closed_by ? fromBin(r.closed_by) : null, closedAt: iso(r.closed_at), voidReason: r.void_reason ?? null, reportedBy: fromBin(r.reported_by),
      overdue: r.status === 'open' && !!r.due_on && day(r.due_on)! < today(),
    };
  }

  private async observationRow(ctx: RequestContext, id: string) {
    const r = await this.db(ctx).selectFrom('hse_observations').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = await this.access(ctx, fromBin(r.project_id)).catch(() => { throw notFound(); });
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
      can: { close: v.status === 'open' && (a.manage || v.assignee === a.me), manage: a.manage }, controls: await this.controls(a.db, v.projectId).then((c) => ({ profile: c.profile, ...c.map })),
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
    if (r.risk === 'high' && !b.photos.length && (await this.controls(a.db, fromBin(r.project_id))).on('hse.photo-for-high-risk-close')) throw new ProblemException(400, 'validation', 'A high risk is closed with a photo of the fix', {}, [{ path: 'photos', message: 'required' }]);
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_observations').set((eb) => ({ status: 'closed', close_note: b.note, closed_by: toBin(a.me), closed_at: instant(new Date()), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.documents.sync(trx, ctx, { module: 'hse-quality', type: 'observation', id }, 'attachment', b.photos);
      await this.audit.record(trx, ctx, { action: 'hse.observation.closed', objectModule: 'hse-quality', objectType: 'observation', objectId: id, projectId: fromBin(r.project_id), changes: { photos: b.photos.length } });
    });
  }

  async voidObservation(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const { r, a } = await this.observationRow(ctx, id);
    if (!a.manage) throw denied('The safety officers void an observation');
    if (r.status === 'void') throw state('Already void');
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_observations').set((eb) => ({ status: 'void', void_reason: reason, updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.numbering.void(trx, 'hse-quality', id);
      await this.audit.record(trx, ctx, { action: 'hse.observation.voided', objectModule: 'hse-quality', objectType: 'observation', objectId: id, projectId: fromBin(r.project_id), changes: { reason } });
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
    const incidents = (await a.db.selectFrom('hse_incidents').selectAll().where('project_id', '=', toBin(projectId)).where('occurred_on', '<=', q.to).execute()).map((r) => this.incidentView(r, a));
    const observations = (await a.db.selectFrom('hse_observations').select(['observed_on', 'kind', 'status', 'closed_at']).where('project_id', '=', toBin(projectId)).where('observed_on', '>=', q.from).where('observed_on', '<=', q.to).execute())
      .map((o) => ({ createdOn: day(o.observed_on)!, kind: o.kind, status: o.status, closedOn: day(o.closed_at) }));
    const actions = (await a.db.selectFrom('hse_actions').select(['due_on', 'status']).where('project_id', '=', toBin(projectId)).execute()).map((x) => ({ dueOn: day(x.due_on), status: x.status }));
    const inRange = reported.filter((r) => r.date >= q.from && r.date <= q.to);
    const lead = { toolbox: inRange.reduce((x, r) => x + r.toolbox, 0), toolboxPeople: inRange.reduce((x, r) => x + r.toolboxPeople, 0), inspections: inRange.reduce((x, r) => x + r.inspections, 0), trainingHours: inRange.reduce((x, r) => x + r.trainingHours, 0) };
    const stats = hseStats({ from: q.from, to: q.to, hours, incidents, observations, actions, lead, today: today() });
    return {
      from: q.from, to: q.to, site, stats, lead,
      days: [...hours.entries()].filter(([d]) => d >= q.from).sort(([x], [y]) => x.localeCompare(y)).map(([date, h]) => ({ date, hours: Math.round(h * 10) / 10 })),
      incidents: incidents.filter((i) => i.occurredOn >= q.from && i.status !== 'void').map((i) => ({ id: i.id, number: i.number, occurredOn: i.occurredOn, kind: i.kind, potential: i.potential, injuryClass: i.injuryClass, permanent: i.permanent, category: i.category, daysAway: i.daysAway, daysRestricted: i.daysRestricted, status: i.status, title: i.title })),
      observations: observations.map((o) => ({ ...o })),
    };
  }
}
