/* Resources, assignments and overhead (PHASE6_PLAN 6.1 step PC-6; legacy rl2.js and the resource estimate). One table
   for the company's resource library (project_id empty: the price book a tender estimate and every project start from)
   and for each project's own resources (copied from the library or made in the project, library_id keeps the link).
   Five kinds: labor and equipment (counted per working day), material, subcontract and other (a quantity). Prices are
   per unit in the resource's currency. Assignments belong to the schedule and are rewritten with every schedule save. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const projectControlsResources: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'pc_resources')
      .addColumn('project_id', UUID)
      .addColumn('library_id', UUID)
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('kind', enumOf('labor', 'equipment', 'material', 'subcontract', 'other'), (c) => c.notNull())
      .addColumn('unit', 'varchar(20)', (c) => c.notNull())
      .addColumn('unit_price', sql`decimal(18,4)`)
      .addColumn('currency', 'char(3)', (c) => c.notNull())
      .addColumn('capacity', sql`decimal(12,3)`)
      .addColumn('group_name', 'varchar(100)')
      .addColumn('note', 'varchar(500)')
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0))).execute();
    await db.schema.createIndex('ix_pc_resources_project').on('pc_resources').columns(['tenant_id', 'project_id', 'code']).execute();

    await tenantForeignKey(createTenantTable(db, 'pc_resource_overheads')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('resource_id', UUID, (c) => c.notNull())
      .addColumn('units_per_day', sql`decimal(12,3)`, (c) => c.notNull())
      .addColumn('from_date', 'date')
      .addColumn('to_date', 'date')
      .addColumn('note', 'varchar(200)')
      .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0)), 'resource_id', 'pc_resources').execute();

    await tenantForeignKey(tenantForeignKey(createTenantTable(db, 'pc_assignments')
      .addColumn('schedule_id', UUID, (c) => c.notNull())
      .addColumn('activity_id', UUID, (c) => c.notNull())
      .addColumn('resource_id', UUID, (c) => c.notNull())
      .addColumn('units_per_day', sql`decimal(12,3)`)
      .addColumn('quantity', sql`decimal(18,4)`)
      .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0)), 'activity_id', 'pc_activities'), 'resource_id', 'pc_resources').execute();
    await db.schema.createIndex('ix_pc_assignments_schedule').on('pc_assignments').columns(['tenant_id', 'schedule_id']).execute();

    /* the contractor's own estimate of how long an activity really takes; resources are spread over it */
    await db.schema.alterTable('pc_activities').addColumn('internal_days', sql`decimal(10,2)`).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
