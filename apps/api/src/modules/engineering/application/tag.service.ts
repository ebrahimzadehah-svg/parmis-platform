/* The tag register and the structured handover, E-2k (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 19; rules in
   @pax/domain engineering-cfihos). A project's tags (added, changed, made void with a reason, never deleted), which
   documents describe which tag, the client's document class for each of PAX's document types, what still stops a clean
   handover of the data, and the data itself as four linked CSV tables in one ZIP. Whoever sees the project's documents
   sees the tags; whoever manages them changes them. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { classMapIssues, csv, dataGaps, DOC_TYPES, handoverTables, normTag, tagIssues, valueIssues, type ClassMap, type HDoc, type HLink, type HRev, type HTag, type HValue } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { DocumentsService } from '../../documents/public-api';
import { LibraryService } from '../../library/public-api';
import { EngineeringService } from './engineering.service';
import { zipStored } from './zip';

type Row = Record<string, any>;
const day = (v: unknown) => (v === null || v === undefined ? null : String(v instanceof Date ? v.toISOString() : v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (m: string, issues: string[] = []) => new ProblemException(400, 'validation', m, {}, issues.map((x) => ({ path: 'engineering', message: x })));
const conflict = () => new ProblemException(409, 'version-conflict', 'Changed meanwhile; reload');
const REV_OWNER = (id: string) => ({ module: 'engineering', type: 'revision', id });

export interface TagInput { number: string; description: string; tagClass?: string | null; discipline?: string | null; /* E-2l */ classCode?: string | null }
/* E-2l: the reference dataset of the PAX library that tags and document classes are taken from */
export const REF_KEY = 'ref.cfihos-rdl';
/* E-2m: DEXPI's plant classes, a second source of tag classes; their codes are kept with this prefix on the tag */
export const DEXPI_KEY = 'ref.dexpi';
export const DEXPI_PREFIX = 'dexpi:';
const tagView = (t: Row, docs: number) => ({ id: fromBin(t.id), number: t.number as string, description: t.description as string, tagClass: t.tag_class ?? null, discipline: t.discipline ?? null,
  classCode: t.class_code ?? null, state: t.state as 'active' | 'void', voidReason: t.void_reason ?? null, documents: docs, version: Number(t.version) });

