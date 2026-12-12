/* Procurement P0 (docs/research/rnd/INVENTORY-PURCHASING.md, P-02 and P-04): purchase requisitions (from site or the
   warehouse, approved by someone other than who asked) and purchase orders (approved on the company's approval route by
   amount, then locked; a change is a new revision approved again, the approved ones kept). An order line keeps what was
   received (inventory's receipts against it, never beyond the order) and, later, what was invoiced. Additive;
   re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const amount = sql`decimal(24,4)`;
const qty = sql`decimal(24,6)`;
const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const procurementCore: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'prc_requisitions'))) {
      await withStd(createTenantTable(db, 'prc_requisitions')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('project_id', UUID)
        .addColumn('number', 'varchar(40)')
        .addColumn('state', 'varchar(12)', (c) => c.notNull())
        .addColumn('needed_on', 'date')
        .addColumn('note', 'text')
        .addColumn('requested_by', UUID, (c) => c.notNull())
        .addColumn('decided_by', UUID)
        .addColumn('decided_at', INSTANT)
        .addColumn('decision_note', 'varchar(1000)')
        .addUniqueConstraint('uq_prc_req_number', ['tenant_id', 'legal_entity_id', 'number'])).execute();
    }
    if (!(await hasTable(db, 'prc_requisition_lines'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'prc_requisition_lines')
        .addColumn('requisition_id', UUID, (c) => c.notNull())
        .addColumn('seq', 'integer', (c) => c.notNull())
        .addColumn('item_id', UUID)
        .addColumn('description', 'varchar(500)', (c) => c.notNull())
        .addColumn('unit', 'varchar(20)', (c) => c.notNull())
        .addColumn('qty', qty, (c) => c.notNull())
        .addColumn('ordered_qty', qty, (c) => c.notNull().defaultTo(0))), 'requisition_id', 'prc_requisitions').execute();
    }
    if (!(await hasTable(db, 'prc_orders'))) {
      await withStd(createTenantTable(db, 'prc_orders')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('project_id', UUID)
        .addColumn('number', 'varchar(40)')
        .addColumn('revision', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('state', 'varchar(12)', (c) => c.notNull())
        .addColumn('supplier_code', 'varchar(40)', (c) => c.notNull())
        .addColumn('supplier_name', 'varchar(200)')
        .addColumn('currency', 'char(3)', (c) => c.notNull())
        .addColumn('delivery_on', 'date')
        .addColumn('terms', 'varchar(1000)')
        .addColumn('note', 'text')
        .addColumn('total', amount, (c) => c.notNull().defaultTo(0))
        .addColumn('request_id', UUID)
        /* PRC-01: each submission is its own approval subject (a revision is approved again) */
        .addColumn('approval_subject', UUID)
        /* PRC-03: who created, edited or submitted it: none of them approves or receives it */
        .addColumn('hands', 'json')
        .addColumn('approved_at', INSTANT)
        .addColumn('revision_reason', 'varchar(1000)')
        .addUniqueConstraint('uq_prc_order_number', ['tenant_id', 'legal_entity_id', 'number'])).execute();
      await db.schema.createIndex('ix_prc_order_project').on('prc_orders').columns(['tenant_id', 'project_id']).execute();
    }
    if (!(await hasTable(db, 'prc_order_lines'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'prc_order_lines')
        .addColumn('order_id', UUID, (c) => c.notNull())
        .addColumn('seq', 'integer', (c) => c.notNull())
        /* an item of inventory's catalogue, or none for a service bought */
        .addColumn('item_id', UUID)
        .addColumn('description', 'varchar(500)', (c) => c.notNull())
        .addColumn('unit', 'varchar(20)', (c) => c.notNull())
        .addColumn('qty', qty, (c) => c.notNull())
        .addColumn('unit_price', amount, (c) => c.notNull())
        .addColumn('received_qty', qty, (c) => c.notNull().defaultTo(0))
        .addColumn('invoiced_qty', qty, (c) => c.notNull().defaultTo(0))
        .addColumn('requisition_line_id', UUID)), 'order_id', 'prc_orders').execute();
    }
    if (!(await hasTable(db, 'prc_order_revisions'))) {
      /* each approved revision of an order as it was, kept when a change opens the next */
      await tenantForeignKey(createTenantTable(db, 'prc_order_revisions')
        .addColumn('order_id', UUID, (c) => c.notNull())
        .addColumn('revision', 'integer', (c) => c.notNull())
        .addColumn('snapshot', 'json', (c) => c.notNull())
        .addColumn('reason', 'varchar(1000)')
        .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
        .addColumn('created_by', UUID)
        .addUniqueConstraint('uq_prc_order_rev', ['tenant_id', 'order_id', 'revision']), 'order_id', 'prc_orders').execute();
    }
  },
  async down(db) {
    for (const t of ['prc_order_revisions', 'prc_order_lines', 'prc_orders', 'prc_requisition_lines', 'prc_requisitions']) await db.schema.dropTable(t).ifExists().execute();
  },
};
