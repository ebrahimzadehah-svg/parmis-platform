/* ADR-025: the risk (risk management and process safety) business module joins the catalogue, honestly coming-soon. */
import type { Migration } from 'kysely';

export const platformRiskModule: Migration = {
  async up(db) {
    await db.insertInto('plat_modules').values({ key: 'risk', kind: 'business', availability: 'coming-soon', sold: true })
      .onDuplicateKeyUpdate({ key: 'risk' }).execute();
  },
  async down() {},
};
