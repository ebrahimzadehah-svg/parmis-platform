/* Removal of synthetic staging data (selftest companies, the demo company), children first. Runs with the migrate
   user only (the app user cannot delete from the audit database). Never used on real tenants: callers pass ids of
   tenants and e-mail addresses they created themselves. */
import { sql, type Kysely } from 'kysely';
import { toBin } from '@pax/db';
import { normalizeEmail } from '../modules/identity/public-api';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { envHome } from '../kernel/env';

export async function purgeTenant(mig: Kysely<any>, tid: string, auditDb: string | undefined): Promise<void> {
  const t = toBin(tid);
  /* the modules' own tables, children first, in each migration's down() order (DEF-179): equipment (eqp_settings refers to
     the legal entity), inventory, procurement, correspondence. A generic pass over every tenant table is a change of its own. */
  for (const table of ['cor_dispatches', 'cor_views', 'cor_access', 'cor_referrals', 'cor_steps', 'cor_links', 'cor_parties', 'cor_letters', 'cor_contacts', 'cor_signatories', 'cor_stamps', 'cor_settings',
    'inv_balances', 'inv_moves', 'inv_document_lines', 'inv_documents', 'inv_warehouses', 'inv_items',
    'prc_order_revisions', 'prc_order_lines', 'prc_orders', 'prc_requisition_lines', 'prc_requisitions']) {
    await sql`DELETE FROM ${sql.id(table)} WHERE tenant_id = ${t}`.execute(mig);
  }
  for (const table of ['site_package_constraints', 'site_package_cells', 'site_work_packages', 'site_crews', 'eqp_external_receipts', 'eqp_external_terms', 'eqp_fuel', 'eqp_inspections', 'eqp_hire_postings', 'eqp_rates', 'eqp_work_orders', 'eqp_pm_plans', 'eqp_certificates', 'eqp_meter_readings', 'eqp_usage', 'eqp_assignments', 'eqp_machines', 'eqp_settings']) {
    await sql`DELETE FROM ${sql.id(table)} WHERE tenant_id = ${t}`.execute(mig);
  }
  for (const table of ['lib_versions', 'lib_items', 'fin_voucher_lines', 'fin_vouchers', 'fin_periods', 'fin_fiscal_years', 'fin_details', 'fin_accounts', 'fin_books', 'qc_receiving', 'qc_audit_findings', 'qc_audits', 'qc_checklists', 'qc_checklist_template_versions', 'qc_checklist_templates', 'qc_punch_items', 'qc_ncrs', 'qc_inspections', 'qc_itp_points', 'hse_punch_items', 'hse_ncrs', 'hse_inspections', 'hse_itp_points', 'hse_validation_reviews', 'hse_lesson_recipients', 'hse_lessons', 'hse_actions', 'hse_investigations', 'hse_incident_history', 'hse_incident_persons', 'hse_incidents', 'hse_observations', 'hse_exposure', 'site_certificates', 'site_report_addenda', 'site_stoppages', 'site_materials', 'site_report_quantities', 'site_daily_reports', 'site_unit_members', 'site_work_items', 'site_report_units', 'doc_access', 'doc_links', 'doc_files', 'frm_actions', 'frm_submissions', 'frm_versions', 'frm_definitions', 'pc_plan_items', 'pc_weekly_plans', 'pc_calendars', 'pc_changes', 'pc_period_closes', 'pc_costs', 'pc_commitments', 'pc_cost_accounts', 'pc_cost_settings', 'pc_assignments', 'pc_resource_overheads', 'pc_baselines', 'pc_progress_points', 'pc_relationships', 'pc_activities', 'pc_resources', 'pc_schedules', 'wf_capa_actions', 'wf_run_events', 'wf_deadline_extensions', 'wf_deadlines', 'wf_stage_assignees', 'wf_run_stages', 'wf_procedure_runs', 'wf_procedure_versions', 'wf_procedures', 'wf_actions', 'wf_tasks', 'wf_requests', 'wf_definition_versions', 'wf_definitions', 'wf_delegations', 'wf_authority_rules']) {
    await sql`DELETE FROM ${sql.id(table)} WHERE tenant_id = ${t}`.execute(mig);
  }
  for (const table of ['job_tasks', 'job_operations', 'sys_outbox', 'sys_inbox', 'sys_idempotency_keys', 'sys_counters', 'num_issued_numbers', 'num_counters', 'num_series', 'ntf_notifications', 'ntf_preferences']) {
    await sql`DELETE FROM ${sql.id(table)} WHERE tenant_id = ${t}`.execute(mig);
  }
  if (auditDb) {
    await sql`DELETE FROM ${sql.id(auditDb, 'aud_events')} WHERE tenant_id = ${t}`.execute(mig);
    await sql`DELETE FROM ${sql.id(auditDb, 'aud_chain_seals')} WHERE chain = ${`tenant:${tid}`}`.execute(mig);
  }
  for (const table of ['core_work_calendars', 'core_management_profiles', 'core_user_settings', 'core_project_members', 'core_role_assignments', 'core_access_overrides', 'core_role_permissions', 'core_memberships', 'core_roles',
    'core_portfolio_members', 'core_portfolios', 'core_projects', 'core_operational_units', 'core_org_units', 'core_legal_entities', 'core_persons', 'core_business_partners', 'core_module_activations', 'core_security_policies', 'core_company_profiles']) {
    if (table === 'core_org_units') await sql`UPDATE core_org_units SET parent_id = NULL WHERE tenant_id = ${t}`.execute(mig);
    if (table === 'core_operational_units') await sql`UPDATE core_operational_units SET parent_id = NULL WHERE tenant_id = ${t}`.execute(mig);
    await sql`DELETE FROM ${sql.id(table)} WHERE tenant_id = ${t}`.execute(mig);
  }
  await sql`DELETE FROM idn_invitations WHERE tenant_id = ${t}`.execute(mig);
  await sql`UPDATE idn_sessions SET active_tenant_id = NULL WHERE active_tenant_id = ${t}`.execute(mig);
  await purgePlatformTenant(mig, tid);
  /* the company's files (documents): only synthetic tenants reach this function */
  if (/^[0-9a-f-]{36}$/i.test(tid)) await rm(resolve(process.env.PAX_STORAGE_DIR || resolve(envHome(), 'storage'), 'tenants', tid.toLowerCase()), { recursive: true, force: true });
}

