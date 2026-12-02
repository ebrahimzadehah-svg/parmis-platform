/* The global PAX library (ADR-054): content PAX publishes for every company, governed from the owner console and
   independent of software releases. Control-plane data (plat_), like the catalogue: companies read only the published
   versions, through the library service. A published version is never changed (its content hash is kept); the
   specialist reviews of a version are only ever added. Additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, TABLE_OPTIONS, UUID } from '@pax/db';

export const platformLibrary: Migration = {
  async up(db) {
    await db.schema.createTable('plat_lib_items')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('item_key', 'varchar(80)', (c) => c.notNull().unique())
      .addColumn('category', 'varchar(40)', (c) => c.notNull())
      .addColumn('target_module', 'varchar(40)', (c) => c.notNull())
      .addColumn('title', 'json', (c) => c.notNull())
      .addColumn('summary', 'json')
      .addColumn('tags', 'json', (c) => c.notNull())
      .addColumn('industries', 'json', (c) => c.notNull())
      .addColumn('countries', 'json', (c) => c.notNull())
      .addColumn('status', sql`enum('active','retired')`, (c) => c.notNull().defaultTo('active'))
      .addColumn('current_version_no', 'integer')
      .addColumn('created_by', UUID)
      .addColumn('created_at', INSTANT, (c) => c.notNull())
      .addColumn('updated_at', INSTANT, (c) => c.notNull())
      .modifyEnd(TABLE_OPTIONS).execute();
    await db.schema.createIndex('ix_plat_lib_items_category').on('plat_lib_items').columns(['category', 'status']).execute();

    await db.schema.createTable('plat_lib_versions')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('item_id', UUID, (c) => c.notNull().references('plat_lib_items.id'))
      .addColumn('version_no', 'integer', (c) => c.notNull())
      .addColumn('change_kind', sql`enum('major','minor')`, (c) => c.notNull())
      .addColumn('change_note', 'json', (c) => c.notNull())
      .addColumn('payload_type', 'varchar(40)', (c) => c.notNull())
      .addColumn('payload', 'json', (c) => c.notNull())
      .addColumn('payload_hash', 'char(64)', (c) => c.notNull())
      .addColumn('meta', 'json', (c) => c.notNull())
      .addColumn('validity', sql`enum('draft','source-read','tested','specialist-confirmed','confirmed-with-remarks','rejected')`, (c) => c.notNull().defaultTo('draft'))
      .addColumn('state', sql`enum('draft','in-review','reviewed','published','superseded','retired')`, (c) => c.notNull())
      /* null with author_label 'system-import': the first content, imported once and labelled as such */
      .addColumn('author_id', UUID)
      .addColumn('author_label', 'varchar(40)')
      .addColumn('reviewer_id', UUID)
      .addColumn('reviewed_at', INSTANT)
      .addColumn('publisher_id', UUID)
      .addColumn('published_at', INSTANT)
      .addColumn('note', 'varchar(1000)')
      .addColumn('created_at', INSTANT, (c) => c.notNull())
      .addColumn('updated_at', INSTANT, (c) => c.notNull())
      .addUniqueConstraint('uq_plat_lib_versions_no', ['item_id', 'version_no'])
      .modifyEnd(TABLE_OPTIONS).execute();

    await db.schema.createTable('plat_lib_reviews')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('version_id', UUID, (c) => c.notNull().references('plat_lib_versions.id'))
      .addColumn('reviewer_name', 'varchar(200)', (c) => c.notNull())
      .addColumn('qualification', 'varchar(300)', (c) => c.notNull())
      .addColumn('organisation', 'varchar(200)')
      .addColumn('jurisdiction', 'varchar(10)', (c) => c.notNull())
      .addColumn('verdict', sql`enum('confirmed','confirmed-with-remarks','rejected')`, (c) => c.notNull())
      .addColumn('remarks', 'text')
      .addColumn('reviewed_on', 'date', (c) => c.notNull())
      .addColumn('next_review_on', 'date')
      .addColumn('recorded_by', UUID, (c) => c.notNull())
      .addColumn('recorded_at', INSTANT, (c) => c.notNull())
      .modifyEnd(TABLE_OPTIONS).execute();
    await db.schema.createIndex('ix_plat_lib_reviews_version').on('plat_lib_reviews').columns(['version_id']).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
