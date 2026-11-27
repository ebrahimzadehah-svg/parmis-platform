/* Investigation workspace and full corrective actions (ADR-046 phase C; docs/architecture/INCIDENT_INVESTIGATION_WORKFLOW.md,
   CAPA_ARCHITECTURE.md). One workspace per incident (terms of reference, team, timeline, evidence, interviews, causes,
   barriers, findings, recommendations, report); evidence files are documents linked to it. Actions gain their
   reference, type, priority, place in the hierarchy of controls, cause, original and revised due dates with extensions,
   costs, effectiveness criteria and evidence. Additive: the H-1/B investigation of each incident is carried into its
   workspace (its root-cause categories as validated root causes, its whys as a chain), and every action keeps its due
   date as the original one. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, tenantForeignKey, toBin, uuidv7, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const parse = (v: unknown) => { if (typeof v !== 'string') return v as Record<string, any> | null; try { return JSON.parse(v); } catch { return null; } };

export const hseInvestigation: Migration = {
  async up(db) {
    await tenantForeignKey(withStd(createTenantTable(db, 'hse_investigations')
      .addColumn('incident_id', UUID, (c) => c.notNull())
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('data', 'json', (c) => c.notNull())
      .addColumn('report_status', enumOf('draft', 'submitted', 'approved'), (c) => c.notNull().defaultTo('draft'))
      .addUniqueConstraint('uq_hse_investigations_incident', ['tenant_id', 'incident_id'])), 'incident_id', 'hse_incidents').execute();

    await db.schema.alterTable('hse_actions')
      .addColumn('reference', 'varchar(60)')
      .addColumn('action_type', enumOf('immediate', 'corrective', 'preventive', 'systemic'))
      .addColumn('priority', enumOf('low', 'medium', 'high', 'critical'), (c) => c.notNull().defaultTo('medium'))
      .addColumn('control_level', enumOf('elimination', 'substitution', 'engineering', 'administrative', 'ppe'))
      .addColumn('cause_id', 'varchar(40)')
      .addColumn('risk_objective', 'varchar(1000)')
      .addColumn('responsible_org', 'varchar(200)')
      .addColumn('original_due', 'date')
      .addColumn('extensions', 'json')
      .addColumn('estimated_cost', sql`decimal(16,2)`)
      .addColumn('actual_cost', sql`decimal(16,2)`)
      .addColumn('currency', 'char(3)')
      .addColumn('effectiveness_criteria', 'varchar(1000)')
      .addColumn('effectiveness_due', 'date')
      .addColumn('evidence_note', 'varchar(1000)')
      .execute();
    await sql`UPDATE hse_actions SET original_due = due_on, action_type = IF(kind = 'preventive', 'preventive', 'corrective') WHERE original_due IS NULL`.execute(db);

    /* carry the earlier investigations over */
    const rows = await db.selectFrom('hse_incidents').select(['tenant_id', 'id', 'project_id', 'investigation', 'investigation_owner', 'reported_by', 'updated_by']).where('investigation', 'is not', null).execute();
    for (const r of rows) {
      const inv = parse(r.investigation); if (!inv) continue;
      const by = inv.by ?? null; const at = inv.at ?? null;
      const whys: string[] = Array.isArray(inv.whys) ? inv.whys : [];
      const causes: Record<string, unknown>[] = [];
      let parent: string | null = null;
      whys.forEach((w, i) => { const id = `why${i + 1}`; causes.push({ id, level: i === 0 ? 'direct' : 'contributing', category: 'procedure', text: String(w), status: 'validated', parentId: parent, evidenceIds: [], validatedBy: by, validatedAt: at }); parent = id; });
      for (const [i, cat] of (Array.isArray(inv.rootCauses) ? inv.rootCauses : []).entries()) causes.push({ id: `root${i + 1}`, level: 'root', category: cat, text: String(inv.findings ?? cat), status: 'validated', parentId: parent, evidenceIds: [], validatedBy: by, validatedAt: at });
      const data = { scope: null, objectives: null, termsOfReference: null, plan: null, team: Array.isArray(inv.team) ? inv.team : [], methods: [inv.method === 'fishbone' ? 'fishbone' : inv.method === '5-why' ? '5-why' : 'other'],
        timeline: [], evidence: [], interviews: [], causes, barriers: [], findings: inv.findings ? [{ id: 'f1', text: String(inv.findings), status: 'approved', evidenceIds: [] }] : [], recommendations: [], threats: [], consequences: [],
        report: { summary: inv.findings ?? null, conclusions: null, status: 'draft' } };
      await db.insertInto('hse_investigations').values({ id: toBin(uuidv7()), tenant_id: r.tenant_id, incident_id: r.id, project_id: r.project_id, data: JSON.stringify(data), report_status: 'draft', created_by: r.updated_by ?? r.reported_by, updated_by: r.updated_by ?? r.reported_by }).execute();
    }
  },
};
