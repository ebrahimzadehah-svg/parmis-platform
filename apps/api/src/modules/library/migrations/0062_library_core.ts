/* A company's library (ADR-054 T-3): the templates it adopted from PAX or wrote itself, each version kept with the place
   its engine runs it (engine_ref: e.g. the quality checklist template and its version). Records made from a template
   keep the engine's version as before, so nothing is added to other modules' tables. Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, INSTANT, tenantForeignKey, UUID, withStd } from '@pax/db';

export const libraryCore: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'lib_items')
      .addColumn('item_key', 'varchar(80)', (c) => c.notNull())
      .addColumn('category', 'varchar(40)', (c) => c.notNull())
      .addColumn('target_module', 'varchar(40)', (c) => c.notNull())
      .addColumn('title', 'json', (c) => c.notNull())
      .addColumn('scope_type', sql`enum('company','legal-entity','operational-unit','project')`, (c) => c.notNull().defaultTo('company'))
      .addColumn('scope_id', UUID)
      .addColumn('origin', sql`enum('pax','company')`, (c) => c.notNull())
      /* the global item and version it came from (pax origin) */
      .addColumn('origin_key', 'varchar(80)')
      .addColumn('origin_version_no', 'integer')
      /* a newer PAX version the company chose not to take (it is not offered again) */
      .addColumn('declined_version_no', 'integer')
      .addColumn('customized', 'boolean', (c) => c.notNull().defaultTo(false))
      /* the engine's own record of this template (e.g. the quality checklist template id), to follow its edits */
      .addColumn('engine_key', 'varchar(80)')
      .addColumn('status', sql`enum('active','retired')`, (c) => c.notNull().defaultTo('active'))
      .addColumn('current_version_no', 'integer', (c) => c.notNull())
      .addUniqueConstraint('uq_lib_items_key', ['tenant_id', 'item_key'])).execute();
    await db.schema.createIndex('ix_lib_items_engine').on('lib_items').columns(['tenant_id', 'target_module', 'engine_key']).execute();
    await tenantForeignKey(createTenantTable(db, 'lib_versions')
      .addColumn('item_id', UUID, (c) => c.notNull())
      .addColumn('version_no', 'integer', (c) => c.notNull())
      .addColumn('origin_version_no', 'integer')
      .addColumn('payload_type', 'varchar(40)', (c) => c.notNull())
      .addColumn('payload', 'json', (c) => c.notNull())
      .addColumn('payload_hash', 'char(64)', (c) => c.notNull())
      .addColumn('engine_ref', 'json', (c) => c.notNull())
      .addColumn('note', 'varchar(500)')
      .addColumn('created_by', UUID, (c) => c.notNull())
      .addColumn('created_at', INSTANT, (c) => c.notNull())
      .addUniqueConstraint('uq_lib_versions_no', ['tenant_id', 'item_id', 'version_no']), 'item_id', 'lib_items').execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
