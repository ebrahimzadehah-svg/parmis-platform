/* Operational structure and basic portfolios (ADR-043; docs/strategy/ENTERPRISE_ARCHITECTURE.md 3 and 4).
   - core_operational_units: sites, facilities, factories, power plants, warehouses, branches… each with a stable id, a
     legal entity that owns it, an optional responsible org unit, an optional parent unit (a production line in a
     factory) and a lifecycle stage of its own. None is required: a company may have none.
   - core_projects.operational_unit_id: the unit a project builds or changes (construction, expansion, repowering…);
     the unit outlives the project.
   - core_portfolios and core_portfolio_members: grouping of legal entities, units, projects and other portfolios.
     Membership never changes ownership and never grants access.
   - the 'operational-unit' scope: a role can be given for one factory or plant (and what belongs to it).
   Additive only; existing rows keep their meaning. */
import { sql, type Migration } from 'kysely';
import { UUID, INSTANT, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const SCOPE = enumOf('company', 'legal-entity', 'org-unit', 'operational-unit', 'project', 'own');

export const companyCoreOperations: Migration = {
  async up(db) {
    const s = db.schema;
    await tenantForeignKey(tenantForeignKey(tenantForeignKey(withStd(createTenantTable(db, 'core_operational_units')
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      /* kind of unit (organization.ts OPERATIONAL_UNIT_TYPES); checked in code so new kinds need no schema change */
      .addColumn('unit_type', 'varchar(30)', (c) => c.notNull())
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('org_unit_id', UUID)
      .addColumn('parent_id', UUID)
      .addColumn('lifecycle_stage', 'varchar(20)', (c) => c.notNull().defaultTo('operation'))
      .addColumn('status', enumOf('active', 'inactive', 'archived'), (c) => c.notNull().defaultTo('active'))
      .addColumn('country', 'char(2)')
      .addColumn('timezone', 'varchar(64)')
      .addColumn('address', 'varchar(500)')
      .addColumn('description', 'varchar(2000)')
      .addUniqueConstraint('uq_core_operational_units_code', ['tenant_id', 'code'])), 'legal_entity_id', 'core_legal_entities'), 'org_unit_id', 'core_org_units'), 'parent_id', 'core_operational_units').execute();
    await s.createIndex('ix_core_operational_units_type').on('core_operational_units').columns(['tenant_id', 'unit_type']).execute();

    await s.alterTable('core_projects').addColumn('operational_unit_id', UUID).execute();
    await s.alterTable('core_projects').addForeignKeyConstraint('fk_core_projects_operational_unit_id', ['tenant_id', 'operational_unit_id'], 'core_operational_units', ['tenant_id', 'id']).execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'core_portfolios')
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('portfolio_type', 'varchar(20)', (c) => c.notNull())
      /* the legal entity that owns the portfolio; null = the whole company (holding) */
      .addColumn('legal_entity_id', UUID)
      .addColumn('manager_user_id', UUID)
      .addColumn('description', 'varchar(2000)')
      .addColumn('status', enumOf('active', 'archived'), (c) => c.notNull().defaultTo('active'))
      .addUniqueConstraint('uq_core_portfolios_code', ['tenant_id', 'code'])), 'legal_entity_id', 'core_legal_entities').execute();

    await tenantForeignKey(createTenantTable(db, 'core_portfolio_members')
      .addColumn('portfolio_id', UUID, (c) => c.notNull())
      .addColumn('member_kind', enumOf('legal-entity', 'operational-unit', 'project', 'portfolio'), (c) => c.notNull())
      .addColumn('member_id', UUID, (c) => c.notNull())
      .addColumn('added_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
      .addColumn('added_by', UUID)
      .addUniqueConstraint('uq_core_portfolio_members', ['tenant_id', 'portfolio_id', 'member_kind', 'member_id']), 'portfolio_id', 'core_portfolios').execute();
    await s.createIndex('ix_core_portfolio_members_member').on('core_portfolio_members').columns(['tenant_id', 'member_kind', 'member_id']).execute();

    for (const [table, col] of [['core_role_assignments', 'scope_type'], ['core_access_overrides', 'scope_type'], ['core_module_activations', 'scope_type'], ['core_roles', 'max_scope']] as const) {
      await s.alterTable(table).modifyColumn(col, SCOPE, (c) => c.notNull()).execute();
    }
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
