/* F-9d (TR-22, TR-25): loans borrowed (bank loans and facilities) and lent (staff loans, sales in instalments), each
   with its schedule of instalments, paid or collected one by one with interest and any late penalty. Additive (two new
   tables); each step is skipped when already done. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const amount = sql`decimal(24,4)`;
const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const financeLoans: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'fin_loans'))) {
      await withStd(createTenantTable(db, 'fin_loans')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('direction', sql`enum('borrowed','lent')`, (c) => c.notNull())
        .addColumn('kind', sql`enum('bank','employee','sales','other')`, (c) => c.notNull())
        .addColumn('number', 'varchar(60)', (c) => c.notNull())
        .addColumn('lender', 'varchar(200)')
        .addColumn('party_code', 'varchar(20)')
        .addColumn('treasury_id', UUID, (c) => c.notNull())
        .addColumn('principal', amount, (c) => c.notNull())
        .addColumn('rate', sql`decimal(7,4)`, (c) => c.notNull())
        .addColumn('method', sql`enum('annuity','equal-principal','flat')`, (c) => c.notNull())
        .addColumn('instalments', 'smallint', (c) => c.notNull())
        .addColumn('every_months', 'smallint', (c) => c.notNull())
        .addColumn('start_on', 'date', (c) => c.notNull())
        .addColumn('first_due', 'date', (c) => c.notNull())
        .addColumn('principal_account', 'varchar(20)', (c) => c.notNull())
        .addColumn('interest_account', 'varchar(20)', (c) => c.notNull())
        .addColumn('penalty_account', 'varchar(20)', (c) => c.notNull())
        .addColumn('disbursed', 'boolean', (c) => c.notNull())
        .addColumn('state', sql`enum('active','settled')`, (c) => c.notNull())
        .addColumn('voucher_id', UUID)
        .addColumn('description', 'varchar(500)')
        .addUniqueConstraint('uq_fin_loan_number', ['tenant_id', 'legal_entity_id', 'direction', 'number'])).execute();
    }
    if (!(await hasTable(db, 'fin_loan_instalments'))) {
      await withStd(createTenantTable(db, 'fin_loan_instalments')
        .addColumn('loan_id', UUID, (c) => c.notNull())
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('seq', 'smallint', (c) => c.notNull())
        .addColumn('due_on', 'date', (c) => c.notNull())
        .addColumn('principal', amount, (c) => c.notNull())
        .addColumn('interest', amount, (c) => c.notNull())
        .addColumn('state', sql`enum('open','paid','waived')`, (c) => c.notNull())
        .addColumn('paid_on', 'date')
        .addColumn('paid_interest', amount)
        .addColumn('penalty', amount)
        .addColumn('voucher_id', UUID)
        .addUniqueConstraint('uq_fin_loan_inst', ['tenant_id', 'loan_id', 'seq'])).execute();
      await db.schema.createIndex('ix_fin_loan_inst_due').on('fin_loan_instalments').columns(['tenant_id', 'legal_entity_id', 'state', 'due_on']).execute();
    }
  },
  async down(db) { for (const t of ['fin_loan_instalments', 'fin_loans']) if (await hasTable(db, t)) await db.schema.dropTable(t).execute(); },
};
