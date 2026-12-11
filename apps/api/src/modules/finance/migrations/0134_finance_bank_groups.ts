/* F-9i (TR-15): many statement lines matched with many book lines as one group (same total), each line in at most one
   group; a statement line booked from the reconciliation keeps the voucher it made (booked once). Additive; each step
   is skipped when done. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const has = async (db: Kysely<any>, q: ReturnType<typeof sql<{ n: number }>>) => Number((await q.execute(db)).rows[0]?.n ?? 0) > 0;
const hasTable = (db: Kysely<any>, t: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`);
const hasColumn = (db: Kysely<any>, t: string, c: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`);

export const financeBankGroups: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'fin_bank_match_groups'))) {
      await withStd(createTenantTable(db, 'fin_bank_match_groups')
        .addColumn('treasury_id', UUID, (c) => c.notNull())
        .addColumn('total', sql`decimal(24,4)`, (c) => c.notNull())
        .addColumn('note', 'varchar(500)')).execute();
    }
    if (!(await hasTable(db, 'fin_bank_group_lines'))) {
      await withStd(createTenantTable(db, 'fin_bank_group_lines')
        .addColumn('group_id', UUID, (c) => c.notNull())
        .addColumn('side', sql`enum('statement','book')`, (c) => c.notNull())
        .addColumn('line_id', UUID, (c) => c.notNull())
        .addUniqueConstraint('uq_fin_bank_group_line', ['tenant_id', 'side', 'line_id'])).execute();
      await db.schema.createIndex('ix_fin_bank_group_lines').on('fin_bank_group_lines').columns(['tenant_id', 'group_id']).execute();
    }
    if (!(await hasColumn(db, 'fin_statement_lines', 'booked_voucher_id'))) await db.schema.alterTable('fin_statement_lines').addColumn('booked_voucher_id', UUID).execute();
  },
  async down(db) {
    for (const t of ['fin_bank_group_lines', 'fin_bank_match_groups']) if (await hasTable(db, t)) await db.schema.dropTable(t).execute();
    if (await hasColumn(db, 'fin_statement_lines', 'booked_voucher_id')) await db.schema.alterTable('fin_statement_lines').dropColumn('booked_voucher_id').execute();
  },
};
