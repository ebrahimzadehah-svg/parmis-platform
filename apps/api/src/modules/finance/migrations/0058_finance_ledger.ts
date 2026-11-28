/* Finance, step F-1 (ADR-050; FINANCE_DESIGN.md): the book of each legal entity (standard, calendar, currency), its chart
   of accounts and floating details, fiscal years and periods, vouchers and their lines. A posted voucher is permanent:
   its lines are never changed, a correction is its reversal. Amounts DECIMAL(24,4), rates DECIMAL(24,10). Additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

const amount = sql`decimal(24,4)`;

export const financeLedger: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_books')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('standard', sql`enum('ir','fr')`, (c) => c.notNull())
      .addColumn('calendar', sql`enum('persian','gregorian')`, (c) => c.notNull())
      .addColumn('currency', 'char(3)', (c) => c.notNull())
      .addColumn('decimals', 'integer', (c) => c.notNull())
      .addColumn('result_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('detail_titles', 'json')
      .addUniqueConstraint('uq_fin_books_entity', ['tenant_id', 'legal_entity_id'])).execute();

    await withStd(createTenantTable(db, 'fin_accounts')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(20)', (c) => c.notNull())
      .addColumn('name', 'varchar(300)', (c) => c.notNull())
      .addColumn('nature', sql`enum('debit','credit','either')`, (c) => c.notNull())
      .addColumn('kind', sql`enum('balance','result','memo')`, (c) => c.notNull())
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addColumn('details', 'json')
      .addColumn('currency', 'char(3)')
      .addUniqueConstraint('uq_fin_accounts_code', ['tenant_id', 'legal_entity_id', 'code'])).execute();

    await withStd(createTenantTable(db, 'fin_details')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(20)', (c) => c.notNull())
      .addColumn('name', 'varchar(300)', (c) => c.notNull())
      .addColumn('type', sql`enum('party','bank','project','unit','cost-center','employee','asset','other')`, (c) => c.notNull())
      .addColumn('ref_id', UUID)
      .addColumn('national_id', 'varchar(40)')
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addUniqueConstraint('uq_fin_details_code', ['tenant_id', 'legal_entity_id', 'code'])).execute();

    await withStd(createTenantTable(db, 'fin_fiscal_years')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('year', 'integer', (c) => c.notNull())
      .addColumn('starts_on', 'date', (c) => c.notNull())
      .addColumn('ends_on', 'date', (c) => c.notNull())
      .addColumn('state', sql`enum('open','closed')`, (c) => c.notNull())
      .addColumn('last_number', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('last_draft', 'integer', (c) => c.notNull().defaultTo(0))
      .addUniqueConstraint('uq_fin_years', ['tenant_id', 'legal_entity_id', 'year'])).execute();
    await withStd(createTenantTable(db, 'fin_periods')
      .addColumn('fiscal_year_id', UUID, (c) => c.notNull())
      .addColumn('no', 'integer', (c) => c.notNull())
      .addColumn('starts_on', 'date', (c) => c.notNull())
      .addColumn('ends_on', 'date', (c) => c.notNull())
      .addColumn('state', sql`enum('open','closed')`, (c) => c.notNull())
      .addColumn('closed_by', UUID).addColumn('closed_at', INSTANT)
      .addUniqueConstraint('uq_fin_periods', ['tenant_id', 'fiscal_year_id', 'no'])).execute();

    await withStd(createTenantTable(db, 'fin_vouchers')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('fiscal_year_id', UUID, (c) => c.notNull())
      .addColumn('number', 'integer')
      .addColumn('draft_no', 'integer', (c) => c.notNull())
      .addColumn('date', 'date', (c) => c.notNull())
      .addColumn('description', 'varchar(1000)')
      .addColumn('reference', 'varchar(120)')
      .addColumn('state', sql`enum('note','draft','checked','posted','void')`, (c) => c.notNull())
      .addColumn('kind', sql`enum('manual','opening','closing','reversal','system')`, (c) => c.notNull())
      .addColumn('source_module', 'varchar(40)').addColumn('source_type', 'varchar(40)').addColumn('source_key', 'varchar(120)')
      .addColumn('reverses_id', UUID).addColumn('reversed_by_id', UUID)
      .addColumn('author', UUID, (c) => c.notNull())
      .addColumn('checked_by', UUID).addColumn('checked_at', INSTANT)
      .addColumn('posted_by', UUID).addColumn('posted_at', INSTANT)
      .addColumn('total', amount, (c) => c.notNull().defaultTo(0))
      .addColumn('history', 'json')
      .addUniqueConstraint('uq_fin_voucher_number', ['tenant_id', 'fiscal_year_id', 'number'])
      .addUniqueConstraint('uq_fin_voucher_source', ['tenant_id', 'legal_entity_id', 'source_module', 'source_type', 'source_key'])).execute();
    await db.schema.createIndex('ix_fin_vouchers_date').on('fin_vouchers').columns(['tenant_id', 'legal_entity_id', 'state', 'date']).execute();

    await createTenantTable(db, 'fin_voucher_lines')
      .addColumn('voucher_id', UUID, (c) => c.notNull())
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      .addColumn('account', 'varchar(20)', (c) => c.notNull())
      .addColumn('d1', 'varchar(20)').addColumn('d2', 'varchar(20)').addColumn('d3', 'varchar(20)').addColumn('d4', 'varchar(20)')
      .addColumn('debit', amount, (c) => c.notNull().defaultTo(0))
      .addColumn('credit', amount, (c) => c.notNull().defaultTo(0))
      .addColumn('currency', 'char(3)')
      .addColumn('fx_amount', amount)
      .addColumn('rate', sql`decimal(24,10)`)
      .addColumn('description', 'varchar(500)')
      .execute();
    await db.schema.createIndex('ix_fin_lines_voucher').on('fin_voucher_lines').columns(['tenant_id', 'voucher_id', 'seq']).execute();
    await db.schema.createIndex('ix_fin_lines_account').on('fin_voucher_lines').columns(['tenant_id', 'legal_entity_id', 'account']).execute();
  },
};
