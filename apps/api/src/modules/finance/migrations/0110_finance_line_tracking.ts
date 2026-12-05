/* F-8 GL-05: a tracking number and date on each voucher line (a cheque, a bill of lading, a contract instalment…), so the
   lines of one matter can be followed across vouchers and their balance seen. Additive: two nullable columns and an index;
   a run stopped half-way is finished by running it again. */
import { sql, type Kysely, type Migration } from 'kysely';

const has = async (db: Kysely<any>, q: ReturnType<typeof sql<{ n: number }>>) => Number((await q.execute(db)).rows[0]?.n ?? 0) > 0;

export const financeLineTracking: Migration = {
  async up(db) {
    if (!(await has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fin_voucher_lines' AND COLUMN_NAME = 'follow_no'`))) {
      await db.schema.alterTable('fin_voucher_lines').addColumn('follow_no', 'varchar(40)').execute();
    }
    if (!(await has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fin_voucher_lines' AND COLUMN_NAME = 'follow_date'`))) {
      await db.schema.alterTable('fin_voucher_lines').addColumn('follow_date', 'date').execute();
    }
    if (!(await has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fin_voucher_lines' AND INDEX_NAME = 'ix_fin_lines_follow'`))) {
      await db.schema.createIndex('ix_fin_lines_follow').on('fin_voucher_lines').columns(['tenant_id', 'legal_entity_id', 'follow_no']).execute();
    }
  },
};
