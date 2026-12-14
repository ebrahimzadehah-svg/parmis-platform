/* C-09 (F-11bc-refinements.md §3.3): a certificate may be the final installment (a subcontractor's is not paid without
   a valid clearance of the same contract), and the clearances: recorded by who keeps the contract (date, letter, branch),
   approved by someone else. Additive, re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsClearances: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'con_certificates', 'final_installment'))) await db.schema.alterTable('con_certificates').addColumn('final_installment', 'boolean', (c) => c.notNull().defaultTo(false)).execute();
    if (!(await hasTable(db, 'con_clearances'))) {
      await withStd(createTenantTable(db, 'con_clearances')
        .addColumn('contract_id', UUID, (c) => c.notNull())
        .addColumn('number', 'integer', (c) => c.notNull())
        .addColumn('date', 'date', (c) => c.notNull())
        .addColumn('letter_ref', 'varchar(80)', (c) => c.notNull())
        .addColumn('branch', 'varchar(120)')
        .addColumn('note', 'varchar(300)')
        .addColumn('state', 'varchar(10)', (c) => c.notNull().defaultTo('recorded'))
        .addColumn('decision_note', 'varchar(500)')
        .addColumn('decided_by', UUID)
        .addColumn('decided_at', sql`datetime(3)`)).execute();
      await db.schema.createIndex('ux_con_clearance').on('con_clearances').columns(['tenant_id', 'contract_id', 'number']).unique().execute();
    }
  },
  async down(db) {
    if (await hasTable(db, 'con_clearances')) await db.schema.dropTable('con_clearances').execute();
    if (await hasColumn(db, 'con_certificates', 'final_installment')) await db.schema.alterTable('con_certificates').dropColumn('final_installment').execute();
  },
};
