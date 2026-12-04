/* Finance, step F-6b (ADR-072): exchange rates entered per currency and date, and the revaluations made (their date,
   rates, gain and loss accounts and voucher). Additive. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

export const financeFxRevaluation: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_rates')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('currency', 'char(3)', (c) => c.notNull())
      .addColumn('date', 'date', (c) => c.notNull())
      .addColumn('rate', sql`decimal(24,10)`, (c) => c.notNull())
      .addColumn('source', 'varchar(200)')
      .addUniqueConstraint('uq_fin_rate', ['tenant_id', 'legal_entity_id', 'currency', 'date'])).execute();
    await withStd(createTenantTable(db, 'fin_revaluations')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('date', 'date', (c) => c.notNull())
      .addColumn('rates', 'json', (c) => c.notNull())
      .addColumn('gain_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('loss_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('voucher_id', UUID, (c) => c.notNull())
      .addColumn('lines', 'integer', (c) => c.notNull())).execute();
  },
  async down(db) { await db.schema.dropTable('fin_revaluations').execute(); await db.schema.dropTable('fin_rates').execute(); },
};
