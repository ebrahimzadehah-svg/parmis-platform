/* Workflow engine service (WORKFLOW_ENGINE 3, 4, 7, 11). Stores definitions, requests, tasks and actions; decides
   nothing itself: route and state come from the pure core in @pax/domain. Every action runs in one transaction with the
   request row locked (FOR UPDATE), then: checks (state, round, stage, participant or delegate, permission on the
   subject, approval authority, never on one's own request), append-only action with a per-request hash chain, derived
   state, tasks, outbox events, deadline job. AI is never a participant (AI_ACTION_POLICY F-1): channel 'ai' actions are
   refused here, whatever the caller. */
import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Kysely, Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  deriveState, dueAt, hasApproval, mayAct, resolveRoute,
  type ActionKind, type ActionRecord, type Delegation, type DefinitionVersion, type RequestState, type ResolvedRoute, type RouteContext,
} from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { REGISTRY, type RegistryRef } from '../../../kernel/tokens';
import type { RequestTypeSpec } from '../../../kernel/module';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { OutboxService, QueueService } from '../../jobs/public-api';
import { NotificationService } from '../../notification/public-api';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const ms = (v: unknown): number => new Date(`${String(v).replace(' ', 'T')}Z`).getTime();
/* The MariaDB driver already parses JSON columns; a JSON string value (e.g. "*") then arrives as a plain string */
const json = <T>(v: unknown): T => { if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return v as T; } };
const problem = (status: number, slug: string, title: string) => new ProblemException(status, slug, title);
const FALLBACK_ROLE = 'company-admin';

export interface StartInput {
  requestType: string;
  subject: { module: string; type: string; id: string; title: string };
  context: { amount?: number | null; currency?: string | null; legalEntityId?: string | null; orgUnitId?: string | null; projectId?: string | null; operationalUnitId?: string | null; fields?: Record<string, string | number | boolean | null>;
    /* users who may not decide this request (e.g. everyone who created, edited or submitted its subject): checked at every
       decision like the requester rule (SOD), kept with the request */
    excludeDeciders?: string[] };
}

export interface ActInput { requestId: string; expectedRound: number; stage: string; action: Extract<ActionKind, 'approve' | 'review' | 'return' | 'reject' | 'override' | 'comment'>; comment?: string; reason?: string }

