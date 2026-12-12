/* Equipment P0 (docs/research/rnd/EQUIPMENT.md, E-01 to E-06 and E-08): the register of machines; their assignment to a
   project over dates; the usage proposed (from the daily report) or entered, then accepted; meter readings that never go
   back; certificates with their expiry; preventive maintenance plans and work orders; the internal hire rates of a
   machine or class to a project, locked once approved and changed by amendment. Additive; re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const amount = sql`decimal(24,4)`;
const qty = sql`decimal(24,4)`;
const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const equipmentCore: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'eqp_machines'))) {
      await withStd(createTenantTable(db, 'eqp_machines')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('code', 'varchar(40)', (c) => c.notNull())
        .addColumn('name', 'varchar(200)', (c) => c.notNull())
        .addColumn('machine_class', 'varchar(40)', (c) => c.notNull())
        .addColumn('maker', 'varchar(100)')
        .addColumn('model', 'varchar(100)')
        .addColumn('serial', 'varchar(100)')
        .addColumn('plate', 'varchar(40)')
        .addColumn('year', 'integer')
        /* own, hired or leased */
        .addColumn('ownership', 'varchar(10)', (c) => c.notNull())
        .addColumn('meter_unit', 'varchar(10)', (c) => c.notNull().defaultTo('hour'))
        .addColumn('meter_value', qty, (c) => c.notNull().defaultTo(0))
        .addColumn('fuel_norm', qty)
        .addColumn('status', 'varchar(12)', (c) => c.notNull().defaultTo('available'))
        /* the HSE officer's permission for a machine whose certificate expired: its reason, by whom, until when */
        .addColumn('permit_reason', 'varchar(500)')
        .addColumn('permit_by', UUID)
        .addColumn('permit_until', 'date')
        .addUniqueConstraint('uq_eqp_machine_code', ['tenant_id', 'legal_entity_id', 'code'])).execute();
    }
    if (!(await hasTable(db, 'eqp_assignments'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'eqp_assignments')
        .addColumn('machine_id', UUID, (c) => c.notNull())
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('from_day', 'date', (c) => c.notNull())
        .addColumn('to_day', 'date')
        /* an expired certificate blocks a new assignment unless safety permitted it, with its reason */
        .addColumn('safety_permission', 'varchar(500)')
        .addColumn('permitted_by', UUID)
        .addColumn('state', 'varchar(10)', (c) => c.notNull().defaultTo('active'))), 'machine_id', 'eqp_machines').execute();
      await db.schema.createIndex('ix_eqp_assign_project').on('eqp_assignments').columns(['tenant_id', 'project_id']).execute();
    }
    if (!(await hasTable(db, 'eqp_usage'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'eqp_usage')
        .addColumn('machine_id', UUID, (c) => c.notNull())
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('day', 'date', (c) => c.notNull())
        .addColumn('work_hours', qty, (c) => c.notNull().defaultTo(0))
        .addColumn('idle_hours', qty, (c) => c.notNull().defaultTo(0))
        .addColumn('down_hours', qty, (c) => c.notNull().defaultTo(0))
        /* proposed (from a daily report or entered), accepted, or refused */
        .addColumn('state', 'varchar(10)', (c) => c.notNull())
        .addColumn('source', 'varchar(12)', (c) => c.notNull())
        .addColumn('source_ref', 'varchar(100)')
        .addColumn('split_reason', 'varchar(500)')
        .addColumn('note', 'varchar(500)')
        .addColumn('decided_by', UUID)
        .addColumn('decided_at', INSTANT)), 'machine_id', 'eqp_machines').execute();
      await db.schema.createIndex('ix_eqp_usage_day').on('eqp_usage').columns(['tenant_id', 'machine_id', 'day']).execute();
    }
    if (!(await hasTable(db, 'eqp_meter_readings'))) {
      await tenantForeignKey(createTenantTable(db, 'eqp_meter_readings')
        .addColumn('machine_id', UUID, (c) => c.notNull())
        .addColumn('read_on', 'date', (c) => c.notNull())
        .addColumn('value', qty, (c) => c.notNull())
        .addColumn('replaced', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('reason', 'varchar(500)')
        .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
        .addColumn('created_by', UUID), 'machine_id', 'eqp_machines').execute();
    }
    if (!(await hasTable(db, 'eqp_certificates'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'eqp_certificates')
        .addColumn('machine_id', UUID, (c) => c.notNull())
        .addColumn('kind', 'varchar(40)', (c) => c.notNull())
        .addColumn('reference', 'varchar(100)')
        .addColumn('issued_on', 'date')
        .addColumn('valid_until', 'date', (c) => c.notNull())
        .addColumn('issuer', 'varchar(200)')), 'machine_id', 'eqp_machines').execute();
    }
    if (!(await hasTable(db, 'eqp_pm_plans'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'eqp_pm_plans')
        .addColumn('machine_id', UUID, (c) => c.notNull())
        .addColumn('name', 'varchar(200)', (c) => c.notNull())
        .addColumn('every_hours', qty)
        .addColumn('every_days', 'integer')
        .addColumn('last_hours', qty, (c) => c.notNull().defaultTo(0))
        .addColumn('last_day', 'date', (c) => c.notNull())), 'machine_id', 'eqp_machines').execute();
    }
    if (!(await hasTable(db, 'eqp_work_orders'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'eqp_work_orders')
        .addColumn('machine_id', UUID, (c) => c.notNull())
        .addColumn('number', 'varchar(40)')
        .addColumn('kind', 'varchar(12)', (c) => c.notNull())
        .addColumn('plan_id', UUID)
        .addColumn('project_id', UUID)
        .addColumn('title', 'varchar(300)', (c) => c.notNull())
        .addColumn('state', 'varchar(10)', (c) => c.notNull())
        .addColumn('opened_on', 'date', (c) => c.notNull())
        .addColumn('closed_on', 'date')
        .addColumn('meter_at_close', qty)
        .addColumn('labour_hours', qty)
        .addColumn('cost', amount)
        .addColumn('down_hours', qty)
        .addColumn('cause', 'varchar(500)')
        .addColumn('note', 'text')), 'machine_id', 'eqp_machines').execute();
    }
    if (!(await hasTable(db, 'eqp_rates'))) {
      /* the internal hire rate of a machine (or a class) to a project; locked once approved; an amendment adds a band */
      await withStd(createTenantTable(db, 'eqp_rates')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('machine_id', UUID)
        .addColumn('machine_class', 'varchar(40)')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('unit', 'varchar(6)', (c) => c.notNull())
        .addColumn('bands', 'json', (c) => c.notNull())
        .addColumn('minimum_units', 'integer')
        .addColumn('state', 'varchar(10)', (c) => c.notNull())
        .addColumn('approved_by', UUID)
        .addColumn('approved_at', INSTANT)).execute();
    }
  },
  async down(db) {
    for (const t of ['eqp_rates', 'eqp_work_orders', 'eqp_pm_plans', 'eqp_certificates', 'eqp_meter_readings', 'eqp_usage', 'eqp_assignments', 'eqp_machines']) await db.schema.dropTable(t).ifExists().execute();
  },
};
