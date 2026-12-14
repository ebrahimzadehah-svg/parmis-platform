/* F-11b (ADR-093; PROGRESS-TO-PAYMENT.md §2.2, §4.3): the client's decision on an approved certificate. For money the
   client's figure (D) wins: its lines, the result recomputed on them and the correction voucher of the difference are kept
   on the certificate, and the next certificate starts from them. Each line cut (C − D) opens a dispute with its reason,
   the basis of a later claim or correction. Physical progress never follows the client's figure. Additive, re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsClientDecision: Migration = {
  async up(db) {
    for (const [c, type] of [['client_lines', 'json'], ['client_result', 'json'], ['client_ref', 'varchar(120)'], ['client_voucher_id', UUID], ['client_decided_by', UUID], ['client_decided_at', INSTANT]] as const) {
      if (!(await hasColumn(db, 'con_certificates', c))) await db.schema.alterTable('con_certificates').addColumn(c, type as never).execute();
    }
    if (!(await hasTable(db, 'con_disputes'))) {
      await withStd(createTenantTable(db, 'con_disputes')
        .addColumn('contract_id', UUID, (c) => c.notNull())
        .addColumn('certificate_id', UUID, (c) => c.notNull())
        .addColumn('item_code', 'varchar(40)', (c) => c.notNull())
        .addColumn('claimed', sql`decimal(20,6)`, (c) => c.notNull())
        .addColumn('certified', sql`decimal(20,6)`, (c) => c.notNull())
        .addColumn('amount', sql`decimal(20,4)`, (c) => c.notNull())
        .addColumn('reason', 'varchar(1000)', (c) => c.notNull())
        /* open → resolved (agreed later, a later certificate carries it) or withdrawn (we accept the cut) */
        .addColumn('state', 'varchar(12)', (c) => c.notNull().defaultTo('open'))
        .addColumn('resolution', 'varchar(1000)')).execute();
    }
  },
  async down(db) {
    if (await hasTable(db, 'con_disputes')) await db.schema.dropTable('con_disputes').execute();
    for (const c of ['client_decided_at', 'client_decided_by', 'client_voucher_id', 'client_ref', 'client_result', 'client_lines']) if (await hasColumn(db, 'con_certificates', c)) await db.schema.alterTable('con_certificates').dropColumn(c).execute();
  },
};
