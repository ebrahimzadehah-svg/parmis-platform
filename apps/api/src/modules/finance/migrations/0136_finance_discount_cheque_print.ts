/* F-9j (TR-07, TR-14): the cash discounts granted or received on invoices (each with its voucher; it settles that part of
   the invoice); the cheque print layout of each bank (field positions in millimetres on the leaf). Additive. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const has = async (db: Kysely<any>, q: ReturnType<typeof sql<{ n: number }>>) => Number((await q.execute(db)).rows[0]?.n ?? 0) > 0;
const hasTable = (db: Kysely<any>, t: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`);
const hasColumn = (db: Kysely<any>, t: string, c: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`);

export const financeDiscountChequePrint: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'fin_invoice_discounts'))) {
      await withStd(createTenantTable(db, 'fin_invoice_discounts')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('invoice_id', UUID, (c) => c.notNull())
        .addColumn('date', 'date', (c) => c.notNull())
        .addColumn('amount', sql`decimal(24,4)`, (c) => c.notNull())
        .addColumn('account', 'varchar(20)', (c) => c.notNull())
        .addColumn('voucher_id', UUID, (c) => c.notNull())
        .addColumn('note', 'varchar(500)')).execute();
      await db.schema.createIndex('ix_fin_invoice_discounts').on('fin_invoice_discounts').columns(['tenant_id', 'invoice_id']).execute();
    }
    if (!(await hasColumn(db, 'fin_treasury_accounts', 'cheque_layout'))) await db.schema.alterTable('fin_treasury_accounts').addColumn('cheque_layout', 'json').execute();
  },
  async down(db) {
    if (await hasTable(db, 'fin_invoice_discounts')) await db.schema.dropTable('fin_invoice_discounts').execute();
    if (await hasColumn(db, 'fin_treasury_accounts', 'cheque_layout')) await db.schema.alterTable('fin_treasury_accounts').dropColumn('cheque_layout').execute();
  },
};
