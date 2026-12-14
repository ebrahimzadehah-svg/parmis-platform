/* Work fronts WF-2 (docs/research/rnd/WORK-FRONTS.md §7): the norms of a project's works, man-hours per cell of a work
   and part, with a factor for the conditions (height, weather). A norm marked sample is shown as such: PAX never passes
   a number off as a standard. One norm per work and part (the part empty: the whole work). Additive: one new table. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteNorms: Migration = {
  async up(db) {
    if (await hasTable(db, 'site_norms')) return;
    await withStd(createTenantTable(db, 'site_norms')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('work_item_id', UUID, (c) => c.notNull())
      .addColumn('component_id', UUID)
      /* the part as a key: '-' for the whole work, so the unique index holds (NULLs repeat in MariaDB) */
      .addColumn('component_key', 'varchar(36)', (c) => c.notNull())
      .addColumn('mh_per_cell', sql`decimal(10,3)`, (c) => c.notNull())
      .addColumn('factor', sql`decimal(5,3)`, (c) => c.notNull().defaultTo(1))
      .addColumn('sample', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('note', 'varchar(300)')
      .addUniqueConstraint('uq_site_norms_part', ['tenant_id', 'project_id', 'work_item_id', 'component_key'])).execute();
  },
  async down(db) { await db.schema.dropTable('site_norms').ifExists().execute(); },
};
