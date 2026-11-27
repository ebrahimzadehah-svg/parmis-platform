/* Forms (PHASE6_PLAN 6.2; docs/modules/forms.md 3). A definition per form of the company (a ready-made template copied in
   on first use, or one built in the form builder), immutable published versions, and the submissions: data validated
   against the pinned version, number, status, the approval request of the workflow engine and the cycle with the
   client (sent, due, answer). */
import { sql, type Migration } from 'kysely';
import { UUID, INSTANT, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const formsCore: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'frm_definitions')
      .addColumn('key', 'varchar(60)', (c) => c.notNull())
      .addColumn('origin', enumOf('template', 'custom'), (c) => c.notNull())
      .addColumn('template_key', 'varchar(60)')
      /* hash of the shipped template the current version came from: a changed template publishes a new version */
      .addColumn('template_hash', 'char(64)')
      .addColumn('code', 'varchar(10)', (c) => c.notNull())
      .addColumn('name_i18n', 'json', (c) => c.notNull())
      .addColumn('status', enumOf('active', 'archived'), (c) => c.notNull().defaultTo('active'))
      .addColumn('current_version_id', UUID)
      .addUniqueConstraint('uq_frm_definitions_key', ['tenant_id', 'key'])).execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'frm_versions')
      .addColumn('definition_id', UUID, (c) => c.notNull())
      .addColumn('version_no', 'integer', (c) => c.notNull())
      .addColumn('schema', 'json', (c) => c.notNull())
      .addColumn('published_by', UUID)
      .addColumn('published_at', INSTANT, (c) => c.notNull())
      .addUniqueConstraint('uq_frm_versions_no', ['tenant_id', 'definition_id', 'version_no'])), 'definition_id', 'frm_definitions').execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'frm_submissions')
      .addColumn('definition_id', UUID, (c) => c.notNull())
      .addColumn('version_id', UUID, (c) => c.notNull())
      .addColumn('form_key', 'varchar(60)', (c) => c.notNull())
      .addColumn('project_id', UUID)
      .addColumn('legal_entity_id', UUID)
      .addColumn('org_unit_id', UUID)
      .addColumn('title', 'varchar(300)', (c) => c.notNull())
      .addColumn('data', 'json', (c) => c.notNull())
      .addColumn('amount', sql`decimal(20,2)`)
      .addColumn('currency', 'char(3)')
      .addColumn('number', 'varchar(60)')
      /* a revision asked by the client keeps the number: revision 0, 1, 2 ... */
      .addColumn('revision', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('previous_id', UUID)
      .addColumn('status', enumOf('draft', 'in_approval', 'returned', 'approved', 'rejected', 'final', 'voided'), (c) => c.notNull())
      .addColumn('request_id', UUID)
      .addColumn('return_reason', 'varchar(1000)')
      .addColumn('submitted_at', INSTANT)
      .addColumn('decided_at', INSTANT)
      .addColumn('void_reason', 'varchar(1000)')
      .addColumn('client_status', enumOf('sent', 'closed', 'revise'))
      .addColumn('client_sent_on', 'date')
      .addColumn('client_sent_ref', 'varchar(120)')
      .addColumn('client_due_on', 'date')
      .addColumn('client_result', 'varchar(20)')
      .addColumn('client_answer', 'varchar(4000)')
      .addColumn('client_answered_on', 'date')
      .addColumn('client_answer_ref', 'varchar(120)')
      .addColumn('superseded_by', UUID)), 'definition_id', 'frm_definitions').execute();
    await db.schema.createIndex('ix_frm_submissions_project').on('frm_submissions').columns(['tenant_id', 'project_id', 'form_key']).execute();
    await db.schema.createIndex('ix_frm_submissions_creator').on('frm_submissions').columns(['tenant_id', 'created_by']).execute();
    await db.schema.createIndex('ix_frm_submissions_request').on('frm_submissions').columns(['tenant_id', 'request_id']).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
