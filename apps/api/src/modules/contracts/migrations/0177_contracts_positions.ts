/* F-11b (PROGRESS-TO-PAYMENT.md §4.4): revenue by the output method, chosen per contract by the company's accountant
   ('billing', the default, books revenue with each certificate; 'output' adds each period the change of the contract
   asset or liability, A − D). Each period's position is kept with its voucher, so the next books only the difference.
   Additive, re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsPositions: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'con_contracts', 'revenue_method'))) await db.schema.alterTable('con_contracts').addColumn('revenue_method', 'varchar(10)', (c) => c.notNull().defaultTo('billing')).execute();
    if (!(await hasTable(db, 'con_positions'))) {
      await withStd(createTenantTable(db, 'con_positions')
        .addColumn('contract_id', UUID, (c) => c.notNull())
        .addColumn('period_end', 'date', (c) => c.notNull())
        .addColumn('asset', sql`decimal(20,4)`, (c) => c.notNull())
        .addColumn('liability', sql`decimal(20,4)`, (c) => c.notNull())
        .addColumn('voucher_id', UUID)).execute();
      await db.schema.createIndex('ux_con_position').on('con_positions').columns(['tenant_id', 'contract_id', 'period_end']).unique().execute();
    }
  },
  async down(db) {
    if (await hasTable(db, 'con_positions')) await db.schema.dropTable('con_positions').execute();
    if (await hasColumn(db, 'con_contracts', 'revenue_method')) await db.schema.alterTable('con_contracts').dropColumn('revenue_method').execute();
  },
};
