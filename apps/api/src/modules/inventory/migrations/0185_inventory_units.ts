/* Inventory INV-x (docs/research/rnd/WORK-FRONTS.md §6.2, §12): items tracked by unit (a cable drum, a coil, a reel). A
   unit is received with its number, length and the metre mark printed at its start; its length left changes only by
   posted moves (inv_unit_moves, E8); length can be reserved for an owner such as a work package. Additive: one column on
   items, one on document lines, three new tables. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const qty = sql`decimal(24,6)`;
const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const inventoryUnits: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'inv_items', 'unit_tracked'))) await db.schema.alterTable('inv_items').addColumn('unit_tracked', 'boolean', (c) => c.notNull().defaultTo(false)).execute();
    if (!(await hasColumn(db, 'inv_document_lines', 'units'))) await db.schema.alterTable('inv_document_lines').addColumn('units', 'json').execute();
    if (!(await hasTable(db, 'inv_units'))) {
      await withStd(createTenantTable(db, 'inv_units')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('item_id', UUID, (c) => c.notNull())
        .addColumn('warehouse_id', UUID, (c) => c.notNull())
        .addColumn('serial', 'varchar(60)', (c) => c.notNull())
        .addColumn('nominal', qty, (c) => c.notNull())
        .addColumn('left_qty', qty, (c) => c.notNull())
        .addColumn('marks_start', qty)
        .addColumn('counts_down', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('maker', 'varchar(120)')
        .addColumn('batch', 'varchar(60)')
        .addColumn('certificate', 'varchar(120)')
        .addColumn('receipt_line_id', UUID)
        .addColumn('status', 'varchar(10)', (c) => c.notNull().defaultTo('active'))
        .addUniqueConstraint('uq_inv_units_serial', ['tenant_id', 'item_id', 'serial'])).execute();
      await db.schema.createIndex('ix_inv_units_place').on('inv_units').columns(['tenant_id', 'warehouse_id', 'item_id']).execute();
    }
    if (!(await hasTable(db, 'inv_unit_moves'))) {
      await createTenantTable(db, 'inv_unit_moves')
        .addColumn('unit_id', UUID, (c) => c.notNull())
        .addColumn('document_id', UUID, (c) => c.notNull())
        .addColumn('line_id', UUID, (c) => c.notNull())
        .addColumn('qty', qty, (c) => c.notNull())
        .addColumn('left_after', qty, (c) => c.notNull())
        .addColumn('warehouse_id', UUID, (c) => c.notNull())
        .addColumn('moved_on', 'date', (c) => c.notNull())
        .addColumn('reservation_id', UUID)
        .addColumn('created_at', sql`datetime(3)`, (c) => c.notNull())
        .addColumn('created_by', UUID)
        .execute();
      await db.schema.createIndex('ix_inv_unit_moves_unit').on('inv_unit_moves').columns(['tenant_id', 'unit_id']).execute();
    }
    if (!(await hasTable(db, 'inv_reservations'))) {
      await withStd(createTenantTable(db, 'inv_reservations')
        .addColumn('unit_id', UUID, (c) => c.notNull())
        .addColumn('qty', qty, (c) => c.notNull())
        .addColumn('owner_module', 'varchar(40)', (c) => c.notNull())
        .addColumn('owner_type', 'varchar(40)', (c) => c.notNull())
        .addColumn('owner_id', UUID, (c) => c.notNull())
        .addColumn('owner_ref', 'varchar(80)')
        .addColumn('state', 'varchar(10)', (c) => c.notNull().defaultTo('active'))
        .addColumn('note', 'varchar(300)')).execute();
      await db.schema.createIndex('ix_inv_reservations_unit').on('inv_reservations').columns(['tenant_id', 'unit_id', 'state']).execute();
    }
  },
  async down(db) {
    for (const t of ['inv_reservations', 'inv_unit_moves', 'inv_units']) await db.schema.dropTable(t).ifExists().execute();
    if (await hasColumn(db, 'inv_document_lines', 'units')) await db.schema.alterTable('inv_document_lines').dropColumn('units').execute();
    if (await hasColumn(db, 'inv_items', 'unit_tracked')) await db.schema.alterTable('inv_items').dropColumn('unit_tracked').execute();
  },
};
