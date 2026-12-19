/* Project cash flow (F-009; legacy cfView): the assumptions kept per project. The flow itself is calculated from the
   planned progress, the cost-loaded plan and the commitments by @pax/domain projectCashFlow in the page (the same data
   the cost page reads). Reading needs project-controls.cost.view, changing project-controls.cost.manage, on THIS project. */
import { Inject, Injectable } from '@nestjs/common';
import { toBin, uuidv7 } from '@pax/db';
import { DEFAULT_CASH_FLOW, type CashFlowSettings } from '@pax/domain';
import type { CashflowBody, RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';

const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');

@Injectable()
export class CashflowService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async record(ctx: RequestContext, projectId: string, permission: string) {
    const p = await this.company.getProject(ctx, projectId);
    const rec = { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    await this.authz.assert(ctx, permission, rec);
    return rec;
  }

  async get(ctx: RequestContext, projectId: string): Promise<{ settings: CashFlowSettings; currency: string | null; saved: boolean; canEdit: boolean }> {
    const rec = await this.record(ctx, projectId, 'project-controls.cost.view');
    const s = await this.database.tenant(ctx).selectFrom('pc_cashflow_settings').select(['currency', 'settings']).where('project_id', '=', toBin(projectId)).executeTakeFirst();
    return { settings: s ? { ...DEFAULT_CASH_FLOW, ...json<CashFlowSettings>(s.settings) } : DEFAULT_CASH_FLOW, currency: s?.currency ?? null, saved: Boolean(s), canEdit: (await this.authz.check(ctx, 'project-controls.cost.manage', rec)).allowed };
  }

  async save(ctx: RequestContext, projectId: string, b: CashflowBody, actor: string): Promise<void> {
    await this.record(ctx, projectId, 'project-controls.cost.manage');
    await this.database.tenant(ctx).transaction().execute(async (trx) => {
      const cs = await trx.selectFrom('pc_cost_settings').select('base_currency').where('project_id', '=', toBin(projectId)).executeTakeFirst();
      const currency = cs?.base_currency ?? 'IRR';
      const row = await trx.selectFrom('pc_cashflow_settings').select('id').where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      const v = { currency, settings: JSON.stringify(b), updated_at: instant(new Date()), updated_by: toBin(actor) };
      if (row) await trx.updateTable('pc_cashflow_settings').set(v).where('id', '=', row.id).execute();
      else await trx.insertInto('pc_cashflow_settings').values({ id: toBin(uuidv7()), project_id: toBin(projectId), ...v, created_by: toBin(actor) }).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.cashflow.saved', objectModule: 'project-controls', objectType: 'cashflow-settings', objectId: projectId, projectId, changes: { ...b, currency } });
    });
  }
}
