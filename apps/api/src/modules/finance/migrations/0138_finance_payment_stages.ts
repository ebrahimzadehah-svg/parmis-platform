/* F-9k (TR-28): a payment request paid in instalments (each batch takes part of it), held and released, and the bank's
   balance checked before a batch (overridden only with a reason). The lines of each batch get their own table, the
   batches made so far are copied into it (a request in a batch: one line of its whole amount) and the paid requests
   keep their amount as paid. Additive; each step is skipped when done. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const has = async (db: Kysely<any>, q: ReturnType<typeof sql<{ n: number }>>) => Number((await q.execute(db)).rows[0]?.n ?? 0) > 0;
const hasTable = (db: Kysely<any>, t: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`);
const hasColumn = (db: Kysely<any>, t: string, c: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`);

export const financePaymentStages: Migration = {
  async up(db) {
    const cols: [string, string][] = [['paid_amount', 'decimal(24,4) NOT NULL DEFAULT 0'], ['held', 'boolean NOT NULL DEFAULT 0'], ['hold_reason', 'varchar(500)']];
    for (const [c, type] of cols) if (!(await hasColumn(db, 'fin_payment_requests', c))) await sql.raw(`ALTER TABLE fin_payment_requests ADD COLUMN ${c} ${type}`).execute(db);
    if (!(await hasColumn(db, 'fin_payment_batches', 'override_reason'))) await sql`ALTER TABLE fin_payment_batches ADD COLUMN override_reason varchar(500)`.execute(db);
    if (!(await hasTable(db, 'fin_payment_batch_lines'))) {
      await withStd(createTenantTable(db, 'fin_payment_batch_lines')
        .addColumn('batch_id', UUID, (c) => c.notNull())
        .addColumn('request_id', UUID, (c) => c.notNull())
        .addColumn('amount', sql`decimal(24,4)`, (c) => c.notNull())
        .addColumn('txn_id', UUID)
        .addUniqueConstraint('uq_fin_payment_batch_line', ['tenant_id', 'batch_id', 'request_id'])).execute();
      await db.schema.createIndex('ix_fin_payment_batch_lines_req').on('fin_payment_batch_lines').columns(['tenant_id', 'request_id']).execute();
    }
    /* the batches made so far: one line per request, its whole amount, its payment when paid. Each step does only what is
       missing, so a run stopped half way is completed by the next (F-9l, AU-13) */
    await sql`INSERT INTO fin_payment_batch_lines (tenant_id, id, batch_id, request_id, amount, txn_id, created_at, created_by, updated_at, updated_by, version)
      SELECT p.tenant_id, UNHEX(REPLACE(UUID(), '-', '')), p.batch_id, p.id, p.amount, p.txn_id, p.created_at, p.created_by, p.updated_at, p.updated_by, 1 FROM fin_payment_requests p
      WHERE p.batch_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM fin_payment_batch_lines l WHERE l.tenant_id = p.tenant_id AND l.batch_id = p.batch_id AND l.request_id = p.id)`.execute(db);
    await sql`UPDATE fin_payment_requests SET paid_amount = amount WHERE state = 'paid' AND paid_amount = 0`.execute(db);
  },
  async down(db) {
    if (await hasTable(db, 'fin_payment_batch_lines')) await db.schema.dropTable('fin_payment_batch_lines').execute();
    for (const c of ['paid_amount', 'held', 'hold_reason']) if (await hasColumn(db, 'fin_payment_requests', c)) await db.schema.alterTable('fin_payment_requests').dropColumn(c).execute();
    if (await hasColumn(db, 'fin_payment_batches', 'override_reason')) await db.schema.alterTable('fin_payment_batches').dropColumn('override_reason').execute();
  },
};
