/* F-9a (TR-02, TR-05, TR-12): cheque books of a bank account and their spoiled leaves; on each cheque its Sayad identifier,
   series, branch, account number and drawer, the book leaf it was written on, and the cheque it replaces or that replaced
   it; the state "replaced". Additive (two new tables, nullable columns, one more enum value); each step is skipped when
   already done, so a run stopped half-way is finished by running it again. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const has = async (db: Kysely<any>, q: ReturnType<typeof sql<{ n: number }>>) => Number((await q.execute(db)).rows[0]?.n ?? 0) > 0;
const hasTable = (db: Kysely<any>, t: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`);
const hasColumn = (db: Kysely<any>, t: string, c: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`);
const hasIndex = (db: Kysely<any>, t: string, i: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND INDEX_NAME = ${i}`);

export const financeChequeBooks: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'fin_cheque_books'))) {
      await withStd(createTenantTable(db, 'fin_cheque_books')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('treasury_id', UUID, (c) => c.notNull())
        .addColumn('series', 'varchar(20)')
        .addColumn('first_no', 'bigint', (c) => c.notNull())
        .addColumn('leaves', 'smallint', (c) => c.notNull())
        .addColumn('sayad', 'boolean', (c) => c.notNull().defaultTo(true))
        .addColumn('received_on', 'date')
        .addColumn('state', sql`enum('active','closed')`, (c) => c.notNull().defaultTo('active'))
        .addColumn('note', 'varchar(300)')
        .addUniqueConstraint('uq_fin_cheque_book', ['tenant_id', 'treasury_id', 'first_no'])).execute();
    }
    if (!(await hasTable(db, 'fin_cheque_spoiled'))) {
      await withStd(createTenantTable(db, 'fin_cheque_spoiled')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('book_id', UUID, (c) => c.notNull())
        .addColumn('number', 'varchar(20)', (c) => c.notNull())
        .addColumn('reason', 'varchar(300)', (c) => c.notNull())
        .addColumn('spoiled_on', 'date', (c) => c.notNull())
        .addUniqueConstraint('uq_fin_cheque_spoiled', ['tenant_id', 'book_id', 'number'])).execute();
    }
    const cols: [string, string][] = [['sayad_id', 'char(16)'], ['series', 'varchar(20)'], ['branch', 'varchar(120)'], ['account_no', 'varchar(60)'], ['drawer', 'varchar(200)']];
    for (const [c, type] of cols) if (!(await hasColumn(db, 'fin_cheques', c))) await db.schema.alterTable('fin_cheques').addColumn(c, sql.raw(type)).execute();
    for (const c of ['book_id', 'replaces_id', 'replaced_by_id']) if (!(await hasColumn(db, 'fin_cheques', c))) await db.schema.alterTable('fin_cheques').addColumn(c, UUID).execute();
    await sql`ALTER TABLE fin_cheques MODIFY COLUMN state ENUM('in-hand','in-collection','cleared','bounced','returned','endorsed','issued','cancelled','replaced') NOT NULL`.execute(db);
    if (!(await hasIndex(db, 'fin_cheques', 'uq_fin_cheque_sayad'))) await db.schema.createIndex('uq_fin_cheque_sayad').on('fin_cheques').columns(['tenant_id', 'legal_entity_id', 'sayad_id']).unique().execute();
  },
};
