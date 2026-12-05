/* The handover of a project's documents, E-2d (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 12; rules in
   @pax/domain engineering-handover). How ready the register is (as built, approved, no comment open), by section of the
   handover book; handover books compiled from it and kept as they were (each document at its revision, with the SHA-256
   of its files; what was not ready listed apart), issued to the client, printed as an index and downloaded as one ZIP. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { bookIndex, currentRevision, handoverGaps, readiness, sectionOf, type HandoverGap } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { DocumentsService } from '../../documents/public-api';
import { NumberingService } from '../../numbering/public-api';
import { EngineeringService, needsCode, type Access } from './engineering.service';
import { zipStored } from './zip';

type Row = Record<string, any>;
const day = (v: unknown) => (v === null || v === undefined ? null : String(v instanceof Date ? v.toISOString() : v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const today = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (m: string, issues: string[] = []) => new ProblemException(400, 'validation', m, {}, issues.map((x) => ({ path: 'engineering', message: x })));
const state = (m: string) => new ProblemException(409, 'invalid-state', m);
const REV_OWNER = (id: string) => ({ module: 'engineering', type: 'revision', id });
/* a book is downloaded whole while it stays under this size (the files are read into memory) */
const ZIP_LIMIT = 400 * 1024 * 1024;

export interface BookScope { sections?: string[]; disciplines?: string[]; packageId?: string | null }
interface Line { documentId: string; number: string; clientNumber: string | null; title: string; section: string; discipline: string; docType: string; ready: boolean; gaps: HandoverGap[];
  revisionId: string | null; rev: string | null; purpose: string | null; code: string | null; issuedOn: string | null; files: { id: string; name: string; size: number; sha256: string | null }[] }

