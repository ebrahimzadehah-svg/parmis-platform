/* Work fronts WF-4e (docs/research/rnd/WORK-FRONTS-WF4.md §11): the link from a tag to its object in the project's 3D
   model: the object's identifier per tag, and the project's viewer address with {ref} where the identifier goes.
   AUD-RD #24: the test attempts and the reinstatement items. Additive: four new tables. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteModelLinks: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'site_model_links'))) await withStd(createTenantTable(db, 'site_model_links')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('tag_id', UUID, (c) => c.notNull())
      .addColumn('model_ref', 'varchar(120)', (c) => c.notNull())
      .addUniqueConstraint('uq_site_model_link', ['tenant_id', 'project_id', 'tag_id'])).execute();
    if (!(await hasTable(db, 'site_model_settings'))) await withStd(createTenantTable(db, 'site_model_settings')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('viewer_url', 'varchar(500)', (c) => c.notNull())
      .addUniqueConstraint('uq_site_model_settings', ['tenant_id', 'project_id'])).execute();
    /* AUD-RD #24: each pressure-test attempt kept (a failed one is never overwritten), and the temporary items of a pack
       (blinds, removed valves, spools) to put back and verify before the pack is released for service */
    if (!(await hasTable(db, 'site_test_attempts'))) await withStd(createTenantTable(db, 'site_test_attempts')
      .addColumn('pack_id', UUID, (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      .addColumn('bar', sql`decimal(8,2)`, (c) => c.notNull())
      .addColumn('minutes', 'integer', (c) => c.notNull())
      .addColumn('gauge_ref', 'varchar(80)', (c) => c.notNull())
      .addColumn('calib_ref', 'varchar(80)', (c) => c.notNull())
      .addColumn('passed', 'boolean', (c) => c.notNull())
      .addColumn('tested_on', 'date', (c) => c.notNull())
      .addColumn('tested_by', UUID, (c) => c.notNull())
      .addUniqueConstraint('uq_site_test_attempt', ['tenant_id', 'pack_id', 'seq'])).execute();
    if (!(await hasTable(db, 'site_test_pack_items'))) await withStd(createTenantTable(db, 'site_test_pack_items')
      .addColumn('pack_id', UUID, (c) => c.notNull())
      .addColumn('ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('kind', 'varchar(20)', (c) => c.notNull())
      .addColumn('note', 'varchar(300)')
      .addColumn('reinstated_by', UUID)
      .addColumn('reinstated_on', 'date')
      .addColumn('verified_by', UUID)
      .addColumn('verified_on', 'date')
      .addUniqueConstraint('uq_site_test_pack_item', ['tenant_id', 'pack_id', 'ref'])).execute();
  },
  async down(db) { for (const t of ['site_test_pack_items', 'site_test_attempts', 'site_model_settings', 'site_model_links']) await db.schema.dropTable(t).ifExists().execute(); },
};
