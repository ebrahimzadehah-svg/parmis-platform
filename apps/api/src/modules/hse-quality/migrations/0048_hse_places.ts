/* Incidents of any place, and the flash report (ADR-047 phase 3; docs/architecture/INCIDENT_MANAGEMENT_LIFECYCLE.md).
   A project is no longer required: an incident belongs to a project, or to a site, factory or plant (an operational
   unit) with its legal entity; its actions and people follow it. The flash report records when the event was found
   and when the employer knew (the triggers of legal deadlines), the emergency response, and which facts are still to
   verify. Additive: project_id only becomes optional; existing incidents get the unit of their project. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID } from '@pax/db';

export const hsePlaces: Migration = {
  async up(db) {
    for (const t of ['hse_incidents', 'hse_actions', 'hse_incident_persons', 'hse_investigations']) await sql`ALTER TABLE ${sql.raw(t)} MODIFY project_id binary(16) NULL`.execute(db);
    await db.schema.alterTable('hse_incidents')
      .addColumn('operational_unit_id', UUID)
      .addColumn('discovered_at', INSTANT)
      .addColumn('employer_aware_at', INSTANT)
      .addColumn('emergency', sql`enum('none','first-aid','medical','ambulance','fire-brigade','evacuation','unknown')`)
      .addColumn('to_verify', 'json')
      .execute();
    await db.schema.alterTable('hse_actions').addColumn('operational_unit_id', UUID).execute();
    await sql`UPDATE hse_incidents i JOIN core_projects p ON p.tenant_id = i.tenant_id AND p.id = i.project_id SET i.operational_unit_id = p.operational_unit_id WHERE i.operational_unit_id IS NULL`.execute(db);
    await sql`UPDATE hse_actions a JOIN core_projects p ON p.tenant_id = a.tenant_id AND p.id = a.project_id SET a.operational_unit_id = p.operational_unit_id WHERE a.operational_unit_id IS NULL`.execute(db);
    await db.schema.createIndex('ix_hse_incidents_unit').on('hse_incidents').columns(['tenant_id', 'operational_unit_id', 'occurred_on']).execute();
  },
};
