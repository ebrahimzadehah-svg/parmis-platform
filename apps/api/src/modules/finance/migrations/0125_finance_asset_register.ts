/* F-10a (FA-02, FA-03, FA-05, FA-10): classes of fixed assets (accounts, method and life, tag prefix and counter,
   depreciated or not); on each asset its class, tag, whether it is depreciated, its opening depreciation (accumulated
   and months used before PAX, and the first period in PAX), its custodian and location; the history of its moves
   (custodian, location, cost centre). Additive; each step is skipped when already done. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const has = async (db: Kysely<any>, q: ReturnType<typeof sql<{ n: number }>>) => Number((await q.execute(db)).rows[0]?.n ?? 0) > 0;
const hasTable = (db: Kysely<any>, t: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`);
const hasColumn = (db: Kysely<any>, t: string, c: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`);
const hasIndex = (db: Kysely<any>, t: string, i: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND INDEX_NAME = ${i}`);

export const financeAssetRegister: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'fin_asset_classes'))) {
      await withStd(createTenantTable(db, 'fin_asset_classes')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('code', 'varchar(20)', (c) => c.notNull())
        .addColumn('name', 'varchar(200)', (c) => c.notNull())
        .addColumn('asset_account', 'varchar(20)', (c) => c.notNull())
        .addColumn('accumulated_account', 'varchar(20)')
        .addColumn('expense_account', 'varchar(20)')
        .addColumn('depreciable', 'boolean', (c) => c.notNull().defaultTo(true))
        .addColumn('method', sql`enum('straight','declining')`)
        .addColumn('life_months', 'integer')
        .addColumn('rate', sql`decimal(9,4)`)
        .addColumn('tag_prefix', 'varchar(12)', (c) => c.notNull())
        .addColumn('next_tag', 'integer', (c) => c.notNull().defaultTo(1))
        .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
        .addUniqueConstraint('uq_fin_asset_class', ['tenant_id', 'legal_entity_id', 'code'])).execute();
    }
    const cols: [string, string][] = [['tag', 'varchar(40)'], ['custodian', 'varchar(200)'], ['location', 'varchar(200)'], ['opening_accumulated', 'decimal(24,4) NOT NULL DEFAULT 0'], ['opening_months', 'integer NOT NULL DEFAULT 0'], ['depreciate_from', 'date'], ['depreciable', 'boolean NOT NULL DEFAULT 1']];
    for (const [c, type] of cols) if (!(await hasColumn(db, 'fin_assets', c))) await sql.raw(`ALTER TABLE fin_assets ADD COLUMN ${c} ${type}`).execute(db);
    if (!(await hasColumn(db, 'fin_assets', 'class_id'))) await db.schema.alterTable('fin_assets').addColumn('class_id', UUID).execute();
    /* a straight-line asset needs a life; land has none */
    await sql`ALTER TABLE fin_assets MODIFY COLUMN method ENUM('straight','declining','none') NOT NULL`.execute(db);
    if (!(await hasIndex(db, 'fin_assets', 'uq_fin_asset_tag'))) await db.schema.createIndex('uq_fin_asset_tag').on('fin_assets').columns(['tenant_id', 'legal_entity_id', 'tag']).unique().execute();
    if (!(await hasTable(db, 'fin_asset_moves'))) {
      await withStd(createTenantTable(db, 'fin_asset_moves')
        .addColumn('asset_id', UUID, (c) => c.notNull())
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('date', 'date', (c) => c.notNull())
        .addColumn('from_custodian', 'varchar(200)').addColumn('to_custodian', 'varchar(200)')
        .addColumn('from_location', 'varchar(200)').addColumn('to_location', 'varchar(200)')
        .addColumn('from_details', 'json').addColumn('to_details', 'json')
        .addColumn('note', 'varchar(500)')).execute();
      await db.schema.createIndex('ix_fin_asset_moves').on('fin_asset_moves').columns(['tenant_id', 'asset_id', 'date']).execute();
    }
  },
  async down(db) {
    if (await hasTable(db, 'fin_asset_moves')) await db.schema.dropTable('fin_asset_moves').execute();
    if (await hasIndex(db, 'fin_assets', 'uq_fin_asset_tag')) await db.schema.dropIndex('uq_fin_asset_tag').on('fin_assets').execute();
    for (const c of ['class_id', 'tag', 'custodian', 'location', 'opening_accumulated', 'opening_months', 'depreciate_from', 'depreciable']) if (await hasColumn(db, 'fin_assets', c)) await db.schema.alterTable('fin_assets').dropColumn(c).execute();
    if (await hasTable(db, 'fin_asset_classes')) await db.schema.dropTable('fin_asset_classes').execute();
  },
};
