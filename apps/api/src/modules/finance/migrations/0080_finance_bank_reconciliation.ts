/* Finance, step F-2b (ADR-065): bank reconciliation. Imported statement lines of each bank (a line kept once: its key is
   stable across re-imports) and one-to-one matches with posted voucher lines of that bank. Additive. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

export const financeBankReconciliation: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_statement_imports')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('treasury_id', UUID, (c) => c.notNull())
      .addColumn('file_name', 'varchar(200)', (c) => c.notNull())
      .addColumn('mapping', 'json', (c) => c.notNull())
      .addColumn('summary', 'json', (c) => c.notNull())).execute();
    await withStd(createTenantTable(db, 'fin_statement_lines')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('treasury_id', UUID, (c) => c.notNull())
      .addColumn('import_id', UUID, (c) => c.notNull())
      .addColumn('line', 'integer', (c) => c.notNull())
      .addColumn('date', 'date', (c) => c.notNull())
      .addColumn('amount', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('description', 'varchar(300)')
      .addColumn('reference', 'varchar(120)')
      .addColumn('key_hash', 'char(64)', (c) => c.notNull())
      .addUniqueConstraint('uq_fin_statement_line', ['tenant_id', 'treasury_id', 'key_hash'])).execute();
    await db.schema.createIndex('ix_fin_statement_date').on('fin_statement_lines').columns(['tenant_id', 'treasury_id', 'date']).execute();
    await withStd(createTenantTable(db, 'fin_bank_matches')
      .addColumn('treasury_id', UUID, (c) => c.notNull())
      .addColumn('statement_line_id', UUID, (c) => c.notNull())
      .addColumn('voucher_line_id', UUID, (c) => c.notNull())
      .addColumn('method', sql`enum('auto','manual')`, (c) => c.notNull())
      .addUniqueConstraint('uq_fin_match_statement', ['tenant_id', 'statement_line_id'])
      .addUniqueConstraint('uq_fin_match_book', ['tenant_id', 'voucher_line_id'])).execute();
  },
  async down(db) { for (const t of ['fin_bank_matches', 'fin_statement_lines', 'fin_statement_imports']) await db.schema.dropTable(t).execute(); },
};
