/* Keeping company roles in step with their templates (PERMISSION_MODEL 6-1; open question 9 answered with the proposal,
   recorded in ADR-031):
   - a role the company has not edited (is_customized = false) follows its template automatically: new module permissions,
     removed permissions and the version, each change audited;
   - an edited role is never changed silently: the difference shows as a proposal the administrator can take in part
     ("add the new permissions") or in full ("back to the template");
   - a template of a business module appears in a company only while that module is entitled.
   Runs from Cron for every company (company-core.role-templates) and at once after a subscription change on request. */
import { Inject, Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { systemContext, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { ENTITLEMENT_SOURCE, PERMISSION_CATALOGUE, type EntitlementSource, type PermissionCatalogue } from '../../../kernel/tokens';
import { AuditService } from '../../audit/public-api';
import { OutboxService } from '../../jobs/public-api';
import { AuthzService } from './authz.service';
import { CompanyService } from './company.service';
import { createRoleFromTemplate, ROLE_TEMPLATES, type RoleTemplate } from './role-templates';

export interface TemplateState {
  roleKey: string; templateKey: string; name: { fa: string; en: string; fr: string };
  installedVersion: number | null; latestVersion: number; customized: boolean;
  /* permissions the template has and the role lacks / the role has and the template does not */
  add: string[]; remove: string[];
  state: 'current' | 'proposal';
}
export interface SyncResult { created: string[]; upgraded: { role: string; added: string[]; removed: string[] }[]; proposals: string[] }

const sorted = (xs: Iterable<string>) => [...xs].sort();

@Injectable()
export class RoleTemplateService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(PERMISSION_CATALOGUE) private readonly catalogue: PermissionCatalogue,
    @Inject(ENTITLEMENT_SOURCE) private readonly entitlements: EntitlementSource,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  private sys(tenantId: string): RequestContext { return systemContext(`company-core:${tenantId}`, 'company-core', tenantId); }
  desired(t: RoleTemplate): string[] { return sorted(new Set(t.permissions(this.catalogue.all, this.catalogue.sensitive).filter((p) => this.catalogue.all.includes(p)))); }

  private async entitledModules(tenantId: string): Promise<Set<string>> {
    const s = await this.entitlements.snapshot(tenantId);
    return new Set(s ? Object.entries(s.modules).filter(([, m]) => m.state === 'enabled').map(([k]) => k) : []);
  }

  /* Every company that is set up; a failure in one does not stop the others */
  async syncAll(): Promise<{ tenants: number; failed: number }> {
    let failed = 0; const tenants = await this.company.companiesSetUp();
    for (const tenantId of tenants) {
      try { await this.sync(tenantId); } catch { failed++; }
    }
    return { tenants: tenants.length, failed };
  }

  async sync(tenantId: string): Promise<SyncResult> {
    const sys = this.sys(tenantId);
    const entitled = await this.entitledModules(tenantId);
    return this.database.tenant(sys).transaction().execute(async (trx) => {
      /* one sync per company at a time (overlapping Cron runs) */
      const profile = await trx.selectFrom('core_company_profiles').select('id').forUpdate().executeTakeFirst();
      if (!profile) return { created: [], upgraded: [], proposals: [] };
      const roles = await trx.selectFrom('core_roles').select(['id', 'key', 'template_key', 'template_version', 'is_customized']).where('template_key', 'is not', null).execute();
      const perms = await trx.selectFrom('core_role_permissions').select(['role_id', 'permission_key']).execute();
      const out: SyncResult = { created: [], upgraded: [], proposals: [] };
      for (const t of ROLE_TEMPLATES) {
        const want = this.desired(t);
        const role = roles.find((r) => r.template_key === t.key);
        if (!role) {
          if (t.module && !entitled.has(t.module)) continue;
          if (await trx.selectFrom('core_roles').select('id').where('key', '=', t.key).executeTakeFirst()) continue; // a company role of the same key
          await createRoleFromTemplate(trx, t, want);
          await this.audit.record(trx, sys, { action: 'company-core.role.created-from-template', objectModule: 'company-core', objectType: 'role', changes: { role: t.key, version: t.version, module: t.module ?? null, permissions: want } });
          out.created.push(t.key);
          continue;
        }
        const have = new Set(perms.filter((p) => fromBin(p.role_id) === fromBin(role.id)).map((p) => p.permission_key));
        const add = want.filter((p) => !have.has(p)); const remove = sorted([...have].filter((p) => !want.includes(p)));
        if (role.is_customized) { if (add.length || remove.length) out.proposals.push(role.key); continue; }
        if (!add.length && !remove.length && Number(role.template_version) === t.version) continue;
        await RoleTemplateService.applyDiff(trx, fromBin(role.id), add, remove);
        await trx.updateTable('core_roles').set({ template_version: t.version }).where('id', '=', role.id).execute();
        await this.audit.record(trx, sys, {
          action: 'company-core.role.template-upgraded', objectModule: 'company-core', objectType: 'role', objectId: fromBin(role.id),
          changes: { role: role.key, from: role.template_version, to: t.version, added: add, removed: remove },
        });
        out.upgraded.push({ role: role.key, added: add, removed: remove });
      }
      if (out.created.length || out.upgraded.length) {
        await AuthzService.bumpTenant(trx);
        await this.outbox.publish(trx, sys, { type: 'company-core.access.changed', aggregateType: 'company', aggregateId: null, payload: { reason: 'role-templates', created: out.created, upgraded: out.upgraded.map((u) => u.role) } });
      }
      return out;
    });
  }

  /* For the administrator: every template role, with what the template would change */
  async states(ctx: RequestContext): Promise<TemplateState[]> {
    const db = this.database.tenant(ctx);
    const roles = await db.selectFrom('core_roles').select(['id', 'key', 'name_i18n', 'template_key', 'template_version', 'is_customized']).where('template_key', 'is not', null).where('status', '=', 'active').orderBy('key').execute();
    const perms = await db.selectFrom('core_role_permissions').select(['role_id', 'permission_key']).execute();
    const out: TemplateState[] = [];
    for (const r of roles) {
      const t = ROLE_TEMPLATES.find((x) => x.key === r.template_key);
      if (!t) continue;
      const want = this.desired(t);
      const have = new Set(perms.filter((p) => fromBin(p.role_id) === fromBin(r.id)).map((p) => p.permission_key));
      const add = want.filter((p) => !have.has(p)); const remove = sorted([...have].filter((p) => !want.includes(p)));
      out.push({
        roleKey: r.key, templateKey: t.key, name: t.name, installedVersion: r.template_version === null ? null : Number(r.template_version), latestVersion: t.version,
        customized: Boolean(r.is_customized), add, remove, state: add.length || remove.length ? 'proposal' : 'current',
      });
    }
    return out;
  }

  /* The administrator takes a proposal: 'add' adds the template's missing permissions (the role stays edited);
     'reset' makes the role the template again (it follows the template from then on). Locked roles cannot be reset away. */
  async apply(ctx: RequestContext, roleKey: string, mode: 'add' | 'reset', reason: string): Promise<void> {
    if (!reason.trim()) throw new ProblemException(400, 'validation', 'A reason is required');
    const db = this.database.tenant(ctx);
    await db.transaction().execute(async (trx) => {
      const role = await trx.selectFrom('core_roles').select(['id', 'key', 'template_key', 'template_version', 'is_customized']).where('key', '=', roleKey).where('status', '=', 'active').executeTakeFirst();
      const t = role && ROLE_TEMPLATES.find((x) => x.key === role.template_key);
      if (!role || !t) throw new ProblemException(404, 'not-found', 'Not found');
      const want = this.desired(t);
      const have = new Set((await trx.selectFrom('core_role_permissions').select('permission_key').where('role_id', '=', role.id).execute()).map((p) => p.permission_key));
      const add = want.filter((p) => !have.has(p)); const remove = mode === 'reset' ? sorted([...have].filter((p) => !want.includes(p))) : [];
      if (!add.length && !remove.length && (mode === 'add' || !role.is_customized)) throw new ProblemException(409, 'invalid-state', 'Nothing to change');
      await RoleTemplateService.applyDiff(trx, fromBin(role.id), add, remove);
      if (mode === 'reset') await trx.updateTable('core_roles').set({ is_customized: false, template_version: t.version }).where('id', '=', role.id).execute();
      await AuthzService.bumpTenant(trx);
      await this.audit.record(trx, ctx, {
        action: mode === 'reset' ? 'company-core.role.reset-to-template' : 'company-core.role.template-proposal-applied', objectModule: 'company-core', objectType: 'role', objectId: fromBin(role.id),
        changes: { role: role.key, template: t.key, version: t.version, added: add, removed: remove, reason },
      });
      await this.outbox.publish(trx, ctx, { type: 'company-core.access.changed', aggregateType: 'company', aggregateId: null, payload: { reason: 'role-template-applied', role: role.key } });
    });
  }

  private static async applyDiff(trx: Transaction<any>, roleId: string, add: readonly string[], remove: readonly string[]): Promise<void> {
    if (add.length) await trx.insertInto('core_role_permissions').values(add.map((k) => ({ id: toBin(uuidv7()), role_id: toBin(roleId), permission_key: k, conditions: '[]' }))).execute();
    if (remove.length) await trx.deleteFrom('core_role_permissions').where('role_id', '=', toBin(roleId)).where('permission_key', 'in', [...remove]).execute();
  }
}