@Injectable()
export class HandoverService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(EngineeringService) private readonly eng: EngineeringService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /* every document of the project with its handover state; files only when asked (a book) */
  private async lines(db: Kysely<any>, projectId: string, withFiles: boolean): Promise<Line[]> {
    const settings = await this.eng.settings(db, projectId);
    const docs = await db.selectFrom('eng_documents').selectAll().where('project_id', '=', toBin(projectId)).orderBy('number').execute();
    const revs = await this.eng.revisionsOf(db, docs.map((d) => d.id));
    const open = docs.length ? await db.selectFrom('eng_comments').select(['document_id']).select((eb) => eb.fn.countAll().as('n')).where('document_id', 'in', docs.map((d) => d.id)).where('state', '!=', 'closed').groupBy('document_id').execute() : [];
    const out: Line[] = [];
    for (const d of docs) {
      const rs = revs.filter((r) => Buffer.compare(r.document_id, d.id) === 0);
      const facts = rs.map((r) => this.eng.facts(r));
      const gaps = handoverGaps({ docType: d.doc_type, status: d.status, handoverRequired: d.handover_required === undefined ? true : Boolean(d.handover_required), needsCode: needsCode(d), openComments: Number(open.find((o) => Buffer.compare(o.document_id, d.id) === 0)?.n ?? 0) },
        facts, settings.codes, settings.asBuiltRequired ?? true);
      if (gaps === null) continue;
      const cur = currentRevision(facts);
      let files: Line['files'] = [];
      if (withFiles && cur) {
        const fs = await this.documents.list(db, REV_OWNER(cur.id), 'attachment');
        const dg = fs.length ? await this.documents.integrityOf(db, fs.map((f) => f.id)) : {};
        files = fs.map((f) => ({ id: f.id, name: f.name, size: f.size, sha256: dg[f.id]?.sha256 ?? null }));
      }
      out.push({ documentId: fromBin(d.id), number: d.number, clientNumber: d.client_number ?? null, title: d.title, section: sectionOf({ handoverSection: d.handover_section ?? null, discipline: d.discipline }), discipline: d.discipline,
        docType: d.doc_type, ready: gaps.length === 0, gaps, revisionId: cur?.id ?? null, rev: cur?.code ?? null, purpose: cur?.purpose ?? null, code: cur?.clientCode ?? null, issuedOn: cur?.issuedOn ?? null, files, ...{ packageId: d.package_id ? fromBin(d.package_id) : null } } as Line);
    }
    return out;
  }
  private inScope(l: Line & { packageId?: string | null }, s: BookScope) {
    return (!s.sections?.length || s.sections.includes(l.section)) && (!s.disciplines?.length || s.disciplines.includes(l.discipline)) && (!s.packageId || l.packageId === s.packageId);
  }

  /* the readiness of the register, overall and by section, with the documents still short of it */
  async readiness(ctx: RequestContext, projectId: string) {
    const a = await this.eng.access(ctx, projectId);
    const ls = await this.lines(a.db, projectId, false);
    const books = await a.db.selectFrom('eng_handover_books').select(['id', 'number', 'title', 'state', 'compiled_on', 'issued_on', 'recipient', 'lines', 'missing']).where('project_id', '=', toBin(projectId)).orderBy('created_at', 'desc').execute();
    return {
      ...readiness(ls), missing: ls.filter((l) => !l.ready).map(({ files: _f, ...l }) => l), sections: [...new Set(ls.map((l) => l.section))].sort(), disciplines: [...new Set(ls.map((l) => l.discipline))].sort(),
      asBuiltRequired: (await this.eng.settings(a.db, projectId)).asBuiltRequired ?? true,
      books: books.map((b) => ({ id: fromBin(b.id), number: b.number as string, title: b.title as string, state: b.state as string, compiledOn: day(b.compiled_on), issuedOn: day(b.issued_on), recipient: b.recipient ?? null, documents: json<unknown[]>(b.lines, []).length, missing: json<unknown[]>(b.missing, []).length })),
      can: { compile: a.manage || a.send },
    };
  }

  /* A book compiled from the register as it is now: the documents of its scope in index order, each at its current
     revision with its files' SHA-256; what is not ready is kept apart, named with its gaps, never left out silently. */
  async compile(ctx: RequestContext, projectId: string, b: { title: string; scope?: BookScope; note?: string | null }): Promise<{ id: string; number: string }> {
    const a = await this.eng.access(ctx, projectId);
    if (!(a.manage || a.send)) throw denied('Compiling handover books');
    if (!b.title?.trim()) throw invalid('Give the book a title', ['title']);
    const scope: BookScope = { sections: b.scope?.sections ?? [], disciplines: b.scope?.disciplines ?? [], packageId: b.scope?.packageId ?? null };
    const all = (await this.lines(a.db, projectId, true)).filter((l) => this.inScope(l, scope));
    if (!all.length) throw invalid('Nothing of the register is in this scope', ['scope']);
    const { included, missing } = bookIndex(all);
    if (!included.length) throw invalid('No document of this scope is ready for handover yet', ['nothing-ready']);
    const id = uuidv7();
    return a.db.transaction().execute(async (trx) => {
      const number = await this.numbering.next(trx, {
        documentType: 'eng.handover', scope: { projectId, operationalUnitId: null, legalEntityId: a.project.legalEntityId, orgUnitId: a.project.orgUnitId }, date: today(), vars: { PRJ: a.project.code }, owner: { module: 'engineering', type: 'handover-book', id },
        fallback: { scope: { type: 'project', id: projectId }, pattern: '{PRJ}-HOB-{SEQ:3}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
      });
      await trx.insertInto('eng_handover_books').values({ id: toBin(id), project_id: toBin(projectId), number, title: b.title.trim(), scope: JSON.stringify(scope), lines: JSON.stringify(included), missing: JSON.stringify(missing.map(({ files: _f, ...l }) => l)),
        state: 'compiled', compiled_on: today(), issued_on: null, recipient: null, note: b.note?.trim() || null, history: this.eng.hist(null, a.me, 'compile', null), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'engineering.handover.compiled', objectModule: 'engineering', objectType: 'handover-book', objectId: id, projectId, changes: { number, documents: included.length, missing: missing.length } });
      return { id, number };
    });
  }
  private async bookRow(ctx: RequestContext, id: string): Promise<{ a: Access; b: Row }> {
    const b = await this.database.tenant(ctx).selectFrom('eng_handover_books').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!b) throw notFound();
    return { a: await this.eng.access(ctx, fromBin(b.project_id)), b };
  }
  async book(ctx: RequestContext, id: string) {
    const { a, b } = await this.bookRow(ctx, id);
    const lines = json<Line[]>(b.lines, []);
    return {
      project: a.project, book: { id, number: b.number as string, title: b.title as string, state: b.state as string, scope: json<BookScope>(b.scope, {}), compiledOn: day(b.compiled_on), issuedOn: day(b.issued_on), recipient: b.recipient ?? null, note: b.note ?? null,
        lines, missing: json<Line[]>(b.missing, []), files: lines.reduce((n, l) => n + l.files.length, 0), bytes: lines.reduce((n, l) => n + l.files.reduce((m, f) => m + f.size, 0), 0), history: json<unknown[]>(b.history, []), version: Number(b.version) },
      names: await this.eng.names(json<{ by: string }[]>(b.history, []).map((h) => h.by)),
      can: { issue: (a.manage || a.send) && b.state === 'compiled', void: (a.manage || a.send) && b.state === 'compiled' },
    };
  }
  /* issued to the client: the date and to whom; an issued book stays as it is */
  async step(ctx: RequestContext, id: string, s: { step: 'issue' | 'void'; recipient?: string | null; issuedOn?: string | null; reason?: string | null; expectedVersion: number }): Promise<void> {
    const { a, b } = await this.bookRow(ctx, id);
    if (!(a.manage || a.send)) throw denied('Issuing handover books');
    if (b.state !== 'compiled') throw state('Only a compiled book is issued or voided');
    if (s.step === 'issue' && (!s.recipient?.trim() || !s.issuedOn || !/^\d{4}-\d{2}-\d{2}$/.test(s.issuedOn) || s.issuedOn > today())) throw invalid('To whom and when it was handed over (not in the future)', ['recipient']);
    if (s.step === 'void' && !s.reason?.trim()) throw invalid('Say why', ['reason']);
    await a.db.transaction().execute(async (trx) => {
      const u = await trx.updateTable('eng_handover_books').set((eb) => ({ ...(s.step === 'issue' ? { state: 'issued', recipient: s.recipient!.trim(), issued_on: s.issuedOn } : { state: 'void' }),
        history: this.eng.hist(b, a.me, s.step, s.step === 'void' ? s.reason!.trim() : s.recipient!.trim()), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', b.id).where('version', '=', s.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'The book was changed meanwhile; reload');
      await this.audit.record(trx, ctx, { action: `engineering.handover.${s.step}`, objectModule: 'engineering', objectType: 'handover-book', objectId: id, projectId: a.project.id, changes: { number: b.number, recipient: s.recipient ?? null } });
    });
  }
  /* The book as one ZIP: a folder per section, each file named after its document and revision; an index (CSV) first,
     with each file's SHA-256 as recorded when the book was compiled. */
  async zip(ctx: RequestContext, id: string): Promise<{ name: string; bytes: Buffer }> {
    const { a, b } = await this.bookRow(ctx, id);
    const lines = json<Line[]>(b.lines, []);
    const total = lines.reduce((n, l) => n + l.files.reduce((m, f) => m + f.size, 0), 0);
    if (total > ZIP_LIMIT) throw new ProblemException(413, 'too-large', 'The book is too large to download in one file');
    const safe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120);
    const entries: { name: string; bytes: Uint8Array }[] = [];
    const csv = [['section', 'number', 'client number', 'title', 'revision', 'purpose', 'code', 'issued on', 'file', 'sha256'].join(',')];
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    for (const l of lines) for (const f of l.files) {
      const name = `${safe(l.section)}/${safe(`${l.number}_${l.rev}`)}__${safe(f.name)}`;
      const file = await this.documents.read(ctx, f.id, REV_OWNER(l.revisionId!));
      entries.push({ name, bytes: file.bytes });
      csv.push([l.section, l.number, l.clientNumber, l.title, l.rev, l.purpose, l.code, l.issuedOn, name, f.sha256].map(q).join(','));
    }
    await this.audit.record(this.database.tenant(ctx), ctx, { action: 'engineering.handover.downloaded', objectModule: 'engineering', objectType: 'handover-book', objectId: id, projectId: a.project.id, changes: { number: b.number, files: entries.length } });
    return { name: `${safe(b.number)}.zip`, bytes: zipStored([{ name: '00_INDEX.csv', bytes: new TextEncoder().encode(`﻿${csv.join('\r\n')}\r\n`) }, ...entries]) };
  }
}
