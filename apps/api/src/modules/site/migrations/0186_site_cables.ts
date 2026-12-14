/* Work fronts WF-3 (docs/research/rnd/WORK-FRONTS.md §6): the cable schedule of a project and its cutting. A cable is a
   tag of a work measured by tag (site_tags) with its ends, size (an inventory item kept by drum), route and design
   length; each import is a revision with what it changed; a package's cutting plan is prepared, then approved by another
   person, which reserves the length on each drum; a cut records its drum, the printed marks and the length. Additive:
   three new tables. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const len = sql`decimal(12,3)`;
const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteCables: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'site_cable_revisions'))) await withStd(createTenantTable(db, 'site_cable_revisions')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('work_item_id', UUID, (c) => c.notNull())
      .addColumn('revision', 'integer', (c) => c.notNull())
      .addColumn('doc_ref', 'varchar(120)')
      .addColumn('rows_count', 'integer', (c) => c.notNull())
      .addColumn('rules', 'json', (c) => c.notNull())
      .addColumn('diff', 'json')
      .addColumn('warnings', 'json')
      .addUniqueConstraint('uq_site_cable_rev', ['tenant_id', 'project_id', 'work_item_id', 'revision'])).execute();
    if (!(await hasTable(db, 'site_cables'))) {
      await withStd(createTenantTable(db, 'site_cables')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('work_item_id', UUID, (c) => c.notNull())
        .addColumn('tag_id', UUID, (c) => c.notNull())
        .addColumn('tag', 'varchar(80)', (c) => c.notNull())
        .addColumn('from_ref', 'varchar(80)')
        .addColumn('to_ref', 'varchar(80)')
        .addColumn('size', 'varchar(40)', (c) => c.notNull())
        .addColumn('item_id', UUID)
        .addColumn('route', 'varchar(300)')
        .addColumn('system_ref', 'varchar(80)')
        .addColumn('design', len, (c) => c.notNull())
        .addColumn('cut_length', len, (c) => c.notNull())
        .addColumn('revision', 'integer', (c) => c.notNull())
        .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
        .addColumn('state', 'varchar(10)', (c) => c.notNull().defaultTo('planned'))
        .addColumn('unit_id', UUID)
        .addColumn('actual', len)
        .addColumn('marks_before', len)
        .addColumn('marks_after', len)
        .addColumn('typed_reason', 'varchar(300)')
        .addColumn('cut_on', 'date')
        .addColumn('cut_by', UUID)
        .addColumn('issue_document_id', UUID)
        .addColumn('red', 'boolean', (c) => c.notNull().defaultTo(false))
        .addUniqueConstraint('uq_site_cables_tag', ['tenant_id', 'tag_id'])).execute();
      await db.schema.createIndex('ix_site_cables_work').on('site_cables').columns(['tenant_id', 'project_id', 'work_item_id']).execute();
    }
    if (!(await hasTable(db, 'site_cut_plans'))) await withStd(createTenantTable(db, 'site_cut_plans')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('package_id', UUID, (c) => c.notNull())
      .addColumn('revision', 'integer', (c) => c.notNull())
      .addColumn('state', 'varchar(10)', (c) => c.notNull())
      .addColumn('plan', 'json', (c) => c.notNull())
      .addColumn('reservations', 'json')
      .addColumn('prepared_by', UUID, (c) => c.notNull())
      .addColumn('approved_by', UUID)
      .addColumn('approved_at', sql`datetime(3)`)
      .addColumn('reason', 'varchar(500)')
      .addUniqueConstraint('uq_site_cut_plan_rev', ['tenant_id', 'package_id', 'revision'])).execute();
  },
  async down(db) { for (const t of ['site_cut_plans', 'site_cables', 'site_cable_revisions']) await db.schema.dropTable(t).ifExists().execute(); },
};
