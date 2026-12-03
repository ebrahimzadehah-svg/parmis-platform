/* Monthly time records (ADR-059, H-3): a person's month approved (its summary kept as approved) and the company's month
   locked. Unlocking is recorded with its reason. Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, INSTANT, UUID, withStd } from '@pax/db';

export const hrMonths: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'hr_month_sheets')
      .addColumn('person_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('month', 'char(7)', (c) => c.notNull())
      .addColumn('summary', 'json', (c) => c.notNull())
      .addColumn('approved_by', UUID, (c) => c.notNull())
      .addColumn('approved_at', INSTANT, (c) => c.notNull())
      .addUniqueConstraint('uq_hr_month_sheet', ['tenant_id', 'person_ref', 'month'])).execute();
    await withStd(createTenantTable(db, 'hr_month_locks')
      .addColumn('month', 'char(7)', (c) => c.notNull())
      .addColumn('state', sql`enum('locked','unlocked')`, (c) => c.notNull())
      .addColumn('locked_by', UUID)
      .addColumn('locked_at', INSTANT)
      .addColumn('unlock_reason', 'varchar(500)')
      .addUniqueConstraint('uq_hr_month_lock', ['tenant_id', 'month'])).execute();
  },
  async down(db) { await db.schema.dropTable('hr_month_locks').execute(); await db.schema.dropTable('hr_month_sheets').execute(); },
};
