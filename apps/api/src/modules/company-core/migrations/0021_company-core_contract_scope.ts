/* Contract scope of a project (PHASE6_PLAN 6.1 step PC-5; legacy sc.js): which of permits (G), engineering (E),
   procurement (P) and construction (C) the company is committed to. A project fact used by several modules (menus,
   schedule, reports), so it lives with the project. Existing projects keep everything in scope, as in the legacy app. */
import { sql, type Migration } from 'kysely';

export const companyCoreContractScope: Migration = {
  async up(db) {
    await db.schema.alterTable('core_projects').addColumn('contract_scope', 'varchar(4)', (c) => c.notNull().defaultTo(sql`'GEPC'`)).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
