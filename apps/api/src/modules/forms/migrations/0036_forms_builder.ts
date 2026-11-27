/* F-2 (docs/modules/forms.md 4): forms a company builds itself, and the action items of minutes and other action-plan
   tables. Additive: definitions gain the builder's draft and the settings published with each version (a version keeps
   its own copy, so a form is always read as it was published); action items get a table of their own, filed in the
   same project or unit as the form they come from. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const formsBuilder: Migration = {
  async up(db) {
    await db.schema.alterTable('frm_definitions').addColumn('draft', 'json').execute();
    await db.schema.alterTable('frm_definitions').addColumn('settings', 'json').execute();
    await db.schema.alterTable('frm_versions').addColumn('settings', 'json').execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'frm_actions')
      .addColumn('submission_id', UUID, (c) => c.notNull())
      .addColumn('form_key', 'varchar(60)', (c) => c.notNull())
      .addColumn('field_key', 'varchar(40)', (c) => c.notNull())
      .addColumn('row_no', 'integer', (c) => c.notNull())
      .addColumn('what', 'varchar(500)', (c) => c.notNull())
      /* a member of the company, or the name of someone outside it */
      .addColumn('owner_user_id', UUID)
      .addColumn('owner_name', 'varchar(200)')
      .addColumn('due_on', 'date')
      .addColumn('status', enumOf('open', 'done', 'cancelled'), (c) => c.notNull())
      .addColumn('note', 'varchar(1000)')
      .addColumn('closed_at', INSTANT)
      .addColumn('closed_by', UUID)
      .addColumn('project_id', UUID)
      .addColumn('operational_unit_id', UUID)
      .addColumn('legal_entity_id', UUID)
      .addColumn('org_unit_id', UUID)
      .addUniqueConstraint('uq_frm_actions_row', ['tenant_id', 'submission_id', 'field_key', 'row_no'])), 'submission_id', 'frm_submissions').execute();
    await db.schema.createIndex('ix_frm_actions_owner').on('frm_actions').columns(['tenant_id', 'owner_user_id', 'status']).execute();
    await db.schema.createIndex('ix_frm_actions_project').on('frm_actions').columns(['tenant_id', 'project_id', 'status']).execute();
    await db.schema.createIndex('ix_frm_actions_unit').on('frm_actions').columns(['tenant_id', 'operational_unit_id', 'status']).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
