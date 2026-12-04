/* The recorded costs of the projects of one legal entity, for the books (ADR-070, step F-5a). Read only: finance turns
   them into system vouchers. The amounts are exact strings as stored (decimal(20,2)). */
import { Inject, Injectable } from '@nestjs/common';
import { fromBin, toBin } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';

export interface FedProjectCost { id: string; projectId: string; projectCode: string; projectName: string; date: string; amount: string; currency: string; costCode: string | null; description: string; vendor: string | null; reference: string | null; advance: boolean }

@Injectable()
export class CostFeed {
  constructor(@Inject(Database) private readonly database: Database) {}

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
