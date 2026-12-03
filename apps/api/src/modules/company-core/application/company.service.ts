/* Company Core (DATA_MODEL 4; PERMISSION_MODEL 6, 8-1, 8-4; ADR-005, ADR-006): company setup from role templates,
   memberships, role assignments, legal entities, org units, the project register. All tenant data goes through the
   tenant-scoped handle; the only cross-tenant read is the membership directory (one query, user's own rows). */
import { PeopleDirectory } from './people-directory';
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { CONTRACT_SCOPE, systemContext, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { PERMISSION_CATALOGUE, type MembershipDirectory, type MembershipSink, type PermissionCatalogue } from '../../../kernel/tokens';
import { covers, type OrgModel, type RecordScope, type ScopeType } from './authz-engine';
import { AuditService } from '../../audit/public-api';
import { OutboxService } from '../../jobs/public-api';
import { activeTenantsOf, companiesSetUp } from '../infra/membership-directory';
import { applyScope, AuthzService, loadOrgModel } from './authz.service';
import { createRoleFromTemplate, ROLE_TEMPLATES } from './role-templates';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const SCOPE_RANK: Record<ScopeType, number> = { own: 0, project: 1, 'operational-unit': 2, 'org-unit': 2, 'legal-entity': 3, company: 4 };
/* stored as letters in a fixed order ('GEPC'); anything unknown is ignored */
const scopeOf = (v: unknown) => CONTRACT_SCOPE.filter((k) => String(v ?? 'GEPC').includes(k));
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const invalid = (title: string) => new ProblemException(400, 'validation', title);

export interface CompanySetup {
  name: string; legalName?: string; country: string; currency: string; locale: string; timezone: string;
}

export interface AssignmentRequest {
  membershipId: string; roleKey: string; scope: { type: ScopeType; id: string | null; includeDescendants?: boolean };
  binding?: 'fixed' | 'member-of'; validTo?: Date | null; reason: string;
}

@Injectable()
export class CompanyService implements MembershipSink, MembershipDirectory {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(PERMISSION_CATALOGUE) private readonly catalogue: PermissionCatalogue,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(PeopleDirectory) private readonly people: PeopleDirectory,
  ) {}

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private sys(tenantId: string): RequestContext { return systemContext(`company-core:${tenantId}`, 'company-core', tenantId); }

  /* ---------- setup (onboarding, Owner Console; PERMISSION_MODEL 6-1) ---------- */

  async setupCompany(tenantId: string, input: CompanySetup, adminUserId: string): Promise<{ membershipId: string; legalEntityId: string }> {
    const db = this.db(this.sys(tenantId));
    return db.transaction().execute(async (trx) => {
      const exists = await trx.selectFrom('core_company_profiles').select('id').executeTakeFirst();
      if (exists) throw new ProblemException(409, 'conflict', 'The company is already set up');
      await trx.insertInto('core_company_profiles').values({
        id: toBin(uuidv7()), name: input.name, legal_name: input.legalName ?? null, country: input.country, default_currency: input.currency,
        default_locale: input.locale, timezone: input.timezone,
        settings: JSON.stringify({ rounding: 'half-up', calendar: input.locale.startsWith('fa') ? 'persian' : 'gregorian' }),
      }).execute();
      const legalEntityId = uuidv7();
      await trx.insertInto('core_legal_entities').values({ id: toBin(legalEntityId), name: input.legalName ?? input.name, country: input.country, currency: input.currency }).execute();
      await trx.insertInto('core_org_units').values({ id: toBin(uuidv7()), legal_entity_id: toBin(legalEntityId), parent_id: null, code: 'MAIN', name: input.name }).execute();
      await trx.insertInto('core_security_policies').values({ id: toBin(uuidv7()), mfa_required_for: JSON.stringify(['company-admin']) }).execute();
      const roleIds = await this.copyTemplates(trx);
      const membershipId = uuidv7();
      await trx.insertInto('core_memberships').values({ id: toBin(membershipId), user_id: toBin(adminUserId), member_type: 'employee', status: 'active' }).execute();
      await trx.insertInto('core_role_assignments').values({
        id: toBin(uuidv7()), membership_id: toBin(membershipId), role_id: toBin(roleIds.get('company-admin')!), scope_type: 'company', scope_id: null,
        valid_from: instant(new Date()), source: 'onboarding', reason: 'company setup',
      }).execute();
      const sys = this.sys(tenantId);
      await this.audit.record(trx, sys, { action: 'company-core.company.set-up', objectModule: 'company-core', objectType: 'company', changes: { name: input.name, adminUserId } });
      await this.outbox.publish(trx, sys, { type: 'company-core.member.activated', aggregateType: 'membership', aggregateId: membershipId, payload: { userId: adminUserId, source: 'onboarding' } });
      return { membershipId, legalEntityId };
    });
  }

  /* Company roles only; templates of business modules come with the entitlement (RoleTemplateService.sync) */
  private async copyTemplates(trx: Transaction<any>): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    for (const t of ROLE_TEMPLATES) {
      if (t.module) continue;
      const perms = t.permissions(this.catalogue.all, this.catalogue.sensitive).filter((p) => this.catalogue.all.includes(p));
      ids.set(t.key, await createRoleFromTemplate(trx, t, [...new Set(perms)].sort()));
    }
    return ids;
  }

  /* Ids of the companies that are set up, for the role-template Cron (no other data) */
  async companiesSetUp(): Promise<string[]> { return companiesSetUp(this.database.unscoped()); }

  /* ---------- memberships ---------- */

  /* MembershipSink: called by identity when an invitation is accepted */
  async activate(tenantId: string, userId: string, roleKeys: readonly string[]): Promise<void> {
    const db = this.db(this.sys(tenantId));
    await db.transaction().execute(async (trx) => {
      let m = await trx.selectFrom('core_memberships').select(['id', 'member_type']).where('user_id', '=', toBin(userId)).executeTakeFirst();
      if (!m) {
        const id = toBin(uuidv7());
        await trx.insertInto('core_memberships').values({ id, user_id: toBin(userId), member_type: 'employee', status: 'active' }).execute();
        m = { id, member_type: 'employee' };
      } else {
        await trx.updateTable('core_memberships').set({ status: 'active' }).where('id', '=', m.id).execute();
      }
      /* Invitation roles land at company scope only when the role allows it; narrower roles are assigned afterwards */
      for (const key of roleKeys) {
        const role = await trx.selectFrom('core_roles').select(['id', 'max_scope']).where('key', '=', key).where('status', '=', 'active').executeTakeFirst();
        if (!role || role.max_scope !== 'company' || key === 'company-admin') continue;
        await trx.insertInto('core_role_assignments').values({
          id: toBin(uuidv7()), membership_id: m.id, role_id: role.id, scope_type: 'company', scope_id: null,
          valid_from: instant(new Date()), source: 'invitation', reason: 'accepted invitation',
        }).execute();
      }
      await AuthzService.bumpMember(trx, fromBin(m.id));
      const sys = this.sys(tenantId);
      await this.audit.record(trx, sys, { action: 'company-core.member.activated', objectModule: 'company-core', objectType: 'membership', objectId: fromBin(m.id), changes: { userId, roleKeys } });
      await this.outbox.publish(trx, sys, { type: 'company-core.member.activated', aggregateType: 'membership', aggregateId: fromBin(m.id), payload: { userId, source: 'invitation' } });
    });
  }

  /* MembershipDirectory: companies of one identity. The single cross-tenant read: the user's own membership rows. */
  async tenantsOf(userId: string): Promise<{ tenantId: string }[]> {
    return (await activeTenantsOf(this.database.unscoped(), userId)).map((tenantId) => ({ tenantId }));
  }

  /* The company's policy asks for a second factor for one of this member's roles (CONVENTIONS 5: always company-admin) */
  async requiresMfa(tenantId: string, userId: string): Promise<boolean> {
    const db = this.db(this.sys(tenantId));
    const policy = await db.selectFrom('core_security_policies').select('mfa_required_for').executeTakeFirst();
    const required = new Set<string>(['company-admin', ...(policy ? (typeof policy.mfa_required_for === 'string' ? JSON.parse(policy.mfa_required_for) : policy.mfa_required_for) as string[] : [])]);
    if (required.has('*')) return true;
    const roles = await db.selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id').innerJoin('core_memberships as m', 'm.id', 'a.membership_id')
      .select('r.key').where('m.user_id', '=', toBin(userId)).where('a.revoked_at', 'is', null).execute();
    return roles.some((r) => required.has(r.key));
  }

  async isActiveMember(tenantId: string, userId: string): Promise<boolean> {
    const m = await this.db(this.sys(tenantId)).selectFrom('core_memberships').select(['status', 'valid_to']).where('user_id', '=', toBin(userId)).executeTakeFirst();
    return !!m && m.status === 'active' && (m.valid_to === null || new Date(`${String(m.valid_to).replace(' ', 'T')}Z`) > new Date());
  }

  async listMembers(ctx: RequestContext) {
    const rows = await this.db(ctx).selectFrom('core_memberships').select(['id', 'user_id', 'member_type', 'status', 'valid_to', 'created_at', 'manager_membership_id']).orderBy('created_at').execute();
    return rows.map((r) => ({ id: fromBin(r.id), userId: fromBin(r.user_id), memberType: r.member_type, status: r.status, managerId: r.manager_membership_id ? fromBin(r.manager_membership_id) : null }));
  }

  /* ADR-056: a member's line manager: another active member of the company, never the member, never a loop. Audited. */
  async setManager(ctx: RequestContext, membershipId: string, managerId: string | null, actorUserId: string): Promise<void> {
    const db = this.db(ctx);
    await db.transaction().execute(async (trx) => {
      const m = await trx.selectFrom('core_memberships').select(['id', 'manager_membership_id']).where('id', '=', toBin(membershipId)).forUpdate().executeTakeFirst();
      if (!m) throw notFound();
      if (managerId) {
        if (managerId === membershipId) throw invalid('A member is not their own manager');
        const g = await trx.selectFrom('core_memberships').select(['id', 'status']).where('id', '=', toBin(managerId)).executeTakeFirst();
        if (!g) throw notFound();
        if (g.status !== 'active') throw invalid('The manager must be an active member');
        /* no loop: walking up from the new manager never meets the member */
        let cur: string | null = managerId;
        for (let i = 0; cur && i < 100; i++) {
          if (cur === membershipId) throw invalid('This would make a loop of managers');
          const up: { manager_membership_id: Buffer | null } | undefined = await trx.selectFrom('core_memberships').select('manager_membership_id').where('id', '=', toBin(cur)).executeTakeFirst();
          cur = up?.manager_membership_id ? fromBin(up.manager_membership_id) : null;
        }
      }
      await trx.updateTable('core_memberships').set({ manager_membership_id: managerId ? toBin(managerId) : null }).where('id', '=', toBin(membershipId)).execute();
      await this.audit.record(trx, ctx, { action: 'company-core.member.manager-set', objectModule: 'company-core', objectType: 'membership', objectId: membershipId, changes: { from: m.manager_membership_id ? fromBin(m.manager_membership_id) : null, to: managerId } });
    });
  }

  /* the user id of the active line manager of the member with this user id, or null (ADR-056); for a person without an
     account ("emp:…", ADR-057) the source that keeps them answers */
  async managerOfUser(db: Kysely<any>, userId: string): Promise<string | null> {
    if (this.people.isRef(userId)) return this.people.managerOf(db, userId);
    const r = await db.selectFrom('core_memberships as m').innerJoin('core_memberships as g', 'g.id', 'm.manager_membership_id')
      .select('g.user_id').where('m.user_id', '=', toBin(userId)).where('m.status', '=', 'active').where('g.status', '=', 'active').executeTakeFirst();
    return r ? fromBin(r.user_id) : null;
  }

  /* the user ids of the active members whose line manager is this user (ADR-056) */
  async reportsOf(db: Kysely<any>, userId: string): Promise<string[]> {
    const rows = await db.selectFrom('core_memberships as m').innerJoin('core_memberships as g', 'g.id', 'm.manager_membership_id')
      .select('m.user_id').where('g.user_id', '=', toBin(userId)).where('m.status', '=', 'active').execute();
    return rows.map((r) => fromBin(r.user_id));
  }

  /* an active employee of the company (not an external member): who may use the staff self-service (ADR-056) */
  async isActiveEmployee(ctx: RequestContext, userId: string): Promise<boolean> {
    const r = await this.db(ctx).selectFrom('core_memberships').select('id').where('user_id', '=', toBin(userId)).where('status', '=', 'active').where('member_type', '=', 'employee').executeTakeFirst();
    return !!r;
  }

  async setMemberStatus(ctx: RequestContext, membershipId: string, status: 'active' | 'suspended', actorUserId: string): Promise<void> {
    const db = this.db(ctx);
    await db.transaction().execute(async (trx) => {
      const m = await trx.selectFrom('core_memberships').select(['user_id']).where('id', '=', toBin(membershipId)).executeTakeFirst();
      if (!m) throw notFound();
      if (status === 'suspended' && fromBin(m.user_id) === actorUserId) throw invalid('You cannot suspend your own membership');
      if (status === 'suspended') await this.assertNotLastAdmin(trx, membershipId);
      await trx.updateTable('core_memberships').set({ status }).where('id', '=', toBin(membershipId)).execute();
      await AuthzService.bumpMember(trx, membershipId);
      await this.audit.record(trx, ctx, { action: `company-core.member.${status === 'active' ? 'reactivated' : 'suspended'}`, objectModule: 'company-core', objectType: 'membership', objectId: membershipId });
      await this.outbox.publish(trx, ctx, { type: 'company-core.access.changed', aggregateType: 'membership', aggregateId: membershipId, payload: { reason: `member-${status}` } });
    });
  }

  /* At least one active company administrator must remain (PERMISSION_MODEL 6-1) */
  private async assertNotLastAdmin(trx: Kysely<any>, membershipId: string, assignmentId?: string) {
    let q = trx.selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id').innerJoin('core_memberships as m', 'm.id', 'a.membership_id')
      .select(['a.id', 'a.membership_id']).where('r.key', '=', 'company-admin').where('a.revoked_at', 'is', null).where('m.status', '=', 'active');
    if (assignmentId) q = q.where('a.id', '!=', toBin(assignmentId)); else q = q.where('a.membership_id', '!=', toBin(membershipId));
    if (!(await q.executeTakeFirst())) throw new ProblemException(409, 'last-company-admin', 'At least one active company administrator must remain');
  }

  /* Workflow participants (WORKFLOW_ENGINE 2-3): active members whose live assignment of this role covers the record.
     db: the caller's tenant-scoped handle (inside the workflow transaction). */
  async holdersOf(db: Kysely<any>, roleKey: string, record: RecordScope): Promise<string[]> { return this.holders(db, roleKey, record); }
  /* everyone who works where a record is: any active role covering it (a lesson's or an alert's audience, ADR-047 5b) */
  async peopleAt(db: Kysely<any>, record: RecordScope): Promise<string[]> { return this.holders(db, null, record); }
  /* every active member of the company */
  async activeMembers(db: Kysely<any>): Promise<string[]> {
    return (await db.selectFrom('core_memberships').select('user_id').where('status', '=', 'active').execute()).map((r) => fromBin(r.user_id));
  }
  private async holders(db: Kysely<any>, roleKey: string | null, record: RecordScope): Promise<string[]> {
    const now = new Date();
    let q = db.selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id').innerJoin('core_memberships as m', 'm.id', 'a.membership_id')
      .select(['m.id as membership_id', 'm.user_id', 'm.valid_to', 'a.scope_type', 'a.scope_id', 'a.include_descendants', 'a.binding', 'a.valid_from', 'a.valid_to as a_valid_to'])
      .where('r.status', '=', 'active').where('a.revoked_at', 'is', null).where('m.status', '=', 'active');
    if (roleKey) q = q.where('r.key', '=', roleKey);
    const rows = await q.execute();
    if (!rows.length) return [];
    const [org, teams] = await Promise.all([
      loadOrgModel(db),
      db.selectFrom('core_project_members').select(['membership_id', 'project_id', 'valid_to']).execute(),
    ]);
    const at = (v: unknown) => (v ? new Date(`${String(v).replace(' ', 'T')}Z`) : null);
    const out = new Set<string>();
    for (const r of rows) {
      const from = at(r.valid_from)!; const to = at(r.a_valid_to); const mTo = at(r.valid_to);
      if (from > now || (to && to <= now) || (mTo && mTo <= now)) continue;
      const mid = fromBin(r.membership_id); const uid = fromBin(r.user_id);
      const p = { membershipId: mid, userId: uid, projectIds: teams.filter((t) => fromBin(t.membership_id) === mid && (!t.valid_to || at(t.valid_to)! > now)).map((t) => fromBin(t.project_id)) };
      const scopes = r.binding === 'member-of' && r.scope_type === 'project' ? p.projectIds.map((id) => ({ type: 'project' as const, id }))
        : [{ type: r.scope_type as ScopeType, id: r.scope_id ? fromBin(r.scope_id) : null, includeDescendants: Boolean(r.include_descendants) }];
      if (scopes.some((sc) => covers(sc, record, org, p))) out.add(uid);
    }
    return [...out];
  }

  /* ---------- roles and assignments ---------- */

  async listRoles(ctx: RequestContext) {
    const db = this.db(ctx);
    const roles = await db.selectFrom('core_roles').select(['id', 'key', 'name_i18n', 'is_locked', 'max_scope', 'assignable_to_external', 'template_key']).where('status', '=', 'active').orderBy('key').execute();
    const perms = await db.selectFrom('core_role_permissions').select(['role_id', 'permission_key']).execute();
    return roles.map((r) => ({
      id: fromBin(r.id), key: r.key, name: typeof r.name_i18n === 'string' ? JSON.parse(r.name_i18n) : r.name_i18n, locked: Boolean(r.is_locked),
      maxScope: r.max_scope, assignableToExternal: Boolean(r.assignable_to_external), templateKey: r.template_key,
      permissions: perms.filter((p) => fromBin(p.role_id) === fromBin(r.id)).map((p) => p.permission_key).sort(),
    }));
  }

  async assignRole(ctx: RequestContext, req: AssignmentRequest, actorUserId: string): Promise<string> {
    const db = this.db(ctx);
    return db.transaction().execute(async (trx) => {
      const m = await trx.selectFrom('core_memberships').select(['id', 'member_type', 'status']).where('id', '=', toBin(req.membershipId)).executeTakeFirst();
      if (!m) throw notFound();
      const role = await trx.selectFrom('core_roles').select(['id', 'max_scope', 'assignable_to_external']).where('key', '=', req.roleKey).where('status', '=', 'active').executeTakeFirst();
      if (!role) throw notFound();
      if (SCOPE_RANK[req.scope.type] > SCOPE_RANK[role.max_scope as ScopeType]) throw invalid(`Role ${req.roleKey} cannot be assigned wider than ${role.max_scope}`);
      if (m.member_type === 'external' && (!role.assignable_to_external || req.scope.type === 'company')) throw invalid('This role cannot be given to an external member at this scope (T-13)');
      if ((req.scope.type === 'company' || req.scope.type === 'own') !== (req.scope.id === null) && req.binding !== 'member-of') throw invalid('Scope id does not match the scope type');
      if (req.scope.id) await this.assertScopeTarget(trx, req.scope.type, req.scope.id);
      if (!req.reason.trim()) throw invalid('A reason is required');
      const id = uuidv7();
      await trx.insertInto('core_role_assignments').values({
        id: toBin(id), membership_id: m.id, role_id: role.id, scope_type: req.scope.type, scope_id: req.scope.id && toBin(req.scope.id),
        include_descendants: req.scope.includeDescendants ?? false, binding: req.binding ?? 'fixed',
        valid_from: instant(new Date()), valid_to: req.validTo ? instant(req.validTo) : null,
        reason: req.reason, source: 'manual', granted_by: toBin(actorUserId),
      }).execute();
      await AuthzService.bumpMember(trx, req.membershipId);
      await this.audit.record(trx, ctx, {
        action: 'company-core.role.assigned', objectModule: 'company-core', objectType: 'role-assignment', objectId: id,
        projectId: req.scope.type === 'project' ? req.scope.id : null,
        changes: { membershipId: req.membershipId, role: req.roleKey, scope: req.scope, binding: req.binding ?? 'fixed', validTo: req.validTo?.toISOString() ?? null, reason: req.reason },
      });
      await this.outbox.publish(trx, ctx, { type: 'company-core.access.changed', aggregateType: 'membership', aggregateId: req.membershipId, payload: { reason: 'role-assigned', role: req.roleKey } });
      return id;
    });
  }

  async revokeAssignment(ctx: RequestContext, assignmentId: string, actorUserId: string): Promise<void> {
    const db = this.db(ctx);
    await db.transaction().execute(async (trx) => {
      const a = await trx.selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id')
        .select(['a.membership_id', 'r.key']).where('a.id', '=', toBin(assignmentId)).where('a.revoked_at', 'is', null).executeTakeFirst();
      if (!a) throw notFound();
      if (a.key === 'company-admin') await this.assertNotLastAdmin(trx, fromBin(a.membership_id), assignmentId);
      await trx.updateTable('core_role_assignments').set({ revoked_at: instant(new Date()), revoked_by: toBin(actorUserId) }).where('id', '=', toBin(assignmentId)).execute();
      await AuthzService.bumpMember(trx, fromBin(a.membership_id));
      await this.audit.record(trx, ctx, { action: 'company-core.role.revoked', objectModule: 'company-core', objectType: 'role-assignment', objectId: assignmentId, changes: { role: a.key, membershipId: fromBin(a.membership_id) } });
      await this.outbox.publish(trx, ctx, { type: 'company-core.access.changed', aggregateType: 'membership', aggregateId: fromBin(a.membership_id), payload: { reason: 'role-revoked', role: a.key } });
    });
  }

  /* ---------- individual exceptions (PERMISSION_MODEL 4-2 steps 3 and 5; 8-4 validity) ---------- */

  async listOverrides(ctx: RequestContext, membershipId: string) {
    const db = this.db(ctx);
    if (!(await db.selectFrom('core_memberships').select('id').where('id', '=', toBin(membershipId)).executeTakeFirst())) throw notFound();
    const rows = await db.selectFrom('core_access_overrides').selectAll().where('membership_id', '=', toBin(membershipId)).orderBy('created_at', 'desc').limit(200).execute();
    const now = new Date();
    return rows.map((o) => {
      const from = new Date(`${String(o.valid_from).replace(' ', 'T')}Z`); const to = o.valid_to ? new Date(`${String(o.valid_to).replace(' ', 'T')}Z`) : null;
      return {
        id: fromBin(o.id), permissionKey: o.permission_key, effect: o.effect as 'allow' | 'deny',
        scope: { type: o.scope_type as ScopeType, id: o.scope_id ? fromBin(o.scope_id) : null, includeDescendants: Boolean(o.include_descendants) },
        validFrom: o.valid_from, validTo: o.valid_to, reason: o.reason, grantedBy: o.granted_by ? fromBin(o.granted_by) : null, createdAt: o.created_at, revokedAt: o.revoked_at,
        active: o.revoked_at === null && from <= now && (to === null || now < to),
      };
    });
  }

  async addOverride(ctx: RequestContext, membershipId: string, req: { permissionKey: string; effect: 'allow' | 'deny'; scope: { type: ScopeType; id: string | null; includeDescendants?: boolean }; validFrom: Date | null; validTo: Date | null; reason: string }, actorUserId: string): Promise<string> {
    if (!this.catalogue.all.includes(req.permissionKey)) throw invalid(`Unknown permission ${req.permissionKey}`);
    if (!req.reason.trim()) throw invalid('A reason is required');
    if ((req.scope.type === 'company' || req.scope.type === 'own') !== (req.scope.id === null)) throw invalid('Scope id does not match the scope type');
    const from = req.validFrom ?? new Date();
    if (req.validTo && req.validTo <= from) throw invalid('The end must be after the start');
    const db = this.db(ctx);
    return db.transaction().execute(async (trx) => {
      const m = await trx.selectFrom('core_memberships').select(['id', 'member_type']).where('id', '=', toBin(membershipId)).executeTakeFirst();
      if (!m) throw notFound();
      if (m.member_type === 'external' && req.effect === 'allow' && req.scope.type === 'company') throw invalid('An external member cannot be given company-wide access (T-13)');
      if (req.scope.id) await this.assertScopeTarget(trx, req.scope.type, req.scope.id);
      /* a deny on access administration must not lock the company out (6-1) */
      if (req.effect === 'deny' && req.permissionKey.startsWith('company-core.role.')) {
        const admin = await trx.selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id').select('a.id')
          .where('a.membership_id', '=', m.id).where('r.key', '=', 'company-admin').where('a.revoked_at', 'is', null).executeTakeFirst();
        if (admin) await this.assertNotLastAdmin(trx, membershipId);
      }
      const id = uuidv7();
      await trx.insertInto('core_access_overrides').values({
        id: toBin(id), membership_id: m.id, permission_key: req.permissionKey, effect: req.effect, scope_type: req.scope.type,
        scope_id: req.scope.id && toBin(req.scope.id), include_descendants: req.scope.includeDescendants ?? false,
        valid_from: instant(from), valid_to: req.validTo ? instant(req.validTo) : null, reason: req.reason, granted_by: toBin(actorUserId),
      }).execute();
      await AuthzService.bumpMember(trx, membershipId);
      await this.audit.record(trx, ctx, {
        action: 'company-core.access-override.added', objectModule: 'company-core', objectType: 'access-override', objectId: id,
        projectId: req.scope.type === 'project' ? req.scope.id : null,
        changes: { membershipId, permission: req.permissionKey, effect: req.effect, scope: req.scope, validFrom: from.toISOString(), validTo: req.validTo?.toISOString() ?? null, reason: req.reason },
      });
      await this.outbox.publish(trx, ctx, { type: 'company-core.access.changed', aggregateType: 'membership', aggregateId: membershipId, payload: { reason: 'override-added', permission: req.permissionKey, effect: req.effect } });
      return id;
    });
  }

  async revokeOverride(ctx: RequestContext, membershipId: string, overrideId: string, reason: string): Promise<void> {
    if (!reason.trim()) throw invalid('A reason is required');
    const db = this.db(ctx);
    await db.transaction().execute(async (trx) => {
      const o = await trx.selectFrom('core_access_overrides').select(['permission_key', 'effect']).where('id', '=', toBin(overrideId))
        .where('membership_id', '=', toBin(membershipId)).where('revoked_at', 'is', null).executeTakeFirst();
      if (!o) throw notFound();
      await trx.updateTable('core_access_overrides').set({ revoked_at: instant(new Date()) }).where('id', '=', toBin(overrideId)).execute();
      await AuthzService.bumpMember(trx, membershipId);
      await this.audit.record(trx, ctx, { action: 'company-core.access-override.revoked', objectModule: 'company-core', objectType: 'access-override', objectId: overrideId, changes: { membershipId, permission: o.permission_key, effect: o.effect, reason } });
      await this.outbox.publish(trx, ctx, { type: 'company-core.access.changed', aggregateType: 'membership', aggregateId: membershipId, payload: { reason: 'override-revoked', permission: o.permission_key } });
    });
  }

  permissionList() {
    return this.catalogue.all.map((key) => ({ key, module: key.split('.')[0]!, sensitive: this.catalogue.sensitive.has(key) }));
  }

  /* Names for scopes shown in the access viewer (legal entities, units, projects of this company) */
  async scopeNames(ctx: RequestContext) {
    const db = this.db(ctx);
    const [le, ou, pr] = await Promise.all([
      db.selectFrom('core_legal_entities').select(['id', 'name']).execute(),
      db.selectFrom('core_org_units').select(['id', 'name', 'code']).execute(),
      db.selectFrom('core_projects').select(['id', 'name', 'code']).execute(),
    ]);
    return {
      legalEntities: Object.fromEntries(le.map((r) => [fromBin(r.id), r.name])),
      orgUnits: Object.fromEntries(ou.map((r) => [fromBin(r.id), r.name])),
      projects: Object.fromEntries(pr.map((r) => [fromBin(r.id), r.code ? `${r.code} — ${r.name}` : r.name])),
    };
  }

  async listAssignments(ctx: RequestContext, membershipId: string) {
    /* a membership of another company (or none) answers 404, like every record outside the caller's company (ST-01) */
    if (!(await this.db(ctx).selectFrom('core_memberships').select('id').where('id', '=', toBin(membershipId)).executeTakeFirst())) throw notFound();
    const rows = await this.db(ctx).selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id')
      .select(['a.id', 'r.key', 'a.scope_type', 'a.scope_id', 'a.include_descendants', 'a.binding', 'a.valid_from', 'a.valid_to', 'a.reason'])
      .where('a.membership_id', '=', toBin(membershipId)).where('a.revoked_at', 'is', null).execute();
    return rows.map((r) => ({
      id: fromBin(r.id), roleKey: r.key, scope: { type: r.scope_type, id: r.scope_id ? fromBin(r.scope_id) : null, includeDescendants: Boolean(r.include_descendants) },
      binding: r.binding, validTo: r.valid_to, reason: r.reason,
    }));
  }

  private async assertScopeTarget(trx: Kysely<any>, type: ScopeType, id: string) {
    const table = type === 'legal-entity' ? 'core_legal_entities' : type === 'org-unit' ? 'core_org_units' : type === 'operational-unit' ? 'core_operational_units' : type === 'project' ? 'core_projects' : null;
    if (!table) throw invalid('Scope id is not expected for this scope type');
    if (!(await trx.selectFrom(table).select('id').where('id', '=', toBin(id)).executeTakeFirst())) throw notFound();
  }

  /* ---------- organisation ---------- */

  async profile(ctx: RequestContext) {
    const p = await this.db(ctx).selectFrom('core_company_profiles').select(['name', 'legal_name', 'country', 'default_currency', 'default_locale', 'timezone', 'settings', 'version']).executeTakeFirst();
    if (!p) throw notFound();
    return { name: p.name, legalName: p.legal_name, country: p.country, currency: p.default_currency, locale: p.default_locale, timezone: p.timezone,
      settings: typeof p.settings === 'string' ? JSON.parse(p.settings) : p.settings, version: Number(p.version) };
  }

  async updateProfile(ctx: RequestContext, patch: { name?: string; legalName?: string | null; timezone?: string; settings?: { rounding?: string; calendar?: string } }, version: number, actorUserId: string) {
    const db = this.db(ctx);
    const current = await this.profile(ctx);
    const r = await db.updateTable('core_company_profiles').set({
      ...(patch.name ? { name: patch.name } : {}), ...(patch.legalName !== undefined ? { legal_name: patch.legalName } : {}),
      ...(patch.timezone ? { timezone: patch.timezone } : {}),
      ...(patch.settings ? { settings: JSON.stringify({ ...current.settings, ...patch.settings }) } : {}),
      version: version + 1, updated_by: toBin(actorUserId), updated_at: instant(new Date()),
    }).where('version', '=', version).executeTakeFirst();
    if (Number(r.numUpdatedRows) !== 1) throw new ProblemException(409, 'conflict', 'The profile was changed by someone else; reload');
    await this.audit.record(db, ctx, { action: 'company-core.profile.updated', objectModule: 'company-core', objectType: 'company', changes: patch });
  }

  /* The identity printed on the company's official documents (AUD-002): the company's legal name and each legal
     entity's name and registration number. Any member reads it, since every document they print shows it. */
  async letterhead(ctx: RequestContext) {
    const db = this.db(ctx);
    const p = await db.selectFrom('core_company_profiles').select(['name', 'legal_name']).executeTakeFirst();
    const rows = await db.selectFrom('core_legal_entities').select(['id', 'name', 'name_latin', 'registration_no', 'country']).where('status', '=', 'active').orderBy('name').execute();
    return {
      company: { name: (p?.name as string | undefined) ?? '', legalName: (p?.legal_name as string | null | undefined) ?? null },
      entities: rows.map((r) => ({ id: fromBin(r.id), name: r.name as string, nameLatin: (r.name_latin as string | null) ?? null, registrationNo: (r.registration_no as string | null) ?? null, country: r.country as string })),
    };
  }

  async listLegalEntities(ctx: RequestContext) {
    const rows = await this.db(ctx).selectFrom('core_legal_entities').select(['id', 'name', 'name_latin', 'registration_no', 'country', 'currency', 'status']).orderBy('name').execute();
    return rows.map((r) => ({ id: fromBin(r.id), name: r.name, nameLatin: r.name_latin ?? null, registrationNo: r.registration_no ?? null, country: r.country, currency: r.currency, status: r.status }));
  }

  /* the name and the identity printed on documents; recorded in the activity history with what changed (AUD-002) */
  async updateLegalEntity(ctx: RequestContext, id: string, input: { name: string; nameLatin: string | null; registrationNo: string | null }) {
    const db = this.db(ctx);
    const old = await db.selectFrom('core_legal_entities').select(['name', 'name_latin', 'registration_no']).where('id', '=', toBin(id)).executeTakeFirst();
    if (!old) throw new ProblemException(404, 'not-found', 'Not found');
    const next = { name: input.name, name_latin: input.nameLatin || null, registration_no: input.registrationNo || null };
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of Object.keys(next) as (keyof typeof next)[]) if ((old[k] ?? null) !== next[k]) changes[k] = { from: old[k] ?? null, to: next[k] };
    if (!Object.keys(changes).length) return;
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('core_legal_entities').set(next).where('id', '=', toBin(id)).execute();
      await this.audit.record(trx, ctx, { action: 'company-core.legal-entity.updated', objectModule: 'company-core', objectType: 'legal-entity', objectId: id, changes });
    });
  }

  async createLegalEntity(ctx: RequestContext, input: { name: string; country: string; currency: string; registrationNo?: string }, actorUserId: string) {
    const id = uuidv7();
    await this.db(ctx).insertInto('core_legal_entities').values({
      id: toBin(id), name: input.name, country: input.country, currency: input.currency, registration_no: input.registrationNo ?? null, created_by: toBin(actorUserId),
    }).execute();
    await this.audit.record(this.db(ctx), ctx, { action: 'company-core.legal-entity.created', objectModule: 'company-core', objectType: 'legal-entity', objectId: id, changes: { name: input.name, country: input.country } });
    return id;
  }

  async listOrgUnits(ctx: RequestContext) {
    const rows = await this.db(ctx).selectFrom('core_org_units').select(['id', 'legal_entity_id', 'parent_id', 'code', 'name', 'status']).orderBy('code').execute();
    return rows.map((r) => ({ id: fromBin(r.id), legalEntityId: fromBin(r.legal_entity_id), parentId: r.parent_id ? fromBin(r.parent_id) : null, code: r.code, name: r.name, status: r.status }));
  }

  async createOrgUnit(ctx: RequestContext, input: { legalEntityId: string; parentId?: string | null; code: string; name: string }, actorUserId: string) {
    const db = this.db(ctx); const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      if (!(await trx.selectFrom('core_legal_entities').select('id').where('id', '=', toBin(input.legalEntityId)).executeTakeFirst())) throw notFound();
      if (input.parentId) {
        const parent = await trx.selectFrom('core_org_units').select('legal_entity_id').where('id', '=', toBin(input.parentId)).executeTakeFirst();
        if (!parent) throw notFound();
        if (fromBin(parent.legal_entity_id) !== input.legalEntityId) throw invalid('A unit belongs to the legal entity of its parent');
      }
      await trx.insertInto('core_org_units').values({
        id: toBin(id), legal_entity_id: toBin(input.legalEntityId), parent_id: input.parentId ? toBin(input.parentId) : null, code: input.code, name: input.name, created_by: toBin(actorUserId),
      }).execute();
      /* the org tree feeds everyone's scope coverage */
      await AuthzService.bumpTenant(trx);
      await this.audit.record(trx, ctx, { action: 'company-core.org-unit.created', objectModule: 'company-core', objectType: 'org-unit', objectId: id, changes: { code: input.code, name: input.name, parentId: input.parentId ?? null } });
    });
    return id;
  }

  /* Project register (ADR-006). The list is filtered by the caller's scope (404 outside it, PERMISSION_MODEL 3 step 7). */
  async listProjects(ctx: RequestContext) {
    const f = await this.authz.scopeFilter(ctx, 'company-core.project.view');
    const q = applyScope(this.db(ctx).selectFrom('core_projects').select(['id', 'code', 'name', 'legal_entity_id', 'responsible_org_unit_id', 'operational_unit_id', 'status', 'start_date', 'end_date', 'contract_scope']),
      f, { legalEntity: 'legal_entity_id', orgUnit: 'responsible_org_unit_id', operationalUnit: 'operational_unit_id', project: 'id' });
    const rows = await q.orderBy('code').execute();
    return rows.map((r) => ({
      id: fromBin(r.id), code: r.code, name: r.name, legalEntityId: fromBin(r.legal_entity_id),
      orgUnitId: r.responsible_org_unit_id ? fromBin(r.responsible_org_unit_id) : null, operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null,
      status: r.status, startDate: r.start_date, endDate: r.end_date, contractScope: scopeOf(r.contract_scope),
    }));
  }

  async getProject(ctx: RequestContext, id: string) {
    const r = await this.db(ctx).selectFrom('core_projects').select(['id', 'code', 'name', 'legal_entity_id', 'responsible_org_unit_id', 'operational_unit_id', 'status', 'start_date', 'end_date', 'contract_scope']).where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    await this.authz.assert(ctx, 'company-core.project.view', { projectId: id, legalEntityId: fromBin(r.legal_entity_id), orgUnitId: r.responsible_org_unit_id ? fromBin(r.responsible_org_unit_id) : null });
    return {
      id, code: r.code, name: r.name, legalEntityId: fromBin(r.legal_entity_id), orgUnitId: r.responsible_org_unit_id ? fromBin(r.responsible_org_unit_id) : null,
      operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null, status: r.status,
      startDate: r.start_date ? String(r.start_date).slice(0, 10) : null, endDate: r.end_date ? String(r.end_date).slice(0, 10) : null, contractScope: scopeOf(r.contract_scope),
    };
  }

  /* Contract scope (PC-5): needs company-core.project.manage on THIS project; hides sections, never deletes data */
  async setContractScope(ctx: RequestContext, id: string, scope: readonly string[], actorUserId: string) {
    const p = await this.getProject(ctx, id);
    await this.authz.assert(ctx, 'company-core.project.manage', { projectId: id, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId });
    const value = CONTRACT_SCOPE.filter((k) => scope.includes(k)).join('');
    if (value === p.contractScope.join('')) return;
    await this.db(ctx).transaction().execute(async (trx) => {
      await trx.updateTable('core_projects').set({ contract_scope: value, updated_at: new Date().toISOString().slice(0, 23).replace('T', ' '), updated_by: toBin(actorUserId) }).where('id', '=', toBin(id)).execute();
      await this.audit.record(trx, ctx, { action: 'company-core.project.scope-changed', objectModule: 'company-core', objectType: 'project', objectId: id, projectId: id, changes: { from: p.contractScope.join(''), to: value } });
      await this.outbox.publish(trx, ctx, { type: 'company-core.project.scope-changed', aggregateType: 'project', aggregateId: id, payload: { scope: value.split('') } });
    });
  }

  async createProject(ctx: RequestContext, input: { code: string; name: string; legalEntityId: string; orgUnitId?: string | null; operationalUnitId?: string | null; startDate?: string; endDate?: string }, actorUserId: string) {
    const db = this.db(ctx); const id = uuidv7();
    /* The new project must lie inside the creator's own scope for the create permission */
    await this.authz.assert(ctx, 'company-core.project.create', { legalEntityId: input.legalEntityId, orgUnitId: input.orgUnitId ?? null });
    await db.transaction().execute(async (trx) => {
      if (input.orgUnitId) {
        const u = await trx.selectFrom('core_org_units').select('legal_entity_id').where('id', '=', toBin(input.orgUnitId)).executeTakeFirst();
        if (!u) throw notFound();
        if (fromBin(u.legal_entity_id) !== input.legalEntityId) throw invalid('The responsible unit must belong to the legal entity');
      } else if (!(await trx.selectFrom('core_legal_entities').select('id').where('id', '=', toBin(input.legalEntityId)).executeTakeFirst())) throw notFound();
      /* the unit the project builds or changes (ADR-043); it may belong to another legal entity (an SPV owning a plant) */
      if (input.operationalUnitId) {
        const u = await trx.selectFrom('core_operational_units').select(['legal_entity_id', 'org_unit_id']).where('id', '=', toBin(input.operationalUnitId)).executeTakeFirst();
        if (!u) throw notFound();
        await this.authz.assert(ctx, 'company-core.operational-unit.view', { operationalUnitId: input.operationalUnitId, legalEntityId: fromBin(u.legal_entity_id), orgUnitId: u.org_unit_id ? fromBin(u.org_unit_id) : null });
      }
      try {
        await trx.insertInto('core_projects').values({
          id: toBin(id), code: input.code, name: input.name, legal_entity_id: toBin(input.legalEntityId), operational_unit_id: input.operationalUnitId ? toBin(input.operationalUnitId) : null,
          responsible_org_unit_id: input.orgUnitId ? toBin(input.orgUnitId) : null, start_date: input.startDate ?? null, end_date: input.endDate ?? null,
          created_by: toBin(actorUserId),
        }).execute();
      } catch (e) {
        if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'conflict', 'A project with this code already exists');
        throw e;
      }
      await AuthzService.bumpTenant(trx);
      await this.audit.record(trx, ctx, { action: 'company-core.project.created', objectModule: 'company-core', objectType: 'project', objectId: id, projectId: id, changes: { code: input.code, name: input.name } });
      await this.outbox.publish(trx, ctx, { type: 'company-core.project.created', aggregateType: 'project', aggregateId: id, payload: { code: input.code, name: input.name } });
    });
    return id;
  }

  /* Project team (binding member-of, PERMISSION_MODEL 4-1): managing it needs company-core.project.manage on THIS project */
  private async assertManage(ctx: RequestContext, projectId: string) {
    const p = await this.getProject(ctx, projectId);
    await this.authz.assert(ctx, 'company-core.project.manage', { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId });
    return p;
  }

  async addProjectMember(ctx: RequestContext, projectId: string, membershipId: string, title: string | null) {
    const db = this.db(ctx);
    await this.assertManage(ctx, projectId);
    await db.transaction().execute(async (trx) => {
      const m = await trx.selectFrom('core_memberships').select(['id', 'status']).where('id', '=', toBin(membershipId)).executeTakeFirst();
      if (!m) throw notFound();
      const existing = await trx.selectFrom('core_project_members').select(['id', 'valid_to']).where('project_id', '=', toBin(projectId)).where('membership_id', '=', toBin(membershipId)).executeTakeFirst();
      if (existing && existing.valid_to === null) throw new ProblemException(409, 'conflict', 'Already in the project team');
      if (existing) await trx.updateTable('core_project_members').set({ valid_from: instant(new Date()), valid_to: null, title }).where('id', '=', existing.id).execute();
      else await trx.insertInto('core_project_members').values({ id: toBin(uuidv7()), project_id: toBin(projectId), membership_id: toBin(membershipId), title, valid_from: instant(new Date()) }).execute();
      await AuthzService.bumpMember(trx, membershipId);
      await this.audit.record(trx, ctx, { action: 'company-core.project-member.added', objectModule: 'company-core', objectType: 'project', objectId: projectId, projectId, changes: { membershipId, title } });
      await this.outbox.publish(trx, ctx, { type: 'company-core.access.changed', aggregateType: 'membership', aggregateId: membershipId, payload: { reason: 'project-team', projectId } });
    });
  }

  async endProjectMember(ctx: RequestContext, projectId: string, membershipId: string, reason: string) {
    if (!reason.trim()) throw invalid('A reason is required');
    const db = this.db(ctx);
    await this.assertManage(ctx, projectId);
    await db.transaction().execute(async (trx) => {
      const r = await trx.updateTable('core_project_members').set({ valid_to: instant(new Date()) })
        .where('project_id', '=', toBin(projectId)).where('membership_id', '=', toBin(membershipId)).where('valid_to', 'is', null).executeTakeFirst();
      if (!Number(r.numUpdatedRows)) throw notFound();
      await AuthzService.bumpMember(trx, membershipId);
      await this.audit.record(trx, ctx, { action: 'company-core.project-member.ended', objectModule: 'company-core', objectType: 'project', objectId: projectId, projectId, changes: { membershipId, reason } });
      await this.outbox.publish(trx, ctx, { type: 'company-core.access.changed', aggregateType: 'membership', aggregateId: membershipId, payload: { reason: 'project-team', projectId } });
    });
  }

  async listProjectMembers(ctx: RequestContext, projectId: string) {
    await this.getProject(ctx, projectId);
    const rows = await this.db(ctx).selectFrom('core_project_members as pm').innerJoin('core_memberships as m', 'm.id', 'pm.membership_id')
      .select(['pm.membership_id', 'm.user_id', 'm.status', 'pm.title', 'pm.valid_from', 'pm.valid_to']).where('pm.project_id', '=', toBin(projectId)).orderBy('pm.valid_from').execute();
    const now = new Date();
    return rows.map((r) => {
      const to = r.valid_to ? new Date(`${String(r.valid_to).replace(' ', 'T')}Z`) : null;
      return { membershipId: fromBin(r.membership_id), userId: fromBin(r.user_id), memberStatus: r.status, title: r.title, validFrom: r.valid_from, validTo: r.valid_to, active: !to || now < to };
    });
  }

  /* ---------- per-member settings (saved table views and similar; one JSON document per key) ---------- */

  async getSetting(ctx: RequestContext, userId: string, key: string): Promise<{ value: unknown; version: number } | null> {
    const r = await this.db(ctx).selectFrom('core_user_settings').select(['value', 'version']).where('user_id', '=', toBin(userId)).where('setting_key', '=', key).executeTakeFirst();
    if (!r) return null;
    return { value: typeof r.value === 'string' ? JSON.parse(r.value) : r.value, version: Number(r.version) };
  }

  async putSetting(ctx: RequestContext, userId: string, key: string, value: unknown): Promise<void> {
    const json = JSON.stringify(value);
    if (json.length > 32_768) throw invalid('The setting is too large');
    await this.db(ctx).insertInto('core_user_settings')
      .values({ id: toBin(uuidv7()), user_id: toBin(userId), setting_key: key, value: json, updated_at: instant(new Date()) })
      .onDuplicateKeyUpdate((eb) => ({ value: json, version: eb('version', '+', 1), updated_at: instant(new Date()) })).execute();
  }

}
