/* Incident categories (docs/modules/hse-quality.md 4; the owner's request, 1405/09/06): an amputation or a permanent
   disability puts an injury in category 1 whatever its days; the category itself is computed, never stored. Additive. */
import type { Migration } from 'kysely';

export const hseCategory: Migration = {
  async up(db) {
    await db.schema.alterTable('hse_incidents').addColumn('permanent', 'boolean', (c) => c.notNull().defaultTo(false)).execute();
  },
};
