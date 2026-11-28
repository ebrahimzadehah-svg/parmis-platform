/* Follow-up of action due dates and management of change (ADR-047 phase 5b; CAPA_MANAGEMENT_FRAMEWORK 9-10).
   follow_up keeps the key of the last reminder, notice or escalation sent (@pax/domain followUpFor), so each is sent
   once. An action that changes plant, a process, a procedure or the organisation is marked for management of change
   and names its change record before it is implemented. link is the page of the action's source, for reminders.
   Additive: new nullable columns only. */
import { sql, type Migration } from 'kysely';

export const workflowFollowUp: Migration = {
  async up(db) {
    await db.schema.alterTable('wf_capa_actions')
      .addColumn('follow_up', 'varchar(60)')
      .addColumn('link', 'varchar(300)')
      .addColumn('moc_required', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('moc_reason', sql`enum('equipment','process','procedure','organisation','material','software')`)
      .addColumn('moc_reference', 'varchar(120)')
      .execute();
    await db.schema.createIndex('ix_wf_capa_follow').on('wf_capa_actions').columns(['tenant_id', 'status', 'due_on']).execute();
  },
};
