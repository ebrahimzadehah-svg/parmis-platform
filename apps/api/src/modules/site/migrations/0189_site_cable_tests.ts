/* Work fronts WF-3d (docs/research/rnd/WORK-FRONTS.md §6.7, §9.5): from pulling to the test. The cable settings of a work
   measured by tag say which of its parts is the insulation test and the project's acceptance (least megaohms, least test
   voltage: the project's specification, never a number in the code); each test of a cable is recorded with its
   readings, the lowest, the limit it was judged against and its result. Additive: two new tables. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteCableTests: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'site_cable_settings'))) await withStd(createTenantTable(db, 'site_cable_settings')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('work_item_id', UUID, (c) => c.notNull())
      .addColumn('test_component_id', UUID)
      .addColumn('insulation_min', sql`decimal(12,3)`)
      .addColumn('test_voltage', 'integer')
      .addColumn('source', 'varchar(200)')
      .addUniqueConstraint('uq_site_cable_settings', ['tenant_id', 'project_id', 'work_item_id'])).execute();
    if (!(await hasTable(db, 'site_cable_tests'))) {
      await withStd(createTenantTable(db, 'site_cable_tests')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('cable_id', UUID, (c) => c.notNull())
        .addColumn('tag', 'varchar(80)', (c) => c.notNull())
        .addColumn('kind', 'varchar(20)', (c) => c.notNull())
        .addColumn('voltage', 'integer', (c) => c.notNull())
        .addColumn('readings', 'json', (c) => c.notNull())
        .addColumn('lowest', sql`decimal(14,3)`, (c) => c.notNull())
        .addColumn('limit_min', sql`decimal(12,3)`, (c) => c.notNull())
        .addColumn('limit_voltage', 'integer', (c) => c.notNull())
        .addColumn('result', 'varchar(4)', (c) => c.notNull())
        .addColumn('instrument', 'varchar(120)')
        .addColumn('note', 'varchar(500)')
        .addColumn('tested_on', 'date', (c) => c.notNull())
        .addColumn('tested_by', UUID, (c) => c.notNull())).execute();
      await db.schema.createIndex('ix_site_cable_tests_cable').on('site_cable_tests').columns(['tenant_id', 'cable_id', 'created_at']).execute();
    }
  },
  async down(db) { for (const t of ['site_cable_tests', 'site_cable_settings']) await db.schema.dropTable(t).ifExists().execute(); },
};
