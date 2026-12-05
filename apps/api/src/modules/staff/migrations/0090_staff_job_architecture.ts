/* Job architecture, J-0 (ADR-087): who holds which position, when. Four things kept apart:
   - the job: a reusable definition with versions (title, family, level, and its classification under each scheme:
     the Iranian job-classification plan's grade, the French collective agreement's IDCC, category and coefficient);
   - the establishment: where people are employed for the law (a French SIRET-level establishment, an Iranian insurance
     workshop), of one legal entity;
   - the position: a seat of the organisation, based on a job, in a legal entity, an establishment and optionally an org
     unit, site or project, with its headcount and cost centre;
   - the assignment: a person holding a position from a date to a date, with a share of their time, a manager and, if
     needed, a split of its cost between cost centres and projects.
   An approved assignment is never edited: a correction supersedes it, so every past date can be rebuilt. The employment
   contract and pay terms are not here (hr, payroll). Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, tenantForeignKey, UUID, withStd } from '@pax/db';

export const staffJobArchitecture: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'stf_jobs')
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('status', sql`enum('active','retired')`, (c) => c.notNull())
      .addColumn('current_version_no', 'integer', (c) => c.notNull())
      .addUniqueConstraint('uq_stf_jobs_code', ['tenant_id', 'code'])).execute();
    await tenantForeignKey(withStd(createTenantTable(db, 'stf_job_versions')
      .addColumn('job_id', UUID, (c) => c.notNull())
      .addColumn('version_no', 'integer', (c) => c.notNull())
      .addColumn('valid_from', 'date', (c) => c.notNull())
      .addColumn('title', 'json', (c) => c.notNull())
      .addColumn('family', 'varchar(80)')
      .addColumn('level', 'varchar(40)')
      .addColumn('classification', 'json', (c) => c.notNull())
      .addColumn('note', 'varchar(500)')
      .addUniqueConstraint('uq_stf_job_version', ['tenant_id', 'job_id', 'version_no'])), 'job_id', 'stf_jobs').execute();
    await withStd(createTenantTable(db, 'stf_establishments')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('country', 'char(2)', (c) => c.notNull())
      .addColumn('identifiers', 'json', (c) => c.notNull())
      .addColumn('operational_unit_id', UUID)
      .addColumn('status', sql`enum('active','closed')`, (c) => c.notNull())
      .addUniqueConstraint('uq_stf_establishments_code', ['tenant_id', 'code'])).execute();
    await tenantForeignKey(tenantForeignKey(withStd(createTenantTable(db, 'stf_positions')
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('job_id', UUID, (c) => c.notNull())
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('establishment_id', UUID)
      .addColumn('org_unit_id', UUID)
      .addColumn('operational_unit_id', UUID)
      .addColumn('project_id', UUID)
      .addColumn('cost_center', 'varchar(40)')
      .addColumn('headcount', 'integer', (c) => c.notNull())
      .addColumn('valid_from', 'date', (c) => c.notNull())
      .addColumn('valid_to', 'date')
      .addUniqueConstraint('uq_stf_positions_code', ['tenant_id', 'code'])), 'job_id', 'stf_jobs'), 'establishment_id', 'stf_establishments').execute();
    await tenantForeignKey(tenantForeignKey(withStd(createTenantTable(db, 'stf_assignments')
      .addColumn('employee_id', UUID, (c) => c.notNull())
      .addColumn('position_id', UUID, (c) => c.notNull())
      .addColumn('kind', sql`enum('primary','additional','acting','temporary')`, (c) => c.notNull())
      .addColumn('allocation_pct', sql`decimal(5,2)`, (c) => c.notNull())
      .addColumn('manager_user_id', UUID)
      .addColumn('valid_from', 'date', (c) => c.notNull())
      .addColumn('valid_to', 'date')
      .addColumn('state', sql`enum('draft','approved','cancelled','superseded')`, (c) => c.notNull())
      .addColumn('supersedes_id', UUID)
      .addColumn('reason', 'varchar(500)')
      .addColumn('approved_by', UUID)
      .addColumn('history', 'json', (c) => c.notNull())), 'employee_id', 'stf_employees'), 'position_id', 'stf_positions').execute();
    await db.schema.createIndex('ix_stf_assignments_employee').on('stf_assignments').columns(['tenant_id', 'employee_id', 'state', 'valid_from']).execute();
    await db.schema.createIndex('ix_stf_assignments_position').on('stf_assignments').columns(['tenant_id', 'position_id', 'state', 'valid_from']).execute();
    await tenantForeignKey(withStd(createTenantTable(db, 'stf_assignment_splits')
      .addColumn('assignment_id', UUID, (c) => c.notNull())
      .addColumn('valid_from', 'date', (c) => c.notNull())
      .addColumn('valid_to', 'date')
      .addColumn('cost_center', 'varchar(40)')
      .addColumn('project_id', UUID)
      .addColumn('pct', sql`decimal(5,2)`, (c) => c.notNull())), 'assignment_id', 'stf_assignments').execute();
  },
  async down(db) {
    for (const t of ['stf_assignment_splits', 'stf_assignments', 'stf_positions', 'stf_establishments', 'stf_job_versions', 'stf_jobs']) await db.schema.dropTable(t).execute();
  },
};
