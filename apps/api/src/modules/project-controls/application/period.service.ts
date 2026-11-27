/* Period closing (PC-8; legacy lockSec, F-013): the project's data on or before the closed date is fixed. This service
   keeps the closes and answers "is this date locked"; the schedule and cost services refuse changes inside a closed
   period with 409 period-closed. Closing and reopening need the sensitive permission project-controls.period.close. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { OutboxService } from '../../jobs/public-api';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const at = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);

export const periodClosed = (through: string) => new ProblemException(409, 'period-closed', `The period is closed through ${through}`, {}, [{ path: 'closedThrough', message: through }]);

export interface PeriodView { closedThrough: string | null; history: { id: string; closedThrough: string; reason: string | null; closedAt: string; closedBy: string | null; reopenedAt: string | null; reopenedBy: string | null; reopenReason: string | null }[] }

@Injectable()
export class PeriodService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  async lockOf(db: Kysely<any> | Transaction<any>, projectId: string): Promise<string | null> {
    const r = await db.selectFrom('pc_period_closes').select((eb) => eb.fn.max('closed_through').as('d')).where('project_id', '=', toBin(projectId)).where('reopened_at', 'is', null).executeTakeFirst();
    return day(r?.d);
  }

  async view(db: Kysely<any> | Transaction<any>, projectId: string): Promise<PeriodView> {
    const rows = await db.selectFrom('pc_period_closes').selectAll().where('project_id', '=', toBin(projectId)).orderBy('closed_at', 'desc').limit(20).execute();
    return {
      closedThrough: await this.lockOf(db, projectId),
      history: rows.map((r) => ({ id: fromBin(r.id), closedThrough: day(r.closed_through)!, reason: r.reason ?? null, closedAt: at(r.closed_at)!, closedBy: r.closed_by ? fromBin(r.closed_by) : null, reopenedAt: at(r.reopened_at), reopenedBy: r.reopened_by ? fromBin(r.reopened_by) : null, reopenReason: r.reopen_reason ?? null })),
    };
  }

  private async assert(ctx: RequestContext, projectId: string) {
    const p = await this.company.getProject(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.period.close', { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId });
  }

  async close(ctx: RequestContext, projectId: string, through: string, reason: string | null, actorUserId: string) {
    await this.assert(ctx, projectId);
    const db = this.database.tenant(ctx);
    await db.transaction().execute(async (trx) => {
      const s = await trx.selectFrom('pc_schedules').select(['id', 'data_date']).where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      const current = await this.lockOf(trx, projectId);
      if (current && through <= current) throw new ProblemException(409, 'invalid-state', 'The period is already closed through this date or later');
      /* only what has been reported can be closed: not after the schedule's data date, never in the future */
      const dd = day(s?.data_date);
      if (!dd || through > dd) throw new ProblemException(422, 'after-data-date', 'A period can only be closed up to the data date of the schedule');
      const id = uuidv7();
      await trx.insertInto('pc_period_closes').values({ id: toBin(id), project_id: toBin(projectId), closed_through: through, reason, closed_at: instant(new Date()), closed_by: toBin(actorUserId) }).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.period.closed', objectModule: 'project-controls', objectType: 'period', objectId: id, projectId, changes: { closedThrough: through, previous: current, reason } });
      await this.outbox.publish(trx, ctx, { type: 'project-controls.period.closed', aggregateType: 'project', aggregateId: projectId, payload: { projectId, closedThrough: through } });
    });
  }

  async reopen(ctx: RequestContext, projectId: string, reason: string, actorUserId: string) {
    await this.assert(ctx, projectId);
    const db = this.database.tenant(ctx);
    await db.transaction().execute(async (trx) => {
      const last = await trx.selectFrom('pc_period_closes').selectAll().where('project_id', '=', toBin(projectId)).where('reopened_at', 'is', null).orderBy('closed_through', 'desc').forUpdate().executeTakeFirst();
      if (!last) throw new ProblemException(409, 'invalid-state', 'No period is closed');
      await trx.updateTable('pc_period_closes').set({ reopened_at: instant(new Date()), reopened_by: toBin(actorUserId), reopen_reason: reason }).where('id', '=', last.id).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.period.reopened', objectModule: 'project-controls', objectType: 'period', objectId: fromBin(last.id), projectId, changes: { closedThrough: day(last.closed_through), reason, now: await this.lockOf(trx, projectId) } });
    });
  }
}
