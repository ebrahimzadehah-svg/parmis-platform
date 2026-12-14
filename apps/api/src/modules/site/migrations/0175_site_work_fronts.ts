/* Work fronts WF-1a (docs/research/rnd/WORK-FRONTS.md, WORK-FRONTS-WF1-UI.md §9): crews, the technical office's work
   packages, their scope cells and their readiness constraints. A package only plans; progress and money still come from
   the measurement. The uniqueness of a cell across released and in-progress packages lives in the database (UW-03/UW-10):
   a generated claim_key that is set only while the package holds its scope, under a unique index (MariaDB has no partial
   index; NULLs repeat). Additive: four new tables. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteWorkFronts: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'site_crews'))) {
      await withStd(createTenantTable(db, 'site_crews')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('code', 'varchar(20)', (c) => c.notNull())
        .addColumn('name', 'varchar(120)', (c) => c.notNull())
        .addColumn('discipline', 'varchar(40)')
        .addColumn('foreman_user_id', UUID)
        .addColumn('members', 'integer', (c) => c.notNull().defaultTo(1))
        .addColumn('week_hours', sql`decimal(6,2)`, (c) => c.notNull().defaultTo(44))
        .addColumn('availability', sql`decimal(4,3)`, (c) => c.notNull().defaultTo(0.85))
        .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))).execute();
      await db.schema.createIndex('ux_site_crew_code').on('site_crews').columns(['tenant_id', 'project_id', 'code']).unique().execute();
    }
    if (!(await hasTable(db, 'site_work_packages'))) {
      await withStd(createTenantTable(db, 'site_work_packages')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('code', 'varchar(40)', (c) => c.notNull())
        .addColumn('title', 'varchar(200)', (c) => c.notNull())
        .addColumn('discipline', 'varchar(40)')
        .addColumn('area_location_id', UUID)
        .addColumn('crew_id', UUID)
        .addColumn('week_start', 'date')
        /* draft, preparing, risk-pending, released, in-progress, closed, cancelled; suspension is a flag of its own */
        .addColumn('status', 'varchar(14)', (c) => c.notNull())
        .addColumn('suspended', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('suspended_cause', 'varchar(8)')
        .addColumn('suspended_reason', 'varchar(500)')
        .addColumn('suspended_at', sql`datetime(3)`)
        .addColumn('est_mh', sql`decimal(12,2)`)
        .addColumn('rev', 'integer', (c) => c.notNull().defaultTo(1))
        .addColumn('at_risk', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('risk_reason', 'varchar(1000)')
        .addColumn('risk_requested_by', UUID)
        .addColumn('risk_approved_by', UUID)
        .addColumn('released_by', UUID)
        .addColumn('released_at', sql`datetime(3)`)
        .addColumn('over_capacity_reason', 'varchar(500)')
        .addColumn('carried_from_id', UUID)
        .addColumn('closed_at', sql`datetime(3)`)).execute();
      await db.schema.createIndex('ux_site_wp_code').on('site_work_packages').columns(['tenant_id', 'project_id', 'code']).unique().execute();
      await db.schema.createIndex('ix_site_wp_week').on('site_work_packages').columns(['tenant_id', 'project_id', 'week_start']).execute();
    }
    if (!(await hasTable(db, 'site_package_cells'))) {
      await tenantForeignKey(createTenantTable(db, 'site_package_cells')
        .addColumn('package_id', UUID, (c) => c.notNull())
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('work_item_id', UUID, (c) => c.notNull())
        .addColumn('component_id', UUID)
        .addColumn('place_key', 'varchar(64)', (c) => c.notNull())
        .addColumn('cell_key', 'varchar(200)', (c) => c.notNull())
        .addColumn('est_mh', sql`decimal(12,2)`)
        /* set while the package holds its scope (released or in progress), else NULL */
        .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(false)), 'package_id', 'site_work_packages').execute();
      await sql`ALTER TABLE site_package_cells ADD COLUMN claim_key varchar(260) GENERATED ALWAYS AS (CASE WHEN active THEN CONCAT(HEX(project_id), ':', cell_key) ELSE NULL END) STORED`.execute(db);
      await db.schema.createIndex('ux_site_cell_claim').on('site_package_cells').columns(['tenant_id', 'claim_key']).unique().execute();
      await db.schema.createIndex('ux_site_cell_pkg').on('site_package_cells').columns(['tenant_id', 'package_id', 'cell_key']).unique().execute();
    }
    if (!(await hasTable(db, 'site_package_constraints'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'site_package_constraints')
        .addColumn('package_id', UUID, (c) => c.notNull())
        .addColumn('kind', 'varchar(16)', (c) => c.notNull())
        .addColumn('title', 'varchar(200)', (c) => c.notNull())
        .addColumn('source', 'varchar(8)', (c) => c.notNull())
        .addColumn('mandatory', 'boolean', (c) => c.notNull().defaultTo(true))
        .addColumn('always_blocking', 'boolean', (c) => c.notNull().defaultTo(false))
        /* green, pending, red, manual-unconfirmed, not-applicable */
        .addColumn('state', 'varchar(20)', (c) => c.notNull())
        .addColumn('confirmed', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('evidence', 'json')
        .addColumn('lead_days', 'integer')
        .addColumn('valid_until', 'date')
        .addColumn('owner_user_id', UUID)
        .addColumn('na_reason', 'varchar(500)')
        .addColumn('cells', 'json')
        .addColumn('last_eval_at', sql`datetime(3)`)), 'package_id', 'site_work_packages').execute();
    }
  },
  async down(db) {
    for (const t of ['site_package_constraints', 'site_package_cells', 'site_work_packages', 'site_crews']) await db.schema.dropTable(t).ifExists().execute();
  },
};
