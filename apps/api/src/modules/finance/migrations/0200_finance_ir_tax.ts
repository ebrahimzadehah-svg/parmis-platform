/* F-12 (ADR-098; docs/research/rnd/F-12-iran-tax.md): Iranian tax and statutory. The tax settings of a legal entity
   (F-12 switched on, the company type for the legal reserve, the goods or service ID for contract invoices); the
   company's own dated rates beside the library's; the buyer type, postal code, branch of a party and whether a supplier
   is outside the tax system; an invoice outside the system or excluded from the quarterly file, with its reason; the
   purchase inbox imported from the tax system with its pairing and decision; the quarterly filings (VAT return,
   transactions file) as drafts with adjustments and a frozen snapshot when final; the seal tracking code of each year's
   books and the history of the electronic books exports with their fingerprint. Additive and repeatable. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

const amount = sql`decimal(24,4)`;
const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const financeIrTax: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'fin_tax_settings'))) await withStd(createTenantTable(db, 'fin_tax_settings')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('enabled', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('company_type', 'varchar(30)')
      .addColumn('default_item_id', 'varchar(13)')
      .addColumn('seller_legal_id', 'varchar(11)')
      .addColumn('economic_code', 'varchar(20)')
      .addUniqueConstraint('uq_fin_tax_settings', ['tenant_id', 'legal_entity_id'])).execute();
    if (!(await hasTable(db, 'fin_tax_rates'))) await withStd(createTenantTable(db, 'fin_tax_rates')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(20)', (c) => c.notNull())
      .addColumn('rate', sql`decimal(9,4)`, (c) => c.notNull())
      .addColumn('valid_from', 'date', (c) => c.notNull())
      .addColumn('reason', 'varchar(500)', (c) => c.notNull())
      .addUniqueConstraint('uq_fin_tax_rate', ['tenant_id', 'legal_entity_id', 'code', 'valid_from'])).execute();
    for (const [c, t] of [['buyer_type', 'varchar(20)'], ['postal_code', 'varchar(10)'], ['branch_code', 'varchar(10)']] as const) if (!(await hasColumn(db, 'fin_parties', c))) await db.schema.alterTable('fin_parties').addColumn(c, sql.raw(t)).execute();
    if (!(await hasColumn(db, 'fin_parties', 'outside_system'))) await db.schema.alterTable('fin_parties').addColumn('outside_system', 'boolean', (c) => c.notNull().defaultTo(false)).execute();
    if (!(await hasColumn(db, 'fin_invoices', 'tax_scope'))) await db.schema.alterTable('fin_invoices').addColumn('tax_scope', 'varchar(10)').execute();
    if (!(await hasColumn(db, 'fin_invoices', 'tax_scope_reason'))) await db.schema.alterTable('fin_invoices').addColumn('tax_scope_reason', 'varchar(300)').execute();
    if (!(await hasTable(db, 'fin_tax_inbox'))) {
      await withStd(createTenantTable(db, 'fin_tax_inbox')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('tax_number', 'varchar(30)', (c) => c.notNull())
        .addColumn('seller_id', 'varchar(20)', (c) => c.notNull())
        .addColumn('seller_name', 'varchar(300)')
        .addColumn('doc_type', 'smallint', (c) => c.notNull())
        .addColumn('issue_date', 'date', (c) => c.notNull())
        .addColumn('net', amount, (c) => c.notNull())
        .addColumn('vat', amount, (c) => c.notNull())
        .addColumn('reply_due', 'date')
        .addColumn('invoice_id', UUID)
        .addColumn('match_kind', 'varchar(20)', (c) => c.notNull())
        .addColumn('suggestion', 'varchar(20)', (c) => c.notNull())
        .addColumn('decision', 'varchar(10)')
        .addColumn('reason', 'varchar(500)')
        .addColumn('decided_by', UUID).addColumn('decided_at', INSTANT)
        .addColumn('history', 'json', (c) => c.notNull())
        .addUniqueConstraint('uq_fin_tax_inbox', ['tenant_id', 'legal_entity_id', 'tax_number'])).execute();
      await db.schema.createIndex('ix_fin_tax_inbox_invoice').on('fin_tax_inbox').columns(['tenant_id', 'invoice_id']).execute();
    }
    if (!(await hasTable(db, 'fin_tax_filings'))) await withStd(createTenantTable(db, 'fin_tax_filings')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('form', 'varchar(30)', (c) => c.notNull())
      .addColumn('period', 'varchar(10)', (c) => c.notNull())
      .addColumn('state', sql`enum('draft','final')`, (c) => c.notNull())
      .addColumn('adjustments', 'json', (c) => c.notNull())
      .addColumn('snapshot', 'json')
      .addColumn('finalized_by', UUID).addColumn('finalized_at', INSTANT)
      .addUniqueConstraint('uq_fin_tax_filing', ['tenant_id', 'legal_entity_id', 'form', 'period'])).execute();
    if (!(await hasTable(db, 'fin_legal_books'))) await withStd(createTenantTable(db, 'fin_legal_books')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('fiscal_year_id', UUID, (c) => c.notNull())
      .addColumn('seal_code', 'varchar(60)', (c) => c.notNull())
      .addColumn('sealed_on', 'date', (c) => c.notNull())
      .addColumn('note', 'varchar(300)')
      .addUniqueConstraint('uq_fin_legal_books', ['tenant_id', 'legal_entity_id', 'fiscal_year_id'])).execute();
    if (!(await hasTable(db, 'fin_book_exports'))) await withStd(createTenantTable(db, 'fin_book_exports')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('period_from', 'date', (c) => c.notNull())
      .addColumn('period_to', 'date', (c) => c.notNull())
      .addColumn('layout', 'varchar(40)', (c) => c.notNull())
      .addColumn('fingerprint', 'char(64)', (c) => c.notNull())
      .addColumn('row_count', 'integer', (c) => c.notNull())).execute();
  },
  async down(db) {
    for (const t of ['fin_book_exports', 'fin_legal_books', 'fin_tax_filings', 'fin_tax_inbox', 'fin_tax_rates', 'fin_tax_settings']) if (await hasTable(db, t)) await db.schema.dropTable(t).execute();
    for (const c of ['tax_scope_reason', 'tax_scope']) if (await hasColumn(db, 'fin_invoices', c)) await db.schema.alterTable('fin_invoices').dropColumn(c).execute();
    for (const c of ['outside_system', 'branch_code', 'postal_code', 'buyer_type']) if (await hasColumn(db, 'fin_parties', c)) await db.schema.alterTable('fin_parties').dropColumn(c).execute();
  },
};
