/* Vendor documents and incoming transmittals, E-2a (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 9; rules in
   @pax/domain engineering-vendor). A vendor package lists the documents a purchase order owes (VDRL). Whatever comes in
   (from a vendor, a subcontractor, the client or a consultant) is registered on an incoming transmittal and waits in the
   holding area until document control accepts it into the register or refuses it with its reason. A vendor's document is
   then reviewed by us (a code of the project's set, signed), and goes back to the vendor on a return transmittal, which
   issues it and sets the vendor's resubmission date when the code asks for one. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  afterIntake, codeOf, currentRevision, decisiveCode, DOC_TYPES, toReturn, intakeIssues, lateDays, originatorOf, packageStatus, resubmitDue,
  type ClientCode, type IssuePurpose, type SenderKind,
  receivedLater,
} from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { CompanyService } from '../../company-core/public-api';
import { DocumentsService } from '../../documents/public-api';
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
const LINE_OWNER = (id: string) => ({ module: 'engineering', type: 'incoming-line', id });
const REV_OWNER = (id: string) => ({ module: 'engineering', type: 'revision', id });

export interface PackageInput { number: string; supplier: string; title: string; discipline: string; critical?: boolean; orderedOn?: string | null; resubmitDays?: number | null }
export interface IncomingLineInput { documentId?: string | null; number?: string | null; title?: string | null; discipline?: string | null; docType?: string | null; code: string; purpose: IssuePurpose; fileIds: string[] }
export interface IncomingInput { senderKind: SenderKind; packageId?: string | null; sender: string; theirNumber?: string | null; receivedOn: string; note?: string | null; lines: IncomingLineInput[] }

@Injectable()
export class VendorService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(EngineeringService) private readonly eng: EngineeringService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(CompanyService) private readonly company: CompanyService,
  ) {}

  private async pkgRow(db: Kysely<any>, id: string): Promise<Row> { const r = await db.selectFrom('eng_packages').selectAll().where('id', '=', toBin(id)).executeTakeFirst(); if (!r) throw notFound(); return r; }
  private scope(a: Access) { return { projectId: a.project.id, legalEntityId: a.project.legalEntityId, orgUnitId: a.project.orgUnitId, operationalUnitId: null } as never; }
  private checkPackage(b: PackageInput) {
    if (!b.number?.trim() || b.number.trim().length > 60) throw invalid('Give the purchase order number', ['number']);
    if (!b.supplier?.trim()) throw invalid('Name the supplier', ['supplier']);
    if (!b.title?.trim()) throw invalid('Give the package a title', ['title']);
    if (!/^[A-Z]{2,10}$/.test(b.discipline ?? '')) throw invalid('The discipline is a code of 2 to 10 capital letters', ['discipline']);
    if (b.orderedOn && !isDate(b.orderedOn)) throw invalid('The order date', ['orderedOn']);
    if (b.resubmitDays !== null && b.resubmitDays !== undefined && !(Number.isInteger(b.resubmitDays) && b.resubmitDays >= 1 && b.resubmitDays <= 120)) throw invalid('The resubmission delay is 1 to 120 days', ['resubmitDays']);
  }

  /* ---------------------------------------------------------------- packages (VDRL) */
  /* each package with its counts: required, received, late, in the holding area, waiting for our review, resubmissions overdue */
  async packages(ctx: RequestContext, projectId: string) {
    const a = await this.eng.access(ctx, projectId);
    const rows = await a.db.selectFrom('eng_packages').selectAll().where('project_id', '=', toBin(projectId)).orderBy('number').execute();
    const lines = await this.vdrl(a.db, projectId, null);
    const t = today();
    return {
      items: rows.map((p) => ({ ...this.packageView(p), status: packageStatus(lines.filter((l) => l.packageId === fromBin(p.id)), t) })),
      can: { manage: a.manage, review: a.approve, send: a.send },
    };
  }
  private packageView(p: Row) {
    return { id: fromBin(p.id), number: p.number as string, supplier: p.supplier as string, title: p.title as string, discipline: p.discipline as string, critical: Boolean(p.critical), orderedOn: day(p.ordered_on),
      resubmitDays: p.resubmit_days === null ? null : Number(p.resubmit_days), state: p.status as 'open' | 'closed', history: json<unknown[]>(p.history, []), version: Number(p.version) };
  }
  /* one line per document of the package(s): its revisions as facts for the counts */
  private async vdrl(db: Kysely<any>, projectId: string, packageId: string | null) {
    let q = db.selectFrom('eng_documents').selectAll().where('project_id', '=', toBin(projectId)).where('package_id', 'is not', null);
    if (packageId) q = q.where('package_id', '=', toBin(packageId));
    const docs = await q.orderBy('number').execute();
    const revs = await this.eng.revisionsOf(db, docs.map((d) => d.id));
    const holding = docs.length ? await db.selectFrom('eng_incoming_lines').select(['document_id']).where('document_id', 'in', docs.map((d) => d.id)).where('intake', '=', 'pending').execute() : [];
    /* E-2g: the revisions on a transmittal to the client (not cancelled) */
    const forwarded = revs.length ? await db.selectFrom('eng_transmittal_lines as l').innerJoin('eng_transmittals as t', 't.id', 'l.transmittal_id').select(['l.revision_id', 't.state'])
      .where('l.revision_id', 'in', revs.map((r) => r.id)).where('t.kind', '=', 'issue').where('t.state', '!=', 'cancelled').execute() : [];
    return docs.map((d) => {
      const rs = revs.filter((r) => Buffer.compare(r.document_id, d.id) === 0 && r.state !== 'cancelled');
      const received = rs.map((r) => day(r.received_on)).filter((x): x is string => !!x).sort();
      const last = rs.at(-1);
      const lastReturned = [...rs].reverse().find((r) => r.resubmit_due_on);
      const what = (r: Row) => toReturn({ state: r.state, ourCode: r.vendor_code ?? null, clientCode: r.client_code ?? null, returnedOn: day(r.returned_on), clientPassedOn: day(r.client_passed_on) });
      const back = [...rs].reverse().find((r) => what(r));
      return {
        packageId: fromBin(d.package_id), documentId: fromBin(d.id), number: d.number as string, vendorNumber: (d.vendor_number ?? null) as string | null, title: d.title as string, docType: d.doc_type as string,
        plannedOn: day(d.planned_on), firstReceivedOn: received[0] ?? null, cancelled: d.status === 'cancelled',
        holding: holding.some((h) => h.document_id && Buffer.compare(h.document_id, d.id) === 0),
        inReview: !!last && last.state === 'in-review', awaitingReturn: !!back,
        /* E-2g: what goes back now (our code, or the client's answer), and the client's side of the last revision */
        toReturn: back ? { revisionId: fromBin(back.id), rev: back.code as string, what: what(back)!, code: decisiveCode(back.client_code ?? null, back.vendor_code) as ClientCode } : null,
        withClient: !!last && forwarded.some((f) => Buffer.compare(f.revision_id, last.id) === 0) && !last.client_code, clientCode: (last?.client_code ?? null) as ClientCode | null,
        resubmitDueOn: lastReturned ? day(lastReturned.resubmit_due_on) : null,
        /* resubmitted: a revision received after the one returned with a due date */
        resubmitted: !!lastReturned && rs.some((r) => String(r.created_at) > String(lastReturned.created_at)),
        lastCode: (last?.code ?? null) as string | null, lastState: (last?.state ?? null) as string | null, ourCode: (last?.vendor_code ?? null) as ClientCode | null,
        current: currentRevision(rs.map((r) => this.eng.facts(r)))?.code ?? null,
      };
    });
  }
  async createPackage(ctx: RequestContext, projectId: string, b: PackageInput): Promise<{ id: string }> {
    const a = await this.eng.access(ctx, projectId);
    if (!a.manage) throw denied('Managing vendor packages');
    this.checkPackage(b);
    const id = uuidv7();
    try {
      await a.db.transaction().execute(async (trx) => {
        await trx.insertInto('eng_packages').values({ id: toBin(id), project_id: toBin(projectId), number: b.number.trim(), supplier: b.supplier.trim(), title: b.title.trim(), discipline: b.discipline, critical: !!b.critical, ordered_on: b.orderedOn || null,
          resubmit_days: b.resubmitDays ?? null, status: 'open', history: this.eng.hist(null, a.me, 'create', null), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
        await this.audit.record(trx, ctx, { action: 'engineering.package.created', objectModule: 'engineering', objectType: 'package', objectId: id, projectId, changes: { ...b } });
      });
    } catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'duplicate-number', 'This order already has a package in the project'); throw e; }
    return { id };
  }
  async updatePackage(ctx: RequestContext, id: string, b: PackageInput & { state?: 'open' | 'closed'; expectedVersion: number }): Promise<void> {
    const p = await this.pkgRow(this.database.tenant(ctx), id);
    const a = await this.eng.access(ctx, fromBin(p.project_id));
    if (!a.manage) throw denied('Managing vendor packages');
    this.checkPackage(b);
    try {
      await a.db.transaction().execute(async (trx) => {
        const u = await trx.updateTable('eng_packages').set((eb) => ({ number: b.number.trim(), supplier: b.supplier.trim(), title: b.title.trim(), discipline: b.discipline, critical: !!b.critical, ordered_on: b.orderedOn || null, resubmit_days: b.resubmitDays ?? null,
          status: b.state ?? p.status, history: this.eng.hist(p, a.me, b.state && b.state !== p.status ? (b.state === 'closed' ? 'close' : 'reopen') : 'edit', null), updated_by: toBin(a.me), version: eb('version', '+', 1) }))
          .where('id', '=', p.id).where('version', '=', b.expectedVersion).executeTakeFirst();
        if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'The package was changed meanwhile; reload');
        await this.audit.record(trx, ctx, { action: 'engineering.package.edited', objectModule: 'engineering', objectType: 'package', objectId: id, projectId: a.project.id, changes: { ...b } });
      });
    } catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'duplicate-number', 'This order already has a package in the project'); throw e; }
  }
  /* a package with its required documents, what came in for it and what went back */
  async package(ctx: RequestContext, id: string) {
    const p = await this.pkgRow(this.database.tenant(ctx), id);
    const a = await this.eng.access(ctx, fromBin(p.project_id));
    const lines = await this.vdrl(a.db, a.project.id, id);
    const t = today();
    const incoming = await a.db.selectFrom('eng_incoming').selectAll().where('package_id', '=', p.id).orderBy('received_on', 'desc').execute();
    const returns = await a.db.selectFrom('eng_transmittals').selectAll().where('package_id', '=', p.id).where('kind', '=', 'return').orderBy('created_at', 'desc').execute();
    return {
      project: a.project, package: this.packageView(p), status: packageStatus(lines, t),
      documents: lines.map((l) => ({ ...l, lateDays: lateDays(l, t), resubmitOverdue: !l.resubmitted && !!l.resubmitDueOn && l.resubmitDueOn < t })),
      incoming: incoming.map((i) => ({ id: fromBin(i.id), number: i.number as string, theirNumber: i.their_number ?? null, receivedOn: day(i.received_on) })),
      returns: returns.map((r) => ({ id: fromBin(r.id), number: r.number as string, sentOn: day(r.sent_on), dueOn: day(r.due_on) })),
      settings: await this.eng.settings(a.db, a.project.id), can: { manage: a.manage, review: a.approve, send: a.send },
    };
  }

  /* ---------------------------------------------------------------- incoming transmittals and the holding area */
  async incomingList(ctx: RequestContext, projectId: string) {
    const a = await this.eng.access(ctx, projectId);
    const rows = await a.db.selectFrom('eng_incoming').selectAll().where('project_id', '=', toBin(projectId)).orderBy('received_on', 'desc').orderBy('created_at', 'desc').execute();
    const ls = rows.length ? await a.db.selectFrom('eng_incoming_lines').select(['incoming_id', 'intake']).where('incoming_id', 'in', rows.map((r) => r.id)).execute() : [];
    const pk = await a.db.selectFrom('eng_packages').select(['id', 'number', 'supplier']).where('project_id', '=', toBin(projectId)).execute();
    return {
      items: rows.map((r) => {
        const mine = ls.filter((l) => Buffer.compare(l.incoming_id, r.id) === 0);
        const pp = r.package_id ? pk.find((x) => Buffer.compare(x.id, r.package_id) === 0) : null;
        return { id: fromBin(r.id), number: r.number as string, senderKind: r.sender_kind as SenderKind, sender: r.sender as string, theirNumber: r.their_number ?? null, receivedOn: day(r.received_on),
          package: pp ? { id: fromBin(pp.id), number: pp.number as string } : null, lines: mine.length, pending: mine.filter((l) => l.intake === 'pending').length, refused: mine.filter((l) => l.intake === 'refused').length };
      }),
      holding: await this.holding(a.db, projectId),
      packages: pk.map((x) => ({ id: fromBin(x.id), number: x.number as string, supplier: x.supplier as string })),
      can: { manage: a.manage },
    };
  }
  /* the lines waiting for document control, oldest first */
  private async holding(db: Kysely<any>, projectId: string) {
    const ls = await db.selectFrom('eng_incoming_lines as l').innerJoin('eng_incoming as i', 'i.id', 'l.incoming_id').leftJoin('eng_documents as d', 'd.id', 'l.document_id')
      .select(['l.id', 'l.incoming_id', 'l.code', 'l.purpose', 'l.doc_number', 'l.doc_title', 'l.document_id', 'd.number as reg_number', 'd.title as reg_title', 'i.number as in_number', 'i.sender', 'i.received_on'])
      .where('i.project_id', '=', toBin(projectId)).where('l.intake', '=', 'pending').orderBy('i.received_on').orderBy('l.seq').execute();
    return ls.map((l) => ({ lineId: fromBin(l.id), incomingId: fromBin(l.incoming_id), incomingNumber: l.in_number as string, sender: l.sender as string, receivedOn: day(l.received_on),
      documentId: l.document_id ? fromBin(l.document_id) : null, number: (l.reg_number ?? l.doc_number) as string, title: (l.reg_title ?? l.doc_title) as string, code: l.code as string, purpose: l.purpose as IssuePurpose }));
  }
  async incoming(ctx: RequestContext, id: string) {
    const db0 = this.database.tenant(ctx);
    const i = await db0.selectFrom('eng_incoming').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!i) throw notFound();
    const a = await this.eng.access(ctx, fromBin(i.project_id));
    const ls = await a.db.selectFrom('eng_incoming_lines as l').leftJoin('eng_documents as d', 'd.id', 'l.document_id').selectAll('l').select(['d.number as reg_number', 'd.title as reg_title'])
      .where('l.incoming_id', '=', i.id).orderBy('l.seq').execute();
    const files: Record<string, unknown[]> = {};
    for (const l of ls) files[fromBin(l.id)] = await this.documents.list(a.db, LINE_OWNER(fromBin(l.id)), 'attachment');
    const pk = i.package_id ? await a.db.selectFrom('eng_packages').select(['id', 'number', 'supplier']).where('id', '=', i.package_id).executeTakeFirst() : null;
    return {
      project: a.project,
      incoming: { id, number: i.number as string, senderKind: i.sender_kind as SenderKind, sender: i.sender as string, theirNumber: i.their_number ?? null, receivedOn: day(i.received_on), note: i.note ?? null,
        package: pk ? { id: fromBin(pk.id), number: pk.number as string, supplier: pk.supplier as string } : null, history: json<unknown[]>(i.history, []) },
      lines: ls.map((l) => ({ id: fromBin(l.id), seq: Number(l.seq), documentId: l.document_id ? fromBin(l.document_id) : null, number: (l.reg_number ?? l.doc_number) as string, title: (l.reg_title ?? l.doc_title) as string,
        code: l.code as string, purpose: l.purpose as IssuePurpose, intake: l.intake as 'pending' | 'accepted' | 'refused', reason: l.intake_reason ?? null, revisionId: l.revision_id ? fromBin(l.revision_id) : null, files: files[fromBin(l.id)] ?? [] })),
      names: await this.eng.names(ls.map((l) => (l.intake_by ? fromBin(l.intake_by) : '')).filter(Boolean)),
      can: { manage: a.manage },
    };
  }
  /* Registering what came in: a number from the numbering service, every line in the holding area with its files. A line
     names a document of the register (of the sender's side: a vendor's document of its package, the client's own) or the
     number and title of one new to it. */
  async registerIncoming(ctx: RequestContext, projectId: string, b: IncomingInput): Promise<{ id: string; number: string }> {
    const a = await this.eng.access(ctx, projectId);
    if (!a.manage) throw denied('Registering incoming documents');
    if (!['vendor', 'subcontractor', 'client', 'consultant'].includes(b.senderKind)) throw invalid('Who sent it', ['senderKind']);
    if (!b.sender?.trim()) throw invalid('Name the sender', ['sender']);
    if (!isDate(b.receivedOn) || b.receivedOn > today()) throw invalid('The date it was received (not in the future)', ['receivedOn']);
    if (!b.lines?.length || b.lines.length > 200) throw invalid('At least one document', ['empty']);
    let pkg: Row | null = null;
    const byPackage = b.senderKind === 'vendor' || b.senderKind === 'subcontractor';
    if (byPackage) {
      if (!b.packageId) throw invalid('A vendor\'s or subcontractor\'s documents come for one of its packages', ['package']);
      pkg = await this.pkgRow(a.db, b.packageId);
      if (fromBin(pkg.project_id) !== projectId) throw invalid('A package of another project', ['package']);
    }
    const issues: string[] = [];
    const seen: { key: string; code: string }[] = [];
    const known: (Row | null)[] = [];
    for (const [k, l] of b.lines.entries()) {
      const doc = l.documentId ? await a.db.selectFrom('eng_documents').selectAll().where('id', '=', toBin(l.documentId)).where('project_id', '=', toBin(projectId)).executeTakeFirst() : null;
      if (l.documentId && !doc) { issues.push(`${k + 1}:document`); known.push(null); continue; }
      /* a document number new to the register may already be in it */
      const byNumber = !doc && l.number?.trim() ? await a.db.selectFrom('eng_documents').selectAll().where('project_id', '=', toBin(projectId)).where('number', '=', l.number.trim()).executeTakeFirst() : null;
      const d = doc ?? byNumber ?? null;
      known.push(d);
      if (d) {
        /* the sender's side: a vendor's line is a document of its package; the client's lines are the client's documents */
        if (byPackage ? !d.package_id || Buffer.compare(d.package_id, pkg!.id) !== 0 : d.originator !== originatorOf(b.senderKind)) issues.push(`${k + 1}:not-theirs`);
        if (d.status !== 'active') issues.push(`${k + 1}:cancelled`);
      } else if (l.discipline && !/^[A-Z]{2,10}$/.test(l.discipline)) issues.push(`${k + 1}:discipline`);
      const used = d ? (await a.db.selectFrom('eng_revisions').select('code').where('document_id', '=', d.id).execute()).map((r) => r.code as string) : [];
      const key = d ? fromBin(d.id) : `new:${(l.number ?? '').trim()}`;
      for (const x of intakeIssues({ code: l.code ?? '', files: l.fileIds?.length ?? 0, knownDocument: !!d, number: l.number, title: l.title, usedCodes: used }, seen, key)) issues.push(`${k + 1}:${x}`);
      if (!['IFI', 'IFR', 'IFA', 'IFC', 'ABD'].includes(l.purpose)) issues.push(`${k + 1}:purpose`);
      seen.push({ key, code: (l.code ?? '').trim().toUpperCase() });
    }
    if (issues.length) throw invalid('Some lines cannot be registered', issues);
    const id = uuidv7();
    return a.db.transaction().execute(async (trx) => {
      const number = await this.numbering.next(trx, {
        documentType: 'eng.incoming', scope: { projectId, operationalUnitId: null, legalEntityId: a.project.legalEntityId, orgUnitId: a.project.orgUnitId }, date: b.receivedOn, vars: { PRJ: a.project.code }, owner: { module: 'engineering', type: 'incoming', id },
        fallback: { scope: { type: 'project', id: projectId }, pattern: '{PRJ}-IN-{SEQ:4}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
      });
      await trx.insertInto('eng_incoming').values({ id: toBin(id), project_id: toBin(projectId), number, sender_kind: b.senderKind, package_id: pkg?.id ?? null, sender: b.sender.trim(), their_number: b.theirNumber?.trim() || null,
        received_on: b.receivedOn, note: b.note?.trim() || null, history: this.eng.hist(null, a.me, 'register', null), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      for (const [k, l] of b.lines.entries()) {
        const lid = uuidv7(); const d = known[k];
        await trx.insertInto('eng_incoming_lines').values({ id: toBin(lid), incoming_id: toBin(id), seq: k + 1, document_id: d?.id ?? null, doc_number: d ? null : l.number!.trim(), doc_title: d ? null : l.title!.trim(),
          discipline: d ? null : (l.discipline || (pkg?.discipline ?? 'GN')), doc_type: d ? null : (l.docType && DOC_TYPES.includes(l.docType as never) ? l.docType : (byPackage ? 'vendor-document' : 'other')),
          code: l.code.trim().toUpperCase(), purpose: l.purpose, files: JSON.stringify(l.fileIds), intake: 'pending', created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
        await this.documents.sync(trx, ctx, LINE_OWNER(lid), 'attachment', l.fileIds);
      }
      await this.audit.record(trx, ctx, { action: 'engineering.incoming.registered', objectModule: 'engineering', objectType: 'incoming', objectId: id, projectId, changes: { number, sender: b.sender, kind: b.senderKind, lines: b.lines.length } });
      return { id, number };
    });
  }

  /* Document control's check: accepted, the line becomes a revision of the register (with its files); refused, it stays
     on the incoming transmittal with its reason and nothing enters the register. */
  async intake(ctx: RequestContext, lineId: string, b: { decision: 'accept' | 'refuse'; reason?: string | null }): Promise<{ revisionId: string | null; documentId: string | null }> {
    const db0 = this.database.tenant(ctx);
    const l0 = await db0.selectFrom('eng_incoming_lines').selectAll().where('id', '=', toBin(lineId)).executeTakeFirst();
    if (!l0) throw notFound();
    const i = await db0.selectFrom('eng_incoming').selectAll().where('id', '=', l0.incoming_id).executeTakeFirstOrThrow();
    const a = await this.eng.access(ctx, fromBin(i.project_id));
    if (!a.manage) throw denied('Accepting incoming documents');
    if (b.decision === 'refuse' && !b.reason?.trim()) throw invalid('Say why it is refused', ['reason']);
    const settings = await this.eng.settings(a.db, a.project.id);
    return a.db.transaction().execute(async (trx) => {
      const l = await trx.selectFrom('eng_incoming_lines').selectAll().where('id', '=', l0.id).forUpdate().executeTakeFirstOrThrow();
      if (l.intake !== 'pending') throw state('Already decided');
      const at = new Date().toISOString().slice(0, 23).replace('T', ' ');
      if (b.decision === 'refuse') {
        await trx.updateTable('eng_incoming_lines').set((eb) => ({ intake: 'refused', intake_reason: b.reason!.trim().slice(0, 500), intake_by: toBin(a.me), intake_at: at, updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', l.id).execute();
        await this.audit.record(trx, ctx, { action: 'engineering.incoming.refused', objectModule: 'engineering', objectType: 'incoming-line', objectId: lineId, projectId: a.project.id, changes: { incoming: i.number, code: l.code, reason: b.reason } });
        return { revisionId: null, documentId: l.document_id ? fromBin(l.document_id) : null };
      }
      /* the document: of the register, or new with the number given (the sender's side) */
      let d = l.document_id ? await trx.selectFrom('eng_documents').selectAll().where('id', '=', l.document_id).forUpdate().executeTakeFirst()
        : await trx.selectFrom('eng_documents').selectAll().where('project_id', '=', i.project_id).where('number', '=', l.doc_number).forUpdate().executeTakeFirst();
      if (!d) {
        const did = uuidv7();
        await trx.insertInto('eng_documents').values({ id: toBin(did), project_id: i.project_id, number: l.doc_number, client_number: null, vendor_number: null, title: l.doc_title, discipline: l.discipline ?? 'GN', doc_type: l.doc_type ?? 'other',
          originator: originatorOf(i.sender_kind), weight: null, planned_on: null, activity_id: null, package_id: i.package_id ?? null, client_approval: false, status: 'active', cancel_reason: null,
          history: this.eng.hist(null, a.me, 'register', i.number), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
        d = await trx.selectFrom('eng_documents').selectAll().where('id', '=', toBin(did)).executeTakeFirstOrThrow();
      }
      if (d.status !== 'active') throw state('A cancelled document takes no revision');
      const used = (await trx.selectFrom('eng_revisions').select('code').where('document_id', '=', d.id).execute()).map((r) => r.code as string);
      if (used.includes(l.code)) throw invalid('This revision is already in the register', ['duplicate']);
      const go = afterIntake(i.sender_kind as SenderKind, l.purpose as IssuePurpose);
      /* DEF-132 (AU E2-03): one revision of a document in review at a time */
      if (go === 'review' && (await trx.selectFrom('eng_revisions').select('id').where('document_id', '=', d.id).where('state', '=', 'in-review').executeTakeFirst())) throw new ProblemException(409, 'invalid-state', 'A revision of this document is still in review: finish it first', {}, [{ path: 'engineering', message: 'intake:review-open' }]);
      const rid = uuidv7();
      await trx.insertInto('eng_revisions').values({ id: toBin(rid), document_id: d.id, code: l.code, purpose: l.purpose, description: null, state: go === 'review' ? 'in-review' : 'issued', request_id: null, author_user_id: toBin(a.me),
        issued_on: go === 'received' ? day(i.received_on) : null, received_on: day(i.received_on), transmittal_id: null, client_code: null, history: this.eng.hist(null, a.me, 'received', i.number), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      /* received as it is: the latest of the sender's revisions is the current one */
      if (go === 'received') {
        /* DEF-132: the revision received later is the newer: it supersedes only those received before it, and enters
           superseded itself when one received after it is already issued */
        const me = { receivedOn: day(i.received_on), createdAt: '9999' };
        const issued = await trx.selectFrom('eng_revisions').selectAll().where('document_id', '=', d.id).where('state', '=', 'issued').where('id', '!=', toBin(rid)).execute();
        const later = issued.filter((o) => receivedLater({ receivedOn: day(o.received_on), createdAt: String(o.created_at) }, me));
        const older = issued.filter((o) => !later.includes(o));
        if (later.length) await trx.updateTable('eng_revisions').set({ state: 'superseded' }).where('id', '=', toBin(rid)).execute();
        for (const o of older) await trx.updateTable('eng_revisions').set((eb) => ({ state: 'superseded', history: this.eng.hist(o, a.me, 'superseded', `${i.number} rev ${l.code}`), version: eb('version', '+', 1) })).where('id', '=', o.id).execute();
      }
      await this.documents.sync(trx, ctx, REV_OWNER(rid), 'attachment', (await this.documents.list(trx, LINE_OWNER(lineId), 'attachment')).map((f) => f.id), LINE_OWNER(lineId));
      await trx.updateTable('eng_incoming_lines').set((eb) => ({ intake: 'accepted', intake_by: toBin(a.me), intake_at: at, document_id: d!.id, revision_id: toBin(rid), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', l.id).execute();
      await this.audit.record(trx, ctx, { action: 'engineering.incoming.accepted', objectModule: 'engineering', objectType: 'incoming-line', objectId: lineId, projectId: a.project.id, changes: { incoming: i.number, document: d.number, code: l.code, to: go } });
      await this.eng.progress(trx, ctx, a.project.id, [d.activity_id ? fromBin(d.activity_id) : null], a.me);
      /* the engineering leads of the project review it */
      if (go === 'review') for (const u of await this.company.holdersOf(trx, 'engineering-lead', this.scope(a))) {
        await this.notifications.notify(trx, { recipientUserId: u, kind: 'engineering.vendor.review', title: `${d.number} rev ${l.code}`, body: `${i.sender} — ${i.number}`, link: `/eng/doc/${fromBin(d.id)}` });
      }
      return { revisionId: rid, documentId: fromBin(d.id) };
    });
  }

  /* a file of an incoming line, for document control's check (and the record afterwards) */
  async lineFile(ctx: RequestContext, lineId: string, fileId: string) {
    const db0 = this.database.tenant(ctx);
    const l = await db0.selectFrom('eng_incoming_lines as l').innerJoin('eng_incoming as i', 'i.id', 'l.incoming_id').select(['i.project_id']).where('l.id', '=', toBin(lineId)).executeTakeFirst();
    if (!l) throw notFound();
    await this.eng.access(ctx, fromBin(l.project_id));
    return this.documents.read(ctx, fileId, LINE_OWNER(lineId));
  }

  /* ---------------------------------------------------------------- our review of a vendor's document */
  /* A code of the project's set with our comments; signed like an approval; the revision then waits for its return. */
  async review(ctx: RequestContext, revisionId: string, b: { code: ClientCode; comments?: string[]; expectedVersion: number }): Promise<void> {
    const db0 = this.database.tenant(ctx);
    const r0 = await this.eng.revRow(db0, revisionId);
    const d = await this.eng.docRow(db0, fromBin(r0.document_id));
    const a = await this.eng.access(ctx, fromBin(d.project_id));
    if (!a.approve) throw denied('Reviewing vendor documents');
    if (!d.package_id) throw state('Only a document of a vendor package is reviewed with our code');
    const settings = await this.eng.settings(a.db, a.project.id);
    const def = codeOf(settings.codes, b.code);
    if (!def) throw invalid('A code of the project\'s set', ['code']);
    const comments = (b.comments ?? []).map((c) => c.trim()).filter(Boolean);
    if (def.resubmit && !comments.length) throw invalid('A code that asks for a new revision needs its comments', ['comments']);
    await a.db.transaction().execute(async (trx) => {
      const r = await trx.selectFrom('eng_revisions').selectAll().where('id', '=', r0.id).forUpdate().executeTakeFirstOrThrow();
      if (r.state !== 'in-review' || r.request_id) throw state('Not waiting for our review');
      if (Number(r.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'The revision was changed meanwhile; reload');
      await trx.updateTable('eng_revisions').set((eb) => ({ state: 'approved', vendor_code: b.code, reviewed_on: today(), reviewed_by: toBin(a.me), history: this.eng.hist(r, a.me, 'reviewed', b.code), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      const last = await trx.selectFrom('eng_comments').select((eb) => eb.fn.max('seq').as('n')).where('revision_id', '=', r.id).executeTakeFirst();
      let seq = Number(last?.n ?? 0);
      for (const text of comments) {
        await trx.insertInto('eng_comments').values({ id: toBin(uuidv7()), revision_id: r.id, document_id: r.document_id, seq: ++seq, source: 'internal', text: text.slice(0, 2000), responsible_user_id: null, due_on: null, state: 'open',
          history: this.eng.hist(null, a.me, 'raise', `code ${b.code}`), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      }
      await this.eng.sign(trx, { projectId: a.project.id, type: 'vendor-review', objectId: revisionId, revisionId, signer: a.me, method: 'session', statement: `Reviewed ${d.number} rev ${r.code}: code ${b.code}` });
      await this.audit.record(trx, ctx, { action: 'engineering.vendor.reviewed', objectModule: 'engineering', objectType: 'revision', objectId: revisionId, projectId: a.project.id, changes: { document: d.number, rev: r.code, code: b.code, comments: comments.length } });
      await this.eng.progress(trx, ctx, a.project.id, [d.activity_id ? fromBin(d.activity_id) : null], a.me);
    });
  }

  /* ---------------------------------------------------------------- the return to the vendor */
  /* One step: a return transmittal numbered like the others, its lines the reviewed revisions with our code; sending
     issues them (an earlier issued revision is superseded) and sets the vendor's resubmission date where the code asks. */
  async returnToVendor(ctx: RequestContext, packageId: string, b: { revisionIds: string[]; sentOn: string; via: 'letter' | 'email' | 'client-system' | 'hand'; note?: string | null }): Promise<{ id: string; number: string }> {
    const p = await this.pkgRow(this.database.tenant(ctx), packageId);
    const a = await this.eng.access(ctx, fromBin(p.project_id));
    if (!a.send) throw denied('Sending transmittals');
    if (!isDate(b.sentOn) || b.sentOn > today()) throw invalid('The date it was sent (not in the future)', ['sentOn']);
    if (!b.revisionIds?.length) throw invalid('At least one reviewed document', ['empty']);
    if (!['letter', 'email', 'client-system', 'hand'].includes(b.via)) throw invalid('How it was sent', ['via']);
    const settings = await this.eng.settings(a.db, a.project.id);
    const cal = await this.eng.calendarOf(a.db, a.project.id, settings);
    const days = p.resubmit_days === null ? settings.resubmitDays : Number(p.resubmit_days);
    const id = uuidv7();
    return a.db.transaction().execute(async (trx) => {
      const revs = await trx.selectFrom('eng_revisions as r').innerJoin('eng_documents as d', 'd.id', 'r.document_id').selectAll('r').select(['d.package_id', 'd.number as doc_number', 'd.activity_id', 'd.status as doc_status'])
        .where('r.id', 'in', b.revisionIds.map(toBin)).forUpdate().execute();
      if (revs.length !== b.revisionIds.length) throw notFound();
      /* E-2g: our code once, then the client's answer once it came (the deciding code goes back) */
      const what = new Map(revs.map((r) => [fromBin(r.id), toReturn({ state: r.state, ourCode: r.vendor_code ?? null, clientCode: r.client_code ?? null, returnedOn: day(r.returned_on), clientPassedOn: day(r.client_passed_on) })]));
      const bad = revs.filter((r) => !r.package_id || Buffer.compare(r.package_id, p.id) !== 0 || !what.get(fromBin(r.id)) || r.doc_status !== 'active');
      if (bad.length) throw invalid('Only reviewed documents of this package go back', bad.map((r) => `not-ready:${r.doc_number}`));
      if (new Set(revs.map((r) => fromBin(r.document_id))).size !== revs.length) throw invalid('A document appears twice', ['duplicate-document']);
      const number = await this.numbering.next(trx, {
        documentType: 'eng.transmittal', scope: { projectId: a.project.id, operationalUnitId: null, legalEntityId: a.project.legalEntityId, orgUnitId: a.project.orgUnitId }, date: b.sentOn, vars: { PRJ: a.project.code }, owner: { module: 'engineering', type: 'transmittal', id },
        fallback: { scope: { type: 'project', id: a.project.id }, pattern: '{PRJ}-TR-{SEQ:4}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
      });
      let latest: string | null = null;
      for (const r of revs) {
        const code = decisiveCode(r.client_code ?? null, r.vendor_code);
        const due = resubmitDue(code!, settings.codes, b.sentOn, days, cal);
        if (due && (!latest || due > latest)) latest = due;
        /* DEF-132: only revisions received before this one are superseded; one received after it stays current */
        const others = await trx.selectFrom('eng_revisions').selectAll().where('document_id', '=', r.document_id).where('state', '=', 'issued').where('id', '!=', r.id).execute();
        const mine = { receivedOn: day(r.received_on), createdAt: String(r.created_at) };
        const newer = others.filter((o) => receivedLater({ receivedOn: day(o.received_on), createdAt: String(o.created_at) }, mine));
        const older = others.filter((o) => !newer.includes(o));
        for (const o of older) await trx.updateTable('eng_revisions').set((eb) => ({ state: 'superseded', history: this.eng.hist(o, a.me, 'superseded', `${number} rev ${r.code}`), version: eb('version', '+', 1) })).where('id', '=', o.id).execute();
        const first = what.get(fromBin(r.id)) === 'ours';
        /* issued once: a revision already issued to the client keeps its day and its transmittal */
        await trx.updateTable('eng_revisions').set((eb) => ({ state: newer.length ? 'superseded' : 'issued', issued_on: r.issued_on ?? b.sentOn, transmittal_id: r.transmittal_id ?? toBin(id), resubmit_due_on: due,
          ...(first ? { returned_on: b.sentOn } : {}), ...(r.client_code ? { client_passed_on: b.sentOn } : {}),
          history: this.eng.hist(r, a.me, first ? 'returned' : 'client-answer-returned', `${number} code ${code}`), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
        r.answer_code = code;
      }
      await trx.insertInto('eng_transmittals').values({ id: toBin(id), project_id: p.project_id, number, kind: 'return', package_id: p.id, recipient: p.supplier, via: b.via, purpose: 'IFI', note: b.note?.trim() || null, state: 'sent', sent_on: b.sentOn, due_on: latest,
        history: this.eng.hist(null, a.me, 'send', 'return'), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      for (const r of revs) {
        await trx.insertInto('eng_transmittal_lines').values({ id: toBin(uuidv7()), transmittal_id: toBin(id), document_id: r.document_id, revision_id: r.id, sheets: null, copies: null, client_code: r.answer_code, answered_on: b.sentOn, answer_ref: null, answered_by: toBin(a.me), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'engineering.vendor.returned', objectModule: 'engineering', objectType: 'transmittal', objectId: id, projectId: a.project.id, changes: { number, package: p.number, lines: revs.length, resubmitBy: latest } });
      await this.eng.progress(trx, ctx, a.project.id, revs.map((r) => (r.activity_id ? fromBin(r.activity_id) : null)), a.me);
      return { id, number };
    });
  }

}
