/* Inventory P0 (docs/research/rnd/INVENTORY-PURCHASING.md sections 6.1 and 6.3): the items, the warehouses of a legal
   entity (central, site, in transit, quarantine, consigned), the stock documents (receipt, issue, transfer, return,
   scrap, count adjustment) with their lines, the IMMUTABLE moves they post, and the balance of each item in each
   warehouse, changed only by a move and under a lock. A posted document is never edited: it is reversed by another.
   Money numbers of the books stay in finance; a document keeps only the voucher id finance gave it. Additive;
   re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const amount = sql`decimal(24,4)`;
const qty = sql`decimal(24,6)`;
const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const inventoryCore: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'inv_items'))) {
      await withStd(createTenantTable(db, 'inv_items')
        .addColumn('code', 'varchar(40)', (c) => c.notNull())
        .addColumn('name', 'varchar(300)', (c) => c.notNull())
        .addColumn('unit', 'varchar(20)', (c) => c.notNull())
        .addColumn('item_group', 'varchar(60)')
        /* stocked (kept in a warehouse, valued) or consumed at once (a service, a direct purchase) */
        .addColumn('stocked', 'boolean', (c) => c.notNull().defaultTo(true))
        /* the goods-and-services identifier of the Iranian tax system (Moadian), when the company uses it */
        .addColumn('tax_code', 'varchar(20)')
        .addColumn('reorder_daily_use', qty)
        .addColumn('reorder_lead_days', 'integer')
        .addColumn('reorder_safety_days', 'integer')
        .addColumn('status', 'varchar(10)', (c) => c.notNull().defaultTo('active'))
        .addUniqueConstraint('uq_inv_item_code', ['tenant_id', 'code'])).execute();
    }
    if (!(await hasTable(db, 'inv_warehouses'))) {
      await withStd(createTenantTable(db, 'inv_warehouses')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('project_id', UUID)
        .addColumn('code', 'varchar(40)', (c) => c.notNull())
        .addColumn('name', 'varchar(200)', (c) => c.notNull())
        .addColumn('kind', 'varchar(12)', (c) => c.notNull())
        /* the people who keep it (receive and issue) and who approve its counts; empty: the company's holders */
        .addColumn('keepers', 'json')
        .addColumn('status', 'varchar(10)', (c) => c.notNull().defaultTo('active'))
        .addUniqueConstraint('uq_inv_wh_code', ['tenant_id', 'legal_entity_id', 'code'])).execute();
    }
    if (!(await hasTable(db, 'inv_documents'))) {
      await withStd(createTenantTable(db, 'inv_documents')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('warehouse_id', UUID, (c) => c.notNull())
        .addColumn('to_warehouse_id', UUID)
        .addColumn('kind', 'varchar(16)', (c) => c.notNull())
        .addColumn('number', 'varchar(40)')
        .addColumn('doc_date', 'date', (c) => c.notNull())
        .addColumn('project_id', UUID)
        .addColumn('activity_id', UUID)
        /* a receipt: from whom, under which order and delivery note; without an order it needs its reason */
        .addColumn('party_code', 'varchar(40)')
        .addColumn('party_name', 'varchar(200)')
        .addColumn('order_id', UUID)
        .addColumn('delivery_ref', 'varchar(100)')
        .addColumn('reason', 'varchar(1000)')
        .addColumn('note', 'text')
        .addColumn('state', 'varchar(10)', (c) => c.notNull())
        .addColumn('posted_by', UUID)
        .addColumn('posted_at', INSTANT)
        .addColumn('reverses_id', UUID)
        .addColumn('reversed_by_id', UUID)
        .addColumn('voucher_id', UUID)
        .addUniqueConstraint('uq_inv_doc_number', ['tenant_id', 'legal_entity_id', 'number'])).execute();
      await db.schema.createIndex('ix_inv_doc_wh').on('inv_documents').columns(['tenant_id', 'warehouse_id', 'doc_date']).execute();
    }
    if (!(await hasTable(db, 'inv_document_lines'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'inv_document_lines')
        .addColumn('document_id', UUID, (c) => c.notNull())
        .addColumn('seq', 'integer', (c) => c.notNull())
        .addColumn('item_id', UUID, (c) => c.notNull())
        .addColumn('qty', qty, (c) => c.notNull())
        /* a receipt line's price; an issue is valued when posted */
        .addColumn('unit_cost', amount)
        .addColumn('value', amount)
        .addColumn('order_line_id', UUID)
        .addColumn('note', 'varchar(500)')), 'document_id', 'inv_documents').execute();
    }
    if (!(await hasTable(db, 'inv_moves'))) {
      /* immutable: inserted when a document is posted, never updated or deleted */
      await createTenantTable(db, 'inv_moves')
        .addColumn('warehouse_id', UUID, (c) => c.notNull())
        .addColumn('item_id', UUID, (c) => c.notNull())
        .addColumn('kind', 'varchar(16)', (c) => c.notNull())
        .addColumn('qty', qty, (c) => c.notNull())
        .addColumn('value', amount, (c) => c.notNull())
        .addColumn('moved_on', 'date', (c) => c.notNull())
        .addColumn('document_id', UUID, (c) => c.notNull())
        .addColumn('line_id', UUID, (c) => c.notNull())
        .addColumn('project_id', UUID)
        .addColumn('activity_id', UUID)
        .addColumn('balance_qty', qty, (c) => c.notNull())
        .addColumn('balance_value', amount, (c) => c.notNull())
        .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
        .addColumn('created_by', UUID)
        /* one move per line and direction: replaying a posting changes nothing */
        .addUniqueConstraint('uq_inv_move_line', ['tenant_id', 'line_id', 'kind']).execute();
      await db.schema.createIndex('ix_inv_move_card').on('inv_moves').columns(['tenant_id', 'warehouse_id', 'item_id', 'moved_on']).execute();
    }
    if (!(await hasTable(db, 'inv_balances'))) {
      await withStd(createTenantTable(db, 'inv_balances')
        .addColumn('warehouse_id', UUID, (c) => c.notNull())
        .addColumn('item_id', UUID, (c) => c.notNull())
        .addColumn('qty', qty, (c) => c.notNull())
        .addColumn('value', amount, (c) => c.notNull())
        .addUniqueConstraint('uq_inv_balance', ['tenant_id', 'warehouse_id', 'item_id'])).execute();
    }
  },
  async down(db) {
    for (const t of ['inv_balances', 'inv_moves', 'inv_document_lines', 'inv_documents', 'inv_warehouses', 'inv_items']) await db.schema.dropTable(t).ifExists().execute();
  },
};
