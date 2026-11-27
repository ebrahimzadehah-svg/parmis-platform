/* Site and daily reports, step S-1 (docs/modules/site.md 3; DATA_MODEL 6-2). Report units (phase × discipline) with
   their reporters and approvers, the list of works, the daily reports (content checked by the shared engine, a number
   given on the first sending, an approval request of the workflow engine) and the reported quantities (for what is left
   of each work and the progress of the schedule). Photos are files of the documents service. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const siteCore: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'site_report_units')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('unit_key', 'varchar(20)', (c) => c.notNull())
      .addColumn('name', 'varchar(120)', (c) => c.notNull())
      .addColumn('phase', enumOf('O', 'G', 'E', 'P', 'C'), (c) => c.notNull())
      .addColumn('discipline', 'varchar(60)')
      .addColumn('sections', 'json')
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addUniqueConstraint('uq_site_report_units_key', ['tenant_id', 'project_id', 'unit_key'])).execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'site_unit_members')
      .addColumn('unit_id', UUID, (c) => c.notNull())
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('user_id', UUID, (c) => c.notNull())
      .addColumn('role', enumOf('reporter', 'approver'), (c) => c.notNull())
      .addUniqueConstraint('uq_site_unit_members', ['tenant_id', 'unit_id', 'user_id', 'role'])), 'unit_id', 'site_report_units').execute();
    await db.schema.createIndex('ix_site_unit_members_user').on('site_unit_members').columns(['tenant_id', 'user_id']).execute();

    await withStd(createTenantTable(db, 'site_work_items')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('unit_id', UUID)
      .addColumn('number', 'varchar(40)', (c) => c.notNull())
      .addColumn('title', 'varchar(300)', (c) => c.notNull())
      .addColumn('measure_unit', 'varchar(20)', (c) => c.notNull())
      /* null: a lump work, reported as done or not */
      .addColumn('quantity', sql`decimal(20,4)`)
      .addColumn('activity_id', UUID)
      .addColumn('weight', sql`decimal(12,4)`, (c) => c.notNull().defaultTo(1))
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addUniqueConstraint('uq_site_work_items_number', ['tenant_id', 'project_id', 'number'])).execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'site_daily_reports')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('legal_entity_id', UUID)
      .addColumn('org_unit_id', UUID)
      .addColumn('unit_id', UUID, (c) => c.notNull())
      .addColumn('report_date', 'date', (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      .addColumn('number', 'varchar(60)')
      .addColumn('status', enumOf('draft', 'submitted', 'approved', 'returned', 'cancelled'), (c) => c.notNull())
      .addColumn('revision', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('author_user_id', UUID, (c) => c.notNull())
      .addColumn('request_id', UUID)
      .addColumn('content', 'json', (c) => c.notNull())
      .addColumn('people', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('man_hours', sql`decimal(12,2)`, (c) => c.notNull().defaultTo(0))
      .addColumn('stoppage_hours', sql`decimal(8,2)`, (c) => c.notNull().defaultTo(0))
      .addColumn('submitted_at', INSTANT)
      .addColumn('approved_at', INSTANT)
      .addColumn('return_reason', 'varchar(1000)')
      .addColumn('cancel_reason', 'varchar(1000)')
      .addUniqueConstraint('uq_site_daily_reports_day', ['tenant_id', 'unit_id', 'report_date', 'seq'])), 'unit_id', 'site_report_units').execute();
    await db.schema.createIndex('ix_site_daily_reports_project').on('site_daily_reports').columns(['tenant_id', 'project_id', 'report_date']).execute();
    await db.schema.createIndex('ix_site_daily_reports_request').on('site_daily_reports').columns(['tenant_id', 'request_id']).execute();

    await tenantForeignKey(createTenantTable(db, 'site_report_quantities')
      .addColumn('report_id', UUID, (c) => c.notNull())
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('work_item_id', UUID, (c) => c.notNull())
      .addColumn('quantity', sql`decimal(20,4)`, (c) => c.notNull())
      .addColumn('done', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('report_date', 'date', (c) => c.notNull())
      .addColumn('status', enumOf('draft', 'submitted', 'approved', 'returned', 'cancelled'), (c) => c.notNull()), 'report_id', 'site_daily_reports').execute();
    await db.schema.createIndex('ix_site_report_quantities_item').on('site_report_quantities').columns(['tenant_id', 'work_item_id', 'status']).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
