/* C-08 (F-11bc-refinements.md §3.2 «روش»): how a deposit leaves: released to the party, set against a debt of the
   subcontractor, forfeited, or paid to social security for the subcontractor (note to article 38). The releases
   recorded before stay 'release'. Additive, re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsReleaseMethods: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'con_releases', 'method'))) await db.schema.alterTable('con_releases').addColumn('method', 'varchar(10)', (c) => c.notNull().defaultTo('release')).execute();
  },
  async down(db) {
    if (await hasColumn(db, 'con_releases', 'method')) await db.schema.alterTable('con_releases').dropColumn('method').execute();
  },
};
