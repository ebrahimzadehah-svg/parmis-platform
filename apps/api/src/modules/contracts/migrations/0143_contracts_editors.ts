/* F-11a2 (internal audit CT-03): a certificate remembers everyone who prepared, edited or submitted it; none of them
   approves it. Additive; re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsEditors: Migration = {
  async up(db) { if (!(await hasColumn(db, 'con_certificates', 'editors'))) await db.schema.alterTable('con_certificates').addColumn('editors', 'json').execute(); },
  async down(db) { if (await hasColumn(db, 'con_certificates', 'editors')) await db.schema.alterTable('con_certificates').dropColumn('editors').execute(); },
};
