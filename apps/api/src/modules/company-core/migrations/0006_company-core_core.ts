/* company-core tables for package 3.4 (DATA_MODEL section 4; PERMISSION_MODEL section 11; ADR-005, ADR-006).
   Tenant tables: tenant_id first, primary key (tenant_id, id), every foreign key composite with tenant_id, so a row can
   never point at another tenant's row. core_company_profiles is the tenant root (no FK to plat_tenants, DATA_MODEL 1-4).
   Not here yet: SoD policies (with workflow, 3.6), bank details (encrypted, with finance), module activation rules UI. */
import { sql, type CreateTableBuilder, type Kysely, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const SCOPE = enumOf('company', 'legal-entity', 'org-unit', 'project', 'own');
const now3 = sql`CURRENT_TIMESTAMP(3)`;

/* Root anchor: tables without a parent row hang on the tenant's company profile */
const rooted = <T extends string, C extends string>(b: CreateTableBuilder<T, C>, table: string) =>
  b.addForeignKeyConstraint(`fk_${table}_root`.slice(0, 64), ['tenant_id' as C], 'core_company_profiles', ['tenant_id']);

async function up(db: Kysely<any>) {
  const s = db.schema;
  await withStd(createTenantTable(db, 'core_company_profiles')
    .addColumn('name', 'varchar(200)', (c) => c.notNull())
    .addColumn('legal_name', 'varchar(200)')
    .addColumn('country', 'char(2)', (c) => c.notNull())
    .addColumn('default_currency', 'char(3)', (c) => c.notNull())
    .addColumn('default_locale', 'varchar(10)', (c) => c.notNull())
    .addColumn('timezone', 'varchar(64)', (c) => c.notNull())
    /* D-12 rounding default, D-13 calendar for display; JSON of company settings */
    .addColumn('settings', 'json', (c) => c.notNull())
    /* bumped on every change that can alter anyone's access in the tenant (PERMISSION_MODEL 10) */
    .addColumn('authz_generation', 'integer', (c) => c.notNull().defaultTo(1))
    .addUniqueConstraint('uq_core_company_profiles_tenant', ['tenant_id'])).execute();

  await rooted(withStd(createTenantTable(db, 'core_legal_entities')
    .addColumn('name', 'varchar(200)', (c) => c.notNull())
    .addColumn('name_latin', 'varchar(200)')
    .addColumn('registration_no', 'varchar(60)')
    .addColumn('country', 'char(2)', (c) => c.notNull())
    .addColumn('currency', 'char(3)', (c) => c.notNull())
    .addColumn('status', enumOf('active', 'inactive'), (c) => c.notNull().defaultTo('active'))), 'core_legal_entities').execute();

  await tenantForeignKey(tenantForeignKey(withStd(createTenantTable(db, 'core_org_units')
    .addColumn('legal_entity_id', UUID, (c) => c.notNull())
    .addColumn('parent_id', UUID)
    .addColumn('code', 'varchar(40)', (c) => c.notNull())
    .addColumn('name', 'varchar(200)', (c) => c.notNull())
    .addColumn('status', enumOf('active', 'inactive'), (c) => c.notNull().defaultTo('active'))
    .addUniqueConstraint('uq_core_org_units_code', ['tenant_id', 'code'])), 'legal_entity_id', 'core_legal_entities'), 'parent_id', 'core_org_units').execute();

  await tenantForeignKey(tenantForeignKey(withStd(createTenantTable(db, 'core_projects')
    .addColumn('code', 'varchar(40)', (c) => c.notNull())
    .addColumn('name', 'varchar(200)', (c) => c.notNull())
    .addColumn('legal_entity_id', UUID, (c) => c.notNull())
    .addColumn('responsible_org_unit_id', UUID)
    .addColumn('status', enumOf('planned', 'active', 'closed', 'archived'), (c) => c.notNull().defaultTo('planned'))
    .addColumn('start_date', 'date')
    .addColumn('end_date', 'date')
    .addUniqueConstraint('uq_core_projects_code', ['tenant_id', 'code'])), 'legal_entity_id', 'core_legal_entities'), 'responsible_org_unit_id', 'core_org_units').execute();
  await s.createIndex('ix_core_projects_unit').on('core_projects').columns(['tenant_id', 'responsible_org_unit_id']).execute();

  await rooted(withStd(createTenantTable(db, 'core_persons')
    .addColumn('display_name', 'varchar(200)', (c) => c.notNull())
    .addColumn('name_latin', 'varchar(200)')
    .addColumn('email', 'varchar(254)')
    .addColumn('phone', 'varchar(40)')
    .addColumn('status', enumOf('active', 'inactive'), (c) => c.notNull().defaultTo('active'))
    .addColumn('deleted_at', INSTANT)
    .addColumn('deleted_by', UUID)), 'core_persons').execute();

  await rooted(withStd(createTenantTable(db, 'core_business_partners')
    .addColumn('name', 'varchar(200)', (c) => c.notNull())
    .addColumn('name_latin', 'varchar(200)')
    /* client, supplier, subcontractor, consultant (one partner can have several roles) */
    .addColumn('roles', 'json', (c) => c.notNull())
    .addColumn('tax_id', 'varchar(60)')
    .addColumn('country', 'char(2)')
    .addColumn('status', enumOf('active', 'inactive'), (c) => c.notNull().defaultTo('active'))
    .addColumn('deleted_at', INSTANT)
    .addColumn('deleted_by', UUID)), 'core_business_partners').execute();

  await tenantForeignKey(tenantForeignKey(rooted(withStd(createTenantTable(db, 'core_memberships')
    /* idn_users.id, no FK: identities live in the control plane (DATA_MODEL 1-4) */
    .addColumn('user_id', UUID, (c) => c.notNull())
    .addColumn('person_id', UUID)
    .addColumn('member_type', enumOf('employee', 'external'), (c) => c.notNull())
    .addColumn('business_partner_id', UUID)
    .addColumn('status', enumOf('active', 'suspended', 'ended'), (c) => c.notNull())
    .addColumn('valid_to', INSTANT)
    /* bumped on every change to this member's assignments, overrides or project teams (MP-02) */
    .addColumn('authz_version', 'integer', (c) => c.notNull().defaultTo(1))
    .addUniqueConstraint('uq_core_memberships_user', ['tenant_id', 'user_id'])), 'core_memberships'), 'person_id', 'core_persons'), 'business_partner_id', 'core_business_partners').execute();
  /* Tenant list of one identity (tenant switch) */
  await s.createIndex('ix_core_memberships_user').on('core_memberships').columns(['user_id', 'status']).execute();

  await rooted(withStd(createTenantTable(db, 'core_roles')
    .addColumn('key', 'varchar(60)', (c) => c.notNull())
    .addColumn('name_i18n', 'json', (c) => c.notNull())
    .addColumn('template_key', 'varchar(60)')
    .addColumn('template_version', 'integer')
    .addColumn('is_customized', 'boolean', (c) => c.notNull().defaultTo(false))
    .addColumn('is_locked', 'boolean', (c) => c.notNull().defaultTo(false))
    .addColumn('max_scope', SCOPE, (c) => c.notNull())
    .addColumn('assignable_to_external', 'boolean', (c) => c.notNull().defaultTo(false))
    .addColumn('status', enumOf('active', 'archived'), (c) => c.notNull().defaultTo('active'))
    .addUniqueConstraint('uq_core_roles_key', ['tenant_id', 'key'])), 'core_roles').execute();

  await tenantForeignKey(createTenantTable(db, 'core_role_permissions')
    .addColumn('role_id', UUID, (c) => c.notNull())
    .addColumn('permission_key', 'varchar(120)', (c) => c.notNull())
    .addColumn('conditions', 'json', (c) => c.notNull())
    .addUniqueConstraint('uq_core_role_permissions', ['tenant_id', 'role_id', 'permission_key']), 'role_id', 'core_roles').execute();

  await tenantForeignKey(tenantForeignKey(createTenantTable(db, 'core_role_assignments')
    .addColumn('membership_id', UUID, (c) => c.notNull())
    .addColumn('role_id', UUID, (c) => c.notNull())
    .addColumn('scope_type', SCOPE, (c) => c.notNull())
    .addColumn('scope_id', UUID)
    .addColumn('include_descendants', 'boolean', (c) => c.notNull().defaultTo(false))
    .addColumn('binding', enumOf('fixed', 'member-of'), (c) => c.notNull().defaultTo('fixed'))
    .addColumn('valid_from', INSTANT, (c) => c.notNull())
    .addColumn('valid_to', INSTANT)
    .addColumn('reason', 'varchar(500)')
    .addColumn('source', enumOf('manual', 'migration', 'template', 'invitation', 'onboarding'), (c) => c.notNull())
    .addColumn('granted_by', UUID)
    .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addColumn('revoked_at', INSTANT)
    .addColumn('revoked_by', UUID), 'membership_id', 'core_memberships'), 'role_id', 'core_roles').execute();
  await s.createIndex('ix_core_role_assignments_member').on('core_role_assignments').columns(['tenant_id', 'membership_id', 'revoked_at']).execute();

  await tenantForeignKey(createTenantTable(db, 'core_access_overrides')
    .addColumn('membership_id', UUID, (c) => c.notNull())
    .addColumn('permission_key', 'varchar(120)', (c) => c.notNull())
    .addColumn('effect', enumOf('allow', 'deny'), (c) => c.notNull())
    .addColumn('scope_type', SCOPE, (c) => c.notNull())
    .addColumn('scope_id', UUID)
    .addColumn('include_descendants', 'boolean', (c) => c.notNull().defaultTo(false))
    .addColumn('valid_from', INSTANT, (c) => c.notNull())
    .addColumn('valid_to', INSTANT)
    .addColumn('reason', 'varchar(500)', (c) => c.notNull())
    .addColumn('granted_by', UUID)
    .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addColumn('revoked_at', INSTANT), 'membership_id', 'core_memberships').execute();

  await tenantForeignKey(tenantForeignKey(createTenantTable(db, 'core_project_members')
    .addColumn('project_id', UUID, (c) => c.notNull())
    .addColumn('membership_id', UUID, (c) => c.notNull())
    .addColumn('title', 'varchar(120)')
    .addColumn('valid_from', INSTANT, (c) => c.notNull())
    .addColumn('valid_to', INSTANT)
    .addUniqueConstraint('uq_core_project_members', ['tenant_id', 'project_id', 'membership_id']), 'project_id', 'core_projects'), 'membership_id', 'core_memberships').execute();

  await rooted(createTenantTable(db, 'core_module_activations')
    .addColumn('module_key', 'varchar(40)', (c) => c.notNull())
    .addColumn('scope_type', SCOPE, (c) => c.notNull())
    .addColumn('scope_id', UUID)
    .addColumn('enabled', 'boolean', (c) => c.notNull()), 'core_module_activations').execute();

  await rooted(withStd(createTenantTable(db, 'core_security_policies')
    /* role keys whose members must use a second factor; 'company-admin' always (CONVENTIONS 5) */
    .addColumn('mfa_required_for', 'json', (c) => c.notNull())
    .addColumn('external_max_days', 'integer', (c) => c.notNull().defaultTo(365))
    .addColumn('session_max_age_hours', 'integer', (c) => c.notNull().defaultTo(12))
    .addUniqueConstraint('uq_core_security_policies_tenant', ['tenant_id'])), 'core_security_policies').execute();
}

export const companyCoreTables: Migration = {
  up,
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
