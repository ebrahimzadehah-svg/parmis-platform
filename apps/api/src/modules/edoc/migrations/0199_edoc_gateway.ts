/* ADR-088 / ADR-098 (F-12): the e-document gateway. A record per statutory document of a source (finance/invoice/<id>),
   with its subject in the chain (original, correction, cancellation, return), the record it refers to, its unique tax
   number (made once), its frozen content and fingerprint, its state and the open issues that block its export; the
   batches of the manual-export adapter; every event and receipt kept; the settings of each legal entity (the tax memory
   ID, the adapter: only "manual export"; the direct adapters stay off until the owner decides). Additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

export const edocGateway: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'edoc_settings')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('country', 'varchar(2)', (c) => c.notNull())
      .addColumn('memory_id', 'varchar(10)')
      .addColumn('adapter', 'varchar(30)', (c) => c.notNull().defaultTo('manual-export'))
      .addColumn('last_serial', 'bigint', (c) => c.notNull().defaultTo(0))
      .addUniqueConstraint('uq_edoc_settings', ['tenant_id', 'legal_entity_id'])).execute();
    await withStd(createTenantTable(db, 'edoc_documents')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('country', 'varchar(2)', (c) => c.notNull())
      .addColumn('source_module', 'varchar(20)', (c) => c.notNull())
      .addColumn('source_type', 'varchar(30)', (c) => c.notNull())
      .addColumn('source_key', 'varchar(80)', (c) => c.notNull())
      .addColumn('subject', sql`enum('original','correction','cancellation','return')`, (c) => c.notNull())
      .addColumn('ref_document_id', UUID)
      .addColumn('doc_type', 'smallint', (c) => c.notNull())
      .addColumn('pattern', 'varchar(20)', (c) => c.notNull())
      .addColumn('tax_number', 'varchar(30)')
      .addColumn('serial', 'bigint')
      .addColumn('state', sql`enum('ready','sent','accepted','rejected','withdrawn')`, (c) => c.notNull())
      .addColumn('attempt', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('issue_date', 'date', (c) => c.notNull())
      .addColumn('content', 'json', (c) => c.notNull())
      .addColumn('issues', 'json', (c) => c.notNull())
      .addColumn('fingerprint', 'char(64)', (c) => c.notNull())
      .addColumn('batch_id', UUID)
      .addColumn('reference', 'varchar(80)')
      .addColumn('reject_reason', 'varchar(500)')
      .addColumn('answered_at', INSTANT)
      .addUniqueConstraint('uq_edoc_source', ['tenant_id', 'legal_entity_id', 'source_module', 'source_type', 'source_key'])).execute();
    await sql`CREATE UNIQUE INDEX uq_edoc_tax_number ON edoc_documents (tenant_id, tax_number)`.execute(db);
    await db.schema.createIndex('ix_edoc_state').on('edoc_documents').columns(['tenant_id', 'legal_entity_id', 'state']).execute();
    await withStd(createTenantTable(db, 'edoc_batches')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('adapter', 'varchar(30)', (c) => c.notNull())
      .addColumn('state', sql`enum('sent','cancelled')`, (c) => c.notNull())
      .addColumn('documents', 'json', (c) => c.notNull())
      .addColumn('fingerprint', 'char(64)', (c) => c.notNull())
      .addColumn('mapping', 'varchar(40)', (c) => c.notNull())).execute();
    await withStd(createTenantTable(db, 'edoc_events')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('document_id', UUID, (c) => c.notNull())
      .addColumn('kind', 'varchar(30)', (c) => c.notNull())
      .addColumn('detail', 'json', (c) => c.notNull())).execute();
    await db.schema.createIndex('ix_edoc_events_doc').on('edoc_events').columns(['tenant_id', 'document_id']).execute();
  },
  async down(db) { for (const t of ['edoc_events', 'edoc_batches', 'edoc_documents', 'edoc_settings']) await db.schema.dropTable(t).execute(); },
};
