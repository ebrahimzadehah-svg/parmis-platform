/* Finance, step F-3a (ADR-066): parties, tax and deduction codes, sales and purchase invoices and credit notes (issued:
   permanent, numbered gap-free per series and fiscal year, one system voucher each), and allocations of treasury
   receipts and payments to invoices. A party's bank change waits for a second person. Additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

const amount = sql`decimal(24,4)`;

export const financeInvoicing: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_parties')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(20)', (c) => c.notNull())
      .addColumn('name', 'varchar(300)', (c) => c.notNull())
      .addColumn('role', sql`enum('customer','supplier','both')`, (c) => c.notNull())
      .addColumn('national_id', 'varchar(40)').addColumn('economic_code', 'varchar(40)').addColumn('siret', 'varchar(20)').addColumn('vat_no', 'varchar(30)')
      .addColumn('iban', 'varchar(40)')
      .addColumn('pending_iban', 'varchar(40)').addColumn('pending_by', UUID).addColumn('pending_at', INSTANT)
      .addColumn('payment_days', 'integer', (c) => c.notNull().defaultTo(30))
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addUniqueConstraint('uq_fin_party', ['tenant_id', 'legal_entity_id', 'code'])).execute();
    await withStd(createTenantTable(db, 'fin_tax_codes')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(20)', (c) => c.notNull())
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('kind', sql`enum('tax','deduction')`, (c) => c.notNull())
      .addColumn('rate', sql`decimal(9,4)`, (c) => c.notNull())
      .addColumn('sales_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('purchase_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('base', sql`enum('net','gross')`, (c) => c.notNull())
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addColumn('draft', 'boolean', (c) => c.notNull().defaultTo(true))
      .addUniqueConstraint('uq_fin_tax_code', ['tenant_id', 'legal_entity_id', 'code'])).execute();
    await withStd(createTenantTable(db, 'fin_invoices')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('kind', sql`enum('sales','purchase')`, (c) => c.notNull())
      .addColumn('credit', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('credit_of', UUID)
      .addColumn('fiscal_year_id', UUID)
      .addColumn('number', 'integer')
      .addColumn('state', sql`enum('draft','issued')`, (c) => c.notNull())
      .addColumn('party_code', 'varchar(20)', (c) => c.notNull())
      .addColumn('party_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('date', 'date', (c) => c.notNull())
      .addColumn('due_date', 'date', (c) => c.notNull())
      .addColumn('reference', 'varchar(120)')
      .addColumn('description', 'varchar(500)')
      .addColumn('lines', 'json', (c) => c.notNull())
      .addColumn('deductions', 'json', (c) => c.notNull())
      .addColumn('totals', 'json', (c) => c.notNull())
      .addColumn('payable', amount, (c) => c.notNull())
      .addColumn('voucher_id', UUID)
      .addColumn('issued_by', UUID).addColumn('issued_at', INSTANT)
      .addUniqueConstraint('uq_fin_invoice_no', ['tenant_id', 'legal_entity_id', 'fiscal_year_id', 'kind', 'credit', 'number'])).execute();
    await db.schema.createIndex('ix_fin_invoices_party').on('fin_invoices').columns(['tenant_id', 'legal_entity_id', 'party_code', 'state']).execute();
    await withStd(createTenantTable(db, 'fin_invoice_series')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('fiscal_year_id', UUID, (c) => c.notNull())
      .addColumn('series', 'varchar(20)', (c) => c.notNull())
      .addColumn('last_number', 'integer', (c) => c.notNull().defaultTo(0))
      .addUniqueConstraint('uq_fin_invoice_series', ['tenant_id', 'legal_entity_id', 'fiscal_year_id', 'series'])).execute();
    await withStd(createTenantTable(db, 'fin_allocations')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('txn_id', UUID, (c) => c.notNull())
      .addColumn('invoice_id', UUID, (c) => c.notNull())
      .addColumn('amount', amount, (c) => c.notNull())).execute();
    await db.schema.createIndex('ix_fin_alloc_invoice').on('fin_allocations').columns(['tenant_id', 'invoice_id']).execute();
    await db.schema.createIndex('ix_fin_alloc_txn').on('fin_allocations').columns(['tenant_id', 'txn_id']).execute();
  },
  async down(db) { for (const t of ['fin_allocations', 'fin_invoice_series', 'fin_invoices', 'fin_tax_codes', 'fin_parties']) await db.schema.dropTable(t).execute(); },
};
