/* F-11b-0 (ADR-093; PROGRESS-TO-PAYMENT.md §3.1, §9.1): a contract line's rule of payment and its link to the site. The rule
   (unit-complete, staged, measured, measured-accepted; none = typed by hand as before) and its parameters (the staged
   shares) are terms of the contract, set with its lines. The link names the work measured by place the line bills from
   (its parts, all or some; its places, all or some) and the factor (line units per place, or per km of a linear place).
   A link is kept by the line's code, so it outlives the lines being saved again. Additive and re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsBilling: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'con_items', 'pay_rule'))) await db.schema.alterTable('con_items').addColumn('pay_rule', 'varchar(20)').execute();
    if (!(await hasColumn(db, 'con_items', 'pay_params'))) await db.schema.alterTable('con_items').addColumn('pay_params', 'json').execute();
    if (!(await hasTable(db, 'con_item_links'))) {
      await withStd(createTenantTable(db, 'con_item_links')
        .addColumn('contract_id', UUID, (c) => c.notNull())
        .addColumn('item_code', 'varchar(40)', (c) => c.notNull())
        .addColumn('work_item_id', UUID, (c) => c.notNull())
        /* null: every part, every place */
        .addColumn('component_ids', 'json')
        .addColumn('place_ids', 'json')
        .addColumn('factor', sql`decimal(20,6)`, (c) => c.notNull().defaultTo(1))
        /* staged: each linked part's share of the price (0..1), by part id */
        .addColumn('shares', 'json')
        .addUniqueConstraint('uq_con_item_link', ['tenant_id', 'contract_id', 'item_code'])).execute();
    }
  },
  async down(db) {
    if (await hasTable(db, 'con_item_links')) await db.schema.dropTable('con_item_links').execute();
    for (const c of ['pay_params', 'pay_rule']) if (await hasColumn(db, 'con_items', c)) await db.schema.alterTable('con_items').dropColumn(c).execute();
  },
};