@Injectable()
export class WorkflowService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(REGISTRY) private readonly registry: RegistryRef,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(QueueService) private readonly queue: QueueService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
  ) {}

  private spec(key: string): RequestTypeSpec {
    const s = this.registry.requestTypes.get(key);
    if (s) return s;
    /* a family (forms.custom): forms.custom.<name> is a request type of its own, with the family's spec */
    const fam = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(key) ? [...this.registry.requestTypes.values()].find((x) => x.family && key.startsWith(`${x.key}.`) && key.length > x.key.length + 1 && key.length <= 120) : undefined;
    if (!fam) throw problem(400, 'validation', `Unknown request type ${key}`);
    return { ...fam, key, family: false };
  }

  /* ---------- definitions (2-1) ---------- */

  /* The published version for a type; the shipped template is copied in on first use */
  private async currentVersion(db: Kysely<any>, spec: RequestTypeSpec, actorId: string | null): Promise<{ id: Buffer; compiled: DefinitionVersion }> {
    const def = await db.selectFrom('wf_definitions').select(['id', 'current_version_id']).where('request_type', '=', spec.key).where('status', '=', 'active').executeTakeFirst();
    if (def?.current_version_id) {
      const v = await db.selectFrom('wf_definition_versions').select(['id', 'compiled']).where('id', '=', def.current_version_id).executeTakeFirstOrThrow();
      return { id: v.id, compiled: json<DefinitionVersion>(v.compiled) };
    }
    const id = await this.publishIn(db, spec.key, spec.template.name, spec.template.version, actorId, 'shipped', `${spec.key}@template`);
    return { id: toBin(id), compiled: spec.template.version };
  }

  private async publishIn(db: Kysely<any>, requestType: string, name: string, version: DefinitionVersion, actorId: string | null, origin: 'shipped' | 'custom', templateRef?: string): Promise<string> {
    validateDefinition(version);
    let def = await db.selectFrom('wf_definitions').select(['id']).where('request_type', '=', requestType).forUpdate().executeTakeFirst();
    if (!def) {
      const id = toBin(uuidv7());
      await db.insertInto('wf_definitions').values({ id, request_type: requestType, name, origin, template_ref: templateRef ?? null, created_by: actorId && toBin(actorId) }).execute();
      def = { id };
    }
    const last = await db.selectFrom('wf_definition_versions').select((eb) => eb.fn.max('version_no').as('v')).where('definition_id', '=', def.id).executeTakeFirst();
    const vid = uuidv7();
    await db.insertInto('wf_definition_versions').values({
      id: toBin(vid), definition_id: def.id, version_no: Number(last?.v ?? 0) + 1, status: 'published', compiled: JSON.stringify(version), published_by: actorId && toBin(actorId),
    }).execute();
    await db.updateTable('wf_definition_versions').set({ status: 'retired' }).where('definition_id', '=', def.id).where('id', '!=', toBin(vid)).where('status', '=', 'published').execute();
    await db.updateTable('wf_definitions').set({ current_version_id: toBin(vid), name, origin, updated_at: instant(new Date()) }).where('id', '=', def.id).execute();
    return vid;
  }

  /* Publishing pins nothing that is running: open requests keep their version (pinned, 2-1) */
  async publish(ctx: RequestContext, requestType: string, name: string, version: DefinitionVersion, actorId: string): Promise<string> {
    this.spec(requestType);
    const db = this.database.tenant(ctx);
    return db.transaction().execute(async (trx) => {
      const id = await this.publishIn(trx, requestType, name, version, actorId, 'custom');
      await this.audit.record(trx, ctx, { action: 'workflow.definition.published', objectModule: 'workflow', objectType: 'definition-version', objectId: id, changes: { requestType, name } });
      await this.outbox.publish(trx, ctx, { type: 'workflow.definition.published', aggregateType: 'definition-version', aggregateId: id, payload: { requestType } });
      return id;
    });
  }

  async listDefinitions(ctx: RequestContext) {
    const db = this.database.tenant(ctx);
    const rows = await db.selectFrom('wf_definitions as d').leftJoin('wf_definition_versions as v', 'v.id', 'd.current_version_id')
      .select(['d.request_type', 'd.name', 'd.origin', 'v.version_no', 'v.compiled']).execute();
    const stored = new Map(rows.map((r) => [r.request_type, r]));
    const types = [...this.registry.requestTypes.values()].filter((t) => !t.family);
    /* members of a family that a company has given a route of their own */
    for (const r of rows) if (!this.registry.requestTypes.has(r.request_type)) { try { types.push(this.spec(r.request_type)); } catch { /* a type no longer shipped */ } }
    return types.map((t) => {
      const r = stored.get(t.key);
      return { requestType: t.key, name: r?.name ?? t.template.name, origin: r?.origin ?? 'shipped', version: r ? Number(r.version_no) : 0, definition: r ? json(r.compiled) : t.template.version };
    });
  }

  /* one request type's route: the company's published version, else the shipped one (also for a family member) */
  async getDefinition(ctx: RequestContext, requestType: string) {
    const t = this.spec(requestType);
    const db = this.database.tenant(ctx);
    const r = await db.selectFrom('wf_definitions as d').leftJoin('wf_definition_versions as v', 'v.id', 'd.current_version_id')
      .select(['d.name', 'd.origin', 'v.version_no', 'v.compiled']).where('d.request_type', '=', requestType).executeTakeFirst();
    const history = r ? await db.selectFrom('wf_definition_versions as v').innerJoin('wf_definitions as d', 'd.id', 'v.definition_id')
      .select(['v.version_no', 'v.published_at', 'v.published_by', 'v.status']).where('d.request_type', '=', requestType).orderBy('v.version_no', 'desc').limit(20).execute() : [];
    return {
      requestType, name: r?.name ?? t.template.name, origin: r?.origin ?? 'shipped', version: r?.version_no ? Number(r.version_no) : 0, money: t.money,
      definition: r?.compiled ? json<DefinitionVersion>(r.compiled) : t.template.version, shipped: t.template.version,
      history: history.map((h) => ({ version: Number(h.version_no), at: h.published_at ? `${String(h.published_at).replace(' ', 'T')}Z` : null, by: h.published_by ? fromBin(h.published_by) : null, status: h.status as string })),
    };
  }

  /* ---------- resolution ---------- */

  private async resolve(db: Kysely<any>, compiled: DefinitionVersion, input: StartInput, requester: string): Promise<ResolvedRoute> {
    const scope = { legalEntityId: input.context.legalEntityId ?? null, orgUnitId: input.context.orgUnitId ?? null, projectId: input.context.projectId ?? null, operationalUnitId: input.context.operationalUnitId ?? null };
    const resolvers = new Set(compiled.stages.flatMap((s) => s.groups.map((g) => g.resolver)));
    const members = new Map<string, string[]>();
    for (const r of resolvers) {
      if (r.startsWith('role:')) members.set(r, await this.company.holdersOf(db, r.slice(5), scope));
      else if (r.startsWith('user:')) members.set(r, [r.slice(5)]);
      /* field:<key>: the active member a form field names (the replacement in a shift swap, forms 6.2) */
      else if (r.startsWith('field:')) {
        /* one id, or several separated by commas (the approvers of a site report unit, 6.3); only active members */
        const v = input.context.fields?.[r.slice(6)];
        const ids = typeof v === 'string' ? v.split(',').map((x) => x.trim()).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 50) : [];
        const active = ids.length ? await db.selectFrom('core_memberships').select('user_id').where('user_id', 'in', ids.map(toBin)).where('status', '=', 'active').execute() : [];
        const ok = new Set(active.map((m) => fromBin(m.user_id)));
        members.set(r, ids.filter((x) => ok.has(x.toLowerCase()) || ok.has(x)));
      }
      /* manager-of:<field>[?<resolver>]: the line manager of the member the form is for (the field's member, else the
         requester); without one, the resolver after "?" (ADR-056: the site supervisor role, as before) */
      else if (r.startsWith('manager-of:')) {
        const [head, alt] = r.slice(11).split('?') as [string, string | undefined];
        const v = input.context.fields?.[head];
        /* a member (user id) or a person without an account (emp:…, ADR-057) */
        const subject = typeof v === 'string' && /^([a-z]+:)?[0-9a-f-]{36}$/i.test(v) ? v : requester;
        const mgr = subject ? await this.company.managerOfUser(db, subject) : null;
        members.set(r, mgr ? [mgr] : alt?.startsWith('role:') ? await this.company.holdersOf(db, alt.slice(5), scope) : []);
      }
      else members.set(r, []);
    }
    const fallback = await this.company.holdersOf(db, FALLBACK_ROLE, scope);
    const ctx: RouteContext = {
      amount: input.context.amount ?? null, currency: input.context.currency ?? null, project_id: scope.projectId, operational_unit_id: scope.operationalUnitId, org_unit_id: scope.orgUnitId, legal_entity_id: scope.legalEntityId,
      ...Object.fromEntries(Object.entries(input.context.fields ?? {}).map(([k, v]) => [`field.${k}`, v])),
    };
    return resolveRoute(compiled, ctx, requester, (r) => members.get(r) ?? [], fallback);
  }

  async previewRoute(ctx: RequestContext, input: StartInput): Promise<ResolvedRoute> {
    const db = this.database.tenant(ctx);
    const v = await this.currentVersion(db, this.spec(input.requestType), null);
    return this.resolve(db, v.compiled, input, ctx.actor.kind === 'user' ? ctx.actor.userId : '');
  }

  /* ---------- start (4-3): inside the owning module's transaction ---------- */

  async startRequest(trx: Kysely<any>, ctx: RequestContext, input: StartInput): Promise<{ requestId: string; round: number; state: RequestState }> {
    if (ctx.actor.kind !== 'user') throw problem(403, 'permission-denied', 'Requests are submitted by a person');
    if (ctx.actor.channel === 'ai') throw problem(403, 'ai-not-allowed', 'Submitting through the assistant needs the person\'s own confirmation');
    const requester = ctx.actor.userId;
    const spec = this.spec(input.requestType);
    const guard = `${input.subject.module}:${input.subject.type}:${input.subject.id}`;
    const last = await trx.selectFrom('wf_requests').select(['id', 'round', 'status']).where('subject_module', '=', input.subject.module)
      .where('subject_type', '=', input.subject.type).where('subject_id', '=', toBin(input.subject.id)).orderBy('round', 'desc').forUpdate().executeTakeFirst();
    if (last && !['returned', 'withdrawn'].includes(last.status)) {
      throw problem(409, last.status === 'approved' ? 'already-approved' : 'request-open', last.status === 'approved' ? 'This document is already approved' : 'This document is already in approval');
    }
    const v = await this.currentVersion(trx, spec, requester);
    const route = await this.resolve(trx, v.compiled, input, requester);
    if (route.error) throw problem(409, route.error, route.error === 'no-approver' ? `No approver other than the requester for stage ${route.errorStage}` : 'Every stage was skipped by its conditions; check the definition');
    const id = uuidv7(); const round = (last ? Number(last.round) : 0) + 1; const now = new Date();
    try {
      await trx.insertInto('wf_requests').values({
        id: toBin(id), request_type: spec.key, subject_module: input.subject.module, subject_type: input.subject.type, subject_id: toBin(input.subject.id),
        subject_title: input.subject.title.slice(0, 300), requester_id: toBin(requester), definition_version_id: v.id, round, previous_request_id: last?.id ?? null,
        status: 'in_progress', route: JSON.stringify(route), context: JSON.stringify(input.context), amount: input.context.amount ?? null, currency: input.context.currency ?? null,
        legal_entity_id: input.context.legalEntityId ? toBin(input.context.legalEntityId) : null, org_unit_id: input.context.orgUnitId ? toBin(input.context.orgUnitId) : null,
        project_id: input.context.projectId ? toBin(input.context.projectId) : null, operational_unit_id: input.context.operationalUnitId ? toBin(input.context.operationalUnitId) : null, open_guard: guard, origin_channel: ctx.actor.channel, submitted_at: instant(now),
      }).execute();
    } catch (e) {
      if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw problem(409, 'request-open', 'This document is already in approval');
      throw e;
    }
    await this.appendAction(trx, ctx, id, round, null, 'submit', requester, { definitionVersionId: v.id });
    const state = await this.refresh(trx, ctx, id);
    await this.outbox.publish(trx, ctx, { type: 'workflow.request.submitted', aggregateType: 'request', aggregateId: id, payload: { requestType: spec.key, subject: input.subject, requester, round } });
    return { requestId: id, round, state };
  }

  /* ---------- general approval request (workflow.general): the subject is the request itself ---------- */

  async submitGeneral(ctx: RequestContext, input: { title: string; description?: string; projectId?: string | null }): Promise<{ requestId: string }> {
    if (ctx.actor.kind !== 'user') throw problem(403, 'permission-denied', 'Requests are submitted by a person');
    /* The project, when given, must be visible to the requester; the submit permission is checked on its scope */
    let scope: { legalEntityId: string | null; orgUnitId: string | null; projectId: string | null } = { legalEntityId: null, orgUnitId: null, projectId: null };
    if (input.projectId) {
      const p = await this.company.getProject(ctx, input.projectId);
      scope = { legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId, projectId: p.id };
    }
    /* A member whose permission is limited to projects must name one: say so instead of a bare 404 */
    if (!input.projectId) {
      const d = await this.authz.check(ctx, 'workflow.general.submit', scope);
      if (!d.allowed && d.reason === 'out-of-scope') throw problem(400, 'project-required', 'Choose the project this request is about');
    }
    await this.authz.assert(ctx, 'workflow.general.submit', scope);
    const db = this.database.tenant(ctx);
    return db.transaction().execute(async (trx) => {
      const r = await this.startRequest(trx, ctx, {
        requestType: 'workflow.general', subject: { module: 'workflow', type: 'general', id: uuidv7(), title: input.title },
        context: { ...scope, fields: { description: input.description?.slice(0, 4000) ?? null } },
      });
      return { requestId: r.requestId };
    });
  }

  /* Requests the user submitted (newest first), for "My requests" */
  async mine(ctx: RequestContext, userId: string) {
    const rows = await this.database.tenant(ctx).selectFrom('wf_requests')
      .select(['id', 'request_type', 'subject_title', 'status', 'round', 'current_stage', 'current_due', 'submitted_at'])
      .where('requester_id', '=', toBin(userId)).orderBy('submitted_at', 'desc').limit(200).execute();
    return rows.map((r) => ({ id: fromBin(r.id), requestType: r.request_type, title: r.subject_title, status: r.status, round: Number(r.round), currentStage: r.current_stage, due: r.current_due, submittedAt: r.submitted_at }));
  }

  /* ---------- acting (3-2) ---------- */

  async act(ctx: RequestContext, input: ActInput): Promise<RequestState> {
    if (ctx.actor.kind !== 'user') throw problem(403, 'permission-denied', 'Only people act on requests');
    if (ctx.actor.channel === 'ai') throw problem(403, 'ai-not-allowed', 'Decisions are never taken through the assistant (AI_ACTION_POLICY F-1)');
    const actor = ctx.actor.userId;
    const db = this.database.tenant(ctx);
    return db.transaction().execute(async (trx) => {
      const r = await this.lock(trx, input.requestId);
      const spec = this.spec(r.request_type);
      const route = json<ResolvedRoute>(r.route);
      const requester = fromBin(r.requester_id);
      if (r.status !== 'in_progress') throw problem(409, 'invalid-state', `The request is ${r.status}`);
      if (Number(r.round) !== input.expectedRound) throw problem(409, 'stale-round', 'The request changed; reload');
      if (input.action !== 'comment' && r.current_stage !== input.stage) throw problem(409, 'stale-stage', 'This stage is not the current one; reload');
      const stage = route.stages.find((s) => s.key === input.stage);
      if (!stage) throw problem(404, 'not-found', 'Not found');
      const record = { legalEntityId: r.legal_entity_id ? fromBin(r.legal_entity_id) : null, orgUnitId: r.org_unit_id ? fromBin(r.org_unit_id) : null, projectId: r.project_id ? fromBin(r.project_id) : null, operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null };
      const delegations = await this.delegationsFor(trx);
      const now = Date.now();

      let onBehalfOf: string | null = null; let delegationId: string | null = null; let authority: { id: string; version: number } | null = null;
      if (input.action === 'override') {
        if (actor === requester) throw problem(403, 'sod-violation', 'Never on one\'s own request (SOD-07)');
        await this.authz.assert(ctx, 'workflow.request.override', record);
        if (!input.reason?.trim()) throw problem(400, 'validation', 'A reason is required');
      } else if (input.action === 'comment') {
        const participant = actor === requester || route.stages.some((s) => s.groups.some((g) => g.members.includes(actor)));
        if (!participant) await this.authz.assert(ctx, 'workflow.request.view', record);
      } else {
        if (actor === requester) throw problem(403, 'sod-violation', 'No one approves their own request (SOD-01)');
        if ((json<{ excludeDeciders?: string[] }>(r.context).excludeDeciders ?? []).includes(actor)) throw problem(403, 'sod-violation', 'You took part in what is decided here, so someone else decides (SOD-01)');
        const m = stage.groups.map((g) => mayAct(actor, g, requester, r.request_type, delegations, now)).find(Boolean);
        if (!m) throw problem(403, 'not-a-participant', 'You are not a participant of this stage');
        onBehalfOf = m.onBehalfOf;
        /* nor on behalf of someone excluded (a delegate acts on the principal's standing) */
        if (onBehalfOf && (json<{ excludeDeciders?: string[] }>(r.context).excludeDeciders ?? []).includes(onBehalfOf)) throw problem(403, 'sod-violation', 'The person you act for took part in what is decided here (SOD-01)');
        if (onBehalfOf) delegationId = delegations.find((d) => d.principal === onBehalfOf && d.delegate === actor && d.from <= now && now < d.to)?.id ?? null;
        /* permission on the subject: the principal's when acting as a delegate (2-6). ADR-056: a line manager decides on
           the personal request of the person who reports to them by that relation, checked again now (DEF-036), not by
           a forms role in the company's scope */
        const asManager = !onBehalfOf && await this.isLineManagerNow(trx, stage, r, actor, requester);
        /* internal audit L-02: a delegate acts on the principal's right, checked now: the principal's membership must be
           active and hold the permission on this record; a suspended principal, or one whose role was revoked, delegates
           nothing */
        if (onBehalfOf) {
          const pm = await trx.selectFrom('core_memberships').select(['id', 'status']).where('user_id', '=', toBin(onBehalfOf)).executeTakeFirst();
          const d = pm && pm.status === 'active' ? await this.authz.explainFor(ctx, fromBin(pm.id), spec.approvePermission, record) : null;
          if (!d?.allowed) throw problem(403, 'delegation-not-valid', 'The person you act for no longer holds this approval right');
        } else if (!asManager) await this.authz.assert(ctx, spec.approvePermission, record);
        if ((input.action === 'return' || input.action === 'reject') && !input.reason?.trim()) throw problem(400, 'validation', 'A reason is required');
        if (input.action === 'approve' && stage.requiresAuthority && r.amount !== null) {
          authority = await this.authorityFor(trx, onBehalfOf ?? actor, r.request_type, Number(r.amount), r.currency ?? '', record);
          if (!authority) throw problem(403, 'insufficient-authority', 'The amount is above your approval authority');
        }
      }
      const kind: ActionKind = input.action;
      await this.appendAction(trx, ctx, input.requestId, Number(r.round), input.stage, kind, actor, {
        onBehalfOf, delegationId, comment: input.comment, reason: input.reason, authority, definitionVersionId: r.definition_version_id,
        decisionKey: kind === 'comment' ? null : `${r.round}:${input.stage}:${actor}:${kind}`,
      });
      return this.refresh(trx, ctx, input.requestId);
    });
  }

  /* Only the requester, only before the first approval, in the server (2-4) */
  async withdraw(ctx: RequestContext, requestId: string, reason?: string): Promise<RequestState> {
    if (ctx.actor.kind !== 'user') throw problem(403, 'permission-denied', 'Only people act on requests');
    const actor = ctx.actor.userId;
    return this.database.tenant(ctx).transaction().execute(async (trx) => {
      const r = await this.lock(trx, requestId);
      if (fromBin(r.requester_id) !== actor) throw problem(404, 'not-found', 'Not found');
      if (r.status !== 'in_progress') throw problem(409, 'invalid-state', `The request is ${r.status}`);
      if (hasApproval(await this.actions(trx, requestId, Number(r.round)))) throw problem(409, 'already-approved-step', 'A stage was already approved; ask an approver to return it');
      await this.appendAction(trx, ctx, requestId, Number(r.round), null, 'withdraw', actor, { reason, definitionVersionId: r.definition_version_id });
      return this.refresh(trx, ctx, requestId);
    });
  }

  /* The owning module cancels when its document is voided (4-3) */
  async cancelRequest(trx: Kysely<any>, ctx: RequestContext, requestId: string, reason: string): Promise<void> {
    const r = await this.lock(trx, requestId);
    if (r.status !== 'in_progress') return;
    const actor = ctx.actor.kind === 'user' ? ctx.actor.userId : fromBin(r.requester_id);
    await this.appendAction(trx, ctx, requestId, Number(r.round), null, 'cancel', actor, { reason, definitionVersionId: r.definition_version_id });
    await this.refresh(trx, ctx, requestId);
  }

  /* ---------- state, tasks, events ---------- */

  /* the actor is named in a line-manager group of this stage and is, now, the line manager of the person it is for */
  private async isLineManagerNow(db: Kysely<any>, stage: ResolvedRoute['stages'][number], r: Record<string, any>, actor: string, requester: string): Promise<boolean> {
    const g = stage.groups.find((x) => x.resolver.startsWith('manager-of:') && !x.fallback && x.members.includes(actor));
    if (!g) return false;
    const field = g.resolver.slice(11).split('?')[0]!;
    const v = json<{ fields?: Record<string, unknown> }>(r.context)?.fields?.[field];
    const subject = typeof v === 'string' && /^([a-z]+:)?[0-9a-f-]{36}$/i.test(v) ? v : requester;
    return (await this.company.managerOfUser(db, subject)) === actor;
  }

  private async lock(trx: Kysely<any>, requestId: string) {
    const r = await trx.selectFrom('wf_requests').selectAll().where('id', '=', toBin(requestId)).forUpdate().executeTakeFirst();
    if (!r) throw problem(404, 'not-found', 'Not found');
    return r;
  }

  private async actions(db: Kysely<any>, requestId: string, round: number): Promise<(ActionRecord & { kind: string })[]> {
    const rows = await db.selectFrom('wf_actions').select(['id', 'stage_key', 'action', 'actor_id', 'acted_at']).where('request_id', '=', toBin(requestId)).where('round', '=', round).orderBy('seq').execute();
    return rows.filter((a) => a.action !== 'submit' && a.action !== 'cancel').map((a) => ({
      id: fromBin(a.id), stage: a.stage_key, action: a.action as ActionKind, actor: fromBin(a.actor_id), at: ms(a.acted_at), kind: a.action,
    }));
  }

  private async delegationsFor(db: Kysely<any>): Promise<(Delegation & { id: string })[]> {
    const rows = await db.selectFrom('wf_delegations').select(['id', 'principal_id', 'delegate_id', 'valid_from', 'valid_to', 'request_types', 'revoked_at'])
      .where('valid_to', '>', instant(new Date(Date.now() - 90 * 86_400_000))).execute();
    return rows.map((d) => ({
      id: fromBin(d.id), principal: fromBin(d.principal_id), delegate: fromBin(d.delegate_id), from: ms(d.valid_from), to: ms(d.valid_to),
      requestTypes: json<'*' | string[]>(d.request_types), revokedAt: d.revoked_at ? ms(d.revoked_at) : null,
    }));
  }

  /* Recomputes the state from the pinned route and the actions (4-2), stores it, syncs tasks, publishes events */
  private async refresh(trx: Kysely<any>, ctx: RequestContext, requestId: string): Promise<RequestState> {
    const r = await trx.selectFrom('wf_requests').selectAll().where('id', '=', toBin(requestId)).executeTakeFirstOrThrow();
    const route = json<ResolvedRoute>(r.route); const round = Number(r.round);
    const all = await trx.selectFrom('wf_actions').select(['action']).where('request_id', '=', toBin(requestId)).where('round', '=', round).execute();
    const cancelled = all.some((a) => a.action === 'cancel');
    const state = deriveState({
      route, requester: fromBin(r.requester_id), requestType: r.request_type, submittedAt: ms(r.submitted_at),
      actions: await this.actions(trx, requestId, round), delegations: await this.delegationsFor(trx),
      canOverride: () => true, // override actions are only stored after their permission check (act)
    });
    const status = cancelled ? 'cancelled' : state.status;
    const closed = status !== 'in_progress';
    const stage = state.status === 'in_progress' ? state.stage : null;
    const previousStage = r.current_stage as string | null;
    await trx.updateTable('wf_requests').set((eb) => ({
      status, current_stage: stage, current_since: state.status === 'in_progress' ? instant(new Date(state.since)) : null,
      current_due: state.status === 'in_progress' && state.due ? instant(new Date(state.due)) : null,
      open_guard: closed ? null : r.open_guard, closed_at: closed ? instant(new Date()) : null, version: eb('version', '+', 1),
    })).where('id', '=', toBin(requestId)).execute();

    /* Tasks: open for the current stage's members; everything else closes */
    if (stage !== previousStage || closed) {
      await trx.updateTable('wf_tasks').set({ status: 'void', closed_at: instant(new Date()) }).where('request_id', '=', toBin(requestId)).where('status', '=', 'open').execute();
    }
    if (state.status === 'in_progress' && stage !== previousStage) {
      const s = route.stages.find((x) => x.key === stage)!;
      const people = [...new Set(s.groups.flatMap((g) => g.members))];
      for (const u of people) {
        await trx.insertInto('wf_tasks').values({ id: toBin(uuidv7()), request_id: toBin(requestId), round, stage_key: stage!, assignee_id: toBin(u), kind: s.kind, status: 'open', due_at: state.due ? instant(new Date(state.due)) : null }).execute();
        await this.notifications.notify(trx, { recipientUserId: u, kind: 'workflow.task', title: r.subject_title, link: `/inbox/${requestId}` });
      }
      await this.outbox.publish(trx, ctx, { type: 'workflow.stage.activated', aggregateType: 'request', aggregateId: requestId, payload: { stage, assignees: people, due: state.due } });
      if (state.due) await this.queue.enqueue(trx, 'workflow.stage-deadline', { requestId, round, stage }, { runAt: new Date(state.due), dedupKey: `wf:${requestId}:${round}:${stage}` });
    }
    /* Notify stages that became active get read-only tasks once */
    if (closed && previousStage !== null) {
      const subject = { module: r.subject_module, type: r.subject_type, id: fromBin(r.subject_id), title: r.subject_title };
      const type = status === 'approved' || status === 'rejected' ? 'workflow.request.decided' : `workflow.request.${status}`;
      await this.outbox.publish(trx, ctx, { type, aggregateType: 'request', aggregateId: requestId, payload: { requestType: r.request_type, subject, round, outcome: status } });
      await this.notifications.notify(trx, { recipientUserId: fromBin(r.requester_id), kind: 'workflow.decided', title: r.subject_title, body: status, link: `/requests/${requestId}` });
      if (status === 'approved') {
        for (const s of route.stages.filter((x) => x.kind === 'notify' && x.notifyActive)) {
          for (const u of new Set(s.groups.flatMap((g) => g.members))) await this.notifications.notify(trx, { recipientUserId: u, kind: 'workflow.notify', title: r.subject_title, link: `/requests/${requestId}` });
        }
      }
    }
    return state;
  }

  private async appendAction(trx: Kysely<any>, ctx: RequestContext, requestId: string, round: number, stage: string | null, action: ActionKind | 'submit' | 'cancel', actor: string,
    o: { onBehalfOf?: string | null; delegationId?: string | null; comment?: string; reason?: string; authority?: { id: string; version: number } | null; definitionVersionId: Buffer; decisionKey?: string | null }) {
    const prev = await trx.selectFrom('wf_actions').select(['seq', 'hash']).where('request_id', '=', toBin(requestId)).orderBy('seq', 'desc').executeTakeFirst();
    const seq = Number(prev?.seq ?? 0) + 1; const at = instant(new Date()); const id = uuidv7();
    const hash = createHash('sha256').update(prev?.hash ?? Buffer.alloc(0)).update([id, seq, round, stage ?? '', action, actor, o.onBehalfOf ?? '', o.comment ?? '', o.reason ?? '', at].join('\u001f')).digest();
    try {
      await trx.insertInto('wf_actions').values({
        id: toBin(id), request_id: toBin(requestId), round, stage_key: stage, action, actor_id: toBin(actor), on_behalf_of: o.onBehalfOf ? toBin(o.onBehalfOf) : null,
        delegation_id: o.delegationId ? toBin(o.delegationId) : null, comment: o.comment?.slice(0, 2000) ?? null, reason: o.reason?.slice(0, 1000) ?? null,
        authority_rule_id: o.authority ? toBin(o.authority.id) : null, authority_rule_version: o.authority?.version ?? null, definition_version_id: o.definitionVersionId,
        channel: ctx.actor.channel, acted_at: at, decision_key: o.decisionKey ?? null, seq, prev_hash: prev?.hash ?? null, hash,
      }).execute();
    } catch (e) {
      if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw problem(409, 'already-decided', 'You already took this decision');
      throw e;
    }
    if (action !== 'comment') {
      await this.audit.record(trx, ctx, { action: `workflow.request.${action}`, objectModule: 'workflow', objectType: 'request', objectId: requestId, changes: { stage, round, onBehalfOf: o.onBehalfOf ?? null, reason: o.reason ?? null } });
    }
  }

  /* ---------- approval authority (3) ---------- */

  /* The person's effective authority = the highest live rule for this category whose scope covers the request.
     Rules are matched for the person (user) and for the roles they hold over that scope. */
  private async authorityFor(db: Kysely<any>, userId: string, category: string, amount: number, currency: string, record: { legalEntityId: string | null; orgUnitId: string | null; projectId: string | null; operationalUnitId?: string | null }) {
    const now = instant(new Date());
    const rules = await db.selectFrom('wf_authority_rules').select(['id', 'subject_kind', 'subject_ref', 'scope_type', 'scope_id', 'currency', 'max_amount', 'rule_version'])
      .where('category', '=', category).where('effective_from', '<=', now).where((eb) => eb.or([eb('effective_to', 'is', null), eb('effective_to', '>', now)])).execute();
    let best: { id: string; version: number; max: number } | null = null;
    for (const rule of rules) {
      if (rule.currency !== currency) continue; // conversion with the stored rate arrives with fx
      const scopeOk = rule.scope_type === 'company' || (rule.scope_id && [record.legalEntityId, record.orgUnitId, record.projectId, record.operationalUnitId].includes(fromBin(rule.scope_id)));
      if (!scopeOk) continue;
      const holder = rule.subject_kind === 'user' ? rule.subject_ref === userId : (await this.company.holdersOf(db, rule.subject_ref, record)).includes(userId);
      if (!holder) continue;
      const max = Number(rule.max_amount);
      if (max >= amount && (!best || max > best.max)) best = { id: fromBin(rule.id), version: Number(rule.rule_version), max };
    }
    return best;
  }

  async checkAuthority(ctx: RequestContext, userId: string, category: string, amount: number, currency: string, record: { legalEntityId: string | null; orgUnitId: string | null; projectId: string | null }) {
    return this.authorityFor(this.database.tenant(ctx), userId, category, amount, currency, record);
  }

  async addAuthorityRule(ctx: RequestContext, rule: { subjectKind: 'role' | 'user'; subjectRef: string; category: string; scope: { type: 'company' | 'legal-entity' | 'org-unit' | 'project'; id: string | null }; currency: string; maxAmount: number }, actorId: string): Promise<string> {
    const id = uuidv7(); const db = this.database.tenant(ctx);
    await db.transaction().execute(async (trx) => {
      await trx.insertInto('wf_authority_rules').values({
        id: toBin(id), subject_kind: rule.subjectKind, subject_ref: rule.subjectRef, category: rule.category, scope_type: rule.scope.type, scope_id: rule.scope.id ? toBin(rule.scope.id) : null,
        currency: rule.currency, max_amount: String(rule.maxAmount), effective_from: instant(new Date()), created_by: toBin(actorId),
      }).execute();
      await this.audit.record(trx, ctx, { action: 'workflow.authority-rule.created', objectModule: 'workflow', objectType: 'authority-rule', objectId: id, changes: rule });
      await this.outbox.publish(trx, ctx, { type: 'workflow.authority-rule.changed', aggregateType: 'authority-rule', aggregateId: id, payload: { category: rule.category } });
    });
    return id;
  }

  /* A changed rule never touches past actions: new rows only, old rows end (scenario 10) */
  async endAuthorityRule(ctx: RequestContext, ruleId: string): Promise<void> {
    const db = this.database.tenant(ctx);
    const r = await db.updateTable('wf_authority_rules').set({ effective_to: instant(new Date()) }).where('id', '=', toBin(ruleId)).where('effective_to', 'is', null).executeTakeFirst();
    if (Number(r.numUpdatedRows) !== 1) throw problem(404, 'not-found', 'Not found');
    await this.audit.record(db, ctx, { action: 'workflow.authority-rule.ended', objectModule: 'workflow', objectType: 'authority-rule', objectId: ruleId });
  }

  /* ---------- delegation (2-6) ---------- */

  async delegate(ctx: RequestContext, principal: string, delegate: string, from: Date, to: Date, requestTypes: '*' | string[], note: string | undefined, actorId: string): Promise<string> {
    if (principal === delegate) throw problem(400, 'validation', 'Choose someone else');
    if (to <= from) throw problem(400, 'validation', 'The end must be after the start');
    const db = this.database.tenant(ctx);
    const active = await db.selectFrom('core_memberships').select('id').where('user_id', '=', toBin(delegate)).where('status', '=', 'active').where('member_type', '=', 'employee').executeTakeFirst();
    if (!active) throw problem(400, 'validation', 'A delegate is an active internal member');
    if (principal !== actorId) await this.authz.assert(ctx, 'workflow.delegation.manage');
    const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      await trx.insertInto('wf_delegations').values({ id: toBin(id), principal_id: toBin(principal), delegate_id: toBin(delegate), valid_from: instant(from), valid_to: instant(to), request_types: JSON.stringify(requestTypes), note: note ?? null, created_by: toBin(actorId) }).execute();
      await this.audit.record(trx, ctx, { action: 'workflow.delegation.created', objectModule: 'workflow', objectType: 'delegation', objectId: id, changes: { principal, delegate, from: from.toISOString(), to: to.toISOString(), requestTypes } });
    });
    return id;
  }

  async revokeDelegation(ctx: RequestContext, delegationId: string, actorId: string): Promise<void> {
    const db = this.database.tenant(ctx);
    const d = await db.selectFrom('wf_delegations').select(['principal_id']).where('id', '=', toBin(delegationId)).where('revoked_at', 'is', null).executeTakeFirst();
    if (!d) throw problem(404, 'not-found', 'Not found');
    if (fromBin(d.principal_id) !== actorId) await this.authz.assert(ctx, 'workflow.delegation.manage');
    await db.updateTable('wf_delegations').set({ revoked_at: instant(new Date()), revoked_by: toBin(actorId) }).where('id', '=', toBin(delegationId)).execute();
    await this.audit.record(db, ctx, { action: 'workflow.delegation.revoked', objectModule: 'workflow', objectType: 'delegation', objectId: delegationId });
  }

  /* ---------- reading ---------- */

  /* Inbox: open tasks of the person, and of the people who delegated to them now */
  async inbox(ctx: RequestContext, userId: string) {
    const db = this.database.tenant(ctx); const now = Date.now();
    const principals = (await this.delegationsFor(db)).filter((d) => d.delegate === userId && d.from <= now && now < d.to && (!d.revokedAt || d.revokedAt > now)).map((d) => d.principal);
    const rows = await db.selectFrom('wf_tasks as t').innerJoin('wf_requests as r', 'r.id', 't.request_id')
      .select(['t.request_id', 't.stage_key', 't.kind', 't.due_at', 't.assignee_id', 'r.subject_title', 'r.request_type', 'r.round', 'r.requester_id'])
      .where('t.status', '=', 'open').where('t.assignee_id', 'in', [userId, ...principals].map(toBin)).orderBy('t.due_at').limit(200).execute();
    const seen = new Set<string>();
    return rows.filter((t) => { const k = `${fromBin(t.request_id)}:${t.stage_key}`; if (seen.has(k) || fromBin(t.requester_id) === userId) return false; seen.add(k); return true; }).map((t) => ({
      requestId: fromBin(t.request_id), stage: t.stage_key, kind: t.kind, due: t.due_at, title: t.subject_title, requestType: t.request_type, round: Number(t.round),
      onBehalfOf: fromBin(t.assignee_id) === userId ? null : fromBin(t.assignee_id),
    }));
  }

  /* The requester, current and past participants, or workflow.request.view on the subject's scope; otherwise 404 */
  async get(ctx: RequestContext, requestId: string, userId: string) {
    const db = this.database.tenant(ctx);
    const r = await db.selectFrom('wf_requests').selectAll().where('id', '=', toBin(requestId)).executeTakeFirst();
    if (!r) throw problem(404, 'not-found', 'Not found');
    const route = json<ResolvedRoute>(r.route);
    const involved = fromBin(r.requester_id) === userId || route.stages.some((s) => s.groups.some((g) => g.members.includes(userId)));
    if (!involved) {
      const d = await this.authz.check(ctx, 'workflow.request.view', { legalEntityId: r.legal_entity_id ? fromBin(r.legal_entity_id) : null, orgUnitId: r.org_unit_id ? fromBin(r.org_unit_id) : null, projectId: r.project_id ? fromBin(r.project_id) : null, operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null });
      if (!d.allowed) throw problem(404, 'not-found', 'Not found');
    }
    return this.describe(db, r);
  }

  /* For the module that owns the subject, after its own access check: the same view without the participant rule */
  async trail(db: Kysely<any>, requestId: string) {
    const r = await db.selectFrom('wf_requests').selectAll().where('id', '=', toBin(requestId)).executeTakeFirst();
    return r ? this.describe(db, r) : null;
  }

  /* Status of several requests at once (the owning module keeps its document in step without waiting for the event) */
  async statuses(db: Kysely<any>, requestIds: string[]): Promise<Map<string, { status: string; currentStage: string | null; due: string | null; closedAt: string | null }>> {
    if (!requestIds.length) return new Map();
    const rows = await db.selectFrom('wf_requests').select(['id', 'status', 'current_stage', 'current_due', 'closed_at']).where('id', 'in', requestIds.map(toBin)).execute();
    return new Map(rows.map((r) => [fromBin(r.id), { status: r.status as string, currentStage: r.current_stage as string | null, due: r.current_due as string | null, closedAt: r.closed_at as string | null }]));
  }

  /* The reason of the last return of a request (shown on the returned document) */
  async lastReturn(db: Kysely<any>, requestId: string): Promise<{ reason: string | null; actor: string } | null> {
    const a = await db.selectFrom('wf_actions').select(['reason', 'actor_id']).where('request_id', '=', toBin(requestId)).where('action', '=', 'return').orderBy('seq', 'desc').executeTakeFirst();
    return a ? { reason: a.reason as string | null, actor: fromBin(a.actor_id) } : null;
  }

  /* Whether the person is or was asked to act on the request (an approver may read the document it is about) */
  async isParticipant(db: Kysely<any>, requestIds: string[], userId: string): Promise<boolean> {
    if (!requestIds.length) return false;
    const rows = await db.selectFrom('wf_requests').select(['route']).where('id', 'in', requestIds.map(toBin)).execute();
    return rows.some((r) => json<ResolvedRoute>(r.route).stages.some((s) => s.groups.some((g) => g.members.includes(userId))));
  }

  private async describe(db: Kysely<any>, r: Record<string, any>) {
    const route = json<ResolvedRoute>(r.route);
    const history = await db.selectFrom('wf_actions').select(['seq', 'round', 'stage_key', 'action', 'actor_id', 'on_behalf_of', 'comment', 'reason', 'acted_at']).where('request_id', '=', r.id).orderBy('seq').execute();
    return {
      id: fromBin(r.id), requestType: r.request_type as string, title: r.subject_title as string, status: r.status as string, round: Number(r.round), currentStage: r.current_stage as string | null, due: r.current_due as string | null,
      requester: fromBin(r.requester_id), submittedAt: r.submitted_at as string,
      subject: { module: r.subject_module as string, type: r.subject_type as string, id: fromBin(r.subject_id) },
      description: r.request_type === 'workflow.general' ? (json<StartInput['context']>(r.context).fields?.description ?? null) : null,
      route: route.stages.map((s) => ({ key: s.key, name: s.name, kind: s.kind, skipped: s.skipped, groups: s.groups.map((g) => ({ label: g.label, members: g.members, fallback: g.fallback })) })),
      history: history.map((h) => ({ seq: Number(h.seq), round: Number(h.round), stage: h.stage_key, action: h.action, actor: fromBin(h.actor_id), onBehalfOf: h.on_behalf_of ? fromBin(h.on_behalf_of) : null, comment: h.comment, reason: h.reason, at: h.acted_at })),
    };
  }

  /* The hash chain of a request's actions (WORKFLOW_ENGINE 9) */
  async verifyChain(ctx: RequestContext, requestId: string): Promise<boolean> {
    const rows = await this.database.tenant(ctx).selectFrom('wf_actions').selectAll().where('request_id', '=', toBin(requestId)).orderBy('seq').execute();
    let prev: Buffer | null = null;
    for (const a of rows) {
      const h: Buffer = createHash('sha256').update(prev ?? Buffer.alloc(0)).update([fromBin(a.id), a.seq, a.round, a.stage_key ?? '', a.action, fromBin(a.actor_id), a.on_behalf_of ? fromBin(a.on_behalf_of) : '', a.comment ?? '', a.reason ?? '', String(a.acted_at).slice(0, 23)].join('\u001f')).digest();
      if (!h.equals(a.hash) || !(prev === null ? a.prev_hash === null : prev.equals(a.prev_hash))) return false;
      prev = a.hash;
    }
    return true;
  }

  /* Notifications carry the subject as title and the kind; the web app words them in the reader's language */
  /* ---------- deadline job (2-5): reminder to the stage's people; no automatic decision ever ---------- */
  async onDeadline(ctx: RequestContext, payload: { requestId: string; round: number; stage: string }): Promise<void> {
    const db = this.database.tenant(ctx);
    await db.transaction().execute(async (trx) => {
      const r = await trx.selectFrom('wf_requests').select(['status', 'round', 'current_stage', 'route', 'subject_title']).where('id', '=', toBin(payload.requestId)).forUpdate().executeTakeFirst();
      if (!r || r.status !== 'in_progress' || Number(r.round) !== payload.round || r.current_stage !== payload.stage) return; // moved on: nothing to do
      const stage = json<ResolvedRoute>(r.route).stages.find((s) => s.key === payload.stage)!;
      const targets = new Set(stage.groups.flatMap((g) => g.members));
      if (stage.escalateTo) for (const u of await this.company.holdersOf(trx, stage.escalateTo.replace(/^role:/, ''), {})) targets.add(u);
      for (const u of targets) await this.notifications.notify(trx, { recipientUserId: u, kind: 'workflow.overdue', title: r.subject_title, link: `/inbox/${payload.requestId}` });
      await this.outbox.publish(trx, ctx, { type: 'workflow.stage.escalated', aggregateType: 'request', aggregateId: payload.requestId, payload: { stage: payload.stage, targets: [...targets] } });
    });
  }
}

