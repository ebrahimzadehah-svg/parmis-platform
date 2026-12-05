/* Engineering E-2a (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 9): vendor packages and their required documents
   (VDRL), incoming transmittals with a holding area before the register, our review of a vendor's document with a code,
   and the return transmittal to the vendor. Additive: new tables, new nullable columns, enums only widened. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, tenantForeignKey, UUID, withStd } from '@pax/db';

const CODE = sql`varchar(4)`;
const PURPOSE = sql`enum('IFI','IFR','IFA','IFC','ABD')`;

export const engineeringVendor: Migration = {
  async up(db) {
    /* a purchase order's documents: the order is a reference until procurement exists */
    await withStd(createTenantTable(db, 'eng_packages')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('number', 'varchar(60)', (c) => c.notNull())
      .addColumn('supplier', 'varchar(200)', (c) => c.notNull())
      .addColumn('title', 'varchar(300)', (c) => c.notNull())
      .addColumn('discipline', 'varchar(10)', (c) => c.notNull())
      .addColumn('critical', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('ordered_on', 'date')
      /* the vendor's resubmission delay after our code asks for one (project calendar or working days) */
      .addColumn('resubmit_days', 'integer')
      .addColumn('status', sql`enum('open','closed')`, (c) => c.notNull())
      .addColumn('history', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_eng_packages_number', ['tenant_id', 'project_id', 'number'])).execute();
    await db.schema.alterTable('eng_documents').addColumn('package_id', UUID).execute();
    await db.schema.alterTable('eng_documents').addColumn('vendor_number', 'varchar(80)').execute();
    await db.schema.createIndex('ix_eng_documents_package').on('eng_documents').columns(['tenant_id', 'package_id']).execute();
    /* our answer to the vendor: the code, when and by whom; the line it came in on */
    await db.schema.alterTable('eng_revisions').addColumn('vendor_code', CODE).execute();
    await db.schema.alterTable('eng_revisions').addColumn('reviewed_on', 'date').execute();
    await db.schema.alterTable('eng_revisions').addColumn('reviewed_by', UUID).execute();
    await db.schema.alterTable('eng_revisions').addColumn('received_on', 'date').execute();
    await db.schema.alterTable('eng_revisions').addColumn('resubmit_due_on', 'date').execute();
    /* a revision as the sender numbered it (00A, 001) has up to three characters already; nothing to widen */
    await db.schema.alterTable('eng_transmittals').addColumn('kind', sql`enum('issue','return')`, (c) => c.notNull().defaultTo('issue')).execute();
    await db.schema.alterTable('eng_transmittals').addColumn('package_id', UUID).execute();
    await withStd(createTenantTable(db, 'eng_incoming')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('number', 'varchar(60)', (c) => c.notNull())
      .addColumn('sender_kind', sql`enum('vendor','subcontractor','client','consultant')`, (c) => c.notNull())
      .addColumn('package_id', UUID)
      .addColumn('sender', 'varchar(200)', (c) => c.notNull())
      .addColumn('their_number', 'varchar(80)')
      .addColumn('received_on', 'date', (c) => c.notNull())
      .addColumn('note', 'varchar(1000)')
      .addColumn('history', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_eng_incoming_number', ['tenant_id', 'project_id', 'number'])).execute();
    await tenantForeignKey(withStd(createTenantTable(db, 'eng_incoming_lines')
      .addColumn('incoming_id', UUID, (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      /* a document of the register, or the number and title of one new to it */
      .addColumn('document_id', UUID)
      .addColumn('doc_number', 'varchar(80)')
      .addColumn('doc_title', 'varchar(300)')
      .addColumn('discipline', 'varchar(10)')
      .addColumn('doc_type', 'varchar(30)')
      .addColumn('code', 'varchar(3)', (c) => c.notNull())
      .addColumn('purpose', PURPOSE, (c) => c.notNull())
      .addColumn('files', 'json', (c) => c.notNull())
      /* the holding area: waiting for document control, accepted into the register, or refused with its reason */
      .addColumn('intake', sql`enum('pending','accepted','refused')`, (c) => c.notNull())
      .addColumn('intake_reason', 'varchar(500)')
      .addColumn('intake_by', UUID)
      .addColumn('intake_at', sql`datetime(3)`)
      .addColumn('revision_id', UUID)
      .addUniqueConstraint('uq_eng_incoming_line', ['tenant_id', 'incoming_id', 'seq'])), 'incoming_id', 'eng_incoming').execute();
    await db.schema.createIndex('ix_eng_incoming_lines_intake').on('eng_incoming_lines').columns(['tenant_id', 'intake']).execute();
    /* our review of a vendor's document is signed like an approval */
    await sql`ALTER TABLE eng_signatures MODIFY object_type enum('revision-approval','client-answer','vendor-review') NOT NULL`.execute(db);
  },
  async down(db) {
    await sql`ALTER TABLE eng_signatures MODIFY object_type enum('revision-approval','client-answer') NOT NULL`.execute(db);
    await db.schema.dropTable('eng_incoming_lines').execute();
    await db.schema.dropTable('eng_incoming').execute();
    await db.schema.alterTable('eng_transmittals').dropColumn('package_id').execute();
    await db.schema.alterTable('eng_transmittals').dropColumn('kind').execute();
    for (const c of ['resubmit_due_on', 'received_on', 'reviewed_by', 'reviewed_on', 'vendor_code']) await db.schema.alterTable('eng_revisions').dropColumn(c).execute();
    await db.schema.dropIndex('ix_eng_documents_package').on('eng_documents').execute();
    await db.schema.alterTable('eng_documents').dropColumn('vendor_number').execute();
    await db.schema.alterTable('eng_documents').dropColumn('package_id').execute();
    await db.schema.dropTable('eng_packages').execute();
  },
};