@Injectable()
export class TagService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(EngineeringService) private readonly eng: EngineeringService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(LibraryService) private readonly library: LibraryService,
  ) {}
  /* a class code given with a tag is one of the reference dataset's tag classes; its name fills an empty class */
  private async classOf(ctx: RequestContext, code: string | null | undefined): Promise<{ code: string; name: string } | null> {
    if (!code) return null;
    const dexpi = code.startsWith(DEXPI_PREFIX);
    const r = dexpi ? await this.library.refGet(ctx, DEXPI_KEY, 'class', { codes: [code.slice(DEXPI_PREFIX.length)] }) : await this.library.refGet(ctx, REF_KEY, 'tag-class', { codes: [code] });
    const row = r?.items[0];
    if (!row) throw invalid('Choose a class of the reference library', ['tag:class-code']);
    return { code: dexpi ? `${DEXPI_PREFIX}${row.code}` : row.code, name: row.name };
  }

  private async tagRow(ctx: RequestContext, id: string) {
    const db = this.database.tenant(ctx);
    const t = await db.selectFrom('eng_tags').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!t) throw notFound();
    return { t, a: await this.eng.access(ctx, fromBin(t.project_id)) };
  }
  private async classes(db: Kysely<any>, projectId: string): Promise<ClassMap> {
    const r = await db.selectFrom('eng_project_settings').select('doc_classes').where('project_id', '=', toBin(projectId)).executeTakeFirst();
    return json<ClassMap>(r?.doc_classes, {});
  }

  /* ---------------------------------------------------------------- the register */
  async list(ctx: RequestContext, projectId: string) {
    const a = await this.eng.access(ctx, projectId);
    const tags = await a.db.selectFrom('eng_tags').selectAll().where('project_id', '=', toBin(projectId)).orderBy('number').limit(20000).execute();
    const counts = await a.db.selectFrom('eng_document_tags as l').innerJoin('eng_documents as d', 'd.id', 'l.document_id').select(['l.tag_id']).select((eb) => eb.fn.countAll().as('n'))
      .where('l.project_id', '=', toBin(projectId)).where('d.status', '!=', 'cancelled').groupBy('l.tag_id').execute();
    const n = new Map(counts.map((c) => [fromBin(c.tag_id), Number(c.n)]));
    /* E-2o: how many property values each tag has */
    const vc = await a.db.selectFrom('eng_tag_values').select(['tag_id']).select((eb) => eb.fn.countAll().as('n')).where('project_id', '=', toBin(projectId)).groupBy('tag_id').execute();
    const nv = new Map(vc.map((c) => [fromBin(c.tag_id), Number(c.n)]));
    return { items: tags.map((t) => ({ ...tagView(t, n.get(fromBin(t.id)) ?? 0), values: nv.get(fromBin(t.id)) ?? 0 })), can: { manage: a.manage } };
  }
  async create(ctx: RequestContext, projectId: string, b: TagInput): Promise<{ id: string }> {
    const a = await this.eng.access(ctx, projectId);
    if (!a.manage) throw denied('Managing the project\'s tags');
    const cls = await this.classOf(ctx, b.classCode);
    const t = { number: normTag(b.number), description: b.description.trim(), tagClass: b.tagClass?.trim() || cls?.name || null, discipline: b.discipline?.trim() || null };
    const others = (await a.db.selectFrom('eng_tags').select('number').where('project_id', '=', toBin(projectId)).execute()).map((x) => x.number as string);
    const issues = tagIssues(t, others);
    if (issues.length) throw invalid('The tag is not right', issues.map((x) => `tag:${x}`));
    const id = uuidv7();
    await a.db.transaction().execute(async (trx) => {
      await trx.insertInto('eng_tags').values({ id: toBin(id), project_id: toBin(projectId), number: t.number, description: t.description, tag_class: t.tagClass, class_code: cls?.code ?? null, discipline: t.discipline, state: 'active', history: this.eng.hist(null, a.me, 'create', null), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'engineering.tag.created', objectModule: 'engineering', objectType: 'tag', objectId: id, projectId, changes: { number: t.number } });
    });
    return { id };
  }
  /* the number stays once a document describes the tag: the client's data refers to it */
  async update(ctx: RequestContext, id: string, b: TagInput & { expectedVersion: number }): Promise<void> {
    const { t: was, a } = await this.tagRow(ctx, id);
    if (!a.manage) throw denied('Managing the project\'s tags');
    if (was.state === 'void') throw new ProblemException(409, 'invalid-state', 'A void tag is not changed', {}, [{ path: 'engineering', message: 'tag:void' }]);
    const cls = await this.classOf(ctx, b.classCode);
    const t = { number: normTag(b.number), description: b.description.trim(), tagClass: b.tagClass?.trim() || cls?.name || null, discipline: b.discipline?.trim() || null };
    const others = (await a.db.selectFrom('eng_tags').select('number').where('project_id', '=', was.project_id).where('id', '!=', was.id).execute()).map((x) => x.number as string);
    const issues: string[] = tagIssues(t, others);
    if (t.number !== was.number && (await a.db.selectFrom('eng_document_tags').select('id').where('tag_id', '=', was.id).executeTakeFirst())) issues.push('renumber');
    if (issues.length) throw invalid('The tag is not right', issues.map((x) => `tag:${x}`));
    if (Number(was.version) !== b.expectedVersion) throw conflict();
    await a.db.transaction().execute(async (trx) => {
      /* DEF-095: the version read is the version changed */
      const u = await trx.updateTable('eng_tags').set((eb) => ({ number: t.number, description: t.description, tag_class: t.tagClass, class_code: cls?.code ?? null, discipline: t.discipline, history: this.eng.hist(was, a.me, 'change', null), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', was.id).where('version', '=', b.expectedVersion).where('state', '=', 'active').executeTakeFirst();
      if (Number(u?.numUpdatedRows ?? 0) !== 1) throw conflict();
      await this.audit.record(trx, ctx, { action: 'engineering.tag.changed', objectModule: 'engineering', objectType: 'tag', objectId: id, projectId: a.project.id, changes: { number: t.number } });
    });
  }
  /* a tag is never deleted: it is made void with a reason, and leaves the handover data */
  async void(ctx: RequestContext, id: string, b: { reason: string; expectedVersion: number }): Promise<void> {
    const { t: was, a } = await this.tagRow(ctx, id);
    if (!a.manage) throw denied('Managing the project\'s tags');
    if (was.state === 'void') throw new ProblemException(409, 'invalid-state', 'Already void', {}, [{ path: 'engineering', message: 'tag:void' }]);
    if (!b.reason.trim()) throw invalid('Say why the tag is void', ['tag:reason']);
    if (Number(was.version) !== b.expectedVersion) throw conflict();
    await a.db.transaction().execute(async (trx) => {
      /* DEF-095: the version read is the version changed */
      const u = await trx.updateTable('eng_tags').set((eb) => ({ state: 'void', void_reason: b.reason.trim().slice(0, 300), history: this.eng.hist(was, a.me, 'void', b.reason.trim().slice(0, 300)), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', was.id).where('version', '=', b.expectedVersion).where('state', '=', 'active').executeTakeFirst();
      if (Number(u?.numUpdatedRows ?? 0) !== 1) throw conflict();
      await this.audit.record(trx, ctx, { action: 'engineering.tag.voided', objectModule: 'engineering', objectType: 'tag', objectId: id, projectId: a.project.id, changes: { number: was.number, reason: b.reason.trim().slice(0, 300) } });
    });
  }

  /* ---------------------------------------------------------------- the register from Excel (E-2n) */
  /* The rows read in the browser (@pax/domain tagsFromRows): a preview first, then the same rows created in one
     transaction, each with the documents it names linked. A number already in the project is reported and left as it
     is (an import never overwrites a tag), so the same sheet twice creates nothing the second time. A class code must be
     one of the reference library; a document must be an active document of the project. */
  async importTags(ctx: RequestContext, projectId: string, b: { dryRun: boolean; tags: { row: number; number: string; description: string; tagClass?: string | null; classCode?: string | null; discipline?: string | null; documents?: string[] }[] }) {
    const a = await this.eng.access(ctx, projectId);
    if (!a.manage) throw denied('Managing the project\'s tags');
    const existing = new Set((await a.db.selectFrom('eng_tags').select('number').where('project_id', '=', toBin(projectId)).execute()).map((x) => normTag(x.number as string)));
    const docs = new Map((await a.db.selectFrom('eng_documents').select(['id', 'number']).where('project_id', '=', toBin(projectId)).where('status', '!=', 'cancelled').execute()).map((d) => [String(d.number).toUpperCase(), d.id as Buffer]));
    const issues: { row: number; field: string; code: string }[] = []; const exists: string[] = [];
    const ready: { row: number; number: string; description: string; tagClass: string | null; classCode: string | null; discipline: string | null; docIds: Buffer[] }[] = [];
    const inSheet: string[] = []; const classes = new Map<string, { code: string; name: string } | null>();
    for (const t of b.tags) {
      const number = normTag(t.number);
      if (existing.has(number)) { exists.push(number); continue; }
      const tagClass = t.tagClass?.trim() || null; const discipline = t.discipline?.trim().toUpperCase() || null;
      const ti = tagIssues({ number, description: t.description.trim(), tagClass, discipline }, inSheet);
      if (ti.length) { issues.push(...ti.map((code) => ({ row: t.row, field: code === 'duplicate' || code === 'number' ? 'number' : code === 'class' ? 'tagClass' : 'description', code }))); continue; }
      let cls: { code: string; name: string } | null = null;
      if (t.classCode?.trim()) {
        const c = t.classCode.trim();
        if (!classes.has(c)) classes.set(c, await this.classOf(ctx, c).catch(() => null));
        cls = classes.get(c) ?? null;
        if (!cls) { issues.push({ row: t.row, field: 'classCode', code: 'class-code' }); continue; }
      }
      const unknown = (t.documents ?? []).filter((n) => !docs.has(n.trim().toUpperCase()));
      if (unknown.length) { issues.push({ row: t.row, field: 'documents', code: 'unknown-document' }); continue; }
      inSheet.push(number);
      ready.push({ row: t.row, number, description: t.description.trim(), tagClass: tagClass || cls?.name || null, classCode: cls?.code ?? null, discipline, docIds: [...new Set((t.documents ?? []).map((n) => n.trim().toUpperCase()))].map((n) => docs.get(n)!) });
    }
    if (b.dryRun || !ready.length) return { created: [] as string[], willCreate: ready.map((t) => t.number), links: ready.reduce((n, t) => n + t.docIds.length, 0), exists, issues };
    await a.db.transaction().execute(async (trx) => {
      for (const t of ready) {
        const id = toBin(uuidv7());
        await trx.insertInto('eng_tags').values({ id, project_id: toBin(projectId), number: t.number, description: t.description, tag_class: t.tagClass, class_code: t.classCode, discipline: t.discipline, state: 'active', history: this.eng.hist(null, a.me, 'import', `row ${t.row}`), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
        for (const d of t.docIds) await trx.insertInto('eng_document_tags').values({ id: toBin(uuidv7()), project_id: toBin(projectId), document_id: d, tag_id: id, created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'engineering.tags.imported', objectModule: 'engineering', objectType: 'project', objectId: projectId, projectId, changes: { created: ready.length, exists: exists.length } });
    });
    return { created: ready.map((t) => t.number), willCreate: [] as string[], links: ready.reduce((n, t) => n + t.docIds.length, 0), exists, issues };
  }
  /* the register as rows for the sheet: every tag with the numbers of the documents that describe it */
  async exportRows(ctx: RequestContext, projectId: string) {
    const a = await this.eng.access(ctx, projectId);
    const tags = await a.db.selectFrom('eng_tags').selectAll().where('project_id', '=', toBin(projectId)).orderBy('number').limit(20000).execute();
    const links = await a.db.selectFrom('eng_document_tags as l').innerJoin('eng_documents as d', 'd.id', 'l.document_id').select(['l.tag_id', 'd.number']).where('l.project_id', '=', toBin(projectId)).where('d.status', '!=', 'cancelled').orderBy('d.number').execute();
    return { project: a.project.code, items: tags.map((t) => ({ number: t.number as string, description: t.description as string, tagClass: t.tag_class ?? null, classCode: t.class_code ?? null, discipline: t.discipline ?? null, state: t.state as string,
      documents: links.filter((l) => Buffer.compare(l.tag_id, t.id) === 0).map((l) => l.number as string) })) };
  }

  /* ---------------------------------------------------------------- documents and tags */
  async ofDocument(ctx: RequestContext, documentId: string) {
    const db = this.database.tenant(ctx);
    const d = await db.selectFrom('eng_documents').selectAll().where('id', '=', toBin(documentId)).executeTakeFirst();
    if (!d) throw notFound();
    const a = await this.eng.access(ctx, fromBin(d.project_id));
    const rows = await a.db.selectFrom('eng_document_tags as l').innerJoin('eng_tags as t', 't.id', 'l.tag_id').selectAll('t').where('l.document_id', '=', d.id).orderBy('t.number').execute();
    return { items: rows.map((t) => tagView(t, 0)), can: { manage: a.manage && d.status !== 'cancelled' } };
  }
  /* the tags a document describes, given whole: active tags of its own project */
  async setDocumentTags(ctx: RequestContext, documentId: string, tagIds: string[]): Promise<void> {
    const db = this.database.tenant(ctx);
    const d = await db.selectFrom('eng_documents').selectAll().where('id', '=', toBin(documentId)).executeTakeFirst();
    if (!d) throw notFound();
    const a = await this.eng.access(ctx, fromBin(d.project_id));
    if (!a.manage) throw denied('Managing the project\'s tags');
    if (d.status === 'cancelled') throw new ProblemException(409, 'invalid-state', 'A cancelled document describes nothing');
    const ids = [...new Set(tagIds)];
    const tags = ids.length ? await a.db.selectFrom('eng_tags').select(['id', 'state', 'project_id']).where('id', 'in', ids.map(toBin)).execute() : [];
    if (tags.length !== ids.length || tags.some((t) => Buffer.compare(t.project_id, d.project_id) !== 0 || t.state !== 'active')) throw invalid('Only active tags of this project', ['tag:link']);
    const was = (await a.db.selectFrom('eng_document_tags').select('tag_id').where('document_id', '=', d.id).execute()).map((x) => fromBin(x.tag_id));
    const add = ids.filter((x) => !was.includes(x)); const drop = was.filter((x) => !ids.includes(x));
    if (!add.length && !drop.length) return;
    await a.db.transaction().execute(async (trx) => {
      if (drop.length) await trx.deleteFrom('eng_document_tags').where('document_id', '=', d.id).where('tag_id', 'in', drop.map(toBin)).execute();
      for (const t of add) await trx.insertInto('eng_document_tags').values({ id: toBin(uuidv7()), project_id: d.project_id, document_id: d.id, tag_id: toBin(t), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'engineering.document.tags', objectModule: 'engineering', objectType: 'document', objectId: documentId, projectId: a.project.id, changes: { added: add.length, removed: drop.length } });
    });
  }

  /* ---------------------------------------------------------------- the structured handover */
  private async facts(db: Kysely<any>, projectId: string, withFiles: boolean) {
    const docs = await db.selectFrom('eng_documents').selectAll().where('project_id', '=', toBin(projectId)).execute();
    const tags = await db.selectFrom('eng_tags').selectAll().where('project_id', '=', toBin(projectId)).execute();
    const links = await db.selectFrom('eng_document_tags').select(['document_id', 'tag_id']).where('project_id', '=', toBin(projectId)).execute();
    const numOf = new Map(docs.map((d) => [fromBin(d.id), d.number as string])); const tagOf = new Map(tags.map((t) => [fromBin(t.id), t.number as string]));
    const hDocs: HDoc[] = docs.map((d) => ({ number: d.number, title: d.title, docType: d.doc_type, discipline: d.discipline, originator: d.originator, clientNumber: d.client_number ?? null, cancelled: d.status === 'cancelled' }));
    const hTags: HTag[] = tags.map((t) => ({ number: t.number, description: t.description, tagClass: t.tag_class ?? null, classCode: t.class_code ?? null, discipline: t.discipline ?? null, void: t.state === 'void' }));
    const hLinks: HLink[] = links.map((l) => ({ document: numOf.get(fromBin(l.document_id))!, tag: tagOf.get(fromBin(l.tag_id))! })).filter((l) => l.document && l.tag);
    const vals = await db.selectFrom('eng_tag_values').select(['tag_id', 'property_code', 'property_name', 'value', 'unit']).where('project_id', '=', toBin(projectId)).execute();
    const hValues: HValue[] = vals.map((v) => ({ tag: tagOf.get(fromBin(v.tag_id))!, property: v.property_code as string, name: v.property_name as string, value: v.value as string, unit: v.unit ?? null })).filter((v) => v.tag);
    const hRevs: HRev[] = [];
    if (withFiles) {
      const revs = await this.eng.revisionsOf(db, docs.map((d) => d.id));
      for (const r of revs.filter((x) => x.state === 'issued' || x.state === 'superseded')) {
        const fs = await this.documents.list(db, REV_OWNER(fromBin(r.id)), 'attachment');
        const dg = fs.length ? await this.documents.integrityOf(db, fs.map((f) => f.id)) : {};
        hRevs.push({ document: numOf.get(fromBin(r.document_id))!, code: r.code, state: r.state, purpose: r.purpose ?? null, issuedOn: day(r.issued_on), clientCode: r.client_code ?? null, files: fs.map((f) => ({ name: f.name, sha256: dg[f.id]?.sha256 ?? null })) });
      }
    }
    return { hDocs, hTags, hLinks, hRevs, hValues };
  }
  async data(ctx: RequestContext, projectId: string) {
    const a = await this.eng.access(ctx, projectId);
    const classes = await this.classes(a.db, projectId);
    const f = await this.facts(a.db, projectId, false);
    const live = f.hDocs.filter((d) => !d.cancelled);
    return { classes, types: [...new Set(live.map((d) => d.docType))].sort(), gaps: dataGaps({ docs: f.hDocs, tags: f.hTags, links: f.hLinks, classes, values: f.hValues }),
      counts: { documents: live.length, tags: f.hTags.filter((t) => !t.void).length, links: f.hLinks.length }, can: { manage: a.manage } };
  }
  async saveClasses(ctx: RequestContext, projectId: string, classes: Record<string, string>): Promise<void> {
    const a = await this.eng.access(ctx, projectId);
    if (!a.manage) throw denied('Managing the project\'s documents');
    const clean = Object.fromEntries(Object.entries(classes).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    const bad = classMapIssues(clean, DOC_TYPES);
    if (bad.length) throw invalid('A class code is not right', bad.map((x) => `class:${x}`));
    /* a project without its own settings yet gets them, with the defaults, so the classes have a place */
    if (!(await a.db.selectFrom('eng_project_settings').select('id').where('project_id', '=', toBin(projectId)).executeTakeFirst())) await this.eng.saveSettings(ctx, projectId, await this.eng.settings(a.db, projectId));
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('eng_project_settings').set({ doc_classes: JSON.stringify(clean), updated_by: toBin(a.me) }).where('project_id', '=', toBin(projectId)).execute();
      await this.audit.record(trx, ctx, { action: 'engineering.classes.saved', objectModule: 'engineering', objectType: 'project', objectId: projectId, projectId, changes: { types: Object.keys(clean).length } });
    });
  }
  async export(ctx: RequestContext, projectId: string): Promise<{ name: string; bytes: Buffer }> {
    const a = await this.eng.access(ctx, projectId);
    const classes = await this.classes(a.db, projectId);
    const f = await this.facts(a.db, projectId, true);
    const tables = handoverTables({ project: a.project.code, docs: f.hDocs, revs: f.hRevs, tags: f.hTags, links: f.hLinks, classes, values: f.hValues });
    const enc = new TextEncoder();
    const bytes = zipStored(tables.map((t) => ({ name: t.name, bytes: enc.encode(csv(t.header, t.rows)) })));
    await this.audit.record(a.db, ctx, { action: 'engineering.handover-data.exported', objectModule: 'engineering', objectType: 'project', objectId: projectId, projectId, changes: { documents: tables[1]!.rows.length, tags: tables[0]!.rows.length } });
    return { name: `${a.project.code}-handover-data.zip`, bytes };
  }

  /* ---------------------------------------------------------------- the reference library (E-2l) */
  /* whether the project's company reads a published reference dataset, and which */
  async reference(ctx: RequestContext, projectId: string) {
    await this.eng.access(ctx, projectId);
    const info = await this.library.refInfo(ctx, REF_KEY);
    const dx = await this.library.refInfo(ctx, DEXPI_KEY);
    return { available: !!info, key: REF_KEY, versionNo: info?.versionNo ?? null, edition: (info?.manifest.edition as string | undefined) ?? null, publisher: (info?.manifest.publisher as string | undefined) ?? null,
      /* E-2m */ dexpi: { available: !!dx, versionNo: dx?.versionNo ?? null, edition: (dx?.manifest.edition as string | undefined) ?? null } };
  }
  async referenceFind(ctx: RequestContext, projectId: string, tbl: 'tag-class' | 'document-type' | 'dexpi-class' | 'unit', q: string) {
    await this.eng.access(ctx, projectId);
    /* E-2p: units of measure from the CFIHOS library, each with its UNECE Rec 20 code (short) and its symbol */
    if (tbl === 'unit') {
      const u = await this.library.refFind(ctx, REF_KEY, 'unit', q, 30);
      return { items: (u?.items ?? []).map((x) => ({ code: x.code, short: x.short, name: x.name, parent: null, definition: x.data['unit of measure symbol'] ?? null })) };
    }
    if (tbl === 'dexpi-class') {
      const d = await this.library.refFind(ctx, DEXPI_KEY, 'class', q, 30);
      return { items: (d?.items ?? []).map((x) => ({ code: `${DEXPI_PREFIX}${x.code}`, short: x.data.package ?? null, name: x.name, parent: x.parent, definition: x.data.description ?? null })) };
    }
    const r = await this.library.refFind(ctx, REF_KEY, tbl, q, 30);
    return { items: (r?.items ?? []).map((x) => ({ code: x.code, short: x.short, name: x.name, parent: x.parent, definition: x.data['tag class definition'] ?? x.data['document type description'] ?? null })) };
  }
  /* A tag's class in the reference library: its definition, the properties the class carries, and the documents it
     requires, each said covered when a document describing this tag is of a type the project mapped to it (by code or
     short code) */
  async tagClass(ctx: RequestContext, id: string) {
    const { t, a } = await this.tagRow(ctx, id);
    if (!t.class_code) return { class: null, properties: [], documents: [] };
    /* E-2m: a DEXPI class: its definition and properties; DEXPI names no required documents */
    if (String(t.class_code).startsWith(DEXPI_PREFIX)) {
      const code = String(t.class_code).slice(DEXPI_PREFIX.length);
      const c = (await this.library.refGet(ctx, DEXPI_KEY, 'class', { codes: [code] }))?.items[0] ?? null;
      if (!c) return { class: null, properties: [], documents: [] };
      const ps = (await this.library.refGet(ctx, DEXPI_KEY, 'class-property', { parent: c.code }))?.items ?? [];
      return { source: 'dexpi', class: { code: t.class_code as string, name: c.name, parent: c.parent, definition: c.data.description ?? null }, properties: ps.map((p) => ({ code: p.code, name: p.name, unit: null, type: null })), documents: [] };
    }
    const cls = (await this.library.refGet(ctx, REF_KEY, 'tag-class', { codes: [t.class_code] }))?.items[0] ?? null;
    if (!cls) return { class: null, properties: [], documents: [] };
    const props = (await this.library.refGet(ctx, REF_KEY, 'tag-class-property', { parent: cls.code }))?.items ?? [];
    const req = (await this.library.refGet(ctx, REF_KEY, 'class-document', { parent: cls.code }))?.items ?? [];
    const types = (await this.library.refGet(ctx, REF_KEY, 'document-type', { codes: [...new Set(req.map((r) => r.data['document type CFIHOS unique code']).filter((x): x is string => !!x))] }))?.items ?? [];
    /* each property's data type (number, text…), for the values */
    const pcodes = [...new Set(props.map((p) => p.data['property CFIHOS unique code']).filter((x): x is string => !!x))];
    const types2 = new Map(((await this.library.refGet(ctx, REF_KEY, 'property', { codes: pcodes }))?.items ?? []).map((p) => [p.code, p.data['property data type'] ?? null]));
    const classes = await this.classes(a.db, fromBin(t.project_id));
    const docTypes = (await a.db.selectFrom('eng_document_tags as l').innerJoin('eng_documents as d', 'd.id', 'l.document_id').select(['d.doc_type', 'd.number']).where('l.tag_id', '=', t.id).where('d.status', '!=', 'cancelled').execute());
    const mapped = docTypes.map((d) => ({ number: d.number as string, code: (classes[d.doc_type as string] ?? '').trim().toLowerCase() })).filter((d) => d.code);
    return { source: 'cfihos',
      class: { code: cls.code, name: cls.name, parent: cls.parent, definition: cls.data['tag class definition'] ?? null },
      properties: props.map((p) => { const code = p.data['property CFIHOS unique code'] ?? p.code; return { code, name: p.name, unit: p.data['SI unit of measure name'] ?? null, type: types2.get(code) ?? null }; }),
      documents: req.map((r) => {
        const code = r.data['document type CFIHOS unique code'] ?? ''; const ty = types.find((x) => x.code === code);
        const keys = [code, ty?.short ?? ''].filter(Boolean).map((k) => k.toLowerCase());
        return { code, name: r.name, short: ty?.short ?? null, by: mapped.filter((m) => keys.includes(m.code)).map((m) => m.number) };
      }),
    };
  }

  /* ---------------------------------------------------------------- tag property values (E-2o) */
  /* the properties of a tag's class with the values written for them */
  async values(ctx: RequestContext, id: string) {
    const { t, a } = await this.tagRow(ctx, id);
    const cls = await this.tagClass(ctx, id);
    const rows = await a.db.selectFrom('eng_tag_values').selectAll().where('tag_id', '=', t.id).execute();
    const by = new Map(rows.map((r) => [r.property_code as string, r]));
    return { tag: { id, number: t.number as string, classCode: t.class_code ?? null, state: t.state as string }, class: cls.class,
      properties: cls.properties.map((p) => ({ ...p, value: (by.get(p.code)?.value as string | undefined) ?? '', unitWritten: (by.get(p.code)?.unit as string | null | undefined) ?? null })),
      can: { manage: a.manage && t.state === 'active' } };
  }
  /* The values given whole: only properties of the tag's class, each checked against its data type; an empty value
     removes the property's value. */
  async saveValues(ctx: RequestContext, id: string, values: { property: string; value: string; unit?: string | null }[]): Promise<{ saved: number }> {
    const { t, a } = await this.tagRow(ctx, id);
    if (!a.manage) throw denied('Managing the project\'s tags');
    if (t.state !== 'active') throw new ProblemException(409, 'invalid-state', 'A void tag is not changed', {}, [{ path: 'engineering', message: 'tag:void' }]);
    const cls = await this.tagClass(ctx, id);
    if (!cls.class) throw invalid('The tag has no class of the reference library', ['value:no-class']);
    const props = new Map(cls.properties.map((p) => [p.code, p]));
    const issues: string[] = []; const keep: { code: string; name: string; value: string; unit: string | null }[] = [];
    for (const v of values) {
      const p = props.get(v.property);
      if (!p) { issues.push(`value:${v.property}:property`); continue; }
      if (!v.value.trim()) continue;
      const unit = v.unit?.trim() || p.unit || null;
      const vi = valueIssues({ value: v.value, unit }, (p as { type?: string | null }).type ?? null);
      if (vi.length) { issues.push(...vi.map((x) => `value:${v.property}:${x}`)); continue; }
      keep.push({ code: p.code, name: p.name, value: v.value.trim(), unit });
    }
    if (issues.length) throw invalid('A value is not right', issues);
    await a.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('eng_tag_values').where('tag_id', '=', t.id).execute();
      for (const k of keep) await trx.insertInto('eng_tag_values').values({ id: toBin(uuidv7()), project_id: t.project_id, tag_id: t.id, property_code: k.code, property_name: k.name.slice(0, 300), value: k.value, unit: k.unit, created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'engineering.tag.values', objectModule: 'engineering', objectType: 'tag', objectId: id, projectId: a.project.id, changes: { number: t.number, values: keep.length } });
    });
    return { saved: keep.length };
  }
}
