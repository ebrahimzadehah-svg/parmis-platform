/* F-9f (TR-03, AUD-008 POS-03, POS-06): a card settlement may be reversed (its state, the day and reason, the voucher
   that reverses it) and keeps the cutoff day its receipts were picked by. Additive; each step is skipped when done. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID } from '@pax/db';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const financePosReversal: Migration = {
  async up(db) {
    const cols: [string, string][] = [['state', "enum('active','reversed') NOT NULL DEFAULT 'active'"], ['cutoff', 'date'], ['reversed_on', 'date'], ['reverse_reason', 'varchar(500)']];
    for (const [c, type] of cols) if (!(await hasColumn(db, 'fin_pos_settlements', c))) await sql.raw(`ALTER TABLE fin_pos_settlements ADD COLUMN ${c} ${type}`).execute(db);
    if (!(await hasColumn(db, 'fin_pos_settlements', 'reversal_voucher_id'))) await db.schema.alterTable('fin_pos_settlements').addColumn('reversal_voucher_id', UUID).execute();
  },
  async down(db) {
    for (const c of ['state', 'cutoff', 'reversed_on', 'reverse_reason', 'reversal_voucher_id']) if (await hasColumn(db, 'fin_pos_settlements', c)) await db.schema.alterTable('fin_pos_settlements').dropColumn(c).execute();
  },
};
