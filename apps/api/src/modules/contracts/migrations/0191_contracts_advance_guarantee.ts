/* R-3 (F-11bc-refinements.md §3.1): an advance installment names the guarantee in finance (TR-24) that backs it. Additive,
   re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID } from '@pax/db';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsAdvanceGuarantee: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'con_advances', 'guarantee_id'))) await db.schema.alterTable('con_advances').addColumn('guarantee_id', UUID).execute();
  },
  async down(db) {
    if (await hasColumn(db, 'con_advances', 'guarantee_id')) await db.schema.alterTable('con_advances').dropColumn('guarantee_id').execute();
  },
};
