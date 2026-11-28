/* ADR-049: quality assurance and control is a module of its own, apart from health and safety. 'planned' until the
   owner releases it in the console (catalogue honesty, ADR-029); its code is built. Additive only. */
import type { Migration } from 'kysely';

export const platformQuality: Migration = {
  async up(db) {
    await db.insertInto('plat_modules').values({ key: 'quality', kind: 'business', availability: 'planned', sold: true, family_key: 'projects',
      name_i18n: JSON.stringify({ en: 'Quality Assurance and Control (QA/QC)', fr: 'Assurance et contrôle qualité (QA/QC)', fa: 'کنترل و تضمین کیفیت (QA/QC)' }), sort: 105 })
      .onDuplicateKeyUpdate({ key: 'quality' }).execute();
  },
  async down() {},
};
