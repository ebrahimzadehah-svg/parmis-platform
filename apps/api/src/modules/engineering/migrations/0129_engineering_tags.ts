/* Engineering E-2k (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 19): the tag register of a project, which
   documents describe which tag, and the client's document class for each of PAX's document types (the structured
   handover of CFIHOS-style specifications). Additive: two new tables and one nullable column. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, UUID, withStd } from '@pax/db';

export const engineeringTags: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'eng_tags')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('number', 'varchar(60)', (c) => c.notNull())
      .addColumn('description', 'varchar(200)', (c) => c.notNull())
      .addColumn('tag_class', 'varchar(60)')
      .addColumn('discipline', 'varchar(10)')
      .addColumn('state', sql`enum('active','void')`, (c) => c.notNull().defaultTo('active'))
      .addColumn('void_reason', 'varchar(300)')
      .addColumn('history', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_eng_tag_number', ['tenant_id', 'project_id', 'number'])).execute();
    await withStd(createTenantTable(db, 'eng_document_tags')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('document_id', UUID, (c) => c.notNull())
      .addColumn('tag_id', UUID, (c) => c.notNull())
      .addUniqueConstraint('uq_eng_document_tag', ['tenant_id', 'document_id', 'tag_id'])).execute();
    await db.schema.createIndex('ix_eng_document_tags_tag').on('eng_document_tags').columns(['tenant_id', 'tag_id']).execute();
    await db.schema.alterTable('eng_project_settings').addColumn('doc_classes', 'json').execute();
  },
  async down(db) {
    await db.schema.alterTable('eng_project_settings').dropColumn('doc_classes').execute();
    await db.schema.dropTable('eng_document_tags').execute();
    await db.schema.dropTable('eng_tags').execute();
  },
};
