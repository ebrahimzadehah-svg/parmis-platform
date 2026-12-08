/* F-9g (AUD-008 TR-11, TR-24): a cheque event records the external ownership status of a cheque an endorsee gives back
   (confirmed in the Sayad system, pending, or not applicable for a legacy cheque); a guarantee keeps what is demanded
   on it and not yet settled. Additive; each step is skipped when done. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const financeChequeGuaranteeSteps: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'fin_cheque_events', 'ownership'))) await sql`ALTER TABLE fin_cheque_events ADD COLUMN ownership varchar(20)`.execute(db);
    if (!(await hasColumn(db, 'fin_guarantees', 'demanded'))) await sql`ALTER TABLE fin_guarantees ADD COLUMN demanded decimal(24,4) NOT NULL DEFAULT 0`.execute(db);
    if (!(await hasColumn(db, 'fin_guarantee_events', 'collateral_used'))) await sql`ALTER TABLE fin_guarantee_events ADD COLUMN collateral_used decimal(24,4)`.execute(db);
  },
  async down(db) {
    for (const [t, c] of [['fin_cheque_events', 'ownership'], ['fin_guarantees', 'demanded'], ['fin_guarantee_events', 'collateral_used']] as const) if (await hasColumn(db, t, c)) await db.schema.alterTable(t).dropColumn(c).execute();
  },
};
