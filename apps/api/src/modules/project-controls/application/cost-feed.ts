/* The recorded costs of the projects of one legal entity, for the books (ADR-070, step F-5a). Read only: finance turns
   them into system vouchers. The amounts are exact strings as stored (decimal(20,2)). */
import { Inject, Injectable } from '@nestjs/common';
import { fromBin, toBin } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { AuthzService } from '../../company-core/public-api';

/* the project's latest cost at completion (EAC) with its cost currency and rates, for the contracts' expected-loss warning */
export interface ProjectForecast { dataDate: string; currency: string; eac: string; rates: Record<string, number> }

export interface FedProjectCost { id: string; projectId: string; projectCode: string; projectName: string; date: string; amount: string; currency: string; costCode: string | null; description: string; vendor: string | null; reference: string | null; advance: boolean }

@Injectable()
export class CostFeed {
  constructor(@Inject(Database) private readonly database: Database, @Inject(AuthzService) private readonly authz: AuthzService) {}

  /* the latest progress point with an EAC; null when there is none, or when the reader may not see the project's cost
     (project-controls.cost.view): the forecast never leaks through another module */
  async forecastOf(ctx: RequestContext, projectId: string): Promise<ProjectForecast | null> {
    const db = this.database.tenant(ctx);
    const p = await db.selectFrom('core_projects').select(['legal_entity_id', 'responsible_org_unit_id']).where('id', '=', toBin(projectId)).executeTakeFirst() as Record<string, any> | undefined;
    if (!p) return null;
    const record = { projectId, legalEntityId: fromBin(p.legal_entity_id), orgUnitId: p.responsible_org_unit_id ? fromBin(p.responsible_org_unit_id) : null };
    if (!(await this.authz.check(ctx, 'project-controls.cost.view', record as never)).allowed) return null;
    const pt = await db.selectFrom('pc_progress_points as pt').innerJoin('pc_schedules as s', 's.id', 'pt.schedule_id').select(['pt.data_date', 'pt.currency', 'pt.eac'])
      .where('s.project_id', '=', toBin(projectId)).where('pt.eac', 'is not', null).orderBy('pt.data_date', 'desc').executeTakeFirst() as Record<string, any> | undefined;
    if (!pt || !pt.currency) return null;
    const st = await db.selectFrom('pc_cost_settings').select('rates').where('project_id', '=', toBin(projectId)).executeTakeFirst() as Record<string, any> | undefined;
    const rates = st ? (typeof st.rates === 'string' ? JSON.parse(st.rates) : st.rates ?? {}) as Record<string, number> : {};
    return { dataDate: String(pt.data_date instanceof Date ? pt.data_date.toISOString() : pt.data_date).slice(0, 10), currency: String(pt.currency), eac: String(pt.eac), rates };
  }

  /* every cost of the entity's projects, oldest first; through a date when given */
  async costsOfEntity(ctx: RequestContext, legalEntityId: string, through: string | null): Promise<FedProjectCost[]> {
    let q = this.database.tenant(ctx).selectFrom('pc_costs as c').innerJoin('core_projects as p', 'p.id', 'c.project_id')
      .leftJoin('pc_cost_accounts as a', 'a.id', 'c.cost_account_id')
      .select(['c.id', 'c.project_id', 'p.code as pcode', 'p.name as pname', 'c.date', 'c.amount', 'c.currency', 'a.code as acode', 'c.description', 'c.vendor', 'c.reference', 'c.advance'])
      .where('p.legal_entity_id', '=', toBin(legalEntityId));
    if (through) q = q.where('c.date', '<=', through);
    const rows = await q.orderBy('c.date').orderBy('c.id').execute();
    return rows.map((c: Record<string, any>) => ({ id: fromBin(c.id), projectId: fromBin(c.project_id), projectCode: String(c.pcode), projectName: String(c.pname), date: String(c.date).slice(0, 10), amount: String(c.amount), currency: String(c.currency), costCode: c.acode ?? null, description: String(c.description), vendor: c.vendor ?? null, reference: c.reference ?? null, advance: Boolean(c.advance) }));
  }
}
