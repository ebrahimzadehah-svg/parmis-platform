/* Request-limit windows shared by every process of the API (kernel/rate-limit): on shared hosting Passenger runs and
   recycles several processes, so a counter in memory alone is split and forgotten (found on staging 1405/09/08).
   One row per limit, client address and minute; the address is kept only as part of a SHA-256 key, and rows are
   deleted minutes after their window ends. Control-plane metadata; additive. */
import type { Migration } from 'kysely';
import { INSTANT, TABLE_OPTIONS } from '@pax/db';

export const platformRateWindows: Migration = {
  async up(db) {
    await db.schema.createTable('plat_rate_windows')
      .addColumn('key_hash', 'binary(32)', (c) => c.notNull().primaryKey())
      .addColumn('hits', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('expires_at', INSTANT, (c) => c.notNull())
      .modifyEnd(TABLE_OPTIONS).execute();
    await db.schema.createIndex('ix_plat_rate_windows_expires').on('plat_rate_windows').columns(['expires_at']).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
