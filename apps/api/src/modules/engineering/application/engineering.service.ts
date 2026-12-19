/* Engineering and document control, E-1 (ADR-089; docs/modules/ENGINEERING_DESIGN.md). The project's documents and their
   revisions (files in the documents service), the internal review on the shared approval engine, the transmittals with
   the client's answer per document, and the comment resolution sheet. The rules are the domain's (engineering.ts); this
   service stores, checks rights at the project and keeps the history. Nothing is deleted. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  activityFromDocuments, DEFAULT_CREDIT_TABLE, documentWeight, startedOn, commentTarget, completedOn, constructionUse, currentRevision, DEFAULT_DISCIPLINES, DOC_TYPES, documentProgress, nextRevCode, registerProgress, revCodeIssue, reviewStatus,
  clientCodeEffect, copyState, decisiveCode, forwardIssues, revisionCheck, deemedIssues, deemedOn, deemedRuleIssues, dueDate, codeOf, codeSetIssues, creditIssues, creditsFor, CODE_PRESETS, CREDIT_PRESETS, type CodeDef, type CreditTable, type DeemedRule,
  markIssues, type Mark, answerChange, sendDateIssues, sentLate,
  revisionTarget, submitIssues, transmittalIssues, transmittalStatus, type ClientCode, type CommentStep, type IssuePurpose, type RevFacts, type RevFormat, type RevisionState,
} from '@pax/domain';
import { hasEntitlement, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { distributeIssued } from './distribute';
import { AuthzService, CalendarService, CompanyService } from '../../company-core/public-api';
import { DocumentsService } from '../../documents/public-api';
import { IdentityService } from '../../identity/public-api';
import { OutboxService } from '../../jobs/public-api';
import { PlatformService } from '../../platform/public-api';
import { NotificationService } from '../../notification/public-api';
import { NumberingService } from '../../numbering/public-api';
import { WorkflowService } from '../../workflow/public-api';
import { ScheduleService } from '../../project-controls/public-api';

type Row = Record<string, any>;
type Step = { at: string; by: string; step: string; note: string | null };
const P = { view: 'engineering.document.view', manage: 'engineering.document.manage', approve: 'engineering.document.approve', send: 'engineering.transmittal.send' } as const;
export const REVIEW_REQUEST = 'engineering.document-review';
const day = (v: unknown) => (v === null || v === undefined ? null : String(v instanceof Date ? v.toISOString() : v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const today = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (m: string, issues: string[] = []) => new ProblemException(400, 'validation', m, {}, issues.map((x) => ({ path: 'engineering', message: x })));
const state = (m: string, issues: string[] = []) => new ProblemException(409, 'invalid-state', m, {}, issues.map((x) => ({ path: 'engineering', message: x })));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REV_OWNER = (id: string) => ({ module: 'engineering', type: 'revision', id });
const LATE_OWNER = (id: string) => ({ module: 'engineering', type: 'transmittal-late', id });
/* a document needs a code before site may use it: the client's when its approval is required, ours for a vendor's (E-2a) */
export const needsCode = (d: Row) => Boolean(d.client_approval) || !!d.package_id;

export interface Access { db: Kysely<any>; me: string; view: boolean; manage: boolean; approve: boolean; send: boolean; project: { id: string; code: string; name: string; legalEntityId: string; orgUnitId: string | null; unitId: string | null } }
/* The project's choices (research 1405/09/15): its revision format, its client code set (each code with its meaning),
   its progress credits by document type, whether new documents need the client's approval, the client's answer delay
   and the contractor's resubmission delay, in calendar or working days. */
export interface Settings { revFormat: RevFormat; codes: CodeDef[]; credits: CreditTable; clientApproval: boolean; answerDays: number; resubmitDays: number | null; workingDays: boolean; externalReview: boolean;
  /* E-2d: drawings and models are handed over as built (Iran's general conditions art. 22; on by default) */ asBuiltRequired?: boolean;
  /* E-2e: the approval the contract deems given when the client's delay passes, with its clause (off: null; owner, 1405/09/15) */ deemed?: DeemedRule | null }
const DEFAULT_SETTINGS: Settings = { revFormat: 'alpha-then-numeric', codes: [...CODE_PRESETS.pax], credits: DEFAULT_CREDIT_TABLE, clientApproval: true, answerDays: 14, resubmitDays: null, workingDays: false, externalReview: false, asBuiltRequired: true, deemed: null };
export interface DocumentInput { number: string; clientNumber?: string | null; title: string; discipline: string; docType: string; originator: 'own' | 'client' | 'vendor' | 'subcontractor'; weight?: number | null; plannedOn?: string | null; clientApproval?: boolean | null; activityId?: string | null;
  /* E-2a: a line of a vendor package's document list, with the vendor's own number */
  packageId?: string | null; vendorNumber?: string | null;
  /* E-2d: its section of the handover book (else its discipline), and whether it is handed over at all */
  handoverSection?: string | null; handoverRequired?: boolean | null }

