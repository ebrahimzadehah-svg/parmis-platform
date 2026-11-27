/* Procedures (ADR-047 phase 2; docs/architecture/PROCEDURE_ENGINE_ARCHITECTURE.md). A procedure has versions (a graph
   checked before publication); a run is one subject (an incident) following one pinned version; its stages are rows
   so "my tasks" is a query; every deadline is a row of its own kind (internal, statutory, contractual…) whose original
   due date is never rewritten; extensions are rows; the run's history is append-only. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const now3 = sql`CURRENT_TIMESTAMP(3)`;

export const workflowProcedures: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'wf_procedures')
      .addColumn('proc_key', 'varchar(120)', (c) => c.notNull())
      .addColumn('subject_module', 'varchar(40)', (c) => c.notNull())
      .addColumn('subject_type', 'varchar(60)', (c) => c.notNull())
      .addColumn('name', 'json', (c) => c.notNull())
      .addColumn('status', enumOf('active', 'retired'), (c) => c.notNull().defaultTo('active'))
      .addColumn('current_version_id', UUID)
      .addColumn('origin', enumOf('shipped', 'custom'), (c) => c.notNull())
      .addUniqueConstraint('uq_wf_procedures_key', ['tenant_id', 'proc_key'])).execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'wf_procedure_versions')
      .addColumn('procedure_id', UUID, (c) => c.notNull())
      .addColumn('version_no', 'integer', (c) => c.notNull())
      .addColumn('status', enumOf('draft', 'pending', 'published', 'retired'), (c) => c.notNull())
      .addColumn('graph', 'json', (c) => c.notNull())
      .addColumn('note', 'varchar(500)')
      .addColumn('effective_from', INSTANT)
      .addColumn('submitted_by', UUID)
      .addColumn('approved_by', UUID)
      .addColumn('published_at', INSTANT)
      .addColumn('published_by', UUID)
      .addUniqueConstraint('uq_wf_procedure_versions', ['tenant_id', 'procedure_id', 'version_no'])), 'procedure_id', 'wf_procedures').execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'wf_procedure_runs')
      .addColumn('procedure_id', UUID, (c) => c.notNull())
      .addColumn('version_id', UUID, (c) => c.notNull())
      .addColumn('subject_module', 'varchar(40)', (c) => c.notNull())
      .addColumn('subject_type', 'varchar(60)', (c) => c.notNull())
      .addColumn('subject_id', UUID, (c) => c.notNull())
      .addColumn('subject_title', 'varchar(300)', (c) => c.notNull())
      .addColumn('subject_link', 'varchar(300)')
      .addColumn('status', enumOf('active', 'completed', 'cancelled'), (c) => c.notNull())
      .addColumn('open_guard', 'char(1)')
      .addColumn('state', 'json', (c) => c.notNull())
      .addColumn('context', 'json', (c) => c.notNull())
      .addColumn('triggers', 'json', (c) => c.notNull())
      .addColumn('legal_entity_id', UUID)
      .addColumn('operational_unit_id', UUID)
      .addColumn('project_id', UUID)
      .addColumn('time_zone', 'varchar(64)', (c) => c.notNull())
      .addColumn('started_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addColumn('closed_at', INSTANT)
      .addUniqueConstraint('uq_wf_procedure_runs_open', ['tenant_id', 'subject_module', 'subject_type', 'subject_id', 'open_guard'])), 'version_id', 'wf_procedure_versions').execute();
    await db.schema.createIndex('ix_wf_procedure_runs_subject').on('wf_procedure_runs').columns(['tenant_id', 'subject_module', 'subject_type', 'subject_id']).execute();

    await tenantForeignKey(createTenantTable(db, 'wf_run_stages')
      .addColumn('run_id', UUID, (c) => c.notNull())
      .addColumn('node_id', 'varchar(60)', (c) => c.notNull())
      .addColumn('round', 'integer', (c) => c.notNull())
      .addColumn('kind', 'varchar(30)', (c) => c.notNull())
      .addColumn('status', enumOf('active', 'done', 'rejected', 'returned', 'skipped', 'cancelled'), (c) => c.notNull())
      .addColumn('assignees', 'json', (c) => c.notNull())
      .addColumn('activated_at', INSTANT, (c) => c.notNull())
      .addColumn('done_at', INSTANT)
      .addColumn('done_by', UUID)
      .addColumn('note', 'varchar(1000)')
      .addUniqueConstraint('uq_wf_run_stages', ['tenant_id', 'run_id', 'node_id', 'round']), 'run_id', 'wf_procedure_runs').execute();

    /* who a stage is waiting for, as rows: "my tasks" without scanning JSON */
    await tenantForeignKey(createTenantTable(db, 'wf_stage_assignees')
      .addColumn('stage_id', UUID, (c) => c.notNull())
      .addColumn('user_id', UUID, (c) => c.notNull())
      .addColumn('open', 'boolean', (c) => c.notNull())
      .addUniqueConstraint('uq_wf_stage_assignees', ['tenant_id', 'stage_id', 'user_id']), 'stage_id', 'wf_run_stages').execute();
    await db.schema.createIndex('ix_wf_stage_assignees_user').on('wf_stage_assignees').columns(['tenant_id', 'user_id', 'open']).execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'wf_deadlines')
      .addColumn('run_id', UUID, (c) => c.notNull())
      .addColumn('stage_id', UUID)
      .addColumn('node_id', 'varchar(60)')
      .addColumn('kind', enumOf('internal', 'statutory', 'contractual', 'insurance', 'investigation', 'action'), (c) => c.notNull())
      .addColumn('label', 'varchar(300)', (c) => c.notNull())
      .addColumn('source', 'varchar(500)', (c) => c.notNull())
      .addColumn('trigger_kind', 'varchar(40)', (c) => c.notNull())
      .addColumn('trigger_at', INSTANT, (c) => c.notNull())
      .addColumn('rule', 'json')
      .addColumn('original_due', INSTANT, (c) => c.notNull())
      .addColumn('due', INSTANT, (c) => c.notNull())
      .addColumn('status', enumOf('open', 'met', 'cancelled'), (c) => c.notNull())
      .addColumn('met_at', INSTANT)
      .addColumn('breached_at', INSTANT)
      .addColumn('ladder', 'json')
      .addColumn('owners', 'json', (c) => c.notNull())
      .addColumn('evidence', 'varchar(1000)')), 'run_id', 'wf_procedure_runs').execute();
    await db.schema.createIndex('ix_wf_deadlines_open').on('wf_deadlines').columns(['tenant_id', 'status', 'due']).execute();

    await tenantForeignKey(createTenantTable(db, 'wf_deadline_extensions')
      .addColumn('deadline_id', UUID, (c) => c.notNull())
      .addColumn('from_due', INSTANT, (c) => c.notNull())
      .addColumn('to_due', INSTANT, (c) => c.notNull())
      .addColumn('reason', 'varchar(1000)', (c) => c.notNull())
      .addColumn('requested_by', UUID, (c) => c.notNull())
      .addColumn('requested_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addColumn('status', enumOf('pending', 'approved', 'rejected'), (c) => c.notNull())
      .addColumn('decided_by', UUID)
      .addColumn('decided_at', INSTANT)
      .addColumn('note', 'varchar(1000)'), 'deadline_id', 'wf_deadlines').execute();

    await tenantForeignKey(createTenantTable(db, 'wf_run_events')
      .addColumn('run_id', UUID, (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      .addColumn('at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addColumn('kind', 'varchar(40)', (c) => c.notNull())
      .addColumn('node_id', 'varchar(60)')
      .addColumn('actor_id', UUID)
      .addColumn('data', 'json')
      .addUniqueConstraint('uq_wf_run_events', ['tenant_id', 'run_id', 'seq']), 'run_id', 'wf_procedure_runs').execute();
  },
};
