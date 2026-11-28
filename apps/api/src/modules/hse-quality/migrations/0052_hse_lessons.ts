/* Lessons learned and safety alerts with acknowledgment (ADR-047 phase 5b; LESSONS_LEARNED_AND_SAFETY_ALERTS.md), and
   man-hours of a site without a project. A lesson comes from a place (a project or a site) or from the company; its
   audience is the company or chosen places; the people it was sent to are kept when it is published, each with the
   time they confirmed reading it. Additive: two new tables; hse_exposure gets operational_unit_id and project_id
   becomes optional (existing rows keep their project and get its unit). */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

export const hseLessons: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'hse_lessons')
      .addColumn('reference', 'varchar(60)')
      .addColumn('kind', sql`enum('lesson','alert')`, (c) => c.notNull())
      .addColumn('urgency', sql`enum('routine','important','critical')`, (c) => c.notNull().defaultTo('routine'))
      .addColumn('state', sql`enum('draft','review','published','withdrawn')`, (c) => c.notNull())
      .addColumn('title', 'varchar(300)', (c) => c.notNull())
      .addColumn('what_happened', 'text')
      .addColumn('why', 'text')
      .addColumn('learnings', 'json')
      .addColumn('recommendations', 'json')
      .addColumn('tags', 'json')
      .addColumn('source_incident_id', UUID)
      .addColumn('project_id', UUID)
      .addColumn('operational_unit_id', UUID)
      .addColumn('legal_entity_id', UUID)
      .addColumn('org_unit_id', UUID)
      .addColumn('audience', 'json')
      .addColumn('requires_ack', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('ack_days', 'integer')
      .addColumn('ack_due', 'date')
      .addColumn('anonymised_by', UUID)
      .addColumn('published_by', UUID)
      .addColumn('published_at', INSTANT)
      .addColumn('withdrawn_by', UUID)
      .addColumn('withdrawn_at', INSTANT)
      .addColumn('withdraw_reason', 'varchar(1000)')
      .addColumn('replaces_id', UUID)
      .addColumn('follow_up', 'varchar(60)')
      .addColumn('history', 'json')).execute();
    await db.schema.createIndex('ix_hse_lessons_state').on('hse_lessons').columns(['tenant_id', 'state', 'published_at']).execute();
    await db.schema.createIndex('ix_hse_lessons_incident').on('hse_lessons').columns(['tenant_id', 'source_incident_id']).execute();

    await createTenantTable(db, 'hse_lesson_recipients')
      .addColumn('lesson_id', UUID, (c) => c.notNull())
      .addColumn('user_id', UUID, (c) => c.notNull())
      .addColumn('sent_at', INSTANT, (c) => c.notNull())
      .addColumn('acknowledged_at', INSTANT)
      .addColumn('ack_note', 'varchar(500)')
      .addColumn('follow_up', 'varchar(60)')
      .addUniqueConstraint('uq_hse_lesson_recipient', ['tenant_id', 'lesson_id', 'user_id']).execute();
    await db.schema.createIndex('ix_hse_lesson_recipients_user').on('hse_lesson_recipients').columns(['tenant_id', 'user_id', 'acknowledged_at']).execute();

    await sql`ALTER TABLE hse_exposure MODIFY project_id binary(16) NULL`.execute(db);
    await db.schema.alterTable('hse_exposure').addColumn('operational_unit_id', UUID).execute();
    await sql`UPDATE hse_exposure e JOIN core_projects p ON p.tenant_id = e.tenant_id AND p.id = e.project_id SET e.operational_unit_id = p.operational_unit_id WHERE e.operational_unit_id IS NULL`.execute(db);
    await db.schema.createIndex('ix_hse_exposure_unit').on('hse_exposure').columns(['tenant_id', 'operational_unit_id', 'from_on']).execute();
  },
};
