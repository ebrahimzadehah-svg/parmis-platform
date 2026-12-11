/* Engineering progress rules (PROGRESS_RULES_STANDARD.md section 3; owner's delegation, 1405/09/21): the standard's
   credit table becomes the default (drawings IDC 20, IFR 50, IFA 70, APP 85, IFC 100). A project whose schedule already
   has a current baseline keeps the table it was measured with until a baseline change: where its engineering settings
   carry no table of their own, the earlier PAX table is written into them. Data only, additive; nothing is dropped. */
import { sql, type Migration } from 'kysely';
import { toBin, uuidv7 } from '@pax/db';

const EARLIER = JSON.stringify({ default: { STARTED: 0.1, IDC: 0.3, IFR: 0.6, IFA: 0.8, APPROVED: 1, IFC: 1, ABD: 1 } });

export const engineeringCreditsFreeze: Migration = {
  async up(db) {
    const frozen = await sql<{ tenant_id: Buffer; project_id: Buffer }>`
      SELECT DISTINCT s.tenant_id, s.project_id FROM pc_schedules s
      JOIN pc_baselines b ON b.tenant_id = s.tenant_id AND b.schedule_id = s.id AND b.is_current = 1
      WHERE EXISTS (SELECT 1 FROM eng_documents d WHERE d.tenant_id = s.tenant_id AND d.project_id = s.project_id)`.execute(db);
    for (const f of frozen.rows) {
      const has = await sql<{ id: Buffer; credits: unknown }>`SELECT id, credits FROM eng_project_settings WHERE tenant_id = ${f.tenant_id} AND project_id = ${f.project_id}`.execute(db);
      if (!has.rows.length) {
        await sql`INSERT INTO eng_project_settings (tenant_id, id, project_id, rev_format, client_approval, answer_days, credits)
          VALUES (${f.tenant_id}, ${toBin(uuidv7())}, ${f.project_id}, 'alpha-then-numeric', 1, 14, ${EARLIER})`.execute(db);
      } else if (has.rows[0]!.credits === null) {
        await sql`UPDATE eng_project_settings SET credits = ${EARLIER} WHERE tenant_id = ${f.tenant_id} AND id = ${has.rows[0]!.id}`.execute(db);
      }
    }
  },
  /* the frozen tables stay: they are the projects' own from now on */
  async down() {},
};
