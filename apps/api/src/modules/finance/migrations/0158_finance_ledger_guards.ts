/* Ledger audit F-1/F-8 (A-01, A-03): who changed a voucher's lines besides its author (editors, for the self-posting
   rule), and at most one live reversal per voucher: a stored column holding reverses_id while the reversal is not void,
   with a unique index on it (a voided mirror of reverseVoucher frees its original for a later one). Additive and
   re-entrant. If a voucher already has two live reversals (the race A-01 fixes), the index is not created and the
   migration names them, so they are corrected by hand first; nothing else waits for it. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasIndex = async (db: Kysely<any>, t: string, i: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND INDEX_NAME = ${i}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const financeLedgerGuards: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'fin_vouchers', 'editors'))) await db.schema.alterTable('fin_vouchers').addColumn('editors', 'json').execute();
    if (!(await hasColumn(db, 'fin_vouchers', 'live_reverses_id'))) await sql`ALTER TABLE fin_vouchers ADD COLUMN live_reverses_id binary(16) AS (IF(state <> 'void', reverses_id, NULL)) PERSISTENT`.execute(db);
    if (!(await hasIndex(db, 'fin_vouchers', 'uq_fin_voucher_live_reversal'))) {
      const dup = (await sql<{ n: number }>`SELECT COUNT(*) AS n FROM (SELECT tenant_id, live_reverses_id FROM fin_vouchers WHERE live_reverses_id IS NOT NULL GROUP BY tenant_id, live_reverses_id HAVING COUNT(*) > 1) d`.execute(db)).rows[0]?.n ?? 0;
      if (Number(dup) > 0) console.warn(`0158: ${dup} voucher(s) have two live reversals; the unique index waits until they are corrected`);
      else await sql`CREATE UNIQUE INDEX uq_fin_voucher_live_reversal ON fin_vouchers (tenant_id, live_reverses_id)`.execute(db);
    }
  },
  async down(db) {
    if (await hasIndex(db, 'fin_vouchers', 'uq_fin_voucher_live_reversal')) await sql`DROP INDEX uq_fin_voucher_live_reversal ON fin_vouchers`.execute(db);
    for (const c of ['live_reverses_id', 'editors']) if (await hasColumn(db, 'fin_vouchers', c)) await db.schema.alterTable('fin_vouchers').dropColumn(c).execute();
  },
};
