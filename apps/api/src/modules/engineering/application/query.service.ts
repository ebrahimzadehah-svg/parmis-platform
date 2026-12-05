/* Technical queries (RFI / TQ), E-2b (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 10; rules in @pax/domain
   engineering-query). One register per project: queries we send to the client or consultant, queries a vendor or
   subcontractor sends us, and internal queries (site to engineering). Each refers to documents at the revision it was
   asked against, says whose turn it is and when its answer is due, records the cost and schedule impact, the answer and
   who closed it. A closed query with an impact may propose a change to project controls (a trend), once. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  ballInCourt, changeSource, currentRevision, proposesChange, queryDue, queryIssues, queryOverdue, queryStats, queryTarget,
  type Impact, type QueryDirection, type QueryState, type QueryStep,
} from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { DocumentsService } from '../../documents/public-api';
import { OutboxService } from '../../jobs/public-api';
import { NotificationService } from '../../notification/public-api';
import { NumberingService } from '../../numbering/public-api';
import { EngineeringService, type Access } from './engineering.service';

type Row = Record<string, any>;
const day = (v: unknown) => (v === null || v === undefined ? null : String(v instanceof Date ? v.toISOString() : v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const today = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (m: string, issues: string[] = []) => new ProblemException(400, 'validation', m, {}, issues.map((x) => ({ path: 'engineering', message: x })));
const state = (m: string) => new ProblemException(409, 'invalid-state', m);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const Q_OWNER = (id: string) => ({ module: 'engineering', type: 'query', id });
const A_OWNER = (id: string) => ({ module: 'engineering', type: 'query-answer', id });

export interface QueryInput {
  direction: QueryDirection; party?: string | null; packageId?: string | null; senderKind?: 'vendor' | 'subcontractor' | null; theirRef?: string | null; via?: 'letter' | 'email' | 'client-system' | 'hand' | 'pax' | null;
  subject: string; question: string; proposal?: string | null; discipline: string; priority?: 'normal' | 'urgent'; location?: string | null;
  refs?: { documentId: string; revisionId?: string | null }[]; requiredBy?: string | null;
  costImpact?: Impact; costNote?: string | null; scheduleImpact?: Impact; scheduleDays?: number | null; responsibleUserId?: string | null; fileIds?: string[];
}

@Injectable()
export class QueryService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(EngineeringService) private readonly eng: EngineeringService,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  private async row(db: Kysely<any>, id: string): Promise<Row> { const r = await db.selectFrom('eng_queries').selectAll().where('id', '=', toBin(id)).executeTakeFirst(); if (!r) throw notFound(); return r; }
  private scope(a: Access) { return { projectId: a.project.id, legalEntityId: a.project.legalEntityId, orgUnitId: a.project.orgUnitId, operationalUnitId: null } as never; }
  private creator(q: Row) { return fromBin(q.created_by); }
  /* who may do what on a query: raising an internal one is open to anyone who sees the project's documents (site asks
     engineering); one going out or coming in is document control's; our answer is an engineer's (or the one named) */
  private can(a: Access, q: Row | null, me: string) {
    const dir = (q?.direction ?? null) as QueryDirection | null;
    const mine = !!q && this.creator(q) === me;
    const responsible = !!q?.responsible_user_id && fromBin(q.responsible_user_id) === me;
    return {
      edit: !!q && (q.state === 'draft' || q.state === 'open') && (a.manage || a.send || mine),
      send: !!q && q.state === 'draft' && (a.send || a.manage || (dir === 'internal' && mine)),
      answer: !!q && q.state === 'open' && (dir === 'outgoing' ? a.send || a.manage : a.approve || responsible),
      close: !!q && q.state === 'answered' && (dir === 'outgoing' ? a.send || a.manage || a.approve : dir === 'internal' ? mine || a.manage : a.manage || a.send),
      reopen: !!q && (q.state === 'answered' || q.state === 'closed') && (a.manage || a.send || mine),
      void: !!q && (q.state === 'draft' || q.state === 'open') && (a.manage || (q.state === 'draft' && mine)),
    };
  }
  private async check(db: Kysely<any>, a: Access, b: QueryInput) {
    const raisedOn = today();
    if (!['outgoing', 'incoming', 'internal'].includes(b.direction)) throw invalid('Which way the query goes', ['direction']);
    if (!/^[A-Z]{2,10}$/.test(b.discipline ?? '')) throw invalid('The discipline is a code of 2 to 10 capital letters', ['discipline']);
    if (b.requiredBy && !isDate(b.requiredBy)) throw invalid('The date the answer is needed', ['required-by']);
    const issues = queryIssues({ direction: b.direction, subject: b.subject ?? '', question: b.question ?? '', party: b.party ?? null, packageId: b.packageId ?? null, senderIsVendor: b.senderKind === 'vendor' || b.senderKind === 'subcontractor', requiredBy: b.requiredBy ?? null, raisedOn, scheduleImpact: b.scheduleImpact ?? 'none', scheduleDays: b.scheduleDays ?? null });
    if (issues.length) throw invalid('The query is not complete', issues);
    if (b.via === 'pax' && (b.direction !== 'outgoing' || !(await this.eng.settings(db, a.project.id)).externalReview)) throw invalid('Sending in PAX needs the project\'s external review option', ['via']);
    if (b.packageId && !(await db.selectFrom('eng_packages').select('id').where('id', '=', toBin(b.packageId)).where('project_id', '=', toBin(a.project.id)).executeTakeFirst())) throw invalid('A package of another project', ['package']);
    /* each reference: a document of this project, at the revision given or its current one */
    const refs: { documentId: string; revisionId: string | null }[] = [];
    for (const r of (b.refs ?? []).slice(0, 30)) {
      const d = await db.selectFrom('eng_documents').select(['id']).where('id', '=', toBin(r.documentId)).where('project_id', '=', toBin(a.project.id)).executeTakeFirst();
      if (!d) throw invalid('A document of another project', ['refs']);
      let rev = r.revisionId ?? null;
      if (rev && !(await db.selectFrom('eng_revisions').select('id').where('id', '=', toBin(rev)).where('document_id', '=', d.id).executeTakeFirst())) throw invalid('A revision of another document', ['refs']);
      if (!rev) rev = currentRevision((await this.eng.revisionsOf(db, [d.id])).map((x) => this.eng.facts(x)))?.id ?? null;
      if (!refs.some((x) => x.documentId === r.documentId)) refs.push({ documentId: r.documentId, revisionId: rev });
    }
    return refs;
  }

  /* ---------------------------------------------------------------- the register */
  async list(ctx: RequestContext, projectId: string) {
    const a = await this.eng.access(ctx, projectId);
    const rows = await a.db.selectFrom('eng_queries').selectAll().where('project_id', '=', toBin(projectId)).orderBy('created_at', 'desc').execute();
    const t = today();
    /* a draft is seen by its writer and document control only */
    const seen = rows.filter((q) => q.state !== 'draft' || this.creator(q) === a.me || a.manage || a.send);
    const items = seen.map((q) => this.view(q, t));
    return { items, stats: queryStats(items.filter((x) => x.state !== 'draft' && x.state !== 'void'), t), names: await this.eng.names(seen.flatMap((q) => [this.creator(q), q.responsible_user_id ? fromBin(q.responsible_user_id) : ''])),
      can: { raise: true, raiseOutside: a.manage || a.send }, settings: await this.eng.settings(a.db, projectId) };
  }
  private view(q: Row, t: string) {
    const st = q.state as QueryState; const dir = q.direction as QueryDirection;
    const facts = { direction: dir, state: st, raisedOn: day(q.raised_on), dueOn: day(q.due_on), answeredOn: day(q.answered_on) };
    return {
      id: fromBin(q.id), number: (q.number ?? null) as string | null, direction: dir, party: q.party ?? null, packageId: q.package_id ? fromBin(q.package_id) : null, theirRef: q.their_ref ?? null, via: q.via ?? null,
      subject: q.subject as string, question: q.question as string, proposal: q.proposal ?? null, discipline: q.discipline as string, priority: q.priority as 'normal' | 'urgent', location: q.location ?? null,
      refs: json<{ documentId: string; revisionId: string | null }[]>(q.refs, []), requiredBy: day(q.required_by), raisedOn: day(q.raised_on), dueOn: day(q.due_on),
      costImpact: q.cost_impact as Impact, costNote: q.cost_note ?? null, scheduleImpact: q.schedule_impact as Impact, scheduleDays: q.schedule_days === null ? null : Number(q.schedule_days), revisionNeeded: Boolean(q.revision_needed),
      responsible: q.responsible_user_id ? fromBin(q.responsible_user_id) : null, state: st, ball: ballInCourt(dir, st), overdue: queryOverdue(facts, t),
      answer: q.answer ?? null, answerRef: q.answer_ref ?? null, answeredOn: day(q.answered_on), answeredBy: q.answered_by ? fromBin(q.answered_by) : null,
      closedOn: day(q.closed_on), closedBy: q.closed_by ? fromBin(q.closed_by) : null, voidReason: q.void_reason ?? null, changeProposedOn: day(q.change_proposed_on),
      raisedBy: this.creator(q), history: json<unknown[]>(q.history, []), version: Number(q.version),
    };
  }
  async get(ctx: RequestContext, id: string) {
    const q = await this.row(this.database.tenant(ctx), id);
    const a = await this.eng.access(ctx, fromBin(q.project_id));
    if (q.state === 'draft' && this.creator(q) !== a.me && !a.manage && !a.send) throw notFound();
    const v = this.view(q, today());
    /* each referenced document with the revision asked against, its current one now and whether a later one superseded it */
    const docs = v.refs.length ? await a.db.selectFrom('eng_documents').select(['id', 'number', 'title']).where('id', 'in', v.refs.map((r) => toBin(r.documentId))).execute() : [];
    const revs = await this.eng.revisionsOf(a.db, docs.map((d) => d.id));
    const refs = v.refs.map((r) => {
      const d = docs.find((x) => fromBin(x.id) === r.documentId);
      const rs = revs.filter((x) => fromBin(x.document_id) === r.documentId);
      const cur = currentRevision(rs.map((x) => this.eng.facts(x)));
      return { documentId: r.documentId, number: (d?.number ?? '') as string, title: (d?.title ?? '') as string, revisionId: r.revisionId, code: rs.find((x) => fromBin(x.id) === r.revisionId)?.code ?? null, currentCode: cur?.code ?? null, stale: !!cur && !!r.revisionId && cur.id !== r.revisionId };
    });
    const pk = q.package_id ? await a.db.selectFrom('eng_packages').select(['number', 'supplier']).where('id', '=', q.package_id).executeTakeFirst() : null;
    return {
      project: a.project, query: { ...v, refs, package: pk ? { id: fromBin(q.package_id), number: pk.number as string, supplier: pk.supplier as string } : null },
      files: await this.documents.list(a.db, Q_OWNER(id), 'attachment'), answerFiles: await this.documents.list(a.db, A_OWNER(id), 'attachment'),
      names: await this.eng.names([v.raisedBy, v.responsible ?? '', v.answeredBy ?? '', v.closedBy ?? '', ...(v.history as { by: string }[]).map((h) => h.by)]),
      can: { ...this.can(a, q, a.me), proposeChange: q.state === 'closed' && !q.change_proposed_on && proposesChange({ costImpact: q.cost_impact, scheduleImpact: q.schedule_impact }) && (a.manage || a.send || a.approve) && (await this.eng.withSchedule(ctx)) },
    };
  }
  /* the queries that refer to a document, for its page */
  async forDocument(ctx: RequestContext, documentId: string) {
    const d = await this.eng.docRow(this.database.tenant(ctx), documentId);
    const a = await this.eng.access(ctx, fromBin(d.project_id));
    const rows = await a.db.selectFrom('eng_queries').selectAll().where('project_id', '=', d.project_id).where('state', '!=', 'draft').execute();
    const t = today();
    return { items: rows.filter((q) => json<{ documentId: string }[]>(q.refs, []).some((r) => r.documentId === documentId)).map((q) => this.view(q, t)) };
  }

  /* ---------------------------------------------------------------- raising, editing, sending */
  /* An outgoing query starts as a draft (it is sent once checked); an incoming or internal one is open at once, numbered,
     its answer due on the date asked or the project's answer delay. */
  async create(ctx: RequestContext, projectId: string, b: QueryInput): Promise<{ id: string; number: string | null }> {
    const a = await this.eng.access(ctx, projectId);
    if (b.direction !== 'internal' && !(a.manage || a.send)) throw denied('Raising queries with the client or a vendor');
    const refs = await this.check(a.db, a, b);
    const id = uuidv7();
    const open = b.direction !== 'outgoing';
    return a.db.transaction().execute(async (trx) => {
      const number = open ? await this.number(trx, a, id) : null;
      const raisedOn = open ? today() : null;
      const dueOn = open ? await this.due(trx, a, raisedOn!, b.requiredBy ?? null) : null;
      await trx.insertInto('eng_queries').values({ id: toBin(id), project_id: toBin(projectId), number, direction: b.direction, party: b.party?.trim() || null, package_id: b.packageId ? toBin(b.packageId) : null, their_ref: b.theirRef?.trim() || null, via: b.via ?? null,
        subject: b.subject.trim(), question: b.question.trim(), proposal: b.proposal?.trim() || null, discipline: b.discipline, priority: b.priority ?? 'normal', location: b.location?.trim() || null, refs: JSON.stringify(refs),
        required_by: b.requiredBy || null, raised_on: raisedOn, due_on: dueOn, cost_impact: b.costImpact ?? 'none', cost_note: b.costNote?.trim() || null, schedule_impact: b.scheduleImpact ?? 'none', schedule_days: b.scheduleImpact === 'yes' ? b.scheduleDays ?? null : null,
        responsible_user_id: b.responsibleUserId ? toBin(b.responsibleUserId) : null, state: open ? 'open' : 'draft', history: this.eng.hist(null, a.me, open ? 'raise' : 'create', null), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      if (b.fileIds?.length) await this.documents.sync(trx, ctx, Q_OWNER(id), 'attachment', b.fileIds);
      await this.audit.record(trx, ctx, { action: 'engineering.query.raised', objectModule: 'engineering', objectType: 'query', objectId: id, projectId, changes: { number, direction: b.direction, subject: b.subject } });
      if (open) await this.tellAnswerers(trx, a, id, number!, b.subject, b.responsibleUserId ?? null);
      return { id, number };
    });
  }
  private async number(trx: Kysely<any>, a: Access, id: string) {
    return this.numbering.next(trx, {
      documentType: 'eng.query', scope: { projectId: a.project.id, operationalUnitId: null, legalEntityId: a.project.legalEntityId, orgUnitId: a.project.orgUnitId }, date: today(), vars: { PRJ: a.project.code }, owner: { module: 'engineering', type: 'query', id },
      fallback: { scope: { type: 'project', id: a.project.id }, pattern: '{PRJ}-RFI-{SEQ:4}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
    });
  }
  private async due(db: Kysely<any>, a: Access, raisedOn: string, requiredBy: string | null) {
    const s = await this.eng.settings(db, a.project.id);
    return queryDue(raisedOn, requiredBy, s.answerDays, await this.eng.calendarOf(db, a.project.id, s));
  }
  /* our side answers an incoming or internal query: the engineer named, else the engineering leads of the project */
  private async tellAnswerers(trx: Kysely<any>, a: Access, id: string, number: string, subject: string, responsible: string | null) {
    const to = responsible ? [responsible] : await this.company.holdersOf(trx, 'engineering-lead', this.scope(a));
    for (const u of to) if (u !== a.me) await this.notifications.notify(trx, { recipientUserId: u, kind: 'engineering.query.asked', title: number, body: subject.slice(0, 200), link: `/eng/q/${id}` });
  }
  async update(ctx: RequestContext, id: string, b: QueryInput & { expectedVersion: number }): Promise<void> {
    const q = await this.row(this.database.tenant(ctx), id);
    const a = await this.eng.access(ctx, fromBin(q.project_id));
    if (!this.can(a, q, a.me).edit) throw denied('Editing this query');
    if (b.direction !== q.direction) throw invalid('A query keeps its direction', ['direction']);
    const refs = await this.check(a.db, a, b);
    await a.db.transaction().execute(async (trx) => {
      /* once sent, the question stays as it was asked: only what follows it changes */
      const asked = q.state === 'open';
      const dueOn = asked ? await this.due(trx, a, day(q.raised_on)!, b.requiredBy ?? null) : null;
      const u = await trx.updateTable('eng_queries').set((eb) => ({
        ...(asked ? {} : { party: b.party?.trim() || null, package_id: b.packageId ? toBin(b.packageId) : null, their_ref: b.theirRef?.trim() || null, via: b.via ?? null, subject: b.subject.trim(), question: b.question.trim(), proposal: b.proposal?.trim() || null, refs: JSON.stringify(refs), location: b.location?.trim() || null }),
        discipline: b.discipline, priority: b.priority ?? 'normal', required_by: b.requiredBy || null, ...(asked ? { due_on: dueOn } : {}),
        cost_impact: b.costImpact ?? 'none', cost_note: b.costNote?.trim() || null, schedule_impact: b.scheduleImpact ?? 'none', schedule_days: b.scheduleImpact === 'yes' ? b.scheduleDays ?? null : null,
        responsible_user_id: b.responsibleUserId ? toBin(b.responsibleUserId) : null, history: this.eng.hist(q, a.me, 'edit', null), updated_by: toBin(a.me), version: eb('version', '+', 1),
      })).where('id', '=', q.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'The query was changed meanwhile; reload');
      if (!asked && b.fileIds) await this.documents.sync(trx, ctx, Q_OWNER(id), 'attachment', b.fileIds);
      await this.audit.record(trx, ctx, { action: 'engineering.query.edited', objectModule: 'engineering', objectType: 'query', objectId: id, projectId: a.project.id, changes: { subject: b.subject } });
    });
  }

  /* ---------------------------------------------------------------- the steps */
  async step(ctx: RequestContext, id: string, b: { step: QueryStep; answer?: string | null; answerRef?: string | null; answeredOn?: string | null; revisionNeeded?: boolean; costImpact?: Impact; scheduleImpact?: Impact; scheduleDays?: number | null; note?: string | null; fileIds?: string[]; proposeChange?: boolean; expectedVersion: number }): Promise<{ number: string | null }> {
    const q0 = await this.row(this.database.tenant(ctx), id);
    const a = await this.eng.access(ctx, fromBin(q0.project_id));
    const can = this.can(a, q0, a.me);
    const allowed = b.step === 'send' ? can.send : b.step === 'answer' ? can.answer : b.step === 'close' ? can.close : b.step === 'reopen' ? can.reopen : can.void;
    if (!allowed) throw denied('This step of the query');
    const next = queryTarget(b.step, q0.state);
    if (!next) throw state('Not possible now');
    if ((b.step === 'reopen' || b.step === 'void') && !b.note?.trim()) throw invalid('Say why', ['note']);
    if (b.step === 'answer' && !b.answer?.trim()) throw invalid('Write the answer', ['answer']);
    if (b.step === 'answer' && b.answeredOn && (!isDate(b.answeredOn) || b.answeredOn > today())) throw invalid('The date of the answer (not in the future)', ['answered-on']);
    if (b.scheduleImpact === 'yes' && !(Number.isInteger(b.scheduleDays) && (b.scheduleDays ?? 0) > 0)) throw invalid('The schedule impact in days', ['schedule-days']);
    if (b.step === 'send' && q0.via === 'pax' && !(await this.eng.settings(a.db, a.project.id)).externalReview) throw invalid('Sending in PAX needs the project\'s external review option', ['via']);
    return a.db.transaction().execute(async (trx) => {
      const q = await trx.selectFrom('eng_queries').selectAll().where('id', '=', q0.id).forUpdate().executeTakeFirstOrThrow();
      if (Number(q.version) !== b.expectedVersion || q.state !== q0.state) throw new ProblemException(409, 'version-conflict', 'The query was changed meanwhile; reload');
      const set: Record<string, unknown> = { state: next, updated_by: toBin(a.me) };
      let number: string | null = q.number ?? null;
      if (b.step === 'send') {
        number = await this.number(trx, a, id);
        const raisedOn = today();
        Object.assign(set, { number, raised_on: raisedOn, due_on: await this.due(trx, a, raisedOn, day(q.required_by)) });
      }
      if (b.step === 'answer') {
        Object.assign(set, { answer: b.answer!.trim().slice(0, 4000), answer_ref: b.answerRef?.trim() || null, answered_on: b.answeredOn || today(), answered_by: toBin(a.me), revision_needed: !!b.revisionNeeded,
          ...(b.costImpact ? { cost_impact: b.costImpact } : {}), ...(b.scheduleImpact ? { schedule_impact: b.scheduleImpact, schedule_days: b.scheduleImpact === 'yes' ? b.scheduleDays : null } : {}) });
        if (b.fileIds?.length) await this.documents.sync(trx, ctx, A_OWNER(id), 'attachment', b.fileIds);
      }
      if (b.step === 'close') Object.assign(set, { closed_on: today(), closed_by: toBin(a.me), ...(b.costImpact ? { cost_impact: b.costImpact } : {}), ...(b.scheduleImpact ? { schedule_impact: b.scheduleImpact, schedule_days: b.scheduleImpact === 'yes' ? b.scheduleDays : null } : {}) });
      /* asked again: the earlier answer stays in the history, the new one replaces it */
      if (b.step === 'reopen') Object.assign(set, { closed_on: null, closed_by: null });
      if (b.step === 'void') Object.assign(set, { void_reason: b.note!.trim().slice(0, 500) });
      const before = { answer: q.answer ?? null };
      await trx.updateTable('eng_queries').set((eb) => ({ ...set, history: this.eng.hist(q, a.me, b.step, b.step === 'reopen' && before.answer ? `${b.note!.trim()} | ${String(before.answer).slice(0, 300)}` : (b.note?.trim() || null)), version: eb('version', '+', 1) })).where('id', '=', q.id).execute();
      await this.audit.record(trx, ctx, { action: `engineering.query.${b.step}`, objectModule: 'engineering', objectType: 'query', objectId: id, projectId: a.project.id, changes: { number, to: next } });
      if (b.step === 'send' && q.via === 'pax') {
        for (const u of await this.company.holdersOf(trx, 'external-reviewer', this.scope(a))) await this.notifications.notify(trx, { recipientUserId: u, kind: 'engineering.query.asked', title: number!, body: String(q.subject).slice(0, 200), link: '/eng/review' });
      }
      if (b.step === 'answer' && q.direction !== 'outgoing' && this.creator(q) !== a.me) await this.notifications.notify(trx, { recipientUserId: this.creator(q), kind: 'engineering.query.answered', title: number ?? '', body: String(q.subject).slice(0, 200), link: `/eng/q/${id}` });
      if (b.step === 'reopen' && q.direction !== 'outgoing') await this.tellAnswerers(trx, a, id, number ?? '', q.subject, q.responsible_user_id ? fromBin(q.responsible_user_id) : null);
      if (b.step === 'close' && b.proposeChange) await this.propose(trx, ctx, a, { ...q, ...set });
      return { number };
    });
  }
  /* A closed query with a cost or schedule impact proposes a trend to project controls, once; only a company that has
     project controls takes it (the handler checks; modules stay independent). */
  async proposeChange(ctx: RequestContext, id: string): Promise<void> {
    const q = await this.row(this.database.tenant(ctx), id);
    const a = await this.eng.access(ctx, fromBin(q.project_id));
    if (!(a.manage || a.send || a.approve)) throw denied('Proposing a change');
    if (q.state !== 'closed') throw state('A query proposes a change once it is closed');
    if (q.change_proposed_on) throw state('Already proposed');
    if (!proposesChange({ costImpact: q.cost_impact, scheduleImpact: q.schedule_impact })) throw invalid('Only a query with a cost or schedule impact proposes a change', ['impact']);
    if (!(await this.eng.withSchedule(ctx))) throw state('This company has no project controls');
    await a.db.transaction().execute(async (trx) => { await this.propose(trx, ctx, a, q); });
  }
  private async propose(trx: Kysely<any>, ctx: RequestContext, a: Access, q: Row) {
    if (q.change_proposed_on || !proposesChange({ costImpact: q.cost_impact, scheduleImpact: q.schedule_impact }) || !(await this.eng.withSchedule(ctx))) return;
    await trx.updateTable('eng_queries').set({ change_proposed_on: today() }).where('id', '=', q.id).execute();
    await this.outbox.publish(trx, ctx, { type: 'engineering.query.change-proposed', aggregateType: 'query', aggregateId: fromBin(q.id), payload: {
      projectId: a.project.id, ref: `RFI:${q.number}`, title: `${q.number} — ${q.subject}`.slice(0, 300), source: changeSource(q.direction), identifiedOn: today(),
      description: [q.question, q.answer ? `→ ${q.answer}` : null, q.cost_note].filter(Boolean).join('\n').slice(0, 4000), estDays: q.schedule_impact === 'yes' ? Number(q.schedule_days ?? 0) : 0, actorId: a.me,
    } });
  }

  /* ---------------------------------------------------------------- files */
  async file(ctx: RequestContext, id: string, fileId: string, answer: boolean) {
    const q = await this.row(this.database.tenant(ctx), id);
    const a = await this.eng.access(ctx, fromBin(q.project_id));
    if (q.state === 'draft' && this.creator(q) !== a.me && !a.manage && !a.send) throw notFound();
    return this.documents.read(ctx, fileId, answer ? A_OWNER(id) : Q_OWNER(id));
  }

  /* ---------------------------------------------------------------- the client's reviewer in PAX (the project's option) */
  /* the queries sent to them in PAX, and their answer; nothing else of the project */
  async forReviewer(ctx: RequestContext) {
    const db = this.database.tenant(ctx);
    const projects = await this.eng.reviewProjects(ctx);
    if (!projects.length) return { items: [] };
    const rows = await db.selectFrom('eng_queries').selectAll().where('via', '=', 'pax').where('direction', '=', 'outgoing').where('state', 'in', ['open', 'answered', 'closed']).where('project_id', 'in', projects.map(toBin)).orderBy('raised_on', 'desc').limit(500).execute();
    const out: Row[] = [];
    for (const r of rows) if ((await this.eng.settings(db, fromBin(r.project_id))).externalReview) out.push(r);
    const t = today();
    return { items: out.map((q) => { const v = this.view(q, t); return { id: v.id, number: v.number, subject: v.subject, question: v.question, proposal: v.proposal, discipline: v.discipline, priority: v.priority, dueOn: v.dueOn, state: v.state, answer: v.answer, answeredOn: v.answeredOn, overdue: v.overdue, version: v.version }; }) };
  }
  async reviewerAnswer(ctx: RequestContext, id: string, b: { answer: string; revisionNeeded?: boolean; expectedVersion: number }): Promise<void> {
    if (ctx.actor.kind !== 'user') throw denied('People answer');
    const me = ctx.actor.userId;
    const db = this.database.tenant(ctx);
    const q = await this.row(db, id);
    if (q.via !== 'pax' || q.direction !== 'outgoing' || !(await this.eng.reviewProjects(ctx)).includes(fromBin(q.project_id)) || !(await this.eng.settings(db, fromBin(q.project_id))).externalReview) throw notFound();
    if (q.state !== 'open') throw state('Not waiting for an answer');
    if (!b.answer?.trim()) throw invalid('Write the answer', ['answer']);
    await db.transaction().execute(async (trx) => {
      const u = await trx.updateTable('eng_queries').set((eb) => ({ state: 'answered', answer: b.answer.trim().slice(0, 4000), answered_on: today(), answered_by: toBin(me), revision_needed: !!b.revisionNeeded, history: this.eng.hist(q, me, 'answer', 'in PAX'), updated_by: toBin(me), version: eb('version', '+', 1) }))
        .where('id', '=', q.id).where('version', '=', b.expectedVersion).where('state', '=', 'open').executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'The query was changed meanwhile; reload');
      await this.audit.record(trx, ctx, { action: 'engineering.query.answer', objectModule: 'engineering', objectType: 'query', objectId: id, projectId: fromBin(q.project_id), changes: { number: q.number, inPax: true } });
      await this.notifications.notify(trx, { recipientUserId: this.creator(q), kind: 'engineering.query.answered', title: q.number ?? '', body: String(q.subject).slice(0, 200), link: `/eng/q/${id}` });
    });
  }
}
