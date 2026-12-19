/* Forms (PHASE6_PLAN 6.2 step F-1; docs/modules/forms.md). A company's forms are the ready-made templates (copied into
   frm_definitions on first use, a new version when the shipped template changes) and, from F-2, its own forms. A
   submission is checked against its pinned version by the shared engine, numbered on its first sending (D-74), approved
   on the workflow engine (request type forms.<key>) and, for forms that go to the client, sent and answered with a due
   date; an answer that asks for changes opens a new revision with the same number.
   Who sees what: one's own forms always; the approvers of a form while it is theirs to decide or after; everyone else
   with forms.submission.view on the project (or company), and personnel forms (leave, penalty, advance...) only with
   forms.personnel.view. Nobody approves his own form (the engine refuses it). */
import { FormGuards } from './guards';
import { createHash } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  CLIENT_RESULTS, FORM_TEMPLATES, canonicalJson, checkFormDefinition, formTemplate, fileIdsOf, formAmount, formRequestType, isCustomForm, prepareForm,
  type FieldError, type FormDefinition, type FormTemplate, type FormValues,
  DIR_CODE, SERIES, defaultSeries,
} from '@pax/domain';
import type { ClientAnswerBody, ClientSentBody, CreateSubmissionBody, FormStatus, RequestContext, SubmissionQuery } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { DocumentsService } from '../../documents/public-api';
import { AuthzService, CompanyService, PeopleDirectory, StructureService, applyScope } from '../../company-core/public-api';
import { IdentityService } from '../../identity/public-api';
import { OutboxService } from '../../jobs/public-api';
import { NumberingService } from '../../numbering/public-api';
import { WorkflowService } from '../../workflow/public-api';
import { LibraryService, LibraryTargets, type MaterializeInput } from '../../library/public-api';
import { ActionsService } from './actions.service';
import { PERSONNEL, codeOf, companyForms, currentForm, versionForm, type Form } from './custom';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export { PERSONNEL };
/* a definition whose versions come from the library (C-2), and one made before it whose origin could not be shown */
const LIB = 'library'; const LIB_UNKNOWN = 'library-unknown';
const hashOf = (t: FormTemplate) => createHash('sha256').update(JSON.stringify(t.definition)).digest('hex');

type Scope = { projectId: string | null; operationalUnitId: string | null; legalEntityId: string | null; orgUnitId: string | null };
type Row = Record<string, any>;

export interface SubmissionSummary {
  id: string; form: string; code: string; number: string | null; revision: number; title: string; status: FormStatus;
  projectId: string | null; operationalUnitId: string | null; createdBy: string; createdAt: string; submittedAt: string | null; decidedAt: string | null;
  stage: string | null; stageDue: string | null;
  client: { status: 'sent' | 'closed' | 'revise' | null; sentOn: string | null; dueOn: string | null; overdue: boolean; result: string | null; sentRef: string | null; answeredOn: string | null; answerRef: string | null };
  archive: { no: string | null; date: string | null };
  amount: number | null; currency: string | null; version: number;
}

