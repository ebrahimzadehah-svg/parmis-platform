/* Engineering and document control, E-1 (ADR-089; docs/modules/ENGINEERING_DESIGN.md): the project's documents, their
   revisions (with the file of each in the documents service), the internal review (the shared approval engine), the
   transmittals with the client's answer per document, and the comment resolution sheet. Nothing is deleted: a document
   is cancelled with its reason, a revision once issued never changes, a later issue supersedes it. Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, tenantForeignKey, UUID, withStd } from '@pax/db';

/* a code of the project's code set (ADR-089: owners use different sets) */
const CODE = sql`varchar(4)`;
const PURPOSE = sql`enum('IFI','IFR','IFA','IFC','ABD')`;

export const engineeringCore: Migration = {
  async up(db) {
    /* the project's choices: revision format, whether code 2 is final, the default client approval and answer delay */
    await withStd(createTenantTable(db, 'eng_project_settings')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('rev_format', sql`enum('alpha-then-numeric','n','n2','a')`, (c) => c.notNull())
      .addColumn('client_approval', 'boolean', (c) => c.notNull())
      .addColumn('answer_days', 'integer', (c) => c.notNull())
      /* the client's code set (each code says whether work may proceed, whether a resubmission is needed and whether it
         counts as approval), the progress credits by document type, and how days are counted (calendar or working) */
      .addColumn('code_set', 'json')
      .addColumn('credits', 'json')
      .addColumn('resubmit_days', 'integer')
      .addColumn('working_days', 'boolean', (c) => c.notNull().defaultTo(false))
      /* the owner's option (1405/09/15): the client's or consultant's reviewers answer in PAX itself */
      .addColumn('external_review', 'boolean', (c) => c.notNull().defaultTo(false))
      .addUniqueConstraint('uq_eng_settings_project', ['tenant_id', 'project_id'])).execute();
    await withStd(createTenantTable(db, 'eng_documents')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('number', 'varchar(80)', (c) => c.notNull())
      /* the other party's number for the same document (the client's, or the vendor's) */
      .addColumn('client_number', 'varchar(80)')
      .addColumn('title', 'varchar(300)', (c) => c.notNull())
      .addColumn('discipline', 'varchar(10)', (c) => c.notNull())
      .addColumn('doc_type', 'varchar(30)', (c) => c.notNull())
      .addColumn('originator', sql`enum('own','client','vendor','subcontractor')`, (c) => c.notNull())
      .addColumn('weight', sql`decimal(9,3)`)
      .addColumn('planned_on', 'date')
      /* the schedule activity this document's progress drives (project controls, ADR-089) */
      .addColumn('activity_id', UUID)
      .addColumn('client_approval', 'boolean', (c) => c.notNull())
      .addColumn('status', sql`enum('active','cancelled')`, (c) => c.notNull())
      .addColumn('cancel_reason', 'varchar(500)')
      .addColumn('history', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_eng_documents_number', ['tenant_id', 'project_id', 'number'])).execute();
    await db.schema.createIndex('ix_eng_documents_activity').on('eng_documents').columns(['tenant_id', 'activity_id']).execute();
    await tenantForeignKey(withStd(createTenantTable(db, 'eng_revisions')
      .addColumn('document_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(3)', (c) => c.notNull())
      .addColumn('purpose', PURPOSE)
      .addColumn('description', 'varchar(1000)')
      .addColumn('state', sql`enum('draft','in-review','approved','issued','superseded','cancelled')`, (c) => c.notNull())
      .addColumn('request_id', UUID)
      .addColumn('author_user_id', UUID, (c) => c.notNull())
      .addColumn('issued_on', 'date')
      .addColumn('transmittal_id', UUID)
      .addColumn('client_code', CODE)
      .addColumn('client_answered_on', 'date')
      .addColumn('history', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_eng_revisions_code', ['tenant_id', 'document_id', 'code'])), 'document_id', 'eng_documents').execute();
    await withStd(createTenantTable(db, 'eng_transmittals')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('number', 'varchar(60)')
      .addColumn('recipient', 'varchar(200)', (c) => c.notNull())
      .addColumn('via', sql`enum('letter','email','client-system','hand','pax')`, (c) => c.notNull())
      .addColumn('purpose', PURPOSE, (c) => c.notNull())
      .addColumn('note', 'varchar(1000)')
      .addColumn('state', sql`enum('draft','sent','answered','cancelled')`, (c) => c.notNull())
      .addColumn('sent_on', 'date')
      .addColumn('due_on', 'date')
      .addColumn('history', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_eng_transmittals_number', ['tenant_id', 'project_id', 'number'])).execute();
    await tenantForeignKey(tenantForeignKey(withStd(createTenantTable(db, 'eng_transmittal_lines')
      .addColumn('transmittal_id', UUID, (c) => c.notNull())
      .addColumn('document_id', UUID, (c) => c.notNull())
      .addColumn('revision_id', UUID, (c) => c.notNull())
      .addColumn('sheets', 'integer')
      .addColumn('copies', 'integer')
      .addColumn('client_code', CODE)
      .addColumn('answered_on', 'date')
      .addColumn('answer_ref', 'varchar(120)')
      /* who gave the answer: the client's reviewer in PAX, or the document controller who recorded it */
      .addColumn('answered_by', UUID)
      .addUniqueConstraint('uq_eng_transmittal_line', ['tenant_id', 'transmittal_id', 'document_id'])), 'transmittal_id', 'eng_transmittals'), 'revision_id', 'eng_revisions').execute();
    await tenantForeignKey(withStd(createTenantTable(db, 'eng_comments')
      .addColumn('revision_id', UUID, (c) => c.notNull())
      .addColumn('document_id', UUID, (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      .addColumn('source', sql`enum('client','consultant','internal')`, (c) => c.notNull())
      .addColumn('text', 'varchar(2000)', (c) => c.notNull())
      .addColumn('responsible_user_id', UUID)
      .addColumn('due_on', 'date')
      .addColumn('state', sql`enum('open','answered','closed')`, (c) => c.notNull())
      .addColumn('response', 'varchar(2000)')
      .addColumn('response_kind', sql`enum('accepted','not-accepted')`)
      .addColumn('history', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_eng_comment_seq', ['tenant_id', 'revision_id', 'seq'])), 'revision_id', 'eng_revisions').execute();
    /* The record of each approval (the owner, 1405/09/15: the infrastructure of electronic signature, no paid service yet).
       Who decided, when, how (in their own session, recorded for them by someone else, or later with a certificate of a
       licensed authority), what they decided, and the exact files (SHA-256) they decided on: any later change of a file
       is detectable. Never changed nor deleted. */
    await withStd(createTenantTable(db, 'eng_signatures')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('object_type', sql`enum('revision-approval','client-answer')`, (c) => c.notNull())
      .addColumn('object_id', UUID, (c) => c.notNull())
      .addColumn('revision_id', UUID, (c) => c.notNull())
      .addColumn('signer_user_id', UUID, (c) => c.notNull())
      .addColumn('method', sql`enum('session','recorded','certificate')`, (c) => c.notNull())
      .addColumn('statement', 'varchar(200)', (c) => c.notNull())
      .addColumn('files', 'json', (c) => c.notNull())
      .addColumn('certificate', 'json')
      .addColumn('signed_at', sql`datetime(3)`, (c) => c.notNull())).execute();
    await db.schema.createIndex('ix_eng_signatures_revision').on('eng_signatures').columns(['tenant_id', 'revision_id']).execute();
    await db.schema.createIndex('ix_eng_comments_document').on('eng_comments').columns(['tenant_id', 'document_id', 'state']).execute();
  },
  async down(db) {
    for (const t of ['eng_signatures', 'eng_comments', 'eng_transmittal_lines', 'eng_transmittals', 'eng_revisions', 'eng_documents', 'eng_project_settings']) await db.schema.dropTable(t).execute();
  },
};
