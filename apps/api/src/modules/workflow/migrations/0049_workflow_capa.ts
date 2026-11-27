/* One action register for every module (ADR-047 phase 4; docs/architecture/CAPA_MANAGEMENT_FRAMEWORK.md). Corrective and
   preventive actions of the safety module and the follow-up items of forms become rows of wf_capa_actions, with the
   same ids, so links, files and history keep working. Steps: assigned, in progress, implemented, verified, then
   effective, partially effective or not effective (reopened); simple items are completed; temporary controls are
   superseded by their permanent action; cancelled. Additive: hse_actions and frm_actions stay as they were (not written
   any more) until the owner decides to remove them. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const workflowCapa: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'wf_capa_actions')
      .addColumn('reference', 'varchar(60)')
      .addColumn('source_module', 'varchar(40)', (c) => c.notNull())
      .addColumn('source_type', 'varchar(40)', (c) => c.notNull())
      .addColumn('source_id', UUID, (c) => c.notNull())
      .addColumn('source_ref', 'json')
      .addColumn('project_id', UUID)
      .addColumn('operational_unit_id', UUID)
      .addColumn('legal_entity_id', UUID)
      .addColumn('org_unit_id', UUID)
      .addColumn('title', 'varchar(500)', (c) => c.notNull())
      .addColumn('description', 'varchar(3000)')
      .addColumn('kind', enumOf('immediate', 'containment', 'corrective', 'preventive', 'systemic', 'lessons'), (c) => c.notNull())
      .addColumn('priority', enumOf('low', 'medium', 'high', 'critical'), (c) => c.notNull().defaultTo('medium'))
      .addColumn('control_level', enumOf('elimination', 'substitution', 'engineering', 'administrative', 'ppe'))
      .addColumn('cause_id', 'varchar(40)')
      .addColumn('finding_ids', 'json')
      .addColumn('risk_objective', 'varchar(1000)')
      .addColumn('residual_risk', enumOf('low', 'medium', 'high', 'critical'))
      .addColumn('responsible_org', 'varchar(200)')
      .addColumn('resources', 'varchar(1000)')
      .addColumn('owner_user_id', UUID)
      .addColumn('owner_name', 'varchar(200)')
      .addColumn('due_on', 'date')
      .addColumn('original_due', 'date')
      .addColumn('extensions', 'json')
      .addColumn('estimated_cost', sql`decimal(16,2)`)
      .addColumn('actual_cost', sql`decimal(16,2)`)
      .addColumn('currency', 'char(3)')
      .addColumn('effectiveness_criteria', 'varchar(1000)')
      .addColumn('effectiveness_due', 'date')
      .addColumn('evidence_note', 'varchar(1000)')
      .addColumn('status', enumOf('assigned', 'in-progress', 'implemented', 'verified', 'effective', 'partially-effective', 'ineffective', 'completed', 'superseded', 'cancelled'), (c) => c.notNull())
      /* the source's policy for this action: verified by someone, and by someone other than the owner */
      .addColumn('verification', 'boolean', (c) => c.notNull().defaultTo(true))
      .addColumn('temporary', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('permanent_action_id', UUID)
      .addColumn('round', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('history', 'json')
      .addColumn('note', 'varchar(1000)')
      .addColumn('implemented_at', INSTANT)
      .addColumn('verified_by', UUID)
      .addColumn('verified_at', INSTANT)
      .addColumn('reviewed_by', UUID)
      .addColumn('reviewed_at', INSTANT)
      .addColumn('closed_by', UUID)
      .addColumn('closed_at', INSTANT)).execute();
    await db.schema.createIndex('ix_wf_capa_source').on('wf_capa_actions').columns(['tenant_id', 'source_module', 'source_type', 'source_id']).execute();
    await db.schema.createIndex('ix_wf_capa_owner').on('wf_capa_actions').columns(['tenant_id', 'owner_user_id', 'status']).execute();
    await db.schema.createIndex('ix_wf_capa_project').on('wf_capa_actions').columns(['tenant_id', 'project_id', 'status']).execute();
    await db.schema.createIndex('ix_wf_capa_unit').on('wf_capa_actions').columns(['tenant_id', 'operational_unit_id', 'status']).execute();

    /* the safety actions, same ids; open, done (to verify), verified (effective), cancelled */
    await sql`INSERT INTO wf_capa_actions (tenant_id, id, reference, source_module, source_type, source_id, project_id, operational_unit_id, title, kind, priority, control_level, cause_id,
        risk_objective, responsible_org, owner_user_id, due_on, original_due, extensions, estimated_cost, actual_cost, currency, effectiveness_criteria, effectiveness_due, evidence_note,
        status, verification, history, implemented_at, verified_by, verified_at, closed_at, created_at, created_by, updated_at, updated_by, version)
      SELECT a.tenant_id, a.id, a.reference, 'hse-quality', a.source_type, a.source_id, a.project_id, a.operational_unit_id, a.title,
        COALESCE(a.action_type, a.kind), a.priority, a.control_level, a.cause_id, a.risk_objective, a.responsible_org, a.owner_user_id, a.due_on, COALESCE(a.original_due, a.due_on), a.extensions,
        a.estimated_cost, a.actual_cost, a.currency, a.effectiveness_criteria, a.effectiveness_due, a.evidence_note,
        CASE a.status WHEN 'open' THEN 'assigned' WHEN 'done' THEN 'implemented' WHEN 'verified' THEN 'effective' ELSE 'cancelled' END, 1, a.history, a.done_at, a.verified_by, a.verified_at,
        CASE WHEN a.status IN ('verified', 'cancelled') THEN a.updated_at ELSE NULL END, a.created_at, a.created_by, a.updated_at, a.updated_by, a.version
      FROM hse_actions a`.execute(db);
    /* the follow-up items of forms: completed by their owner, no verification */
    await sql`INSERT INTO wf_capa_actions (tenant_id, id, source_module, source_type, source_id, source_ref, project_id, operational_unit_id, legal_entity_id, org_unit_id, title, kind, priority,
        owner_user_id, owner_name, due_on, original_due, status, verification, note, closed_at, closed_by, history, created_at, created_by, updated_at, updated_by, version)
      SELECT f.tenant_id, f.id, 'forms', 'submission', f.submission_id, JSON_OBJECT('formKey', f.form_key, 'fieldKey', f.field_key, 'row', f.row_no), f.project_id, f.operational_unit_id, f.legal_entity_id, f.org_unit_id,
        f.what, 'corrective', 'medium', f.owner_user_id, f.owner_name, f.due_on, f.due_on,
        CASE f.status WHEN 'open' THEN 'assigned' WHEN 'done' THEN 'completed' ELSE 'cancelled' END, 0, f.note, f.closed_at, f.closed_by, JSON_ARRAY(), f.created_at, f.created_by, f.updated_at, f.updated_by, f.version
      FROM frm_actions f`.execute(db);
    /* the files of the safety actions follow them */
    await sql`UPDATE doc_links SET owner_module = 'workflow', owner_type = 'capa-action' WHERE owner_module = 'hse-quality' AND owner_type = 'action'`.execute(db);
  },
};
