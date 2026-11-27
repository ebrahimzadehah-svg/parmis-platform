/* Files and their links (DATA_MODEL 6). A file is uploaded as pending; the module that receives it links it to its
   record and it becomes active; a file left unlinked for a day, or no longer linked anywhere, is removed by Cron
   (bytes and usage). The bytes live outside the web root under tenants/<tenant_id>/ (kernel/storage). */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const documentsCore: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'doc_files')
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('mime', 'varchar(120)', (c) => c.notNull())
      .addColumn('kind', 'varchar(20)', (c) => c.notNull())
      .addColumn('size_bytes', 'bigint', (c) => c.notNull())
      .addColumn('sha256', 'char(64)', (c) => c.notNull())
      .addColumn('storage_key', 'varchar(300)', (c) => c.notNull())
      .addColumn('status', enumOf('pending', 'active', 'deleted'), (c) => c.notNull())
      .addColumn('uploaded_by', UUID)
      .addColumn('removed_at', INSTANT)).execute();
    await db.schema.createIndex('ix_doc_files_status').on('doc_files').columns(['status', 'created_at']).execute();
    await db.schema.createIndex('ix_doc_files_hash').on('doc_files').columns(['tenant_id', 'sha256']).execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'doc_links')
      .addColumn('file_id', UUID, (c) => c.notNull())
      .addColumn('owner_module', 'varchar(40)', (c) => c.notNull())
      .addColumn('owner_type', 'varchar(60)', (c) => c.notNull())
      .addColumn('owner_id', UUID, (c) => c.notNull())
      .addColumn('role', enumOf('attachment', 'photo', 'signed_copy', 'output', 'logo'), (c) => c.notNull())
      .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0))
      .addUniqueConstraint('uq_doc_links', ['tenant_id', 'file_id', 'owner_module', 'owner_type', 'owner_id', 'role'])), 'file_id', 'doc_files').execute();
    await db.schema.createIndex('ix_doc_links_owner').on('doc_links').columns(['tenant_id', 'owner_module', 'owner_type', 'owner_id']).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