@Injectable()
export class FormsService implements OnModuleInit {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(PeopleDirectory) private readonly directory: PeopleDirectory,
    @Inject(FormGuards) private readonly guards: FormGuards,
    @Inject(StructureService) private readonly structure: StructureService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(WorkflowService) private readonly workflow: WorkflowService,
    @Inject(ActionsService) private readonly actions: ActionsService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(LibraryTargets) private readonly libraryTargets: LibraryTargets,
    @Inject(LibraryService) private readonly library: LibraryService,
  ) {}

  /* ADR-054 C-2: the ready-made forms are library content; the forms engine turns an adopted version into its own */
  onModuleInit(): void {
    this.libraryTargets.register({ category: 'form', module: 'forms', payloadType: 'form@1', materialize: (trx, _ctx, actor, input) => this.materializeForm(trx, actor, input),
      /* forms still open (draft, in approval or returned) on that version of the company's definition */
      inFlight: async (db, ctx, ref, before, page) => {
        let vq = db.selectFrom('frm_versions as v').innerJoin('frm_definitions as d', 'd.id', 'v.definition_id').select('v.id').where('d.key', '=', String(ref.form)).where('v.version_no', '>=', Number(ref.version));
        if (before !== null) vq = vq.where('v.version_no', '<', before);
        const vs = await vq.execute();
        if (!vs.length) return { total: 0, items: [] };
        /* AUD-001: the register's own read policy decides what is counted and named: one's own forms, and others'
           submitted forms the reader may open (mayRead: scope permission, personnel permission, or a part in the approval) */
        const me = this.me(ctx);
        const all = await db.selectFrom('frm_submissions').selectAll().where('version_id', 'in', vs.map((v) => v.id)).where('status', 'in', ['draft', 'in_approval', 'returned']).orderBy('created_at').limit(5000).execute();
        const seen: typeof all = [];
        for (const r of all) if (r.status === 'draft' ? !!r.created_by && fromBin(r.created_by) === me : await this.mayRead(ctx, r, me)) seen.push(r);
        return { total: seen.length, items: seen.slice(page.offset, page.offset + page.limit).map((r) => ({ label: String(r.number ?? r.title), link: `/forms/${fromBin(r.id)}` })) };
      } });
  }

  /* An adopted library version becomes the next version of the company's definition of that form; what was filled in
     before keeps the version it was filled in with */
  private async materializeForm(trx: Kysely<any>, actor: string, input: MaterializeInput): Promise<{ engineKey: string; ref: Record<string, unknown> }> {
    const p = input.payload as { templateKey: string; definition: FormDefinition };
    const t = formTemplate(p.templateKey);
    if (!t) throw new ProblemException(409, 'unknown-form', 'This build has no such ready-made form');
    const issues = checkFormDefinition(p.definition);
    if (issues.length) throw new ProblemException(400, 'validation', 'The form is not valid', {}, issues.map((m) => ({ path: 'definition', message: m })));
    let d = await trx.selectFrom('frm_definitions').select(['id']).where('key', '=', t.key).forUpdate().executeTakeFirst();
    if (!d) {
      try { await trx.insertInto('frm_definitions').values({ id: toBin(uuidv7()), key: t.key, origin: 'template', template_key: t.key, template_hash: null, code: t.code, name_i18n: JSON.stringify(t.name), created_by: toBin(actor) }).execute(); }
      catch (e) { if ((e as { code?: string }).code !== 'ER_DUP_ENTRY') throw e; }
      d = await trx.selectFrom('frm_definitions').select(['id']).where('key', '=', t.key).forUpdate().executeTakeFirstOrThrow();
    }
    const last = await trx.selectFrom('frm_versions').select((eb) => eb.fn.max('version_no').as('n')).where('definition_id', '=', d.id).executeTakeFirst();
    const versionNo = Number(last?.n ?? 0) + 1;
    const vid = toBin(uuidv7());
    await trx.insertInto('frm_versions').values({ id: vid, definition_id: d.id, version_no: versionNo, schema: JSON.stringify(p.definition), published_by: toBin(actor), published_at: instant(new Date()) }).execute();
    await trx.updateTable('frm_definitions').set({ current_version_id: vid, template_hash: LIB, updated_at: instant(new Date()) }).where('id', '=', d.id).execute();
    return { engineKey: t.key, ref: { form: t.key, version: versionNo } };
  }

  private owner(id: string) { return { module: 'forms', type: 'submission', id }; }

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { if (ctx.actor.kind !== 'user') throw new ProblemException(403, 'permission-denied', 'Forms are filled in by a person'); return ctx.actor.userId; }
  private async can(ctx: RequestContext, permission: string, scope: Scope) { return (await this.authz.check(ctx, permission, scope)).allowed; }
  private scopeOf(r: Row): Scope {
    return { projectId: r.project_id ? fromBin(r.project_id) : null, operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null, legalEntityId: r.legal_entity_id ? fromBin(r.legal_entity_id) : null, orgUnitId: r.org_unit_id ? fromBin(r.org_unit_id) : null };
  }

  /* ---------- the catalogue ---------- */

  /* the ready-made forms and the company's own published, active forms (F-2) */
  async catalogue(ctx: RequestContext) {
    const shape = (t: FormTemplate, personnel: boolean, custom: boolean) => ({
      key: t.key, code: t.code, group: t.group, owner: t.owner, scope: t.scope, name: t.name, approval: t.approval, client: t.client, incoming: t.incoming ?? false,
      personnel, custom, requester: t.requester, selfService: t.selfService ?? false, stages: t.stages.map((s) => ({ key: s.key, label: s.label })), extraSignatures: t.extraSignatures ?? [],
      titleFields: t.titleFields, definition: t.definition,
    });
    const db = this.db(ctx);
    const own = await db.selectFrom('frm_definitions').select(['key', 'current_version_id']).where('origin', '=', 'custom').where('status', '=', 'active').where('current_version_id', 'is not', null).orderBy('key').execute();
    const built: Form[] = [];
    for (const d of own) built.push(await versionForm(db, d.key, d.current_version_id));
    /* C-2: the fields a member will fill in are those the server checks: the company's current version of the form,
       or, before its first use, the library's current version it will adopt; the build's own fields otherwise */
    const used = await db.selectFrom('frm_definitions as d').innerJoin('frm_versions as v', 'v.id', 'd.current_version_id').select(['d.key', 'v.schema']).where('d.origin', '=', 'template').execute();
    const mine = new Map(used.map((u) => [u.key as string, json<FormDefinition>(u.schema)]));
    const offered = await this.library.currentForms().catch(() => new Map<string, unknown>());
    const fieldsOf = (t: FormTemplate): FormDefinition => mine.get(t.key) ?? ((offered.get(`form.${t.key}`) as { definition?: FormDefinition } | undefined)?.definition) ?? t.definition;
    return [...FORM_TEMPLATES.map((t) => shape({ ...t, definition: fieldsOf(t) }, PERSONNEL.has(t.key), false)), ...built.map((f) => shape(f, f.personnel, true))];
  }

  /* the company's definition of a form, created from the template on first use; a changed template adds a version */
  private async ensureDefinition(trx: Kysely<any>, ctx: RequestContext, t: FormTemplate, actor: string): Promise<{ definitionId: Buffer; versionId: Buffer; schema: FormDefinition }> {
    if (isCustomForm(t.key)) {
      const c = await trx.selectFrom('frm_definitions').select(['id', 'current_version_id', 'status']).where('key', '=', t.key).executeTakeFirst();
      if (!c?.current_version_id || c.status !== 'active') throw notFound();
      return { definitionId: c.id, versionId: c.current_version_id, schema: await this.schemaOf(trx, c.current_version_id) };
    }
    /* the definition is locked while it is decided which version this use takes */
    const lockDef = () => trx.selectFrom('frm_definitions').select(['id', 'current_version_id', 'template_hash']).where('key', '=', t.key).forUpdate().executeTakeFirst();
    let d = await lockDef();
    if (!d) {
      /* the row first, then its lock: two first uses at the same moment wait for each other and make one version */
      try { await trx.insertInto('frm_definitions').values({ id: toBin(uuidv7()), key: t.key, origin: 'template', template_key: t.key, template_hash: null, code: t.code, name_i18n: JSON.stringify(t.name), created_by: toBin(actor) }).execute(); }
      catch (e) { if ((e as { code?: string }).code !== 'ER_DUP_ENTRY') throw e; }
      d = (await lockDef())!;
    }
    if (!d.current_version_id) {
      /* first use: the company adopts PAX's current library version of this form (recorded); a build whose library has
         no such item keeps the built-in fields, as before the library */
      await this.library.adoptOnFirstUse(trx, ctx, `form.${t.key}`);
      d = (await lockDef())!;
      if (!d.current_version_id) {
        const vid = toBin(uuidv7());
        await trx.insertInto('frm_versions').values({ id: vid, definition_id: d.id, version_no: 1, schema: JSON.stringify(t.definition), published_by: null, published_at: instant(new Date()) }).execute();
        await trx.updateTable('frm_definitions').set({ current_version_id: vid, template_hash: hashOf(t), updated_at: instant(new Date()) }).where('id', '=', d.id).execute();
        return { definitionId: d.id, versionId: vid, schema: t.definition };
      }
    } else if (d.template_hash !== LIB && d.template_hash !== LIB_UNKNOWN) {
      /* a definition made before the library: linked to PAX version 1 only when its content is exactly that version's;
         either way it is decided once, and from now on no version is ever added without the Library Manager */
      const cur = await trx.selectFrom('frm_versions').select('schema').where('id', '=', d.current_version_id).executeTakeFirstOrThrow();
      const mine = canonicalJson(json<FormDefinition>(cur.schema));
      const linked = await this.library.linkOnEvidence(trx, ctx, `form.${t.key}`, 1, t.key, (payload) => canonicalJson((payload as { definition: unknown }).definition) === mine);
      /* the library has no such item yet: decided at a later use */
      if (linked !== 'absent') await trx.updateTable('frm_definitions').set({ template_hash: linked === 'linked' ? LIB : LIB_UNKNOWN }).where('id', '=', d.id).execute();
    }
    const v = await trx.selectFrom('frm_versions').select(['id', 'schema']).where('id', '=', d!.current_version_id).executeTakeFirstOrThrow();
    return { definitionId: d!.id, versionId: v.id, schema: json<FormDefinition>(v.schema) };
  }

  private async schemaOf(db: Kysely<any>, versionId: Buffer): Promise<FormDefinition> {
    const v = await db.selectFrom('frm_versions').select('schema').where('id', '=', versionId).executeTakeFirstOrThrow();
    return json<FormDefinition>(v.schema);
  }

  /* ---------- reading ---------- */

  private async load(db: Kysely<any>, id: string, lock = false): Promise<Row> {
    let q = db.selectFrom('frm_submissions').selectAll().where('id', '=', toBin(id));
    if (lock) q = q.forUpdate();
    const r = await q.executeTakeFirst();
    if (!r) throw notFound();
    return r;
  }

  /* own, approver, or view permission on the scope (personnel forms: personnel.view) */
  private async mayRead(ctx: RequestContext, r: Row, me: string): Promise<boolean> {
    if (r.created_by && fromBin(r.created_by) === me) return true;
    const personnel = isCustomForm(r.form_key) ? (await versionForm(this.db(ctx), r.form_key, r.version_id)).personnel : PERSONNEL.has(r.form_key);
    if (await this.can(ctx, personnel ? 'forms.personnel.view' : 'forms.submission.view', this.scopeOf(r))) return true;
    return !!r.request_id && this.workflow.isParticipant(this.db(ctx), [fromBin(r.request_id)], me);
  }

  /* the approval engine decides; the form follows (also run by the workflow event handlers) */
  private async follow(db: Kysely<any>, rows: Row[]): Promise<void> {
    const open = rows.filter((r) => r.status === 'in_approval' && r.request_id);
    if (!open.length) return;
    const st = await this.workflow.statuses(db, open.map((r) => fromBin(r.request_id)));
    for (const r of open) {
      const s = st.get(fromBin(r.request_id));
      if (!s || s.status === 'in_progress') { r._stage = s?.currentStage ?? null; r._due = s?.due ?? null; continue; }
      const next: FormStatus | null = s.status === 'approved' ? 'approved' : s.status === 'rejected' ? 'rejected' : s.status === 'returned' ? 'returned' : s.status === 'withdrawn' ? 'draft' : null;
      if (!next) continue;
      const ret = next === 'returned' ? await this.workflow.lastReturn(db, fromBin(r.request_id)) : null;
      const set = { status: next, decided_at: next === 'approved' || next === 'rejected' ? (s.closedAt ?? instant(new Date())) : null, return_reason: ret?.reason ?? null };
      const u = await db.updateTable('frm_submissions').set(set).where('id', '=', r.id).where('status', '=', 'in_approval').executeTakeFirst();
      if (Number(u.numUpdatedRows) === 1) { Object.assign(r, set); if (next === 'approved') await this.actions.sync(db, r); }
    }
  }

  async onRequestClosed(ctx: RequestContext, subject: { module: string; type: string; id: string }): Promise<void> {
    if (subject.module !== 'forms' || subject.type !== 'submission' || !UUID_RE.test(subject.id)) return;
    const db = this.db(ctx);
    const rows = await db.selectFrom('frm_submissions').selectAll().where('id', '=', toBin(subject.id)).execute();
    await this.follow(db, rows);
    const r = rows[0];
    if (r && (r.status === 'approved' || r.status === 'rejected')) {
      await this.outbox.publish(db, ctx, { type: 'forms.submission.decided', aggregateType: 'submission', aggregateId: subject.id, payload: { form: r.form_key, status: r.status, projectId: r.project_id ? fromBin(r.project_id) : null } });
    }
  }

  /* ADR-058: approved requests of a form whose person and dates fall in a period (trip orders for the attendance of the
     HR module): the person field "p" and the "from"/"to" dates. Never shown to a person. */
  async approvedRanges(db: Kysely<any>, formKey: string, from: string, to: string): Promise<{ ref: string; from: string; to: string }[]> {
    const rows = await db.selectFrom('frm_submissions').select(['data']).where('form_key', '=', formKey).where('status', 'in', ['approved', 'final']).execute();
    const out: { ref: string; from: string; to: string }[] = [];
    for (const r of rows) {
      const d = json<FormValues>(r.data);
      const a = typeof d.from === 'string' ? d.from : null; const b = typeof d.to === 'string' && d.to >= (a ?? '') ? d.to : a;
      if (typeof d.p === 'string' && a && b && a <= to && b >= from) out.push({ ref: d.p, from: a, to: b });
    }
    return out;
  }

  /* F-077 (payroll): the approved requests of these forms decided by a day (advance, penalty, overtime), with their person,
     values and decision day, for the payroll to act on; never shown to a person */
  async approvedRequests(db: Kysely<any>, formKeys: string[], until: string): Promise<{ id: string; form: string; number: string | null; data: FormValues; decidedOn: string | null }[]> {
    const rows = await db.selectFrom('frm_submissions').select(['id', 'form_key', 'number', 'data', 'decided_at']).where('form_key', 'in', formKeys).where('status', 'in', ['approved', 'final']).execute();
    return rows.map((r) => ({ id: fromBin(r.id), form: String(r.form_key), number: (r.number as string | null) ?? null, data: json<FormValues>(r.data), decidedOn: r.decided_at ? String(r.decided_at instanceof Date ? r.decided_at.toISOString() : r.decided_at).slice(0, 10) : null }))
      .filter((r) => !r.decidedOn || r.decidedOn <= until);
  }

  /* ADR-056: a form's record for the modules that act on a decision (the leave register): never shown to a person */
  async decidedRecord(ctx: RequestContext, id: string): Promise<{ form: string; status: FormStatus; number: string | null; data: FormValues; createdBy: string | null } | null> {
    if (!UUID_RE.test(id)) return null;
    const r = await this.db(ctx).selectFrom('frm_submissions').select(['form_key', 'status', 'number', 'data', 'created_by']).where('id', '=', toBin(id)).executeTakeFirst();
    return r ? { form: r.form_key as string, status: r.status as FormStatus, number: (r.number as string | null) ?? null, data: json<FormValues>(r.data), createdBy: r.created_by ? fromBin(r.created_by) : null } : null;
  }

  private summary(r: Row, codes: Map<string, string>): SubmissionSummary {
    const due = day(r.client_due_on);
    return {
      id: fromBin(r.id), form: r.form_key, code: codeOf(r.form_key, codes), number: r.number ?? null, revision: Number(r.revision), title: r.title, status: r.status,
      projectId: r.project_id ? fromBin(r.project_id) : null, operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null, createdBy: r.created_by ? fromBin(r.created_by) : '', createdAt: iso(r.created_at)!, submittedAt: iso(r.submitted_at), decidedAt: iso(r.decided_at),
      stage: r._stage ?? null, stageDue: iso(r._due),
      client: { status: r.client_status ?? null, sentOn: day(r.client_sent_on), dueOn: due, overdue: r.client_status === 'sent' && !!due && today() > due, result: r.client_result ?? null, sentRef: r.client_sent_ref ?? null, answeredOn: day(r.client_answered_on), answerRef: r.client_answer_ref ?? null },
      archive: { no: r.archive_no ?? null, date: day(r.archive_date) },
      amount: r.amount === null || r.amount === undefined ? null : Number(r.amount), currency: r.currency ?? null, version: Number(r.version),
    };
  }

  async list(ctx: RequestContext, q: SubmissionQuery) {
    const me = this.me(ctx);
    const db = this.db(ctx);
    let scope: Scope | null = null;
    if (q.projectId) { const p = await this.company.getProject(ctx, q.projectId); scope = { projectId: p.id, operationalUnitId: null, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId }; }
    else if (q.operationalUnitId) { const u = await this.structure.unitRecord(ctx, q.operationalUnitId, 'forms.entry.create'); scope = { projectId: null, operationalUnitId: u.id, legalEntityId: u.legalEntityId, orgUnitId: u.orgUnitId }; }
    const narrow = <Q extends { where: (...a: any[]) => Q }>(qb: Q): Q => {
      let x = qb;
      if (q.projectId) x = x.where('project_id', '=', toBin(q.projectId));
      if (q.operationalUnitId) x = x.where('operational_unit_id', '=', toBin(q.operationalUnitId));
      if (q.company) x = x.where('project_id', 'is', null).where('operational_unit_id', 'is', null);
      if (q.form) x = x.where('form_key', '=', q.form);
      if (q.status) x = x.where('status', '=', q.status);
      return x;
    };
    const base = () => db.selectFrom('frm_submissions').selectAll();
    const own = await companyForms(db);
    const personnel = [...own.personnel];
    const cols = { legalEntity: 'legal_entity_id', orgUnit: 'org_unit_id', operationalUnit: 'operational_unit_id', project: 'project_id' };
    const [viewF, persF] = await Promise.all([this.authz.scopeFilter(ctx, 'forms.submission.view'), this.authz.scopeFilter(ctx, 'forms.personnel.view')]);
    const [a, b, c] = await Promise.all([
      applyScope(narrow(base().where('form_key', 'not in', personnel)), viewF, cols).where('status', '!=', 'draft').orderBy('created_at', 'desc').limit(1000).execute(),
      applyScope(narrow(base().where('form_key', 'in', personnel)), persF, cols).where('status', '!=', 'draft').orderBy('created_at', 'desc').limit(1000).execute(),
      narrow(base().where('created_by', '=', toBin(me))).orderBy('created_at', 'desc').limit(1000).execute(),
    ]);
    const seen = new Map<string, Row>();
    for (const r of [...c, ...a, ...b]) seen.set(fromBin(r.id), r);
    const rows = [...seen.values()].sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));
    await this.follow(db, rows);
    return {
      items: rows.map((r) => this.summary(r, own.codes)),
      canCreate: scope ? await this.can(ctx, 'forms.entry.create', scope) : (await this.authz.check(ctx, 'forms.entry.create')).allowed,
      /* ADR-056: without the forms role, an active employee files their own personal requests company-wide */
      selfService: !scope && (await this.company.isActiveEmployee(ctx, me)),
      canRespond: scope ? await this.can(ctx, 'forms.client.respond', scope) : false,
    };
  }

  async get(ctx: RequestContext, id: string) {
    const me = this.me(ctx);
    const db = this.db(ctx);
    const r = await this.load(db, id);
    if (!(await this.mayRead(ctx, r, me))) throw notFound();
    await this.follow(db, [r]);
    const t = await versionForm(db, r.form_key, r.version_id);
    const scope = this.scopeOf(r);
    const own = !!r.created_by && fromBin(r.created_by) === me;
    const trail = r.request_id ? await this.workflow.trail(db, fromBin(r.request_id)) : null;
    const respond = await this.can(ctx, 'forms.client.respond', scope);
    const s = this.summary(r, new Map([[r.form_key, t.code]]));
    const actions = await this.actions.ofSubmission(ctx, db, r, me);
    const files = await this.documents.list(db, this.owner(id));
    const people = new Set<string>([s.createdBy, ...actions.flatMap((a) => (a.owner.userId ? [a.owner.userId] : [])), ...(trail ? [...trail.history.map((h) => h.actor), ...trail.route.flatMap((x) => x.groups.flatMap((g) => g.members))] : [])]);
    const names = await this.identity.namesOf([...people].filter(Boolean));
    /* ADR-057: people without an account named in the form (emp:…) */
    const others = await this.directory.namesOf(db, Object.values(json<FormValues>(r.data)).filter((v): v is string => this.directory.isRef(v)));
    for (const [k, v] of others) names.set(k, { displayName: v } as never);
    const editable = own && (r.status === 'draft' || r.status === 'returned');
    return {
      ...s, data: json<FormValues>(r.data), schema: await this.schemaOf(db, r.version_id), returnReason: r.return_reason ?? null, voidReason: r.void_reason ?? null,
      client: { ...s.client, sentRef: r.client_sent_ref ?? null, answer: r.client_answer ?? null, answeredOn: day(r.client_answered_on), answerRef: r.client_answer_ref ?? null },
      previousId: r.previous_id ? fromBin(r.previous_id) : null, supersededBy: r.superseded_by ? fromBin(r.superseded_by) : null, actions,
      files: files.filter((f) => f.role !== 'signed_copy'), signed: files.filter((f) => f.role === 'signed_copy'),
      formInfo: { custom: t.custom, name: t.name, approval: t.approval, requester: t.requester },
      request: trail ? { id: trail.id, status: trail.status, round: trail.round, currentStage: trail.currentStage, due: trail.due, route: trail.route, history: trail.history } : null,
      names: Object.fromEntries([...names].map(([k, v]) => [k, v.displayName ?? null])),
      can: {
        edit: editable, submit: editable,
        withdraw: own && r.status === 'in_approval' && !!trail && !trail.history.some((h) => h.round === trail.round && h.action === 'approve'),
        void: r.status !== 'voided' && r.status !== 'draft' && (own || await this.can(ctx, 'forms.definition.manage', scope)),
        remove: own && r.status === 'draft' && !r.number,
        send: respond && !!t.client && (r.status === 'approved' || r.status === 'final') && !r.client_status,
        answer: respond && !!t.client && r.client_status === 'sent',
        revise: (own || respond) && r.client_status === 'revise' && !r.superseded_by,
        archive: r.status !== 'draft' && r.status !== 'voided' && r.status !== 'in_approval' && r.status !== 'returned' && (own || respond || await this.can(ctx, 'forms.definition.manage', scope)),
      },
    };
  }

  /* ---------- writing ---------- */

  /* ADR-056: who may file this form here. Whoever holds forms.entry.create files it for anyone (an administration
     officer enters the leave of site workers who have no computer); for a personal request filed company-wide, any
     active employee of the company files it for themselves only (staff self-service). Nobody else. */
  private async filing(ctx: RequestContext, t: FormTemplate, scope: Scope): Promise<'agent' | 'self'> {
    if ((await this.authz.check(ctx, 'forms.entry.create', scope)).allowed) return 'agent';
    if (t.selfService && !scope.projectId && !scope.operationalUnitId && (await this.company.isActiveEmployee(ctx, this.me(ctx)))) return 'self';
    throw new ProblemException(403, 'permission-denied', 'You do not have this permission');
  }
  /* a self-service request is always about the person filing it */
  private selfData(mode: 'agent' | 'self', values: FormValues, me: string): FormValues { return mode === 'self' ? { ...values, p: me } : values; }

  /* where the form is filed: a project, an operational unit (plant, factory, warehouse…) or the company.
     Forms of kind 'project' need a project or a unit (a context of work); 'either' may also be company-wide. */
  private async scopeFor(ctx: RequestContext, t: FormTemplate, projectId: string | null, unitId: string | null = null): Promise<Scope> {
    if (projectId) {
      const p = await this.company.getProject(ctx, projectId);
      return { projectId: p.id, operationalUnitId: null, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    }
    if (unitId) {
      const u = await this.structure.unitRecord(ctx, unitId, 'forms.entry.create');
      return { projectId: null, operationalUnitId: u.id, legalEntityId: u.legalEntityId, orgUnitId: u.orgUnitId };
    }
    if (t.scope === 'project') throw new ProblemException(400, 'project-required', 'Choose the project or unit this form is about');
    const d = await this.authz.check(ctx, 'forms.entry.create', { projectId: null, legalEntityId: null, orgUnitId: null });
    /* a personal request may always be filed company-wide (ADR-056): filing() then decides, for oneself only */
    if (!d.allowed && d.reason !== 'no-grant' && !t.selfService) throw new ProblemException(400, 'project-required', 'Choose the project or unit this form is about');
    return { projectId: null, operationalUnitId: null, legalEntityId: null, orgUnitId: null };
  }

  /* drafts keep incomplete data; only a wrong type or an unknown field is refused */
  private check(schema: FormDefinition, data: FormValues, full: boolean): FormValues {
    const { values, errors } = prepareForm(schema, data);
    const bad: FieldError[] = full ? errors : errors.filter((e) => e.code !== 'required' && e.code !== 'rows');
    if (bad.length) throw new ProblemException(400, 'validation', 'Some fields need attention', {}, bad.map((e) => ({ path: e.path, message: e.code })));
    return values;
  }

  private async titleOf(t: FormTemplate, schema: FormDefinition, v: FormValues, db?: Kysely<any>): Promise<string> {
    const parts: string[] = [];
    for (const k of t.titleFields) {
      const x = v[k]; const field = schema.fields.find((f) => f.key === k);
      if (x === undefined || x === null || x === '') continue;
      if (field?.type === 'person' && typeof x === 'string' && UUID_RE.test(x)) parts.push((await this.identity.namesOf([x])).get(x)?.displayName ?? '');
      else if (field?.type === 'person' && db && this.directory.isRef(x)) parts.push((await this.directory.namesOf(db, [x])).get(x) ?? '');
      else if (field?.type === 'select') parts.push(field.options?.find((o) => o.value === x)?.label.fa ?? String(x));
      else parts.push(String(x).slice(0, 120));
    }
    return parts.filter(Boolean).join(' — ').slice(0, 300) || t.name.fa;
  }

  async create(ctx: RequestContext, b: CreateSubmissionBody): Promise<{ id: string; status: FormStatus; number: string | null }> {
    const me = this.me(ctx);
    const t = await currentForm(this.db(ctx), b.form, true);
    const scope = await this.scopeFor(ctx, t, b.projectId, b.operationalUnitId ?? null);
    const mode = await this.filing(ctx, t, scope);
    return this.db(ctx).transaction().execute(async (trx) => {
      const d = await this.ensureDefinition(trx, ctx, t, me);
      const values = this.selfData(mode, this.check(d.schema, b.data, !!b.submit), me);
      const id = uuidv7();
      await trx.insertInto('frm_submissions').values({
        id: toBin(id), definition_id: d.definitionId, version_id: d.versionId, form_key: t.key, project_id: scope.projectId && toBin(scope.projectId), operational_unit_id: scope.operationalUnitId && toBin(scope.operationalUnitId),
        legal_entity_id: scope.legalEntityId && toBin(scope.legalEntityId), org_unit_id: scope.orgUnitId && toBin(scope.orgUnitId),
        title: await this.titleOf(t, d.schema, values, trx), data: JSON.stringify(values), amount: formAmount(d.schema, values), currency: typeof values.cur === 'string' ? values.cur : null,
        status: 'draft', created_by: toBin(me), updated_by: toBin(me),
      }).execute();
      await this.documents.sync(trx, ctx, this.owner(id), 'attachment', fileIdsOf(d.schema, values));
      await this.audit.record(trx, ctx, { action: 'forms.submission.created', objectModule: 'forms', objectType: 'submission', objectId: id, changes: { form: t.key, projectId: scope.projectId } });
      if (!b.submit) return { id, status: 'draft' as FormStatus, number: null };
      const r = await this.load(trx, id, true);
      return this.submitIn(trx, ctx, r, t, me);
    });
  }

  async update(ctx: RequestContext, id: string, data: FormValues, expectedVersion: number): Promise<{ version: number }> {
    const me = this.me(ctx);
    return this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.load(trx, id, true);
      if (!r.created_by || fromBin(r.created_by) !== me) { if (!(await this.mayRead(ctx, r, me))) throw notFound(); throw new ProblemException(403, 'permission-denied', 'Only the person who filled in the form edits it'); }
      if (r.status !== 'draft' && r.status !== 'returned') throw new ProblemException(409, 'invalid-state', 'The form is locked once sent');
      if (Number(r.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'The form was changed meanwhile; reload');
      const t = await versionForm(trx, r.form_key, r.version_id);
      const schema = await this.schemaOf(trx, r.version_id);
      const values = this.selfData(await this.filing(ctx, t, this.scopeOf(r)), this.check(schema, data, false), me);
      const title = await this.titleOf(t, schema, values, trx);
      await trx.updateTable('frm_submissions').set((eb) => ({
        data: JSON.stringify(values), title, amount: formAmount(schema, values), currency: typeof values.cur === 'string' ? values.cur : null, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1),
      })).where('id', '=', r.id).execute();
      await this.documents.sync(trx, ctx, this.owner(id), 'attachment', fileIdsOf(schema, values), r.previous_id ? this.owner(fromBin(r.previous_id)) : undefined);
      return { version: expectedVersion + 1 };
    });
  }

  async submit(ctx: RequestContext, id: string, expectedVersion: number) {
    const me = this.me(ctx);
    return this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.load(trx, id, true);
      if (!r.created_by || fromBin(r.created_by) !== me) { if (!(await this.mayRead(ctx, r, me))) throw notFound(); throw new ProblemException(403, 'permission-denied', 'Only the person who filled in the form sends it'); }
      if (r.status !== 'draft' && r.status !== 'returned') throw new ProblemException(409, 'invalid-state', 'The form was already sent');
      if (Number(r.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'The form was changed meanwhile; reload');
      return this.submitIn(trx, ctx, r, await versionForm(trx, r.form_key, r.version_id), me);
    });
  }

  private async submitIn(trx: Kysely<any>, ctx: RequestContext, r: Row, t: FormTemplate, me: string): Promise<{ id: string; status: FormStatus; number: string | null }> {
    const id = fromBin(r.id);
    const scope = this.scopeOf(r);
    const mode = await this.filing(ctx, t, scope);
    const schema = await this.schemaOf(trx, r.version_id);
    const values = this.selfData(mode, this.check(schema, json<FormValues>(r.data), true), me);
    /* ADR-057: the checks of the modules a form leads to (a leave beyond the balance, when the company's rule blocks it) */
    await this.guards.check(trx, ctx, t.key, values);
    /* the number on the first sending (D-74); kept when it comes back and in every revision */
    let number: string | null = r.number ?? null;
    if (!number) {
      const project = scope.projectId ? await this.company.getProject(ctx, scope.projectId) : null;
      const unit = !project && scope.operationalUnitId ? await this.structure.unitRecord(ctx, scope.operationalUnitId, 'forms.entry.create') : null;
      number = await this.numbering.next(trx, {
        documentType: `forms.${t.key}`, scope, date: today(), vars: { CODE: t.code, PRJ: project?.code ?? unit?.code ?? '' }, owner: { module: 'forms', type: 'submission', id },
        fallback: project
          ? { scope: { type: 'project', id: project.id }, pattern: '{PRJ}-{CODE}-{SEQ:4}', reset: 'never', calendar: 'persian', assignOn: 'submit' }
          : unit
            ? { scope: { type: 'operational-unit', id: unit.id }, pattern: '{PRJ}-{CODE}-{SEQ:4}', reset: 'never', calendar: 'persian', assignOn: 'submit' }
            : { scope: { type: 'company', id: null }, pattern: '{CODE}-{YYYY}-{SEQ:4}', reset: 'year', calendar: 'persian', assignOn: 'submit' },
      });
    }
    const now = instant(new Date());
    let status: FormStatus = 'final'; let requestId: string | null = null;
    if (t.approval) {
      const fields = FormsService.fieldsOf(values);
      const started = await this.workflow.startRequest(trx, ctx, {
        requestType: formRequestType(t.key), subject: { module: 'forms', type: 'submission', id, title: `${number} — ${r.title}` },
        context: { ...scope, amount: r.amount === null ? null : Number(r.amount), currency: r.currency ?? null, fields },
      });
      requestId = started.requestId; status = started.state.status === 'approved' ? 'approved' : 'in_approval';
    }
    await trx.updateTable('frm_submissions').set((eb) => ({
      status, number, request_id: requestId ? toBin(requestId) : r.request_id, submitted_at: now, return_reason: null, decided_at: status === 'in_approval' ? null : now,
      data: JSON.stringify(values), updated_by: toBin(me), updated_at: now, version: eb('version', '+', 1),
    })).where('id', '=', r.id).execute();
    if (status === 'final' || status === 'approved') await this.actions.sync(trx, { ...r, status, number, data: JSON.stringify(values) });
    await this.audit.record(trx, ctx, { action: 'forms.submission.submitted', objectModule: 'forms', objectType: 'submission', objectId: id, changes: { form: t.key, number, status } });
    await this.outbox.publish(trx, ctx, { type: 'forms.submission.submitted', aggregateType: 'submission', aggregateId: id, payload: { form: t.key, number, projectId: scope.projectId, status } });
    return { id, status, number };
  }

  private static fieldsOf(values: FormValues): Record<string, string | number | boolean> {
    return Object.fromEntries(Object.entries(values).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 200) : v])) as Record<string, string | number | boolean>;
  }

  /* who would decide, before sending (the route resolved now; the real one is fixed when the form is sent) */
  async previewRoute(ctx: RequestContext, b: CreateSubmissionBody) {
    this.me(ctx);
    const t = await currentForm(this.db(ctx), b.form, true);
    if (!t.approval) return { error: null, stages: [], names: {} };
    const scope = await this.scopeFor(ctx, t, b.projectId, b.operationalUnitId ?? null);
    const data = this.selfData(await this.filing(ctx, t, scope), b.data, this.me(ctx));
    const route = await this.workflow.previewRoute(ctx, {
      requestType: formRequestType(t.key), subject: { module: 'forms', type: 'submission', id: uuidv7(), title: t.name.en },
      context: { ...scope, amount: formAmount(t.definition, data), fields: FormsService.fieldsOf(data) },
    });
    const ids = [...new Set(route.stages.flatMap((x) => x.groups.flatMap((g) => g.members)))];
    const names = await this.identity.namesOf(ids);
    return {
      error: route.error, stages: route.stages.map((x) => ({ key: x.key, name: x.name, skipped: x.skipped, groups: x.groups.map((g) => ({ members: g.members, fallback: g.fallback })) })),
      names: Object.fromEntries([...names].map(([k, v]) => [k, v.displayName ?? null])),
    };
  }

  async withdraw(ctx: RequestContext, id: string, reason?: string): Promise<void> {
    const me = this.me(ctx);
    const db = this.db(ctx);
    const r = await this.load(db, id);
    if (!r.created_by || fromBin(r.created_by) !== me || r.status !== 'in_approval' || !r.request_id) {
      if (!(await this.mayRead(ctx, r, me))) throw notFound();
      throw new ProblemException(409, 'invalid-state', 'Only the person who sent it withdraws a form in approval');
    }
    await this.workflow.withdraw(ctx, fromBin(r.request_id), reason);
    await this.follow(db, [r]);
  }

  /* a form never sent is deleted; anything numbered is voided with a reason and keeps its number (D-74) */
  async remove(ctx: RequestContext, id: string): Promise<void> {
    const me = this.me(ctx);
    const db = this.db(ctx);
    const r = await this.load(db, id);
    if (!r.created_by || fromBin(r.created_by) !== me) { if (!(await this.mayRead(ctx, r, me))) throw notFound(); throw new ProblemException(403, 'permission-denied', 'Only the person who filled in the form deletes it'); }
    if (r.status !== 'draft' || r.number) throw new ProblemException(409, 'invalid-state', 'A numbered form is voided, not deleted');
    await db.deleteFrom('frm_submissions').where('id', '=', r.id).where('status', '=', 'draft').execute();
    await this.audit.record(db, ctx, { action: 'forms.submission.deleted', objectModule: 'forms', objectType: 'submission', objectId: id, changes: { form: r.form_key } });
  }

  async void(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.load(trx, id, true);
      if (!(await this.mayRead(ctx, r, me))) throw notFound();
      const own = !!r.created_by && fromBin(r.created_by) === me;
      if (!own && !(await this.can(ctx, 'forms.definition.manage', this.scopeOf(r)))) throw new ProblemException(403, 'permission-denied', 'Only the person who filled in the form or a forms administrator voids it');
      if (r.status === 'voided' || r.status === 'draft') throw new ProblemException(409, 'invalid-state', r.status === 'draft' ? 'Delete the draft instead' : 'Already voided');
      if (r.status === 'in_approval' && r.request_id) await this.workflow.cancelRequest(trx, ctx, fromBin(r.request_id), reason);
      await trx.updateTable('frm_submissions').set((eb) => ({ status: 'voided', void_reason: reason, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.numbering.void(trx, 'forms', id);
      await this.actions.cancelOf(trx, r.id, me);
      await this.audit.record(trx, ctx, { action: 'forms.submission.voided', objectModule: 'forms', objectType: 'submission', objectId: id, changes: { reason, number: r.number } });
      await this.outbox.publish(trx, ctx, { type: 'forms.submission.voided', aggregateType: 'submission', aggregateId: id, payload: { form: r.form_key } });
    });
  }

  /* ---------- the client cycle (legacy emp, FM_CODE) ---------- */

  private async forClient(ctx: RequestContext, trx: Kysely<any>, id: string) {
    const me = this.me(ctx);
    const r = await this.load(trx, id, true);
    if (!(await this.mayRead(ctx, r, me))) throw notFound();
    await this.authz.assert(ctx, 'forms.client.respond', this.scopeOf(r));
    const t = await versionForm(trx, r.form_key, r.version_id);
    if (!t.client) throw new ProblemException(409, 'invalid-state', 'This form does not go to the client');
    return { r, t, me };
  }

  async sendToClient(ctx: RequestContext, id: string, b: ClientSentBody): Promise<void> {
    await this.db(ctx).transaction().execute(async (trx) => {
      const { r, t, me } = await this.forClient(ctx, trx, id);
      await this.follow(trx, [r]);
      if (r.status !== 'approved' && r.status !== 'final') throw new ProblemException(409, 'invalid-state', 'Only an approved form is sent to the client');
      if (r.client_status) throw new ProblemException(409, 'invalid-state', 'Already sent');
      const due = b.dueOn ?? addDays(b.on, t.client!.dueDays);
      if (due < b.on) throw new ProblemException(400, 'validation', 'The answer is due after the sending');
      /* F-3 (legacy fmrRegister): no reference given = the company's next outgoing letter number */
      let ref = b.ref?.trim() || null;
      if (!ref) {
        const scope = this.scopeOf(r);
        const project = scope.projectId ? await this.company.getProject(ctx, scope.projectId) : null;
        const unit = !project && scope.operationalUnitId ? await this.structure.unitRecord(ctx, scope.operationalUnitId, 'forms.client.respond') : null;
        /* ADR-094: the secretariat's one register of outgoing numbers, shared with the correspondence module (a series
           set up before keeps its pattern; a new one starts with the standard pattern, year in the number) */
        const def = defaultSeries(project || unit ? 'project' : 'company');
        ref = await this.numbering.next(trx, {
          documentType: SERIES.out, scope, date: b.on, vars: { PRJ: project?.code ?? unit?.code ?? '', DIR: DIR_CODE.out }, owner: { module: 'forms', type: 'letter-out', id },
          fallback: project ? { scope: { type: 'project', id: project.id }, ...def, calendar: 'persian', assignOn: 'submit' }
            : unit ? { scope: { type: 'operational-unit', id: unit.id }, ...def, calendar: 'persian', assignOn: 'submit' }
            : { scope: { type: 'company', id: null }, ...def, calendar: 'persian', assignOn: 'submit' },
        });
      }
      await trx.updateTable('frm_submissions').set((eb) => ({ client_status: 'sent', client_sent_on: b.on, client_sent_ref: ref, client_due_on: due, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'forms.client.sent', objectModule: 'forms', objectType: 'submission', objectId: id, changes: { on: b.on, ref, due, numbered: !b.ref?.trim() } });
      /* the correspondence module (6.10) will register it as an outgoing letter */
      await this.outbox.publish(trx, ctx, { type: 'forms.client.sent', aggregateType: 'submission', aggregateId: id, payload: { form: t.key, number: r.number, ref, on: b.on, due, projectId: this.scopeOf(r).projectId } });
    });
  }

  async clientAnswer(ctx: RequestContext, id: string, b: ClientAnswerBody): Promise<void> {
    await this.db(ctx).transaction().execute(async (trx) => {
      const { r, t, me } = await this.forClient(ctx, trx, id);
      if (r.client_status !== 'sent') throw new ProblemException(409, 'invalid-state', 'Record the sending first');
      const kind = CLIENT_RESULTS[t.client!.kind];
      if (!kind.values.includes(b.result)) throw new ProblemException(400, 'validation', 'Unknown answer for this form', {}, [{ path: 'result', message: 'option' }]);
      if (b.on < String(day(r.client_sent_on))) throw new ProblemException(400, 'validation', 'The answer comes after the sending', {}, [{ path: 'on', message: 'order' }]);
      if (t.client!.kind === 'answer' && !b.answer) throw new ProblemException(400, 'validation', 'Write the answer', {}, [{ path: 'answer', message: 'required' }]);
      const status = kind.revise.includes(b.result) ? 'revise' : 'closed';
      await trx.updateTable('frm_submissions').set((eb) => ({
        client_status: status, client_result: b.result, client_answer: b.answer ?? null, client_answered_on: b.on, client_answer_ref: b.ref ?? null, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1),
      })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'forms.client.answered', objectModule: 'forms', objectType: 'submission', objectId: id, changes: { result: b.result, on: b.on, status } });
      await this.outbox.publish(trx, ctx, { type: 'forms.client.answered', aggregateType: 'submission', aggregateId: id, payload: { form: t.key, result: b.result, status } });
    });
  }

  /* the client asked for changes: a new revision, same number, as a draft of the person who opens it */
  async revise(ctx: RequestContext, id: string): Promise<{ id: string }> {
    const me = this.me(ctx);
    return this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.load(trx, id, true);
      if (!(await this.mayRead(ctx, r, me))) throw notFound();
      const own = !!r.created_by && fromBin(r.created_by) === me;
      if (!own) await this.authz.assert(ctx, 'forms.client.respond', this.scopeOf(r));
      if (r.client_status !== 'revise' || r.superseded_by) throw new ProblemException(409, 'invalid-state', 'A revision is opened when the client asks for changes');
      const t = await currentForm(trx, r.form_key);
      const d = await this.ensureDefinition(trx, ctx, t, me);
      const nid = uuidv7();
      await trx.insertInto('frm_submissions').values({
        id: toBin(nid), definition_id: d.definitionId, version_id: d.versionId, form_key: r.form_key, project_id: r.project_id, operational_unit_id: r.operational_unit_id, legal_entity_id: r.legal_entity_id, org_unit_id: r.org_unit_id,
        title: r.title, data: typeof r.data === 'string' ? r.data : JSON.stringify(r.data), amount: r.amount, currency: r.currency, number: r.number, revision: Number(r.revision) + 1, previous_id: r.id,
        status: 'draft', created_by: toBin(me), updated_by: toBin(me),
      }).execute();
      await trx.updateTable('frm_submissions').set((eb) => ({ superseded_by: toBin(nid), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      const prevSchema = await this.schemaOf(trx, r.version_id);
      await this.documents.sync(trx, ctx, this.owner(nid), 'attachment', fileIdsOf(prevSchema, json<FormValues>(r.data)), this.owner(id));
      await this.audit.record(trx, ctx, { action: 'forms.submission.revised', objectModule: 'forms', objectType: 'submission', objectId: nid, changes: { previous: id, revision: Number(r.revision) + 1, number: r.number } });
      return { id: nid };
    });
  }

  /* ---------- F-3: the signed copy and the archive (legacy fmArcSec) ---------- */

  async archive(ctx: RequestContext, id: string, b: { no?: string | null; date?: string | null; files: string[] }): Promise<void> {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.load(trx, id, true);
      if (!(await this.mayRead(ctx, r, me))) throw notFound();
      const own = !!r.created_by && fromBin(r.created_by) === me;
      const scope = this.scopeOf(r);
      if (!own && !(await this.can(ctx, 'forms.client.respond', scope)) && !(await this.can(ctx, 'forms.definition.manage', scope))) throw new ProblemException(403, 'permission-denied', 'The writer of the form or document control files its signed copy');
      await this.follow(trx, [r]);
      if (['draft', 'voided', 'in_approval', 'returned'].includes(r.status)) throw new ProblemException(409, 'invalid-state', 'A signed copy is filed once the form is approved or final');
      await trx.updateTable('frm_submissions').set((eb) => ({ archive_no: b.no?.trim() || null, archive_date: b.date ?? null, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.documents.sync(trx, ctx, this.owner(id), 'signed_copy', b.files);
      await this.audit.record(trx, ctx, { action: 'forms.submission.archived', objectModule: 'forms', objectType: 'submission', objectId: id, changes: { no: b.no ?? null, date: b.date ?? null, files: b.files.length } });
    });
  }

  /* a file of a form, for someone who may read the form */
  async file(ctx: RequestContext, id: string, fileId: string) {
    const me = this.me(ctx);
    const r = await this.load(this.db(ctx), id);
    if (!(await this.mayRead(ctx, r, me))) throw notFound();
    return this.documents.read(ctx, fileId, this.owner(id));
  }
}
