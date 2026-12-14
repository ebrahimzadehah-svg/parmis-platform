/* R-3 and C-07 (F-11bc-refinements.md §3.1): the advance installments of a contract. An installment is planned (amount,
   due date, condition), then invoiced by someone other than who planned it: its voucher by role and its invoice in
   finance (R-6), paid or received through finance's payment requests and allocation. What is paid by a period's end
   caps the advance the certificates recover. Additive, re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsAdvances: Migration = {
  async up(db) {
    if (await hasTable(db, 'con_advances')) return;
    await withStd(createTenantTable(db, 'con_advances')
      .addColumn('contract_id', UUID, (c) => c.notNull())
      .addColumn('number', 'integer', (c) => c.notNull())
      .addColumn('amount', sql`decimal(20,4)`, (c) => c.notNull())
      .addColumn('due_date', 'date', (c) => c.notNull())
      .addColumn('condition_text', 'varchar(300)')
      .addColumn('state', 'varchar(10)', (c) => c.notNull().defaultTo('planned'))
      .addColumn('voucher_id', UUID)
      .addColumn('invoiced_by', UUID)
      .addColumn('invoiced_at', sql`datetime(3)`)).execute();
    await db.schema.createIndex('ux_con_advance').on('con_advances').columns(['tenant_id', 'contract_id', 'number']).unique().execute();
  },
  async down(db) {
    if (await hasTable(db, 'con_advances')) await db.schema.dropTable('con_advances').execute();
  },
};
