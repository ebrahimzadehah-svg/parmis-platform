/* Work fronts WF-4d (docs/research/rnd/WORK-FRONTS-WF4.md §10): plates and profiles. The cut list of a work (parts by
   mark: a profile section and length, or a plate thickness and width × height, with grade and quantity) kept as
   revisions; the project's stock sizes, kerf and shortest usable remnant (project data); the cutting plans, prepared by
   one person and approved by another. Additive: three new tables. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;
const mm = sql`decimal(10,1)`;

export const siteSteel: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'site_steel_parts'))) {
      await withStd(createTenantTable(db, 'site_steel_parts')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('work_item_id', UUID, (c) => c.notNull())
        .addColumn('revision', 'integer', (c) => c.notNull())
        .addColumn('mark', 'varchar(60)', (c) => c.notNull())
        .addColumn('kind', 'varchar(8)', (c) => c.notNull())
        .addColumn('section', 'varchar(40)', (c) => c.notNull())
        .addColumn('grade', 'varchar(20)')
        .addColumn('length', mm)
        .addColumn('w', mm)
        .addColumn('h', mm)
        .addColumn('qty', 'integer', (c) => c.notNull())
        .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))).execute();
      await db.schema.createIndex('ix_site_steel_parts_work').on('site_steel_parts').columns(['tenant_id', 'project_id', 'work_item_id']).execute();
    }
    if (!(await hasTable(db, 'site_steel_settings'))) await withStd(createTenantTable(db, 'site_steel_settings')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('kerf', mm, (c) => c.notNull())
      .addColumn('min_remnant', mm, (c) => c.notNull())
      .addColumn('bar_length', mm, (c) => c.notNull())
      .addColumn('sheet_w', mm, (c) => c.notNull())
      .addColumn('sheet_h', mm, (c) => c.notNull())
      .addColumn('plate_kerf', mm, (c) => c.notNull())
      .addUniqueConstraint('uq_site_steel_settings', ['tenant_id', 'project_id'])).execute();
    if (!(await hasTable(db, 'site_steel_plans'))) await withStd(createTenantTable(db, 'site_steel_plans')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('work_item_id', UUID, (c) => c.notNull())
      .addColumn('revision', 'integer', (c) => c.notNull())
      .addColumn('parts_revision', 'integer', (c) => c.notNull())
      .addColumn('state', 'varchar(10)', (c) => c.notNull())
      .addColumn('plan', 'json', (c) => c.notNull())
      .addColumn('prepared_by', UUID, (c) => c.notNull())
      .addColumn('approved_by', UUID)
      .addColumn('approved_at', sql`datetime(3)`)
      .addUniqueConstraint('uq_site_steel_plan_rev', ['tenant_id', 'project_id', 'work_item_id', 'revision'])).execute();
  },
  async down(db) { for (const t of ['site_steel_plans', 'site_steel_settings', 'site_steel_parts']) await db.schema.dropTable(t).ifExists().execute(); },
};
