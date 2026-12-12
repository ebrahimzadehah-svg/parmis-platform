/* Site S-3d-1 (ADR-093): the measurement ledger's keys. Locations (an optional tree per project: block, row, table,
   floor, chainage range), the components of a work item (with a hold point flag), how a work item is tracked (quantity,
   location, tag, tag+location) and its extra fields, the tag register, and the keys on each reported quantity (component,
   location, tag, extra). Weights are not here: they belong to project controls (ADR-093 owner addendum 2). Additive and
   re-entrant; existing work items stay one-component quantity items. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteMeasurement: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'site_locations'))) {
      await withStd(createTenantTable(db, 'site_locations')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('parent_id', UUID)
        .addColumn('code', 'varchar(60)', (c) => c.notNull())
        .addColumn('name', 'varchar(200)', (c) => c.notNull())
        .addColumn('kind', 'varchar(20)', (c) => c.notNull())
        .addColumn('seq', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('chain_from', sql`decimal(14,3)`)
        .addColumn('chain_to', sql`decimal(14,3)`)
        .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
        .addUniqueConstraint('uq_site_location_code', ['tenant_id', 'project_id', 'code'])).execute();
    }
    if (!(await hasTable(db, 'site_work_components'))) {
      await withStd(createTenantTable(db, 'site_work_components')
        .addColumn('work_item_id', UUID, (c) => c.notNull())
        .addColumn('code', 'varchar(40)', (c) => c.notNull())
        .addColumn('name', 'varchar(200)', (c) => c.notNull())
        .addColumn('hold_point', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('seq', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
        .addUniqueConstraint('uq_site_work_component', ['tenant_id', 'work_item_id', 'code'])).execute();
    }
    if (!(await hasColumn(db, 'site_work_items', 'tracked_by'))) await db.schema.alterTable('site_work_items').addColumn('tracked_by', 'varchar(16)', (c) => c.notNull().defaultTo('quantity')).execute();
    if (!(await hasColumn(db, 'site_work_items', 'extra_fields'))) await db.schema.alterTable('site_work_items').addColumn('extra_fields', 'json').execute();
    if (!(await hasTable(db, 'site_tags'))) {
      await withStd(createTenantTable(db, 'site_tags')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('work_item_id', UUID, (c) => c.notNull())
        .addColumn('tag', 'varchar(80)', (c) => c.notNull())
        .addColumn('tag_type', 'varchar(40)')
        .addColumn('location_id', UUID)
        .addColumn('doc_ref', 'varchar(120)')
        /* 'active' in the register; 'proposed' by a foreman, waiting for the technical office; 'void' */
        .addColumn('state', 'varchar(12)', (c) => c.notNull().defaultTo('active'))
        .addUniqueConstraint('uq_site_tag', ['tenant_id', 'project_id', 'tag'])).execute();
    }
    for (const [c, type] of [['component_id', UUID], ['location_id', UUID], ['tag_id', UUID]] as const) if (!(await hasColumn(db, 'site_report_quantities', c))) await db.schema.alterTable('site_report_quantities').addColumn(c, type).execute();
    if (!(await hasColumn(db, 'site_report_quantities', 'extra'))) await db.schema.alterTable('site_report_quantities').addColumn('extra', 'json').execute();
  },
  async down(db) {
    for (const c of ['extra', 'tag_id', 'location_id', 'component_id']) if (await hasColumn(db, 'site_report_quantities', c)) await db.schema.alterTable('site_report_quantities').dropColumn(c).execute();
    if (await hasTable(db, 'site_tags')) await db.schema.dropTable('site_tags').execute();
    for (const c of ['extra_fields', 'tracked_by']) if (await hasColumn(db, 'site_work_items', c)) await db.schema.alterTable('site_work_items').dropColumn(c).execute();
    for (const t of ['site_work_components', 'site_locations']) if (await hasTable(db, t)) await db.schema.dropTable(t).execute();
  },
};
