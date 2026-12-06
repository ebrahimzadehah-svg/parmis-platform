/* F-9c (TR-03, TR-17): card terminals and their settlements (a card receipt waits on the terminal's clearing account
   until the acquirer settles it into the bank, less a fee), and the netting of a party's receivable against its
   payable. Additive (three new tables, two nullable columns on treasury transactions); each step is skipped when
   already done, so a run stopped half-way is finished by running it again. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const amount = sql`decimal(24,4)`;
const has = async (db: Kysely<any>, q: ReturnType<typeof sql<{ n: number }>>) => Number((await q.execute(db)).rows[0]?.n ?? 0) > 0;
const hasTable = (db: Kysely<any>, t: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`);
const hasColumn = (db: Kysely<any>, t: string, c: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`);
const hasIndex = (db: Kysely<any>, t: string, i: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND INDEX_NAME = ${i}`);

export const financePosNetting: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'fin_pos_terminals'))) {
      await withStd(createTenantTable(db, 'fin_pos_terminals')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('code', 'varchar(20)', (c) => c.notNull())
        .addColumn('name', 'varchar(200)', (c) => c.notNull())
        .addColumn('terminal_no', 'varchar(40)')
        .addColumn('acquirer', 'varchar(120)')
        .addColumn('treasury_id', UUID, (c) => c.notNull())
        .addColumn('clearing_account', 'varchar(20)', (c) => c.notNull())
        .addColumn('fee_account', 'varchar(20)', (c) => c.notNull())
        .addColumn('fee_rate', sql`decimal(7,4)`)
        .addColumn('fee_cap', amount)
        .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
        .addUniqueConstraint('uq_fin_pos_code', ['tenant_id', 'legal_entity_id', 'code'])).execute();
    }
    if (!(await hasTable(db, 'fin_pos_settlements'))) {
      await withStd(createTenantTable(db, 'fin_pos_settlements')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('terminal_id', UUID, (c) => c.notNull())
        .addColumn('date', 'date', (c) => c.notNull())
        .addColumn('receipts', 'integer', (c) => c.notNull())
        .addColumn('gross', amount, (c) => c.notNull())
        .addColumn('fee', amount, (c) => c.notNull())
        .addColumn('net', amount, (c) => c.notNull())
        .addColumn('reference', 'varchar(60)')
        .addColumn('voucher_id', UUID, (c) => c.notNull())).execute();
    }
    if (!(await hasTable(db, 'fin_nettings'))) {
      await withStd(createTenantTable(db, 'fin_nettings')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('party_code', 'varchar(20)', (c) => c.notNull())
        .addColumn('date', 'date', (c) => c.notNull())
        .addColumn('amount', amount, (c) => c.notNull())
        .addColumn('receivable_account', 'varchar(20)', (c) => c.notNull())
        .addColumn('payable_account', 'varchar(20)', (c) => c.notNull())
        .addColumn('invoices', 'json')
        .addColumn('note', 'varchar(500)')
        .addColumn('voucher_id', UUID, (c) => c.notNull())).execute();
    }
    for (const c of ['pos_terminal_id', 'pos_settlement_id']) if (!(await hasColumn(db, 'fin_treasury_txns', c))) await db.schema.alterTable('fin_treasury_txns').addColumn(c, UUID).execute();
    if (!(await hasIndex(db, 'fin_treasury_txns', 'ix_fin_txn_pos'))) await db.schema.createIndex('ix_fin_txn_pos').on('fin_treasury_txns').columns(['tenant_id', 'pos_terminal_id', 'pos_settlement_id']).execute();
  },
  async down(db) {
    if (await hasIndex(db, 'fin_treasury_txns', 'ix_fin_txn_pos')) await db.schema.dropIndex('ix_fin_txn_pos').on('fin_treasury_txns').execute();
    for (const c of ['pos_terminal_id', 'pos_settlement_id']) if (await hasColumn(db, 'fin_treasury_txns', c)) await db.schema.alterTable('fin_treasury_txns').dropColumn(c).execute();
    for (const t of ['fin_nettings', 'fin_pos_settlements', 'fin_pos_terminals']) if (await hasTable(db, t)) await db.schema.dropTable(t).execute();
  },
};
