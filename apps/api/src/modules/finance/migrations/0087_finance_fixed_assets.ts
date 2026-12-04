/* Finance, step F-6c (ADR-073): the register of fixed assets (accounts, cost, residual value, method and life or rate,
   the date it enters service and the period depreciation starts) and the depreciation booked per asset and period
   (each once). Additive. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

export const financeFixedAssets: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_assets')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('category', 'varchar(100)')
      .addColumn('asset_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('accumulated_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('expense_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('details', 'json', (c) => c.notNull())
      .addColumn('cost', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('residual', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('method', sql`enum('straight','declining')`, (c) => c.notNull())
      .addColumn('life_months', 'integer')
      .addColumn('rate', sql`decimal(9,4)`)
      .addColumn('in_service', 'date', (c) => c.notNull())
      .addColumn('start_rule', sql`enum('same','next')`, (c) => c.notNull().defaultTo('same'))
      .addColumn('state', sql`enum('active','disposed')`, (c) => c.notNull().defaultTo('active'))
      .addColumn('disposed_on', 'date')
      .addColumn('disposal_voucher_id', UUID)
      .addUniqueConstraint('uq_fin_asset_code', ['tenant_id', 'legal_entity_id', 'code'])).execute();
    await withStd(createTenantTable(db, 'fin_asset_depreciation')
      .addColumn('asset_id', UUID, (c) => c.notNull())
      .addColumn('idx', 'integer', (c) => c.notNull())
      .addColumn('period_end', 'date', (c) => c.notNull())
      .addColumn('amount', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('voucher_id', UUID, (c) => c.notNull())
      .addUniqueConstraint('uq_fin_asset_depreciation', ['tenant_id', 'asset_id', 'period_end'])).execute();
  },
  async down(db) { await db.schema.dropTable('fin_asset_depreciation').execute(); await db.schema.dropTable('fin_assets').execute(); },
};
