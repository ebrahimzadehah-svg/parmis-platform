/* Equipment (internal audit EQP-R3): a safety permission starts on the day it was granted, so hours before it are not
   covered. Additive: one nullable column. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const equipmentPermitFrom: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'eqp_machines', 'permit_from'))) await db.schema.alterTable('eqp_machines').addColumn('permit_from', 'date').execute();
  },
  async down(db) {
    await db.schema.alterTable('eqp_machines').dropColumn('permit_from').execute();
  },
};
