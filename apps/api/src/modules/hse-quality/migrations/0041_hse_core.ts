/* Health and safety, step H-1 (docs/modules/hse-quality.md 3): incidents with their investigation, safety observations,
   corrective and preventive actions, and manual man-hours that replace the daily reports' for their days. Photos are
   files of the documents service. Additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const hseCore: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'hse_incidents')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('legal_entity_id', UUID)
      .addColumn('org_unit_id', UUID)
      .addColumn('number', 'varchar(60)', (c) => c.notNull())
      .addColumn('kind', enumOf('injury', 'near-miss', 'environment', 'property'), (c) => c.notNull())
      .addColumn('occurred_on', 'date', (c) => c.notNull())
      .addColumn('occurred_time', 'varchar(5)')
      .addColumn('title', 'varchar(300)', (c) => c.notNull())
      .addColumn('location', 'varchar(200)')
      .addColumn('activity_id', UUID)
      .addColumn('description', 'text')
      .addColumn('immediate_action', 'text')
      .addColumn('potential', enumOf('low', 'medium', 'high', 'critical'), (c) => c.notNull())
      .addColumn('injury_class', enumOf('first-aid', 'medical', 'restricted', 'lost-time', 'fatality'))
      .addColumn('days_away', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('days_restricted', 'integer', (c) => c.notNull().defaultTo(0))
      /* the person: a member's id or a name; shown only to the safety officers and the reporter when private */
      .addColumn('person', 'varchar(200)')
      .addColumn('employer', enumOf('own', 'subcontractor'))
      .addColumn('employer_name', 'varchar(200)')
      .addColumn('job_title', 'varchar(120)')
      .addColumn('body_part', 'varchar(120)')
      .addColumn('nature', 'varchar(200)')
      .addColumn('privacy', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('status', enumOf('reported', 'investigating', 'closed', 'void'), (c) => c.notNull())
      .addColumn('investigation', 'json')
      .addColumn('reported_by', UUID, (c) => c.notNull())
      .addColumn('closed_by', UUID)
      .addColumn('closed_at', INSTANT)
      .addColumn('void_reason', 'varchar(1000)')
      .addUniqueConstraint('uq_hse_incidents_number', ['tenant_id', 'number'])).execute();
    await db.schema.createIndex('ix_hse_incidents_project').on('hse_incidents').columns(['tenant_id', 'project_id', 'occurred_on']).execute();

    await withStd(createTenantTable(db, 'hse_observations')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('legal_entity_id', UUID)
      .addColumn('org_unit_id', UUID)
      .addColumn('number', 'varchar(60)', (c) => c.notNull())
      .addColumn('kind', enumOf('unsafe-act', 'unsafe-condition', 'positive', 'environment'), (c) => c.notNull())
      .addColumn('category', 'varchar(30)', (c) => c.notNull())
      .addColumn('observed_on', 'date', (c) => c.notNull())
      .addColumn('location', 'varchar(200)')
      .addColumn('description', 'varchar(3000)', (c) => c.notNull())
      .addColumn('risk', enumOf('low', 'medium', 'high'), (c) => c.notNull())
      .addColumn('stop_work', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('assignee_user_id', UUID)
      .addColumn('due_on', 'date')
      .addColumn('status', enumOf('open', 'closed', 'void'), (c) => c.notNull())
      .addColumn('close_note', 'varchar(1000)')
      .addColumn('closed_by', UUID)
      .addColumn('closed_at', INSTANT)
      .addColumn('void_reason', 'varchar(1000)')
      .addColumn('reported_by', UUID, (c) => c.notNull())
      .addUniqueConstraint('uq_hse_observations_number', ['tenant_id', 'number'])).execute();
    await db.schema.createIndex('ix_hse_observations_project').on('hse_observations').columns(['tenant_id', 'project_id', 'observed_on']).execute();

    await withStd(createTenantTable(db, 'hse_actions')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('source_type', enumOf('incident', 'observation'), (c) => c.notNull())
      .addColumn('source_id', UUID, (c) => c.notNull())
      .addColumn('title', 'varchar(300)', (c) => c.notNull())
      .addColumn('kind', enumOf('corrective', 'preventive'), (c) => c.notNull())
      .addColumn('owner_user_id', UUID, (c) => c.notNull())
      .addColumn('due_on', 'date', (c) => c.notNull())
      .addColumn('status', enumOf('open', 'done', 'verified', 'cancelled'), (c) => c.notNull())
      /* every step with its note: done, verified, reopened (not effective), cancelled */
      .addColumn('history', 'json')
      .addColumn('done_at', INSTANT)
      .addColumn('verified_by', UUID)
      .addColumn('verified_at', INSTANT)).execute();
    await db.schema.createIndex('ix_hse_actions_source').on('hse_actions').columns(['tenant_id', 'source_type', 'source_id']).execute();
    await db.schema.createIndex('ix_hse_actions_owner').on('hse_actions').columns(['tenant_id', 'owner_user_id', 'status']).execute();

    await withStd(createTenantTable(db, 'hse_exposure')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('from_on', 'date', (c) => c.notNull())
      .addColumn('to_on', 'date', (c) => c.notNull())
      .addColumn('hours', sql`decimal(16,2)`, (c) => c.notNull())
      .addColumn('people', 'integer')
      .addColumn('note', 'varchar(500)')).execute();
  },
};
