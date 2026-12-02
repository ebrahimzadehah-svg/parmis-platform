/* ADR-054: the library is a shared service of every company (S-1), not sold: it is in the base of every entitlement,
   as workflow and forms are, so the modules that depend on it (quality) stay entitled. Additive and repeatable. */
import type { Migration } from 'kysely';

export const platformLibraryModule: Migration = {
  async up(db) {
    await db.insertInto('plat_modules').values({ key: 'library', kind: 'shared-service', availability: 'ga', sold: false })
      .onDuplicateKeyUpdate({ kind: 'shared-service', sold: false }).execute();
  },
  async down() {},
};
