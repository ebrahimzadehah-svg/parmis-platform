/* The professional incident case (ADR-046 phase B; docs/architecture/INCIDENT_MANAGEMENT_ARCHITECTURE.md): event types,
   actual and potential severity in four dimensions, the people affected in their own table (medical details kept apart
   from the incident), the lifecycle statuses, the status and classification history, the process-safety tier and the
   regulatory reporting. Additive: the status list only grows, no column is dropped, and every existing incident keeps
   its data (its single person becomes a row of the new table, its classification is carried over as verified). */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, toBin, uuidv7, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const SEV: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };
const PEOPLE: Record<string, number> = { 'first-aid': 1, medical: 2, restricted: 2, 'lost-time': 3, fatality: 4 };

export const hseCase: Migration = {
  async up(db) {
    await sql`ALTER TABLE hse_incidents MODIFY COLUMN status ${enumOf('draft', 'reported', 'assessed', 'investigating', 'review', 'actions', 'closed', 'archived', 'void')} NOT NULL`.execute(db);
    await db.schema.alterTable('hse_incidents')
      .addColumn('event_types', 'json')
      /* { actual: {people, environment, asset, operations}, potential: {…} } on the 0–5 scale */
      .addColumn('severity', 'json')
      .addColumn('investigation_required', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('investigation_owner', UUID)
      .addColumn('investigation_due', 'date')
      .addColumn('assessed_by', UUID)
      .addColumn('assessed_at', INSTANT)
      .addColumn('reviewed_by', UUID)
      .addColumn('reviewed_at', INSTANT)
      .addColumn('process_safety', 'json')
      .addColumn('regulatory', 'json')
      .addColumn('reopened', 'integer', (c) => c.notNull().defaultTo(0))
      .execute();

    /* medical details of each person: read only by the safety officers (and the reporter for the names he gave) */
    await tenantForeignKey(withStd(createTenantTable(db, 'hse_incident_persons')
      .addColumn('incident_id', UUID, (c) => c.notNull())
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('person', 'varchar(200)', (c) => c.notNull())
      .addColumn('employer', enumOf('own', 'subcontractor', 'third-party'), (c) => c.notNull())
      .addColumn('employer_name', 'varchar(200)')
      .addColumn('job_title', 'varchar(120)')
      .addColumn('injury_class', enumOf('first-aid', 'medical', 'restricted', 'lost-time', 'fatality'))
      .addColumn('illness', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('permanent', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('body_part', 'varchar(120)')
      .addColumn('nature', 'varchar(200)')
      .addColumn('days_away', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('days_restricted', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('return_to_work', enumOf('not-off', 'off', 'restricted', 'returned'))
      .addColumn('seq', 'integer', (c) => c.notNull().defaultTo(0))), 'incident_id', 'hse_incidents').execute();
    await db.schema.createIndex('ix_hse_incident_persons').on('hse_incident_persons').columns(['tenant_id', 'incident_id']).execute();

    /* every change of status and of classification, with who, when and why */
    await tenantForeignKey(createTenantTable(db, 'hse_incident_history')
      .addColumn('incident_id', UUID, (c) => c.notNull())
      .addColumn('kind', enumOf('status', 'classification', 'process-safety', 'regulatory'), (c) => c.notNull())
      .addColumn('from_value', 'json')
      .addColumn('to_value', 'json')
      .addColumn('note', 'varchar(1000)')
      .addColumn('by_user', UUID, (c) => c.notNull())
      .addColumn('at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`)), 'incident_id', 'hse_incidents').execute();
    await db.schema.createIndex('ix_hse_incident_history').on('hse_incident_history').columns(['tenant_id', 'incident_id', 'at']).execute();

    /* carry the H-1 incidents over */
    const rows = await db.selectFrom('hse_incidents').selectAll().execute();
    for (const r of rows) {
      const potential = SEV[String(r.potential)] ?? 2;
      const people = r.kind === 'injury' && r.injury_class ? (r.permanent ? 4 : PEOPLE[String(r.injury_class)] ?? 0) : 0;
      const actual = { people, environment: r.kind === 'environment' ? 2 : 0, asset: r.kind === 'property' ? 2 : 0, operations: 0 };
      const required = (r.kind === 'injury' && (r.permanent || (r.injury_class && r.injury_class !== 'first-aid'))) || potential >= 3;
      const types = r.kind === 'injury' ? ['injury'] : r.kind === 'environment' ? ['environmental-release'] : r.kind === 'property' ? ['property-damage'] : ['near-miss'];
      await db.updateTable('hse_incidents').set({
        event_types: JSON.stringify(types), severity: JSON.stringify({ actual, potential: { people: Math.max(potential, people), environment: 0, asset: 0, operations: 0 } }),
        investigation_required: !!required,
        /* an H-1 incident under investigation or closed was classified by a safety officer */
        ...(r.status === 'investigating' || r.status === 'closed' ? { assessed_by: r.updated_by ?? r.reported_by, assessed_at: r.updated_at } : {}),
      }).where('id', '=', r.id).where('tenant_id', '=', r.tenant_id).execute();
      if (r.kind === 'injury' && r.person) {
        await db.insertInto('hse_incident_persons').values({
          id: toBin(uuidv7()), tenant_id: r.tenant_id, incident_id: r.id, project_id: r.project_id, person: r.person, employer: r.employer ?? 'own', employer_name: r.employer_name ?? null, job_title: r.job_title ?? null,
          injury_class: r.injury_class ?? null, permanent: !!r.permanent, body_part: r.body_part ?? null, nature: r.nature ?? null, days_away: r.days_away ?? 0, days_restricted: r.days_restricted ?? 0, seq: 0,
          created_by: r.created_by, updated_by: r.updated_by,
        }).execute();
      }
    }
  },
};
