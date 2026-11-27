/* The project schedule (docs/modules/project-controls.md; PHASE6_PLAN 6.1). Access: company-core decides, on THIS project
   (PERMISSION_MODEL 4; a schedule outside the caller's projects is "not found", scenario 7). Every save validates and
   calculates on the server with the verified engine (packages/domain scheduling: D-01 cycles and D-02 zero durations are
   rejected) and keeps the result with the schedule; nothing is saved when the schedule is not valid. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { calculateSchedule, type ScheduleInput, type ScheduledActivity } from '@pax/domain';
import type { RequestContext, SaveScheduleBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { OutboxService } from '../../jobs/public-api';

/* Recorded with every result so a later engine change can be told apart */
export const SCHEDULE_ENGINE = 'cpm-v2+golden-03';
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));

export interface ScheduleView {
  schedule: null | {
    version: number; startDate: string; calendar: 'all' | 'fri' | 'thufri'; holidays: string[]; deadline: string | null; dataDate: string | null;
    calculatedAt: string | null; finish: string | null; engine: string | null;
  };
  activities: {
    id: string; parentId: string | null; code: string; name: string; durationDays: number; milestone: boolean; milestoneKind: 'start' | 'finish' | null;
    constraint: { type: string; date: string | null } | null; predecessors: { id: string; type: string; lagDays: number }[];
    result: ScheduledActivity | null;
  }[];
  canManage: boolean;
}

