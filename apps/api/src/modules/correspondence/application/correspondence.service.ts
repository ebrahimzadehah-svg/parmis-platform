/* Correspondence and secretariat (COR-1, ADR-094; research docs/research/rnd/CORRESPONDENCE.md). Letters out, in and
   internal at a place (legal entity and, if any, project): drafts written in the editor, reviewed and signed by an
   authorised signatory, numbered at signature on the secretariat's register, typeset by the server into a frozen PDF
   (its SHA-256 kept), dispatched by hand, post or e-mail with the PDF attached; incoming letters registered with their
   scan and referred with an instruction and a due date; answers tracked (ball in court). Rights by place:
   correspondence.letter.view / write / register / sign / confidential, correspondence.settings.manage. A letter is
   never deleted: a draft is discarded, a numbered letter voided with its reason. Rules are pure in @pax/domain. */
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  DIR_CODE, SERIES, canAct, cleanDoc, cleanLayout, defaultLayout, defaultSeries, docText, dueDate, isFrozen, letterDate, letterTypst, patternIssues, replyStatus, sightOf, signIssue, subjectFor,
  type Classification, type LetterDirection, type LetterKind, type LetterLayout, type LetterPrint, type LetterState, type LetterheadPrint, type LNode, type NumberReset, type Sight, type Urgency,
} from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { MAILER, type Mailer } from '../../../kernel/tokens';
import { joinPdfs, picturesToPdf, pictureToPdfMimes, typesetPdf, type PdfFiles } from '../../../kernel/pdf';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CalendarService, applyScope } from '../../company-core/public-api';
import { DocumentsService, type Owner } from '../../documents/public-api';
import { IdentityService } from '../../identity/public-api';
import { NotificationService } from '../../notification/public-api';
import { NumberingService } from '../../numbering/public-api';

type Row = Record<string, any>;
const P = { view: 'correspondence.letter.view', write: 'correspondence.letter.write', register: 'correspondence.letter.register', sign: 'correspondence.letter.sign', confidential: 'correspondence.letter.confidential', settings: 'correspondence.settings.manage' } as const;
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const invalid = (path: string, message: string, title: string) => new ProblemException(400, 'validation', title, {}, [{ path, message }]);
const conflict = () => new ProblemException(409, 'version-conflict', 'Changed meanwhile');
const state = (m: string) => new ProblemException(409, 'invalid-state', m);
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const iso = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : `${String(v).replace(' ', 'T')}Z`);
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const today = () => new Date().toISOString().slice(0, 10);
/* a transaction MariaDB chose as a deadlock victim is run again, at most three times (DEF-151) */
async function retryDeadlock<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      const code = (e as { code?: string; errno?: number }).code; const errno = (e as { errno?: number }).errno;
      if (i >= 2 || !(code === 'ER_LOCK_DEADLOCK' || errno === 1213)) throw e;
      await new Promise((ok) => setTimeout(ok, 50 + Math.random() * 150));
    }
  }
}
const id = (b: unknown) => (b ? fromBin(b as Buffer) : null);
const letterOwner = (lid: string): Owner => ({ module: 'correspondence', type: 'letter', id: lid });
const lhOwner = (le: string): Owner => ({ module: 'correspondence', type: 'letterhead', id: le });
const stampOwner = (sid: string): Owner => ({ module: 'correspondence', type: 'stamp', id: sid });
const signOwner = (sid: string): Owner => ({ module: 'correspondence', type: 'signatory', id: sid });

export interface PartyBody { role: 'to' | 'cc' | 'from'; name: string; title?: string | null; organization?: string | null; email?: string | null; userId?: string | null; contactId?: string | null; answerRequired?: boolean }
export interface LinkBody { kind: 'reply-to' | 'refers-to' | 'follows'; letterId: string }
export interface DraftBody {
  legalEntityId: string; projectId?: string | null; direction: 'out' | 'internal'; kind: LetterKind; lang?: 'fa' | 'en' | 'fr';
  subject: string; body: unknown; layout?: unknown; closing?: string | null; classification?: Classification; urgency?: Urgency; binding?: boolean;
  replyRequired?: boolean; dueOn?: string | null; parties: PartyBody[]; links?: LinkBody[]; access?: string[]; reviewers?: string[]; signerId?: string | null; attachments?: string[];
}
export interface IncomingBody {
  legalEntityId: string; projectId?: string | null; kind: LetterKind; subject: string; senderRef?: string | null; senderDate?: string | null; receivedOn: string; receivedVia?: string | null; shams?: string | null;
  classification?: Classification; urgency?: Urgency; replyRequired?: boolean; dueOn?: string | null; from: PartyBody; to?: PartyBody[]; links?: LinkBody[]; access?: string[];
  scan: string[]; attachments?: string[]; note?: string | null; referrals?: ReferralBody[];
}
export interface ReferralBody { toUserId: string; instruction: 'action' | 'info' | 'review' | 'reply'; note?: string | null; dueOn?: string | null }
export interface DispatchBody { method: 'hand' | 'post' | 'registered' | 'courier' | 'email' | 'fax' | 'portal'; sentOn: string; recipients?: string | null; tracking?: string | null; deliveredOn?: string | null; note?: string | null; email?: { to: string[]; cc?: string[]; subject: string; text: string; withAttachments?: boolean } }
export interface SettingsBody {
  letterhead: { mode: 'generated' | 'image' | 'page'; firstPageOnly: boolean; headerFileId?: string | null; footerFileId?: string | null; pageFileId?: string | null; address?: string | null };
  layout?: unknown; mailFromName?: string | null; mailReplyTo?: string | null; replyDays?: number; workingDays?: boolean;
}

interface Rights { view: boolean; write: boolean; register: boolean; sign: boolean; confidential: boolean; settings: boolean }
const LABELS: Record<'fa' | 'en' | 'fr', LetterPrint['labels'] & { inReplyTo: string; refersTo: string; follows: string; dated: string; none: string; has: string; classification: Record<string, string>; urgency: Record<string, string> }> = {
  fa: { number: 'شماره', date: 'تاریخ', attachments: 'پیوست', subject: 'موضوع', cc: 'رونوشت', attachmentList: 'پیوست‌ها', draft: 'پیش‌نویس', page: 'صفحه', of: 'از', seal: 'امضای درون PAX — بدون گواهی دیجیتال؛ اصالت با شماره در PAX', signature: 'جای امضا', stamp: 'جای مهر',
    inReplyTo: 'در پاسخ به نامه‌ی شماره‌ی', refersTo: 'عطف به نامه‌ی شماره‌ی', follows: 'پیرو نامه‌ی شماره‌ی', dated: 'مورخ', none: 'ندارد', has: 'دارد', classification: { confidential: 'محرمانه', secret: 'خیلی محرمانه' }, urgency: { urgent: 'فوری', immediate: 'آنی' } },
  en: { number: 'No.', date: 'Date', attachments: 'Attachments', subject: 'Subject', cc: 'Copies', attachmentList: 'Attachments', draft: 'DRAFT', page: 'Page', of: 'of', seal: 'Signed in PAX — no digital certificate; verify by its number in PAX', signature: 'signature', stamp: 'stamp',
    inReplyTo: 'In reply to letter', refersTo: 'With reference to letter', follows: 'Further to letter', dated: 'of', none: 'none', has: 'yes', classification: { confidential: 'CONFIDENTIAL', secret: 'STRICTLY CONFIDENTIAL' }, urgency: { urgent: 'URGENT', immediate: 'IMMEDIATE' } },
  fr: { number: 'Réf.', date: 'Date', attachments: 'P.J.', subject: 'Objet', cc: 'Copies', attachmentList: 'Pièces jointes', draft: 'BROUILLON', page: 'Page', of: 'sur', seal: 'Signé dans PAX — sans certificat numérique ; vérifiable par sa référence dans PAX', signature: 'signature', stamp: 'cachet',
    inReplyTo: 'En réponse à votre courrier', refersTo: 'Vu le courrier', follows: 'Suite à notre courrier', dated: 'du', none: 'néant', has: 'oui', classification: { confidential: 'CONFIDENTIEL', secret: 'STRICTEMENT CONFIDENTIEL' }, urgency: { urgent: 'URGENT', immediate: 'TRÈS URGENT' } },
};

