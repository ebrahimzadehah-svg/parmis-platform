/* F-9l (internal audit of F-9j/F-9k): French books get the cash-discount accounts 665/665000 (Escomptes accordés) and
   765/765000 (Escomptes obtenus) when missing (AU-03); a cheque counts its prints and keeps the last (AU-11); a payment
   request keeps who released its hold, who then may not pay it (AU-14). Additive; each step does only what is missing. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID } from '@pax/db';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

const FR_DISCOUNT: [string, string, 'debit' | 'credit'][] = [['665', 'Escomptes accordés', 'debit'], ['665000', 'Escomptes accordés', 'debit'], ['765', 'Escomptes obtenus', 'credit'], ['765000', 'Escomptes obtenus', 'credit']];

export const financeAuditFixes: Migration = {
  async up(db) {
    for (const [code, name, nature] of FR_DISCOUNT) {
      await sql`INSERT INTO fin_accounts (tenant_id, id, legal_entity_id, code, name, nature, kind, active, created_at, updated_at, version)
        SELECT b.tenant_id, UNHEX(REPLACE(UUID(), '-', '')), b.legal_entity_id, ${code}, ${name}, ${nature}, 'result', 1, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1 FROM fin_books b
        WHERE b.standard = 'fr' AND NOT EXISTS (SELECT 1 FROM fin_accounts a WHERE a.tenant_id = b.tenant_id AND a.legal_entity_id = b.legal_entity_id AND a.code = ${code})`.execute(db);
    }
    for (const [c, type] of [['print_count', 'integer NOT NULL DEFAULT 0'], ['printed_at', 'datetime(3)'], ['printed_payee', 'varchar(200)']] as const) if (!(await hasColumn(db, 'fin_cheques', c))) await sql.raw(`ALTER TABLE fin_cheques ADD COLUMN ${c} ${type}`).execute(db);
    if (!(await hasColumn(db, 'fin_payment_requests', 'released_by'))) await db.schema.alterTable('fin_payment_requests').addColumn('released_by', UUID).execute();
  },
  async down(db) {
    for (const c of ['print_count', 'printed_at', 'printed_payee']) if (await hasColumn(db, 'fin_cheques', c)) await db.schema.alterTable('fin_cheques').dropColumn(c).execute();
    if (await hasColumn(db, 'fin_payment_requests', 'released_by')) await db.schema.alterTable('fin_payment_requests').dropColumn('released_by').execute();
  },
};