/* Publishing refuses definitions the engine cannot run (2-1) */
export function validateDefinition(v: DefinitionVersion): void {
  if (!v.stages?.length) throw problem(400, 'validation', 'A definition needs at least one stage');
  const keys = new Set<string>();
  for (const s of v.stages) {
    if (!/^[a-z0-9-]{1,60}$/.test(s.key) || keys.has(s.key)) throw problem(400, 'validation', `Invalid or repeated stage key ${s.key}`);
    keys.add(s.key);
    if (!s.groups.length) throw problem(400, 'validation', `Stage ${s.key} needs at least one group`);
    /* manager-of:<field>[?role:<key>] (ADR-056): the line manager of the form's person, with the role used when there is none */
    for (const g of s.groups) if (!/^((role|user|field):[A-Za-z0-9._-]+|manager-of:[A-Za-z0-9._-]+(\?role:[A-Za-z0-9._-]+)?)$/.test(g.resolver)) throw problem(400, 'validation', `Unknown participant resolver ${g.resolver}`);
    if (typeof s.completion === 'object' && !(s.completion.min >= 1)) throw problem(400, 'validation', `Stage ${s.key}: quorum must be at least 1`);
  }
  const ths = Object.values(v.thresholds ?? {});
  if (ths.some((x) => !(Number(x) >= 0))) throw problem(400, 'validation', 'Thresholds must be numbers');
}
