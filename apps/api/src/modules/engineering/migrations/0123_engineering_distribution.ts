/* Engineering E-2f (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 14): the distribution matrix of a project and
   the controlled copies made from it when a revision is issued, each with its receipt and, once a later revision is
   issued, the day it was superseded. Additive: two new tables. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, UUID, withStd } from '@pax/db';

const ROLE = sql`enum('action','information')`;
const MEDIUM = sql`enum('electronic','paper','both')`;

export const engineeringDistribution: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'eng_distribution_rules')
      .addColumn('project_id', UUID, (c) => c.notNull())
      /* null: any discipline, any type; an empty purpose list: every purpose */
      .addColumn('discipline', 'varchar(10)')
      .addColumn('doc_type', 'varchar(30)')
      .addColumn('purposes', 'json', (c) => c.notNull())
      /* a colleague in PAX, or a party outside it by name */
      .addColumn('recipient_user_id', UUID)
      .addColumn('recipient_name', 'varchar(200)')
      .addColumn('role', ROLE, (c) => c.notNull())
      .addColumn('medium', MEDIUM, (c) => c.notNull())
      .addColumn('copies', 'integer')
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addColumn('history', 'json', (c) => c.notNull())).execute();
    await db.schema.createIndex('ix_eng_distribution_rules_project').on('eng_distribution_rules').columns(['tenant_id', 'project_id', 'active']).execute();
    await withStd(createTenantTable(db, 'eng_copies')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('document_id', UUID, (c) => c.notNull())
      .addColumn('revision_id', UUID, (c) => c.notNull())
      .addColumn('transmittal_id', UUID, (c) => c.notNull())
      .addColumn('recipient_user_id', UUID)
      .addColumn('recipient_name', 'varchar(200)')
      .addColumn('role', ROLE, (c) => c.notNull())
      .addColumn('medium', MEDIUM, (c) => c.notNull())
      .addColumn('copies', 'integer')
      .addColumn('sent_on', 'date', (c) => c.notNull())
      /* the receipt: by the colleague in their own session, or recorded by document control for an outside party */
      .addColumn('ack_on', 'date')
      .addColumn('ack_by', UUID)
      .addColumn('ack_ref', 'varchar(120)')
      /* a later revision of the document was issued: this copy is out of date */
      .addColumn('superseded_on', 'date')
      .addColumn('superseded_by', UUID)).execute();
    await db.schema.createIndex('ix_eng_copies_recipient').on('eng_copies').columns(['tenant_id', 'recipient_user_id', 'superseded_on']).execute();
    await db.schema.createIndex('ix_eng_copies_document').on('eng_copies').columns(['tenant_id', 'document_id']).execute();
    await db.schema.createIndex('ix_eng_copies_transmittal').on('eng_copies').columns(['tenant_id', 'transmittal_id']).execute();
  },
  async down(db) {
    await db.schema.dropTable('eng_copies').execute();
    await db.schema.dropTable('eng_distribution_rules').execute();
  },
};
