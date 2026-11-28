/* Work calendars (ADR-047 phase 2; docs/architecture/SLA_AND_DEADLINE_ENGINE.md). The company has one; a site or a
   facility may have its own (another time zone, week or holidays). A place's calendar is its unit's, else the nearest
   enclosing unit's, else the company's, else a default built from the company's time zone. Deadlines in working time
   and the local display of every date follow it. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { checkCalendar, isTimeZone, type WorkCalendar } from '@pax/domain';
import type { RequestContext, WorkCalendarBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService } from './authz.service';

const json = <T>(v: unknown): T => { if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return v as T; } };
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
/* a working week where the company is: Saturday to Wednesday in Iran, Sunday to Thursday in much of the Gulf, Monday to
   Friday elsewhere; the company changes it */
export function defaultCalendar(timeZone: string): WorkCalendar {
  const tz = isTimeZone(timeZone) ? timeZone : 'UTC';
  const week = tz === 'Asia/Tehran' ? [6, 0, 1, 2, 3] : ['Asia/Riyadh', 'Asia/Kuwait', 'Asia/Qatar', 'Asia/Bahrain', 'Asia/Muscat'].includes(tz) ? [0, 1, 2, 3, 4] : [1, 2, 3, 4, 5];
  return { timeZone: tz, workDays: week, hours: [{ start: '08:00', end: '12:00' }, { start: '13:00', end: '17:00' }], holidays: [], extraWorkdays: [] };
}
export interface CalendarPlace { projectId?: string | null; operationalUnitId?: string | null }
export interface CalendarView extends WorkCalendar { source: 'unit' | 'company' | 'default'; unitId: string | null }

