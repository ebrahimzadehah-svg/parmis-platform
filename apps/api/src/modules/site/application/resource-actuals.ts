/* F-010 (track 1, project controls): the people and machines of the approved daily reports, per day, for the planned
   versus actual histograms of project controls. Registered with project controls' registry in SiteService (site owns
   its reports; project controls never reads site tables). People: the report's attendance by role; machines: its
   equipment lines by name, with their working hours. */
import type { Kysely } from 'kysely';
import { toBin } from '@pax/db';
import type { DailyReportContent } from '@pax/domain';
import type { SiteActualDay } from '../../project-controls/public-api';

const day = (v: unknown) => String(v).slice(0, 10);
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;

export async function resourceActuals(db: Kysely<any>, projectId: string, from: string, to: string): Promise<SiteActualDay[]> {
  const rows = await db.selectFrom('site_daily_reports').select(['report_date', 'content']).where('project_id', '=', toBin(projectId)).where('status', '=', 'approved')
    .where('report_date', '>=', from).where('report_date', '<=', to).execute();
  const out = new Map<string, { labor: Map<string, { people: number; hours: number }>; equipment: Map<string, { machineId: string | null; count: number; hours: number }> }>();
  for (const r of rows) {
    const d = day(r.report_date); const c = json<DailyReportContent>(r.content);
    const x = out.get(d) ?? { labor: new Map(), equipment: new Map() }; out.set(d, x);
    for (const a of c.attendance ?? []) { const k = (a.role ?? '').trim() || '—'; const v = x.labor.get(k) ?? { people: 0, hours: 0 }; v.people += 1; v.hours += Number(a.hours) || 0; x.labor.set(k, v); }
    for (const e of c.equipment ?? []) { const k = (e.name ?? '').trim() || '—'; const v = x.equipment.get(k) ?? { machineId: e.machineId ?? null, count: 0, hours: 0 }; v.count += Number(e.count) || 0; v.hours += (Number(e.hours) || 0) * Math.max(1, Number(e.count) || 1); x.equipment.set(k, v); }
  }
  return [...out.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, x]) => ({
    date, labor: [...x.labor.entries()].map(([role, v]) => ({ role, ...v })), equipment: [...x.equipment.entries()].map(([name, v]) => ({ name, ...v })),
  }));
}
