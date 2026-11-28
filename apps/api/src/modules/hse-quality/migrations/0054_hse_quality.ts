/* Quality control, step Q-1 (docs/modules/QUALITY_DESIGN.md): the points of the inspection and test plan of each work,
   inspection requests with their result, nonconformities, and punch items. Each belongs to a project, or to a site or
   plant without one; a work is a site work item, or a label where there is none. Additive: four new tables. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

const place = <T extends { addColumn: (...a: any[]) => T }>(b: T) => b
  .addColumn('project_id', UUID).addColumn('operational_unit_id', UUID).addColumn('legal_entity_id', UUID).addColumn('org_unit_id', UUID)
  .addColumn('work_item_id', UUID).addColumn('work_label', 'varchar(200)');

export const hseQuality: Migration = {
  async up(db) {
    await withStd(place(createTenantTable(db, 'hse_itp_points') as any)
      .addColumn('seq', 'integer', (c: any) => c.notNull())
      .addColumn('type', sql`enum('H','W','R','I')`, (c: any) => c.notNull())
      .addColumn('title', 'varchar(300)', (c: any) => c.notNull())
      .addColumn('reference', 'varchar(300)')
      .addColumn('criteria', 'varchar(1000)')
      .addColumn('responsible', 'varchar(200)')
      .addColumn('record', 'varchar(200)')
      .addColumn('active', 'boolean', (c: any) => c.notNull().defaultTo(true))).execute();
    await db.schema.createIndex('ix_hse_itp_work').on('hse_itp_points').columns(['tenant_id', 'project_id', 'work_item_id']).execute();

    await withStd(place(createTenantTable(db, 'hse_inspections') as any)
      .addColumn('number', 'varchar(60)')
      .addColumn('point_ids', 'json')
      .addColumn('location', 'varchar(300)')
      .addColumn('quantity', sql`decimal(20,4)`)
      .addColumn('planned_at', INSTANT)
      .addColumn('state', sql`enum('requested','inspected','cancelled')`, (c: any) => c.notNull())
      .addColumn('result', sql`enum('accepted','accepted-with-comments','rejected')`)
      .addColumn('round', 'integer', (c: any) => c.notNull().defaultTo(1))
      .addColumn('previous_id', UUID)
      .addColumn('hold_override', 'varchar(500)')
      .addColumn('requested_by', UUID, (c: any) => c.notNull())
      .addColumn('requested_at', INSTANT, (c: any) => c.notNull())
      .addColumn('inspected_by', UUID)
      .addColumn('inspector_name', 'varchar(200)')
      .addColumn('inspector_org', 'varchar(200)')
      .addColumn('inspected_at', INSTANT)
      .addColumn('comments', 'varchar(3000)')
      .addColumn('history', 'json')).execute();
    await db.schema.createIndex('ix_hse_inspections_place').on('hse_inspections').columns(['tenant_id', 'project_id', 'state']).execute();

    await withStd(place(createTenantTable(db, 'hse_ncrs') as any)
      .addColumn('number', 'varchar(60)')
      .addColumn('inspection_id', UUID)
      .addColumn('source', sql`enum('inspection','site','supplier','client','audit','internal')`, (c: any) => c.notNull())
      .addColumn('severity', sql`enum('minor','major','critical')`, (c: any) => c.notNull())
      .addColumn('title', 'varchar(300)', (c: any) => c.notNull())
      .addColumn('description', 'text')
      .addColumn('requirement', 'varchar(1000)')
      .addColumn('containment', 'varchar(2000)')
      .addColumn('disposition', sql`enum('rework','repair','use-as-is','reject','regrade')`)
      .addColumn('disposition_note', 'varchar(2000)')
      .addColumn('client_approval', 'varchar(200)')
      .addColumn('cause', 'text')
      .addColumn('cost', sql`decimal(16,2)`)
      .addColumn('currency', 'char(3)')
      .addColumn('state', sql`enum('open','proposed','approved','implemented','verified','closed','void')`, (c: any) => c.notNull())
      .addColumn('raised_by', UUID, (c: any) => c.notNull())
      .addColumn('raised_at', INSTANT, (c: any) => c.notNull())
      .addColumn('approved_by', UUID).addColumn('approved_at', INSTANT)
      .addColumn('verified_by', UUID).addColumn('verified_at', INSTANT)
      .addColumn('closed_by', UUID).addColumn('closed_at', INSTANT)
      .addColumn('void_reason', 'varchar(1000)')
      .addColumn('history', 'json')).execute();
    await db.schema.createIndex('ix_hse_ncrs_place').on('hse_ncrs').columns(['tenant_id', 'project_id', 'state']).execute();

    await withStd(place(createTenantTable(db, 'hse_punch_items') as any)
      .addColumn('number', 'varchar(60)')
      .addColumn('area', 'varchar(200)')
      .addColumn('category', sql`enum('A','B','C')`, (c: any) => c.notNull())
      .addColumn('description', 'varchar(2000)', (c: any) => c.notNull())
      .addColumn('owner_user_id', UUID)
      .addColumn('owner_name', 'varchar(200)')
      .addColumn('due_on', 'date')
      .addColumn('state', sql`enum('open','ready','closed','void')`, (c: any) => c.notNull())
      .addColumn('closed_by', UUID).addColumn('closed_at', INSTANT)
      .addColumn('history', 'json')).execute();
    await db.schema.createIndex('ix_hse_punch_place').on('hse_punch_items').columns(['tenant_id', 'project_id', 'state']).execute();
  },
};
