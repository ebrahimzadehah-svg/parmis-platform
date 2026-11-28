/* Quality assurance and control, step Q-2 (docs/modules/QUALITY_DESIGN.md): checklist templates and their versions,
   checklists filled from them, quality audits and their findings, inspection of incoming materials; the supplier and
   the receiving of a nonconformity. Additive: six new tables, two new nullable columns. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

const place = (b: any) => b.addColumn('project_id', UUID).addColumn('operational_unit_id', UUID).addColumn('legal_entity_id', UUID).addColumn('org_unit_id', UUID);

export const qualityAudits: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'qc_checklist_templates')
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('description', 'varchar(1000)')
      .addColumn('tags', 'json')
      .addColumn('status', sql`enum('active','retired')`, (c) => c.notNull().defaultTo('active'))
      .addColumn('current_version', 'integer', (c) => c.notNull().defaultTo(1))).execute();
    await createTenantTable(db, 'qc_checklist_template_versions')
      .addColumn('template_id', UUID, (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull())
      .addColumn('sections', 'json', (c) => c.notNull())
      .addColumn('created_by', UUID, (c) => c.notNull())
      .addColumn('created_at', INSTANT, (c) => c.notNull())
      .addUniqueConstraint('uq_qc_template_version', ['tenant_id', 'template_id', 'version']).execute();

    await withStd(place(createTenantTable(db, 'qc_checklists'))
      .addColumn('work_item_id', UUID).addColumn('work_label', 'varchar(200)')
      .addColumn('number', 'varchar(60)')
      .addColumn('template_id', UUID, (c: any) => c.notNull())
      .addColumn('template_version', 'integer', (c: any) => c.notNull())
      .addColumn('title', 'varchar(300)', (c: any) => c.notNull())
      .addColumn('location', 'varchar(300)')
      .addColumn('answers', 'json')
      .addColumn('state', sql`enum('draft','submitted','void')`, (c: any) => c.notNull())
      .addColumn('result', sql`enum('pass','fail')`)
      .addColumn('score', sql`decimal(5,1)`)
      .addColumn('submitted_by', UUID).addColumn('submitted_at', INSTANT)
      .addColumn('void_reason', 'varchar(1000)')
      .addColumn('history', 'json')).execute();
    await db.schema.createIndex('ix_qc_checklists_place').on('qc_checklists').columns(['tenant_id', 'project_id', 'state']).execute();

    await withStd(place(createTenantTable(db, 'qc_audits'))
      .addColumn('number', 'varchar(60)')
      .addColumn('title', 'varchar(300)', (c: any) => c.notNull())
      .addColumn('standard', 'varchar(120)')
      .addColumn('scope', 'varchar(2000)')
      .addColumn('criteria', 'varchar(2000)')
      .addColumn('area', 'varchar(200)')
      .addColumn('planned_on', 'date', (c: any) => c.notNull())
      .addColumn('auditor_user_id', UUID).addColumn('auditor_name', 'varchar(200)')
      .addColumn('auditee_user_id', UUID).addColumn('auditee_name', 'varchar(200)')
      .addColumn('state', sql`enum('planned','in-progress','reported','closed','cancelled')`, (c: any) => c.notNull())
      .addColumn('summary', 'text')
      .addColumn('conclusion', 'text')
      .addColumn('history', 'json')).execute();
    await withStd(createTenantTable(db, 'qc_audit_findings')
      .addColumn('audit_id', UUID, (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      .addColumn('grade', sql`enum('major','minor','observation','opportunity')`, (c) => c.notNull())
      .addColumn('clause', 'varchar(120)')
      .addColumn('statement', 'varchar(3000)', (c) => c.notNull())
      .addColumn('evidence', 'varchar(3000)')).execute();
    await db.schema.createIndex('ix_qc_findings_audit').on('qc_audit_findings').columns(['tenant_id', 'audit_id']).execute();

    await withStd(place(createTenantTable(db, 'qc_receiving'))
      .addColumn('number', 'varchar(60)')
      .addColumn('supplier', 'varchar(200)', (c: any) => c.notNull())
      .addColumn('material', 'varchar(300)', (c: any) => c.notNull())
      .addColumn('po_ref', 'varchar(120)').addColumn('delivery_ref', 'varchar(120)')
      .addColumn('quantity', sql`decimal(20,4)`).addColumn('unit', 'varchar(20)')
      .addColumn('certificate_required', 'boolean', (c: any) => c.notNull().defaultTo(false))
      .addColumn('certificate_ref', 'varchar(200)')
      .addColumn('certificate_ok', 'boolean', (c: any) => c.notNull().defaultTo(false))
      .addColumn('result', sql`enum('accepted','accepted-with-concession','quarantine','rejected')`)
      .addColumn('concession', 'varchar(300)')
      .addColumn('comments', 'varchar(3000)')
      .addColumn('inspected_by', UUID).addColumn('inspected_at', INSTANT)
      .addColumn('ncr_id', UUID)
      .addColumn('history', 'json')).execute();
    await db.schema.createIndex('ix_qc_receiving_place').on('qc_receiving').columns(['tenant_id', 'project_id', 'supplier']).execute();

    await db.schema.alterTable('qc_ncrs').addColumn('supplier', 'varchar(200)').addColumn('receiving_id', UUID).execute();
  },
};
