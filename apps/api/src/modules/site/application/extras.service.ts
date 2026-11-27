/* Site S-2 (docs/modules/site.md 6; LEGACY_SITE_INVENTORY 5, 7 and 8): the materials of the project and their balance
   (legacy drBal), addenda to sent reports (12-script: text and up to 4 photos, never changing the report or its
   approval), the stoppage log (stp.js: numbered, resolved, confirmed; the confirmed ones that are not the contractor's
   are the evidence of delay), the client's certificate of each report with our decision on each change and the
   follow-up of disagreements (13-script, 14-script; an accepted or agreed figure replaces ours in progress and
   consumption, ours is never overwritten), and the site dashboard (dashSite, drHseData). */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { materialBalance, safetyRates, stoppageDays, type DailyReportContent } from '@pax/domain';
import type { CertificateBody, CreateStoppageBody, FollowBody, MaterialsBody, RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { DocumentsService } from '../../documents/public-api';
import { IdentityService } from '../../identity/public-api';
import { NumberingService } from '../../numbering/public-api';
import { SiteService } from './site.service';

type Row = Record<string, any>;
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const today = () => new Date().toISOString().slice(0, 10);

interface Change { id: string; lineId?: string | null; subject: string; ours?: number | null; theirs?: number | null; decision: 'pending' | 'accepted' | 'rejected' | 'agreed'; agreed?: number | null; note?: string | null;
  follow?: 'pending' | 'disputed' | 'following' | 'resolved' | 'claim' | 'closed'; owner?: string | null; nextAction?: string | null; log?: { at: string; by: string; note: string; follow: string }[] }

@Injectable()
export class SiteExtrasService {
  constructor(
    @Inject(SiteService) private readonly site: SiteService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async names(ids: string[]) { const n = await this.identity.namesOf([...new Set(ids.filter(Boolean))]); return Object.fromEntries([...n].map(([k, v]) => [k, v.displayName ?? null])); }

  /* ---------- materials and their balance ---------- */

  async saveMaterials(ctx: RequestContext, projectId: string, b: MaterialsBody): Promise<void> {
    const a = await this.site.projectAccess(ctx, projectId);
    if (!a.manage) throw denied('The site manager keeps the list of materials');
    const codes = new Set<string>();
    for (const m of b.materials) { const c = m.code.toLowerCase(); if (codes.has(c)) throw new ProblemException(422, 'duplicate-code', `The code ${m.code} is used twice`, {}, [{ path: 'materials', message: m.code }]); codes.add(c); }
    await a.db.transaction().execute(async (trx) => {
      const keep = b.materials.map((m) => toBin(m.id));
      let del = trx.deleteFrom('site_materials').where('project_id', '=', toBin(projectId));
      if (keep.length) del = del.where('id', 'not in', keep);
      await del.execute();
      for (const m of b.materials) {
        const v = { project_id: toBin(projectId), code: m.code, name: m.name, measure_unit: m.unit, required: m.required, group_name: m.group ?? null, updated_by: toBin(a.me), updated_at: instant(new Date()) };
        const u = await trx.updateTable('site_materials').set(v).where('id', '=', toBin(m.id)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
        if (Number(u.numUpdatedRows) === 0) await trx.insertInto('site_materials').values({ id: toBin(m.id), ...v, created_by: toBin(a.me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'site.materials.saved', objectModule: 'site', objectType: 'materials', objectId: projectId, projectId, changes: { count: b.materials.length } });
    });
  }

  async balance(ctx: RequestContext, projectId: string) {
    const a = await this.site.projectAccess(ctx, projectId);
    if (!a.view && !a.approve) throw denied('Reading the balance needs the right to see the project\'s reports');
    const mats = await a.db.selectFrom('site_materials').selectAll().where('project_id', '=', toBin(projectId)).orderBy('code').execute();
    const items = await this.site.items(a.db, projectId);
    const approved = await a.db.selectFrom('site_daily_reports').select(['id', 'report_date', 'content']).where('project_id', '=', toBin(projectId)).where('status', '=', 'approved').execute();
    const overrides = await this.site.overrides(a.db, projectId);
    const materials = mats.map((m) => ({ id: fromBin(m.id), code: m.code, name: m.name, unit: m.measure_unit, required: m.required === null ? null : Number(m.required), group: m.group_name ?? null }));
    const rows = materialBalance(materials, items.map((i) => ({ workItemId: i.id, materials: i.materials })),
      approved.map((r) => ({ date: day(r.report_date)!, content: json<DailyReportContent>(r.content), overrides: overrides.get(fromBin(r.id)) })));
    return { materials, rows };
  }

  /* ---------- addenda ---------- */

  async addenda(ctx: RequestContext, reportId: string) {
    const a = await this.site.access(ctx, reportId);
    const rows = await a.db.selectFrom('site_report_addenda').selectAll().where('report_id', '=', a.r.id).orderBy('created_at').execute();
    const out = [];
    for (const x of rows) out.push({ id: fromBin(x.id), note: x.note, author: fromBin(x.author_user_id), at: iso(x.created_at), photos: await this.documents.list(a.db, { module: 'site', type: 'addendum', id: fromBin(x.id) }, 'photo') });
    const cert = await a.db.selectFrom('site_certificates').selectAll().where('report_id', '=', a.r.id).executeTakeFirst();
    const scans = cert ? await this.documents.list(a.db, { module: 'site', type: 'certificate', id: reportId }, 'signed_copy') : [];
    return {
      addenda: out, canAdd: ['submitted', 'approved'].includes(a.r.status) && (a.own || a.approver || a.manage) && rows.length < 20,
      certificate: cert ? { status: cert.status, sentOn: day(cert.sent_on), answeredOn: day(cert.answered_on), ref: cert.ref ?? null, note: cert.note ?? null, changes: json<Change[]>(cert.changes), scans, version: Number(cert.version) } : null,
      canCertify: ['submitted', 'approved'].includes(a.r.status) && (a.approver || a.manage),
      names: await this.names(out.map((x) => x.author)),
    };
  }

  async addAddendum(ctx: RequestContext, reportId: string, b: { note: string; photos: string[] }): Promise<{ id: string }> {
    const a = await this.site.access(ctx, reportId);
    if (!(a.own || a.approver || a.manage)) throw denied('The writer, an approver of the unit or the site manager adds to a report');
    if (!['submitted', 'approved'].includes(a.r.status)) throw new ProblemException(409, 'invalid-state', 'An addendum goes on a sent or approved report; change a draft directly');
    return a.db.transaction().execute(async (trx) => {
      const n = await trx.selectFrom('site_report_addenda').select((eb) => eb.fn.countAll<string>().as('n')).where('report_id', '=', a.r.id).executeTakeFirst();
      if (Number(n?.n ?? 0) >= 20) throw new ProblemException(409, 'limit', 'A report has at most 20 addenda');
      const id = uuidv7();
      await trx.insertInto('site_report_addenda').values({ id: toBin(id), report_id: a.r.id, project_id: a.r.project_id, author_user_id: toBin(a.me), note: b.note, created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.documents.sync(trx, ctx, { module: 'site', type: 'addendum', id }, 'photo', b.photos);
      await this.audit.record(trx, ctx, { action: 'site.report.addendum', objectModule: 'site', objectType: 'daily-report', objectId: reportId, projectId: fromBin(a.r.project_id), changes: { addendum: id, photos: b.photos.length } });
      return { id };
    });
  }

  async addendumPhoto(ctx: RequestContext, reportId: string, addendumId: string, fileId: string) {
    const a = await this.site.access(ctx, reportId);
    const x = await a.db.selectFrom('site_report_addenda').select('id').where('id', '=', toBin(addendumId)).where('report_id', '=', a.r.id).executeTakeFirst();
    if (!x) throw notFound();
    return this.documents.read(ctx, fileId, { module: 'site', type: 'addendum', id: addendumId });
  }

  /* ---------- the client's certificate and the discrepancy register ---------- */

  async certify(ctx: RequestContext, reportId: string, b: CertificateBody): Promise<void> {
    const a = await this.site.access(ctx, reportId);
    if (!(a.approver || a.manage)) throw denied('An approver of the unit or the site manager records the client\'s certificate');
    if (!['submitted', 'approved'].includes(a.r.status)) throw new ProblemException(409, 'invalid-state', 'Only a sent or approved report goes to the client');
    const content = json<DailyReportContent>(a.r.content);
    for (const c of b.changes) if (c.lineId && !content.work.some((w) => w.id === c.lineId)) throw new ProblemException(400, 'validation', 'A change names a line that is not in the report', {}, [{ path: 'changes', message: c.lineId }]);
    for (const c of b.changes) if (c.decision === 'agreed' && typeof c.agreed !== 'number') throw new ProblemException(400, 'validation', 'An agreed change needs the agreed figure', {}, [{ path: 'changes', message: c.id }]);
    await a.db.transaction().execute(async (trx) => {
      const old = await trx.selectFrom('site_certificates').selectAll().where('report_id', '=', a.r.id).forUpdate().executeTakeFirst();
      const prev = old ? json<Change[]>(old.changes) : [];
      /* our decision is ours to change; the follow-up of each change is kept */
      const changes: Change[] = b.changes.map((c) => { const p = prev.find((x) => x.id === c.id); return { ...c, follow: p?.follow ?? (c.decision === 'accepted' ? 'closed' : 'pending'), owner: p?.owner ?? null, nextAction: p?.nextAction ?? null, log: p?.log ?? [] }; });
      const v = { status: b.status, sent_on: b.sentOn ?? null, answered_on: b.answeredOn ?? null, ref: b.ref ?? null, note: b.note ?? null, changes: JSON.stringify(changes), updated_by: toBin(a.me), updated_at: instant(new Date()) };
      if (old) await trx.updateTable('site_certificates').set((eb) => ({ ...v, version: eb('version', '+', 1) })).where('id', '=', old.id).execute();
      else await trx.insertInto('site_certificates').values({ id: toBin(uuidv7()), report_id: a.r.id, project_id: a.r.project_id, ...v, created_by: toBin(a.me) }).execute();
      await this.documents.sync(trx, ctx, { module: 'site', type: 'certificate', id: reportId }, 'signed_copy', b.scans);
      await this.audit.record(trx, ctx, { action: 'site.report.certified', objectModule: 'site', objectType: 'daily-report', objectId: reportId, projectId: fromBin(a.r.project_id), changes: { status: b.status, changes: changes.length } });
      await this.site.republish(ctx, trx, a.r, a.me);
    });
  }

  async certificateScan(ctx: RequestContext, reportId: string, fileId: string) {
    await this.site.access(ctx, reportId);
    return this.documents.read(ctx, fileId, { module: 'site', type: 'certificate', id: reportId });
  }

  /* every change the client made that we did not simply accept, across the project's reports */
  async discrepancies(ctx: RequestContext, projectId: string) {
    const a = await this.site.projectAccess(ctx, projectId);
    if (!a.view && !a.approve) throw denied('Reading the discrepancies needs the right to see the project\'s reports');
    const rows = await a.db.selectFrom('site_certificates as c').innerJoin('site_daily_reports as r', 'r.id', 'c.report_id').innerJoin('site_report_units as u', 'u.id', 'r.unit_id')
      .select(['c.report_id', 'c.status', 'c.changes', 'c.ref', 'r.number', 'r.report_date', 'u.name as unit_name']).where('c.project_id', '=', toBin(projectId)).orderBy('r.report_date', 'desc').execute();
    const items = rows.flatMap((r) => json<Change[]>(r.changes).filter((c) => c.decision !== 'accepted').map((c) => ({
      reportId: fromBin(r.report_id), number: r.number ?? null, date: day(r.report_date), unit: r.unit_name, certificate: r.status, ref: r.ref ?? null,
      id: c.id, subject: c.subject, ours: c.ours ?? null, theirs: c.theirs ?? null, decision: c.decision, agreed: c.agreed ?? null, note: c.note ?? null,
      follow: c.follow ?? 'pending', owner: c.owner ?? null, nextAction: c.nextAction ?? null, log: c.log ?? [], overdue: !!c.nextAction && c.nextAction < today() && !['resolved', 'closed'].includes(c.follow ?? ''),
    })));
    return { items, canFollow: a.manage, names: await this.names(items.flatMap((i) => i.log.map((l) => l.by))) };
  }

  async follow(ctx: RequestContext, reportId: string, changeId: string, b: FollowBody): Promise<void> {
    const a = await this.site.access(ctx, reportId);
    if (!a.manage) throw denied('The site manager follows up the discrepancies');
    await a.db.transaction().execute(async (trx) => {
      const c = await trx.selectFrom('site_certificates').selectAll().where('report_id', '=', a.r.id).forUpdate().executeTakeFirst();
      if (!c) throw notFound();
      const changes = json<Change[]>(c.changes);
      const ch = changes.find((x) => x.id === changeId);
      if (!ch) throw notFound();
      ch.follow = b.follow; ch.owner = b.owner ?? ch.owner ?? null; ch.nextAction = b.nextAction === undefined ? ch.nextAction ?? null : b.nextAction;
      ch.log = [...(ch.log ?? []), { at: new Date().toISOString(), by: a.me, note: b.logNote ?? '', follow: b.follow }].slice(-100);
      await trx.updateTable('site_certificates').set((eb) => ({ changes: JSON.stringify(changes), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', c.id).execute();
      await this.audit.record(trx, ctx, { action: 'site.discrepancy.followed', objectModule: 'site', objectType: 'daily-report', objectId: reportId, projectId: fromBin(a.r.project_id), changes: { change: changeId, follow: b.follow } });
    });
  }

  /* ---------- the stoppage log ---------- */

  private stoppageView(s: Row) {
    return {
      id: fromBin(s.id), number: s.number, cause: s.cause, title: s.title, description: s.description ?? null, responsible: s.responsible ?? null,
      activityIds: s.activity_ids ? json<string[]>(s.activity_ids) : [], startedOn: day(s.started_on)!, endedOn: day(s.ended_on), status: s.status,
      days: s.status === 'void' ? 0 : stoppageDays(day(s.started_on)!, day(s.ended_on), today()), resolveNote: s.resolve_note ?? null,
      confirmedBy: s.confirmed_by ? fromBin(s.confirmed_by) : null, confirmedAt: iso(s.confirmed_at), voidReason: s.void_reason ?? null, createdBy: s.created_by ? fromBin(s.created_by) : null,
    };
  }

  async stoppages(ctx: RequestContext, projectId: string) {
    const a = await this.site.projectAccess(ctx, projectId);
    if (!a.view && !a.create && !a.approve) throw denied('Not on this project\'s site');
    const rows = await a.db.selectFrom('site_stoppages').selectAll().where('project_id', '=', toBin(projectId)).orderBy('started_on', 'desc').execute();
    const items = rows.map((s) => this.stoppageView(s));
    const evidence = items.filter((s) => s.status === 'confirmed' && s.cause !== 'contractor');
    return { items, can: { create: a.create || a.manage, confirm: a.manage || a.approve, void: a.manage },
      evidence: { count: evidence.length, days: evidence.reduce((x, s) => x + s.days, 0) }, names: await this.names(items.flatMap((s) => [s.createdBy ?? '', s.confirmedBy ?? ''])) };
  }

  async createStoppage(ctx: RequestContext, projectId: string, b: CreateStoppageBody): Promise<{ id: string; number: string }> {
    const a = await this.site.projectAccess(ctx, projectId);
    if (!a.create && !a.manage) throw denied('Recording a stoppage needs the right to write daily reports');
    if (b.startedOn > today()) throw new ProblemException(400, 'validation', 'A stoppage starts today or before', {}, [{ path: 'startedOn', message: 'future' }]);
    return a.db.transaction().execute(async (trx) => {
      const id = uuidv7();
      const number = await this.numbering.next(trx, {
        documentType: 'site.stoppage', scope: { ...a.scope, operationalUnitId: null }, date: b.startedOn, vars: { PRJ: a.p.code }, owner: { module: 'site', type: 'stoppage', id },
        fallback: { scope: { type: 'project', id: a.scope.projectId }, pattern: '{PRJ}-STP-{SEQ:3}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
      });
      await trx.insertInto('site_stoppages').values({
        id: toBin(id), project_id: toBin(projectId), legal_entity_id: a.scope.legalEntityId && toBin(a.scope.legalEntityId), org_unit_id: a.scope.orgUnitId && toBin(a.scope.orgUnitId),
        number, cause: b.cause, title: b.title, description: b.description ?? null, responsible: b.responsible ?? null, activity_ids: b.activityIds?.length ? JSON.stringify(b.activityIds) : null,
        started_on: b.startedOn, status: 'open', created_by: toBin(a.me), updated_by: toBin(a.me),
      }).execute();
      await this.audit.record(trx, ctx, { action: 'site.stoppage.recorded', objectModule: 'site', objectType: 'stoppage', objectId: id, projectId, changes: { number, cause: b.cause, startedOn: b.startedOn } });
      return { id, number };
    });
  }

  private async stoppageRow(ctx: RequestContext, projectId: string, id: string) {
    const a = await this.site.projectAccess(ctx, projectId);
    const s = await a.db.selectFrom('site_stoppages').selectAll().where('id', '=', toBin(id)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!s) throw notFound();
    return { a, s };
  }

  async resolveStoppage(ctx: RequestContext, projectId: string, id: string, endedOn: string, note: string | null): Promise<void> {
    const { a, s } = await this.stoppageRow(ctx, projectId, id);
    if (!a.create && !a.manage) throw denied('Not allowed');
    if (s.status !== 'open') throw new ProblemException(409, 'invalid-state', 'Only an open stoppage is resolved');
    if (endedOn < day(s.started_on)! || endedOn > today()) throw new ProblemException(400, 'validation', 'The end is between the start and today', {}, [{ path: 'endedOn', message: 'order' }]);
    await a.db.updateTable('site_stoppages').set((eb) => ({ status: 'resolved', ended_on: endedOn, resolve_note: note, updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', s.id).execute();
    await this.audit.record(a.db, ctx, { action: 'site.stoppage.resolved', objectModule: 'site', objectType: 'stoppage', objectId: id, projectId, changes: { endedOn } });
  }

  /* the site supervisor or the project manager confirms a resolved stoppage: it becomes evidence (never by its writer) */
  async confirmStoppage(ctx: RequestContext, projectId: string, id: string): Promise<void> {
    const { a, s } = await this.stoppageRow(ctx, projectId, id);
    if (!a.manage && !a.approve) throw denied('A supervisor or the site manager confirms a stoppage');
    if (s.created_by && fromBin(s.created_by) === a.me) throw denied('Nobody confirms his own record');
    if (s.status !== 'resolved') throw new ProblemException(409, 'invalid-state', 'Resolve the stoppage first');
    await a.db.updateTable('site_stoppages').set((eb) => ({ status: 'confirmed', confirmed_by: toBin(a.me), confirmed_at: instant(new Date()), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', s.id).execute();
    await this.audit.record(a.db, ctx, { action: 'site.stoppage.confirmed', objectModule: 'site', objectType: 'stoppage', objectId: id, projectId, changes: {} });
  }

  async voidStoppage(ctx: RequestContext, projectId: string, id: string, reason: string): Promise<void> {
    const { a, s } = await this.stoppageRow(ctx, projectId, id);
    if (!a.manage) throw denied('The site manager voids a stoppage');
    if (s.status === 'void') throw new ProblemException(409, 'invalid-state', 'Already void');
    await a.db.updateTable('site_stoppages').set((eb) => ({ status: 'void', void_reason: reason, updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', s.id).execute();
    await this.numbering.void(a.db, 'site', id);
    await this.audit.record(a.db, ctx, { action: 'site.stoppage.voided', objectModule: 'site', objectType: 'stoppage', objectId: id, projectId, changes: { reason } });
  }

  /* ---------- the site dashboard ---------- */

  async dashboard(ctx: RequestContext, projectId: string, days: number) {
    const a = await this.site.projectAccess(ctx, projectId);
    if (!a.view && !a.approve) throw denied('Reading the dashboard needs the right to see the project\'s reports');
    const to = today(); const from = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const rows = await a.db.selectFrom('site_daily_reports').select(['report_date', 'status', 'people', 'man_hours', 'stoppage_hours', 'content'])
      .where('project_id', '=', toBin(projectId)).where('status', 'in', ['submitted', 'approved']).execute();
    const series = new Map<string, { date: string; reports: number; people: number; manHours: number; equipment: number; stoppageHours: number }>();
    for (let i = 0; i < days; i++) { const d = new Date(Date.parse(`${from}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10); series.set(d, { date: d, reports: 0, people: 0, manHours: 0, equipment: 0, stoppageHours: 0 }); }
    let manHours = 0, lti = 0, incidents = 0, nearMiss = 0; let lastLti = null as string | null; let first = null as string | null;
    for (const r of rows) {
      const d = day(r.report_date)!; const c = json<DailyReportContent>(r.content);
      const s = series.get(d);
      if (s) { s.reports++; s.people += Number(r.people); s.manHours += Number(r.man_hours); s.stoppageHours += Number(r.stoppage_hours); s.equipment += c.equipment.reduce((x, e) => x + (e.count || 0), 0); }
      if (r.status !== 'approved') continue;
      manHours += Number(r.man_hours); first = !first || d < first ? d : first;
      const l = c.conditions.lti ?? 0; lti += l; incidents += c.conditions.incidents ?? 0; nearMiss += c.conditions.nearMiss ?? 0;
      if (l > 0 && (!lastLti || d > lastLti)) lastLti = d;
    }
    const since = lastLti ?? first;
    return {
      from, to, series: [...series.values()].map((x) => ({ ...x, manHours: Math.round(x.manHours * 10) / 10, stoppageHours: Math.round(x.stoppageHours * 10) / 10 })),
      safety: { manHours: Math.round(manHours), lti, incidents, nearMiss, ...safetyRates(manHours, lti, incidents), daysWithoutLti: since ? Math.max(0, Math.round((Date.parse(to) - Date.parse(since)) / 86_400_000)) : null, lastLti },
    };
  }
}
