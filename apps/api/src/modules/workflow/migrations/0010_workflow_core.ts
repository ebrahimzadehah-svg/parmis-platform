/* Workflow core tables (WORKFLOW_ENGINE 10). Recorded simplification: the resolved route is a JSON snapshot on the
   request (route), and stage state is always derived from that snapshot plus wf_actions by the pure core; the separate
   stage, group and member tables of the design are not needed until reporting asks for them.
   wf_actions is append-only: the service never updates or deletes it and each request's actions form a hash chain.
   (A table-level grant without UPDATE/DELETE is not possible on this host, where grants are per database.) */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const now3 = sql`CURRENT_TIMESTAMP(3)`;

export const workflowCore: Migration = {
  async up(db) {
    const s = db.schema;
    await withStd(createTenantTable(db, 'wf_definitions')
      .addColumn('request_type', 'varchar(120)', (c) => c.notNull())
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('status', enumOf('active', 'retired'), (c) => c.notNull().defaultTo('active'))
      .addColumn('current_version_id', UUID)
      .addColumn('origin', enumOf('shipped', 'custom'), (c) => c.notNull())
      .addColumn('template_ref', 'varchar(120)')
      .addUniqueConstraint('uq_wf_definitions_type', ['tenant_id', 'request_type'])).execute();

    await tenantForeignKey(createTenantTable(db, 'wf_definition_versions')
      .addColumn('definition_id', UUID, (c) => c.notNull())
      .addColumn('version_no', 'integer', (c) => c.notNull())
      .addColumn('status', enumOf('published', 'retired'), (c) => c.notNull())
      .addColumn('compiled', 'json', (c) => c.notNull())
      .addColumn('published_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addColumn('published_by', UUID)
      .addColumn('note', 'varchar(500)')
      .addUniqueConstraint('uq_wf_definition_versions', ['tenant_id', 'definition_id', 'version_no']), 'definition_id', 'wf_definitions').execute();

    await tenantForeignKey(createTenantTable(db, 'wf_requests')
      .addColumn('request_type', 'varchar(120)', (c) => c.notNull())
      .addColumn('subject_module', 'varchar(40)', (c) => c.notNull())
      .addColumn('subject_type', 'varchar(60)', (c) => c.notNull())
      .addColumn('subject_id', UUID, (c) => c.notNull())
      .addColumn('subject_title', 'varchar(300)', (c) => c.notNull())
      .addColumn('requester_id', UUID, (c) => c.notNull())
      .addColumn('definition_version_id', UUID, (c) => c.notNull())
      .addColumn('round', 'integer', (c) => c.notNull())
      .addColumn('previous_request_id', UUID)
      .addColumn('status', enumOf('in_progress', 'approved', 'rejected', 'returned', 'withdrawn', 'cancelled', 'suspended'), (c) => c.notNull())
      .addColumn('current_stage', 'varchar(60)')
      .addColumn('current_since', INSTANT)
      .addColumn('current_due', INSTANT)
      .addColumn('route', 'json', (c) => c.notNull())
      .addColumn('context', 'json', (c) => c.notNull())
      .addColumn('amount', sql`decimal(24,4)`)
      .addColumn('currency', 'char(3)')
      .addColumn('legal_entity_id', UUID)
      .addColumn('org_unit_id', UUID)
      .addColumn('project_id', UUID)
      /* subject key while the request is open, NULL when closed: one open request per subject (unique, 7) */
      .addColumn('open_guard', 'varchar(200)')
      .addColumn('origin_channel', enumOf('ui', 'api', 'ai', 'job', 'system'), (c) => c.notNull())
      .addColumn('submitted_at', INSTANT, (c) => c.notNull())
      .addColumn('closed_at', INSTANT)
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addUniqueConstraint('uq_wf_requests_open', ['tenant_id', 'open_guard'])
      .addUniqueConstraint('uq_wf_requests_round', ['tenant_id', 'subject_module', 'subject_type', 'subject_id', 'round']), 'definition_version_id', 'wf_definition_versions').execute();
    await s.createIndex('ix_wf_requests_requester').on('wf_requests').columns(['tenant_id', 'requester_id', 'status']).execute();
    await s.createIndex('ix_wf_requests_project').on('wf_requests').columns(['tenant_id', 'project_id']).execute();

    await tenantForeignKey(createTenantTable(db, 'wf_tasks')
      .addColumn('request_id', UUID, (c) => c.notNull())
      .addColumn('round', 'integer', (c) => c.notNull())
      .addColumn('stage_key', 'varchar(60)', (c) => c.notNull())
      .addColumn('assignee_id', UUID, (c) => c.notNull())
      .addColumn('kind', enumOf('approve', 'review', 'notify'), (c) => c.notNull())
      .addColumn('status', enumOf('open', 'done', 'void'), (c) => c.notNull())
      .addColumn('due_at', INSTANT)
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addColumn('closed_at', INSTANT), 'request_id', 'wf_requests').execute();
    await s.createIndex('ix_wf_tasks_inbox').on('wf_tasks').columns(['tenant_id', 'assignee_id', 'status', 'due_at']).execute();
    await s.createIndex('ix_wf_tasks_request').on('wf_tasks').columns(['tenant_id', 'request_id', 'status']).execute();

    await tenantForeignKey(createTenantTable(db, 'wf_actions')
      .addColumn('request_id', UUID, (c) => c.notNull())
      .addColumn('round', 'integer', (c) => c.notNull())
      .addColumn('stage_key', 'varchar(60)')
      .addColumn('action', enumOf('submit', 'approve', 'review', 'return', 'reject', 'withdraw', 'override', 'comment', 'cancel'), (c) => c.notNull())
      .addColumn('actor_id', UUID, (c) => c.notNull())
      .addColumn('on_behalf_of', UUID)
      .addColumn('delegation_id', UUID)
      .addColumn('comment', 'varchar(2000)')
      .addColumn('reason', 'varchar(1000)')
      .addColumn('authority_rule_id', UUID)
      .addColumn('authority_rule_version', 'integer')
      .addColumn('definition_version_id', UUID, (c) => c.notNull())
      .addColumn('channel', enumOf('ui', 'api', 'ai', 'job', 'system'), (c) => c.notNull())
      .addColumn('acted_at', INSTANT, (c) => c.notNull())
      /* one decision per person, stage and round: concurrent double clicks become one (7) */
      .addColumn('decision_key', 'varchar(200)')
      .addColumn('seq', 'integer', (c) => c.notNull())
      .addColumn('prev_hash', sql`binary(32)`)
      .addColumn('hash', sql`binary(32)`, (c) => c.notNull())
      .addUniqueConstraint('uq_wf_actions_decision', ['tenant_id', 'request_id', 'decision_key'])
      .addUniqueConstraint('uq_wf_actions_seq', ['tenant_id', 'request_id', 'seq']), 'request_id', 'wf_requests').execute();

    await withStd(createTenantTable(db, 'wf_delegations')
      .addColumn('principal_id', UUID, (c) => c.notNull())
      .addColumn('delegate_id', UUID, (c) => c.notNull())
      .addColumn('valid_from', INSTANT, (c) => c.notNull())
      .addColumn('valid_to', INSTANT, (c) => c.notNull())
      .addColumn('request_types', 'json', (c) => c.notNull())
      .addColumn('note', 'varchar(500)')
      .addColumn('revoked_at', INSTANT)
      .addColumn('revoked_by', UUID)).execute();
    await s.createIndex('ix_wf_delegations_principal').on('wf_delegations').columns(['tenant_id', 'principal_id', 'valid_to']).execute();

    await withStd(createTenantTable(db, 'wf_authority_rules')
      .addColumn('subject_kind', enumOf('role', 'user'), (c) => c.notNull())
      .addColumn('subject_ref', 'varchar(120)', (c) => c.notNull())
      .addColumn('category', 'varchar(120)', (c) => c.notNull())
      .addColumn('scope_type', enumOf('company', 'legal-entity', 'org-unit', 'project'), (c) => c.notNull())
      .addColumn('scope_id', UUID)
      .addColumn('currency', 'char(3)', (c) => c.notNull())
      .addColumn('max_amount', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('rule_version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('effective_from', INSTANT, (c) => c.notNull())
      .addColumn('effective_to', INSTANT)).execute();
  },
  async down() {},
};
