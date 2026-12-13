/* F-11b (ADR-093; PROGRESS-TO-PAYMENT.md §2.3-4): the site column of a certificate is frozen when it is submitted: what each
   linked line's rule billed from the site up to the period end, with a hash, so a day approved or an acceptance recorded
   later never changes a certificate already sent (it goes to the next one). Additive and re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsSiteSnapshot: Migration = {
  async up(db) { if (!(await hasColumn(db, 'con_certificates', 'site_snapshot'))) await db.schema.alterTable('con_certificates').addColumn('site_snapshot', 'json').execute(); },
  async down(db) { if (await hasColumn(db, 'con_certificates', 'site_snapshot')) await db.schema.alterTable('con_certificates').dropColumn('site_snapshot').execute(); },
};
