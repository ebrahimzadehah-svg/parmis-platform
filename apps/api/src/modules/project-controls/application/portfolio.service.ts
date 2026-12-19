/* The CEO view of every project (F-110; legacy "CEO view" over the projects of the account): per project the caller may
   see, what project controls owns — progress planned and actual at the data date, forecast and baseline finish, earned
   value (cost figures only with cost.view), the history of progress points and the latest risk analysis. Contract
   amounts, certified and received figures stay with the contracts and finance modules: the page reads them there. */
import { Inject, Injectable } from '@nestjs/common';
import { toBin } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { AuthzService, CompanyService } from '../../company-core/public-api';

const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;

@Injectable()
export class PortfolioService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
  ) {}

  async portfolio(ctx: RequestContext) {
    const db = this.database.tenant(ctx);
    const items = [];
    for (const p of await this.company.listProjects(ctx)) {
      if (p.status === 'archived') continue;
      const rec = { projectId: p.id, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
      if (!(await this.authz.check(ctx, 'project-controls.schedule.view', rec)).allowed) continue;
      const money = (await this.authz.check(ctx, 'project-controls.cost.view', rec)).allowed;
      const s = await db.selectFrom('pc_schedules').select(['id', 'data_date', 'calc_finish', 'calc_result', 'deadline']).where('project_id', '=', toBin(p.id)).executeTakeFirst();
      const totals = s?.calc_result ? json<{ totals?: { plannedPct: number; actualPct: number; forecastFinish: string; baselineFinish: string | null; finishVariance: number | null } }>(s.calc_result).totals ?? null : null;
      const points = s ? await db.selectFrom('pc_progress_points').select(['data_date', 'planned_pct', 'actual_pct', 'forecast_finish', 'currency', 'bac', 'pv', 'ev', 'ac', 'eac']).where('schedule_id', '=', s.id).orderBy('data_date').execute() : [];
      const last = points[points.length - 1];
      const run = await db.selectFrom('pc_risk_runs').select(['p50_finish', 'p80_finish', 'p80_cost', 'currency', 'created_at']).where('project_id', '=', toBin(p.id)).orderBy('created_at', 'desc').executeTakeFirst();
      const risks = await db.selectFrom('pc_risks').select(['probability', 'impact_schedule', 'impact_cost', 'impact_other']).where('project_id', '=', toBin(p.id)).where('status', 'in', ['open', 'monitoring']).execute();
      const high = risks.filter((r) => Number(r.probability) * Math.max(1, Number(r.impact_schedule ?? 1), Number(r.impact_cost ?? 1), Number(r.impact_other ?? 1)) >= 10).length;
      const ev = num(last?.ev), pv = num(last?.pv), ac = num(last?.ac);
      items.push({
        id: p.id, code: p.code, name: p.name, status: p.status, legalEntityId: p.legalEntityId, startDate: day(p.startDate), endDate: day(p.endDate), hasSchedule: Boolean(s),
        dataDate: day(s?.data_date), finish: day(s?.calc_finish), plannedPct: totals?.plannedPct ?? null, actualPct: totals?.actualPct ?? null, forecastFinish: totals?.forecastFinish ?? null,
        baselineFinish: totals?.baselineFinish ?? null, finishVariance: totals?.finishVariance ?? null,
        spi: ev !== null && pv ? ev / pv : null, cpi: ev !== null && ac ? ev / ac : null,
        currency: money ? last?.currency ?? null : null, bac: money ? num(last?.bac) : null, ev: money ? ev : null, ac: money ? ac : null, eac: money ? num(last?.eac) : null,
        points: points.map((x) => ({ dataDate: day(x.data_date)!, planned: Number(x.planned_pct), actual: Number(x.actual_pct), pv: money ? num(x.pv) : null, ev: money ? num(x.ev) : null, ac: money ? num(x.ac) : null })),
        risks: { open: risks.length, high, p50Finish: day(run?.p50_finish), p80Finish: day(run?.p80_finish), p80Cost: money ? num(run?.p80_cost) : null },
        canCost: money,
      });
    }
    return { items };
  }
}
