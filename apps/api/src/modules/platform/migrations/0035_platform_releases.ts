/* Release history for the owner console (ADR-043 console): every release the API or console process started with,
   when it was first and last seen, and how many times it booted. Control-plane metadata only; additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, TABLE_OPTIONS } from '@pax/db';

export const platformReleases: Migration = {
  async up(db) {
    await db.schema.createTable('plat_releases')
      .addColumn('release_id', 'varchar(80)', (c) => c.notNull())
      .addColumn('app', sql`enum('api','console')`, (c) => c.notNull())
      .addColumn('node', 'varchar(20)', (c) => c.notNull())
      .addColumn('modules', 'json', (c) => c.notNull())
      .addColumn('first_boot_at', INSTANT, (c) => c.notNull())
      .addColumn('last_boot_at', INSTANT, (c) => c.notNull())
      .addColumn('boots', 'integer', (c) => c.notNull().defaultTo(1))
      .addPrimaryKeyConstraint('pk_plat_releases', ['release_id', 'app'])
      .modifyEnd(TABLE_OPTIONS).execute();
    await db.schema.createIndex('ix_plat_releases_first').on('plat_releases').columns(['first_boot_at']).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
