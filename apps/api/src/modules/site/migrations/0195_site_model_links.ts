/* Work fronts WF-4e (docs/research/rnd/WORK-FRONTS-WF4.md §11): the link from a tag to its object in the project's 3D
   model: the object's identifier per tag, and the project's viewer address with {ref} where the identifier goes.
   Additive: two new tables. */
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
  },
  async down(db) { for (const t of ['site_model_settings', 'site_model_links']) await db.schema.dropTable(t).ifExists().execute(); },
};
