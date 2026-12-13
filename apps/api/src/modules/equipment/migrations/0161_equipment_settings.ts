/* Equipment settings per legal entity (EQP lows): the list of certificate kinds (a renewal is then always the same kind, so
   it supersedes the old one) and the longest safety permission, set by HSE. Additive: one new table. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const equipmentSettings: Migration = {
  async up(db) {
    if (await hasTable(db, 'eqp_settings')) return;
    await tenantForeignKey(withStd(createTenantTable(db, 'eqp_settings')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('cert_kinds', 'json')
      .addColumn('permit_max_days', 'integer', (c) => c.notNull().defaultTo(30))), 'legal_entity_id', 'core_legal_entities').execute();
    await db.schema.createIndex('ux_eqp_settings_le').on('eqp_settings').columns(['tenant_id', 'legal_entity_id']).unique().execute();
  },
  async down(db) {
    await db.schema.dropTable('eqp_settings').ifExists().execute();
  },
};
