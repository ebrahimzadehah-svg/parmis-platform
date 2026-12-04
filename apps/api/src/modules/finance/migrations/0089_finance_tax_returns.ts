/* Finance, step F-7d (ADR-077): a company's mapping of statutory form lines to its accounts (overriding PAX's default)
   and the declaration drafts per fiscal year and form (adjustments with their reasons; the final one keeps a snapshot).
   Additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

export const financeTaxReturns: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_report_mappings')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('form', 'varchar(40)', (c) => c.notNull())
      .addColumn('line_key', 'varchar(80)', (c) => c.notNull())
      .addColumn('prefixes', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_fin_report_mapping', ['tenant_id', 'legal_entity_id', 'form', 'line_key'])).execute();
    await withStd(createTenantTable(db, 'fin_tax_returns')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('fiscal_year_id', UUID, (c) => c.notNull())
      .addColumn('form', 'varchar(40)', (c) => c.notNull())
      .addColumn('state', sql`enum('draft','final')`, (c) => c.notNull().defaultTo('draft'))
      .addColumn('adjustments', 'json', (c) => c.notNull())
      .addColumn('snapshot', 'json')
      .addColumn('finalized_by', UUID)
      .addColumn('finalized_at', INSTANT)
      .addUniqueConstraint('uq_fin_tax_return', ['tenant_id', 'legal_entity_id', 'fiscal_year_id', 'form'])).execute();
  },
  async down(db) { await db.schema.dropTable('fin_tax_returns').execute(); await db.schema.dropTable('fin_report_mappings').execute(); },
};
