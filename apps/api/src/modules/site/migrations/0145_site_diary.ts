/* Site S-3b (ADR-091; research SITE-DAILY-REPORT §8): the site diary, timed entries of the day (instructions written or
   oral, visitors, client inspections, weather losses, handover of a work front, other events). Each entry keeps who wrote
   it and when; it cannot change once its day is approved (a contemporaneous record, as delay claims require). Additive. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteDiary: Migration = {
  async up(db) {
    if (await hasTable(db, 'site_diary_entries')) return;
    await withStd(createTenantTable(db, 'site_diary_entries')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('day_id', UUID, (c) => c.notNull())
      .addColumn('at', INSTANT, (c) => c.notNull())
      .addColumn('kind', 'varchar(16)', (c) => c.notNull())
      .addColumn('text', 'varchar(4000)', (c) => c.notNull())
      .addColumn('party', 'varchar(200)')
      .addColumn('reference', 'varchar(120)')
      .addColumn('author', UUID, (c) => c.notNull())).execute();
    await db.schema.createIndex('ix_site_diary_day').on('site_diary_entries').columns(['tenant_id', 'day_id', 'at']).execute();
  },
  async down(db) { if (await hasTable(db, 'site_diary_entries')) await db.schema.dropTable('site_diary_entries').execute(); },
};
