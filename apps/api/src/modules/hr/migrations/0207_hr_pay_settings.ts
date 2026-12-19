/* F-077: the company's own payroll settings (one row per key): for now whether approved penalty forms are deducted from
   wages (Labour Code art. 45 allows no fine from wages, so it is off until the company turns it on, as the legacy
   setting was). Additive. */
import { type Migration } from 'kysely';
import { createTenantTable, withStd } from '@pax/db';

export const hrPaySettings: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'hr_pay_settings')
      .addColumn('setting_key', 'varchar(60)', (c) => c.notNull())
      .addColumn('value', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_hr_pay_setting', ['tenant_id', 'setting_key'])).execute();
  },
  async down() {},
};
