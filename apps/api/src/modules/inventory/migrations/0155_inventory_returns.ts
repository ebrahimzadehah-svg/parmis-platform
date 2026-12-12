/* Inventory (internal audit INV-05, INV-06, INV-07): a return line names the line it returns (a receipt line for a
   return to the supplier, an issue line for a return from a project) and leaves or comes back at that line's cost; a
   posted document keeps what it asked finance for, so its reversal mirrors it exactly. Additive. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID } from '@pax/db';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const inventoryReturns: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'inv_document_lines', 'source_line_id'))) await db.schema.alterTable('inv_document_lines').addColumn('source_line_id', UUID).execute();
    if (!(await hasColumn(db, 'inv_document_lines', 'returned_qty'))) await db.schema.alterTable('inv_document_lines').addColumn('returned_qty', sql`decimal(24,6)`, (c) => c.notNull().defaultTo(0)).execute();
    if (!(await hasColumn(db, 'inv_documents', 'posting'))) await db.schema.alterTable('inv_documents').addColumn('posting', 'json').execute();
  },
  async down(db) {
    await db.schema.alterTable('inv_documents').dropColumn('posting').execute();
    await db.schema.alterTable('inv_document_lines').dropColumn('returned_qty').execute();
    await db.schema.alterTable('inv_document_lines').dropColumn('source_line_id').execute();
  },
};
