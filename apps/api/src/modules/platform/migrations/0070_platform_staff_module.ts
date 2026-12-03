/* ADR-056: staff services (the leave register) are a shared service of every company, not sold, like forms and the
   library (DEF-024: every module of the build is in the catalogue). Additive and repeatable. */
import type { Migration } from 'kysely';

export const platformStaffModule: Migration = {
  async up(db) {
    await db.insertInto('plat_modules').values({ key: 'staff', kind: 'shared-service', availability: 'ga', sold: false })
      .onDuplicateKeyUpdate({ kind: 'shared-service', sold: false }).execute();
  },
  async down() {},
};