@Injectable()
export class ScheduleService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }

  /* The project must be visible, then the permission must cover it (404 outside the caller's scope) */
  private async project(ctx: RequestContext, projectId: string, permission: string) {
    const p = await this.company.getProject(ctx, projectId);
    const record = { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    await this.authz.assert(ctx, permission, record);
    return { project: p, record };
  }

  async get(ctx: RequestContext, projectId: string): Promise<ScheduleView> {
    const { record } = await this.project(ctx, projectId, 'project-controls.schedule.view');
    const canManage = (await this.authz.check(ctx, 'project-controls.schedule.manage', record)).allowed;
    const db = this.db(ctx);
    const s = await db.selectFrom('pc_schedules').selectAll().where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!s) return { schedule: null, activities: [], canManage };
    const acts = await db.selectFrom('pc_activities').selectAll().where('schedule_id', '=', s.id).orderBy('sort').execute();
    const rels = await db.selectFrom('pc_relationships').selectAll().where('schedule_id', '=', s.id).execute();
    const results = new Map((json<{ activities: ScheduledActivity[] } | null>(s.calc_result)?.activities ?? []).map((a) => [a.id, a]));
    return {
      schedule: {
        version: Number(s.version), startDate: day(s.start_date)!, calendar: s.calendar_mode, holidays: json<string[]>(s.holidays), deadline: day(s.deadline), dataDate: day(s.data_date),
        calculatedAt: s.calc_at ? `${String(s.calc_at).replace(' ', 'T')}Z` : null, finish: day(s.calc_finish), engine: s.calc_engine,
      },
      activities: acts.map((a) => {
        const id = fromBin(a.id);
        return {
          id, parentId: a.parent_id ? fromBin(a.parent_id) : null, code: a.code, name: a.name, durationDays: Number(a.duration_days),
          milestone: Boolean(a.milestone), milestoneKind: a.milestone_kind, constraint: a.constraint_type ? { type: a.constraint_type, date: day(a.constraint_date) } : null,
          predecessors: rels.filter((r) => fromBin(r.to_activity_id) === id).map((r) => ({ id: fromBin(r.from_activity_id), type: r.type, lagDays: Number(r.lag_days) })),
          result: results.get(id) ?? null,
        };
      }),
      canManage,
    };
  }

  /* Validates and calculates first: an invalid schedule is answered 422 with the issues and nothing is stored */
  async save(ctx: RequestContext, projectId: string, body: SaveScheduleBody, actorUserId: string): Promise<{ version: number; finish: string }> {
    await this.project(ctx, projectId, 'project-controls.schedule.manage');
    const codes = new Set<string>();
    for (const a of body.activities) {
      if (codes.has(a.code.toLowerCase())) throw new ProblemException(422, 'schedule-invalid', 'The schedule is not valid', {}, [{ path: 'duplicate-code', message: a.id }]);
      codes.add(a.code.toLowerCase());
    }
    const input: ScheduleInput = {
      start: body.startDate, calendar: { mode: body.calendar, holidays: body.holidays }, deadline: body.deadline,
      activities: body.activities.map((a) => ({
        id: a.id, name: a.name, parentId: a.parentId, durationDays: a.milestone ? 0 : a.durationDays, milestone: a.milestone, milestoneKind: a.milestoneKind ?? undefined,
        predecessors: a.predecessors, constraint: a.constraint ?? null,
      })),
    };
    const result = body.activities.length ? calculateSchedule(input) : { ok: true as const, projectFinish: body.startDate, activities: [] };
    if (!result.ok) throw new ProblemException(422, 'schedule-invalid', 'The schedule is not valid', {}, result.issues.map((i) => ({ path: i.code, message: i.activityIds.join(',') })));

    const db = this.db(ctx);
    return db.transaction().execute(async (trx) => {
      const s = await trx.selectFrom('pc_schedules').select(['id', 'version']).where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      if ((s ? Number(s.version) : null) !== body.version) throw new ProblemException(409, 'conflict', 'The schedule was changed by someone else; reload it');
      const now = new Date();
      const values = {
        start_date: body.startDate, calendar_mode: body.calendar, holidays: JSON.stringify(body.holidays), deadline: body.deadline, data_date: body.dataDate,
        calc_engine: SCHEDULE_ENGINE, calc_at: instant(now), calc_finish: result.projectFinish, calc_result: JSON.stringify({ activities: result.activities }),
        updated_at: instant(now), updated_by: toBin(actorUserId),
      };
      let scheduleId: Buffer; let version: number;
      if (s) {
        scheduleId = s.id; version = Number(s.version) + 1;
        await trx.updateTable('pc_schedules').set({ ...values, version }).where('id', '=', s.id).execute();
        await trx.deleteFrom('pc_relationships').where('schedule_id', '=', s.id).execute();
        await trx.deleteFrom('pc_activities').where('schedule_id', '=', s.id).execute();
      } else {
        scheduleId = toBin(uuidv7()); version = 1;
        await trx.insertInto('pc_schedules').values({ id: scheduleId, project_id: toBin(projectId), ...values, created_by: toBin(actorUserId) }).execute();
      }
      if (body.activities.length) {
        try {
          await trx.insertInto('pc_activities').values(body.activities.map((a, i) => ({
            id: toBin(a.id), schedule_id: scheduleId, project_id: toBin(projectId), parent_id: a.parentId ? toBin(a.parentId) : null, sort: i,
            code: a.code, name: a.name, duration_days: a.milestone ? 0 : a.durationDays, milestone: a.milestone, milestone_kind: a.milestone ? a.milestoneKind ?? 'finish' : null,
            constraint_type: a.constraint?.type ?? null, constraint_date: a.constraint?.date ?? null, created_by: toBin(actorUserId),
          }))).execute();
        } catch (e) {
          /* an activity id that belongs to another schedule of the company */
          if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'conflict', 'An activity id is already used elsewhere');
          throw e;
        }
        const rels = body.activities.flatMap((a) => a.predecessors.map((p) => ({ from: p.id, to: a.id, type: p.type, lag: p.lagDays })));
        if (rels.length) {
          await trx.insertInto('pc_relationships').values(rels.map((r) => ({
            id: toBin(uuidv7()), schedule_id: scheduleId, from_activity_id: toBin(r.from), to_activity_id: toBin(r.to), type: r.type, lag_days: r.lag,
          }))).execute();
        }
      }
      const critical = result.activities.filter((a) => a.critical && !a.summary).length;
      await this.audit.record(trx, ctx, {
        action: 'project-controls.schedule.saved', objectModule: 'project-controls', objectType: 'schedule', objectId: fromBin(scheduleId), projectId,
        changes: { version, activities: body.activities.length, finish: result.projectFinish, critical, engine: SCHEDULE_ENGINE },
      });
      await this.outbox.publish(trx, ctx, {
        type: 'project-controls.schedule.calculated', aggregateType: 'schedule', aggregateId: fromBin(scheduleId),
        payload: { projectId, version, finish: result.projectFinish, deadline: body.deadline },
      });
      return { version, finish: result.projectFinish };
    });
  }
}