export async function purgePlatformTenant(mig: Kysely<any>, tid: string): Promise<void> {
  const t = toBin(tid);
  await sql`DELETE FROM plat_provisioning_runs WHERE created_tenant_id = ${t}`.execute(mig);
  for (const table of ['plat_usage_counters', 'plat_entitlement_snapshots', 'plat_entitlement_overrides', 'plat_subscription_items', 'plat_feature_flag_rules', 'plat_tenant_status_history']) {
    await sql`DELETE FROM ${sql.id(table)} WHERE tenant_id = ${t}`.execute(mig);
  }
  await sql`DELETE h FROM plat_subscription_status_history h JOIN plat_subscriptions s ON s.id = h.subscription_id WHERE s.tenant_id = ${t}`.execute(mig);
  await sql`DELETE FROM plat_subscriptions WHERE tenant_id = ${t}`.execute(mig);
  await sql`DELETE FROM plat_tenants WHERE id = ${t}`.execute(mig);
}

export async function purgeUser(mig: Kysely<any>, email: string): Promise<void> {
  const u = await sql<{ id: Buffer }>`SELECT id FROM idn_users WHERE email_normalized = ${normalizeEmail(email)}`.execute(mig);
  const id = u.rows[0]?.id;
  await sql`DELETE FROM idn_login_attempts WHERE email_normalized = ${normalizeEmail(email)}`.execute(mig);
  if (!id) return;
  for (const table of ['idn_login_attempts', 'idn_sessions', 'idn_recovery_codes', 'idn_mfa_methods', 'idn_one_time_tokens']) {
    await sql`DELETE FROM ${sql.id(table)} WHERE user_id = ${id}`.execute(mig);
  }
  await sql`DELETE FROM idn_users WHERE id = ${id}`.execute(mig);
}

/* Catalogue items and flags made by the selftest (codes start with selftest-, flags with selftest.), including leftovers of
   earlier runs; run after the companies that used them */
export async function purgeCatalogue(mig: Kysely<any>): Promise<void> {
  await sql`DELETE v FROM plat_catalog_item_versions v JOIN plat_catalog_items i ON i.id = v.item_id WHERE i.code LIKE 'selftest-%'
    AND NOT EXISTS (SELECT 1 FROM plat_subscription_items s WHERE s.catalog_item_version_id = v.id)`.execute(mig);
  await sql`DELETE i FROM plat_catalog_items i WHERE i.code LIKE 'selftest-%' AND NOT EXISTS (SELECT 1 FROM plat_catalog_item_versions v WHERE v.item_id = i.id)`.execute(mig);
  for (const table of ['plat_feature_flag_rules', 'plat_feature_flag_kind_rules']) await sql`DELETE FROM ${sql.id(table)} WHERE flag_key LIKE 'selftest.%'`.execute(mig);
  await sql`DELETE FROM plat_feature_flags WHERE \`key\` LIKE 'selftest.%'`.execute(mig);
}
