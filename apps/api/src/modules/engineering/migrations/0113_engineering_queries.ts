/* Engineering E-2b (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 10): technical queries (RFI / TQ). One register of
   queries going to the client or consultant, coming from a vendor or subcontractor, and raised internally (site to
   engineering); each with its references to documents at their revision, whose turn it is, the date its answer is due,
   the cost and schedule impact, the answer and who closed it. Nothing is deleted: a query is voided with its reason. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, UUID, withStd } from '@pax/db';

const IMPACT = sql`enum('none','tbd','yes')`;

export const engineeringQueries: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'eng_queries')
      .addColumn('project_id', UUID, (c) => c.notNull())
      /* given when the query is raised or sent (a draft has none) */
      .addColumn('number', 'varchar(60)')
      .addColumn('direction', sql`enum('outgoing','incoming','internal')`, (c) => c.notNull())
      /* the other party: the client or consultant asked, the vendor or subcontractor asking */
      .addColumn('party', 'varchar(200)')
      .addColumn('package_id', UUID)
      .addColumn('their_ref', 'varchar(80)')
      .addColumn('via', sql`enum('letter','email','client-system','hand','pax')`)
      .addColumn('subject', 'varchar(300)', (c) => c.notNull())
      .addColumn('question', 'varchar(4000)', (c) => c.notNull())
      .addColumn('proposal', 'varchar(4000)')
      .addColumn('discipline', 'varchar(10)', (c) => c.notNull())
      .addColumn('priority', sql`enum('normal','urgent')`, (c) => c.notNull())
      .addColumn('location', 'varchar(200)')
      /* the documents it is about, each at the revision it was asked against */
      .addColumn('refs', 'json', (c) => c.notNull())
      .addColumn('required_by', 'date')
      .addColumn('raised_on', 'date')
      .addColumn('due_on', 'date')
      .addColumn('cost_impact', IMPACT, (c) => c.notNull())
      .addColumn('cost_note', 'varchar(200)')
      .addColumn('schedule_impact', IMPACT, (c) => c.notNull())
      .addColumn('schedule_days', 'integer')
      /* the answer asks for a new revision of a referenced document */
      .addColumn('revision_needed', 'boolean', (c) => c.notNull().defaultTo(false))
      /* who answers on our side (an incoming or internal query) */
      .addColumn('responsible_user_id', UUID)
      .addColumn('state', sql`enum('draft','open','answered','closed','void')`, (c) => c.notNull())
      .addColumn('answer', 'varchar(4000)')
      .addColumn('answer_ref', 'varchar(120)')
      .addColumn('answered_on', 'date')
      .addColumn('answered_by', UUID)
      .addColumn('closed_on', 'date')
      .addColumn('closed_by', UUID)
      .addColumn('void_reason', 'varchar(500)')
      /* the change proposed to project controls (a trend), once */
      .addColumn('change_proposed_on', 'date')
      .addColumn('history', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_eng_queries_number', ['tenant_id', 'project_id', 'number'])).execute();
    await db.schema.createIndex('ix_eng_queries_state').on('eng_queries').columns(['tenant_id', 'project_id', 'state']).execute();
  },
  async down(db) {
    await db.schema.dropTable('eng_queries').execute();
  },
};