@Injectable()
export class EngineeringService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(WorkflowService) private readonly workflow: WorkflowService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ScheduleService) private readonly schedule: ScheduleService,
    @Inject(CalendarService) private readonly calendars: CalendarService,
  ) {}
  /* the project's work calendar when its delays count working days, else none (calendar days) */
  /* shared with the vendor service (E-2a) */
  async calendarOf(db: Kysely<any>, projectId: string, settings: Settings) { return settings.workingDays ? this.calendars.forPlace(db, { projectId }) : null; }

  /* ---------------------------------------------------------------- access */
  /* shared with the vendor service (E-2a) */
  me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw denied('Documents are handled by people'); return ctx.actor.userId; }
  async access(ctx: RequestContext, projectId: string): Promise<Access> {
    const me = this.me(ctx);
    const p = await this.company.getProject(ctx, projectId);
    const scope = { projectId: p.id, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId, operationalUnitId: p.operationalUnitId ?? null } as never;
    const ok = async (perm: string) => (await this.authz.check(ctx, perm, scope)).allowed;
    const [manage, approve, send] = [await ok(P.manage), await ok(P.approve), await ok(P.send)];
    const view = manage || approve || send || (await ok(P.view));
    if (!view) throw denied('Not on this project\'s documents');
    return { db: this.database.tenant(ctx), me, view, manage, approve, send, project: { id: p.id, code: p.code, name: p.name, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId ?? null, unitId: p.operationalUnitId ?? null } };
  }
  /* shared with the vendor service (E-2a) */
  hist(r: Row | null, by: string, step: string, note: string | null): string { return JSON.stringify([...json<Step[]>(r?.history, []), { at: new Date().toISOString(), by, step, note }].slice(-120)); }
  /* shared with the vendor service (E-2a) */
  async names(ids: string[]) { const n = await this.identity.namesOf([...new Set(ids.filter((x) => UUID_RE.test(x)))]); return Object.fromEntries([...n].map(([k, v]) => [k, v.displayName ?? null])); }
  /* shared with the vendor service (E-2a) */
  async docRow(db: Kysely<any>, id: string): Promise<Row> { const r = await db.selectFrom('eng_documents').selectAll().where('id', '=', toBin(id)).executeTakeFirst(); if (!r) throw notFound(); return r; }
  /* shared with the vendor service (E-2a) */
  async revRow(db: Kysely<any>, id: string): Promise<Row> { const r = await db.selectFrom('eng_revisions').selectAll().where('id', '=', toBin(id)).executeTakeFirst(); if (!r) throw notFound(); return r; }

  /* ---------------------------------------------------------------- settings */
  async settings(db: Kysely<any>, projectId: string): Promise<Settings> {
    const r = await db.selectFrom('eng_project_settings').selectAll().where('project_id', '=', toBin(projectId)).executeTakeFirst();
    return r ? { revFormat: r.rev_format, codes: json<CodeDef[] | null>(r.code_set, null) ?? [...CODE_PRESETS.pax], credits: json<CreditTable | null>(r.credits, null) ?? DEFAULT_CREDIT_TABLE,
      clientApproval: Boolean(r.client_approval), answerDays: Number(r.answer_days), resubmitDays: r.resubmit_days === null || r.resubmit_days === undefined ? null : Number(r.resubmit_days), workingDays: Boolean(r.working_days), externalReview: Boolean(r.external_review), asBuiltRequired: r.as_built_required === undefined || r.as_built_required === null ? true : Boolean(r.as_built_required),
      deemed: r.deemed_code ? { code: r.deemed_code, clause: r.deemed_clause ?? '' } : null } : DEFAULT_SETTINGS;
  }
  async getSettings(ctx: RequestContext, projectId: string) { const a = await this.access(ctx, projectId); return { settings: await this.settings(a.db, projectId), can: { manage: a.manage } }; }
  async saveSettings(ctx: RequestContext, projectId: string, b: Settings): Promise<void> {
    const a = await this.access(ctx, projectId);
    if (!a.manage) throw denied('Managing the project\'s documents');
    if (!(Number.isInteger(b.answerDays) && b.answerDays >= 1 && b.answerDays <= 120)) throw invalid('The answer delay is 1 to 120 days');
    if (b.resubmitDays !== null && !(Number.isInteger(b.resubmitDays) && b.resubmitDays >= 1 && b.resubmitDays <= 120)) throw invalid('The resubmission delay is 1 to 120 days');
    const ci = codeSetIssues(b.codes);
    if (ci.length) throw invalid('The code set is not sound', ci.map((x) => `codes:${x}`));
    const deemed = b.deemed ? { code: String(b.deemed.code ?? ''), clause: String(b.deemed.clause ?? '').trim() } : null;
    const di = deemedRuleIssues(deemed, b.codes);
    if (di.length) throw invalid('The deemed approval needs a code that counts as approval and the contract clause', di.map((x) => `deemed:${x}`));
    const cr = [b.credits.default, ...Object.values(b.credits.byType ?? {})].flatMap((c) => (c ? creditIssues(c) : []));
    if (cr.length) throw invalid('The progress credits must stay between 0 and 1 and grow along the steps', cr.map((x) => `credits:${x}`));
    /* the revision format is fixed once a revision exists: codes already given keep their meaning */
    const cur = await this.settings(a.db, projectId);
    /* a code already given by the client keeps its meaning: such a code stays in the set */
    const used = (await a.db.selectFrom('eng_revisions as r').innerJoin('eng_documents as d', 'd.id', 'r.document_id').select(['r.client_code', 'r.vendor_code']).where('d.project_id', '=', toBin(projectId)).where((eb) => eb.or([eb('r.client_code', 'is not', null), eb('r.vendor_code', 'is not', null)])).execute()).flatMap((x) => [x.client_code, x.vendor_code].filter(Boolean) as string[]).filter((c, i, all) => all.indexOf(c) === i);
    const dropped = used.filter((c) => { const was = codeOf(cur.codes, c); const now = codeOf(b.codes, c); return !now || !was || now.proceed !== was.proceed || now.resubmit !== was.resubmit || now.approval !== was.approval || now.kind !== was.kind; });
    if (dropped.length) throw invalid('A code the client has already given keeps its meaning', dropped.map((c) => `codes:used:${c}`));
    if (cur.revFormat !== b.revFormat) {
      const any = await a.db.selectFrom('eng_revisions as r').innerJoin('eng_documents as d', 'd.id', 'r.document_id').select('r.id').where('d.project_id', '=', toBin(projectId)).executeTakeFirst();
      if (any) throw state('The revision format is fixed once the project has revisions');
    }
    await a.db.transaction().execute(async (trx) => {
      const cols = { rev_format: b.revFormat, code_set: JSON.stringify(b.codes), credits: JSON.stringify(b.credits), client_approval: b.clientApproval, answer_days: b.answerDays, resubmit_days: b.resubmitDays, working_days: b.workingDays, external_review: b.externalReview, as_built_required: b.asBuiltRequired ?? true, deemed_code: deemed?.code ?? null, deemed_clause: deemed?.clause.slice(0, 200) ?? null };
      await trx.insertInto('eng_project_settings').values({ id: toBin(uuidv7()), project_id: toBin(projectId), ...cols, created_by: toBin(a.me), updated_by: toBin(a.me) })
        .onDuplicateKeyUpdate({ ...cols, updated_by: toBin(a.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'engineering.settings.saved', objectModule: 'engineering', objectType: 'project', objectId: projectId, projectId, changes: { ...b, deemed } });
    });
  }

  /* ---------------------------------------------------------------- facts of a document's revisions */
  /* shared with the vendor service (E-2a) */
  /* F-013: the documents of a project in a period, for the monthly report (read by site): how many are kept, the
     revisions issued in the period, the client's answers received in it by code, and those still waiting for an answer */
  async periodDocuments(db: Kysely<any>, projectId: string, from: string, to: string): Promise<{ documents: number; issued: number; answered: number; byCode: Record<string, number>; waiting: number }> {
    const docs = await db.selectFrom('eng_documents').select(['id']).where('project_id', '=', toBin(projectId)).where('status', '=', 'active').execute() as Row[];
    if (!docs.length) return { documents: 0, issued: 0, answered: 0, byCode: {}, waiting: 0 };
    const revs = await db.selectFrom('eng_revisions').select(['state', 'issued_on', 'client_code', 'client_answered_on']).where('document_id', 'in', docs.map((d) => d.id)).execute() as Row[];
    const d = (v: unknown) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
    const byCode: Record<string, number> = {};
    let issued = 0; let answered = 0; let waiting = 0;
    for (const r of revs) {
      const i = d(r.issued_on); const a = d(r.client_answered_on);
      if (i && i >= from && i <= to) issued++;
      if (a && a >= from && a <= to) { answered++; if (r.client_code) byCode[r.client_code] = (byCode[r.client_code] ?? 0) + 1; }
      if (r.state === 'issued' && !a) waiting++;
    }
    return { documents: docs.length, issued, answered, byCode, waiting };
  }

  async revisionsOf(db: Kysely<any>, documentIds: Buffer[]) {
    if (!documentIds.length) return [] as Row[];
    return db.selectFrom('eng_revisions').selectAll().where('document_id', 'in', documentIds).orderBy('created_at').execute();
  }
  /* revisions waiting for the client: issued on a transmittal asking for an answer, no code yet */
  private async awaiting(db: Kysely<any>, revisionIds: Buffer[]): Promise<Map<string, string | null>> {
    if (!revisionIds.length) return new Map();
    const rows = await db.selectFrom('eng_transmittal_lines as l').innerJoin('eng_transmittals as t', 't.id', 'l.transmittal_id').select(['l.revision_id', 't.due_on', 't.purpose'])
      .where('l.revision_id', 'in', revisionIds).where('t.state', '=', 'sent').where('l.client_code', 'is', null).execute();
    return new Map(rows.filter((r) => r.purpose === 'IFR' || r.purpose === 'IFA' || r.purpose === 'IFC').map((r) => [fromBin(r.revision_id), day(r.due_on)]));
  }
  /* shared with the vendor service (E-2a) */
  /* the day a revision left draft (its internal check), else the day it was received or issued (a vendor's) */
  submittedOn(r: Row): string | null { return json<Step[]>(r.history, []).find((h) => h.step === 'submit')?.at.slice(0, 10) ?? day(r.received_on) ?? day(r.issued_on); }
  facts(r: Row): RevFacts & { clientAnsweredOn: string | null } { return { id: fromBin(r.id), code: r.code, purpose: r.purpose ?? null, state: r.state, issuedOn: day(r.issued_on), clientCode: decisiveCode(r.client_code ?? null, r.vendor_code ?? null), clientAnsweredOn: day(r.client_answered_on) }; }
  private revisionView(r: Row, waiting: Map<string, string | null>, t: string, codes: readonly CodeDef[]) {
    const f = this.facts(r);
    return { ...f, documentId: fromBin(r.document_id), description: r.description ?? null, author: fromBin(r.author_user_id), requestId: r.request_id ? fromBin(r.request_id) : null,
      transmittalId: r.transmittal_id ? fromBin(r.transmittal_id) : null, clientAnsweredOn: day(r.client_answered_on),
      vendorCode: (r.vendor_code ?? null) as ClientCode | null, reviewedOn: day(r.reviewed_on), receivedOn: day(r.received_on), resubmitDueOn: day(r.resubmit_due_on), history: json<Step[]>(r.history, []), version: Number(r.version),
      clientOwnCode: (r.client_code ?? null) as ClientCode | null, returnedOn: day(r.returned_on), clientPassedOn: day(r.client_passed_on),
      /* E-2g: a vendor's revision with the client shows the client's side, not our code */
      status: reviewStatus({ ...f, clientCode: waiting.has(f.id) && !r.client_code ? null : f.clientCode, awaitingClient: waiting.has(f.id), dueOn: waiting.get(f.id) ?? null }, t, codes) };
  }

  /* ---------------------------------------------------------------- the record of each approval (signature infrastructure) */
  /* Who decided what, when, how, and on exactly which files (their SHA-256 from the documents service). 'session': the
     person in their own PAX session; 'recorded': someone recorded it for them (an answer received by letter); a later
     'certificate' method adds a licensed authority's certificate without changing this record. */
  /* shared with the vendor service (E-2a) */
  async sign(db: Kysely<any>, x: { projectId: string; type: 'revision-approval' | 'client-answer' | 'vendor-review' | 'late-send'; objectId: string; revisionId: string; signer: string; method: 'session' | 'recorded'; statement: string }): Promise<void> {
    const files = await this.documents.list(db, REV_OWNER(x.revisionId), 'attachment');
    const digests = files.length ? await this.documents.integrityOf(db, files.map((f) => f.id)) : {};
    await db.insertInto('eng_signatures').values({ id: toBin(uuidv7()), project_id: toBin(x.projectId), object_type: x.type, object_id: toBin(x.objectId), revision_id: toBin(x.revisionId), signer_user_id: toBin(x.signer), method: x.method,
      statement: x.statement.slice(0, 200), files: JSON.stringify(files.map((f) => ({ id: f.id, name: f.name, sha256: digests[f.id]?.sha256 ?? null }))), certificate: null, signed_at: new Date().toISOString().slice(0, 23).replace('T', ' '), created_by: toBin(x.signer), updated_by: toBin(x.signer) }).execute();
  }
  /* shared with the vendor service (E-2a) */
  async signaturesOf(db: Kysely<any>, revisionIds: Buffer[]) {
    if (!revisionIds.length) return [] as { revisionId: string; type: string; signer: string; method: string; statement: string; at: string; files: { name: string; sha256: string | null }[] }[];
    const rows = await db.selectFrom('eng_signatures').selectAll().where('revision_id', 'in', revisionIds).orderBy('signed_at').execute();
    return rows.map((s) => ({ revisionId: fromBin(s.revision_id), type: s.object_type as string, signer: fromBin(s.signer_user_id), method: s.method as string, statement: s.statement as string, at: `${String(s.signed_at instanceof Date ? s.signed_at.toISOString() : s.signed_at).replace(' ', 'T').slice(0, 23)}Z`, files: json<{ name: string; sha256: string | null }[]>(s.files, []) }));
  }

  /* ---------------------------------------------------------------- the client's or consultant's reviewer in PAX */
  /* The owner's option (1405/09/15): a project may let the client's or consultant's people answer in PAX. They hold only
     engineering.external.review on the project and see only the transmittals sent to them in PAX, the revisions on them
     with their files and the client's own comments: never the register, drafts, internal comments or other projects. */
  /* shared with the query service (E-2b) */
  async reviewProjects(ctx: RequestContext): Promise<string[]> {
    const f = await this.authz.scopeFilter(ctx, 'engineering.external.review');
    return f.none ? [] : f.projectIds;
  }
  private async reviewTransmittalRow(ctx: RequestContext, id: string): Promise<{ db: Kysely<any>; me: string; t: Row }> {
    const me = this.me(ctx);
    const db = this.database.tenant(ctx);
    const t = await db.selectFrom('eng_transmittals').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!t || t.via !== 'pax' || t.state === 'draft' || t.state === 'cancelled' || !(await this.reviewProjects(ctx)).includes(fromBin(t.project_id))) throw notFound();
    if (!(await this.settings(db, fromBin(t.project_id))).externalReview) throw notFound();
    return { db, me, t };
  }
  async myReviews(ctx: RequestContext) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    const projects = await this.reviewProjects(ctx);
    if (!projects.length) return { items: [] };
    const rows = await db.selectFrom('eng_transmittals').selectAll().where('via', '=', 'pax').where('state', 'in', ['sent', 'answered']).where('project_id', 'in', projects.map(toBin)).orderBy('sent_on', 'desc').limit(500).execute();
    const open: Row[] = [];
    for (const r of rows) if ((await this.settings(db, fromBin(r.project_id))).externalReview) open.push(r);
    const ls = await this.lines(db, open.map((r) => r.id));
    const t = today();
    return { items: open.map((r) => this.transmittalView(r, ls, t)) };
  }
  async reviewTransmittal(ctx: RequestContext, id: string) {
    const { db, t } = await this.reviewTransmittalRow(ctx, id);
    const ls = await this.lines(db, [t.id]);
    const files: Record<string, unknown[]> = {};
    for (const l of ls) files[fromBin(l.revision_id)] = await this.documents.list(db, REV_OWNER(fromBin(l.revision_id)), 'attachment');
    const comments = ls.length ? await db.selectFrom('eng_comments').selectAll().where('revision_id', 'in', ls.map((l) => l.revision_id)).where('source', '!=', 'internal').orderBy('created_at').execute() : [];
    const p = await db.selectFrom('core_projects').select(['code', 'name']).where('id', '=', t.project_id).executeTakeFirst();
    return { project: { id: fromBin(t.project_id), code: p?.code ?? '', name: p?.name ?? '' }, codes: (await this.settings(db, fromBin(t.project_id))).codes, transmittal: this.transmittalView(t, ls, today()), files, comments: comments.map((c) => this.commentView(c)) };
  }
  async reviewFile(ctx: RequestContext, transmittalId: string, revisionId: string, fileId: string) {
    const { db, t } = await this.reviewTransmittalRow(ctx, transmittalId);
    const on = await db.selectFrom('eng_transmittal_lines').select('id').where('transmittal_id', '=', t.id).where('revision_id', '=', toBin(revisionId)).executeTakeFirst();
    if (!on) throw notFound();
    return this.documents.read(ctx, fileId, REV_OWNER(revisionId));
  }
  /* the reviewer answers in their own session: the same rules as a recorded answer, signed 'session' */
  async reviewAnswer(ctx: RequestContext, id: string, b: { lines: { lineId: string; code: ClientCode; comment?: string | null; marks?: { text: string; mark: Mark }[] }[]; expectedVersion: number }): Promise<void> {
    const { db, me, t } = await this.reviewTransmittalRow(ctx, id);
    const projectId = fromBin(t.project_id);
    /* E-2j: each box is on a drawing of the revision on that line */
    const ls = await this.lines(db, [t.id]);
    for (const l of b.lines) {
      if (!l.marks?.length) continue;
      const line = ls.find((x) => fromBin(x.id) === l.lineId);
      if (!line) throw invalid('A line of another transmittal', ['line']);
      const files = (await this.documents.list(db, REV_OWNER(fromBin(line.revision_id)), 'attachment')).map((f) => ({ id: f.id, name: f.name, mime: f.mime }));
      const issues = [...new Set(l.marks.flatMap((m) => markIssues(m.mark, files)))];
      if (issues.length) throw invalid('The place on the sheet is not right', issues.map((x) => `mark:${x}`));
    }
    const comments = b.lines.flatMap((l) => [...(l.comment?.trim() ? [{ lineId: l.lineId, text: l.comment.trim(), mark: null }] : []), ...(l.marks ?? []).map((m) => ({ lineId: l.lineId, text: m.text.trim(), mark: m.mark }))]);
    await db.transaction().execute(async (trx) => {
      await this.applyAnswer(trx, ctx, t, projectId, b.lines.map((l) => ({ lineId: l.lineId, code: l.code, answeredOn: today(), ref: null })), comments, me, 'session', b.expectedVersion);
    });
  }

  /* ---------------------------------------------------------------- the schedule (ADR-089) */
  /* a document drives a leaf activity of its own project's schedule */
  private async checkActivity(db: Kysely<any>, projectId: string, activityId: string | null | undefined, ctx: RequestContext): Promise<Buffer | null> {
    if (!activityId) return null;
    if (!(await this.withSchedule(ctx))) throw invalid('This company has no project controls: a document drives no activity', ['activity']);
    const ok = (await this.schedule.linkableActivities(db, projectId)).some((x) => x.id === activityId);
    if (!ok) throw invalid('Choose an activity of this project\'s schedule (not a summary or a milestone)', ['activity']);
    return toBin(activityId);
  }
  /* The activities these documents drive get their progress again from all their documents, in the same transaction
     (the outbox delivers it to project controls once committed); an activity left with no document is given back. */
  async withSchedule(ctx: RequestContext): Promise<boolean> {
    const snap = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null;
    return !!snap && hasEntitlement(snap, 'project-controls');
  }
  async progress(db: Kysely<any>, ctx: RequestContext, projectId: string, activityIds: (string | null)[], actorId: string): Promise<void> {
    if (!(await this.withSchedule(ctx))) return;
    const ids = [...new Set(activityIds.filter((x): x is string => !!x))];
    if (!ids.length) return;
    const settings = await this.settings(db, projectId);
    const docs = await db.selectFrom('eng_documents').selectAll().where('project_id', '=', toBin(projectId)).where('activity_id', 'in', ids.map(toBin)).execute();
    const revs = await this.revisionsOf(db, docs.map((d) => d.id));
    const items: { activityId: string; percent: number; actualStart: string | null; actualFinish: string | null; detail: { number: string; title: string; rev: string | null; progress: number; weight: number | null; cancelled: boolean }[] }[] = []; const released: string[] = [];
    for (const aid of ids) {
      const mine = docs.filter((d) => d.activity_id && fromBin(d.activity_id) === aid);
      const each = mine.map((d) => {
        const rs = revs.filter((r) => Buffer.compare(r.document_id, d.id) === 0);
        const f = rs.map((r) => this.facts(r));
        const cr = creditsFor(settings.credits, d.doc_type);
        return { d, cur: f.filter((x) => x.state !== 'cancelled').at(-1) ?? null, v: { weight: documentWeight({ weight: d.weight === null ? null : Number(d.weight), docType: d.doc_type }, settings.credits.typeHours).weight, progress: documentProgress(f, cr, settings.codes), startedOn: startedOn(rs.map((r) => ({ state: r.state, submittedOn: this.submittedOn(r) }))), completedOn: completedOn(f, cr, settings.codes), cancelled: d.status === 'cancelled' } };
      });
      const v = activityFromDocuments(each.map((x) => x.v));
      /* what project controls sees before approving: each document, its latest revision and its own progress */
      if (v) items.push({ activityId: aid, ...v, detail: each.map((x) => ({ number: String(x.d.number), title: String(x.d.title), rev: x.cur?.code ?? null, progress: x.v.cancelled ? 0 : x.v.progress, weight: x.v.weight, cancelled: x.v.cancelled })) });
      else released.push(aid);
    }
    await this.outbox.publish(db, ctx, { type: 'engineering.progress.reported', aggregateType: 'project', aggregateId: projectId, payload: { projectId, reportDate: today(), items, released, actorId, ref: null } });
  }
  /* the activities a document may drive, for the register's form */
  async activities(ctx: RequestContext, projectId: string) {
    const a = await this.access(ctx, projectId);
    /* modules stay independent: without project controls there is nothing to link to (the owner, 1405/09/15) */
    if (!(await this.withSchedule(ctx))) return { items: [], schedule: false };
    return { items: await this.schedule.linkableActivities(a.db, projectId), schedule: true };
  }

  /* ---------------------------------------------------------------- the register (MDR) */
  async register(ctx: RequestContext, projectId: string) {
    const a = await this.access(ctx, projectId);
    const t = today();
    const docs = await a.db.selectFrom('eng_documents').selectAll().where('project_id', '=', toBin(projectId)).orderBy('discipline').orderBy('number').execute();
    const revs = await this.revisionsOf(a.db, docs.map((d) => d.id));
    const waiting = await this.awaiting(a.db, revs.map((r) => r.id));
    const open = docs.length ? await a.db.selectFrom('eng_comments').select(['document_id']).select((eb) => eb.fn.countAll().as('n')).where('document_id', 'in', docs.map((d) => d.id)).where('state', '!=', 'closed').groupBy('document_id').execute() : [];
    const settings = await this.settings(a.db, projectId);
    const cal = settings.resubmitDays ? await this.calendarOf(a.db, projectId, settings) : null;
    const items = docs.map((d) => {
      const mine = revs.filter((r) => Buffer.compare(r.document_id, d.id) === 0);
      const facts = mine.map((r) => this.facts(r));
      const last = mine.at(-1) ?? null;
      const cur = currentRevision(facts);
      return {
        id: fromBin(d.id), number: d.number as string, clientNumber: (d.client_number ?? null) as string | null, vendorNumber: (d.vendor_number ?? null) as string | null, packageId: d.package_id ? fromBin(d.package_id) : null, handoverSection: (d.handover_section ?? null) as string | null, handoverRequired: d.handover_required === undefined ? true : Boolean(d.handover_required), activityId: d.activity_id ? fromBin(d.activity_id) : null, title: d.title as string, discipline: d.discipline as string, docType: d.doc_type as string, originator: d.originator as string,
        weight: d.weight === null ? null : Number(d.weight), plannedOn: day(d.planned_on), clientApproval: Boolean(d.client_approval), status: d.status as 'active' | 'cancelled', cancelReason: d.cancel_reason ?? null,
        /* the weight used (budget hours, the type's standard hours, else 1 with a warning) */
        weightUsed: documentWeight({ weight: d.weight === null ? null : Number(d.weight), docType: d.doc_type }, settings.credits.typeHours),
        current: cur ? { id: cur.id, code: cur.code, purpose: cur.purpose, clientCode: cur.clientCode, issuedOn: cur.issuedOn } : null,
        latest: last ? this.revisionView(last, waiting, t, settings.codes) : null,
        progress: d.status === 'cancelled' ? 0 : documentProgress(facts, creditsFor(settings.credits, d.doc_type), settings.codes),
        late: d.status === 'active' && !!d.planned_on && day(d.planned_on)! < t && !facts.some((r) => r.state === 'issued' || r.state === 'superseded'),
        openComments: Number(open.find((o) => Buffer.compare(o.document_id, d.id) === 0)?.n ?? 0),
        /* the contractor's resubmission is due this day (the client asked for a new revision and none is written yet) */
        resubmitDue: (() => { const lf = last ? this.facts(last) : null; return settings.resubmitDays && lf?.clientCode && lf.clientAnsweredOn && clientCodeEffect(lf.clientCode, settings.codes) === 'resubmit' ? dueDate(lf.clientAnsweredOn, settings.resubmitDays, cal) : null; })(),
        construction: constructionUse(facts, needsCode(d), settings.codes), version: Number(d.version),
      };
    });
    return { project: a.project, settings, items, disciplines: [...new Set([...DEFAULT_DISCIPLINES, ...items.map((i) => i.discipline)])], docTypes: DOC_TYPES, can: { manage: a.manage, approve: a.approve, send: a.send } };
  }

  private checkDoc(b: DocumentInput): void {
    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/.test(b.number.trim())) throw invalid('The document number is letters, digits and . _ / -');
    if (!b.title.trim()) throw invalid('Give the document a title');
    if (!/^[A-Z]{2,10}$/.test(b.discipline)) throw invalid('The discipline is a code of 2 to 10 capital letters');
    if (!(DOC_TYPES as readonly string[]).includes(b.docType)) throw invalid('Unknown document type');
    if (b.weight !== null && b.weight !== undefined && !(b.weight > 0 && b.weight <= 100000)) throw invalid('The weight is positive');
    if (b.plannedOn && !/^\d{4}-\d{2}-\d{2}$/.test(b.plannedOn)) throw invalid('Give a valid planned date');
    if (b.vendorNumber && b.vendorNumber.trim().length > 80) throw invalid('The vendor\'s number is at most 80 characters');
    if (b.handoverSection && b.handoverSection.trim().length > 40) throw invalid('The handover section is at most 40 characters', ['handover-section']);
    if (b.packageId && b.originator !== 'vendor' && b.originator !== 'subcontractor') throw invalid('A package document is the vendor\'s or the subcontractor\'s', ['originator']);
  }
  async createDocument(ctx: RequestContext, projectId: string, b: DocumentInput): Promise<{ id: string }> {
    const a = await this.access(ctx, projectId);
    if (!a.manage) throw denied('Registering documents');
    this.checkDoc(b);
    const settings = await this.settings(a.db, projectId);
    /* a VDRL line: the package is of this project */
    if (b.packageId && !(await a.db.selectFrom('eng_packages').select('id').where('id', '=', toBin(b.packageId)).where('project_id', '=', toBin(projectId)).executeTakeFirst())) throw invalid('A package of another project', ['package']);
    const id = uuidv7();
    await a.db.transaction().execute(async (trx) => {
      try {
        await trx.insertInto('eng_documents').values({ id: toBin(id), project_id: toBin(projectId), number: b.number.trim(), client_number: b.clientNumber?.trim() || null, package_id: b.packageId ? toBin(b.packageId) : null, vendor_number: b.vendorNumber?.trim() || null, handover_section: b.handoverSection?.trim() || null, handover_required: b.handoverRequired ?? true, activity_id: await this.checkActivity(trx, projectId, b.activityId, ctx), title: b.title.trim(), discipline: b.discipline, doc_type: b.docType, originator: b.originator,
          weight: b.weight ?? null, planned_on: b.plannedOn || null, client_approval: b.clientApproval ?? settings.clientApproval, status: 'active', history: this.hist(null, a.me, 'register', null), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      } catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'duplicate-number', 'Another document of the project has this number'); throw e; }
      await this.audit.record(trx, ctx, { action: 'engineering.document.registered', objectModule: 'engineering', objectType: 'document', objectId: id, projectId, changes: { number: b.number, discipline: b.discipline, docType: b.docType, activity: b.activityId ?? null } });
      await this.progress(trx, ctx, projectId, [b.activityId ?? null], a.me);
    });
    return { id };
  }
  /* The register from an Excel sheet (read in the browser by the domain's mdrFromRows): a preview first, then the same
     rows created in one transaction. A number already in the project is reported and left as it is (an import never
     overwrites a document), so importing the same sheet twice creates nothing the second time. */
  async importDocuments(ctx: RequestContext, projectId: string, b: { docs: (DocumentInput & { row: number; activityCode?: string | null })[]; dryRun: boolean }) {
    const a = await this.access(ctx, projectId);
    if (!a.manage) throw denied('Registering documents');
    const settings = await this.settings(a.db, projectId);
    const existing = new Set((await a.db.selectFrom('eng_documents').select('number').where('project_id', '=', toBin(projectId)).execute()).map((d) => String(d.number).toUpperCase()));
    const acts = await this.schedule.linkableActivities(a.db, projectId);
    const issues: { row: number; field: string; code: string }[] = []; const exists: string[] = []; const ready: (DocumentInput & { row: number })[] = [];
    for (const d of b.docs) {
      if (existing.has(d.number.trim().toUpperCase())) { exists.push(d.number); continue; }
      try { this.checkDoc(d); } catch { issues.push({ row: d.row, field: 'document', code: 'invalid' }); continue; }
      let activityId: string | null = null;
      if (d.activityCode) { const x = acts.find((y) => y.code.toLowerCase() === d.activityCode!.toLowerCase()); if (!x) { issues.push({ row: d.row, field: 'activity', code: 'unknown-activity' }); continue; } activityId = x.id; }
      ready.push({ ...d, activityId });
    }
    if (b.dryRun || !ready.length) return { created: [] as string[], willCreate: ready.map((d) => d.number), exists, issues };
    await a.db.transaction().execute(async (trx) => {
      for (const d of ready) {
        const id = uuidv7();
        await trx.insertInto('eng_documents').values({ id: toBin(id), project_id: toBin(projectId), number: d.number.trim(), client_number: d.clientNumber?.trim() || null, activity_id: d.activityId ? toBin(d.activityId) : null, title: d.title.trim(), discipline: d.discipline, doc_type: d.docType, originator: d.originator,
          weight: d.weight ?? null, planned_on: d.plannedOn || null, client_approval: settings.clientApproval, status: 'active', history: this.hist(null, a.me, 'import', `row ${d.row}`), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'engineering.documents.imported', objectModule: 'engineering', objectType: 'project', objectId: projectId, projectId, changes: { created: ready.length, exists: exists.length } });
      await this.progress(trx, ctx, projectId, ready.map((d) => d.activityId ?? null), a.me);
    });
    return { created: ready.map((d) => d.number), willCreate: [] as string[], exists, issues };
  }

  /* the number is fixed from the first issue: what was sent under it stays traceable */
  async updateDocument(ctx: RequestContext, id: string, b: DocumentInput & { expectedVersion: number }): Promise<void> {
    const db0 = this.database.tenant(ctx);
    const d = await this.docRow(db0, id);
    const a = await this.access(ctx, fromBin(d.project_id));
    if (!a.manage) throw denied('Editing documents');
    this.checkDoc(b);
    if (d.status !== 'active') throw state('A cancelled document is not edited');
    if (Number(d.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'The document was changed meanwhile; reload');
    if (b.number.trim() !== d.number) {
      const issued = await a.db.selectFrom('eng_revisions').select('id').where('document_id', '=', d.id).where('state', 'in', ['issued', 'superseded']).executeTakeFirst();
      if (issued) throw state('The number is fixed once the document has been issued');
    }
    await a.db.transaction().execute(async (trx) => {
      try {
        await trx.updateTable('eng_documents').set((eb) => ({ number: b.number.trim(), client_number: b.clientNumber?.trim() || null, vendor_number: b.vendorNumber === undefined ? d.vendor_number : b.vendorNumber?.trim() || null, handover_section: b.handoverSection === undefined ? d.handover_section : b.handoverSection?.trim() || null, handover_required: b.handoverRequired === undefined || b.handoverRequired === null ? d.handover_required : b.handoverRequired, activity_id: b.activityId === undefined ? d.activity_id : null, title: b.title.trim(), discipline: b.discipline, doc_type: b.docType, originator: b.originator, weight: b.weight ?? null, planned_on: b.plannedOn || null,
          client_approval: b.clientApproval ?? Boolean(d.client_approval), history: this.hist(d, a.me, 'edit', null), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', d.id).where('version', '=', b.expectedVersion).execute();
      } catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'duplicate-number', 'Another document of the project has this number'); throw e; }
      if (b.activityId !== undefined) await trx.updateTable('eng_documents').set({ activity_id: await this.checkActivity(trx, a.project.id, b.activityId, ctx) }).where('id', '=', d.id).execute();
      await this.audit.record(trx, ctx, { action: 'engineering.document.edited', objectModule: 'engineering', objectType: 'document', objectId: id, projectId: a.project.id, changes: { number: b.number, title: b.title, activity: b.activityId ?? null } });
      await this.progress(trx, ctx, a.project.id, [d.activity_id ? fromBin(d.activity_id) : null, b.activityId ?? null], a.me);
    });
  }
  async cancelDocument(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const db0 = this.database.tenant(ctx);
    const d = await this.docRow(db0, id);
    const a = await this.access(ctx, fromBin(d.project_id));
    if (!a.manage) throw denied('Cancelling documents');
    if (d.status !== 'active') throw state('Already cancelled');
    const busy = await a.db.selectFrom('eng_revisions').select('id').where('document_id', '=', d.id).where('state', '=', 'in-review').executeTakeFirst();
    if (busy) throw state('A revision is in review: cancel or finish it first');
    await a.db.transaction().execute(async (trx) => {
      /* DEF-095: only while still active (two cancels at once: the second is told) */
      const u = await trx.updateTable('eng_documents').set((eb) => ({ status: 'cancelled', cancel_reason: reason, history: this.hist(d, a.me, 'cancel', reason), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', d.id).where('status', '=', 'active').executeTakeFirst();
      if (Number(u?.numUpdatedRows ?? 0) !== 1) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile; reload');
      await this.audit.record(trx, ctx, { action: 'engineering.document.cancelled', objectModule: 'engineering', objectType: 'document', objectId: id, projectId: a.project.id, changes: { reason } });
      await this.progress(trx, ctx, a.project.id, [d.activity_id ? fromBin(d.activity_id) : null], a.me);
    });
  }

  /* one document: its revisions with their files and comments, its transmittals */
  async document(ctx: RequestContext, id: string) {
    const db0 = this.database.tenant(ctx);
    const d = await this.docRow(db0, id);
    const a = await this.access(ctx, fromBin(d.project_id));
    const t = today();
    const revs = await this.revisionsOf(a.db, [d.id]);
    const waiting = await this.awaiting(a.db, revs.map((r) => r.id));
    const comments = await a.db.selectFrom('eng_comments').selectAll().where('document_id', '=', d.id).orderBy('created_at').execute();
    const lines = await a.db.selectFrom('eng_transmittal_lines as l').innerJoin('eng_transmittals as tr', 'tr.id', 'l.transmittal_id').select(['tr.id', 'tr.number', 'tr.purpose', 'tr.state', 'tr.sent_on', 'tr.due_on', 'tr.recipient', 'l.revision_id', 'l.client_code', 'l.answered_on', 'l.answer_ref'])
      .where('l.document_id', '=', d.id).orderBy('tr.created_at').execute();
    const files = new Map<string, unknown[]>();
    for (const r of revs) files.set(fromBin(r.id), await this.documents.list(a.db, REV_OWNER(fromBin(r.id)), 'attachment'));
    const facts = revs.map((r) => this.facts(r));
    const settings = await this.settings(a.db, a.project.id);
    const people = [...(await this.signaturesOf(a.db, revs.map((r) => r.id))).map((x) => x.signer), ...revs.map((r) => fromBin(r.author_user_id)), ...comments.flatMap((c) => [c.responsible_user_id ? fromBin(c.responsible_user_id) : '']), ...revs.flatMap((r) => json<Step[]>(r.history, []).map((h) => h.by)), ...json<Step[]>(d.history, []).map((h) => h.by)];
    const inReview = revs.find((r) => r.state === 'in-review' && r.request_id);
    /* E-2f: who holds which revision (controlled copies) */
    const copies = (await a.db.selectFrom('eng_copies').selectAll().where('document_id', '=', d.id).orderBy('created_at', 'desc').limit(200).execute()).map((c) => ({
      id: fromBin(c.id), revisionId: fromBin(c.revision_id), userId: c.recipient_user_id ? fromBin(c.recipient_user_id) : null, name: c.recipient_name ?? null, role: c.role as string, medium: c.medium as string, copies: c.copies === null ? null : Number(c.copies),
      sentOn: day(c.sent_on), ackOn: day(c.ack_on), supersededOn: day(c.superseded_on), state: copyState({ ackOn: day(c.ack_on), supersededOn: day(c.superseded_on) }) }));
    people.push(...copies.map((c) => c.userId ?? ''));
    return {
      project: a.project, settings, copies,
      document: { id, number: d.number, clientNumber: d.client_number ?? null, vendorNumber: d.vendor_number ?? null, handoverSection: d.handover_section ?? null, handoverRequired: d.handover_required === undefined ? true : Boolean(d.handover_required),
        package: d.package_id ? await a.db.selectFrom('eng_packages').select(['number', 'supplier']).where('id', '=', d.package_id).executeTakeFirst().then((x) => (x ? { id: fromBin(d.package_id), number: x.number as string, supplier: x.supplier as string } : null)) : null,
        activityId: d.activity_id ? fromBin(d.activity_id) : null,
        activity: d.activity_id && (await this.withSchedule(ctx)) ? ((x) => (x ? { code: x.code, name: x.name, progress: x.progress, proposed: x.proposed } : null))((await this.schedule.linkableActivities(a.db, a.project.id)).find((x) => x.id === fromBin(d.activity_id))) : null,
        title: d.title, discipline: d.discipline, docType: d.doc_type, originator: d.originator, weight: d.weight === null ? null : Number(d.weight), plannedOn: day(d.planned_on),
        clientApproval: Boolean(d.client_approval), status: d.status, cancelReason: d.cancel_reason ?? null, history: json<Step[]>(d.history, []), version: Number(d.version) },
      revisions: revs.map((r) => ({ ...this.revisionView(r, waiting, t, settings.codes), files: files.get(fromBin(r.id)) ?? [] })),
      current: currentRevision(facts)?.id ?? null, construction: constructionUse(facts, needsCode(d), settings.codes), progress: d.status === 'cancelled' ? 0 : documentProgress(facts, creditsFor(settings.credits, d.doc_type), settings.codes),
      nextCode: nextRevCode(facts, settings.revFormat),
      comments: comments.map((c) => this.commentView(c)),
      transmittals: lines.map((l) => ({ id: fromBin(l.id), number: l.number ?? null, purpose: l.purpose, state: l.state, sentOn: day(l.sent_on), dueOn: day(l.due_on), recipient: l.recipient, revisionId: fromBin(l.revision_id), clientCode: l.client_code ?? null, answeredOn: day(l.answered_on), answerRef: l.answer_ref ?? null })),
      signatures: await this.signaturesOf(a.db, revs.map((r) => r.id)),
      /* E-2a: a vendor's revision waiting for our code (no approval request: the reviewer gives the code) */
      vendorReview: (() => { const r = revs.find((x) => x.state === 'in-review' && !x.request_id && d.package_id); return r ? { revisionId: fromBin(r.id), version: Number(r.version) } : null; })(),
      review: inReview ? { requestId: fromBin(inReview.request_id), participant: await this.workflow.isParticipant(a.db, [fromBin(inReview.request_id)], a.me) } : null,
      names: await this.names(people),
      can: { manage: a.manage && d.status === 'active', approve: a.approve, send: a.send },
    };
  }

  /* ---------------------------------------------------------------- revisions */
  async createRevision(ctx: RequestContext, documentId: string, b: { code?: string | null; description?: string | null; fileIds?: string[] }): Promise<{ id: string; code: string }> {
    const db0 = this.database.tenant(ctx);
    const d = await this.docRow(db0, documentId);
    const a = await this.access(ctx, fromBin(d.project_id));
    if (!a.manage) throw denied('Writing revisions');
    if (d.status !== 'active') throw state('A cancelled document gets no revision');
    /* a vendor's revision comes through an incoming transmittal and the holding area (E-2a) */
    if (d.package_id) throw state('A vendor document\'s revision comes through an incoming transmittal');
    const id = uuidv7();
    const code = await a.db.transaction().execute(async (trx) => {
      /* one open revision at a time: the previous one is issued or cancelled first */
      await trx.selectFrom('eng_documents').select('id').where('id', '=', d.id).forUpdate().executeTakeFirst();
      const prev = await trx.selectFrom('eng_revisions').selectAll().where('document_id', '=', d.id).orderBy('created_at').execute();
      if (prev.some((r) => r.state === 'draft' || r.state === 'in-review' || r.state === 'approved')) throw state('The document has a revision in progress: finish or cancel it first');
      const settings = await this.settings(trx, a.project.id);
      const c = b.code?.trim().toUpperCase() || nextRevCode(prev.map((r) => this.facts(r)), settings.revFormat);
      const issue = revCodeIssue(c, prev.map((r) => ({ code: r.code })));
      if (issue) throw invalid(issue === 'duplicate' ? 'This revision code was already used' : 'A revision code is 1 to 3 letters or digits', [issue]);
      await trx.insertInto('eng_revisions').values({ id: toBin(id), document_id: d.id, code: c, purpose: null, description: b.description?.trim() || null, state: 'draft', author_user_id: toBin(a.me), history: this.hist(null, a.me, 'create', null), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      if (b.fileIds?.length) await this.documents.sync(trx, ctx, REV_OWNER(id), 'attachment', b.fileIds);
      await this.audit.record(trx, ctx, { action: 'engineering.revision.created', objectModule: 'engineering', objectType: 'revision', objectId: id, projectId: a.project.id, changes: { document: d.number, code: c } });
      await this.progress(trx, ctx, a.project.id, [d.activity_id ? fromBin(d.activity_id) : null], a.me);
      return c;
    });
    return { id, code };
  }
  /* the files and the description of a revision change only while it is a draft */
  async updateRevision(ctx: RequestContext, id: string, b: { description?: string | null; fileIds: string[]; expectedVersion: number }): Promise<void> {
    const db0 = this.database.tenant(ctx);
    const r = await this.revRow(db0, id);
    const d = await this.docRow(db0, fromBin(r.document_id));
    const a = await this.access(ctx, fromBin(d.project_id));
    if (!a.manage) throw denied('Writing revisions');
    if (r.state !== 'draft') throw state('Only a draft revision is changed');
    if (Number(r.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'The revision was changed meanwhile; reload');
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('eng_revisions').set((eb) => ({ description: b.description?.trim() || null, history: this.hist(r, a.me, 'edit', null), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', r.id).where('version', '=', b.expectedVersion).execute();
      await this.documents.sync(trx, ctx, REV_OWNER(id), 'attachment', b.fileIds);
      await this.audit.record(trx, ctx, { action: 'engineering.revision.edited', objectModule: 'engineering', objectType: 'revision', objectId: id, projectId: a.project.id, changes: { files: b.fileIds.length } });
    });
  }

  /* submitted for the internal review: the shared approval engine (discipline lead, then project manager by default) */
  async submit(ctx: RequestContext, id: string, expectedVersion: number): Promise<{ state: RevisionState }> {
    const db0 = this.database.tenant(ctx);
    const r = await this.revRow(db0, id);
    const d = await this.docRow(db0, fromBin(r.document_id));
    const a = await this.access(ctx, fromBin(d.project_id));
    if (!a.manage) throw denied('Submitting revisions');
    if (revisionTarget('submit', r.state) === null) throw state('Only a draft revision is submitted');
    if (Number(r.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'The revision was changed meanwhile; reload');
    const files = (await this.documents.list(a.db, REV_OWNER(id), 'attachment')).length;
    const prev = await a.db.selectFrom('eng_revisions').select('id').where('document_id', '=', d.id).where('id', '!=', r.id).where('state', 'in', ['issued', 'superseded']).execute();
    const openBefore = prev.length ? Number((await a.db.selectFrom('eng_comments').select((eb) => eb.fn.countAll().as('n')).where('revision_id', 'in', prev.map((p) => p.id)).where('state', '=', 'open').executeTakeFirst())?.n ?? 0) : 0;
    const issues = submitIssues({ files, openCommentsBefore: openBefore });
    if (issues.length) throw invalid(issues.includes('no-file') ? 'Attach the file of the revision first' : 'Answer every comment of the previous revision first', issues);
    let next: RevisionState = 'in-review';
    await a.db.transaction().execute(async (trx) => {
      /* DEF-095: the revision locked and checked again, so two clicks at once never start two reviews */
      const now = await trx.selectFrom('eng_revisions').select(['state', 'version']).where('id', '=', r.id).forUpdate().executeTakeFirstOrThrow();
      if (now.state !== r.state || Number(now.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'The revision was changed meanwhile; reload');
      const started = await this.workflow.startRequest(trx, ctx, {
        requestType: REVIEW_REQUEST, subject: { module: 'engineering', type: 'revision', id, title: `${d.number} rev ${r.code} — ${d.title}`.slice(0, 300) },
        context: { projectId: a.project.id, legalEntityId: a.project.legalEntityId, orgUnitId: a.project.orgUnitId, operationalUnitId: null, amount: null, currency: null, fields: { discipline: d.discipline } },
      });
      next = started.state.status === 'approved' ? 'approved' : 'in-review';
      await trx.updateTable('eng_revisions').set((eb) => ({ state: next, request_id: toBin(started.requestId), history: this.hist(r, a.me, 'submit', null), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'engineering.revision.submitted', objectModule: 'engineering', objectType: 'revision', objectId: id, projectId: a.project.id, changes: { document: d.number, code: r.code } });
      await this.progress(trx, ctx, a.project.id, [d.activity_id ? fromBin(d.activity_id) : null], a.me);
    });
    return { state: next };
  }

  /* the approval engine decided: the revision follows (run by the workflow event handlers) */
  async onRequestClosed(ctx: RequestContext, subject: { module: string; type: string; id: string }): Promise<void> {
    if (subject.module !== 'engineering' || subject.type !== 'revision') return;
    const db = this.database.tenant(ctx);
    const r = await db.selectFrom('eng_revisions').selectAll().where('id', '=', toBin(subject.id)).executeTakeFirst();
    if (!r || r.state !== 'in-review' || !r.request_id) return;
    const st = (await this.workflow.statuses(db, [fromBin(r.request_id)])).get(fromBin(r.request_id));
    if (!st || st.status === 'in_progress') return;
    const step = st.status === 'approved' ? 'approve' : 'return';
    const next = revisionTarget(step, 'in-review')!;
    const ret = step === 'return' ? await this.workflow.lastReturn(db, fromBin(r.request_id)) : null;
    const trail = step === 'approve' ? await this.workflow.trail(db, fromBin(r.request_id)) : null;
    const approver = (trail as { history?: { action: string; actor: string }[] } | null)?.history?.filter((h) => h.action === 'approve').at(-1)?.actor ?? null;
    const by = ret?.actor ?? 'system';
    const u = await db.updateTable('eng_revisions').set((eb) => ({ state: next, history: this.hist(r, by, step === 'approve' ? 'approved' : st.status === 'withdrawn' ? 'withdrawn' : 'returned', ret?.reason ?? null), version: eb('version', '+', 1) }))
      .where('id', '=', r.id).where('state', '=', 'in-review').executeTakeFirst();
    if (Number(u.numUpdatedRows) !== 1) return;
    const d = await db.selectFrom('eng_documents').select(['number', 'project_id', 'activity_id']).where('id', '=', r.document_id).executeTakeFirstOrThrow();
    if (step === 'approve' && approver) await this.sign(db, { projectId: fromBin(d.project_id), type: 'revision-approval', objectId: fromBin(r.id), revisionId: fromBin(r.id), signer: approver, method: 'session', statement: `${d.number} rev ${r.code} approved` });
    await this.progress(db, ctx, fromBin(d.project_id), [d.activity_id ? fromBin(d.activity_id) : null], by === 'system' ? fromBin(r.author_user_id) : by);
    await this.notifications.notify(db, { recipientUserId: fromBin(r.author_user_id), kind: step === 'approve' ? 'engineering.revision.approved' : 'engineering.revision.returned', title: `${d.number} rev ${r.code}`,
      body: step === 'approve' ? 'Approved inside the company; ready for a transmittal' : ret?.reason ?? 'Returned', link: `/eng/doc/${fromBin(r.document_id)}` });
  }

  async cancelRevision(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const db0 = this.database.tenant(ctx);
    const r = await this.revRow(db0, id);
    const d = await this.docRow(db0, fromBin(r.document_id));
    const a = await this.access(ctx, fromBin(d.project_id));
    if (!a.manage) throw denied('Cancelling revisions');
    if (revisionTarget('cancel', r.state) === null) throw state('An issued revision is never cancelled: issue a new one');
    await a.db.transaction().execute(async (trx) => {
      if (r.state === 'in-review' && r.request_id) await this.workflow.cancelRequest(trx, ctx, fromBin(r.request_id), reason);
      /* DEF-095: only from the state it was read in */
      const u = await trx.updateTable('eng_revisions').set((eb) => ({ state: 'cancelled', history: this.hist(r, a.me, 'cancel', reason), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', r.id).where('state', '=', r.state).executeTakeFirst();
      if (Number(u?.numUpdatedRows ?? 0) !== 1) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile; reload');
      await this.audit.record(trx, ctx, { action: 'engineering.revision.cancelled', objectModule: 'engineering', objectType: 'revision', objectId: id, projectId: a.project.id, changes: { reason } });
      await this.progress(trx, ctx, a.project.id, [d.activity_id ? fromBin(d.activity_id) : null], a.me);
    });
  }

  /* a revision's file, after the project's check (a cancelled or superseded revision stays readable: it is history) */
  /* E-2c: two revisions of a document side by side: their files with their SHA-256 (the same fingerprint means the file
     did not change), and what explains the change: the later revision's description, the comments on the earlier one
     with their answers, and the technical queries whose answer asked for a new revision of this document. */
  async compare(ctx: RequestContext, documentId: string, aId: string, bId: string) {
    const d = await this.docRow(this.database.tenant(ctx), documentId);
    const a = await this.access(ctx, fromBin(d.project_id));
    const revs = await this.revisionsOf(a.db, [d.id]);
    const ra = revs.find((r) => fromBin(r.id) === aId); const rb = revs.find((r) => fromBin(r.id) === bId);
    if (!ra || !rb) throw invalid('Two revisions of this document', ['revisions']);
    const filesOf = async (r: Row) => {
      const fs = await this.documents.list(a.db, REV_OWNER(fromBin(r.id)), 'attachment');
      const dg = fs.length ? await this.documents.integrityOf(a.db, fs.map((f) => f.id)) : {};
      return fs.map((f) => ({ id: f.id, name: f.name, mime: f.mime, kind: f.kind, size: f.size, sha256: dg[f.id]?.sha256 ?? null }));
    };
    const fa = await filesOf(ra); const fb = await filesOf(rb);
    const shaA = fa.map((f) => f.sha256).filter(Boolean).sort().join(); const shaB = fb.map((f) => f.sha256).filter(Boolean).sort().join();
    const comments = await a.db.selectFrom('eng_comments').selectAll().where('revision_id', '=', ra.id).orderBy('seq').execute();
    const queries = (await a.db.selectFrom('eng_queries').select(['id', 'number', 'subject', 'answer', 'refs', 'revision_needed', 'state']).where('project_id', '=', d.project_id).where('revision_needed', '=', true).execute())
      .filter((q) => json<{ documentId: string }[]>(q.refs, []).some((r) => r.documentId === documentId));
    const view = (r: Row) => ({ id: fromBin(r.id), code: r.code as string, state: r.state as string, purpose: r.purpose ?? null, issuedOn: day(r.issued_on), description: r.description ?? null });
    return {
      project: a.project, document: { id: documentId, number: d.number as string, title: d.title as string },
      revisions: revs.filter((r) => r.state !== 'cancelled').map(view), a: { ...view(ra), files: fa }, b: { ...view(rb), files: fb },
      sameFiles: !!shaA && shaA === shaB,
      changes: { description: rb.description ?? null, comments: comments.map((c) => ({ seq: Number(c.seq), source: c.source as string, text: c.text as string, response: c.response ?? null, state: c.state as string })),
        queries: queries.map((q) => ({ id: fromBin(q.id), number: q.number as string | null, subject: q.subject as string, answer: q.answer ?? null })) },
    };
  }
  async revisionFile(ctx: RequestContext, revisionId: string, fileId: string) {
    const db0 = this.database.tenant(ctx);
    const r = await this.revRow(db0, revisionId);
    const d = await this.docRow(db0, fromBin(r.document_id));
    await this.access(ctx, fromBin(d.project_id));
    return this.documents.read(ctx, fileId, REV_OWNER(revisionId));
  }

  /* ---------------------------------------------------------------- comments (comment resolution sheet) */
  private commentView(c: Row) {
    return { id: fromBin(c.id), revisionId: fromBin(c.revision_id), documentId: fromBin(c.document_id), seq: Number(c.seq), source: c.source, text: c.text, responsible: c.responsible_user_id ? fromBin(c.responsible_user_id) : null,
      dueOn: day(c.due_on), state: c.state, response: c.response ?? null, responseKind: c.response_kind ?? null, overdue: c.state === 'open' && !!c.due_on && day(c.due_on)! < today(), history: json<Step[]>(c.history, []), mark: json<Mark | null>(c.mark, null), version: Number(c.version) };
  }
  async addComment(ctx: RequestContext, revisionId: string, b: { source: 'client' | 'consultant' | 'internal'; text: string; responsibleUserId?: string | null; dueOn?: string | null; mark?: Mark | null }): Promise<{ id: string }> {
    const db0 = this.database.tenant(ctx);
    const r = await this.revRow(db0, revisionId);
    const d = await this.docRow(db0, fromBin(r.document_id));
    const a = await this.access(ctx, fromBin(d.project_id));
    if (!(a.manage || a.approve || a.send)) throw denied('Writing comments');
    if (r.state === 'cancelled' || r.state === 'draft') throw state('Comments are written on a revision under review or issued');
    if (!b.text.trim()) throw invalid('Write the comment');
    /* E-2i: a box drawn on one of this revision's own drawings */
    if (b.mark) {
      const files = await this.documents.list(db0, REV_OWNER(revisionId), 'attachment');
      const issues = markIssues(b.mark, files.map((f) => ({ id: f.id, name: f.name, mime: f.mime })));
      if (issues.length) throw invalid('The place on the sheet is not right', issues.map((x) => `mark:${x}`));
    }
    const id = uuidv7();
    await a.db.transaction().execute(async (trx) => {
      await trx.selectFrom('eng_revisions').select('id').where('id', '=', r.id).forUpdate().executeTakeFirst();
      const last = await trx.selectFrom('eng_comments').select((eb) => eb.fn.max('seq').as('n')).where('revision_id', '=', r.id).executeTakeFirst();
      await trx.insertInto('eng_comments').values({ id: toBin(id), revision_id: r.id, document_id: r.document_id, seq: Number(last?.n ?? 0) + 1, source: b.source, text: b.text.trim(), responsible_user_id: b.responsibleUserId ? toBin(b.responsibleUserId) : null,
        due_on: b.dueOn || null, mark: b.mark ? JSON.stringify(b.mark) : null, state: 'open', history: this.hist(null, a.me, 'raise', null), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'engineering.comment.raised', objectModule: 'engineering', objectType: 'comment', objectId: id, projectId: a.project.id, changes: { document: d.number, rev: r.code, source: b.source, ...(b.mark ? { page: b.mark.page } : {}) } });
      if (b.responsibleUserId && b.responsibleUserId !== a.me) await this.notifications.notify(trx, { recipientUserId: b.responsibleUserId, kind: 'engineering.comment.assigned', title: `${d.number} rev ${r.code}`, body: b.text.trim().slice(0, 200), link: `/eng/doc/${fromBin(d.id)}` });
    });
    return { id };
  }
  async commentStep(ctx: RequestContext, id: string, b: { step: CommentStep; response?: string | null; responseKind?: 'accepted' | 'not-accepted' | null; note?: string | null; expectedVersion: number }): Promise<void> {
    const db0 = this.database.tenant(ctx);
    const c = await db0.selectFrom('eng_comments').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!c) throw notFound();
    const d = await this.docRow(db0, fromBin(c.document_id));
    const a = await this.access(ctx, fromBin(d.project_id));
    /* the author's side answers; the reviewing side closes or reopens */
    if (b.step === 'answer' ? !a.manage : !(a.approve || a.send)) throw denied(b.step === 'answer' ? 'Answering comments' : 'Closing comments');
    const next = commentTarget(b.step, c.state);
    if (!next) throw state(`"${b.step}" is not possible from "${c.state}"`);
    if (Number(c.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'The comment was changed meanwhile; reload');
    if (b.step === 'answer' && (!b.response?.trim() || !b.responseKind)) throw invalid('Give the answer and whether it is accepted');
    if (b.step === 'answer' && b.responseKind === 'not-accepted' && (b.response?.trim().length ?? 0) < 10) throw invalid('Say why the comment is not accepted');
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('eng_comments').set((eb) => ({ state: next, ...(b.step === 'answer' ? { response: b.response!.trim(), response_kind: b.responseKind } : {}), history: this.hist(c, a.me, b.step, b.note?.trim() || null), updated_by: toBin(a.me), version: eb('version', '+', 1) }))
        .where('id', '=', c.id).where('version', '=', b.expectedVersion).execute();
      await this.audit.record(trx, ctx, { action: `engineering.comment.${b.step}`, objectModule: 'engineering', objectType: 'comment', objectId: id, projectId: a.project.id, changes: { from: c.state, to: next } });
    });
  }
  /* the comment register of the project: every comment with its document */
  async comments(ctx: RequestContext, projectId: string) {
    const a = await this.access(ctx, projectId);
    const rows = await a.db.selectFrom('eng_comments as c').innerJoin('eng_documents as d', 'd.id', 'c.document_id').innerJoin('eng_revisions as r', 'r.id', 'c.revision_id').selectAll('c').select(['d.number as doc_number', 'd.title as doc_title', 'r.code as rev_code'])
      .where('d.project_id', '=', toBin(projectId)).orderBy('c.created_at', 'desc').limit(2000).execute();
    return { items: rows.map((c) => ({ ...this.commentView(c), documentNumber: c.doc_number as string, documentTitle: c.doc_title as string, revisionCode: c.rev_code as string })), names: await this.names(rows.map((c) => (c.responsible_user_id ? fromBin(c.responsible_user_id) : ''))), can: { manage: a.manage, close: a.approve || a.send } };
  }

  /* ---------------------------------------------------------------- transmittals */
  private transmittalView(t: Row, lines: Row[], td: string, rule: DeemedRule | null = null) {
    const ls = lines.filter((l) => Buffer.compare(l.transmittal_id, t.id) === 0).map((l) => ({ id: fromBin(l.id), documentId: fromBin(l.document_id), revisionId: fromBin(l.revision_id), number: l.doc_number as string, title: l.doc_title as string, code: l.rev_code as string,
      sheets: l.sheets === null ? null : Number(l.sheets), copies: l.copies === null ? null : Number(l.copies), clientCode: (l.client_code ?? null) as ClientCode | null, answeredOn: day(l.answered_on), answerRef: l.answer_ref ?? null,
      /* E-2e: answered by the passing of the delay; or may be, today */
      deemed: Boolean(l.deemed), deemable: deemedIssues({ rule, kind: (t.kind ?? 'issue') as 'issue' | 'return', state: t.state, purpose: t.purpose, dueOn: day(t.due_on), clientCode: l.client_code ?? null }, td).length === 0 }));
    const st = transmittalStatus({ state: t.state, dueOn: day(t.due_on), lines: ls.map((l) => ({ documentId: l.documentId, revisionId: l.revisionId, clientCode: l.clientCode })) }, td);
    return { id: fromBin(t.id), number: t.number ?? null, kind: (t.kind ?? 'issue') as 'issue' | 'return', packageId: t.package_id ? fromBin(t.package_id) : null, recipient: t.recipient, via: t.via, purpose: t.purpose as IssuePurpose, note: t.note ?? null, state: t.state, sentOn: day(t.sent_on), dueOn: day(t.due_on), lines: ls, ...st, history: json<Step[]>(t.history, []), lateSend: json<Step[]>(t.history, []).find((h) => h.step === 'send-late')?.note ?? null, version: Number(t.version) };
  }
  private async lines(db: Kysely<any>, ids: Buffer[]) {
    if (!ids.length) return [] as Row[];
    return db.selectFrom('eng_transmittal_lines as l').innerJoin('eng_documents as d', 'd.id', 'l.document_id').innerJoin('eng_revisions as r', 'r.id', 'l.revision_id').selectAll('l').select(['d.number as doc_number', 'd.title as doc_title', 'r.code as rev_code'])
      .where('l.transmittal_id', 'in', ids).orderBy('d.number').execute();
  }
  async transmittals(ctx: RequestContext, projectId: string) {
    const a = await this.access(ctx, projectId);
    const rows = await a.db.selectFrom('eng_transmittals').selectAll().where('project_id', '=', toBin(projectId)).orderBy('created_at', 'desc').execute();
    const ls = await this.lines(a.db, rows.map((r) => r.id));
    /* the revisions ready to go: approved inside the company, not yet on a transmittal */
    const ready = await a.db.selectFrom('eng_revisions as r').innerJoin('eng_documents as d', 'd.id', 'r.document_id').select(['r.id', 'r.code', 'd.id as doc_id', 'd.number', 'd.title'])
      .where('d.project_id', '=', toBin(projectId)).where('d.status', '=', 'active').where('d.package_id', 'is', null).where('r.state', '=', 'approved').orderBy('d.number').execute();
    const t = today();
    const settings = await this.settings(a.db, projectId);
    /* E-2g: vendor documents we let proceed, which the client also reviews, not yet sent on */
    const vendorRevs = await a.db.selectFrom('eng_revisions as r').innerJoin('eng_documents as d', 'd.id', 'r.document_id').innerJoin('eng_packages as p', 'p.id', 'd.package_id')
      .select(['r.id', 'r.code', 'r.state', 'r.vendor_code', 'd.id as doc_id', 'd.number', 'd.title', 'd.client_approval', 'p.number as pkg']).where('d.project_id', '=', toBin(projectId)).where('d.status', '=', 'active')
      .where('r.vendor_code', 'is not', null).where('r.state', 'in', ['approved', 'issued']).orderBy('d.number').execute();
    const vendorReady = [];
    for (const r of vendorRevs) if (!forwardIssues({ vendor: true, clientReview: Boolean(r.client_approval), state: r.state, ourCode: r.vendor_code, forwarded: await this.forwarded(a.db, r.id, null) }, settings.codes).length)
      vendorReady.push({ revisionId: fromBin(r.id), documentId: fromBin(r.doc_id), number: r.number as string, title: r.title as string, code: r.code as string, vendor: { package: r.pkg as string, code: r.vendor_code as string } });
    return { items: rows.map((r) => this.transmittalView(r, ls, t, settings.deemed ?? null)), ready: [...ready.map((r) => ({ revisionId: fromBin(r.id), documentId: fromBin(r.doc_id), number: r.number as string, title: r.title as string, code: r.code as string, vendor: null })), ...vendorReady],
      settings, can: { send: a.send } };
  }
  async transmittal(ctx: RequestContext, id: string) {
    const db0 = this.database.tenant(ctx);
    const t = await db0.selectFrom('eng_transmittals').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!t) throw notFound();
    const a = await this.access(ctx, fromBin(t.project_id));
    const settings = await this.settings(a.db, a.project.id);
    return { project: a.project, codes: settings.codes, deemed: settings.deemed ?? null, transmittal: this.transmittalView(t, await this.lines(a.db, [t.id]), today(), settings.deemed ?? null), names: await this.names(json<Step[]>(t.history, []).map((h) => h.by)), can: { send: a.send } };
  }
  async createTransmittal(ctx: RequestContext, projectId: string, b: { recipient: string; via: 'letter' | 'email' | 'client-system' | 'hand' | 'pax'; purpose: IssuePurpose; note?: string | null; lines: { revisionId: string; sheets?: number | null; copies?: number | null }[] }): Promise<{ id: string }> {
    const a = await this.access(ctx, projectId);
    if (!a.send) throw denied('Preparing transmittals');
    if (!b.recipient.trim()) throw invalid('Name the recipient');
    const id = uuidv7();
    await a.db.transaction().execute(async (trx) => {
      await trx.insertInto('eng_transmittals').values({ id: toBin(id), project_id: toBin(projectId), number: null, recipient: b.recipient.trim(), via: b.via, purpose: b.purpose, note: b.note?.trim() || null, state: 'draft', history: this.hist(null, a.me, 'prepare', null), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.putLines(trx, a, id, b.lines);
      await this.audit.record(trx, ctx, { action: 'engineering.transmittal.prepared', objectModule: 'engineering', objectType: 'transmittal', objectId: id, projectId, changes: { recipient: b.recipient, purpose: b.purpose, lines: b.lines.length } });
    });
    return { id };
  }
  /* E-2g: a revision already on a transmittal to the client (not cancelled), other than this one */
  private async forwarded(db: Kysely<any>, revisionId: Buffer, except: string | null): Promise<boolean> {
    let q = db.selectFrom('eng_transmittal_lines as l').innerJoin('eng_transmittals as t', 't.id', 'l.transmittal_id').select('l.id').where('l.revision_id', '=', revisionId).where('t.kind', '=', 'issue').where('t.state', '!=', 'cancelled');
    if (except) q = q.where('t.id', '!=', toBin(except));
    return !!(await q.executeTakeFirst());
  }
  private async putLines(trx: Kysely<any>, a: Access, id: string, lines: { revisionId: string; sheets?: number | null; copies?: number | null }[]): Promise<void> {
    await trx.deleteFrom('eng_transmittal_lines').where('transmittal_id', '=', toBin(id)).execute();
    for (const l of lines) {
      const r = await trx.selectFrom('eng_revisions as r').innerJoin('eng_documents as d', 'd.id', 'r.document_id').select(['r.id', 'r.document_id', 'r.state', 'r.vendor_code', 'd.project_id', 'd.package_id', 'd.client_approval']).where('r.id', '=', toBin(l.revisionId)).executeTakeFirst();
      if (!r || fromBin(r.project_id) !== a.project.id) throw invalid('A revision of another project');
      /* E-2g: a vendor's document goes on to the client once our code lets the work proceed (its answer to the vendor
         goes on the package's return transmittal, E-2a) */
      if (r.package_id) {
        const issues = forwardIssues({ vendor: true, clientReview: Boolean(r.client_approval), state: r.state, ourCode: r.vendor_code ?? null, forwarded: await this.forwarded(trx, r.id, id) }, (await this.settings(trx, a.project.id)).codes);
        if (issues.length) throw invalid('A vendor document goes on to the client once our code lets the work proceed', issues.map((x) => `forward:${x}`));
      }
      try {
        await trx.insertInto('eng_transmittal_lines').values({ id: toBin(uuidv7()), transmittal_id: toBin(id), document_id: r.document_id, revision_id: r.id, sheets: l.sheets ?? null, copies: l.copies ?? null, created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      } catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw invalid('A document appears twice on the transmittal', ['duplicate-document']); throw e; }
    }
  }
  async updateTransmittal(ctx: RequestContext, id: string, b: { recipient: string; via: 'letter' | 'email' | 'client-system' | 'hand' | 'pax'; purpose: IssuePurpose; note?: string | null; lines: { revisionId: string; sheets?: number | null; copies?: number | null }[]; expectedVersion: number }): Promise<void> {
    const db0 = this.database.tenant(ctx);
    const t = await db0.selectFrom('eng_transmittals').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!t) throw notFound();
    const a = await this.access(ctx, fromBin(t.project_id));
    if (!a.send) throw denied('Preparing transmittals');
    if (t.state !== 'draft') throw state('A sent transmittal does not change');
    if (Number(t.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'The transmittal was changed meanwhile; reload');
    await a.db.transaction().execute(async (trx) => {
      /* DEF-095: the version read is the version changed */
      const u = await trx.updateTable('eng_transmittals').set((eb) => ({ recipient: b.recipient.trim(), via: b.via, purpose: b.purpose, note: b.note?.trim() || null, history: this.hist(t, a.me, 'edit', null), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', t.id).where('version', '=', b.expectedVersion).where('state', '=', 'draft').executeTakeFirst();
      if (Number(u?.numUpdatedRows ?? 0) !== 1) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile; reload');
      await this.putLines(trx, a, id, b.lines);
    });
  }

  /* Sending: the number from the numbering service, every revision issued with the transmittal's purpose, every earlier
     issued revision of those documents superseded, all in one transaction (two transmittals cannot issue the same
     revision: the revision row is locked and must still be "approved"). */
  async send(ctx: RequestContext, id: string, b: { sentOn: string; dueOn?: string | null; late?: { reason: string; fileIds: string[] } | null; expectedVersion: number }): Promise<{ number: string }> {
    const db0 = this.database.tenant(ctx);
    const t0 = await db0.selectFrom('eng_transmittals').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!t0) throw notFound();
    const a = await this.access(ctx, fromBin(t0.project_id));
    if (!a.send) throw denied('Sending transmittals');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.sentOn)) throw invalid('Give the date it was sent');
    const settings = await this.settings(a.db, a.project.id);
    const contractualDue = t0.purpose === 'IFR' || t0.purpose === 'IFA' ? dueDate(b.sentOn, settings.answerDays, await this.calendarOf(a.db, a.project.id, settings)) : null;
    const dueOn = b.dueOn ?? contractualDue;
    /* DEF-131 (AU E2-02): sent not later than today; due on or after it; with deemed approval, never before the contract's
       delay, so a backdated or shortened delay cannot open a deemed approval at once */
    const deemedOn = t0.kind !== 'return' && !!settings.deemed;
    const isLate = deemedOn && sentLate(b.sentOn, today());
    const dateIssues = sendDateIssues({ sentOn: b.sentOn, dueOn, today: today(), contractualDue, deemedOn, lateReason: b.late?.reason ?? null, lateEvidence: b.late?.fileIds.length ?? 0 });
    if (dateIssues.length) throw invalid(dateIssues.includes('sent-future') ? 'A transmittal is not sent on a future day' : dateIssues.some((x) => x.startsWith('sent-late')) ? 'Registered late with deemed approval on: give the reason and attach the sending evidence' : dateIssues.includes('due-before-sent') ? 'The answer is due on or after the day it is sent' : 'With deemed approval, the answer is not due before the contract\'s delay', dateIssues.map((x) => `send:${x}`));
    return a.db.transaction().execute(async (trx) => {
      const t = await trx.selectFrom('eng_transmittals').selectAll().where('id', '=', t0.id).forUpdate().executeTakeFirstOrThrow();
      if (t.state !== 'draft') throw state('Already sent');
      if (Number(t.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'The transmittal was changed meanwhile; reload');
      const ls = await trx.selectFrom('eng_transmittal_lines').selectAll().where('transmittal_id', '=', t.id).execute();
      const revs = ls.length ? await trx.selectFrom('eng_revisions').selectAll().where('id', 'in', ls.map((l) => l.revision_id)).forUpdate().execute() : [];
      const docs = ls.length ? await trx.selectFrom('eng_documents').select(['id', 'status', 'package_id', 'client_approval']).where('id', 'in', ls.map((l) => l.document_id)).execute() : [];
      if (docs.some((d) => d.status !== 'active')) throw state('A cancelled document is on the transmittal');
      /* E-2g: a vendor's revision goes on as it stands once our code lets the work proceed (approved, or already returned) */
      const vendorOk = new Set<string>();
      for (const r of revs) { const d = docs.find((x) => Buffer.compare(x.id, r.document_id) === 0); if (d?.package_id && !forwardIssues({ vendor: true, clientReview: Boolean(d.client_approval), state: r.state, ourCode: r.vendor_code ?? null, forwarded: await this.forwarded(trx, r.id, id) }, settings.codes).length) vendorOk.add(fromBin(r.id)); }
      if (t.via === 'pax' && !settings.externalReview) throw state('Sending in PAX needs the project\'s external review option');
      const issues = transmittalIssues({ lines: ls.map((l) => ({ documentId: fromBin(l.document_id), revisionState: vendorOk.has(fromBin(l.revision_id)) ? 'approved' : revs.find((r) => Buffer.compare(r.id, l.revision_id) === 0)?.state ?? 'draft' })), purpose: t.purpose, dueOn, sentOn: b.sentOn });
      if (issues.length) throw invalid('The transmittal cannot be sent', issues);
      const number = await this.numbering.next(trx, {
        documentType: 'eng.transmittal', scope: { projectId: a.project.id, operationalUnitId: null, legalEntityId: a.project.legalEntityId, orgUnitId: a.project.orgUnitId }, date: b.sentOn, vars: { PRJ: a.project.code }, owner: { module: 'engineering', type: 'transmittal', id },
        fallback: { scope: { type: 'project', id: a.project.id }, pattern: '{PRJ}-TR-{SEQ:4}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
      });
      for (const r of revs) {
        const older = await trx.selectFrom('eng_revisions').selectAll().where('document_id', '=', r.document_id).where('state', '=', 'issued').where('id', '!=', r.id).execute();
        for (const o of older) await trx.updateTable('eng_revisions').set((eb) => ({ state: 'superseded', history: this.hist(o, a.me, 'superseded', `${number} rev ${r.code}`), version: eb('version', '+', 1) })).where('id', '=', o.id).execute();
        /* a vendor's revision already returned to its vendor keeps the day it was first issued (E-2g) */
        await trx.updateTable('eng_revisions').set((eb) => ({ state: 'issued', purpose: t.purpose, issued_on: r.issued_on ?? b.sentOn, transmittal_id: t.id, history: this.hist(r, a.me, vendorOk.has(fromBin(r.id)) ? 'forward' : 'issue', number), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      }
      /* registered late: the reason and the sending evidence stay with the transmittal, its history and the signature */
      const lateNote = isLate && b.late ? `registered ${today()} for ${b.sentOn}: ${b.late.reason.trim().slice(0, 300)}` : null;
      if (lateNote) {
        await this.documents.sync(trx, ctx, LATE_OWNER(id), 'attachment', b.late!.fileIds);
        await this.sign(trx, { projectId: a.project.id, type: 'late-send', objectId: id, revisionId: fromBin(revs[0]!.id), signer: a.me, method: 'session', statement: `${number} ${lateNote}`.slice(0, 200) });
      }
      await trx.updateTable('eng_transmittals').set((eb) => ({ state: 'sent', number, sent_on: b.sentOn, due_on: dueOn, history: lateNote ? this.hist({ history: this.hist(t, a.me, 'send', null) } as Row, a.me, 'send-late', lateNote) : this.hist(t, a.me, 'send', null), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', t.id).execute();
      /* E-2f: the controlled copies the project's distribution matrix asks for, and the earlier ones superseded */
      const dist = (t.kind ?? 'issue') === 'issue' ? await distributeIssued(trx, this.notifications, { projectId: a.project.id, projectCode: a.project.code, transmittalId: id, number, purpose: t.purpose, sentOn: b.sentOn, actor: a.me,
        revisions: revs.map((r) => ({ id: r.id, documentId: r.document_id, code: r.code })) }) : { copies: 0, superseded: 0 };
      await this.audit.record(trx, ctx, { action: 'engineering.transmittal.sent', objectModule: 'engineering', objectType: 'transmittal', objectId: id, projectId: a.project.id, changes: { number, purpose: t.purpose, lines: ls.length, dueOn, ...dist } });
      const acts = ls.length ? await trx.selectFrom('eng_documents').select('activity_id').where('id', 'in', ls.map((l) => l.document_id)).execute() : [];
      await this.progress(trx, ctx, a.project.id, acts.map((x) => (x.activity_id ? fromBin(x.activity_id) : null)), a.me);
      if (t.via === 'pax') {
        const reviewers = await this.company.holdersOf(trx, 'external-reviewer', { projectId: a.project.id, legalEntityId: a.project.legalEntityId, orgUnitId: a.project.orgUnitId, operationalUnitId: null } as never);
        for (const u of reviewers) await this.notifications.notify(trx, { recipientUserId: u, kind: 'engineering.review.asked', title: number, body: `${a.project.code} — ${t.recipient}`, link: `/eng/review/${id}` });
      }
      await this.outbox.publish(trx, ctx, { type: 'engineering.revision.issued', aggregateType: 'transmittal', aggregateId: id, payload: { projectId: a.project.id, number, purpose: t.purpose, revisions: revs.map((r) => fromBin(r.id)) } });
      return { number };
    });
  }

  /* the client's answer, document by document (one code vocabulary); the transmittal is answered when every line is */
  async answer(ctx: RequestContext, id: string, b: { lines: { lineId: string; code: ClientCode; answeredOn: string; ref?: string | null; correction?: string | null }[]; comments?: { lineId: string; text: string }[]; expectedVersion: number }): Promise<void> {
    const db0 = this.database.tenant(ctx);
    const t0 = await db0.selectFrom('eng_transmittals').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!t0) throw notFound();
    const a = await this.access(ctx, fromBin(t0.project_id));
    if (!a.send) throw denied('Recording the client\'s answer');
    /* a return to a vendor carries our codes: nobody answers it (E-2a) */
    if (t0.kind === 'return') throw state('A return transmittal is not answered');
    await a.db.transaction().execute(async (trx) => { await this.applyAnswer(trx, ctx, t0, a.project.id, b.lines, b.comments ?? [], a.me, 'recorded', b.expectedVersion); });
  }
  /* E-2e (owner, 1405/09/15): the approval the project's contract deems given when the client's delay passes. Never
     automatic: document control records it, line by line, once the last day of the delay is over. The answer carries the
     project's deemed code, dated the day after the delay, the contract clause as its reference, and is signed 'recorded'
     by whoever recorded it; the line stays marked as deemed. */
  async deemedAnswer(ctx: RequestContext, id: string, b: { lineIds: string[]; expectedVersion: number }): Promise<void> {
    const db0 = this.database.tenant(ctx);
    const t0 = await db0.selectFrom('eng_transmittals').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!t0) throw notFound();
    const a = await this.access(ctx, fromBin(t0.project_id));
    if (!a.send) throw denied('Recording the client\'s answer');
    if (!Array.isArray(b.lineIds) || !b.lineIds.length) throw invalid('Choose the lines');
    const rule = (await this.settings(a.db, a.project.id)).deemed ?? null;
    await a.db.transaction().execute(async (trx) => {
      const t = await trx.selectFrom('eng_transmittals').selectAll().where('id', '=', t0.id).forUpdate().executeTakeFirstOrThrow();
      const ls = await trx.selectFrom('eng_transmittal_lines').selectAll().where('transmittal_id', '=', t.id).execute();
      const td = today();
      for (const lineId of b.lineIds) {
        const l = ls.find((y) => fromBin(y.id) === lineId);
        if (!l) throw invalid('A line of another transmittal');
        const issues = deemedIssues({ rule, kind: (t.kind ?? 'issue') as 'issue' | 'return', state: t.state, purpose: t.purpose, dueOn: day(t.due_on), clientCode: l.client_code ?? null }, td);
        if (issues.length) throw state('This line is not deemed answered', issues.map((x) => `deemed:${x}`));
      }
      const on = deemedOn(day(t.due_on)!);
      await this.applyAnswer(trx, ctx, t, a.project.id, b.lineIds.map((lineId) => ({ lineId, code: rule!.code, answeredOn: on, ref: rule!.clause.slice(0, 120) })), [], a.me, 'recorded', b.expectedVersion, rule!.clause);
    });
  }
  /* the client's answer, document by document, in the project's code set; the transmittal is answered when every line is;
     each answer is recorded with its signature (who, how, on which files) */
  private async applyAnswer(trx: Kysely<any>, ctx: RequestContext, t0: Row, projectId: string, lines: { lineId: string; code: ClientCode; answeredOn: string; ref?: string | null; correction?: string | null }[], comments: { lineId: string; text: string; mark?: Mark | null }[], actor: string, method: 'session' | 'recorded', expectedVersion: number, deemedClause: string | null = null): Promise<void> {
    if (t0.state !== 'sent' && t0.state !== 'answered') throw state('Only a sent transmittal is answered');
    const t = await trx.selectFrom('eng_transmittals').selectAll().where('id', '=', t0.id).forUpdate().executeTakeFirstOrThrow();
    if (Number(t.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'The transmittal was changed meanwhile; reload');
    const ls = await trx.selectFrom('eng_transmittal_lines').selectAll().where('transmittal_id', '=', t.id).execute();
    const { codes } = await this.settings(trx, projectId);
    for (const x of lines) {
      const l = ls.find((y) => fromBin(y.id) === x.lineId);
      if (!l) throw invalid('A line of another transmittal');
      if (!codeOf(codes, x.code)) throw invalid('This code is not one of the project\'s codes', ['code']);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(x.answeredOn) || (t.sent_on && x.answeredOn < day(t.sent_on)!)) throw invalid('The answer comes on or after the day it was sent');
      /* DEF-130 (AU E2-01): an answer is given once. The same code again changes nothing; another code is a correction with a
         reason, kept in the history and signed again; never over a code the client's reviewer signed in PAX; a deemed
         approval stands (E-2e); a cancelled document takes no answer */
      const doc = await trx.selectFrom('eng_documents').select(['status']).where('id', '=', l.document_id).executeTakeFirst();
      const signedByClient = l.client_code ? !!(await trx.selectFrom('eng_signatures').select('id').where('object_type', '=', 'client-answer').where('object_id', '=', l.id).where('method', '=', 'session').executeTakeFirst()) : false;
      const change = answerChange({ existing: (l.client_code ?? null) as ClientCode | null, next: x.code, deemed: Boolean(l.deemed), documentCancelled: doc?.status === 'cancelled', clientSigned: signedByClient, reason: x.correction ?? null });
      if (change === 'same') continue;
      if (change === 'deemed:answered') throw state('This line was deemed approved under the contract; record the client\'s remarks as comments', ['deemed:answered']);
      if (change !== 'new' && change !== 'correct') throw state(change === 'answer:client-signed' ? 'The client signed this answer in PAX: it is not corrected here' : change === 'answer:cancelled' ? 'A cancelled document takes no answer' : 'Say why the answer is corrected (at least 10 characters)', [change]);
      const correcting = change === 'correct' ? `corrected ${l.client_code}->${x.code}: ${x.correction!.trim().slice(0, 300)}` : null;
      await trx.updateTable('eng_transmittal_lines').set({ client_code: x.code, answered_on: x.answeredOn, answer_ref: x.ref?.trim() || null, answered_by: toBin(actor), updated_by: toBin(actor), ...(deemedClause ? { deemed: true } : {}) }).where('id', '=', l.id).execute();
      const r = await trx.selectFrom('eng_revisions').selectAll().where('id', '=', l.revision_id).executeTakeFirstOrThrow();
      await trx.updateTable('eng_revisions').set((eb) => ({ client_code: x.code, client_answered_on: x.answeredOn, history: this.hist(r, actor, deemedClause ? `deemed:${x.code}` : correcting ? `client-corrected:${x.code}` : `client:${x.code}`, correcting ?? (x.ref?.trim() || null)), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.sign(trx, { projectId, type: 'client-answer', objectId: fromBin(l.id), revisionId: fromBin(l.revision_id), signer: actor, method, statement: deemedClause ? `${t.number ?? ''} code ${x.code} deemed (${deemedClause})`.slice(0, 200) : correcting ? `${t.number ?? ''} ${correcting}`.slice(0, 200) : `${t.number ?? ''} code ${x.code}` });
      l.client_code = x.code;
    }
    /* the client's comments go to the comment resolution sheet of the revision */
    for (const c of comments) {
      const l = ls.find((y) => fromBin(y.id) === c.lineId);
      if (!l || !c.text.trim()) continue;
      const last = await trx.selectFrom('eng_comments').select((eb) => eb.fn.max('seq').as('n')).where('revision_id', '=', l.revision_id).executeTakeFirst();
      await trx.insertInto('eng_comments').values({ id: toBin(uuidv7()), revision_id: l.revision_id, document_id: l.document_id, seq: Number(last?.n ?? 0) + 1, source: 'client', text: c.text.trim().slice(0, 2000), mark: c.mark ? JSON.stringify(c.mark) : null, state: 'open', history: this.hist(null, actor, 'raise', t.number ?? null), created_by: toBin(actor), updated_by: toBin(actor) }).execute();
    }
    const all = ls.every((l) => l.client_code !== null && l.client_code !== undefined);
    await trx.updateTable('eng_transmittals').set((eb) => ({ state: all ? 'answered' : 'sent', history: this.hist(t, actor, 'answer', `${lines.length}`), updated_by: toBin(actor), version: eb('version', '+', 1) })).where('id', '=', t.id).execute();
    const acts = ls.length ? await trx.selectFrom('eng_documents').select('activity_id').where('id', 'in', ls.map((l) => l.document_id)).execute() : [];
    await this.progress(trx, ctx, projectId, acts.map((x) => (x.activity_id ? fromBin(x.activity_id) : null)), actor);
    await this.audit.record(trx, ctx, { action: 'engineering.transmittal.answered', objectModule: 'engineering', objectType: 'transmittal', objectId: fromBin(t.id), projectId, changes: { method, ...(deemedClause ? { deemed: deemedClause } : {}), lines: lines.map((l) => ({ line: l.lineId, code: l.code })) } });
  }
  async cancelTransmittal(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const db0 = this.database.tenant(ctx);
    const t = await db0.selectFrom('eng_transmittals').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!t) throw notFound();
    const a = await this.access(ctx, fromBin(t.project_id));
    if (!a.send) throw denied('Cancelling transmittals');
    if (t.state !== 'draft') throw state('A sent transmittal is not cancelled: what was sent stays on record');
    await a.db.transaction().execute(async (trx) => {
      /* DEF-095: only a draft, still a draft */
      const u = await trx.updateTable('eng_transmittals').set((eb) => ({ state: 'cancelled', history: this.hist(t, a.me, 'cancel', reason), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', t.id).where('state', '=', 'draft').executeTakeFirst();
      if (Number(u?.numUpdatedRows ?? 0) !== 1) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile; reload');
      await this.audit.record(trx, ctx, { action: 'engineering.transmittal.cancelled', objectModule: 'engineering', objectType: 'transmittal', objectId: id, projectId: a.project.id, changes: { reason } });
    });
  }

  /* ---------------------------------------------------------------- the module's home */
  async overview(ctx: RequestContext, projectId: string) {
    const reg = await this.register(ctx, projectId);
    const a = await this.access(ctx, projectId);
    const tr = await this.transmittals(ctx, projectId);
    const live = reg.items.filter((i) => i.status === 'active');
    const byDiscipline = [...new Set(live.map((i) => i.discipline))].sort().map((k) => {
      const xs = live.filter((i) => i.discipline === k);
      return { discipline: k, documents: xs.length, progress: registerProgress(xs.map((i) => ({ weight: i.weightUsed.weight, progress: i.progress }))) ?? 0 };
    });
    const openComments = await a.db.selectFrom('eng_comments as c').innerJoin('eng_documents as d', 'd.id', 'c.document_id').select(['c.state', 'c.due_on', 'c.responsible_user_id']).where('d.project_id', '=', toBin(projectId)).where('c.state', '!=', 'closed').execute();
    const t = today();
    const waitingMe = live.filter((i) => i.latest?.state === 'in-review' && i.latest.requestId);
    const mine = waitingMe.length ? await Promise.all(waitingMe.map(async (i) => ((await this.workflow.isParticipant(a.db, [i.latest!.requestId!], a.me)) ? i : null))) : [];
    return {
      project: reg.project,
      indicators: {
        documents: live.length, progress: registerProgress(live.map((i) => ({ weight: i.weightUsed.weight, progress: i.progress }))), unweighted: live.filter((i) => i.weightUsed.source === 'none').length, inReview: live.filter((i) => i.latest?.state === 'in-review').length,
        ready: tr.ready.length, withClient: live.filter((i) => i.latest?.status === 'with-client' || i.latest?.status === 'client-overdue').length,
        overdueAnswers: tr.items.filter((x) => x.overdue).length, late: live.filter((i) => i.late).length,
        openComments: openComments.filter((c) => c.state === 'open').length, overdueComments: openComments.filter((c) => c.state === 'open' && c.due_on && day(c.due_on)! < t).length,
        forConstruction: live.filter((i) => i.construction.usable).length,
      },
      byDiscipline,
      work: [
        /* E-2f: my copies of this project waiting for my receipt */
        ...(await a.db.selectFrom('eng_copies as c').innerJoin('eng_documents as d', 'd.id', 'c.document_id').innerJoin('eng_revisions as r', 'r.id', 'c.revision_id').select(['c.id', 'd.number', 'd.title', 'r.code'])
          .where('c.project_id', '=', toBin(projectId)).where('c.recipient_user_id', '=', toBin(a.me)).where('c.ack_on', 'is', null).where('c.superseded_on', 'is', null).limit(20).execute())
          .map((c) => ({ kind: 'copy' as const, id: fromBin(c.id), label: `${c.number} rev ${c.code}`, sub: c.title as string })),
        ...mine.filter(Boolean).map((i) => ({ kind: 'review' as const, id: i!.id, label: `${i!.number} rev ${i!.latest!.code}`, sub: i!.title })),
        ...(a.send ? tr.ready.map((r) => ({ kind: 'transmit' as const, id: r.documentId, label: `${r.number} rev ${r.code}`, sub: r.title })) : []),
        ...tr.items.filter((x) => x.overdue).map((x) => ({ kind: 'chase' as const, id: x.id, label: x.number ?? '', sub: x.recipient })),
        ...(a.manage ? openComments.filter((c) => c.state === 'open' && c.responsible_user_id && fromBin(c.responsible_user_id) === a.me).length ? [{ kind: 'comments' as const, id: projectId, label: String(openComments.filter((c) => c.state === 'open' && c.responsible_user_id && fromBin(c.responsible_user_id) === a.me).length), sub: '' }] : [] : []),
      ].slice(0, 40),
      can: reg.can,
    };
  }

  /* ---------------------------------------------------------------- the check of a printed revision (E-2h) */
  /* The QR code on a printed revision opens this, signed in: who sees the project's documents, or holds a copy of this
     document (E-2f), learns whether that revision is still the one to build from. Anyone else gets "not found": the
     code reveals nothing to a stranger. */
  async check(ctx: RequestContext, revisionId: string) {
    const me = this.me(ctx);
    const db0 = this.database.tenant(ctx);
    const r = await db0.selectFrom('eng_revisions').selectAll().where('id', '=', toBin(revisionId)).executeTakeFirst();
    if (!r) throw notFound();
    const d = await this.docRow(db0, fromBin(r.document_id));
    let view = false;
    try { view = (await this.access(ctx, fromBin(d.project_id))).view; } catch { view = false; }
    if (!view && !(await db0.selectFrom('eng_copies').select('id').where('document_id', '=', d.id).where('recipient_user_id', '=', toBin(me)).executeTakeFirst())) throw notFound();
    const revs = await this.revisionsOf(db0, [d.id]);
    const facts = revs.map((x) => this.facts(x));
    const settings = await this.settings(db0, fromBin(d.project_id));
    const verdict = d.status === 'cancelled' ? { kind: 'cancelled' as const } : revisionCheck(revisionId, facts, needsCode(d), settings.codes)!;
    const p = await db0.selectFrom('core_projects').select(['code', 'name']).where('id', '=', d.project_id).executeTakeFirst();
    /* the revision to build from instead, when this one is superseded */
    const curId = verdict.kind === 'superseded' ? currentRevision(facts)?.id ?? null : null;
    const cur = curId ? revs.find((x) => fromBin(x.id) === curId) : undefined;
    return {
      document: { id: fromBin(d.id), number: d.number as string, title: d.title as string, discipline: d.discipline as string }, project: p ? { code: p.code as string, name: p.name as string } : null,
      revision: { id: revisionId, code: r.code as string, purpose: (r.purpose ?? null) as IssuePurpose | null, issuedOn: day(r.issued_on), clientCode: decisiveCode(r.client_code ?? null, r.vendor_code ?? null) },
      verdict, current: cur ? { id: fromBin(cur.id), code: cur.code as string, issuedOn: day(cur.issued_on) } : null, codes: settings.codes, checkedAt: new Date().toISOString(), canOpen: view,
    };
  }

  /* ---------------------------------------------------------------- what site and quality build from (public-api) */
  /* The project's documents with their construction verdict: the current revision issued for construction (and approved
     by the client where required) or the reason it is not usable. No permission check: the calling module checks its
     own (site, quality), and only what this returns is shown. */
  async constructionSet(db: Kysely<any>, projectId: string): Promise<{ documentId: string; number: string; title: string; discipline: string; usable: boolean; reason: string | null; revisionId: string | null; code: string | null }[]> {
    const docs = await db.selectFrom('eng_documents').selectAll().where('project_id', '=', toBin(projectId)).where('status', '=', 'active').orderBy('number').execute();
    const revs = await this.revisionsOf(db, docs.map((d) => d.id));
    const { codes } = await this.settings(db, projectId);
    return docs.map((d) => {
      const v = constructionUse(revs.filter((r) => Buffer.compare(r.document_id, d.id) === 0).map((r) => this.facts(r)), needsCode(d), codes);
      return { documentId: fromBin(d.id), number: d.number, title: d.title, discipline: d.discipline, usable: v.usable, reason: v.usable ? null : v.reason, revisionId: v.usable ? v.revisionId : null, code: v.usable ? v.code : null };
    });
  }
  /* one document as a reference: its current revision and whether a given revision is still current */
  async reference(db: Kysely<any>, documentId: string): Promise<{ documentId: string; projectId: string; number: string; title: string; currentRevisionId: string | null; currentCode: string | null; usable: boolean } | null> {
    const d = await db.selectFrom('eng_documents').selectAll().where('id', '=', toBin(documentId)).executeTakeFirst();
    if (!d) return null;
    const facts = (await this.revisionsOf(db, [d.id])).map((r) => this.facts(r));
    const cur = currentRevision(facts);
    return { documentId, projectId: fromBin(d.project_id), number: d.number, title: d.title, currentRevisionId: cur?.id ?? null, currentCode: cur?.code ?? null, usable: constructionUse(facts, needsCode(d), (await this.settings(db, fromBin(d.project_id))).codes).usable };
  }
  async constructionFor(ctx: RequestContext, projectId: string) {
    await this.access(ctx, projectId);
    return { items: await this.constructionSet(this.database.tenant(ctx), projectId) };
  }
}
