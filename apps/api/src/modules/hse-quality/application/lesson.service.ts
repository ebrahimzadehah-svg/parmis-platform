/* Lessons learned and safety alerts with acknowledgment (ADR-047 phase 5b; docs/architecture/LESSONS_LEARNED_AND_SAFETY_ALERTS.md).
   Written from an incident or on their own, at a place (a project or a site) or for the company. A draft is submitted
   for review and published by a manager of the safety records there (in the profiles that require it, someone other
   than its author), who confirms that nobody can be recognised from it. Publishing numbers it, keeps the list of the
   people it went to (the company, or everyone working at the chosen places) and tells them; when it asks for it each
   person confirms reading it by a date and is reminded (Cron, hourly, after 07:00 in the company's day). A published
   lesson is not edited: it is withdrawn with its reason. Rules: @pax/domain hse-lessons.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { ackFollowUp, ackSummary, addDays, checkLessonStep, defaultAckDays, lessonTarget, localParts, normaliseTags, personalDataHints, type LessonKind, type LessonState, type LessonUrgency } from '@pax/domain';
import { systemContext, type LessonBody, type LessonStepBody, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CalendarService, CompanyService } from '../../company-core/public-api';
import { NotificationService } from '../../notification/public-api';
import { NumberingService } from '../../numbering/public-api';
import { HseService, type Where } from './hse.service';

type Row = Record<string, any>;
type Place = { projectId?: string | null; unitId?: string | null };
type Rights = { manage: boolean; view: boolean; create: boolean; me: string };
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const P = { create: 'hse-quality.report.create', view: 'hse-quality.record.view', manage: 'hse-quality.record.manage' } as const;
const MAX_RECIPIENTS = 5000;

@Injectable()
export class LessonService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(HseService) private readonly hse: HseService,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(CalendarService) private readonly calendars: CalendarService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw denied('Lessons are written by people'); return ctx.actor.userId; }
  private originOf(r: Row): Where | null {
    if (r.project_id) return { projectId: fromBin(r.project_id) };
    if (r.operational_unit_id) return { unitId: fromBin(r.operational_unit_id) };
    return null;
  }
  /* the reader's rights where the lesson comes from: its place, else the company */
  private async rightsAt(ctx: RequestContext, w: Where | null, cache?: Map<string, Rights | null>): Promise<Rights | null> {
    const key = w ? `${w.projectId ?? ''}:${w.unitId ?? ''}` : 'company';
    if (cache?.has(key)) return cache.get(key)!;
    let out: Rights | null;
    if (w) {
      const a = await this.hse.accessAt(ctx, w).catch(() => null);
      out = a ? { manage: a.manage, view: a.view, create: a.create, me: a.me } : null;
    } else {
      const me = this.me(ctx);
      const ok = async (p: string) => (await this.authz.check(ctx, p, COMPANY)).allowed;
      const manage = await ok(P.manage);
      const view = manage || (await ok(P.view));
      const create = manage || (await ok(P.create));
      out = manage || view || create ? { manage, view, create, me } : { manage: false, view: false, create: false, me };
    }
    cache?.set(key, out);
    return out;
  }
  private async independent(db: Kysely<any>, w: Where | null): Promise<boolean> {
    const c = await this.hse.controls(db, w ?? { projectId: null, unitId: null });
    return c.map['hse.independent-verification'] ?? c.profile !== 'essentials';
  }

  private view(r: Row) {
    return {
      id: fromBin(r.id), reference: r.reference ?? null, kind: r.kind as LessonKind, urgency: r.urgency as LessonUrgency, state: r.state as LessonState, title: r.title as string,
      whatHappened: r.what_happened ?? null, why: r.why ?? null, learnings: json<string[]>(r.learnings, []), recommendations: json<string[]>(r.recommendations, []), tags: json<string[]>(r.tags, []),
      origin: this.originOf(r), sourceIncidentId: r.source_incident_id ? fromBin(r.source_incident_id) : null,
      audience: json<{ scope: 'company' | 'places'; places: Place[] }>(r.audience, { scope: 'company', places: [] }),
      requiresAck: Boolean(r.requires_ack), ackDays: r.ack_days === null ? null : Number(r.ack_days), ackDue: day(r.ack_due),
      author: fromBin(r.created_by), publishedBy: r.published_by ? fromBin(r.published_by) : null, publishedAt: iso(r.published_at),
      withdrawnBy: r.withdrawn_by ? fromBin(r.withdrawn_by) : null, withdrawnAt: iso(r.withdrawn_at), withdrawReason: r.withdraw_reason ?? null,
      history: json<{ at: string; by: string; step: string; note: string | null }[]>(r.history, []), version: Number(r.version), createdAt: iso(r.created_at),
    };
  }

  /* who may read it: its author and the managers there while it is prepared; once published, the people it went to,
     those who see the safety records there, and everyone when it went to the whole company */
  private readable(r: Row, rights: Rights | null, recipient: boolean): boolean {
    const author = rights ? fromBin(r.created_by) === rights.me : false;
    if (r.state === 'draft' || r.state === 'review') return author || !!rights?.manage;
    if (recipient || author || rights?.view || rights?.manage) return true;
    return json<{ scope: string }>(r.audience, { scope: 'places' }).scope === 'company';
  }

  async list(ctx: RequestContext, q: { state?: string; kind?: string; q?: string; tag?: string; incident?: string }) {
    const me = this.me(ctx);
    const db = this.database.tenant(ctx);
    let sel = db.selectFrom('hse_lessons').selectAll().orderBy('updated_at', 'desc').limit(500);
    if (q.kind) sel = sel.where('kind', '=', q.kind);
    if (q.state && q.state !== 'all') sel = sel.where('state', '=', q.state);
    if (q.incident) sel = sel.where('source_incident_id', '=', toBin(q.incident));
    const rows = await sel.execute();
    const mine = new Map((await db.selectFrom('hse_lesson_recipients').select(['lesson_id', 'acknowledged_at']).where('user_id', '=', toBin(me)).execute()).map((x) => [fromBin(x.lesson_id), x.acknowledged_at ? iso(x.acknowledged_at) : null]));
    const cache = new Map<string, Rights | null>();
    const out: (ReturnType<LessonService['view']> & { mine: { sent: boolean; acknowledgedAt: string | null } })[] = [];
    const needle = q.q?.trim().toLowerCase();
    const tag = q.tag ? normaliseTags([q.tag])[0] : null;
    for (const r of rows) {
      const rights = await this.rightsAt(ctx, this.originOf(r), cache);
      const id = fromBin(r.id);
      if (!this.readable(r, rights, mine.has(id))) continue;
      const v = this.view(r);
      if (needle && ![v.title, v.whatHappened, v.why, ...v.learnings, v.reference].some((t) => t?.toLowerCase().includes(needle))) continue;
      if (tag && !normaliseTags(v.tags).includes(tag)) continue;
      out.push({ ...v, history: [], mine: { sent: mine.has(id), acknowledgedAt: mine.get(id) ?? null } });
    }
    const company = await this.rightsAt(ctx, null, cache);
    return { items: out, can: { create: !!company?.create || !!company?.manage || (await this.anyCreate(ctx)) }, names: await this.hse.names(out.map((x) => x.author)) };
  }
  /* writing a lesson needs the right to report somewhere: the screen then offers the reader's places */
  private async anyCreate(ctx: RequestContext): Promise<boolean> {
    for (const p of (await this.hse.projectsOf(ctx)).slice(0, 50)) if ((await this.rightsAt(ctx, { projectId: p.id }))?.create) return true;
    return false;
  }

  /* the lessons still to be read by the reader (My tasks) */
  async pending(ctx: RequestContext) {
    const me = this.me(ctx);
    const db = this.database.tenant(ctx);
    const rows = await db.selectFrom('hse_lesson_recipients as r').innerJoin('hse_lessons as l', (j) => j.onRef('l.tenant_id', '=', 'r.tenant_id').onRef('l.id', '=', 'r.lesson_id'))
      .select(['l.id', 'l.reference', 'l.kind', 'l.urgency', 'l.title', 'l.ack_due', 'l.published_at'])
      .where('r.user_id', '=', toBin(me)).where('r.acknowledged_at', 'is', null).where('l.state', '=', 'published').where('l.requires_ack', '=', true).orderBy('l.ack_due').limit(100).execute();
    return { items: rows.map((r) => ({ id: fromBin(r.id), reference: r.reference, kind: r.kind as LessonKind, urgency: r.urgency as LessonUrgency, title: r.title as string, ackDue: day(r.ack_due), publishedAt: iso(r.published_at) })) };
  }

  private async row(ctx: RequestContext, id: string) {
    const db = this.database.tenant(ctx);
    const r = await db.selectFrom('hse_lessons').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const rights = await this.rightsAt(ctx, this.originOf(r));
    const me = this.me(ctx);
    const rec = await db.selectFrom('hse_lesson_recipients').selectAll().where('lesson_id', '=', r.id).where('user_id', '=', toBin(me)).executeTakeFirst();
    if (!this.readable(r, rights, !!rec)) throw notFound();
    return { r, db, rights: rights ?? { manage: false, view: false, create: false, me }, me, rec };
  }

  async get(ctx: RequestContext, id: string) {
    const { r, db, rights, me, rec } = await this.row(ctx, id);
    const v = this.view(r);
    const author = v.author === me;
    const independent = await this.independent(db, v.origin);
    const facts = { state: v.state, author, manage: rights.manage, hasAudience: v.audience.scope === 'company' || v.audience.places.length > 0, anonymised: true, independent };
    const steps = (['submit', 'return', 'publish', 'withdraw'] as const).filter((s) => { const i = checkLessonStep(s, facts); return i === null || i === 'self-approval'; });
    let ack: ReturnType<typeof ackSummary> | null = null;
    let recipients: { userId: string; acknowledgedAt: string | null; note: string | null }[] = [];
    if ((v.state === 'published' || v.state === 'withdrawn') && (rights.manage || rights.view || author)) {
      const rows = await db.selectFrom('hse_lesson_recipients').select(['user_id', 'acknowledged_at', 'ack_note']).where('lesson_id', '=', r.id).execute();
      recipients = rows.map((x) => ({ userId: fromBin(x.user_id), acknowledgedAt: iso(x.acknowledged_at), note: x.ack_note ?? null }));
      const today = localParts(Date.now(), (await this.calendars.company(db)).timeZone).date;
      ack = ackSummary(recipients.map((x) => x.userId), recipients.filter((x) => x.acknowledgedAt).map((x) => ({ userId: x.userId, at: x.acknowledgedAt! })), v.ackDue, today);
    }
    const incident = v.sourceIncidentId ? await db.selectFrom('hse_incidents').select(['number', 'title']).where('id', '=', toBin(v.sourceIncidentId)).executeTakeFirst() : null;
    const places = await this.placeNames(db, [...(v.origin ? [v.origin] : []), ...v.audience.places]);
    return {
      ...v, ack, recipients: rights.manage || author ? recipients : [], incident: incident ? { number: incident.number as string, title: incident.title as string } : null, places,
      hints: v.state === 'draft' || v.state === 'review' ? personalDataHints(v.title, v.whatHappened, v.why, ...v.learnings, ...v.recommendations) : [],
      mine: { sent: !!rec, acknowledgedAt: rec ? iso(rec.acknowledged_at) : null, note: rec?.ack_note ?? null },
      can: { edit: (v.state === 'draft' || v.state === 'review') && (author || rights.manage), steps, selfApproval: independent && author, acknowledge: !!rec && !rec.acknowledged_at && v.state === 'published', remind: rights.manage && v.state === 'published' && v.requiresAck },
      names: await this.hse.names([v.author, v.publishedBy ?? '', v.withdrawnBy ?? '', ...recipients.map((x) => x.userId), ...v.history.map((h) => h.by)]),
    };
  }
  private async placeNames(db: Kysely<any>, places: Place[]) {
    const out: Record<string, string> = {};
    const pids = places.filter((p) => p.projectId).map((p) => toBin(p.projectId!));
    const uids = places.filter((p) => p.unitId).map((p) => toBin(p.unitId!));
    if (pids.length) for (const x of await db.selectFrom('core_projects').select(['id', 'code', 'name']).where('id', 'in', pids).execute()) out[fromBin(x.id)] = `${x.code} ${x.name}`;
    if (uids.length) for (const x of await db.selectFrom('core_operational_units').select(['id', 'code', 'name']).where('id', 'in', uids).execute()) out[fromBin(x.id)] = `${x.code} ${x.name}`;
    return out;
  }

  private values(b: LessonBody) {
    return {
      kind: b.kind, urgency: b.urgency, title: b.title, what_happened: b.whatHappened ?? null, why: b.why ?? null,
      learnings: JSON.stringify(b.learnings), recommendations: JSON.stringify(b.recommendations), tags: JSON.stringify(normaliseTags(b.tags)),
      audience: JSON.stringify({ scope: b.audience.scope, places: b.audience.scope === 'company' ? [] : b.audience.places }),
      requires_ack: b.requiresAck, ack_days: b.requiresAck ? b.ackDays ?? defaultAckDays(b.kind, b.urgency) : null,
    };
  }

  async create(ctx: RequestContext, b: LessonBody): Promise<{ id: string }> {
    const me = this.me(ctx);
    const w: Where | null = b.origin ? (b.origin.projectId ? { projectId: b.origin.projectId } : { unitId: b.origin.unitId }) : null;
    const rights = await this.rightsAt(ctx, w);
    if (!rights || !(rights.create || rights.manage)) throw denied('Writing a lesson needs the right to report safety records there');
    const db = this.database.tenant(ctx);
    let scope: { projectId: string | null; legalEntityId: string | null; orgUnitId: string | null; operationalUnitId: string | null } = { projectId: null, legalEntityId: null, orgUnitId: null, operationalUnitId: null };
    if (w) { const a = await this.hse.accessAt(ctx, w); scope = { projectId: a.p.id, legalEntityId: a.p.legalEntityId, orgUnitId: a.p.orgUnitId, operationalUnitId: a.p.operationalUnitId ?? null }; }
    if (b.sourceIncidentId) await this.hse.incidentRow(ctx, b.sourceIncidentId);
    const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      await trx.insertInto('hse_lessons').values({
        id: toBin(id), state: 'draft', ...this.values(b), source_incident_id: b.sourceIncidentId ? toBin(b.sourceIncidentId) : null,
        project_id: scope.projectId ? toBin(scope.projectId) : null, operational_unit_id: scope.operationalUnitId ? toBin(scope.operationalUnitId) : null,
        legal_entity_id: scope.legalEntityId ? toBin(scope.legalEntityId) : null, org_unit_id: scope.orgUnitId ? toBin(scope.orgUnitId) : null,
        history: JSON.stringify([{ at: new Date().toISOString(), by: me, step: 'create', note: null }]), created_by: toBin(me), updated_by: toBin(me),
      }).execute();
      await this.audit.record(trx, ctx, { action: 'hse.lesson.created', objectModule: 'hse-quality', objectType: 'lesson', objectId: id, projectId: scope.projectId ?? undefined, changes: { kind: b.kind, urgency: b.urgency, incident: b.sourceIncidentId ?? null } });
    });
    return { id };
  }

  async update(ctx: RequestContext, id: string, b: LessonBody): Promise<void> {
    const { r, db, rights, me } = await this.row(ctx, id);
    if (r.state !== 'draft' && r.state !== 'review') throw new ProblemException(409, 'invalid-state', 'A published lesson is not changed: withdraw it and publish a corrected one');
    if (fromBin(r.created_by) !== me && !rights.manage) throw denied('Its author or a manager of the safety records changes it');
    if (b.expectedVersion !== undefined && b.expectedVersion !== Number(r.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    await db.updateTable('hse_lessons').set((eb) => ({ ...this.values(b), updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
  }

  async step(ctx: RequestContext, id: string, b: LessonStepBody): Promise<void> {
    const { r, db, rights, me } = await this.row(ctx, id);
    if (b.expectedVersion !== Number(r.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const v = this.view(r);
    const independent = await this.independent(db, v.origin);
    const issue = checkLessonStep(b.step, { state: v.state, author: v.author === me, manage: rights.manage, hasAudience: v.audience.scope === 'company' || v.audience.places.length > 0, anonymised: !!b.anonymised, independent });
    if (issue === 'not-allowed') throw denied(b.step === 'submit' ? 'Its author submits it' : 'A manager of the safety records takes this step');
    if (issue === 'self-approval') throw denied('Someone other than its author publishes it');
    if (issue === 'audience') throw new ProblemException(400, 'validation', 'Say who it is for', {}, [{ path: 'audience', message: 'required' }]);
    if (issue === 'anonymise') throw new ProblemException(400, 'anonymise', 'Confirm that nobody can be recognised from it', {}, [{ path: 'anonymised', message: 'required' }]);
    if (issue) throw new ProblemException(409, 'invalid-state', `"${b.step}" is not possible from "${v.state}"`);
    const note = b.note?.trim() || null;
    if ((b.step === 'return' || b.step === 'withdraw') && !note) throw new ProblemException(400, 'validation', 'Give the reason', {}, [{ path: 'note', message: 'required' }]);
    const to = lessonTarget(b.step);
    const now = new Date();
    const history = [...v.history, { at: now.toISOString(), by: me, step: b.step, note }].slice(-60);
    await db.transaction().execute(async (trx) => {
      const set: Record<string, unknown> = { state: to, history: JSON.stringify(history), updated_by: toBin(me), updated_at: instant(now) };
      let recipients: string[] = [];
      if (b.step === 'publish') {
        const cal = await this.calendars.company(trx);
        const today = localParts(now.getTime(), cal.timeZone).date;
        const reference = r.reference ?? await this.numbering.next(trx, {
          documentType: r.kind === 'alert' ? 'hse.alert' : 'hse.lesson', scope: { projectId: null, operationalUnitId: null, orgUnitId: null, legalEntityId: null }, date: today, owner: { module: 'hse-quality', type: 'lesson', id },
          fallback: { scope: { type: 'company', id: null }, pattern: r.kind === 'alert' ? 'SA-{SEQ:4}' : 'LL-{SEQ:4}', reset: 'never', calendar: 'gregorian', assignOn: 'submit' },
        });
        recipients = (await this.audienceOf(trx, v.audience)).filter((u) => u !== me && u !== v.author);
        if (recipients.length > MAX_RECIPIENTS) throw new ProblemException(400, 'validation', `At most ${MAX_RECIPIENTS} people`, {}, [{ path: 'audience', message: 'too-many' }]);
        Object.assign(set, { reference, published_by: toBin(me), published_at: instant(now), anonymised_by: toBin(me), ack_due: v.requiresAck ? addDays(today, v.ackDays ?? defaultAckDays(v.kind, v.urgency)) : null, follow_up: null });
        for (const u of recipients) await trx.insertInto('hse_lesson_recipients').values({ id: toBin(uuidv7()), lesson_id: r.id, user_id: toBin(u), sent_at: instant(now) }).ignore().execute();
        for (const u of recipients) await this.notifications.notify(trx, { recipientUserId: u, kind: r.kind === 'alert' ? 'hse.alert' : 'hse.lesson', title: `${reference} — ${v.title}`, body: v.requiresAck ? `→ ${set.ack_due}` : undefined, link: `/hse/lessons/${id}` });
      }
      if (b.step === 'withdraw') {
        Object.assign(set, { withdrawn_by: toBin(me), withdrawn_at: instant(now), withdraw_reason: note });
        const sent = (await trx.selectFrom('hse_lesson_recipients').select('user_id').where('lesson_id', '=', r.id).execute()).map((x) => fromBin(x.user_id));
        for (const u of sent) await this.notifications.notify(trx, { recipientUserId: u, kind: 'hse.lesson-withdrawn', title: `${r.reference ?? ''} — ${v.title}`, body: note ?? undefined, link: `/hse/lessons/${id}` });
      }
      if (b.step === 'submit') {
        /* the managers there hear that it waits for them */
        const w = v.origin;
        const record = w ? await this.recordOf(trx, w) : {};
        for (const u of (await this.company.holdersOf(trx, 'hse-officer', record as never)).filter((x) => x !== me).slice(0, 50)) await this.notifications.notify(trx, { recipientUserId: u, kind: 'hse.lesson-review', title: v.title, link: `/hse/lessons/${id}` });
      }
      if (b.step === 'return' && v.author !== me) await this.notifications.notify(trx, { recipientUserId: v.author, kind: 'hse.lesson-review', title: v.title, body: note ?? undefined, link: `/hse/lessons/${id}` });
      await trx.updateTable('hse_lessons').set((eb) => ({ ...set, version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: `hse.lesson.${b.step}`, objectModule: 'hse-quality', objectType: 'lesson', objectId: id, projectId: v.origin?.projectId ?? undefined, changes: { from: v.state, to, note, recipients: recipients.length || undefined, anonymised: b.step === 'publish' ? true : undefined } });
    });
  }

  private async recordOf(db: Kysely<any>, p: Place) {
    if (p.projectId) {
      const x = await db.selectFrom('core_projects').select(['id', 'legal_entity_id', 'responsible_org_unit_id as org_unit_id', 'operational_unit_id']).where('id', '=', toBin(p.projectId)).executeTakeFirst();
      if (!x) return null;
      return { projectId: p.projectId, legalEntityId: fromBin(x.legal_entity_id), orgUnitId: x.org_unit_id ? fromBin(x.org_unit_id) : null, operationalUnitId: x.operational_unit_id ? fromBin(x.operational_unit_id) : null };
    }
    const u = await db.selectFrom('core_operational_units').select(['legal_entity_id', 'org_unit_id']).where('id', '=', toBin(p.unitId!)).executeTakeFirst();
    if (!u) return null;
    return { projectId: null, legalEntityId: fromBin(u.legal_entity_id), orgUnitId: u.org_unit_id ? fromBin(u.org_unit_id) : null, operationalUnitId: p.unitId! };
  }
  /* the people it goes to: every active member, or everyone with a role covering one of the places */
  private async audienceOf(db: Kysely<any>, a: { scope: 'company' | 'places'; places: Place[] }): Promise<string[]> {
    if (a.scope === 'company') return this.company.activeMembers(db);
    const out = new Set<string>();
    for (const p of a.places) {
      const record = await this.recordOf(db, p);
      if (record) for (const u of await this.company.peopleAt(db, record as never)) out.add(u);
    }
    return [...out];
  }

  async acknowledge(ctx: RequestContext, id: string, note: string | null): Promise<void> {
    const { r, db, rec, me } = await this.row(ctx, id);
    if (!rec) throw denied('It was not sent to you');
    if (r.state !== 'published') throw new ProblemException(409, 'invalid-state', 'It is not in force');
    if (rec.acknowledged_at) return;
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_lesson_recipients').set({ acknowledged_at: instant(new Date()), ack_note: note?.trim() || null }).where('id', '=', rec.id).where('acknowledged_at', 'is', null).execute();
      await this.audit.record(trx, ctx, { action: 'hse.lesson.acknowledged', objectModule: 'hse-quality', objectType: 'lesson', objectId: id, changes: { by: me } });
    });
  }

  /* a manager reminds those who have not read it yet (once a day) */
  async remind(ctx: RequestContext, id: string): Promise<{ sent: number }> {
    const { r, db, rights, me } = await this.row(ctx, id);
    if (!rights.manage) throw denied('A manager of the safety records reminds');
    if (r.state !== 'published' || !r.requires_ack) throw new ProblemException(409, 'invalid-state', 'Nothing to remind');
    const today = localParts(Date.now(), (await this.calendars.company(db)).timeZone).date;
    const pending = (await db.selectFrom('hse_lesson_recipients').select(['user_id', 'follow_up']).where('lesson_id', '=', r.id).where('acknowledged_at', 'is', null).execute());
    const key = `manual:${today}`;
    const due = pending.filter((x) => x.follow_up !== key);
    if (!due.length) return { sent: 0 };
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('hse_lesson_recipients').set({ follow_up: key }).where('lesson_id', '=', r.id).where('acknowledged_at', 'is', null).execute();
      for (const x of due) await this.notifications.notify(trx, { recipientUserId: fromBin(x.user_id), kind: 'hse.lesson-reminder', title: `${r.reference} — ${r.title}`, body: r.ack_due ? `→ ${day(r.ack_due)}` : undefined, link: `/hse/lessons/${id}` });
      await this.audit.record(trx, ctx, { action: 'hse.lesson.reminded', objectModule: 'hse-quality', objectType: 'lesson', objectId: id, changes: { by: me, people: due.length } });
    });
    return { sent: due.length };
  }

  /* ---------------------------------------------------------------- Cron: reading follow-up */
  async followUpAll(deadline: number): Promise<number> {
    let sent = 0;
    for (const tenantId of await this.company.companiesSetUp()) {
      if (Date.now() > deadline) break;
      try { sent += await this.followUp(tenantId); } catch { /* next hour */ }
    }
    return sent;
  }
  async followUp(tenantId: string, now = Date.now()): Promise<number> {
    const ctx = systemContext(`lesson-follow-up:${now}`, 'cron:lesson-follow-up', tenantId);
    const db = this.database.tenant(ctx);
    const local = localParts(now, (await this.calendars.company(db)).timeZone);
    if (local.h < 7) return 0;
    const lessons = await db.selectFrom('hse_lessons').selectAll().where('state', '=', 'published').where('requires_ack', '=', true).where('ack_due', '<=', local.date).execute();
    let sent = 0;
    for (const l of lessons) {
      const due = day(l.ack_due)!;
      const pending = await db.selectFrom('hse_lesson_recipients').select(['id', 'user_id', 'follow_up']).where('lesson_id', '=', l.id).where('acknowledged_at', 'is', null).execute();
      await db.transaction().execute(async (trx) => {
        for (const x of pending) {
          const f = ackFollowUp(due, local.date, x.follow_up?.startsWith('manual:') ? null : x.follow_up ?? null);
          if (!f || x.follow_up === f.key) continue;
          const u = await trx.updateTable('hse_lesson_recipients').set({ follow_up: f.key }).where('id', '=', x.id).where((eb) => (x.follow_up ? eb('follow_up', '=', x.follow_up) : eb('follow_up', 'is', null))).executeTakeFirst();
          if (Number(u.numUpdatedRows) !== 1) continue;
          await this.notifications.notify(trx, { recipientUserId: fromBin(x.user_id), kind: 'hse.lesson-reminder', title: `${l.reference} — ${l.title}`, body: `→ ${due}`, link: `/hse/lessons/${fromBin(l.id)}` });
          sent++;
        }
        /* three days late: the publisher hears how many have still not read it, once */
        const late = `late:${due}`;
        if (pending.length && l.follow_up !== late && ackFollowUp(due, local.date, null)?.stage === 'late' && l.published_by) {
          const u = await trx.updateTable('hse_lessons').set({ follow_up: late }).where('id', '=', l.id).where((eb) => (l.follow_up ? eb('follow_up', '=', l.follow_up) : eb('follow_up', 'is', null))).executeTakeFirst();
          if (Number(u.numUpdatedRows) === 1) { await this.notifications.notify(trx, { recipientUserId: fromBin(l.published_by), kind: 'hse.lesson-unread', title: `${l.reference} — ${l.title}`, body: String(pending.length), link: `/hse/lessons/${fromBin(l.id)}` }); sent++; }
        }
      });
    }
    return sent;
  }
}
