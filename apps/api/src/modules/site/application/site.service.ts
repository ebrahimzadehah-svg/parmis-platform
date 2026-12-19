/* Daily site reports, step S-1 (docs/modules/site.md; legacy dr.js, LEGACY_SITE_INVENTORY). A report belongs to a report
   unit of a project (phase × discipline). Its reporters write and send it; its approvers decide on the workflow engine
   (request type site.daily-report, route "the approvers of the unit"), nobody on his own report. The number is given
   on the first sending and never changes (inventory weakness 1). A sent report is locked until its writer takes it back
   (weakness 4). What is left of each work counts the reports waiting for approval too (weakness 5). Nothing is written,
   sent, approved or removed inside the schedule's closed period. Approved reports drive the schedule's progress through
   the event site.progress.reported (legacy drApply, one combination rule in @pax/domain). */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  DEFAULT_SECTIONS, checkReport, emptyReport, expandTagRange, progressFromReports, pruneReport, reportSummary,
  type DailyReportContent, type SitePhase, type SiteWorkItem,
} from '@pax/domain';
import { hasEntitlement, type ComponentsBody, type CreateReportBody, type LocationsBody, type ReportQuery, type TagsBody, type ReportStatus, type RequestContext, type UnitBody, type WorkItemsBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { NotificationService } from '../../notification/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { DocumentsService } from '../../documents/public-api';
import { IdentityService } from '../../identity/public-api';
import { OutboxService } from '../../jobs/public-api';
import { NumberingService } from '../../numbering/public-api';
import { PlatformService } from '../../platform/public-api';
import { ProgressCellRegistry, ScheduleService } from '../../project-controls/public-api';
import { resourceActuals } from './resource-actuals';
import { WorkflowService } from '../../workflow/public-api';
import { SiteDayRegistry } from './day-feed';

type Row = Record<string, any>;
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
/* the company's day may run ahead of UTC (Tehran +3:30): one day of tolerance; the browser sends its own date */
const latestDate = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const periodClosed = (lock: string) => new ProblemException(409, 'period-closed', `The period up to ${lock} is closed`, { lock });

/* the lines naming a machine of the register, for equipment to propose their hours (only when there are some) */
function machineHours(raw: unknown): { equipment?: { machineId: string; work: number; idle: number }[] } {
  const c = json<DailyReportContent>(raw as never);
  const lines = (c?.equipment ?? []).filter((e) => e.machineId).map((e) => ({ machineId: e.machineId!, work: Number(e.hours ?? 0), idle: Number(e.idle ?? 0) }));
  return lines.length ? { equipment: lines } : {};
}

/* a released (or suspended) work package's cells of one work and part, offered to the daily report (WF-1) */
export interface ReportPackage { code: string; title: string; suspended: boolean; workItemId: string; componentId: string | null; places: { id: string; code: string }[] }

@Injectable()
export class SiteService {
  /* WF-1 (WORK-FRONTS.md §2, "a package limits the daily report's suggestion"): work fronts fills this with the cells of
     the project's released packages, so the report offers them first and warns on a suspended one. Site alone: none. */
  packageCells: ((db: Kysely<any>, projectId: string) => Promise<ReportPackage[]>) | null = null;
  /* WF-3d, WF-4a (WORK-FRONTS.md §6.7; WORK-FRONTS-WF4.md §3): work fronts add the lines of a report that may not be
     sent: a cable's test part ticked before it is cut, before its earlier parts or without a passing test; a weld's part
     ticked before the weld is recorded with a qualified welder. Site alone: none. */
  reportGates: ((db: Kysely<any>, projectId: string, reportId: string) => Promise<{ path: string; code: string }[]>)[] = [];
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(WorkflowService) private readonly workflow: WorkflowService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(ScheduleService) private readonly schedule: ScheduleService,
    @Inject(ProgressCellRegistry) cells: ProgressCellRegistry,
    @Inject(SiteDayRegistry) private readonly dayRegistry: SiteDayRegistry,
  ) {
    /* PC-x: project controls reads the works by place, their done cells and the site's own percent through here */
    cells.registerSite({ keyedWorks: (db, p) => this.keyedWorks(db, p), doneCells: (db, p, w) => this.doneCells(db, p, w), basePercent: (db, p, a) => this.basePercent(db, p, a) });
    /* F-010: project controls' planned versus actual histograms read the people and machines of approved reports here */
    cells.registerActuals({ resourceActuals });
  }

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { if (ctx.actor.kind !== 'user') throw new ProblemException(403, 'permission-denied', 'Reports are written by people'); return ctx.actor.userId; }
  private owner(id: string) { return { module: 'site', type: 'daily-report', id }; }

  /* the project, read with the person's project access; the scope of its records */
  private async project(ctx: RequestContext, projectId: string) {
    const p = await this.company.getProject(ctx, projectId);
    return { p, scope: { projectId: p.id, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId } };
  }
  private async can(ctx: RequestContext, permission: string, scope: { projectId: string | null; legalEntityId: string | null; orgUnitId: string | null }) { return (await this.authz.check(ctx, permission, scope)).allowed; }
  private async withSchedule(ctx: RequestContext): Promise<boolean> {
    const snap = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null;
    return !!snap && hasEntitlement(snap, 'project-controls');
  }
  private async lock(ctx: RequestContext, projectId: string): Promise<string | null> { return (await this.withSchedule(ctx)) ? this.schedule.lockFor(ctx, projectId) : null; }

  /* ---------- settings: units, members, works ---------- */

  private unitView(u: Row, members: Row[]) {
    return {
      id: fromBin(u.id), key: u.unit_key, name: u.name, phase: u.phase as SitePhase, discipline: u.discipline ?? null, active: Boolean(u.active),
      sections: u.sections ? json<string[]>(u.sections) : DEFAULT_SECTIONS[u.phase as SitePhase],
      reporters: members.filter((m) => m.role === 'reporter' && fromBin(m.unit_id) === fromBin(u.id)).map((m) => fromBin(m.user_id)),
      approvers: members.filter((m) => m.role === 'approver' && fromBin(m.unit_id) === fromBin(u.id)).map((m) => fromBin(m.user_id)),
    };
  }
  async items(db: Kysely<any>, projectId: string): Promise<(SiteWorkItem & { unitId: string | null; active: boolean; materials: { materialId: string; factor: number }[] })[]> {
    const rows = await db.selectFrom('site_work_items').selectAll().where('project_id', '=', toBin(projectId)).orderBy('number').execute();
    return rows.map((r) => ({ id: fromBin(r.id), number: r.number, title: r.title, unit: r.measure_unit, quantity: r.quantity === null ? null : Number(r.quantity), activityId: r.activity_id ? fromBin(r.activity_id) : null, weight: Number(r.weight), trackedBy: (r.tracked_by ?? 'quantity') as string, unitId: r.unit_id ? fromBin(r.unit_id) : null, active: Boolean(r.active), materials: r.materials ? json<{ materialId: string; factor: number }[]>(r.materials) : [] }));
  }

  /* Public API (hse-quality, docs/modules/hse-quality.md 4): the man-hours and the leading safety counts of each day,
     from approved reports only; the construction units by default (legacy H-D5). Aggregated figures, no names: the
     caller checks its own permission on the project. */
  /* F-052: what a claim may be built from, read by contracts (the claim's own rights were checked there): the confirmed
     stoppages (the evidence of delay; voided and open ones are not), and the discrepancies with the client sent to
     claim (follow-up "claim") with the report they came from */
  async claimSourcesOf(db: Kysely<any>, projectId: string): Promise<{
    stoppages: { id: string; number: string; cause: string; title: string; description: string | null; activityIds: string[]; startedOn: string; endedOn: string | null }[];
    discrepancies: { key: string; reportId: string; reportNumber: string | null; reportDate: string; subject: string; ours: number | null; theirs: number | null; note: string | null; answeredOn: string | null; ref: string | null }[];
  }> {
    const d = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
    const st = await db.selectFrom('site_stoppages').selectAll().where('project_id', '=', toBin(projectId)).where('status', '=', 'confirmed').orderBy('started_on').limit(2000).execute() as Row[];
    const certs = await db.selectFrom('site_certificates as c').innerJoin('site_daily_reports as r', 'r.id', 'c.report_id').select(['c.report_id', 'c.changes', 'c.answered_on', 'c.ref', 'r.number', 'r.report_date'])
      .where('c.project_id', '=', toBin(projectId)).limit(5000).execute() as Row[];
    const discrepancies = certs.flatMap((c) => (typeof c.changes === 'string' ? JSON.parse(c.changes) : c.changes ?? []).filter((x: Row) => x.follow === 'claim').map((x: Row) => ({
      key: `${fromBin(c.report_id)}:${x.id}`, reportId: fromBin(c.report_id), reportNumber: c.number ?? null, reportDate: d(c.report_date)!, subject: String(x.subject ?? ''), ours: x.ours ?? null, theirs: x.theirs ?? null, note: x.note ?? null, answeredOn: d(c.answered_on), ref: c.ref ?? null,
    })));
    return {
      stoppages: st.map((x) => ({ id: fromBin(x.id), number: x.number, cause: x.cause, title: x.title, description: x.description ?? null, activityIds: x.activity_ids ? (typeof x.activity_ids === 'string' ? JSON.parse(x.activity_ids) : x.activity_ids) : [], startedOn: d(x.started_on)!, endedOn: d(x.ended_on) })),
      discrepancies,
    };
  }

  async exposure(ctx: RequestContext, projectId: string, from: string, to: string, allUnits = false) {
    let q = this.db(ctx).selectFrom('site_daily_reports as r').innerJoin('site_report_units as u', 'u.id', 'r.unit_id')
      .select(['r.report_date', 'r.man_hours', 'r.content']).where('r.project_id', '=', toBin(projectId)).where('r.status', '=', 'approved')
      .where('r.report_date', '>=', from).where('r.report_date', '<=', to);
    if (!allUnits) q = q.where('u.phase', '=', 'C');
    const out = new Map<string, { date: string; hours: number; toolbox: number; toolboxPeople: number; inspections: number; trainingHours: number }>();
    for (const r of await q.execute()) {
      const d = day(r.report_date)!; const k = json<DailyReportContent>(r.content).conditions ?? {};
      const x = out.get(d) ?? { date: d, hours: 0, toolbox: 0, toolboxPeople: 0, inspections: 0, trainingHours: 0 };
      x.hours += Number(r.man_hours) || 0; x.toolbox += k.toolbox ? 1 : 0; x.toolboxPeople += k.toolboxPeople ?? 0; x.inspections += k.inspections ?? 0; x.trainingHours += k.trainingHours ?? 0;
      out.set(d, x);
    }
    return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  /* for the S-2 services: a report the person may read, with his rights on it */
  async access(ctx: RequestContext, id: string) {
    const me = this.me(ctx); const db = this.db(ctx);
    const r = await this.load(db, id);
    if (!(await this.mayRead(ctx, db, r, me))) throw notFound();
    const scope = this.scopeOf(r);
    return { r, me, db, scope, own: fromBin(r.author_user_id) === me, approver: await this.isMember(db, r.unit_id, me, 'approver'), manage: await this.can(ctx, 'site.settings.manage', scope) };
  }
  async projectAccess(ctx: RequestContext, projectId: string) {
    const me = this.me(ctx);
    const { p, scope } = await this.project(ctx, projectId);
    const manage = await this.can(ctx, 'site.settings.manage', scope);
    return { p, scope, me, db: this.db(ctx), manage, view: manage || (await this.can(ctx, 'site.report.view', scope)), create: await this.can(ctx, 'site.report.create', scope), approve: await this.can(ctx, 'site.report.approve', scope) };
  }
  async lockOf(ctx: RequestContext, projectId: string) { return this.lock(ctx, projectId); }
  async republish(ctx: RequestContext, db: Kysely<any>, r: Row, actorId: string) { if (r.status === 'approved') await this.publishProgress(ctx, db, r, actorId); }

  /* everything the site pages need about a project: units, my roles, works, what is left of each, the schedule link */
  async overview(ctx: RequestContext, projectId: string) {
    const me = this.me(ctx);
    const { p, scope } = await this.project(ctx, projectId);
    const db = this.db(ctx);
    const units = await db.selectFrom('site_report_units').selectAll().where('project_id', '=', toBin(projectId)).orderBy('unit_key').execute();
    const members = await db.selectFrom('site_unit_members').selectAll().where('project_id', '=', toBin(projectId)).execute();
    const manage = await this.can(ctx, 'site.settings.manage', scope);
    const view = manage || (await this.can(ctx, 'site.report.view', scope));
    const create = await this.can(ctx, 'site.report.create', scope);
    const withSchedule = await this.withSchedule(ctx);
    const names = await this.identity.namesOf([...new Set(members.map((m) => fromBin(m.user_id)))]);
    return {
      project: { id: p.id, code: p.code, name: p.name },
      units: units.map((u) => this.unitView(u, members)),
      items: await this.items(db, projectId), remaining: Object.fromEntries(await this.remaining(db, projectId)),
      materials: (await db.selectFrom('site_materials').selectAll().where('project_id', '=', toBin(projectId)).orderBy('code').execute()).map((m) => ({ id: fromBin(m.id), code: m.code, name: m.name, unit: m.measure_unit, required: m.required === null ? null : Number(m.required), group: m.group_name ?? null })),
      mine: { report: units.filter((u) => manage || (create && members.some((m) => m.role === 'reporter' && fromBin(m.unit_id) === fromBin(u.id) && fromBin(m.user_id) === me))).map((u) => fromBin(u.id)),
        approve: units.filter((u) => members.some((m) => m.role === 'approver' && fromBin(m.unit_id) === fromBin(u.id) && fromBin(m.user_id) === me)).map((u) => fromBin(u.id)) },
      can: { manage, view, create }, schedule: withSchedule, lock: withSchedule ? await this.schedule.lockFor(ctx, projectId) : null,
      names: Object.fromEntries([...names].map(([k, v]) => [k, v.displayName ?? null])),
    };
  }

  /* site S-3a: what the unit's last two reports before this day gave for each work item (newest first), so the editor
     can warn when a quantity is copied rather than measured */
  private async recentQuantities(db: Kysely<any>, r: Row): Promise<Record<string, (number | null)[]>> {
    const prev = await db.selectFrom('site_daily_reports').select(['content']).where('unit_id', '=', r.unit_id).where('report_date', '<', r.report_date).where('status', '!=', 'cancelled')
      .orderBy('report_date', 'desc').orderBy('seq', 'desc').limit(2).execute() as Row[];
    const out: Record<string, (number | null)[]> = {};
    prev.forEach((p, k) => {
      const totals = new Map<string, number>();
      for (const w of json<DailyReportContent>(p.content).work) if (w.workItemId && typeof w.quantity === 'number') totals.set(w.workItemId, (totals.get(w.workItemId) ?? 0) + w.quantity);
      for (const [id, q] of totals) { out[id] ??= [null, null]; out[id]![k] = q; }
    });
    for (const id of Object.keys(out)) out[id] = out[id]!.slice(0, prev.length);
    return out;
  }

  async activities(ctx: RequestContext, projectId: string) {
    await this.project(ctx, projectId);
    return { items: (await this.withSchedule(ctx)) ? await this.schedule.siteActivities(ctx, projectId) : [] };
  }

  /* ADR-058: the people an approved daily report names as at work that day (crews' foremen and workers, the people and
     office lists), with their hours; for the attendance of the HR module. Only members and employees on record
     (user ids or "emp:…"); names typed freely are counted apart. Never shown to a person. */
  /* the day a report is for (HR checks its month's lock even when the report now gives nothing) */
  async reportDay(db: Kysely<any>, reportId: string): Promise<{ date: string; projectId: string } | null> {
    const r = await db.selectFrom('site_daily_reports').select(['report_date', 'project_id']).where('id', '=', toBin(reportId)).executeTakeFirst() as Row | undefined;
    return r ? { date: day(r.report_date)!, projectId: fromBin(r.project_id) } : null;
  }
  async approvedAttendance(db: Kysely<any>, reportId: string): Promise<{ date: string; projectId: string; people: { ref: string; hours: number | null }[]; unnamed: number } | null> {
    const r = await db.selectFrom('site_daily_reports').select(['report_date', 'project_id', 'status', 'content', 'day_id']).where('id', '=', toBin(reportId)).executeTakeFirst();
    if (!r || r.status !== 'approved') return null;
    /* ADR-091: in day mode a report counts for attendance only once its site day is approved */
    if ((await this.dayMode(db, fromBin(r.project_id))) === 'day') {
      const d = r.day_id ? await db.selectFrom('site_days').select('state').where('id', '=', r.day_id).executeTakeFirst() : null;
      if (d?.state !== 'approved') return null;
    }
    const c = json<DailyReportContent>(r.content);
    const REF = /^(emp:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const hours = new Map<string, number>(); let unnamed = 0;
    const add = (p: string | null | undefined, h: number | null | undefined) => {
      if (!p) return;
      if (!REF.test(p)) { unnamed++; return; }
      hours.set(p, Math.max(hours.get(p) ?? 0, typeof h === 'number' && h > 0 ? h : 8));
    };
    for (const w of c.work) { if (w.kind !== 'crew') continue; add(w.foreman, w.hours); for (const x of w.helpers ?? []) add(x, w.hours); }
    for (const a of c.attendance) add(a.person, a.hours);
    for (const o of c.office) if (o.status === 'P') add(o.person, o.hours);
    return { date: String(r.report_date instanceof Date ? r.report_date.toISOString() : r.report_date).slice(0, 10), projectId: fromBin(r.project_id), people: [...hours].map(([ref, h]) => ({ ref, hours: h })), unnamed };
  }

  async saveUnit(ctx: RequestContext, projectId: string, b: UnitBody): Promise<{ id: string }> {
    const me = this.me(ctx);
    const { scope } = await this.project(ctx, projectId);
    await this.authz.assert(ctx, 'site.settings.manage', scope);
    const db = this.db(ctx);
    const existing = await db.selectFrom('site_report_units').select('id').where('project_id', '=', toBin(projectId)).where('unit_key', '=', b.key).executeTakeFirst();
    const values = { name: b.name, phase: b.phase, discipline: b.discipline ?? null, sections: b.sections ? JSON.stringify(b.sections) : null, active: b.active ?? true, updated_by: toBin(me), updated_at: instant(new Date()) };
    let id: string;
    if (existing) { id = fromBin(existing.id); await db.updateTable('site_report_units').set((eb) => ({ ...values, version: eb('version', '+', 1) })).where('id', '=', existing.id).execute(); }
    else { id = uuidv7(); await db.insertInto('site_report_units').values({ id: toBin(id), project_id: toBin(projectId), unit_key: b.key, ...values, created_by: toBin(me) }).execute(); }
    await this.audit.record(db, ctx, { action: 'site.unit.saved', objectModule: 'site', objectType: 'report-unit', objectId: id, projectId, changes: { key: b.key, name: b.name, active: values.active } });
    return { id };
  }

  async setMembers(ctx: RequestContext, projectId: string, unitId: string, members: { userId: string; role: 'reporter' | 'approver' }[]): Promise<void> {
    const me = this.me(ctx);
    const { scope } = await this.project(ctx, projectId);
    await this.authz.assert(ctx, 'site.settings.manage', scope);
    await this.db(ctx).transaction().execute(async (trx) => {
      const u = await trx.selectFrom('site_report_units').select('id').where('id', '=', toBin(unitId)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
      if (!u) throw notFound();
      await trx.deleteFrom('site_unit_members').where('unit_id', '=', u.id).execute();
      const seen = new Set<string>();
      for (const m of members) {
        const k = `${m.userId}|${m.role}`; if (seen.has(k)) continue; seen.add(k);
        await trx.insertInto('site_unit_members').values({ id: toBin(uuidv7()), unit_id: u.id, project_id: toBin(projectId), user_id: toBin(m.userId), role: m.role, created_by: toBin(me), updated_by: toBin(me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'site.unit.members', objectModule: 'site', objectType: 'report-unit', objectId: unitId, projectId, changes: { members } });
    });
  }

  /* the list of works, saved as a whole; a work already reported cannot be dropped (deactivate it instead) */
  async saveItems(ctx: RequestContext, projectId: string, b: WorkItemsBody): Promise<void> {
    const me = this.me(ctx);
    const { scope } = await this.project(ctx, projectId);
    await this.authz.assert(ctx, 'site.settings.manage', scope);
    const numbers = new Set<string>();
    for (const it of b.items) { const n = it.number.toLowerCase(); if (numbers.has(n)) throw new ProblemException(422, 'duplicate-code', `The number ${it.number} is used twice`, {}, [{ path: 'items', message: it.number }]); numbers.add(n); }
    await this.db(ctx).transaction().execute(async (trx) => {
      const old = await trx.selectFrom('site_work_items').select(['id']).where('project_id', '=', toBin(projectId)).execute();
      const keep = new Set(b.items.map((i) => i.id.toLowerCase()));
      const dropped = old.map((o) => fromBin(o.id)).filter((id) => !keep.has(id));
      if (dropped.length) {
        const used = await trx.selectFrom('site_report_quantities').select('work_item_id').where('work_item_id', 'in', dropped.map(toBin)).where('status', '!=', 'cancelled').limit(1).executeTakeFirst();
        if (used) throw new ProblemException(409, 'in-use', 'A work already reported cannot be removed; mark it inactive', {}, [{ path: 'items', message: fromBin(used.work_item_id) }]);
        await trx.deleteFrom('site_work_items').where('id', 'in', dropped.map(toBin)).execute();
      }
      for (const it of b.items) {
        const v = { project_id: toBin(projectId), unit_id: it.unitId && toBin(it.unitId), number: it.number, title: it.title, measure_unit: it.unit, quantity: it.quantity, activity_id: it.activityId && toBin(it.activityId), weight: it.weight, active: it.active, materials: it.materials?.length ? JSON.stringify(it.materials) : null, updated_by: toBin(me), updated_at: instant(new Date()) };
        const r = await trx.updateTable('site_work_items').set(v).where('id', '=', toBin(it.id)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
        if (Number(r.numUpdatedRows) === 0) await trx.insertInto('site_work_items').values({ id: toBin(it.id), ...v, created_by: toBin(me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'site.items.saved', objectModule: 'site', objectType: 'work-items', objectId: projectId, projectId, changes: { count: b.items.length, removed: dropped.length } });
    });
  }

  /* ---------- S-3d-1: the measurement ledger's keys (ADR-093) ---------- */

  /* each work line's cells: the component must be one of its work's; a location-tracked work names locations of the
     project, a tag-tracked one tags of its register (unknown tags refused, listed); a work tracked by quantity takes no
     keys. Returns line id → cells for keyed lines. */
  private async measurementKeys(db: Kysely<any>, projectId: string, content: DailyReportContent): Promise<Map<string, { locationId: string | null; tagId: string | null }[]>> {
    const out = new Map<string, { locationId: string | null; tagId: string | null }[]>();
    const itemIds = [...new Set(content.work.filter((w) => w.workItemId).map((w) => w.workItemId!))];
    if (!itemIds.length) return out;
    const items = new Map((await db.selectFrom('site_work_items').select(['id', 'tracked_by', 'number']).where('project_id', '=', toBin(projectId)).where('id', 'in', itemIds.map(toBin)).execute()).map((i) => [fromBin(i.id), i]));
    const comps = await db.selectFrom('site_work_components').select(['id', 'work_item_id', 'active']).where('work_item_id', 'in', itemIds.map(toBin)).execute();
    const bad = (code: string, msg: string, path: string) => new ProblemException(422, code, msg, {}, [{ path, message: msg }]);
    for (const w of content.work.filter((x) => x.workItemId)) {
      const it = items.get(w.workItemId!);
      if (!it) continue;
      const mine = comps.filter((c) => fromBin(c.work_item_id) === w.workItemId && c.active);
      const keyedItem = it.tracked_by !== 'quantity';
      if (w.componentId && !mine.some((c) => fromBin(c.id) === w.componentId)) throw bad('unknown-component', `Not a part of work ${it.number}`, `work.${w.id}.componentId`);
      if (keyedItem && mine.length && !w.componentId) throw bad('component-required', `Work ${it.number}: say which part was done`, `work.${w.id}.componentId`);
      if (!keyedItem) { if (w.locationIds?.length || w.tags?.length) throw bad('not-keyed', `Work ${it.number} is measured by quantity`, `work.${w.id}`); continue; }
      /* audit PCX-01: a work measured by place counts its places; a quantity or a "done" on it would be counted twice */
      if (Number(w.quantity) > 0 || w.done) throw bad('keyed-no-quantity', `Work ${it.number} is measured by place: pick the places, not a quantity`, `work.${w.id}.quantity`);
      const cells: { locationId: string | null; tagId: string | null }[] = [];
      if (it.tracked_by === 'location') {
        const ids = [...new Set(w.locationIds ?? [])];
        if (!ids.length) throw bad('locations-required', `Work ${it.number}: pick where it was done`, `work.${w.id}.locationIds`);
        const found = await db.selectFrom('site_locations').select('id').where('project_id', '=', toBin(projectId)).where('active', '=', true).where('id', 'in', ids.map(toBin)).execute();
        if (found.length !== ids.length) throw bad('unknown-location', `Work ${it.number}: a location is not of this project`, `work.${w.id}.locationIds`);
        for (const l of ids) cells.push({ locationId: l, tagId: null });
      } else {
        const listed = [...new Set((w.tags ?? []).flatMap((t) => expandTagRange(t)))];
        if (!listed.length) throw bad('tags-required', `Work ${it.number}: list the tags done`, `work.${w.id}.tags`);
        const reg = await db.selectFrom('site_tags').select(['id', 'tag', 'location_id']).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(w.workItemId!)).where('state', '!=', 'void').where('tag', 'in', listed).execute();
        const known = new Map(reg.map((t) => [t.tag as string, t]));
        const unknown = listed.filter((t) => !known.has(t));
        if (unknown.length) throw new ProblemException(422, 'unknown-tag', `Work ${it.number}: ${unknown.length} tag(s) are not in the register`, {}, unknown.slice(0, 50).map((t) => ({ path: `work.${w.id}.tags`, message: t })));
        for (const t of listed) { const x = known.get(t)!; cells.push({ tagId: fromBin(x.id), locationId: x.location_id ? fromBin(x.location_id) : (w.locationIds?.[0] ?? null) }); }
        if (it.tracked_by === 'tag+location' && cells.some((c) => !c.locationId)) throw bad('locations-required', `Work ${it.number}: a tag has no location`, `work.${w.id}.locationIds`);
      }
      out.set(w.id, cells);
    }
    return out;
  }

  async measurementSetup(ctx: RequestContext, projectId: string) {
    const { scope } = await this.project(ctx, projectId);
    await this.authz.assert(ctx, 'site.report.view', scope);
    const db = this.db(ctx);
    const locations = await db.selectFrom('site_locations').selectAll().where('project_id', '=', toBin(projectId)).orderBy('seq').orderBy('code').execute();
    const items = await db.selectFrom('site_work_items').select(['id', 'number', 'title', 'measure_unit', 'tracked_by', 'extra_fields']).where('project_id', '=', toBin(projectId)).orderBy('number').execute();
    const comps = items.length ? await db.selectFrom('site_work_components').selectAll().where('work_item_id', 'in', items.map((i) => i.id)).orderBy('seq').execute() : [];
    const tags = await db.selectFrom('site_tags').select(['id', 'tag', 'work_item_id', 'tag_type', 'location_id', 'state']).where('project_id', '=', toBin(projectId)).where('state', '!=', 'void').orderBy('tag').execute();
    return {
      locations: locations.map((l) => ({ id: fromBin(l.id), parentId: l.parent_id ? fromBin(l.parent_id) : null, code: l.code, name: l.name, kind: l.kind, seq: Number(l.seq), chainFrom: l.chain_from === null ? null : Number(l.chain_from), chainTo: l.chain_to === null ? null : Number(l.chain_to), active: !!l.active })),
      items: items.map((i) => ({ id: fromBin(i.id), number: i.number, title: i.title, unit: i.measure_unit, trackedBy: i.tracked_by, extraFields: i.extra_fields ? json<unknown[]>(i.extra_fields) : [],
        components: comps.filter((c) => fromBin(c.work_item_id) === fromBin(i.id)).map((c) => ({ id: fromBin(c.id), code: c.code, name: c.name, holdPoint: !!c.hold_point, seq: Number(c.seq), active: !!c.active })) })),
      tags: tags.map((t) => ({ id: fromBin(t.id), tag: t.tag, workItemId: fromBin(t.work_item_id), tagType: t.tag_type, locationId: t.location_id ? fromBin(t.location_id) : null, state: t.state })),
      packages: this.packageCells ? await this.packageCells(db, projectId) : [],
    };
  }

  /* ---------- Q-x (ADR-093): what quality and project controls read of the measurement ledger ---------- */
  /** how a work item is measured: its active components and its places (the leaf locations of the project, or the work
      item's tags); null when the item is not of this project */
  async measureOf(db: Kysely<any>, projectId: string, workItemId: string): Promise<{ trackedBy: string; number: string; components: { id: string; code: string; name: string; holdPoint: boolean }[]; places: { id: string; code: string; kind: 'location' | 'tag' }[] } | null> {
    const it = await db.selectFrom('site_work_items').select(['id', 'number', 'tracked_by']).where('project_id', '=', toBin(projectId)).where('id', '=', toBin(workItemId)).executeTakeFirst();
    if (!it) return null;
    const comps = await db.selectFrom('site_work_components').select(['id', 'code', 'name', 'hold_point']).where('work_item_id', '=', it.id).where('active', '=', true).orderBy('seq').execute();
    const components = comps.map((c) => ({ id: fromBin(c.id), code: c.code as string, name: c.name as string, holdPoint: !!c.hold_point }));
    let places: { id: string; code: string; kind: 'location' | 'tag' }[] = [];
    if (it.tracked_by === 'location') {
      const locs = await db.selectFrom('site_locations').select(['id', 'parent_id', 'code']).where('project_id', '=', toBin(projectId)).where('active', '=', true).orderBy('seq').orderBy('code').execute();
      const parents = new Set(locs.filter((l) => l.parent_id).map((l) => fromBin(l.parent_id)));
      places = locs.filter((l) => !parents.has(fromBin(l.id))).map((l) => ({ id: fromBin(l.id), code: l.code as string, kind: 'location' as const }));
    } else if (it.tracked_by !== 'quantity') {
      const tags = await db.selectFrom('site_tags').select(['id', 'tag']).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', it.id).where('state', '!=', 'void').orderBy('tag').execute();
      places = tags.map((t) => ({ id: fromBin(t.id), code: t.tag as string, kind: 'tag' as const }));
    }
    return { trackedBy: it.tracked_by as string, number: it.number as string, components, places };
  }
  /** the cells (component × place) done on site by approved daily reports */
  async doneCells(db: Kysely<any>, projectId: string, workItemId: string): Promise<{ componentId: string | null; place: string }[]> {
    /* audit QX-06: a cell is done by its net quantity (a correction that takes it back leaves it not done) */
    const rows = await db.selectFrom('site_report_quantities').select(['component_id', 'location_id', 'tag_id', (eb) => eb.fn.sum<string>('quantity').as('q')]).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).where('status', '=', 'approved')
      .where((eb) => eb.or([eb('location_id', 'is not', null), eb('tag_id', 'is not', null)])).groupBy(['component_id', 'location_id', 'tag_id']).execute();
    const out = new Map<string, { componentId: string | null; place: string; q: number }>();
    for (const r of rows) { const c = r.component_id ? fromBin(r.component_id) : null; const place = fromBin(r.tag_id ?? r.location_id); const k = `${c ?? '-'}|${place}`; const cur = out.get(k) ?? { componentId: c, place, q: 0 }; cur.q += Number(r.q); out.set(k, cur); }
    return [...out.values()].filter((x) => x.q > 0).map(({ componentId, place }) => ({ componentId, place }));
  }
  /** F-11b-0 (for contracts): what a line linked to a work measured by place bills from: its parts (with hold points; a part
      reported then made inactive included), its places (with chainage for linear ones) and the cells done on approved
      days up to `asOf` (net quantity > 0). Null when the work is not of the project or is measured by quantity. */
  async billingFacts(db: Kysely<any>, projectId: string, workItemId: string, asOf: string) {
    const m = await this.measureOf(db, projectId, workItemId);
    if (!m || m.trackedBy === 'quantity') return null;
    const used = await db.selectFrom('site_work_components as c').innerJoin('site_report_quantities as q', 'q.component_id', 'c.id').select(['c.id', 'c.code', 'c.hold_point']).distinct().where('c.work_item_id', '=', toBin(workItemId)).where('c.active', '=', false).execute();
    const parts = [...m.components.map((c) => ({ id: c.id, code: c.code, holdPoint: c.holdPoint })), ...used.map((c) => ({ id: fromBin(c.id), code: String(c.code), holdPoint: !!c.hold_point }))];
    const chain = m.trackedBy === 'location' && m.places.length ? new Map((await db.selectFrom('site_locations').select(['id', 'chain_from', 'chain_to']).where('id', 'in', m.places.map((p) => toBin(p.id))).execute()).map((l) => [fromBin(l.id), l])) : new Map();
    const places = m.places.map((p) => { const c = chain.get(p.id); return { id: p.id, code: p.code, from: c?.chain_from === null || c?.chain_from === undefined ? null : Number(c.chain_from), to: c?.chain_to === null || c?.chain_to === undefined ? null : Number(c.chain_to) }; });
    const rows = await db.selectFrom('site_report_quantities').select(['component_id', 'location_id', 'tag_id', (eb) => eb.fn.sum<string>('quantity').as('q')]).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).where('status', '=', 'approved').where('report_date', '<=', asOf)
      .where((eb) => eb.or([eb('location_id', 'is not', null), eb('tag_id', 'is not', null)])).groupBy(['component_id', 'location_id', 'tag_id']).execute();
    const net = new Map<string, number>();
    for (const r of rows) { const k = `${r.component_id ? fromBin(r.component_id) : '-'}|${fromBin(r.tag_id ?? r.location_id)}`; net.set(k, (net.get(k) ?? 0) + Number(r.q)); }
    return { number: m.number, parts, places, done: new Set([...net].filter(([, q]) => q > 0).map(([k]) => k)) };
  }
  /** the work item's row, locked in the caller's transaction (quality serialises the requests on one work: audit QX-02) */
  async lockItem(trx: Kysely<any>, projectId: string, workItemId: string): Promise<void> {
    await trx.selectFrom('site_work_items').select('id').where('project_id', '=', toBin(projectId)).where('id', '=', toBin(workItemId)).forUpdate().executeTakeFirst();
  }
  /** the places named for a keyed work item: locations (a parent stands for its leaf locations) or tags (ranges such as
      SP-001..SP-020 expanded); refused as the daily report refuses them */
  async resolvePlaces(db: Kysely<any>, projectId: string, workItemId: string, b: { locationIds?: string[] | null; tags?: string[] | null }): Promise<{ kind: 'location' | 'tag'; ids: string[] }> {
    const m = await this.measureOf(db, projectId, workItemId);
    const bad = (code: string, msg: string, path: string) => new ProblemException(422, code, msg, {}, [{ path, message: msg }]);
    if (!m || m.trackedBy === 'quantity') throw bad('not-keyed', 'This work is measured by quantity, not by place', 'workItemId');
    if (m.trackedBy === 'location') {
      const asked = [...new Set(b.locationIds ?? [])];
      if (!asked.length) throw bad('locations-required', `Work ${m.number}: pick the locations`, 'locationIds');
      const locs = await db.selectFrom('site_locations').select(['id', 'parent_id']).where('project_id', '=', toBin(projectId)).where('active', '=', true).execute();
      const all = new Set(locs.map((l) => fromBin(l.id)));
      if (asked.some((x) => !all.has(x))) throw bad('unknown-location', `Work ${m.number}: a location is not of this project`, 'locationIds');
      const kids = new Map<string, string[]>();
      for (const l of locs) if (l.parent_id) { const pid = fromBin(l.parent_id); kids.set(pid, [...(kids.get(pid) ?? []), fromBin(l.id)]); }
      const leaves = new Set<string>();
      const walk = (x: string, depth: number) => { const k = kids.get(x); if (!k?.length || depth > 20) leaves.add(x); else for (const c of k) walk(c, depth + 1); };
      for (const x of asked) walk(x, 0);
      return { kind: 'location', ids: [...leaves] };
    }
    const listed = [...new Set((b.tags ?? []).flatMap((t) => expandTagRange(t)))];
    if (!listed.length) throw bad('tags-required', `Work ${m.number}: list the tags`, 'tags');
    const known = new Map(m.places.map((p) => [p.code, p.id]));
    const unknown = listed.filter((t) => !known.has(t));
    if (unknown.length) throw new ProblemException(422, 'unknown-tag', `Work ${m.number}: ${unknown.length} tag(s) are not in the register`, {}, unknown.slice(0, 50).map((t) => ({ path: 'tags', message: t })));
    return { kind: 'tag', ids: listed.map((t) => known.get(t)!) };
  }

  async saveLocations(ctx: RequestContext, projectId: string, b: LocationsBody): Promise<void> {
    const { scope } = await this.project(ctx, projectId);
    await this.authz.assert(ctx, 'site.settings.manage', scope);
    const codes = new Set<string>();
    for (const l of b.locations) { const c = l.code.toLowerCase(); if (codes.has(c)) throw new ProblemException(422, 'duplicate-code', `The code ${l.code} is used twice`, {}, [{ path: 'locations', message: l.code }]); codes.add(c); }
    const ids = new Set(b.locations.map((l) => l.id.toLowerCase()));
    for (const l of b.locations) if (l.parentId && (!ids.has(l.parentId.toLowerCase()) || l.parentId.toLowerCase() === l.id.toLowerCase())) throw new ProblemException(422, 'invalid-parent', `${l.code}: the parent is not in the list`, {}, [{ path: 'locations', message: l.code }]);
    for (const l of b.locations) if (l.chainFrom != null && l.chainTo != null && l.chainTo < l.chainFrom) throw new ProblemException(422, 'invalid-range', `${l.code}: the chainage ends before it starts`, {}, [{ path: 'locations', message: l.code }]);
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const old = await trx.selectFrom('site_locations').select('id').where('project_id', '=', toBin(projectId)).execute();
      const dropped = old.map((o) => fromBin(o.id)).filter((id) => !ids.has(id));
      if (dropped.length) {
        const used = await trx.selectFrom('site_report_quantities').select('location_id').where('location_id', 'in', dropped.map(toBin)).where('status', '!=', 'cancelled').limit(1).executeTakeFirst()
          ?? await trx.selectFrom('site_tags').select('location_id').where('location_id', 'in', dropped.map(toBin)).where('state', '!=', 'void').limit(1).executeTakeFirst();
        if (used) throw new ProblemException(409, 'in-use', 'A location already reported or holding tags cannot be removed; mark it inactive');
        await trx.deleteFrom('site_locations').where('id', 'in', dropped.map(toBin)).execute();
      }
      for (const l of b.locations) {
        const v = { project_id: toBin(projectId), parent_id: l.parentId ? toBin(l.parentId) : null, code: l.code, name: l.name, kind: l.kind, seq: l.seq ?? 0, chain_from: l.chainFrom ?? null, chain_to: l.chainTo ?? null, active: l.active, updated_by: toBin(me) };
        const r = await trx.updateTable('site_locations').set(v).where('id', '=', toBin(l.id)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
        if (Number(r.numUpdatedRows) === 0) await trx.insertInto('site_locations').values({ id: toBin(l.id), ...v, created_by: toBin(me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'site.locations.saved', objectModule: 'site', objectType: 'locations', objectId: projectId, projectId, changes: { count: b.locations.length, removed: dropped.length } });
    });
  }

  async saveComponents(ctx: RequestContext, projectId: string, workItemId: string, b: ComponentsBody): Promise<void> {
    const { scope } = await this.project(ctx, projectId);
    await this.authz.assert(ctx, 'site.settings.manage', scope);
    const me = this.me(ctx);
    const codes = new Set<string>();
    for (const c of b.components) { const k = c.code.toLowerCase(); if (codes.has(k)) throw new ProblemException(422, 'duplicate-code', `The code ${c.code} is used twice`, {}, [{ path: 'components', message: c.code }]); codes.add(k); }
    await this.db(ctx).transaction().execute(async (trx) => {
      const it = await trx.selectFrom('site_work_items').select(['id', 'tracked_by']).where('id', '=', toBin(workItemId)).where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      if (!it) throw new ProblemException(404, 'not-found', 'No such work in this project');
      /* how a work is tracked changes only before anything is reported on it (its history would mean something else) */
      if (it.tracked_by !== b.trackedBy) {
        const used = await trx.selectFrom('site_report_quantities').select('id').where('work_item_id', '=', it.id).where('status', '!=', 'cancelled').limit(1).executeTakeFirst();
        if (used) throw new ProblemException(409, 'mode-has-history', 'This work has reports: how it is tracked cannot change now');
      }
      const ids = new Set(b.components.map((c) => c.id.toLowerCase()));
      const old = await trx.selectFrom('site_work_components').select('id').where('work_item_id', '=', it.id).execute();
      const dropped = old.map((o) => fromBin(o.id)).filter((id) => !ids.has(id));
      if (dropped.length) {
        const used = await trx.selectFrom('site_report_quantities').select('id').where('component_id', 'in', dropped.map(toBin)).where('status', '!=', 'cancelled').limit(1).executeTakeFirst();
        if (used) throw new ProblemException(409, 'in-use', 'A part already reported cannot be removed; mark it inactive');
        await trx.deleteFrom('site_work_components').where('id', 'in', dropped.map(toBin)).execute();
      }
      await trx.updateTable('site_work_items').set({ tracked_by: b.trackedBy, extra_fields: b.extraFields ? JSON.stringify(b.extraFields) : null }).where('id', '=', it.id).execute();
      for (const c of b.components) {
        const v = { work_item_id: it.id, code: c.code, name: c.name, hold_point: c.holdPoint, seq: c.seq ?? 0, active: c.active, updated_by: toBin(me) };
        const r = await trx.updateTable('site_work_components').set(v).where('id', '=', toBin(c.id)).where('work_item_id', '=', it.id).executeTakeFirst();
        if (Number(r.numUpdatedRows) === 0) await trx.insertInto('site_work_components').values({ id: toBin(c.id), ...v, created_by: toBin(me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'site.components.saved', objectModule: 'site', objectType: 'work-item', objectId: workItemId, projectId, changes: { trackedBy: b.trackedBy, count: b.components.length, removed: dropped.length } });
    });
  }

  /* the tag register: tags listed or a range; a tag already registered is kept as it is (counted as existing) */
  async addTags(ctx: RequestContext, projectId: string, b: TagsBody): Promise<{ added: number; existing: number }> {
    const { scope } = await this.project(ctx, projectId);
    await this.authz.assert(ctx, 'site.settings.manage', scope);
    const me = this.me(ctx);
    const list = [...new Set([...(b.tags ?? []), ...(b.range ? expandTagRange(b.range) : [])].map((t) => t.trim()).filter(Boolean))];
    if (!list.length) throw new ProblemException(422, 'validation-failed', 'No tags: list them or give a range like PT-101..PT-130', {}, [{ path: 'range', message: 'empty' }]);
    if (list.length > 5000) throw new ProblemException(422, 'validation-failed', 'At most 5000 tags at a time', {}, [{ path: 'range', message: String(list.length) }]);
    if (list.some((t) => t.length > 80)) throw new ProblemException(422, 'validation-failed', 'A tag is longer than 80 characters', {}, [{ path: 'tags', message: 'long' }]);
    return this.db(ctx).transaction().execute(async (trx) => {
      const it = await trx.selectFrom('site_work_items').select('id').where('id', '=', toBin(b.workItemId)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
      if (!it) throw new ProblemException(404, 'not-found', 'No such work in this project');
      if (b.locationId && !(await trx.selectFrom('site_locations').select('id').where('id', '=', toBin(b.locationId)).where('project_id', '=', toBin(projectId)).executeTakeFirst())) throw new ProblemException(422, 'unknown-location', 'The location is not of this project', {}, [{ path: 'locationId', message: b.locationId }]);
      const have = new Map<string, Row>();
      for (let i = 0; i < list.length; i += 500) for (const t of await trx.selectFrom('site_tags').select(['tag', 'work_item_id']).where('project_id', '=', toBin(projectId)).where('tag', 'in', list.slice(i, i + 500)).execute()) have.set(t.tag as string, t as Row);
      const clash = [...have.values()].filter((t) => fromBin(t.work_item_id as Buffer) !== b.workItemId.toLowerCase()).map((t) => t.tag);
      if (clash.length) throw new ProblemException(409, 'tag-taken', `${clash.length} tag(s) belong to another work`, {}, clash.slice(0, 50).map((t) => ({ path: "tags", message: String(t) })));
      const fresh = list.filter((t) => !have.has(t));
      for (const t of fresh) await trx.insertInto('site_tags').values({ id: toBin(uuidv7()), project_id: toBin(projectId), work_item_id: it.id, tag: t, tag_type: b.tagType ?? null, location_id: b.locationId ? toBin(b.locationId) : null, doc_ref: b.docRef ?? null, state: 'active', created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'site.tags.added', objectModule: 'site', objectType: 'work-item', objectId: b.workItemId, projectId, changes: { added: fresh.length, existing: list.length - fresh.length } });
      return { added: fresh.length, existing: list.length - fresh.length };
    });
  }

  /* what is left of each measured work: total − approved − waiting for approval (optionally not counting one report) */
  private async remaining(db: Kysely<any>, projectId: string, exceptReport?: Buffer): Promise<Map<string, number>> {
    const items = await db.selectFrom('site_work_items').select(['id', 'quantity']).where('project_id', '=', toBin(projectId)).where('quantity', 'is not', null).execute();
    /* S-3d-1: keyed rows (a location or a tag) count by cells, not against the total quantity */
    let q = db.selectFrom('site_report_quantities').select(['work_item_id', (eb) => eb.fn.sum<string>('quantity').as('q')]).where('project_id', '=', toBin(projectId)).where('status', 'in', ['submitted', 'approved']).where('location_id', 'is', null).where('tag_id', 'is', null);
    if (exceptReport) q = q.where('report_id', '!=', exceptReport);
    const used = await q.groupBy('work_item_id').execute();
    const u = new Map(used.map((x) => [fromBin(x.work_item_id), Number(x.q)]));
    return new Map(items.map((i) => [fromBin(i.id), Math.max(0, Number(i.quantity) - (u.get(fromBin(i.id)) ?? 0))]));
  }

  /* F-020: each work's approved quantity in the reports before a day (the "cumulative before" of the printed status
     columns: today, cumulative, total, percent); quantities only, not works by place */
  private async approvedBefore(db: Kysely<any>, projectId: string, date: string): Promise<Record<string, number>> {
    const rows = await db.selectFrom('site_report_quantities').select(['work_item_id', (eb) => eb.fn.sum<string>('quantity').as('q')]).where('project_id', '=', toBin(projectId)).where('status', '=', 'approved')
      .where('report_date', '<', date).where('location_id', 'is', null).where('tag_id', 'is', null).groupBy('work_item_id').execute();
    return Object.fromEntries(rows.map((x) => [fromBin(x.work_item_id), Number(x.q)]));
  }

  /* ---------- reports ---------- */

  private async load(db: Kysely<any>, id: string, lock = false): Promise<Row> {
    let q = db.selectFrom('site_daily_reports as r').innerJoin('site_report_units as u', 'u.id', 'r.unit_id').selectAll('r').select(['u.unit_key', 'u.name as unit_name', 'u.phase']).where('r.id', '=', toBin(id));
    if (lock) q = q.forUpdate();
    const r = await q.executeTakeFirst();
    if (!r) throw notFound();
    return r;
  }
  private scopeOf(r: Row) { return { projectId: fromBin(r.project_id), legalEntityId: r.legal_entity_id ? fromBin(r.legal_entity_id) : null, orgUnitId: r.org_unit_id ? fromBin(r.org_unit_id) : null }; }
  private async isMember(db: Kysely<any>, unitId: Buffer, me: string, role: 'reporter' | 'approver') {
    return !!(await db.selectFrom('site_unit_members').select('id').where('unit_id', '=', unitId).where('user_id', '=', toBin(me)).where('role', '=', role).executeTakeFirst());
  }
  private async mayRead(ctx: RequestContext, db: Kysely<any>, r: Row, me: string): Promise<boolean> {
    if (fromBin(r.author_user_id) === me) return true;
    if (await this.can(ctx, 'site.report.view', this.scopeOf(r))) return true;
    if (await this.isMember(db, r.unit_id, me, 'approver')) return true;
    return !!r.request_id && this.workflow.isParticipant(db, [fromBin(r.request_id)], me);
  }

  /* ---------------------------------------------------------------- S-3b: the site day (ADR-091) */
  /* 'unit': each approved unit report feeds progress (today's behaviour, kept for projects that already reported);
     'day': only the approved site day does. A project without a setting is new: 'day'. */
  async dayMode(db: Kysely<any>, projectId: string): Promise<'unit' | 'day'> {
    const s = await db.selectFrom('site_project_settings').select('day_mode').where('project_id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
    return s?.day_mode === 'unit' ? 'unit' : 'day';
  }
  /* audit SD-01: in day mode an approved day takes no new contribution (sending, redating into or out of it); its day row is
     locked so a contribution and the day's approval never cross */
  private async guardDay(trx: Kysely<any>, projectId: string, date: string): Promise<Row> {
    const d = await this.ensureDay(trx, projectId, date);
    const locked = await trx.selectFrom('site_days').selectAll().where('id', '=', d.id).forUpdate().executeTakeFirst() as Row;
    if (locked.state === 'approved' && (await this.dayMode(trx, projectId)) === 'day') throw new ProblemException(409, 'day-approved', 'This site day is approved: add an addendum to a report instead');
    return locked;
  }
  private async ensureDay(trx: Kysely<any>, projectId: string, date: string): Promise<Row> {
    const find = () => trx.selectFrom('site_days').selectAll().where('project_id', '=', toBin(projectId)).where('day_date', '=', date).where('shift', '=', 'day').executeTakeFirst() as Promise<Row | undefined>;
    const cur = await find();
    if (cur) return cur;
    await trx.insertInto('site_days').values({ id: toBin(uuidv7()), project_id: toBin(projectId), day_date: date, shift: 'day', state: 'open' }).execute().catch(() => undefined);
    return (await find())!;
  }

  private summary(r: Row) {
    return {
      id: fromBin(r.id), projectId: fromBin(r.project_id), unitId: fromBin(r.unit_id), unitKey: r.unit_key, unitName: r.unit_name, date: day(r.report_date)!, seq: Number(r.seq),
      number: r.number ?? null, status: r.status as ReportStatus, revision: Number(r.revision), author: fromBin(r.author_user_id),
      people: Number(r.people), manHours: Number(r.man_hours), stoppageHours: Number(r.stoppage_hours),
      submittedAt: iso(r.submitted_at), approvedAt: iso(r.approved_at), returnReason: r.return_reason ?? null, version: Number(r.version),
    };
  }

  /* the approval engine decides; the report follows (also run by the workflow event handlers) */
  private async follow(ctx: RequestContext, db: Kysely<any>, rows: Row[]): Promise<void> {
    const open = rows.filter((r) => r.status === 'submitted' && r.request_id);
    if (!open.length) return;
    const st = await this.workflow.statuses(db, open.map((r) => fromBin(r.request_id)));
    for (const r of open) {
      const s = st.get(fromBin(r.request_id));
      if (!s || s.status === 'in_progress') continue;
      const next: ReportStatus | null = s.status === 'approved' ? 'approved' : s.status === 'returned' || s.status === 'rejected' ? 'returned' : s.status === 'withdrawn' ? 'draft' : null;
      if (!next) continue;
      const ret = next === 'returned' ? await this.workflow.lastReturn(db, fromBin(r.request_id)) : null;
      const set = { status: next, approved_at: next === 'approved' ? (s.closedAt ?? instant(new Date())) : null, return_reason: next === 'returned' ? (ret?.reason ?? null) : null };
      const u = await db.updateTable('site_daily_reports').set(set).where('id', '=', r.id).where('status', '=', 'submitted').executeTakeFirst();
      if (Number(u.numUpdatedRows) !== 1) continue;
      Object.assign(r, set);
      await db.updateTable('site_report_quantities').set({ status: next }).where('report_id', '=', r.id).execute();
      if (next === 'approved') {
        await this.outbox.publish(db, ctx, { type: 'site.report.approved', aggregateType: 'daily-report', aggregateId: fromBin(r.id), payload: { projectId: fromBin(r.project_id), date: day(r.report_date), number: r.number, ...machineHours(r.content) } });
        if ((await this.dayMode(db, fromBin(r.project_id))) === 'unit') await this.publishProgress(ctx, db, r, ret?.actor ?? fromBin(r.author_user_id));
      } else if (next === 'returned') {
        await this.outbox.publish(db, ctx, { type: 'site.report.returned', aggregateType: 'daily-report', aggregateId: fromBin(r.id), payload: { projectId: fromBin(r.project_id), number: r.number, reason: set.return_reason } });
      }
    }
  }

  /* the activities this report touches get their progress recomputed from every approved report of the project */
  private async publishProgress(ctx: RequestContext, db: Kysely<any>, r: Row, actorId: string): Promise<void> {
    const projectId = fromBin(r.project_id);
    const content = json<DailyReportContent>(r.content);
    const items = await this.items(db, projectId);
    const touched = new Set<string>([...content.completed, ...content.work.map((w) => (w.workItemId ? items.find((i) => i.id === w.workItemId)?.activityId : w.free?.activityId) ?? '').filter(Boolean)]);
    if (!touched.size) return;
    const progress = await this.progressOf(db, projectId, items);
    const out = [...touched].map((aid) => progress.find((p) => p.activityId === aid) ?? { activityId: aid, percent: 0, actualStart: null, actualFinish: null });
    await this.outbox.publish(db, ctx, { type: 'site.progress.reported', aggregateType: 'daily-report', aggregateId: fromBin(r.id), payload: { projectId, reportDate: day(r.report_date), items: out, actorId, ref: r.number ? String(r.number) : null } });
  }
  /* the activities' progress from approved reports (works by place count 0 here: project controls adds their parts, PC-x) */
  private async progressOf(db: Kysely<any>, projectId: string, items: SiteWorkItem[]) {
    /* S-3b: in day mode only the reports of approved site days count (ADR-091) */
    const dayMode = (await this.dayMode(db, projectId)) === 'day';
    let aq = db.selectFrom('site_daily_reports as r').select(['r.id', 'r.report_date', 'r.content']).where('r.project_id', '=', toBin(projectId)).where('r.status', '=', 'approved');
    if (dayMode) aq = aq.innerJoin('site_days as d', 'd.id', 'r.day_id').where('d.state', '=', 'approved');
    const approved = await aq.execute();
    const overrides = await this.overrides(db, projectId);
    return progressFromReports(approved.map((a) => ({ date: day(a.report_date)!, content: json<DailyReportContent>(a.content), overrides: overrides.get(fromBin(a.id)) })), items);
  }
  /** PC-x: the site's percent of some activities (works by place counted 0) */
  async basePercent(db: Kysely<any>, projectId: string, activityIds: string[]) {
    const progress = await this.progressOf(db, projectId, await this.items(db, projectId));
    const out: Record<string, { percent: number; actualStart: string | null; actualFinish: string | null }> = {};
    for (const a of activityIds) { const p = progress.find((x) => x.activityId === a); out[a] = { percent: p?.percent ?? 0, actualStart: p?.actualStart ?? null, actualFinish: p?.actualFinish ?? null }; }
    return out;
  }
  /** PC-x: the works measured by place (their parts and current places) and each activity's total work weight */
  async keyedWorks(db: Kysely<any>, projectId: string) {
    const items = await this.items(db, projectId);
    const activityWeight: Record<string, number> = {};
    for (const i of items) if (i.activityId) activityWeight[i.activityId] = (activityWeight[i.activityId] ?? 0) + (i.weight > 0 ? i.weight : 1);
    const keyed = await db.selectFrom('site_work_items').select(['id']).where('project_id', '=', toBin(projectId)).where('tracked_by', '!=', 'quantity').execute();
    const works = [];
    for (const k of keyed) {
      const it = items.find((i) => i.id === fromBin(k.id));
      const m = it ? await this.measureOf(db, projectId, it.id) : null;
      if (!it || !m) continue;
      /* audit PCX-07: a part made inactive after it was reported keeps counting (its cells and its weight), so the work's
         percent does not jump; a part never reported is simply gone */
      const used = await db.selectFrom('site_work_components as c').innerJoin('site_report_quantities as q', 'q.component_id', 'c.id').select(['c.id', 'c.code', 'c.name', 'c.hold_point']).distinct().where('c.work_item_id', '=', toBin(it.id)).where('c.active', '=', false).execute();
      const components = [...m.components, ...used.map((c) => ({ id: fromBin(c.id), code: c.code as string, name: c.name as string, holdPoint: !!c.hold_point }))];
      works.push({ id: it.id, number: it.number, title: it.title, activityId: it.activityId, weight: it.weight, components, places: m.places.map((p) => p.id) });
    }
    return { works, activityWeight };
  }

  /* the client's figures we accepted or agreed on (legacy rule 15): report id → work line id → quantity */
  async overrides(db: Kysely<any>, projectId: string): Promise<Map<string, Record<string, number>>> {
    const certs = await db.selectFrom('site_certificates').select(['report_id', 'changes']).where('project_id', '=', toBin(projectId)).execute();
    const out = new Map<string, Record<string, number>>();
    for (const c of certs) {
      const o: Record<string, number> = {};
      for (const ch of json<{ lineId?: string | null; decision: string; theirs?: number | null; agreed?: number | null }[]>(c.changes)) {
        if (!ch.lineId) continue;
        if (ch.decision === 'accepted' && typeof ch.theirs === 'number') o[ch.lineId] = ch.theirs;
        if (ch.decision === 'agreed' && typeof ch.agreed === 'number') o[ch.lineId] = ch.agreed;
      }
      if (Object.keys(o).length) out.set(fromBin(c.report_id), o);
    }
    return out;
  }

  async onRequestClosed(ctx: RequestContext, subject: { module: string; type: string; id: string }): Promise<void> {
    if (subject.module !== 'site' || subject.type !== 'daily-report' || !UUID_RE.test(subject.id)) return;
    const db = this.db(ctx);
    const rows = await db.selectFrom('site_daily_reports').selectAll().where('id', '=', toBin(subject.id)).execute();
    await this.follow(ctx, db, rows);
  }

  async list(ctx: RequestContext, projectId: string, q: ReportQuery) {
    const me = this.me(ctx);
    const { scope } = await this.project(ctx, projectId);
    const db = this.db(ctx);
    const view = await this.can(ctx, 'site.report.view', scope);
    let base = db.selectFrom('site_daily_reports as r').innerJoin('site_report_units as u', 'u.id', 'r.unit_id').selectAll('r').select(['u.unit_key', 'u.name as unit_name', 'u.phase']).where('r.project_id', '=', toBin(projectId));
    if (q.from) base = base.where('r.report_date', '>=', q.from);
    if (q.to) base = base.where('r.report_date', '<=', q.to);
    if (q.unitId) base = base.where('r.unit_id', '=', toBin(q.unitId));
    if (q.status) base = base.where('r.status', '=', q.status);
    if (q.mine || !view) {
      const approverOf = (await db.selectFrom('site_unit_members').select('unit_id').where('project_id', '=', toBin(projectId)).where('user_id', '=', toBin(me)).where('role', '=', 'approver').execute()).map((m) => m.unit_id);
      base = base.where((eb) => eb.or([eb('r.author_user_id', '=', toBin(me)), ...(!q.mine && approverOf.length ? [eb.and([eb('r.unit_id', 'in', approverOf), eb('r.status', '!=', 'draft')])] : [])]));
    } else base = base.where((eb) => eb.or([eb('r.status', '!=', 'draft'), eb('r.author_user_id', '=', toBin(me))]));
    const rows = await base.orderBy('r.report_date', 'desc').orderBy('u.unit_key').orderBy('r.seq').limit(500).execute();
    await this.follow(ctx, db, rows);
    const names = await this.identity.namesOf([...new Set(rows.map((r) => fromBin(r.author_user_id)))]);
    return { items: rows.map((r) => this.summary(r)), names: Object.fromEntries([...names].map(([k, v]) => [k, v.displayName ?? null])) };
  }

  async get(ctx: RequestContext, id: string) {
    const me = this.me(ctx);
    const db = this.db(ctx);
    const r = await this.load(db, id);
    if (!(await this.mayRead(ctx, db, r, me))) throw notFound();
    await this.follow(ctx, db, [r]);
    const scope = this.scopeOf(r);
    const own = fromBin(r.author_user_id) === me;
    const approver = await this.isMember(db, r.unit_id, me, 'approver');
    const manage = await this.can(ctx, 'site.settings.manage', scope);
    const trail = r.request_id ? await this.workflow.trail(db, fromBin(r.request_id)) : null;
    const photos = await this.documents.list(db, this.owner(id), 'photo');
    const people = new Set<string>([fromBin(r.author_user_id), ...(trail ? [...trail.history.map((h) => h.actor), ...trail.route.flatMap((x) => x.groups.flatMap((g) => g.members))] : [])]);
    const content = json<DailyReportContent>(r.content);
    for (const w of content.work) { for (const p of [w.foreman, ...(w.helpers ?? [])]) if (p && UUID_RE.test(p)) people.add(p); }
    for (const a of [...content.attendance, ...content.office]) if (UUID_RE.test(a.person)) people.add(a.person);
    for (const k of content.piecework ?? []) if (UUID_RE.test(k.person)) people.add(k.person);
    const names = await this.identity.namesOf([...people]);
    const lock = await this.lock(ctx, scope.projectId);
    const locked = !!lock && day(r.report_date)! <= lock;
    const editable = own && (r.status === 'draft' || r.status === 'returned') && !locked;
    return {
      ...this.summary(r), unitName: r.unit_name, phase: r.phase, content, photos, lock, cancelReason: r.cancel_reason ?? null,
      remaining: Object.fromEntries(await this.remaining(db, scope.projectId, r.id)),
      approvedBefore: await this.approvedBefore(db, scope.projectId, day(r.report_date)!),
      recentQuantities: await this.recentQuantities(db, r),
      request: trail ? { id: trail.id, status: trail.status, round: trail.round, currentStage: trail.currentStage, due: trail.due, route: trail.route, history: trail.history } : null,
      names: Object.fromEntries([...names].map(([k, v]) => [k, v.displayName ?? null])),
      can: {
        edit: editable, submit: editable,
        withdraw: own && r.status === 'submitted' && !!trail && !trail.history.some((h) => h.round === trail.round && h.action === 'approve'),
        remove: own && r.status === 'draft' && !r.number && !locked,
        cancel: !!r.number && r.status !== 'approved' && r.status !== 'cancelled' && (own || manage) && !locked,
        unapprove: r.status === 'approved' && (approver || manage) && fromBin(r.author_user_id) !== me && !locked,
        redate: own && (r.status === 'draft' || r.status === 'returned') && !locked,
      },
    };
  }

  async create(ctx: RequestContext, projectId: string, b: CreateReportBody): Promise<{ id: string }> {
    const me = this.me(ctx);
    const { scope } = await this.project(ctx, projectId);
    await this.authz.assert(ctx, 'site.report.create', scope);
    if (b.date > latestDate()) throw new ProblemException(400, 'validation', 'A report cannot be written for a day that has not come', {}, [{ path: 'date', message: 'future' }]);
    const lock = await this.lock(ctx, projectId);
    if (lock && b.date <= lock) throw periodClosed(lock);
    return this.db(ctx).transaction().execute(async (trx) => {
      const u = await trx.selectFrom('site_report_units').selectAll().where('id', '=', toBin(b.unitId)).where('project_id', '=', toBin(projectId)).where('active', '=', true).forUpdate().executeTakeFirst();
      if (!u) throw notFound();
      if (!(await this.isMember(trx, u.id, me, 'reporter')) && !(await this.can(ctx, 'site.settings.manage', scope))) throw new ProblemException(403, 'permission-denied', 'You do not report for this unit');
      const last = await trx.selectFrom('site_daily_reports').select((eb) => eb.fn.max('seq').as('n')).where('unit_id', '=', u.id).where('report_date', '=', b.date).executeTakeFirst();
      let content = emptyReport();
      if (b.copyPrevious) {
        /* the latest report of the unit before this day: its crews, people and machines, never its quantities (weakness 20) */
        const prev = await trx.selectFrom('site_daily_reports').select('content').where('unit_id', '=', u.id).where('report_date', '<', b.date).where('status', '!=', 'cancelled').orderBy('report_date', 'desc').orderBy('seq', 'desc').executeTakeFirst();
        if (prev) {
          const c = json<DailyReportContent>(prev.content);
          content = { ...emptyReport(),
            work: c.work.map((w) => ({ id: uuidv7().slice(-12), kind: w.kind, workItemId: w.workItemId ?? null, free: w.free ?? null, foreman: w.foreman ?? null, helpers: w.helpers ?? [], subcontractor: w.subcontractor ?? null, people: w.people ?? null, location: w.location ?? null })),
            attendance: c.attendance.map((a) => ({ person: a.person, role: a.role ?? null })), office: c.office.map((o) => ({ person: o.person, status: 'P' as const })),
            equipment: c.equipment.map((e) => ({ name: e.name, count: e.count })) };
        }
      }
      const id = uuidv7();
      /* S-3b: every report is a contribution of its site day; in day mode a day already approved takes no new report
         (an addendum carries what came late) */
      const dayRow = await this.ensureDay(trx, projectId, b.date);
      if (dayRow.state === 'approved' && (await this.dayMode(trx, projectId)) === 'day') throw new ProblemException(409, 'day-approved', 'This site day is approved: add an addendum to a report instead');
      await trx.insertInto('site_daily_reports').values({
        id: toBin(id), day_id: dayRow.id, kind: 'unit', project_id: toBin(projectId), legal_entity_id: scope.legalEntityId && toBin(scope.legalEntityId), org_unit_id: scope.orgUnitId && toBin(scope.orgUnitId),
        unit_id: u.id, report_date: b.date, seq: Number(last?.n ?? 0) + 1, status: 'draft', author_user_id: toBin(me), content: JSON.stringify(content), created_by: toBin(me), updated_by: toBin(me),
      }).execute();
      await this.audit.record(trx, ctx, { action: 'site.report.created', objectModule: 'site', objectType: 'daily-report', objectId: id, projectId, changes: { unit: u.unit_key, date: b.date } });
      return { id };
    });
  }

  private async writable(ctx: RequestContext, trx: Kysely<any>, id: string, expectedVersion: number, me: string) {
    const r = await this.load(trx, id, true);
    if (fromBin(r.author_user_id) !== me) { if (!(await this.mayRead(ctx, trx, r, me))) throw notFound(); throw new ProblemException(403, 'permission-denied', 'Only the writer of the report changes it'); }
    if (r.status !== 'draft' && r.status !== 'returned') throw new ProblemException(409, 'invalid-state', r.status === 'submitted' ? 'The report was sent: take it back first' : 'The report can no longer be changed');
    if (Number(r.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'The report was changed meanwhile; reload');
    const lock = await this.lock(ctx, fromBin(r.project_id));
    if (lock && day(r.report_date)! <= lock) throw periodClosed(lock);
    return r;
  }

  private async store(ctx: RequestContext, trx: Kysely<any>, r: Row, content: DailyReportContent, me: string, status: ReportStatus) {
    const s = reportSummary(content);
    await trx.updateTable('site_daily_reports').set((eb) => ({ content: JSON.stringify(content), people: s.people, man_hours: s.manHours, stoppage_hours: s.stoppageHours, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
    await trx.deleteFrom('site_report_quantities').where('report_id', '=', r.id).execute();
    const keyed = await this.measurementKeys(trx, fromBin(r.project_id), content);
    for (const w of content.work) {
      if (!w.workItemId) continue;
      const base = { report_id: r.id, project_id: r.project_id, work_item_id: toBin(w.workItemId), report_date: day(r.report_date), status, component_id: w.componentId ? toBin(w.componentId) : null, extra: w.extra ? JSON.stringify(w.extra) : null };
      const cells = keyed.get(w.id);
      if (cells) {
        /* one done cell per key (location or tag): the count comes from the keys, never typed */
        for (const c of cells) await trx.insertInto('site_report_quantities').values({ id: toBin(uuidv7()), ...base, quantity: 1, done: true, location_id: c.locationId ? toBin(c.locationId) : null, tag_id: c.tagId ? toBin(c.tagId) : null }).execute();
        continue;
      }
      if (!(Number(w.quantity) > 0 || w.done)) continue;
      await trx.insertInto('site_report_quantities').values({ id: toBin(uuidv7()), ...base, quantity: Number(w.quantity) || 0, done: !!w.done }).execute();
    }
    await this.documents.sync(trx, ctx, this.owner(fromBin(r.id)), 'photo', content.photos);
  }

  async update(ctx: RequestContext, id: string, content: DailyReportContent, expectedVersion: number): Promise<{ version: number }> {
    const me = this.me(ctx);
    return this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.writable(ctx, trx, id, expectedVersion, me);
      const items = new Map((await this.items(trx, fromBin(r.project_id))).map((i) => [i.id, i]));
      for (const w of content.work) if (w.workItemId && !items.has(w.workItemId)) throw new ProblemException(400, 'validation', 'A work is not in the list of this project', {}, [{ path: 'work', message: w.workItemId }]);
      /* a line naming a machine of the register is that one machine, named once: refused at save, never fixed up */
      const machineIssues = content.equipment.flatMap((e, i) => (e.machineId && e.count !== 1 ? [{ path: `equipment.${i}.count`, message: 'machine-count' }] : e.machineId && content.equipment.findIndex((x) => x.machineId === e.machineId) !== i ? [{ path: `equipment.${i}.machineId`, message: 'machine-twice' }] : []));
      if (machineIssues.length) throw new ProblemException(400, 'validation', 'A line naming a machine counts that one machine, once', {}, machineIssues);
      await this.store(ctx, trx, r, pruneReport(content), me, 'draft');
      return { version: expectedVersion + 1 };
    });
  }

  async submit(ctx: RequestContext, id: string, expectedVersion: number) {
    const me = this.me(ctx);
    return this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.writable(ctx, trx, id, expectedVersion, me);
      const scope = this.scopeOf(r);
      await this.authz.assert(ctx, 'site.report.create', scope);
      const dayRow = await this.guardDay(trx, scope.projectId, day(r.report_date)!);
      if (!r.day_id || fromBin(r.day_id) !== fromBin(dayRow.id)) await trx.updateTable('site_daily_reports').set({ day_id: dayRow.id }).where('id', '=', r.id).execute();
      const content = pruneReport(json<DailyReportContent>(r.content));
      const items = new Map((await this.items(trx, scope.projectId)).map((i) => [i.id, i]));
      const issues = checkReport(content, items, await this.remaining(trx, scope.projectId, r.id));
      /* F-020: a subcontractor's line names a line of a signed subcontract of this project (contracts says which) */
      if (this.dayRegistry.subcontracts && content.work.some((w) => w.kind === 'subcontract' && w.contractId)) {
        const subs = await this.dayRegistry.subcontracts.ofProject(trx, scope.projectId);
        content.work.forEach((w, i) => { if (w.kind === 'subcontract' && w.contractId && !subs.find((k) => k.id === w.contractId)?.items.some((x) => x.code === w.contractItem)) issues.push({ path: `work.${i}.line`, code: 'line' }); });
      }
      if (issues.length) throw new ProblemException(400, 'validation', 'Some parts of the report need attention', {}, issues.map((i) => ({ path: i.path, message: i.code })));
      for (const g of this.reportGates) {
        const gate = await g(trx, scope.projectId, fromBin(r.id));
        if (gate.length) throw new ProblemException(409, gate[0]!.path.startsWith('welds.') ? 'weld-steps' : 'cable-steps', 'A line of the report cannot be credited yet', {}, gate.map((i) => ({ path: i.path, message: i.code })));
      }
      let number: string | null = r.number ?? null;
      if (!number) {
        const p = await this.company.getProject(ctx, scope.projectId);
        const unitCode = String(r.unit_key).replace('.', '-');
        number = await this.numbering.next(trx, {
          documentType: `site.dr.${r.unit_key}`, scope: { ...scope, operationalUnitId: null }, date: day(r.report_date)!, vars: { PRJ: p.code, UNIT: unitCode }, owner: { module: 'site', type: 'daily-report', id },
          fallback: { scope: { type: 'project', id: scope.projectId }, pattern: '{PRJ}-DR-{UNIT}-{SEQ:4}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
        });
      }
      const approvers = (await trx.selectFrom('site_unit_members').select('user_id').where('unit_id', '=', r.unit_id).where('role', '=', 'approver').execute()).map((m) => fromBin(m.user_id));
      const started = await this.workflow.startRequest(trx, ctx, {
        requestType: 'site.daily-report', subject: { module: 'site', type: 'daily-report', id, title: `${number} — ${r.unit_name} — ${day(r.report_date)}` },
        context: { ...scope, operationalUnitId: null, amount: null, currency: null, fields: { approvers: approvers.join(','), unit: r.unit_key } },
      });
      const status: ReportStatus = started.state.status === 'approved' ? 'approved' : 'submitted';
      const now = instant(new Date());
      await this.store(ctx, trx, r, content, me, status);
      await trx.updateTable('site_daily_reports').set((eb) => ({ status, number, request_id: toBin(started.requestId), submitted_at: now, approved_at: status === 'approved' ? now : null, return_reason: null, revision: eb('revision', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'site.report.submitted', objectModule: 'site', objectType: 'daily-report', objectId: id, projectId: scope.projectId, changes: { number, status, revision: Number(r.revision) + 1 } });
      await this.outbox.publish(trx, ctx, { type: 'site.report.submitted', aggregateType: 'daily-report', aggregateId: id, payload: { projectId: scope.projectId, number, date: day(r.report_date) } });
      if (status === 'approved') { const fresh = await this.load(trx, id); await this.publishProgress(ctx, trx, fresh, me); }
      return { id, status, number };
    });
  }

  async withdraw(ctx: RequestContext, id: string): Promise<void> {
    const me = this.me(ctx);
    const db = this.db(ctx);
    const r = await this.load(db, id);
    if (fromBin(r.author_user_id) !== me || r.status !== 'submitted' || !r.request_id) { if (!(await this.mayRead(ctx, db, r, me))) throw notFound(); throw new ProblemException(409, 'invalid-state', 'Only the writer takes back a report waiting for approval'); }
    await this.workflow.withdraw(ctx, fromBin(r.request_id), 'taken back to change it');
    await this.follow(ctx, db, [r]);
  }

  /* an approver (or the site manager) takes the approval back with a reason: the report goes back to its writer and the
     schedule's progress is recomputed without it */
  async unapprove(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.load(trx, id, true);
      if (!(await this.mayRead(ctx, trx, r, me))) throw notFound();
      if (r.status !== 'approved') throw new ProblemException(409, 'invalid-state', 'Only an approved report has an approval to take back');
      if (fromBin(r.author_user_id) === me) throw new ProblemException(403, 'permission-denied', 'Nobody decides on his own report');
      if (!(await this.isMember(trx, r.unit_id, me, 'approver')) && !(await this.can(ctx, 'site.settings.manage', this.scopeOf(r)))) throw new ProblemException(403, 'permission-denied', 'Only an approver of the unit takes an approval back');
      const lock = await this.lock(ctx, fromBin(r.project_id));
      if (lock && day(r.report_date)! <= lock) throw periodClosed(lock);
      await trx.updateTable('site_daily_reports').set((eb) => ({ status: 'returned', approved_at: null, return_reason: reason, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await trx.updateTable('site_report_quantities').set({ status: 'returned' }).where('report_id', '=', r.id).execute();
      /* audit SD2-02: the modules fed by an approved report hear that it no longer is */
      await this.outbox.publish(trx, ctx, { type: 'site.report.unapproved', aggregateType: 'daily-report', aggregateId: id, payload: { projectId: fromBin(r.project_id), reason } });
      await this.audit.record(trx, ctx, { action: 'site.report.unapproved', objectModule: 'site', objectType: 'daily-report', objectId: id, projectId: fromBin(r.project_id), changes: { reason } });
      await this.publishProgress(ctx, trx, { ...r, status: 'returned' }, me);
    });
  }

  /* a numbered report is never deleted: it is cancelled with a reason and keeps its number */
  async cancel(ctx: RequestContext, id: string, reason: string, expectedVersion: number): Promise<void> {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.load(trx, id, true);
      if (!(await this.mayRead(ctx, trx, r, me))) throw notFound();
      const own = fromBin(r.author_user_id) === me;
      if (!own && !(await this.can(ctx, 'site.settings.manage', this.scopeOf(r)))) throw new ProblemException(403, 'permission-denied', 'Only the writer or the site manager cancels a report');
      if (!r.number || r.status === 'approved' || r.status === 'cancelled') throw new ProblemException(409, 'invalid-state', r.status === 'approved' ? 'Take the approval back first' : 'Delete the draft instead');
      if (Number(r.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'The report was changed meanwhile; reload');
      const lock = await this.lock(ctx, fromBin(r.project_id));
      if (lock && day(r.report_date)! <= lock) throw periodClosed(lock);
      if (r.status === 'submitted' && r.request_id) await this.workflow.cancelRequest(trx, ctx, fromBin(r.request_id), reason);
      await trx.updateTable('site_daily_reports').set((eb) => ({ status: 'cancelled', cancel_reason: reason, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await trx.updateTable('site_report_quantities').set({ status: 'cancelled' }).where('report_id', '=', r.id).execute();
      await this.numbering.void(trx, 'site', id);
      await this.outbox.publish(trx, ctx, { type: 'site.report.cancelled', aggregateType: 'daily-report', aggregateId: id, payload: { projectId: fromBin(r.project_id), reason } });
      await this.audit.record(trx, ctx, { action: 'site.report.cancelled', objectModule: 'site', objectType: 'daily-report', objectId: id, projectId: fromBin(r.project_id), changes: { reason, number: r.number } });
    });
  }

  async remove(ctx: RequestContext, id: string): Promise<void> {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.load(trx, id, true);
      if (fromBin(r.author_user_id) !== me) { if (!(await this.mayRead(ctx, trx, r, me))) throw notFound(); throw new ProblemException(403, 'permission-denied', 'Only the writer deletes a draft'); }
      if (r.status !== 'draft' || r.number) throw new ProblemException(409, 'invalid-state', 'A numbered report is cancelled, not deleted');
      await this.documents.sync(trx, ctx, this.owner(id), 'photo', []);
      await trx.deleteFrom('site_report_quantities').where('report_id', '=', r.id).execute();
      await trx.deleteFrom('site_daily_reports').where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'site.report.deleted', objectModule: 'site', objectType: 'daily-report', objectId: id, projectId: fromBin(r.project_id), changes: { date: day(r.report_date) } });
    });
  }

  async redate(ctx: RequestContext, id: string, date: string, expectedVersion: number): Promise<{ version: number }> {
    const me = this.me(ctx);
    if (date > latestDate()) throw new ProblemException(400, 'validation', 'A report cannot be moved to a day that has not come', {}, [{ path: 'date', message: 'future' }]);
    return this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.writable(ctx, trx, id, expectedVersion, me);
      const lock = await this.lock(ctx, fromBin(r.project_id));
      if (lock && date <= lock) throw periodClosed(lock);
      /* audit SD-02: the report leaves its old day (never an approved one) and joins the new day (never an approved one) */
      await this.guardDay(trx, fromBin(r.project_id), day(r.report_date)!);
      const newDay = await this.guardDay(trx, fromBin(r.project_id), date);
      const last = await trx.selectFrom('site_daily_reports').select((eb) => eb.fn.max('seq').as('n')).where('unit_id', '=', r.unit_id).where('report_date', '=', date).executeTakeFirst();
      await trx.updateTable('site_daily_reports').set((eb) => ({ report_date: date, day_id: newDay.id, seq: Number(last?.n ?? 0) + 1, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await trx.updateTable('site_report_quantities').set({ report_date: date }).where('report_id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'site.report.redated', objectModule: 'site', objectType: 'daily-report', objectId: id, projectId: fromBin(r.project_id), changes: { from: day(r.report_date), to: date } });
      return { version: expectedVersion + 1 };
    });
  }

  async photo(ctx: RequestContext, id: string, fileId: string) {
    const me = this.me(ctx);
    const db = this.db(ctx);
    const r = await this.load(db, id);
    if (!(await this.mayRead(ctx, db, r, me))) throw notFound();
    return this.documents.read(ctx, fileId, this.owner(id));
  }

  /* the day of the project: every unit, its reporters, its reports of the day and the totals (legacy drDay, drDayHtml) */
  async day(ctx: RequestContext, projectId: string, date: string) {
    const me = this.me(ctx);
    const { scope } = await this.project(ctx, projectId);
    const view = await this.can(ctx, 'site.report.view', scope);
    const db = this.db(ctx);
    const units = await db.selectFrom('site_report_units').selectAll().where('project_id', '=', toBin(projectId)).where('active', '=', true).orderBy('unit_key').execute();
    const members = await db.selectFrom('site_unit_members').selectAll().where('project_id', '=', toBin(projectId)).execute();
    const rows = await db.selectFrom('site_daily_reports as r').innerJoin('site_report_units as u', 'u.id', 'r.unit_id').selectAll('r').select(['u.unit_key', 'u.name as unit_name', 'u.phase'])
      .where('r.project_id', '=', toBin(projectId)).where('r.report_date', '=', date).where('r.status', '!=', 'cancelled').execute();
    await this.follow(ctx, db, rows);
    const visible = view ? rows.filter((r) => r.status !== 'draft' || fromBin(r.author_user_id) === me) : rows.filter((r) => fromBin(r.author_user_id) === me);
    const sent = visible.filter((r) => r.status === 'submitted' || r.status === 'approved');
    const contents = sent.map((r) => json<DailyReportContent>(r.content));
    const weather = contents.map((c) => c.conditions.weather).find(Boolean) ?? null;
    /* S-3b: the day itself, its mode and whether this user may approve it */
    const mode = await this.dayMode(db, projectId);
    const dayRow = await db.selectFrom('site_days').selectAll().where('project_id', '=', toBin(projectId)).where('day_date', '=', date).where('shift', '=', 'day').executeTakeFirst() as Row | undefined;
    const approveRight = await this.can(ctx, 'site.report.approve', scope);
    const pending = rows.filter((r) => r.status === 'submitted').length;
    const approvedRows = rows.filter((r) => r.status === 'approved');
    const onlyMine = approvedRows.length > 0 && approvedRows.every((r) => fromBin(r.author_user_id) === me);
    const names = await this.identity.namesOf([...new Set([...members.map((m) => fromBin(m.user_id)), ...visible.map((r) => fromBin(r.author_user_id)), ...(dayRow?.approved_by ? [fromBin(dayRow.approved_by)] : [])])]);
    return {
      day: { mode, state: (dayRow?.state as string | undefined) ?? 'open', approvedBy: dayRow?.approved_by ? fromBin(dayRow.approved_by) : null, approvedAt: dayRow?.approved_at ? iso(dayRow.approved_at) : null, note: dayRow?.note ?? null, version: dayRow ? Number(dayRow.version) : 0,
        pending, approvedContributions: approvedRows.length,
        can: { approve: mode === 'day' && approveRight && (dayRow?.state ?? 'open') === 'open' && pending === 0 && approvedRows.length > 0 && !onlyMine, unapprove: mode === 'day' && dayRow?.state === 'approved' && (await this.can(ctx, 'site.settings.manage', scope)) },
        why: mode !== 'day' ? 'unit-mode' : pending > 0 ? 'pending' : approvedRows.length === 0 ? 'nothing-approved' : onlyMine ? 'only-mine' : null },
      date, units: units.map((u) => ({ ...this.unitView(u, members), reports: visible.filter((r) => fromBin(r.unit_id) === fromBin(u.id)).map((r) => this.summary(r)) })),
      totals: {
        units: units.length, approved: units.filter((u) => visible.some((r) => fromBin(r.unit_id) === fromBin(u.id) && r.status === 'approved')).length,
        waiting: units.filter((u) => visible.some((r) => fromBin(r.unit_id) === fromBin(u.id) && r.status === 'submitted')).length,
        missing: units.filter((u) => !visible.some((r) => fromBin(r.unit_id) === fromBin(u.id) && (r.status === 'submitted' || r.status === 'approved'))).length,
        people: sent.reduce((x, r) => x + Number(r.people), 0), manHours: Math.round(sent.reduce((x, r) => x + Number(r.man_hours), 0) * 100) / 100,
        stoppageHours: Math.round(sent.reduce((x, r) => x + Number(r.stoppage_hours), 0) * 100) / 100,
        equipment: contents.reduce((x, c) => x + c.equipment.reduce((y, e) => y + (e.count || 0), 0), 0),
        incidents: contents.reduce((x, c) => x + (c.conditions.incidents ?? 0), 0), nearMiss: contents.reduce((x, c) => x + (c.conditions.nearMiss ?? 0), 0), weather,
      },
      names: Object.fromEntries([...names].map(([k, v]) => [k, v.displayName ?? null])),
    };
  }
  /* the site manager approves the day (ADR-091): every contribution decided (none waiting), at least one approved, not a
     day whose approved contributions are all their own, not inside the closed period; the units that sent nothing need a
     note. Progress then comes from the day; the event site.day.approved carries it to the other modules. */
  async approveDay(ctx: RequestContext, projectId: string, date: string, b: { note?: string | null; expectedVersion: number }) {
    const me = this.me(ctx);
    const { scope } = await this.project(ctx, projectId);
    if (!(await this.can(ctx, 'site.report.approve', scope))) throw new ProblemException(403, 'permission-denied', 'Approving the site day needs the approval right');
    const db = this.db(ctx);
    if ((await this.dayMode(db, projectId)) !== 'day') throw new ProblemException(409, 'unit-mode', 'This project takes progress from each unit report; the day is not approved separately');
    const lock = await this.lock(ctx, projectId);
    if (lock && date <= lock) throw new ProblemException(409, 'period-locked', 'This day is inside the closed period');
    return db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const d = await this.ensureDay(trx, projectId, date);
      const locked = await trx.selectFrom('site_days').selectAll().where('id', '=', d.id).forUpdate().executeTakeFirst() as Row;
      if (locked.state !== 'open' || Number(locked.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile, or approved already');
      /* audit SD-01: the day's reports are locked while the day is decided */
      const rows = await trx.selectFrom('site_daily_reports').selectAll().where('project_id', '=', toBin(projectId)).where('report_date', '=', date).where('status', '!=', 'cancelled').forUpdate().execute() as Row[];
      await this.follow(ctx, trx, rows);
      if (rows.some((r) => r.status === 'submitted')) throw new ProblemException(409, 'day-pending', 'A contribution still waits for its decision');
      const approvedRows = rows.filter((r) => r.status === 'approved');
      if (!approvedRows.length) throw new ProblemException(409, 'day-empty', 'No approved contribution yet');
      if (approvedRows.every((r) => fromBin(r.author_user_id) === me)) throw new ProblemException(403, 'sod-violation', 'Someone other than the only author approves the day');
      const units = await trx.selectFrom('site_report_units').select(['id']).where('project_id', '=', toBin(projectId)).where('active', '=', true).execute() as Row[];
      const missing = units.filter((u) => !approvedRows.some((r) => fromBin(r.unit_id) === fromBin(u.id))).length;
      if (missing > 0 && !(b.note?.trim())) throw new ProblemException(400, 'validation', 'Some units sent nothing: say why in the note', {}, [{ path: 'note', message: 'required' }]);
      await trx.updateTable('site_days').set((eb) => ({ state: 'approved', approved_by: toBin(me), approved_at: instant(new Date()), note: b.note?.trim() || null, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', d.id).execute();
      if (approvedRows.length) await trx.updateTable('site_daily_reports').set({ day_id: d.id }).where('id', 'in', approvedRows.map((r) => r.id)).execute();
      await this.audit.record(trx, ctx, { action: 'site.day.approved', objectModule: 'site', objectType: 'site-day', objectId: fromBin(d.id), projectId, changes: { date, reports: approvedRows.length, missing, note: b.note ?? null } });
      for (const r of approvedRows) await this.publishProgress(ctx, trx, r, me);
      await this.outbox.publish(trx, ctx, { type: 'site.day.approved', aggregateType: 'site-day', aggregateId: fromBin(d.id), payload: { projectId, date, reports: approvedRows.map((r) => fromBin(r.id)), missing } });
      return { state: 'approved', missing };
    });
  }
  /* the settings manager reopens an approved day with a reason; progress is recomputed without it */
  async reopenDay(ctx: RequestContext, projectId: string, date: string, b: { reason: string }) {
    const me = this.me(ctx);
    const { scope } = await this.project(ctx, projectId);
    if (!(await this.can(ctx, 'site.settings.manage', scope))) throw new ProblemException(403, 'permission-denied', 'Reopening a site day needs the settings right');
    if (!b.reason?.trim() || b.reason.trim().length < 5) throw new ProblemException(400, 'validation', 'The reason', {}, [{ path: 'reason', message: 'required' }]);
    const lock = await this.lock(ctx, projectId);
    if (lock && date <= lock) throw new ProblemException(409, 'period-locked', 'This day is inside the closed period');
    const db = this.db(ctx);
    await db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const d = await trx.selectFrom('site_days').selectAll().where('project_id', '=', toBin(projectId)).where('day_date', '=', date).where('shift', '=', 'day').forUpdate().executeTakeFirst() as Row | undefined;
      if (!d || d.state !== 'approved') throw new ProblemException(409, 'invalid-state', 'This day is not approved');
      await trx.updateTable('site_days').set((eb) => ({ state: 'open', approved_by: null, approved_at: null, note: `${d.note ? `${d.note} · ` : ''}reopened: ${b.reason.trim()}`.slice(0, 2000), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', d.id).execute();
      const rows = await trx.selectFrom('site_daily_reports').selectAll().where('day_id', '=', d.id).where('status', '=', 'approved').execute() as Row[];
      const allOfDay = await trx.selectFrom('site_daily_reports').select('id').where('project_id', '=', toBin(projectId)).where('report_date', '=', date).execute() as Row[];
      for (const r of rows) await this.publishProgress(ctx, trx, r, me);
      await this.audit.record(trx, ctx, { action: 'site.day.reopened', objectModule: 'site', objectType: 'site-day', objectId: fromBin(d.id), projectId, changes: { date, reason: b.reason.trim(), reports: rows.length } });
      await this.outbox.publish(trx, ctx, { type: 'site.day.reopened', aggregateType: 'site-day', aggregateId: fromBin(d.id), payload: { projectId, date, reason: b.reason.trim(), reports: allOfDay.map((r) => fromBin(r.id)) } });
    });
  }
  /* S-3b: the site manager reminds the reporters of the units that sent nothing for the day (a notification each; the
     page sends it once per visit) */
  async remindMissing(ctx: RequestContext, projectId: string, date: string): Promise<{ units: number; people: number }> {
    const me = this.me(ctx);
    const { scope } = await this.project(ctx, projectId);
    if (!(await this.can(ctx, 'site.report.approve', scope)) && !(await this.can(ctx, 'site.settings.manage', scope))) throw new ProblemException(403, 'permission-denied', 'Reminding the reporters needs the approval or settings right');
    const db = this.db(ctx);
    const units = await db.selectFrom('site_report_units').selectAll().where('project_id', '=', toBin(projectId)).where('active', '=', true).execute() as Row[];
    const sent = await db.selectFrom('site_daily_reports').select('unit_id').where('project_id', '=', toBin(projectId)).where('report_date', '=', date).where('status', 'in', ['submitted', 'approved']).execute() as Row[];
    const missing = units.filter((u) => !sent.some((s) => fromBin(s.unit_id) === fromBin(u.id)));
    const members = missing.length ? await db.selectFrom('site_unit_members').selectAll().where('unit_id', 'in', missing.map((u) => u.id)).where('role', '=', 'reporter').execute() as Row[] : [];
    let people = 0; let reminded = 0;
    await db.transaction().execute(async (trx) => {
      for (const u of missing) {
        reminded++;
        for (const m of members.filter((x) => fromBin(x.unit_id) === fromBin(u.id))) {
          if (await this.notifications.notify(trx, { recipientUserId: fromBin(m.user_id), kind: 'site.reminder', title: `${u.unit_key} · ${date}: daily report not sent yet`, body: `${u.name}`, link: `/p/${projectId}` })) people++;
        }
      }
      await this.audit.record(trx, ctx, { action: 'site.day.reminded', objectModule: 'site', objectType: 'project', objectId: projectId, changes: { date, units: reminded, people, by: me } });
    });
    return { units: reminded, people };
  }

  /* ---------------------------------------------------------------- the site diary (S-3b) */
  static readonly DIARY_KINDS = ['instruction', 'oral-instruction', 'visitor', 'inspection', 'weather-loss', 'handover', 'event'] as const;
  private async diaryAccess(ctx: RequestContext, projectId: string) {
    const me = this.me(ctx);
    const { scope } = await this.project(ctx, projectId);
    const db = this.db(ctx);
    const write = (await this.can(ctx, 'site.report.create', scope)) || (await this.can(ctx, 'site.report.approve', scope)) || (await this.can(ctx, 'site.settings.manage', scope));
    const view = write || (await this.can(ctx, 'site.report.view', scope));
    if (!view) throw new ProblemException(403, 'permission-denied', 'Not on this project\'s site diary');
    return { me, db, write };
  }
  async diary(ctx: RequestContext, projectId: string, date: string) {
    const { me, db, write } = await this.diaryAccess(ctx, projectId);
    const d = await db.selectFrom('site_days').selectAll().where('project_id', '=', toBin(projectId)).where('day_date', '=', date).where('shift', '=', 'day').executeTakeFirst() as Row | undefined;
    const rows = d ? await db.selectFrom('site_diary_entries').selectAll().where('day_id', '=', d.id).orderBy('at').execute() as Row[] : [];
    const names = await this.identity.namesOf([...new Set(rows.map((r) => fromBin(r.author)))]);
    const open = (d?.state ?? 'open') !== 'approved';
    return { open, can: { write: write && open }, items: rows.map((r) => ({ id: fromBin(r.id), at: iso(r.at), kind: r.kind, text: r.text, party: r.party ?? null, reference: r.reference ?? null, author: names.get(fromBin(r.author))?.displayName ?? null, mine: fromBin(r.author) === me, recordedAt: iso(r.created_at) })) };
  }
  /* an entry at its time of the day; never after the day is approved, never in the future, never in the closed period */
  async addDiary(ctx: RequestContext, projectId: string, date: string, b: { at: string; kind: string; text: string; party?: string | null; reference?: string | null }) {
    const { me, db, write } = await this.diaryAccess(ctx, projectId);
    if (!write) throw new ProblemException(403, 'permission-denied', 'Writing the site diary needs a site right');
    if (!(SiteService.DIARY_KINDS as readonly string[]).includes(b.kind)) throw new ProblemException(400, 'validation', 'A kind of entry', {}, [{ path: 'kind', message: 'unknown' }]);
    if (!b.text?.trim()) throw new ProblemException(400, 'validation', 'The entry', {}, [{ path: 'text', message: 'required' }]);
    const at = new Date(b.at);
    if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 5 * 60_000) throw new ProblemException(400, 'validation', 'A time of the day, not in the future', {}, [{ path: 'at', message: 'time' }]);
    const lock = await this.lock(ctx, projectId);
    if (lock && date <= lock) throw new ProblemException(409, 'period-locked', 'This day is inside the closed period');
    const id = uuidv7();
    await db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const d = await this.ensureDay(trx, projectId, date);
      const locked = await trx.selectFrom('site_days').select('state').where('id', '=', d.id).forUpdate().executeTakeFirst() as Row;
      if (locked.state === 'approved') throw new ProblemException(409, 'day-approved', 'This site day is approved: its diary is closed');
      await trx.insertInto('site_diary_entries').values({ id: toBin(id), project_id: toBin(projectId), day_id: d.id, at: instant(at), kind: b.kind, text: b.text.trim().slice(0, 4000), party: b.party?.trim() || null, reference: b.reference?.trim() || null, author: toBin(me), created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'site.diary.added', objectModule: 'site', objectType: 'site-day', objectId: fromBin(d.id), changes: { at: b.at, kind: b.kind } });
    });
    return { id };
  }
  /* its author removes an entry while the day is open (a correction is a new entry; the removal is audited) */
  async removeDiary(ctx: RequestContext, projectId: string, entryId: string) {
    const { me, db } = await this.diaryAccess(ctx, projectId);
    await db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const e = await trx.selectFrom('site_diary_entries').selectAll().where('id', '=', toBin(entryId)).where('project_id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
      if (!e) throw notFound();
      if (fromBin(e.author) !== me) throw new ProblemException(403, 'permission-denied', 'Only its author removes an entry');
      const d = await trx.selectFrom('site_days').select('state').where('id', '=', e.day_id).forUpdate().executeTakeFirst() as Row;
      if (d.state === 'approved') throw new ProblemException(409, 'day-approved', 'This site day is approved: its diary is closed');
      await trx.deleteFrom('site_diary_entries').where('id', '=', e.id).execute();
      await this.audit.record(trx, ctx, { action: 'site.diary.removed', objectModule: 'site', objectType: 'site-day', objectId: fromBin(e.day_id), changes: { at: iso(e.at), kind: e.kind, text: e.text } });
    });
  }

  /* the project's mode (ADR-091), by whoever keeps the site settings */
  async setDayMode(ctx: RequestContext, projectId: string, mode: 'unit' | 'day') {
    const me = this.me(ctx);
    const { scope } = await this.project(ctx, projectId);
    if (!(await this.can(ctx, 'site.settings.manage', scope))) throw new ProblemException(403, 'permission-denied', 'Changing the site mode needs the settings right');
    const db = this.db(ctx);
    /* audit SD-03: a project that already has approved reports would lose its past progress (it now counts only approved
       days); it changes to day mode once those reports are carried into approved days (a later step), not before */
    if (mode === 'day' && (await this.dayMode(db, projectId)) === 'unit') {
      const any = await db.selectFrom('site_daily_reports').select('id').where('project_id', '=', toBin(projectId)).where('status', '=', 'approved').executeTakeFirst();
      if (any) throw new ProblemException(409, 'mode-has-history', 'This project already has approved reports: its past progress would be lost; it stays in unit mode');
    }
    await this.audit.record(db, ctx, { action: 'site.day-mode.changed', objectModule: 'site', objectType: 'project', objectId: projectId, projectId, changes: { mode } });
    const cur = await db.selectFrom('site_project_settings').select('id').where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (cur) await db.updateTable('site_project_settings').set((eb) => ({ day_mode: mode, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
    else await db.insertInto('site_project_settings').values({ id: toBin(uuidv7()), project_id: toBin(projectId), day_mode: mode, created_by: toBin(me), updated_by: toBin(me) }).execute();
  }

}