@Injectable()
export class CalendarService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private row(r: Record<string, any>): WorkCalendar {
    return { timeZone: r.time_zone, workDays: json<number[]>(r.work_days), hours: json<{ start: string; end: string }[]>(r.hours), holidays: json<string[]>(r.holidays), extraWorkdays: json<string[]>(r.extra_workdays) };
  }
  async company(db: Kysely<any>): Promise<CalendarView> {
    const c = await db.selectFrom('core_work_calendars').selectAll().where('scope_type', '=', 'company').executeTakeFirst();
    if (c) return { ...this.row(c), source: 'company', unitId: null };
    const p = await db.selectFrom('core_company_profiles').select('timezone').executeTakeFirst();
    return { ...defaultCalendar(p?.timezone ?? 'UTC'), source: 'default', unitId: null };
  }
  /* the calendar of a place: its unit (or the nearest enclosing unit with a calendar), else the company's; a unit with only
     a time zone of its own keeps the company's week in that zone */
  async forPlace(db: Kysely<any>, place: CalendarPlace): Promise<CalendarView> {
    let unitId = place.operationalUnitId ?? null;
    if (!unitId && place.projectId) {
      const p = await db.selectFrom('core_projects').select('operational_unit_id').where('id', '=', toBin(place.projectId)).executeTakeFirst();
      unitId = p?.operational_unit_id ? fromBin(p.operational_unit_id) : null;
    }
    let zone: string | null = null;
    for (let i = 0; unitId && i < 20; i++) {
      const own = await db.selectFrom('core_work_calendars').selectAll().where('scope_type', '=', 'operational-unit').where('scope_ref', '=', unitId.replace(/-/g, '')).executeTakeFirst();
      if (own) return { ...this.row(own), source: 'unit', unitId };
      const u = await db.selectFrom('core_operational_units').select(['parent_id', 'timezone']).where('id', '=', toBin(unitId)).executeTakeFirst();
      if (!u) break;
      zone = zone ?? (u.timezone && isTimeZone(u.timezone) ? u.timezone : null);
      unitId = u.parent_id ? fromBin(u.parent_id) : null;
    }
    const c = await this.company(db);
    return zone ? { ...c, timeZone: zone } : c;
  }

  async list(ctx: RequestContext) {
    const db = this.database.tenant(ctx);
    const rows = await db.selectFrom('core_work_calendars').selectAll().where('scope_type', '=', 'operational-unit').execute();
    return {
      company: await this.company(db),
      units: rows.map((r) => ({ unitId: `${r.scope_ref.slice(0, 8)}-${r.scope_ref.slice(8, 12)}-${r.scope_ref.slice(12, 16)}-${r.scope_ref.slice(16, 20)}-${r.scope_ref.slice(20)}`, ...this.row(r) })),
      can: { manage: (await this.authz.check(ctx, 'company-core.profile.manage', COMPANY)).allowed },
    };
  }

  /* the company's calendar needs company-core.profile.manage; a unit's, company-core.operational-unit.manage on it */
  async set(ctx: RequestContext, unitId: string | null, b: WorkCalendarBody): Promise<void> {
    const db = this.database.tenant(ctx);
    let scope: Record<string, string | null> = COMPANY;
    if (unitId) {
      const u = await db.selectFrom('core_operational_units').select(['legal_entity_id', 'org_unit_id']).where('id', '=', toBin(unitId)).executeTakeFirst();
      if (!u) throw new ProblemException(404, 'not-found', 'Not found');
      scope = { operationalUnitId: unitId, legalEntityId: fromBin(u.legal_entity_id), orgUnitId: u.org_unit_id ? fromBin(u.org_unit_id) : null };
    }
    const perm = unitId ? 'company-core.operational-unit.manage' : 'company-core.profile.manage';
    if (!(await this.authz.check(ctx, perm, scope as never)).allowed) throw new ProblemException(403, 'permission-denied', `Needs ${perm}`);
    const cal: WorkCalendar = { timeZone: b.timeZone, workDays: [...new Set(b.workDays)].sort(), hours: b.hours, holidays: [...new Set(b.holidays)].sort(), extraWorkdays: [...new Set(b.extraWorkdays)].sort() };
    const issues = checkCalendar(cal);
    if (issues.length) throw new ProblemException(400, 'validation', 'The calendar is not valid', {}, issues.map((i) => ({ path: i.path, message: i.code })));
    const ref = unitId ? unitId.replace(/-/g, '') : 'company';
    const actor = toBin(ctx.actor.kind === 'user' ? ctx.actor.userId : '00000000-0000-0000-0000-000000000000');
    const values = { time_zone: cal.timeZone, work_days: JSON.stringify(cal.workDays), hours: JSON.stringify(cal.hours), holidays: JSON.stringify(cal.holidays), extra_workdays: JSON.stringify(cal.extraWorkdays) };
    await db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('core_work_calendars').select(['id']).where('scope_type', '=', unitId ? 'operational-unit' : 'company').where('scope_ref', '=', ref).executeTakeFirst();
      if (cur) await trx.updateTable('core_work_calendars').set((eb) => ({ ...values, updated_by: actor, version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('core_work_calendars').values({ id: toBin(uuidv7()), scope_type: unitId ? 'operational-unit' : 'company', scope_ref: ref, ...values, created_by: actor, updated_by: actor }).execute();
      await this.audit.record(trx, ctx, { action: 'company-core.calendar.set', objectModule: 'company-core', objectType: 'work-calendar', objectId: unitId ?? undefined, changes: { scope: unitId ? 'unit' : 'company', ...cal } });
    });
  }

  /* a unit goes back to the calendar of its enclosing unit or the company */
  async remove(ctx: RequestContext, unitId: string): Promise<void> {
    const db = this.database.tenant(ctx);
    const u = await db.selectFrom('core_operational_units').select(['legal_entity_id', 'org_unit_id']).where('id', '=', toBin(unitId)).executeTakeFirst();
    if (!u) throw new ProblemException(404, 'not-found', 'Not found');
    const scope = { operationalUnitId: unitId, legalEntityId: fromBin(u.legal_entity_id), orgUnitId: u.org_unit_id ? fromBin(u.org_unit_id) : null };
    if (!(await this.authz.check(ctx, 'company-core.operational-unit.manage', scope as never)).allowed) throw new ProblemException(403, 'permission-denied', 'Needs company-core.operational-unit.manage');
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('core_work_calendars').where('scope_type', '=', 'operational-unit').where('scope_ref', '=', unitId.replace(/-/g, '')).execute();
      await this.audit.record(trx, ctx, { action: 'company-core.calendar.removed', objectModule: 'company-core', objectType: 'work-calendar', objectId: unitId, changes: { scope: 'unit' } });
    });
  }
}
