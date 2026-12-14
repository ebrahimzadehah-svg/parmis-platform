/* R-6 (docs/research/rnd/F-11bc-refinements.md): an invoice another module's document is in finance (an approved
   contract certificate, the client's correction of it) keeps where it comes from: module, type and key, unique per legal
   entity, so it is made once and the contract finds its invoice. Such an invoice has no voucher of its own (it points
   at the certificate's). Additive: three nullable columns and a unique index (NULLs do not collide). */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasIndex = async (db: Kysely<any>, t: string, i: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND INDEX_NAME = ${i}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const financeInvoiceSource: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'fin_invoices', 'source_module'))) await db.schema.alterTable('fin_invoices').addColumn('source_module', 'varchar(20)').execute();
    if (!(await hasColumn(db, 'fin_invoices', 'source_type'))) await db.schema.alterTable('fin_invoices').addColumn('source_type', 'varchar(30)').execute();
    if (!(await hasColumn(db, 'fin_invoices', 'source_key'))) await db.schema.alterTable('fin_invoices').addColumn('source_key', 'varchar(80)').execute();
    if (!(await hasIndex(db, 'fin_invoices', 'uq_fin_invoice_source'))) await sql`CREATE UNIQUE INDEX uq_fin_invoice_source ON fin_invoices (tenant_id, legal_entity_id, source_module, source_type, source_key)`.execute(db);
  },
  async down(db) {
    if (await hasIndex(db, 'fin_invoices', 'uq_fin_invoice_source')) await sql`DROP INDEX uq_fin_invoice_source ON fin_invoices`.execute(db);
    for (const c of ['source_key', 'source_type', 'source_module']) if (await hasColumn(db, 'fin_invoices', c)) await db.schema.alterTable('fin_invoices').dropColumn(c).execute();
  },
};
