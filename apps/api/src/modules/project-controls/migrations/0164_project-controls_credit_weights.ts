/* PC-x (ADR-093): the credit weights of the parts of a work measured by place, owned by project controls (the site never
   sends a weight). One row per (work, part); a part without a row weighs 1. Additive and re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const projectControlsCreditWeights: Migration = {
  async up(db) {
    if (await hasTable(db, 'pc_credit_weights')) return;
    await withStd(createTenantTable(db, 'pc_credit_weights')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('work_item_id', UUID, (c) => c.notNull())
      .addColumn('component_id', UUID, (c) => c.notNull())
      .addColumn('weight', sql`decimal(9,3)`, (c) => c.notNull())
      .addUniqueConstraint('uq_pc_credit_weight', ['tenant_id', 'work_item_id', 'component_id'])).execute();
  },
  async down(db) { if (await hasTable(db, 'pc_credit_weights')) await db.schema.dropTable('pc_credit_weights').execute(); },
};
