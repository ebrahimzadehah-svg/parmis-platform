/* Finance, step F-4c (ADR-069): amortization schedules (prepaid expenses and deferred income) and the periods already
   booked (one voucher each, never twice). Additive. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

export const financeAmortization: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_amortizations')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('kind', sql`enum('expense','income')`, (c) => c.notNull())
      .addColumn('description', 'varchar(300)', (c) => c.notNull())
      .addColumn('total', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('periods', 'integer', (c) => c.notNull())
      .addColumn('start_date', 'date', (c) => c.notNull())
      .addColumn('balance_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('result_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('details', 'json', (c) => c.notNull())
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))).execute();
    await withStd(createTenantTable(db, 'fin_amortization_lines')
      .addColumn('amortization_id', UUID, (c) => c.notNull())
      .addColumn('idx', 'integer', (c) => c.notNull())
      .addColumn('period_end', 'date', (c) => c.notNull())
      .addColumn('amount', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('voucher_id', UUID, (c) => c.notNull())
      .addUniqueConstraint('uq_fin_amortization_line', ['tenant_id', 'amortization_id', 'idx'])).execute();
  },
  async down(db) { await db.schema.dropTable('fin_amortization_lines').execute(); await db.schema.dropTable('fin_amortizations').execute(); },
};