@Injectable()
export class CorrespondenceService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DocumentsService) private readonly docs: DocumentsService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(NotificationService) private readonly notify: NotificationService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(CalendarService) private readonly calendars: CalendarService,
    @Inject(MAILER) private readonly mailer: Mailer,
  ) {}

  private me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw denied('Letters are kept by people'); return ctx.actor.userId; }
  private db(ctx: RequestContext) { return this.database.tenant(ctx); }

  /* ---------------------------------------------------------------- places and rights */
  private async placeOf(db: Kysely<any>, le: string, projectId: string | null) {
    const e = await db.selectFrom('core_legal_entities').select(['id', 'name', 'name_latin', 'registration_no', 'country']).where('id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    if (!e) throw invalid('legalEntityId', 'unknown', 'Unknown legal entity');
    let project: Row | null = null;
    if (projectId) {
      project = await db.selectFrom('core_projects').select(['id', 'code', 'name', 'legal_entity_id', 'responsible_org_unit_id']).where('id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined ?? null;
      if (!project || fromBin(project.legal_entity_id) !== le) throw invalid('projectId', 'unknown', 'A project of this legal entity');
    }
    return { entity: e, project };
  }
  private async rights(ctx: RequestContext, le: string, projectId: string | null): Promise<Rights> {
    const db = this.db(ctx);
    const { project } = await this.placeOf(db, le, projectId);
    const scope = { projectId, legalEntityId: le, orgUnitId: project?.responsible_org_unit_id ? fromBin(project.responsible_org_unit_id) : null } as never;
    const ok = async (p: string) => (await this.authz.check(ctx, p, scope)).allowed;
    const [view, write, register, sign, confidential, settings] = await Promise.all([ok(P.view), ok(P.write), ok(P.register), ok(P.sign), ok(P.confidential), ok(P.settings)]);
    return { view: view || write || register || sign || confidential, write, register, sign, confidential, settings };
  }

  /* the places where the user keeps letters (legal entities for company-wide letters, and projects) */
  async places(ctx: RequestContext) {
    this.me(ctx);
    const db = this.db(ctx);
    const any = await Promise.all([P.view, P.write, P.register, P.settings].map((p) => this.authz.scopeFilter(ctx, p)));
    const ents = new Map<string, Row>(); const projs = new Map<string, Row>();
    for (const f of any) {
      for (const e of await applyScope(db.selectFrom('core_legal_entities as e').select(['e.id', 'e.name', 'e.country']).where('e.status', '=', 'active'), f, { legalEntity: 'e.id' }).execute() as Row[]) ents.set(fromBin(e.id), e);
      for (const p of await applyScope(db.selectFrom('core_projects as p').select(['p.id', 'p.code', 'p.name', 'p.legal_entity_id']).where('p.status', '!=', 'archived'), f, { legalEntity: 'p.legal_entity_id', project: 'p.id' }).limit(1000).execute() as Row[]) projs.set(fromBin(p.id), p);
    }
    const need = [...new Set([...projs.values()].map((p) => fromBin(p.legal_entity_id)))].filter((x) => !ents.has(x));
    const extra = need.length ? await db.selectFrom('core_legal_entities').select(['id', 'name', 'country']).where('id', 'in', need.map(toBin)).execute() as Row[] : [];
    const companyWide = new Set(ents.keys());
    return {
      entities: [...ents.values(), ...extra].map((e) => ({ id: fromBin(e.id), name: e.name, country: e.country, companyWide: companyWide.has(fromBin(e.id)) })),
      projects: [...projs.values()].sort((a, b) => String(a.code).localeCompare(String(b.code))).map((p) => ({ id: fromBin(p.id), code: p.code, name: p.name, legalEntityId: fromBin(p.legal_entity_id) })),
    };
  }

  /* ---------------------------------------------------------------- reading */
  private async named(db: Kysely<any>, lid: Buffer, l: Row): Promise<string[]> {
    const out = new Set<string>();
    for (const x of [l.author_id, l.signer_id]) if (x) out.add(fromBin(x));
    for (const s of await db.selectFrom('cor_steps').select('user_id').where('letter_id', '=', lid).execute() as Row[]) out.add(fromBin(s.user_id));
    for (const p of await db.selectFrom('cor_parties').select('user_id').where('letter_id', '=', lid).where('user_id', 'is not', null).execute() as Row[]) out.add(fromBin(p.user_id));
    for (const r of await db.selectFrom('cor_referrals').select(['from_user', 'to_user']).where('letter_id', '=', lid).execute() as Row[]) { out.add(fromBin(r.from_user)); out.add(fromBin(r.to_user)); }
    for (const a of await db.selectFrom('cor_access').select('user_id').where('letter_id', '=', lid).execute() as Row[]) out.add(fromBin(a.user_id));
    return [...out];
  }
  private async load(ctx: RequestContext, lid: string, trx?: Kysely<any>) {
    const db = trx ?? this.db(ctx);
    let q = db.selectFrom('cor_letters').selectAll().where('id', '=', toBin(lid));
    if (trx) q = q.forUpdate();
    const l = await q.executeTakeFirst() as Row | undefined;
    if (!l || l.state === 'discarded') throw notFound();
    const r = await this.rights(ctx, fromBin(l.legal_entity_id), id(l.project_id));
    const named = await this.named(db, l.id, l);
    const sight = sightOf({ classification: l.classification, named }, { userId: this.me(ctx), view: r.view, register: r.register, confidential: r.confidential });
    if (sight === 'none') throw notFound();
    return { l, r, sight, named };
  }

  async get(ctx: RequestContext, lid: string) {
    const me = this.me(ctx);
    const { l, r, sight } = await this.load(ctx, lid);
    const db = this.db(ctx);
    if (sight === 'full' && l.classification !== 'normal') await db.insertInto('cor_views').values({ id: toBin(uuidv7()), letter_id: l.id, user_id: toBin(me), sight, created_by: toBin(me), updated_by: toBin(me) }).execute();
    const parties = await db.selectFrom('cor_parties').selectAll().where('letter_id', '=', l.id).orderBy('sort').execute() as Row[];
    const base = this.summary(l, parties, sight);
    if (sight === 'header') return { ...base, sight, rights: { edit: false, sign: false, register: r.register, dispatch: false, void: false } };
    const [links, steps, referrals, access, dispatches, files] = await Promise.all([
      db.selectFrom('cor_links as k').leftJoin('cor_letters as t', 't.id', 'k.target_letter_id').select(['k.kind', 'k.target_letter_id', 'k.target_module', 'k.target_type', 'k.target_id', 'k.label', 't.number', 't.subject', 't.direction', 't.number_on', 't.classification']).where('k.letter_id', '=', l.id).execute() as Promise<Row[]>,
      db.selectFrom('cor_steps').selectAll().where('letter_id', '=', l.id).orderBy('step').execute() as Promise<Row[]>,
      db.selectFrom('cor_referrals').selectAll().where('letter_id', '=', l.id).orderBy('created_at').execute() as Promise<Row[]>,
      db.selectFrom('cor_access').select('user_id').where('letter_id', '=', l.id).execute() as Promise<Row[]>,
      db.selectFrom('cor_dispatches').selectAll().where('letter_id', '=', l.id).orderBy('created_at').execute() as Promise<Row[]>,
      this.docs.list(db, letterOwner(lid)),
    ]);
    /* letters that answer or cite this one */
    const back = await db.selectFrom('cor_links as k').innerJoin('cor_letters as s', 's.id', 'k.letter_id').select(['k.kind', 's.id', 's.number', 's.subject', 's.direction', 's.state', 's.number_on', 's.classification']).where('k.target_letter_id', '=', l.id).where('s.state', 'not in', ['discarded']).execute() as Row[];
    const users = [...new Set([l.author_id, l.signer_id, ...steps.map((s) => s.user_id), ...referrals.flatMap((x) => [x.from_user, x.to_user]), ...access.map((a) => a.user_id)].filter(Boolean).map((b) => fromBin(b)))];
    const names = await this.identity.namesOf(users);
    const nm = (u: unknown) => (u ? names.get(fromBin(u as Buffer))?.displayName ?? null : null);
    const cur = steps.find((s) => s.state === 'pending');
    const mineStep = !!cur && fromBin(cur.user_id) === me;
    const author = !!l.author_id && fromBin(l.author_id) === me;
    const hidden = (c: string) => c !== 'normal' && sightOf({ classification: c as Classification, named: [] }, { userId: me, view: r.view, register: r.register, confidential: r.confidential }) !== 'full';
    return {
      ...base, sight,
      body: json<LNode | null>(l.body, null), layout: l.direction === 'in' ? null : cleanLayout(json(l.layout, null), l.lang === 'fa' ? 'rtl' : 'ltr'), closing: l.closing ?? null, binding: !!l.binding,
      senderRef: l.sender_ref ?? null, senderDate: day(l.sender_date), receivedVia: l.received_via ?? null, shams: l.shams ?? null, voidReason: l.void_reason ?? null,
      author: { id: id(l.author_id), name: nm(l.author_id) }, signer: l.signer_id ? { id: fromBin(l.signer_id), name: nm(l.signer_id) } : null, signedAt: iso(l.signed_at), stampId: id(l.stamp_id), pdfSha256: l.pdf_sha256 ?? null,
      links: links.map((k) => ({ kind: k.kind, letterId: id(k.target_letter_id), number: k.number ?? null, subject: k.target_letter_id && hidden(k.classification) ? null : k.subject ?? null, direction: k.direction ?? null, date: day(k.number_on), module: k.target_module ?? null, type: k.target_type ?? null, targetId: id(k.target_id), label: k.label ?? null })),
      backlinks: back.map((b) => ({ kind: b.kind, letterId: fromBin(b.id), number: b.number ?? null, subject: hidden(b.classification) ? null : b.subject, direction: b.direction, state: b.state, date: day(b.number_on) })),
      steps: steps.map((s) => ({ step: s.step, role: s.role, userId: fromBin(s.user_id), name: nm(s.user_id), state: s.state, note: s.note ?? null, decidedAt: iso(s.decided_at) })),
      referrals: referrals.map((x) => ({ id: fromBin(x.id), from: { id: fromBin(x.from_user), name: nm(x.from_user) }, to: { id: fromBin(x.to_user), name: nm(x.to_user) }, instruction: x.instruction, note: x.note ?? null, dueOn: day(x.due_on), state: x.state, doneNote: x.done_note ?? null, doneAt: iso(x.done_at), createdAt: iso(x.created_at), overdue: x.state === 'open' && !!x.due_on && today() > day(x.due_on)! })),
      access: access.map((a) => ({ id: fromBin(a.user_id), name: nm(a.user_id) })),
      dispatches: dispatches.map((d) => ({ id: fromBin(d.id), method: d.method, sentOn: day(d.sent_on), recipients: d.recipients ?? null, tracking: d.tracking ?? null, deliveredOn: day(d.delivered_on), messageId: d.message_id ?? null, delivered: d.delivered === null ? null : !!d.delivered, pdfSha256: d.pdf_sha256 ?? null, note: d.note ?? null, at: iso(d.created_at) })),
      files: files.map((f) => ({ id: f.id, name: f.name, mime: f.mime, kind: f.kind, size: f.size, role: f.role })),
      rights: {
        edit: (author && (l.state === 'draft')) || (r.register && l.state === 'registered'),
        submit: author && l.state === 'draft', discard: author && l.state === 'draft',
        review: mineStep && cur?.role === 'review' && l.state === 'in-review',
        sign: mineStep && cur?.role === 'sign' && l.state === 'awaiting-signature' && r.sign,
        dispatch: (r.register || author) && (l.state === 'issued' || l.state === 'sent'),
        refer: r.register || author || referrals.some((x) => fromBin(x.to_user) === me),
        close: (r.register || author) && canAct(l.state as LetterState, 'close'),
        void: r.register && canAct(l.state as LetterState, 'void'),
        reply: r.write && l.direction === 'in' && l.state !== 'voided',
      },
    };
  }

  private summary(l: Row, parties: Row[], sight: Sight) {
    const reply = replyStatus({ direction: l.direction, state: l.state, replyRequired: !!l.reply_required, dueOn: day(l.due_on), awaiting: parties.filter((p) => p.answer_required).map((p) => ({ answered: !!p.answered_by })), answered: !!l.answered }, today());
    const from = parties.filter((p) => p.role === 'from').map((p) => ({ name: p.name, organization: p.organization ?? null }));
    const to = parties.filter((p) => p.role === 'to').map((p) => ({ name: p.name, title: p.title ?? null, organization: p.organization ?? null, email: sight === 'full' ? p.email ?? null : null, userId: id(p.user_id), contactId: id(p.contact_id), answerRequired: !!p.answer_required, answered: !!p.answered_by }));
    return {
      id: fromBin(l.id), legalEntityId: fromBin(l.legal_entity_id), projectId: id(l.project_id), direction: l.direction as LetterDirection, kind: l.kind, state: l.state as LetterState,
      number: l.number ?? null, numberOn: day(l.number_on), receivedOn: day(l.received_on), subject: subjectFor(l.subject, l.classification, sight), classification: l.classification, urgency: l.urgency,
      replyRequired: !!l.reply_required, dueOn: day(l.due_on), reply, from, to,
      cc: sight === 'full' ? parties.filter((p) => p.role === 'cc').map((p) => ({ name: p.name, title: p.title ?? null, organization: p.organization ?? null, email: p.email ?? null, userId: id(p.user_id), contactId: id(p.contact_id) })) : [],
      lang: l.lang, version: Number(l.version), createdAt: iso(l.created_at), updatedAt: iso(l.updated_at),
    };
  }

  /* the register and the boxes of the kartable */
  async list(ctx: RequestContext, q: { box?: string; direction?: LetterDirection; legalEntityId?: string; projectId?: string; q?: string; from?: string; to?: string }) {
    const me = this.me(ctx);
    const db = this.db(ctx);
    const filters = await Promise.all([P.view, P.write, P.register, P.confidential, P.sign].map((p) => this.authz.scopeFilter(ctx, p)));
    const cols = { legalEntity: 'l.legal_entity_id', project: 'l.project_id' };
    const base = () => {
      let b = db.selectFrom('cor_letters as l').selectAll('l').where('l.state', '!=', 'discarded');
      if (q.direction) b = b.where('l.direction', '=', q.direction);
      if (q.legalEntityId) b = b.where('l.legal_entity_id', '=', toBin(q.legalEntityId));
      if (q.projectId) b = b.where('l.project_id', '=', toBin(q.projectId));
      if (q.from) b = b.where((eb) => eb.or([eb('l.number_on', '>=', q.from!), eb.and([eb('l.number_on', 'is', null), eb('l.created_at', '>=', `${q.from} 00:00:00`)])]));
      if (q.to) b = b.where((eb) => eb.or([eb('l.number_on', '<=', q.to!), eb.and([eb('l.number_on', 'is', null), eb('l.created_at', '<=', `${q.to} 23:59:59`)])]));
      return b;
    };
    const byId = new Map<string, Row>();
    for (const f of filters) for (const x of await applyScope(base(), f, cols).orderBy('l.created_at', 'desc').limit(3000).execute() as Row[]) byId.set(fromBin(x.id), x);
    /* letters where I am named, wherever they are */
    const mine = new Set<string>();
    const ids = [
      ...(await db.selectFrom('cor_steps').select('letter_id').where('user_id', '=', toBin(me)).execute() as Row[]),
      ...(await db.selectFrom('cor_referrals').select('letter_id').where((eb) => eb.or([eb('to_user', '=', toBin(me)), eb('from_user', '=', toBin(me))])).execute() as Row[]),
      ...(await db.selectFrom('cor_access').select('letter_id').where('user_id', '=', toBin(me)).execute() as Row[]),
      ...(await db.selectFrom('cor_letters').select('id as letter_id').where((eb) => eb.or([eb('author_id', '=', toBin(me)), eb('signer_id', '=', toBin(me))])).execute() as Row[]),
    ].map((x) => fromBin(x.letter_id));
    for (const i of ids) mine.add(i);
    const missing = [...mine].filter((i) => !byId.has(i));
    if (missing.length) for (const x of await base().where('l.id', 'in', missing.map(toBin)).execute() as Row[]) byId.set(fromBin(x.id), x);
    const rows = [...byId.values()];
    if (!rows.length) return { items: [], counts: {} };
    const lids = rows.map((r) => r.id);
    const [parties, steps, refs, access] = await Promise.all([
      db.selectFrom('cor_parties').selectAll().where('letter_id', 'in', lids).orderBy('sort').execute() as Promise<Row[]>,
      db.selectFrom('cor_steps').select(['letter_id', 'user_id', 'role', 'state', 'step']).where('letter_id', 'in', lids).orderBy('step').execute() as Promise<Row[]>,
      db.selectFrom('cor_referrals').select(['letter_id', 'from_user', 'to_user', 'state', 'due_on', 'instruction']).where('letter_id', 'in', lids).execute() as Promise<Row[]>,
      db.selectFrom('cor_access').select(['letter_id', 'user_id']).where('letter_id', 'in', lids).execute() as Promise<Row[]>,
    ]);
    const group = <T extends Row>(xs: T[]) => { const m = new Map<string, T[]>(); for (const x of xs) { const k = fromBin(x.letter_id); m.set(k, [...(m.get(k) ?? []), x]); } return m; };
    const pBy = group(parties); const sBy = group(steps); const rBy = group(refs); const aBy = group(access);
    const rightsCache = new Map<string, Rights>();
    const rightsOf = async (le: string, pj: string | null) => { const k = `${le}|${pj ?? ''}`; if (!rightsCache.has(k)) rightsCache.set(k, await this.rights(ctx, le, pj).catch(() => ({ view: false, write: false, register: false, sign: false, confidential: false, settings: false }))); return rightsCache.get(k)!; };
    const t = today();
    const needle = q.q?.trim().toLowerCase();
    const items = [];
    const counts: Record<string, number> = { action: 0, sign: 0, drafts: 0, dispatch: 0, 'awaiting-us': 0, 'awaiting-them': 0, overdue: 0 };
    for (const l of rows) {
      const k = fromBin(l.id);
      const r = await rightsOf(fromBin(l.legal_entity_id), id(l.project_id));
      const named = [l.author_id, l.signer_id].filter(Boolean).map((b) => fromBin(b))
        .concat((sBy.get(k) ?? []).map((s) => fromBin(s.user_id)), (pBy.get(k) ?? []).filter((p) => p.user_id).map((p) => fromBin(p.user_id)), (rBy.get(k) ?? []).flatMap((x) => [fromBin(x.from_user), fromBin(x.to_user)]), (aBy.get(k) ?? []).map((a) => fromBin(a.user_id)));
      const sight = sightOf({ classification: l.classification, named }, { userId: me, view: r.view, register: r.register, confidential: r.confidential });
      if (sight === 'none') continue;
      const s = this.summary(l, pBy.get(k) ?? [], sight);
      const cur = (sBy.get(k) ?? []).find((x) => x.state === 'pending');
      const openRefs = (rBy.get(k) ?? []).filter((x) => x.state === 'open' && fromBin(x.to_user) === me);
      const boxes: string[] = [];
      if (openRefs.length) boxes.push('action');
      if (cur && fromBin(cur.user_id) === me && (l.state === 'in-review' || l.state === 'awaiting-signature')) boxes.push('sign');
      if (l.state === 'draft' && l.author_id && fromBin(l.author_id) === me) boxes.push('drafts');
      if (l.state === 'issued' && (r.register || (l.author_id && fromBin(l.author_id) === me))) boxes.push('dispatch');
      if (s.reply.court === 'us') boxes.push('awaiting-us');
      if (s.reply.court === 'them') boxes.push('awaiting-them');
      if (s.reply.overdue || openRefs.some((x) => x.due_on && t > day(x.due_on)!)) boxes.push('overdue');
      for (const b of boxes) counts[b] = (counts[b] ?? 0) + 1;
      if (q.box && q.box !== 'all' && !boxes.includes(q.box)) continue;
      if (needle && !`${s.number ?? ''} ${s.subject ?? ''} ${l.sender_ref ?? ''} ${s.from.map((x) => `${x.name} ${x.organization ?? ''}`).join(' ')} ${s.to.map((x) => `${x.name} ${x.organization ?? ''}`).join(' ')} ${sight === 'full' ? l.body_text ?? '' : ''}`.toLowerCase().includes(needle)) continue;
      items.push({ ...s, sight, boxes, senderRef: sight === 'full' ? l.sender_ref ?? null : null, referralDue: openRefs.map((x) => day(x.due_on)).filter(Boolean).sort()[0] ?? null });
    }
    items.sort((a, b) => String(b.numberOn ?? b.createdAt).localeCompare(String(a.numberOn ?? a.createdAt)) || String(b.number ?? '').localeCompare(String(a.number ?? '')));
    return { items, counts };
  }

  /* ---------------------------------------------------------------- writing */
  private checkParties(parties: PartyBody[], direction: LetterDirection) {
    if (direction !== 'in' && !parties.some((p) => p.role === 'to')) throw invalid('parties', 'to', 'A letter needs a recipient');
    for (const [i, p] of parties.entries()) if (p.email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(p.email)) throw invalid(`parties.${i}.email`, 'email', 'Not an e-mail address');
  }
  /* fresh: a letter just inserted has nothing to remove; deleting rows that do not exist takes gap locks in MariaDB, and
     two letters written at once then deadlock on their inserts (DEF-151, seen on staging) */
  private async writeChildren(trx: Kysely<any>, ctx: RequestContext, lid: string, me: string, b: { parties: PartyBody[]; links?: LinkBody[]; access?: string[] }, fresh = false) {
    const L = toBin(lid);
    if (!fresh) await trx.deleteFrom('cor_parties').where('letter_id', '=', L).execute();
    let sort = 0;
    for (const p of b.parties) {
      await trx.insertInto('cor_parties').values({ id: toBin(uuidv7()), letter_id: L, role: p.role, contact_id: p.contactId ? toBin(p.contactId) : null, user_id: p.userId ? toBin(p.userId) : null, name: p.name.trim(), title: p.title?.trim() || null, organization: p.organization?.trim() || null, email: p.email?.trim() || null, answer_required: p.role === 'to' && p.answerRequired !== false, sort: sort++, created_by: toBin(me), updated_by: toBin(me) }).execute();
    }
    if (!fresh) await trx.deleteFrom('cor_links').where('letter_id', '=', L).execute();
    for (const k of b.links ?? []) {
      const t = await trx.selectFrom('cor_letters').select(['id', 'state']).where('id', '=', toBin(k.letterId)).executeTakeFirst() as Row | undefined;
      if (!t || t.state === 'discarded' || k.letterId === lid) throw invalid('links', k.letterId, 'A linked letter does not exist');
      const { sight } = await this.load(ctx, k.letterId);
      if (sight !== 'full') throw invalid('links', k.letterId, 'A linked letter is not open to you');
      await trx.insertInto('cor_links').values({ id: toBin(uuidv7()), letter_id: L, kind: k.kind, target_letter_id: toBin(k.letterId), created_by: toBin(me), updated_by: toBin(me) }).execute();
    }
    if (!fresh) await trx.deleteFrom('cor_access').where('letter_id', '=', L).execute();
    for (const u of [...new Set(b.access ?? [])]) await trx.insertInto('cor_access').values({ id: toBin(uuidv7()), letter_id: L, user_id: toBin(u), created_by: toBin(me), updated_by: toBin(me) }).execute();
  }
  private async due(db: Kysely<any>, le: string, projectId: string | null, from: string): Promise<string> {
    const s = await this.settingsRow(db, le);
    const cal = s.working_days ? await this.calendars.forPlace(db, { projectId }) : null;
    return dueDate(from, Number(s.reply_days ?? 7), cal);
  }
  private doc(body: unknown): LNode {
    const r = cleanDoc(body);
    if ('issue' in r) throw invalid('body', r.issue, 'The text of the letter has content PAX does not keep');
    return r.doc;
  }

  async createDraft(ctx: RequestContext, b: DraftBody): Promise<{ id: string }> {
    const me = this.me(ctx);
    const r = await this.rights(ctx, b.legalEntityId, b.projectId ?? null);
    if (!r.write) throw denied('Writing letters needs its right');
    this.checkParties(b.parties, b.direction);
    const doc = this.doc(b.body);
    const lid = uuidv7();
    const lang = b.lang ?? 'fa';
    await retryDeadlock(() => this.db(ctx).transaction().execute(async (trx) => {
      await trx.insertInto('cor_letters').values({
        id: toBin(lid), legal_entity_id: toBin(b.legalEntityId), project_id: b.projectId ? toBin(b.projectId) : null, direction: b.direction, kind: b.kind, state: 'draft',
        subject: b.subject.trim(), body: JSON.stringify(doc), body_text: docText(doc).slice(0, 60000), layout: JSON.stringify(cleanLayout(b.layout ?? (await this.settingsRow(trx, b.legalEntityId)).layoutJson, lang === 'fa' ? 'rtl' : 'ltr')), lang, closing: b.closing?.trim() || null,
        classification: b.classification ?? 'normal', urgency: b.urgency ?? 'normal', binding: !!b.binding, reply_required: !!b.replyRequired, due_on: b.dueOn ?? null,
        author_id: toBin(me), signer_id: b.signerId ? toBin(b.signerId) : null, created_by: toBin(me), updated_by: toBin(me),
      }).execute();
      await this.writeChildren(trx, ctx, lid, me, b, true);
      await this.setSteps(trx, lid, me, b.reviewers ?? [], b.signerId ?? null, true);
      await this.docs.sync(trx, ctx, letterOwner(lid), 'attachment', b.attachments ?? []);
      await this.audit.record(trx, ctx, { action: 'correspondence.letter.drafted', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: { direction: b.direction, kind: b.kind, classification: b.classification ?? 'normal' } });
    }));
    return { id: lid };
  }
  private async setSteps(trx: Kysely<any>, lid: string, me: string, reviewers: string[], signer: string | null, fresh = false) {
    if (!fresh) await trx.deleteFrom('cor_steps').where('letter_id', '=', toBin(lid)).execute();
    let n = 1;
    for (const u of [...new Set(reviewers)].filter((x) => x !== signer)) await trx.insertInto('cor_steps').values({ id: toBin(uuidv7()), letter_id: toBin(lid), step: n++, role: 'review', user_id: toBin(u), state: 'pending', created_by: toBin(me), updated_by: toBin(me) }).execute();
    if (signer) await trx.insertInto('cor_steps').values({ id: toBin(uuidv7()), letter_id: toBin(lid), step: n, role: 'sign', user_id: toBin(signer), state: 'pending', created_by: toBin(me), updated_by: toBin(me) }).execute();
  }

  async updateDraft(ctx: RequestContext, lid: string, b: DraftBody & { expectedVersion: number }) {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const { l } = await this.load(ctx, lid, trx);
      if (l.direction === 'in') throw state('An incoming letter is changed with its registration');
      if (l.state !== 'draft') throw state('Only a draft is edited; a signed letter is frozen');
      if (!l.author_id || fromBin(l.author_id) !== me) throw denied('Only its writer edits a draft');
      if (b.legalEntityId !== fromBin(l.legal_entity_id)) throw invalid('legalEntityId', 'fixed', 'The legal entity of a letter does not change');
      const r = await this.rights(ctx, b.legalEntityId, b.projectId ?? null);
      if (!r.write) throw denied('Writing letters needs its right');
      this.checkParties(b.parties, l.direction);
      const doc = this.doc(b.body);
      const lang = b.lang ?? l.lang;
      const u = await trx.updateTable('cor_letters').set((eb) => ({
        project_id: b.projectId ? toBin(b.projectId) : null, kind: b.kind, subject: b.subject.trim(), body: JSON.stringify(doc), body_text: docText(doc).slice(0, 60000),
        layout: JSON.stringify(cleanLayout(b.layout ?? json(l.layout, null), lang === 'fa' ? 'rtl' : 'ltr')), lang, closing: b.closing?.trim() || null,
        classification: b.classification ?? 'normal', urgency: b.urgency ?? 'normal', binding: !!b.binding, reply_required: !!b.replyRequired, due_on: b.dueOn ?? null,
        signer_id: b.signerId ? toBin(b.signerId) : null, updated_by: toBin(me), version: eb('version', '+', 1),
      })).where('id', '=', l.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw conflict();
      await this.writeChildren(trx, ctx, lid, me, b);
      await this.setSteps(trx, lid, me, b.reviewers ?? [], b.signerId ?? null);
      await this.docs.sync(trx, ctx, letterOwner(lid), 'attachment', b.attachments ?? []);
    });
  }

  private async bump(trx: Kysely<any>, l: Row, me: string, expected: number, set: Row) {
    const u = await trx.updateTable('cor_letters').set((eb) => ({ ...set, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', l.id).where('version', '=', expected).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw conflict();
  }
  private async signatories(db: Kysely<any>) {
    return (await db.selectFrom('cor_signatories').selectAll().execute() as Row[]).map((s) => ({ id: fromBin(s.id), userId: fromBin(s.user_id), legalEntityId: fromBin(s.legal_entity_id), active: !!s.active, validFrom: day(s.valid_from), validTo: day(s.valid_to), mayBind: !!s.may_bind, title: s.title ?? null, stampId: id(s.stamp_id) }));
  }

  async submit(ctx: RequestContext, lid: string, expectedVersion: number) {
    const me = this.me(ctx);
    let notifyUser: string | null = null; let subject = '';
    await retryDeadlock(() => this.db(ctx).transaction().execute(async (trx) => {
      const { l } = await this.load(ctx, lid, trx);
      if (!canAct(l.state, 'submit') || l.direction === 'in') throw state('Only a draft is sent for signature');
      if (!l.author_id || fromBin(l.author_id) !== me) throw denied('Only its writer sends a draft on');
      if (!l.signer_id) throw invalid('signerId', 'required', 'Choose who signs the letter');
      const issue = signIssue(await this.signatories(trx), fromBin(l.signer_id), fromBin(l.legal_entity_id), today(), !!l.binding);
      if (issue) throw invalid('signerId', issue, 'This person may not sign this letter today');
      const steps = await trx.selectFrom('cor_steps').selectAll().where('letter_id', '=', l.id).orderBy('step').execute() as Row[];
      if (!steps.some((s) => s.role === 'sign')) await this.setSteps(trx, lid, me, [], fromBin(l.signer_id));
      await trx.updateTable('cor_steps').set({ state: 'pending', note: null, decided_at: null }).where('letter_id', '=', l.id).execute();
      const first = (await trx.selectFrom('cor_steps').selectAll().where('letter_id', '=', l.id).orderBy('step').execute() as Row[])[0]!;
      await this.bump(trx, l, me, expectedVersion, { state: first.role === 'review' ? 'in-review' : 'awaiting-signature' });
      notifyUser = fromBin(first.user_id); subject = l.subject;
      await this.audit.record(trx, ctx, { action: 'correspondence.letter.submitted', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: { to: first.role } });
      await this.notify.notify(trx, { recipientUserId: notifyUser, kind: 'correspondence.sign', title: first.role === 'review' ? `Letter to review: ${subject}`.slice(0, 200) : `Letter to sign: ${subject}`.slice(0, 200), link: `/correspondence/${lid}` });
    }));
  }

  async review(ctx: RequestContext, lid: string, b: { approve: boolean; note?: string | null; expectedVersion: number }) {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const { l } = await this.load(ctx, lid, trx);
      const steps = await trx.selectFrom('cor_steps').selectAll().where('letter_id', '=', l.id).orderBy('step').forUpdate().execute() as Row[];
      const cur = steps.find((s) => s.state === 'pending');
      if (!cur || fromBin(cur.user_id) !== me || !['in-review', 'awaiting-signature'].includes(l.state)) throw denied('Not your turn on this letter');
      if (!b.approve) {
        if (!b.note?.trim()) throw invalid('note', 'required', 'Say why the letter goes back');
        await trx.updateTable('cor_steps').set({ state: 'returned', note: b.note.trim(), decided_at: new Date().toISOString().slice(0, 23).replace('T', ' ') }).where('id', '=', cur.id).execute();
        await this.bump(trx, l, me, b.expectedVersion, { state: 'draft' });
        await this.audit.record(trx, ctx, { action: 'correspondence.letter.returned', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: { note: b.note.trim() } });
        if (l.author_id) await this.notify.notify(trx, { recipientUserId: fromBin(l.author_id), kind: 'correspondence.returned', title: `Letter returned: ${l.subject}`.slice(0, 200), body: b.note.trim().slice(0, 500), link: `/correspondence/${lid}` });
        return;
      }
      if (cur.role !== 'review') throw state('The signer signs the letter (sign)');
      await trx.updateTable('cor_steps').set({ state: 'done', note: b.note?.trim() || null, decided_at: new Date().toISOString().slice(0, 23).replace('T', ' ') }).where('id', '=', cur.id).execute();
      const next = steps.find((s) => s.step > cur.step && s.state === 'pending')!;
      await this.bump(trx, l, me, b.expectedVersion, { state: next.role === 'review' ? 'in-review' : 'awaiting-signature' });
      await this.audit.record(trx, ctx, { action: 'correspondence.letter.reviewed', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: {} });
      await this.notify.notify(trx, { recipientUserId: fromBin(next.user_id), kind: 'correspondence.sign', title: `${next.role === 'review' ? 'Letter to review' : 'Letter to sign'}: ${l.subject}`.slice(0, 200), link: `/correspondence/${lid}` });
    });
  }

  /* signature: the number and the date from the secretariat's register, the PDF typeset once and frozen */
  async sign(ctx: RequestContext, lid: string, expectedVersion: number) {
    const me = this.me(ctx);
    return retryDeadlock(() => this.db(ctx).transaction().execute(async (trx) => {
      const { l, r } = await this.load(ctx, lid, trx);
      if (!canAct(l.state, 'sign')) throw state('The letter is not waiting for a signature');
      const steps = await trx.selectFrom('cor_steps').selectAll().where('letter_id', '=', l.id).orderBy('step').forUpdate().execute() as Row[];
      const cur = steps.find((s) => s.state === 'pending');
      if (!cur || cur.role !== 'sign' || fromBin(cur.user_id) !== me) throw denied('Not your signature');
      if (!r.sign) throw denied('Signing letters needs its right');
      const people = await this.signatories(trx);
      const issue = signIssue(people, me, fromBin(l.legal_entity_id), today(), !!l.binding);
      if (issue) throw new ProblemException(403, 'not-a-signatory', 'You may not sign this letter today', {}, [{ path: 'signer', message: issue }]);
      const sig = people.find((p) => p.userId === me && p.legalEntityId === fromBin(l.legal_entity_id) && p.active)!;
      const number = await this.nextNumber(trx, l, today());
      const at = new Date().toISOString().slice(0, 23).replace('T', ' ');
      await trx.updateTable('cor_steps').set({ state: 'done', decided_at: at }).where('id', '=', cur.id).execute();
      const signed = { ...l, state: 'issued', number, number_on: today(), signed_at: at, signer_id: toBin(me), stamp_id: sig.stampId ? toBin(sig.stampId) : null };
      const pdf = await this.render(ctx, trx, signed, true);
      const sha = createHash('sha256').update(pdf).digest('hex');
      const f = await this.docs.upload(ctx, `${number}.pdf`, pdf);
      await this.docs.sync(trx, ctx, letterOwner(lid), 'output', [f.id]);
      await this.bump(trx, l, me, expectedVersion, { state: 'issued', number, number_on: today(), signed_at: at, signer_id: toBin(me), stamp_id: signed.stamp_id, pdf_file_id: toBin(f.id), pdf_sha256: sha });
      /* an answer issued: the incoming letter it answers is answered */
      const answers = await trx.selectFrom('cor_links as k').innerJoin('cor_letters as t', 't.id', 'k.target_letter_id').select(['t.id']).where('k.letter_id', '=', l.id).where('k.kind', '=', 'reply-to').where('t.direction', '=', 'in').execute() as Row[];
      for (const a of answers) await trx.updateTable('cor_letters').set({ answered: true }).where('id', '=', a.id).execute();
      await this.audit.record(trx, ctx, { action: 'correspondence.letter.signed', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: { number, sha256: sha } });
      if (l.author_id && fromBin(l.author_id) !== me) await this.notify.notify(trx, { recipientUserId: fromBin(l.author_id), kind: 'correspondence.signed', title: `Letter signed: ${number}`, link: `/correspondence/${lid}` });
      return { number, sha256: sha };
    }));
  }

  private async nextNumber(trx: Kysely<any>, l: Row, date: string): Promise<string> {
    const { entity, project } = await this.placeOf(trx, fromBin(l.legal_entity_id), id(l.project_id));
    const dir = l.direction as LetterDirection;
    const def = defaultSeries(project ? 'project' : 'company');
    const calendar = entity.country === 'IR' ? 'persian' : 'gregorian';
    return this.numbering.next(trx, {
      documentType: SERIES[dir], scope: { projectId: project ? fromBin(project.id) : null, legalEntityId: fromBin(l.legal_entity_id) }, date, vars: { PRJ: project?.code ?? '', DIR: DIR_CODE[dir] },
      owner: { module: 'correspondence', type: 'letter', id: fromBin(l.id) },
      fallback: project ? { scope: { type: 'project', id: fromBin(project.id) }, ...def, calendar, assignOn: 'submit' } : { scope: { type: 'legal-entity', id: fromBin(l.legal_entity_id) }, ...def, calendar, assignOn: 'submit' },
    });
  }

  /* ---------------------------------------------------------------- incoming */
  async registerIncoming(ctx: RequestContext, b: IncomingBody): Promise<{ id: string; number: string }> {
    const me = this.me(ctx);
    const r = await this.rights(ctx, b.legalEntityId, b.projectId ?? null);
    if (!r.register) throw denied('Registering letters needs the secretariat right');
    if (!b.scan.length) throw invalid('scan', 'required', 'The letter as received (its PDF scan) is needed');
    const lid = uuidv7();
    return retryDeadlock(() => this.db(ctx).transaction().execute(async (trx) => {
      const due = b.replyRequired ? b.dueOn ?? await this.due(trx, b.legalEntityId, b.projectId ?? null, b.receivedOn) : null;
      await trx.insertInto('cor_letters').values({
        id: toBin(lid), legal_entity_id: toBin(b.legalEntityId), project_id: b.projectId ? toBin(b.projectId) : null, direction: 'in', kind: b.kind, state: 'registered',
        sender_ref: b.senderRef?.trim() || null, sender_date: b.senderDate ?? null, received_on: b.receivedOn, received_via: b.receivedVia ?? null, shams: b.shams?.trim() || null,
        subject: b.subject.trim(), body_text: b.note?.trim() || null, classification: b.classification ?? 'normal', urgency: b.urgency ?? 'normal', reply_required: !!b.replyRequired, due_on: due,
        author_id: toBin(me), created_by: toBin(me), updated_by: toBin(me),
      }).execute();
      const row = await trx.selectFrom('cor_letters').selectAll().where('id', '=', toBin(lid)).executeTakeFirstOrThrow() as Row;
      const number = await this.nextNumber(trx, row, b.receivedOn);
      await trx.updateTable('cor_letters').set({ number, number_on: b.receivedOn }).where('id', '=', toBin(lid)).execute();
      await this.writeChildren(trx, ctx, lid, me, { parties: [{ ...b.from, role: 'from' }, ...(b.to ?? []).map((p) => ({ ...p, role: 'to' as const, answerRequired: false }))], links: b.links, access: b.access }, true);
      await this.docs.sync(trx, ctx, letterOwner(lid), 'signed_copy', b.scan);
      await this.docs.sync(trx, ctx, letterOwner(lid), 'attachment', b.attachments ?? []);
      await this.markAnswered(trx, b.links ?? [], b.from);
      for (const ref of b.referrals ?? []) await this.addReferral(trx, ctx, row, me, ref);
      await this.audit.record(trx, ctx, { action: 'correspondence.letter.registered', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: { number, senderRef: b.senderRef ?? null } });
      return { id: lid, number };
    }));
  }
  /* F-111: how many of the project's letters out still wait for the answer they asked for (weekly report follow-ups) */
  async awaitingReply(db: Kysely<any>, le: string | null, projectId: string): Promise<{ waiting: number; overdue: number }> {
    let q = db.selectFrom('cor_letters').select(['id', 'due_on', 'answered']).where('project_id', '=', toBin(projectId)).where('direction', '=', 'out').where('reply_required', '=', true).where('state', 'in', ['issued', 'sent']);
    if (le) q = q.where('legal_entity_id', '=', toBin(le));
    const rows = await q.limit(5000).execute() as Row[];
    if (!rows.length) return { waiting: 0, overdue: 0 };
    const replied = new Set((await db.selectFrom('cor_links').select(['target_letter_id']).where('kind', '=', 'reply-to').where('target_letter_id', 'in', rows.map((r) => r.id)).execute() as Row[]).map((r) => fromBin(r.target_letter_id)));
    const open = rows.filter((r) => !r.answered && !replied.has(fromBin(r.id)));
    const today = new Date().toISOString().slice(0, 10);
    return { waiting: open.length, overdue: open.filter((r) => r.due_on && day(r.due_on)! < today).length };
  }

  /* F-020: the project's letters of a day (out by their number date, in by the date received), for the daily report */
  async dayLetters(db: Kysely<any>, projectId: string, date: string): Promise<{ id: string; direction: string; number: string | null; subject: string; party: string | null; replyDue: string | null }[]> {
    const rows = await db.selectFrom('cor_letters').select(['id', 'direction', 'number', 'subject', 'due_on', 'reply_required', 'classification']).where('project_id', '=', toBin(projectId)).where('state', '!=', 'void').where('state', '!=', 'draft')
      .where((eb) => eb.or([eb.and([eb('direction', '=', 'out'), eb('number_on', '=', date)]), eb.and([eb('direction', '=', 'in'), eb('received_on', '=', date)])])).orderBy('number').limit(200).execute() as Row[];
    const open = rows.filter((r) => r.classification === 'normal');
    const parties = open.length ? await db.selectFrom('cor_parties').select(['letter_id', 'role', 'name', 'organization']).where('letter_id', 'in', open.map((r) => r.id)).execute() as Row[] : [];
    return open.map((r) => {
      const p = parties.find((x) => fromBin(x.letter_id) === fromBin(r.id) && x.role === (r.direction === 'out' ? 'to' : 'from'));
      return { id: fromBin(r.id), direction: r.direction, number: r.number ?? null, subject: r.subject, party: p ? (p.organization ?? p.name) : null, replyDue: r.reply_required ? day(r.due_on) : null };
    });
  }

  /* F-052 (legacy fmLateRows): the project's letters out that asked for an answer by a date, with the date the first
     answer was received (an incoming letter linked as its reply); read by contracts for the late answers of the client */
  async answersDueOf(db: Kysely<any>, le: string, projectId: string | null): Promise<{ id: string; number: string | null; subject: string; sentOn: string | null; dueOn: string; answeredOn: string | null }[]> {
    let q = db.selectFrom('cor_letters').select(['id', 'number', 'number_on', 'subject', 'due_on']).where('legal_entity_id', '=', toBin(le)).where('direction', '=', 'out')
      .where('reply_required', '=', true).where('due_on', 'is not', null).where('state', 'in', ['issued', 'sent', 'closed']);
    q = projectId ? q.where('project_id', '=', toBin(projectId)) : q;
    const rows = await q.orderBy('due_on').limit(2000).execute() as Row[];
    if (!rows.length) return [];
    const replies = await db.selectFrom('cor_links as k').innerJoin('cor_letters as r', 'r.id', 'k.letter_id').select(['k.target_letter_id', 'r.received_on', 'r.number_on'])
      .where('k.kind', '=', 'reply-to').where('k.target_letter_id', 'in', rows.map((x) => x.id)).where('r.direction', '=', 'in').where('r.state', '!=', 'void').execute() as Row[];
    const sent = await db.selectFrom('cor_dispatches').select(['letter_id', 'sent_on']).where('letter_id', 'in', rows.map((x) => x.id)).execute() as Row[];
    return rows.map((x) => {
      const id = fromBin(x.id);
      const answers = replies.filter((y) => fromBin(y.target_letter_id) === id).map((y) => day(y.received_on ?? y.number_on)).filter((d): d is string => !!d).sort();
      const s = sent.filter((y) => fromBin(y.letter_id) === id).map((y) => day(y.sent_on)!).sort();
      return { id, number: x.number ?? null, subject: x.subject, sentOn: s[0] ?? day(x.number_on), dueOn: day(x.due_on)!, answeredOn: answers[0] ?? null };
    });
  }

  /* an incoming letter answering ours: the matching recipient is answered (by name or organization; the only one when
     one alone was asked) */
  private async markAnswered(trx: Kysely<any>, links: LinkBody[], from: PartyBody) {
    for (const k of links.filter((x) => x.kind === 'reply-to')) {
      const ps = await trx.selectFrom('cor_parties').selectAll().where('letter_id', '=', toBin(k.letterId)).where('answer_required', '=', true).where('answered_by', 'is', null).execute() as Row[];
      const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();
      const hit = ps.find((p) => (from.contactId && p.contact_id && fromBin(p.contact_id) === from.contactId) || (from.organization && norm(p.organization) === norm(from.organization)) || norm(p.name) === norm(from.name)) ?? (ps.length === 1 ? ps[0] : null);
      if (hit) await trx.updateTable('cor_parties').set({ answered_by: toBin(k.letterId) }).where('id', '=', hit.id).execute();
      else await trx.updateTable('cor_letters').set({ answered: true }).where('id', '=', toBin(k.letterId)).execute();
    }
  }

  async updateIncoming(ctx: RequestContext, lid: string, b: Omit<IncomingBody, 'referrals'> & { expectedVersion: number }) {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const { l, r } = await this.load(ctx, lid, trx);
      if (l.direction !== 'in' || l.state !== 'registered') throw state('Only a registered incoming letter is corrected');
      if (!r.register) throw denied('Registering letters needs the secretariat right');
      await this.bump(trx, l, me, b.expectedVersion, { kind: b.kind, subject: b.subject.trim(), sender_ref: b.senderRef?.trim() || null, sender_date: b.senderDate ?? null, received_via: b.receivedVia ?? null, shams: b.shams?.trim() || null, body_text: b.note?.trim() || null,
        classification: b.classification ?? 'normal', urgency: b.urgency ?? 'normal', reply_required: !!b.replyRequired, due_on: b.replyRequired ? b.dueOn ?? day(l.due_on) ?? await this.due(trx, fromBin(l.legal_entity_id), id(l.project_id), day(l.received_on)!) : null });
      await this.writeChildren(trx, ctx, lid, me, { parties: [{ ...b.from, role: 'from' }, ...(b.to ?? []).map((p) => ({ ...p, role: 'to' as const, answerRequired: false }))], links: b.links, access: b.access });
      if (b.scan.length) await this.docs.sync(trx, ctx, letterOwner(lid), 'signed_copy', b.scan);
      await this.docs.sync(trx, ctx, letterOwner(lid), 'attachment', b.attachments ?? []);
      await this.audit.record(trx, ctx, { action: 'correspondence.letter.corrected', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: {} });
    });
  }

  /* ---------------------------------------------------------------- referrals */
  private async addReferral(trx: Kysely<any>, ctx: RequestContext, l: Row, me: string, b: ReferralBody) {
    if (b.toUserId === me) throw invalid('toUserId', 'self', 'A letter is referred to someone else');
    await trx.insertInto('cor_referrals').values({ id: toBin(uuidv7()), letter_id: l.id, from_user: toBin(me), to_user: toBin(b.toUserId), instruction: b.instruction, note: b.note?.trim() || null, due_on: b.dueOn ?? null, state: 'open', created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.notify.notify(trx, { recipientUserId: b.toUserId, kind: 'correspondence.referral', title: `${l.number ?? ''} ${l.classification === 'secret' ? '' : l.subject}`.trim().slice(0, 200), body: b.note?.trim().slice(0, 500), link: `/correspondence/${fromBin(l.id)}` });
  }
  async refer(ctx: RequestContext, lid: string, b: ReferralBody) {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const { l, r, sight } = await this.load(ctx, lid, trx);
      if (sight !== 'full') throw notFound();
      if (['voided', 'discarded'].includes(l.state)) throw state('A voided letter is not referred');
      const mine = await trx.selectFrom('cor_referrals').select('id').where('letter_id', '=', l.id).where('to_user', '=', toBin(me)).executeTakeFirst();
      if (!r.register && !(l.author_id && fromBin(l.author_id) === me) && !mine) throw denied('Only the secretariat, the writer or someone it was referred to refers a letter');
      /* a confidential letter stays confidential: the person referred to is named on it */
      await this.addReferral(trx, ctx, l, me, b);
      await this.audit.record(trx, ctx, { action: 'correspondence.letter.referred', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: { to: b.toUserId, instruction: b.instruction } });
    });
  }
  async referralDone(ctx: RequestContext, rid: string, note: string | null) {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const x = await trx.selectFrom('cor_referrals').selectAll().where('id', '=', toBin(rid)).forUpdate().executeTakeFirst() as Row | undefined;
      if (!x) throw notFound();
      if (fromBin(x.to_user) !== me) throw denied('Only the person it was referred to marks it done');
      if (x.state !== 'open') throw state('Already done');
      await trx.updateTable('cor_referrals').set({ state: 'done', done_note: note?.trim() || null, done_at: new Date().toISOString().slice(0, 23).replace('T', ' ') }).where('id', '=', x.id).execute();
      await this.audit.record(trx, ctx, { action: 'correspondence.referral.done', objectModule: 'correspondence', objectType: 'letter', objectId: fromBin(x.letter_id), changes: { note: note ?? null } });
      await this.notify.notify(trx, { recipientUserId: fromBin(x.from_user), kind: 'correspondence.referral-done', title: 'Referral done', body: note?.trim().slice(0, 500), link: `/correspondence/${fromBin(x.letter_id)}` });
    });
  }

  /* ---------------------------------------------------------------- dispatch, close, void, discard */
  async dispatch(ctx: RequestContext, lid: string, b: DispatchBody & { expectedVersion: number }) {
    const me = this.me(ctx);
    const { l, r } = await this.load(ctx, lid);
    if (!canAct(l.state, 'dispatch')) throw state('Only a signed letter is dispatched');
    if (!r.register && !(l.author_id && fromBin(l.author_id) === me)) throw denied('The secretariat or the writer dispatches a letter');
    let mail: { delivered: boolean; messageId: string | null } | null = null;
    let recipients = b.recipients?.trim() || null;
    if (b.method === 'email') {
      if (!b.email || !b.email.to.length) throw invalid('email.to', 'required', 'An e-mail needs a recipient');
      for (const a of [...b.email.to, ...(b.email.cc ?? [])]) if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(a)) throw invalid('email', a, 'Not an e-mail address');
      const db = this.db(ctx);
      if (!l.pdf_file_id) throw state('The signed PDF is missing');
      const pdf = await this.docs.read(ctx, fromBin(l.pdf_file_id), letterOwner(lid), { log: true });
      const attachments = [{ filename: `${l.number}.pdf`, content: pdf.bytes, contentType: 'application/pdf' }];
      if (b.email.withAttachments) for (const f of (await this.docs.list(db, letterOwner(lid), 'attachment'))) { const x = await this.docs.read(ctx, f.id, letterOwner(lid)); attachments.push({ filename: x.name, content: x.bytes, contentType: x.mime }); }
      const s = await this.settingsRow(db, fromBin(l.legal_entity_id));
      const res = await this.mailer.send({ to: b.email.to.join(', '), cc: b.email.cc, subject: b.email.subject.slice(0, 300), text: b.email.text.slice(0, 20000), kind: 'correspondence.letter', fromName: s.mail_from_name ?? undefined, replyTo: s.mail_reply_to ?? undefined, attachments });
      mail = res ?? { delivered: false, messageId: null };
      recipients = [...b.email.to, ...(b.email.cc ?? []).map((x) => `cc:${x}`)].join(', ').slice(0, 1000);
    }
    await this.db(ctx).transaction().execute(async (trx) => {
      const { l: x } = await this.load(ctx, lid, trx);
      if (!canAct(x.state, 'dispatch')) throw state('Only a signed letter is dispatched');
      const did = uuidv7();
      await trx.insertInto('cor_dispatches').values({ id: toBin(did), letter_id: x.id, method: b.method, sent_on: b.sentOn, recipients, tracking: b.tracking?.trim() || null, delivered_on: b.deliveredOn ?? null, message_id: mail?.messageId?.slice(0, 300) ?? null, delivered: mail ? mail.delivered : null, pdf_sha256: x.pdf_sha256 ?? null, note: b.note?.trim() || null, created_by: toBin(me), updated_by: toBin(me) }).execute();
      const set: Row = { state: 'sent' };
      /* the answer is due from the sending (or the delivery) */
      if (x.reply_required && !x.due_on) set.due_on = await this.due(trx, fromBin(x.legal_entity_id), id(x.project_id), b.deliveredOn ?? b.sentOn);
      await this.bump(trx, x, me, b.expectedVersion, set);
      await this.audit.record(trx, ctx, { action: 'correspondence.letter.dispatched', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: { method: b.method, delivered: mail?.delivered ?? null, messageId: mail?.messageId ?? null } });
    });
    return { delivered: mail?.delivered ?? null, messageId: mail?.messageId ?? null };
  }
  async close(ctx: RequestContext, lid: string, expectedVersion: number) {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const { l, r } = await this.load(ctx, lid, trx);
      if (!canAct(l.state, 'close')) throw state('This letter cannot be closed now');
      if (!r.register && !(l.author_id && fromBin(l.author_id) === me)) throw denied('The secretariat or the writer closes a letter');
      await this.bump(trx, l, me, expectedVersion, { state: 'closed', closed_at: new Date().toISOString().slice(0, 23).replace('T', ' ') });
      await this.audit.record(trx, ctx, { action: 'correspondence.letter.closed', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: {} });
    });
  }
  async void(ctx: RequestContext, lid: string, reason: string, expectedVersion: number) {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const { l, r } = await this.load(ctx, lid, trx);
      if (!canAct(l.state, 'void')) throw state('Only a numbered letter is voided');
      if (!r.register) throw denied('Voiding a letter needs the secretariat right');
      await this.bump(trx, l, me, expectedVersion, { state: 'voided', void_reason: reason.trim() });
      await this.numbering.void(trx, 'correspondence', lid);
      await this.audit.record(trx, ctx, { action: 'correspondence.letter.voided', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: { number: l.number, reason: reason.trim() } });
    });
  }
  async discard(ctx: RequestContext, lid: string, expectedVersion: number) {
    const me = this.me(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      const { l } = await this.load(ctx, lid, trx);
      if (!canAct(l.state, 'discard')) throw state('Only a draft is discarded; a numbered letter is voided');
      if (!l.author_id || fromBin(l.author_id) !== me) throw denied('Only its writer discards a draft');
      await this.bump(trx, l, me, expectedVersion, { state: 'discarded' });
      await this.audit.record(trx, ctx, { action: 'correspondence.letter.discarded', objectModule: 'correspondence', objectType: 'letter', objectId: lid, changes: {} });
    });
  }

  /* ---------------------------------------------------------------- PDFs */
  /* the letter's PDF: the frozen one once signed (the same bytes every time), a draft typeset on demand with its draft
     mark; with bundle, its PDF attachments after it */
  async pdf(ctx: RequestContext, lid: string, bundle: boolean): Promise<{ name: string; bytes: Uint8Array; skipped: string[] }> {
    const { l, sight } = await this.load(ctx, lid);
    if (sight !== 'full') throw notFound();
    let main: Uint8Array; let name: string;
    if (l.direction === 'in') {
      const scans = await this.docs.list(this.db(ctx), letterOwner(lid), 'signed_copy');
      const parts = await Promise.all(scans.filter((f) => f.kind === 'pdf').map(async (f) => ({ name: f.name, bytes: (await this.docs.read(ctx, f.id, letterOwner(lid))).bytes })));
      main = parts.length === 1 ? parts[0]!.bytes : (await joinPdfs(parts, l.subject)).bytes;
      name = `${l.number ?? 'letter'}.pdf`;
    } else if (l.pdf_file_id && isFrozen(l.direction, l.state)) {
      main = (await this.docs.read(ctx, fromBin(l.pdf_file_id), letterOwner(lid))).bytes;
      name = `${l.number}.pdf`;
    } else { main = await this.render(ctx, this.db(ctx), l, false); name = 'draft.pdf'; }
    if (!bundle) return { name, bytes: main, skipped: [] };
    const files = (await this.docs.list(this.db(ctx), letterOwner(lid), 'attachment')).filter((f) => f.kind === 'pdf');
    const parts = [{ name, bytes: main }, ...(await Promise.all(files.map(async (f) => ({ name: f.name, bytes: (await this.docs.read(ctx, f.id, letterOwner(lid))).bytes }))))];
    const j = await joinPdfs(parts, l.subject);
    return { name: name.replace(/\.pdf$/, '-bundle.pdf'), bytes: j.bytes, skipped: j.skipped };
  }
  /* the composer's preview: an unsaved draft typeset with the place's letterhead */
  async preview(ctx: RequestContext, b: DraftBody): Promise<Uint8Array> {
    const me = this.me(ctx);
    const r = await this.rights(ctx, b.legalEntityId, b.projectId ?? null);
    if (!r.write) throw denied('Writing letters needs its right');
    const doc = this.doc(b.body);
    const lang = b.lang ?? 'fa';
    const fake: Row = { id: toBin(uuidv7()), legal_entity_id: toBin(b.legalEntityId), project_id: b.projectId ? toBin(b.projectId) : null, direction: b.direction, subject: b.subject, body: doc, lang, closing: b.closing ?? null,
      layout: cleanLayout(b.layout ?? (await this.settingsRow(this.db(ctx), b.legalEntityId)).layoutJson, lang === 'fa' ? 'rtl' : 'ltr'), classification: b.classification ?? 'normal', urgency: b.urgency ?? 'normal', signer_id: b.signerId ? toBin(b.signerId) : null, author_id: toBin(me) };
    return this.render(ctx, this.db(ctx), fake, false, { parties: b.parties, links: b.links ?? [], attachments: b.attachments ?? [] });
  }

  private async render(ctx: RequestContext, db: Kysely<any>, l: Row, issued: boolean, unsaved?: { parties: PartyBody[]; links: LinkBody[]; attachments: string[] }): Promise<Uint8Array> {
    const le = fromBin(l.legal_entity_id);
    const lang = (l.lang ?? 'fa') as 'fa' | 'en' | 'fr';
    const T = LABELS[lang];
    const { entity } = await this.placeOf(db, le, id(l.project_id));
    const cal = entity.country === 'IR' ? 'persian' : 'gregorian';
    const dateOf = (d: string | null) => (d ? letterDate(d, cal, lang === 'fa' ? 'fa' : 'latin') : null);
    const s = await this.settingsRow(db, le);
    const lh = json<SettingsBody['letterhead']>(s.letterhead, { mode: 'generated', firstPageOnly: true });
    const files: PdfFiles = {};
    const fileOf = async (owner: Owner, fid: string | null | undefined, slot: string) => {
      if (!fid) return null;
      const f = await this.docs.read(ctx, fid, owner).catch(() => null);
      if (!f) return null;
      const ext = f.mime === 'application/pdf' ? 'pdf' : f.mime === 'image/png' ? 'png' : f.mime === 'image/jpeg' ? 'jpg' : null;
      if (!ext) return null;
      const path = `/${slot}.${ext}`; files[path] = f.bytes; return path;
    };
    const letterhead: LetterheadPrint = { mode: lh.mode, firstPageOnly: !!lh.firstPageOnly };
    if (lh.mode === 'generated') {
      letterhead.name = entity.name; letterhead.nameLatin = entity.name_latin ?? null; letterhead.registration = entity.registration_no ? `${lang === 'fa' ? 'شماره‌ی ثبت' : lang === 'fr' ? 'RCS' : 'Reg. No.'} ${entity.registration_no}` : null; letterhead.address = lh.address ?? null;
      const logo = await this.docs.logo(ctx).catch(() => null);
      if (logo && (logo.mime === 'image/png' || logo.mime === 'image/jpeg')) { const p = `/logo.${logo.mime === 'image/png' ? 'png' : 'jpg'}`; files[p] = logo.bytes; letterhead.logo = p; }
    } else if (lh.mode === 'image') { letterhead.header = await fileOf(lhOwner(le), lh.headerFileId, 'lh-header'); letterhead.footer = await fileOf(lhOwner(le), lh.footerFileId, 'lh-footer'); }
    else letterhead.page = await fileOf(lhOwner(le), lh.pageFileId, 'lh-page');
    const parties = unsaved ? unsaved.parties : (await db.selectFrom('cor_parties').selectAll().where('letter_id', '=', l.id).orderBy('sort').execute() as Row[]).map((p) => ({ role: p.role, name: p.name, title: p.title, organization: p.organization }) as PartyBody);
    const links = unsaved ? unsaved.links.map((k) => ({ kind: k.kind, target_letter_id: toBin(k.letterId) })) : await db.selectFrom('cor_links').select(['kind', 'target_letter_id']).where('letter_id', '=', l.id).where('target_letter_id', 'is not', null).execute() as Row[];
    const references: string[] = [];
    for (const k of links) {
      const t = await db.selectFrom('cor_letters').select(['number', 'number_on', 'sender_ref', 'sender_date', 'direction']).where('id', '=', k.target_letter_id).executeTakeFirst() as Row | undefined;
      if (!t) continue;
      const num = t.direction === 'in' && t.sender_ref ? t.sender_ref : t.number;
      const dt = dateOf(t.direction === 'in' && t.sender_date ? day(t.sender_date) : day(t.number_on));
      if (!num) continue;
      references.push(`${k.kind === 'reply-to' ? T.inReplyTo : k.kind === 'follows' ? T.follows : T.refersTo} ${num}${dt ? ` ${T.dated} ${dt}` : ''}`);
    }
    const att = unsaved ? [] : await this.docs.list(db, letterOwner(fromBin(l.id)), 'attachment');
    const attCount = unsaved ? unsaved.attachments.length : att.length;
    let signer: LetterPrint['signer'] = null; let stamp: string | null = null;
    const signerId = l.signer_id ? fromBin(l.signer_id) : null;
    if (signerId) {
      const sig = (await this.signatories(db)).find((p) => p.userId === signerId && p.legalEntityId === le);
      const name = (await this.identity.namesOf([signerId])).get(signerId)?.displayName ?? '';
      let image: string | null = null;
      if (issued && sig) {
        const [f] = await this.docs.list(db, signOwner(sig.id), 'attachment');
        image = f ? await fileOf(signOwner(sig.id), f.id, 'sig') : null;
        const stampId = l.stamp_id ? fromBin(l.stamp_id) : sig.stampId;
        if (stampId) { const [sf] = await this.docs.list(db, stampOwner(stampId), 'attachment'); stamp = sf ? await fileOf(stampOwner(stampId), sf.id, 'stamp') : null; }
      }
      signer = { name, title: sig?.title ?? null, signature: image };
    }
    const layout: LetterLayout = cleanLayout(typeof l.layout === 'string' ? JSON.parse(l.layout) : l.layout, lang === 'fa' ? 'rtl' : 'ltr');
    const print: LetterPrint = {
      lang, title: l.subject, issued, number: issued ? l.number : null, date: issued ? dateOf(day(l.number_on)) : null,
      attachments: attCount ? (lang === 'fa' ? `${T.has} (${attCount.toLocaleString('fa-IR')})` : `${attCount}`) : T.none,
      to: parties.filter((p) => p.role === 'to').map((p) => ({ name: p.name, title: p.title ?? null, organization: p.organization ?? null })),
      subject: l.subject, references, body: typeof l.body === 'string' ? JSON.parse(l.body) : l.body ?? { type: 'doc', content: [] }, closing: l.closing ?? null, signer, stamp,
      cc: parties.filter((p) => p.role === 'cc').map((p) => ({ name: p.name, title: p.title ?? null, organization: p.organization ?? null })),
      attachmentList: unsaved ? [] : att.map((f) => f.name.replace(/\.[a-z0-9]+$/i, '')),
      classification: l.classification !== 'normal' ? T.classification[l.classification] ?? null : null, urgency: l.urgency !== 'normal' ? T.urgency[l.urgency] ?? null : null,
      labels: T, layout, letterhead,
    };
    return typesetPdf(letterTypst(print), files);
  }

  /* scanned pages (pictures just uploaded by the person) into one PDF, uploaded as a new file of theirs */
  async scansToPdf(ctx: RequestContext, fileIds: string[], title: string) {
    this.me(ctx);
    const pics = await Promise.all(fileIds.map((f) => this.docs.readPending(ctx, f)));
    if (pics.some((p) => !pictureToPdfMimes.includes(p.mime))) throw new ProblemException(415, 'file-type-not-allowed', 'Only pictures (PNG, JPEG, GIF, WebP) become a PDF');
    const pdf = await picturesToPdf(pics.map((p) => ({ mime: p.mime, bytes: p.bytes })), title);
    return this.docs.upload(ctx, `${title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'scan'}.pdf`, pdf);
  }
  async file(ctx: RequestContext, lid: string, fileId: string) {
    const { sight } = await this.load(ctx, lid);
    if (sight !== 'full') throw notFound();
    return this.docs.read(ctx, fileId, letterOwner(lid), { log: true });
  }

  /* ---------------------------------------------------------------- settings */
  private async settingsRow(db: Kysely<any>, le: string) {
    const r = await db.selectFrom('cor_settings').selectAll().where('legal_entity_id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    const e = await db.selectFrom('core_legal_entities').select('country').where('id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    const rtl = (e?.country ?? 'IR') === 'IR';
    return { letterhead: r?.letterhead ?? JSON.stringify({ mode: 'generated', firstPageOnly: true }), layoutJson: r ? json(r.layout, defaultLayout(rtl ? 'rtl' : 'ltr')) : defaultLayout(rtl ? 'rtl' : 'ltr'), mail_from_name: r?.mail_from_name ?? null, mail_reply_to: r?.mail_reply_to ?? null, reply_days: r?.reply_days ?? 7, working_days: r ? !!r.working_days : true, exists: !!r, rtl };
  }
  private async settingsRights(ctx: RequestContext, le: string) {
    const r = await this.rights(ctx, le, null);
    if (!r.settings) throw denied('The secretariat settings need their right');
    return r;
  }
  async settings(ctx: RequestContext, le: string) {
    this.me(ctx);
    const r = await this.rights(ctx, le, null);
    const db = this.db(ctx);
    const s = await this.settingsRow(db, le);
    const people = (await this.signatories(db)).filter((p) => p.legalEntityId === le);
    const names = await this.identity.namesOf(people.map((p) => p.userId));
    const stamps = await db.selectFrom('cor_stamps').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('name').execute() as Row[];
    const { entity } = await this.placeOf(db, le, null);
    const projects = await db.selectFrom('core_projects').select(['id', 'code', 'name']).where('legal_entity_id', '=', toBin(le)).where('status', '!=', 'archived').orderBy('code').limit(500).execute() as Row[];
    const series: Record<string, unknown>[] = [];
    if (r.settings) {
      for (const dir of ['out', 'in', 'internal'] as LetterDirection[]) {
        const at = await this.numbering.seriesAt(db, SERIES[dir], { type: 'legal-entity', id: le });
        series.push({ direction: dir, place: 'company', projectId: null, ...(at ? { pattern: at.pattern, reset: at.reset, calendar: at.calendar, custom: true } : { ...defaultSeries('company'), calendar: entity.country === 'IR' ? 'persian' : 'gregorian', custom: false }) });
        for (const p of projects) {
          const ap = await this.numbering.seriesAt(db, SERIES[dir], { type: 'project', id: fromBin(p.id) });
          if (ap) series.push({ direction: dir, place: 'project', projectId: fromBin(p.id), projectCode: p.code, pattern: ap.pattern, reset: ap.reset, calendar: ap.calendar, custom: true });
        }
      }
    }
    const lhFiles = r.settings ? await this.docs.list(db, lhOwner(le)) : [];
    const stampFiles = new Map<string, string | null>(); for (const st of stamps) stampFiles.set(fromBin(st.id), (await this.docs.list(db, stampOwner(fromBin(st.id))))[0]?.id ?? null);
    const sigFiles = new Map<string, string | null>(); for (const p of people) sigFiles.set(p.id, (await this.docs.list(db, signOwner(p.id)))[0]?.id ?? null);
    return {
      legalEntityId: le, country: entity.country, canManage: r.settings,
      letterhead: json(s.letterhead, { mode: 'generated', firstPageOnly: true }), letterheadFiles: lhFiles.map((f) => ({ id: f.id, name: f.name, mime: f.mime })),
      layout: s.layoutJson, mailFromName: s.mail_from_name, mailReplyTo: s.mail_reply_to, replyDays: Number(s.reply_days), workingDays: s.working_days,
      stamps: stamps.map((st) => ({ id: fromBin(st.id), name: st.name, active: !!st.active, fileId: stampFiles.get(fromBin(st.id)) ?? null })),
      signatories: people.map((p) => ({ ...p, name: names.get(p.userId)?.displayName ?? null, fileId: r.settings ? sigFiles.get(p.id) ?? null : null, validNow: !signIssue([p], p.userId, le, today(), false) })),
      series,
    };
  }
  async saveSettings(ctx: RequestContext, le: string, b: SettingsBody) {
    const me = this.me(ctx);
    await this.settingsRights(ctx, le);
    const db = this.db(ctx);
    const s = await this.settingsRow(db, le);
    const lh = b.letterhead;
    const used = [lh.headerFileId, lh.footerFileId, lh.pageFileId].filter((x): x is string => !!x);
    await db.transaction().execute(async (trx) => {
      await this.docs.sync(trx, ctx, lhOwner(le), 'attachment', used, lhOwner(le));
      for (const f of await this.docs.list(trx, lhOwner(le))) if (!['application/pdf', 'image/png', 'image/jpeg'].includes(f.mime)) throw invalid('letterhead', f.name, 'A letterhead is a PDF, PNG or JPEG file');
      const values = { letterhead: JSON.stringify({ mode: lh.mode, firstPageOnly: !!lh.firstPageOnly, headerFileId: lh.headerFileId ?? null, footerFileId: lh.footerFileId ?? null, pageFileId: lh.pageFileId ?? null, address: lh.address?.trim() || null }),
        layout: JSON.stringify(cleanLayout(b.layout ?? s.layoutJson, s.rtl ? 'rtl' : 'ltr')), mail_from_name: b.mailFromName?.trim() || null, mail_reply_to: b.mailReplyTo?.trim() || null, reply_days: b.replyDays ?? 7, working_days: b.workingDays ?? true, updated_by: toBin(me) };
      if (s.exists) await trx.updateTable('cor_settings').set(values).where('legal_entity_id', '=', toBin(le)).execute();
      else await trx.insertInto('cor_settings').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), ...values, created_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'correspondence.settings.changed', objectModule: 'correspondence', objectType: 'settings', objectId: le, changes: { letterhead: lh.mode } });
    });
  }
  async saveStamp(ctx: RequestContext, b: { id?: string; legalEntityId: string; name: string; active?: boolean; fileId?: string | null }) {
    const me = this.me(ctx);
    await this.settingsRights(ctx, b.legalEntityId);
    const sid = b.id ?? uuidv7();
    await this.db(ctx).transaction().execute(async (trx) => {
      if (b.id) {
        const x = await trx.selectFrom('cor_stamps').select('legal_entity_id').where('id', '=', toBin(b.id)).executeTakeFirst() as Row | undefined;
        if (!x || fromBin(x.legal_entity_id) !== b.legalEntityId) throw notFound();
        await trx.updateTable('cor_stamps').set({ name: b.name.trim(), active: b.active ?? true, updated_by: toBin(me) }).where('id', '=', toBin(b.id)).execute();
      } else await trx.insertInto('cor_stamps').values({ id: toBin(sid), legal_entity_id: toBin(b.legalEntityId), name: b.name.trim(), active: b.active ?? true, created_by: toBin(me), updated_by: toBin(me) }).execute();
      if (b.fileId !== undefined) await this.imageFile(trx, ctx, stampOwner(sid), b.fileId);
      await this.audit.record(trx, ctx, { action: 'correspondence.stamp.saved', objectModule: 'correspondence', objectType: 'stamp', objectId: sid, changes: { name: b.name } });
    });
    return { id: sid };
  }
  private async imageFile(trx: Kysely<any>, ctx: RequestContext, owner: Owner, fileId: string | null) {
    await this.docs.sync(trx, ctx, owner, 'attachment', fileId ? [fileId] : [], owner);
    for (const f of await this.docs.list(trx, owner)) if (!['image/png', 'image/jpeg'].includes(f.mime)) throw invalid('fileId', f.name, 'A signature or a stamp is a PNG (transparent) or JPEG picture');
  }
  async saveSignatory(ctx: RequestContext, b: { id?: string; legalEntityId: string; userId: string; title?: string | null; mayBind?: boolean; validFrom?: string | null; validTo?: string | null; stampId?: string | null; active?: boolean; fileId?: string | null }) {
    const me = this.me(ctx);
    await this.settingsRights(ctx, b.legalEntityId);
    if (b.validFrom && b.validTo && b.validTo < b.validFrom) throw invalid('validTo', 'order', 'The end comes after the start');
    const sid = b.id ?? uuidv7();
    await this.db(ctx).transaction().execute(async (trx) => {
      const values = { title: b.title?.trim() || null, may_bind: !!b.mayBind, valid_from: b.validFrom ?? null, valid_to: b.validTo ?? null, stamp_id: b.stampId ? toBin(b.stampId) : null, active: b.active ?? true, updated_by: toBin(me) };
      if (b.id) {
        const x = await trx.selectFrom('cor_signatories').select(['legal_entity_id', 'user_id']).where('id', '=', toBin(b.id)).executeTakeFirst() as Row | undefined;
        if (!x || fromBin(x.legal_entity_id) !== b.legalEntityId || fromBin(x.user_id) !== b.userId) throw notFound();
        await trx.updateTable('cor_signatories').set(values).where('id', '=', toBin(b.id)).execute();
      } else {
        const dup = await trx.selectFrom('cor_signatories').select('id').where('legal_entity_id', '=', toBin(b.legalEntityId)).where('user_id', '=', toBin(b.userId)).executeTakeFirst();
        if (dup) throw new ProblemException(409, 'duplicate', 'This person is already a signatory of this legal entity');
        await trx.insertInto('cor_signatories').values({ id: toBin(sid), legal_entity_id: toBin(b.legalEntityId), user_id: toBin(b.userId), ...values, created_by: toBin(me) }).execute();
      }
      if (b.fileId !== undefined) await this.imageFile(trx, ctx, signOwner(sid), b.fileId);
      await this.audit.record(trx, ctx, { action: 'correspondence.signatory.saved', objectModule: 'correspondence', objectType: 'signatory', objectId: sid, changes: { user: b.userId, mayBind: !!b.mayBind, validTo: b.validTo ?? null } });
    });
    return { id: sid };
  }
  /* a settings picture (letterhead, stamp, signature), for the settings screen only */
  async settingsFile(ctx: RequestContext, le: string, kind: 'letterhead' | 'stamp' | 'signatory', ownerId: string, fileId: string) {
    await this.settingsRights(ctx, le);
    const db = this.db(ctx);
    if (kind === 'stamp' && !(await db.selectFrom('cor_stamps').select('id').where('id', '=', toBin(ownerId)).where('legal_entity_id', '=', toBin(le)).executeTakeFirst())) throw notFound();
    if (kind === 'signatory' && !(await db.selectFrom('cor_signatories').select('id').where('id', '=', toBin(ownerId)).where('legal_entity_id', '=', toBin(le)).executeTakeFirst())) throw notFound();
    if (kind === 'letterhead' && ownerId !== le) throw notFound();
    return this.docs.read(ctx, fileId, kind === 'letterhead' ? lhOwner(le) : kind === 'stamp' ? stampOwner(ownerId) : signOwner(ownerId));
  }
  async saveSeries(ctx: RequestContext, b: { legalEntityId: string; projectId?: string | null; direction: LetterDirection; pattern: string; reset: NumberReset }) {
    const me = this.me(ctx);
    await this.settingsRights(ctx, b.legalEntityId);
    const issues = patternIssues(b.pattern, b.reset);
    if (issues.length) throw invalid('pattern', issues[0]!, 'This pattern could give the same number twice or is not valid');
    const db = this.db(ctx);
    const { entity } = await this.placeOf(db, b.legalEntityId, b.projectId ?? null);
    await db.transaction().execute(async (trx) => {
      await this.numbering.setSeries(trx, { documentType: SERIES[b.direction], scope: b.projectId ? { type: 'project', id: b.projectId } : { type: 'legal-entity', id: b.legalEntityId }, pattern: b.pattern, reset: b.reset, calendar: entity.country === 'IR' ? 'persian' : 'gregorian', assignOn: 'submit' });
      await this.audit.record(trx, ctx, { action: 'correspondence.numbering.changed', objectModule: 'correspondence', objectType: 'settings', objectId: b.legalEntityId, changes: { direction: b.direction, projectId: b.projectId ?? null, pattern: b.pattern, reset: b.reset, by: me } });
    });
  }

  /* ---------------------------------------------------------------- address book */
  async contacts(ctx: RequestContext, q: string | undefined) {
    this.me(ctx);
    let b = this.db(ctx).selectFrom('cor_contacts').selectAll();
    if (q?.trim()) { const n = `%${q.trim().replace(/[%_\\]/g, '\\$&')}%`; b = b.where((eb) => eb.or([eb('name', 'like', n), eb('organization', 'like', n), eb('email', 'like', n)])); }
    const rows = await b.orderBy('name').limit(50).execute() as Row[];
    return { items: rows.map((c) => ({ id: fromBin(c.id), name: c.name, title: c.title ?? null, organization: c.organization ?? null, email: c.email ?? null, phone: c.phone ?? null, address: c.address ?? null })) };
  }
  async saveContact(ctx: RequestContext, b: { id?: string; name: string; title?: string | null; organization?: string | null; email?: string | null; phone?: string | null; address?: string | null }) {
    const me = this.me(ctx);
    const any = await Promise.all([P.write, P.register].map((p) => this.authz.scopeFilter(ctx, p)));
    if (any.every((f) => f.none)) throw denied('Keeping the address book needs a correspondence right');
    if (b.email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(b.email)) throw invalid('email', 'email', 'Not an e-mail address');
    const cid = b.id ?? uuidv7();
    const values = { name: b.name.trim(), title: b.title?.trim() || null, organization: b.organization?.trim() || null, email: b.email?.trim() || null, phone: b.phone?.trim() || null, address: b.address?.trim() || null, updated_by: toBin(me) };
    const db = this.db(ctx);
    if (b.id) { const u = await db.updateTable('cor_contacts').set(values).where('id', '=', toBin(b.id)).executeTakeFirst(); if (!Number(u.numUpdatedRows)) throw notFound(); }
    else await db.insertInto('cor_contacts').values({ id: toBin(cid), ...values, created_by: toBin(me) }).execute();
    return { id: cid };
  }
}
