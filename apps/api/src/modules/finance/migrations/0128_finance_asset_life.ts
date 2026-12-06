/* F-10b (FA-06, FA-07, FA-08, FA-09, FA-11, FA-12): what happens to a fixed asset during its life. The events of an
   asset (an improvement that adds to its cost and may lengthen its life; a change of method, life or rate at the start of
   a year; a time of idleness), each with the first period it acts on; the units produced per period for the units of
   production method; on each booked period of depreciation the share of a normal period it used (0.3 while idle) and
   its units; on the asset the units method and its total units, and how it left the books (sale, scrap, theft, fire,
   donation, exchange) with what it was exchanged for. Additive; each step is skipped when already done. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const has = async (db: Kysely<any>, q: ReturnType<typeof sql<{ n: number }>>) => Number((await q.execute(db)).rows[0]?.n ?? 0) > 0;
const hasTable = (db: Kysely<any>, t: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`);
const hasColumn = (db: Kysely<any>, t: string, c: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`);

export const financeAssetLife: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'fin_asset_events'))) {
      await withStd(createTenantTable(db, 'fin_asset_events')
        .addColumn('asset_id', UUID, (c) => c.notNull())
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('kind', sql`enum('improvement','change','idle')`, (c) => c.notNull())
        .addColumn('date', 'date', (c) => c.notNull())
        .addColumn('effective_from', 'date', (c) => c.notNull())
        /* improvement: the amount, the account credited and its detail, the months added to the life, its voucher */
        .addColumn('amount', sql`decimal(24,4)`)
        .addColumn('credit_account', 'varchar(20)')
        .addColumn('credit_detail', 'varchar(40)')
        .addColumn('life_add', 'integer')
        .addColumn('voucher_id', UUID)
        /* change: the method from then on and the life, rate or units left */
        .addColumn('method', sql`enum('straight','declining','units')`)
        .addColumn('life_months', 'integer')
        .addColumn('rate', sql`decimal(9,4)`)
        .addColumn('units', sql`decimal(24,4)`)
        /* idle: the day it is used again (open while idle) */
        .addColumn('idle_to', 'date')
        .addColumn('note', 'varchar(1000)')).execute();
      await db.schema.createIndex('ix_fin_asset_events').on('fin_asset_events').columns(['tenant_id', 'asset_id', 'effective_from']).execute();
    }
    if (!(await hasTable(db, 'fin_asset_units'))) {
      await withStd(createTenantTable(db, 'fin_asset_units')
        .addColumn('asset_id', UUID, (c) => c.notNull())
        .addColumn('period_end', 'date', (c) => c.notNull())
        .addColumn('units', sql`decimal(24,4)`, (c) => c.notNull())
        .addUniqueConstraint('uq_fin_asset_units', ['tenant_id', 'asset_id', 'period_end'])).execute();
    }
    const dep: [string, string][] = [['factor', 'decimal(6,4) NOT NULL DEFAULT 1'], ['units', 'decimal(24,4)']];
    for (const [c, type] of dep) if (!(await hasColumn(db, 'fin_asset_depreciation', c))) await sql.raw(`ALTER TABLE fin_asset_depreciation ADD COLUMN ${c} ${type}`).execute(db);
    const cols: [string, string][] = [['units_total', 'decimal(24,4)'], ['exit_reason', "enum('sale','scrap','theft','fire','donation','exchange')"], ['exit_note', 'varchar(1000)']];
    for (const [c, type] of cols) if (!(await hasColumn(db, 'fin_assets', c))) await sql.raw(`ALTER TABLE fin_assets ADD COLUMN ${c} ${type}`).execute(db);
    if (!(await hasColumn(db, 'fin_assets', 'exchanged_for'))) await db.schema.alterTable('fin_assets').addColumn('exchanged_for', UUID).execute();
    await sql`ALTER TABLE fin_assets MODIFY COLUMN method ENUM('straight','declining','none','units') NOT NULL`.execute(db);
  },
  async down(db) {
    for (const t of ['fin_asset_units', 'fin_asset_events']) if (await hasTable(db, t)) await db.schema.dropTable(t).execute();
    for (const c of ['factor', 'units']) if (await hasColumn(db, 'fin_asset_depreciation', c)) await db.schema.alterTable('fin_asset_depreciation').dropColumn(c).execute();
    for (const c of ['units_total', 'exit_reason', 'exit_note', 'exchanged_for']) if (await hasColumn(db, 'fin_assets', c)) await db.schema.alterTable('fin_assets').dropColumn(c).execute();
  },
};
