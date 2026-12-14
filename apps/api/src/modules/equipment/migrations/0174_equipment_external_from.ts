/* E-09 audit EXT-02: a hire term starts on a day; a period is priced only from it, so a term changed mid-period never
   receives again the hours the previous term already received. Existing terms keep no start (the whole period).
   Additive: one column. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const equipmentExternalFrom: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'eqp_external_terms', 'from_day'))) await db.schema.alterTable('eqp_external_terms').addColumn('from_day', 'date').execute();
    if (!(await hasColumn(db, 'eqp_external_terms', 'to_day'))) await db.schema.alterTable('eqp_external_terms').addColumn('to_day', 'date').execute();
  },
  async down(db) {
    for (const c of ['to_day', 'from_day']) if (await hasColumn(db, 'eqp_external_terms', c)) await db.schema.alterTable('eqp_external_terms').dropColumn(c).execute();
  },
};
