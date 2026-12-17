/* The gateway of statutory e-documents (ADR-088, ADR-098; F-12 T-03/T-04). One record per document of a source, made
   once (a second call for the same source returns the first); the unique tax number is made with the record when the
   legal entity has its tax memory ID, from a gap-free serial, and never changes; the content is frozen with its
   fingerprint. The chain (correction, cancellation, return refer to their original) and the receipts follow the pure
   rules of @pax/domain ir-tax.ts. The only adapter is "manual export": a batch of ready records becomes a file the
   company uploads itself; the same batch read again is the same file. The direct adapters are not built to send and
   stay off until the owner decides (ADR-088). No rights here: the owning module checks them and calls inside its own
   transaction, with its tenant handle. Every event and receipt is kept. */
import { Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { applyReceipt, canonicalJson, edocCan, memoryIdValid, taxNumber, type EdocContent, type EdocState, type EdocSubject, type Receipt } from '@pax/domain';
import { ProblemException } from '../../../kernel/problem';
import { sha256 } from '../../../kernel/crypto';

type Row = Record<string, any>;
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => String(v).slice(0, 10);
export const fingerprintOf = (v: unknown) => sha256(canonicalJson(v)).toString('hex');

export interface EdocIssue { path: string; issue: string }
export interface EdocView {
  id: string; source: { module: string; type: string; key: string }; subject: EdocSubject; refId: string | null; refTaxNumber: string | null; type: number; pattern: string;
  taxNumber: string | null; state: EdocState; attempt: number; issueDate: string; content: EdocContent; issues: EdocIssue[]; fingerprint: string; batchId: string | null;
  reference: string | null; rejectReason: string | null; answeredAt: string | null; version: number;
}
export type ReceiptRow = { taxNumber?: string | null; documentId?: string | null; status: 'accepted' | 'rejected'; reference: string | null; reason: string | null };
export type ReceiptResult = { row: number; documentId: string | null; result: 'applied' | 'duplicate' | 'conflict' | 'unknown' | 'wrong-entity' };

@Injectable()
export class EdocService {
  private view(r: Row, refTax: string | null = null): EdocView {
    return {
      id: fromBin(r.id), source: { module: r.source_module, type: r.source_type, key: r.source_key }, subject: r.subject, refId: r.ref_document_id ? fromBin(r.ref_document_id) : null, refTaxNumber: refTax ?? json<EdocContent>(r.content, null as never)?.refTaxNumber ?? null,
      type: Number(r.doc_type), pattern: r.pattern, taxNumber: r.tax_number ?? null, state: r.state, attempt: Number(r.attempt), issueDate: day(r.issue_date), content: json<EdocContent>(r.content, null as never), issues: json<EdocIssue[]>(r.issues, []),
      fingerprint: r.fingerprint, batchId: r.batch_id ? fromBin(r.batch_id) : null, reference: r.reference ?? null, rejectReason: r.reject_reason ?? null, answeredAt: r.answered_at ? String(r.answered_at) : null, version: Number(r.version),
    };
  }
  private async event(trx: Kysely<any>, me: string, le: string, docId: Buffer, kind: string, detail: Record<string, unknown>) {
    await trx.insertInto('edoc_events').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), document_id: docId, kind, detail: JSON.stringify(detail), created_by: toBin(me), updated_by: toBin(me) }).execute();
  }

  /* ---------------------------------------------------------------- settings */
  async settings(db: Kysely<any>, le: string): Promise<{ memoryId: string | null; adapter: string; lastSerial: number; version: number }> {
    const s = await db.selectFrom('edoc_settings').selectAll().where('legal_entity_id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    return { memoryId: s?.memory_id ?? null, adapter: s?.adapter ?? 'manual-export', lastSerial: Number(s?.last_serial ?? 0), version: Number(s?.version ?? 0) };
  }
  /* the memory ID is set once records carry it; changing it later is refused (numbers already made keep their memory) */
  async setMemoryId(trx: Kysely<any>, me: string, le: string, country: string, memoryId: string | null): Promise<void> {
    const m = memoryId ? memoryId.trim().toUpperCase() : null;
    if (m && !memoryIdValid(m)) throw new ProblemException(400, 'validation', 'Six letters or digits', {}, [{ path: 'memoryId', message: 'memory-id' }]);
    const s = await trx.selectFrom('edoc_settings').selectAll().where('legal_entity_id', '=', toBin(le)).forUpdate().executeTakeFirst() as Row | undefined;
    if (s && s.memory_id && s.memory_id !== m) {
      const used = await trx.selectFrom('edoc_documents').select('id').where('legal_entity_id', '=', toBin(le)).where('tax_number', 'is not', null).executeTakeFirst();
      if (used) throw new ProblemException(409, 'memory-in-use', 'Tax numbers were made with this memory ID: it does not change');
    }
    if (s) await trx.updateTable('edoc_settings').set((eb) => ({ memory_id: m, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', s.id).execute();
    else await trx.insertInto('edoc_settings').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), country, memory_id: m, adapter: 'manual-export', last_serial: 0, created_by: toBin(me), updated_by: toBin(me) }).execute();
  }
  /* the next serial of the entity's tax numbers, gap-free (the settings row is locked) */
  private async nextSerial(trx: Kysely<any>, me: string, le: string, country: string): Promise<{ memoryId: string | null; serial: number | null }> {
    let s = await trx.selectFrom('edoc_settings').selectAll().where('legal_entity_id', '=', toBin(le)).forUpdate().executeTakeFirst() as Row | undefined;
    if (!s) { await this.setMemoryId(trx, me, le, country, null); s = await trx.selectFrom('edoc_settings').selectAll().where('legal_entity_id', '=', toBin(le)).forUpdate().executeTakeFirst() as Row; }
    if (!s.memory_id) return { memoryId: null, serial: null };
    const serial = Number(s.last_serial) + 1;
    await trx.updateTable('edoc_settings').set({ last_serial: serial }).where('id', '=', s.id).execute();
    return { memoryId: s.memory_id, serial };
  }

  /* ---------------------------------------------------------------- records */
  async create(trx: Kysely<any>, me: string, x: { le: string; country: string; source: { module: string; type: string; key: string }; subject: EdocSubject; refId: string | null; type: 1 | 2; pattern: string; issueDate: string; content: EdocContent; issues: EdocIssue[] }): Promise<EdocView> {
    const done = await trx.selectFrom('edoc_documents').selectAll().where('legal_entity_id', '=', toBin(x.le)).where('source_module', '=', x.source.module).where('source_type', '=', x.source.type).where('source_key', '=', x.source.key).executeTakeFirst();
    if (done) return this.view(done);
    const { memoryId, serial } = await this.nextSerial(trx, me, x.le, x.country);
    const tn = memoryId && serial ? taxNumber(memoryId, x.issueDate, serial) : null;
    const issues = tn ? x.issues : [...x.issues, { path: 'memoryId', issue: 'memory-id' }];
    const id = toBin(uuidv7());
    await trx.insertInto('edoc_documents').values({ id, legal_entity_id: toBin(x.le), country: x.country, source_module: x.source.module, source_type: x.source.type, source_key: x.source.key, subject: x.subject, ref_document_id: x.refId ? toBin(x.refId) : null,
      doc_type: x.type, pattern: x.pattern, tax_number: tn, serial, state: 'ready', attempt: 1, issue_date: x.issueDate, content: JSON.stringify(x.content), issues: JSON.stringify(issues), fingerprint: fingerprintOf(x.content), created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.event(trx, me, x.le, id, 'created', { subject: x.subject, taxNumber: tn, issues: issues.map((i) => i.issue) });
    return this.view((await trx.selectFrom('edoc_documents').selectAll().where('id', '=', id).executeTakeFirst())!);
  }
  /* a record no longer to be sent (its invoice credited in full before the system had it) */
  async withdraw(trx: Kysely<any>, me: string, docId: string, reason: string): Promise<void> {
    const d = await trx.selectFrom('edoc_documents').selectAll().where('id', '=', toBin(docId)).forUpdate().executeTakeFirst() as Row | undefined;
    if (!d) throw new ProblemException(404, 'not-found', 'Not found');
    if (d.state !== 'ready' && d.state !== 'rejected') throw new ProblemException(409, 'invalid-state', 'Only a record not in the tax system is withdrawn');
    await trx.updateTable('edoc_documents').set((eb) => ({ state: 'withdrawn', updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', d.id).execute();
    await this.event(trx, me, fromBin(d.legal_entity_id), d.id, 'withdrawn', { reason });
  }
  /* a refused record prepared again with the corrected data (same tax number, next attempt) */
  async prepareAgain(trx: Kysely<any>, me: string, docId: string, content: EdocContent, issues: EdocIssue[]): Promise<EdocView> {
    const d = await trx.selectFrom('edoc_documents').selectAll().where('id', '=', toBin(docId)).forUpdate().executeTakeFirst() as Row | undefined;
    if (!d) throw new ProblemException(404, 'not-found', 'Not found');
    if (!edocCan(d.state, 'prepare-again')) throw new ProblemException(409, 'invalid-state', 'Only a record the tax system refused is prepared again');
    const all = d.tax_number ? issues : [...issues, { path: 'memoryId', issue: 'memory-id' }];
    await trx.updateTable('edoc_documents').set((eb) => ({ state: 'ready', attempt: eb('attempt', '+', 1), content: JSON.stringify(content), issues: JSON.stringify(all), fingerprint: fingerprintOf(content), batch_id: null, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', d.id).execute();
    await this.event(trx, me, fromBin(d.legal_entity_id), d.id, 'prepared-again', { attempt: Number(d.attempt) + 1, issues: all.map((i) => i.issue) });
    return this.view((await trx.selectFrom('edoc_documents').selectAll().where('id', '=', d.id).executeTakeFirst())!);
  }
  /* the open issues of a ready record re-checked (the party or the memory ID corrected meanwhile): content refreshed */
  async refresh(trx: Kysely<any>, me: string, docId: string, content: EdocContent, issues: EdocIssue[]): Promise<EdocView> {
    const d = await trx.selectFrom('edoc_documents').selectAll().where('id', '=', toBin(docId)).forUpdate().executeTakeFirst() as Row | undefined;
    if (!d || d.state !== 'ready') throw new ProblemException(409, 'invalid-state', 'Only a ready record is checked again');
    let tn = d.tax_number as string | null; let serial = d.serial === null ? null : Number(d.serial);
    if (!tn) { const n = await this.nextSerial(trx, me, fromBin(d.legal_entity_id), d.country); if (n.memoryId && n.serial) { tn = taxNumber(n.memoryId, day(d.issue_date), n.serial); serial = n.serial; } }
    const all = tn ? issues : [...issues, { path: 'memoryId', issue: 'memory-id' }];
    await trx.updateTable('edoc_documents').set((eb) => ({ content: JSON.stringify(content), issues: JSON.stringify(all), fingerprint: fingerprintOf(content), tax_number: tn, serial, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', d.id).execute();
    return this.view((await trx.selectFrom('edoc_documents').selectAll().where('id', '=', d.id).executeTakeFirst())!);
  }

  async bySource(db: Kysely<any>, le: string, module: string, type: string, keys: readonly string[]): Promise<Map<string, EdocView>> {
    const out = new Map<string, EdocView>();
    if (!keys.length) return out;
    const rows = await db.selectFrom('edoc_documents').selectAll().where('legal_entity_id', '=', toBin(le)).where('source_module', '=', module).where('source_type', '=', type).where('source_key', 'in', [...keys]).execute();
    for (const r of rows) out.set(String(r.source_key), this.view(r));
    return out;
  }
  async list(db: Kysely<any>, le: string, q: { state?: EdocState; from?: string; to?: string } = {}): Promise<EdocView[]> {
    let s = db.selectFrom('edoc_documents').selectAll().where('legal_entity_id', '=', toBin(le));
    if (q.state) s = s.where('state', '=', q.state);
    if (q.from) s = s.where('issue_date', '>=', q.from);
    if (q.to) s = s.where('issue_date', '<=', q.to);
    const rows = await s.orderBy('issue_date', 'desc').orderBy('serial', 'desc').limit(2000).execute();
    const refs = new Map((await this.taxNumbersOf(db, rows.map((r) => r.ref_document_id).filter(Boolean))).entries());
    return rows.map((r) => this.view(r, r.ref_document_id ? refs.get(fromBin(r.ref_document_id)) ?? null : null));
  }
  private async taxNumbersOf(db: Kysely<any>, ids: Buffer[]): Promise<Map<string, string | null>> {
    if (!ids.length) return new Map();
    const rows = await db.selectFrom('edoc_documents').select(['id', 'tax_number']).where('id', 'in', ids).execute();
    return new Map(rows.map((r) => [fromBin(r.id), r.tax_number ?? null]));
  }
  async get(db: Kysely<any>, id: string): Promise<{ doc: EdocView; le: string; chain: EdocView[]; events: { kind: string; detail: unknown; at: string; by: string | null }[] }> {
    const r = await db.selectFrom('edoc_documents').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw new ProblemException(404, 'not-found', 'Not found');
    const root = r.ref_document_id ?? r.id;
    const chain = await db.selectFrom('edoc_documents').selectAll().where((eb) => eb.or([eb('id', '=', root), eb('ref_document_id', '=', root)])).orderBy('created_at').execute();
    const rootTax = chain.find((c) => fromBin(c.id) === fromBin(root))?.tax_number ?? null;
    const ev = await db.selectFrom('edoc_events').select(['kind', 'detail', 'created_at', 'created_by']).where('document_id', '=', r.id).orderBy('created_at').execute();
    return { doc: this.view(r, r.ref_document_id ? rootTax : null), le: fromBin(r.legal_entity_id), chain: chain.map((c) => this.view(c, c.ref_document_id ? rootTax : null)), events: ev.map((e) => ({ kind: e.kind, detail: json(e.detail, {}), at: String(e.created_at), by: e.created_by ? fromBin(e.created_by) : null })) };
  }

  /* ---------------------------------------------------------------- manual export and receipts */
  /* a batch of ready records without open issues: they become "sent" (waiting for the receipt); the file is the records
     as they are, in serial order, and its fingerprint is kept */
  async export(trx: Kysely<any>, me: string, le: string, ids: readonly string[], mapping: string): Promise<{ batchId: string; fingerprint: string; docs: EdocView[] }> {
    if (!ids.length) throw new ProblemException(400, 'validation', 'Choose records', {}, [{ path: 'ids', message: 'empty' }]);
    const rows = await trx.selectFrom('edoc_documents').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', 'in', ids.map(toBin)).forUpdate().execute();
    if (rows.length !== new Set(ids).size) throw new ProblemException(404, 'not-found', 'Not found');
    const bad = rows.filter((r) => !edocCan(r.state, 'export', json<EdocIssue[]>(r.issues, []).length > 0));
    if (bad.length) throw new ProblemException(409, 'not-exportable', 'Only ready records without open issues are exported', {}, bad.map((r) => ({ path: fromBin(r.id), message: r.state === 'ready' ? 'issues' : r.state })));
    rows.sort((a, b) => Number(a.serial ?? 0) - Number(b.serial ?? 0));
    const fingerprint = fingerprintOf(rows.map((r) => ({ taxNumber: r.tax_number, fingerprint: r.fingerprint })));
    const batchId = toBin(uuidv7());
    await trx.insertInto('edoc_batches').values({ id: batchId, legal_entity_id: toBin(le), adapter: 'manual-export', state: 'sent', documents: JSON.stringify(rows.map((r) => fromBin(r.id))), fingerprint, mapping, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await trx.updateTable('edoc_documents').set((eb) => ({ state: 'sent', batch_id: batchId, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', 'in', rows.map((r) => r.id)).execute();
    for (const r of rows) await this.event(trx, me, le, r.id, 'exported', { batch: fromBin(batchId), fingerprint });
    return { batchId: fromBin(batchId), fingerprint, docs: (await trx.selectFrom('edoc_documents').selectAll().where('id', 'in', rows.map((r) => r.id)).orderBy('serial').execute()).map((r) => this.view(r)) };
  }
  /* a batch read again: the same records, the same file, nothing new made */
  async batch(db: Kysely<any>, le: string, batchId: string): Promise<{ batchId: string; state: string; fingerprint: string; mapping: string; at: string; docs: EdocView[] }> {
    const b = await db.selectFrom('edoc_batches').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(batchId)).executeTakeFirst();
    if (!b) throw new ProblemException(404, 'not-found', 'Not found');
    const ids = json<string[]>(b.documents, []);
    const rows = ids.length ? await db.selectFrom('edoc_documents').selectAll().where('id', 'in', ids.map(toBin)).orderBy('serial').execute() : [];
    return { batchId, state: b.state, fingerprint: b.fingerprint, mapping: b.mapping, at: String(b.created_at), docs: rows.map((r) => this.view(r)) };
  }
  async batches(db: Kysely<any>, le: string) {
    const rows = await db.selectFrom('edoc_batches').select(['id', 'state', 'documents', 'fingerprint', 'created_at', 'created_by']).where('legal_entity_id', '=', toBin(le)).orderBy('created_at', 'desc').limit(50).execute();
    return rows.map((b) => ({ id: fromBin(b.id), state: b.state as string, count: json<string[]>(b.documents, []).length, fingerprint: b.fingerprint as string, at: String(b.created_at), by: b.created_by ? fromBin(b.created_by) : null }));
  }
  /* a batch taken back before any receipt (the file was not uploaded): its records are ready again */
  async cancelBatch(trx: Kysely<any>, me: string, le: string, batchId: string): Promise<void> {
    const b = await trx.selectFrom('edoc_batches').selectAll().where('legal_entity_id', '=', toBin(le)).where('id', '=', toBin(batchId)).forUpdate().executeTakeFirst();
    if (!b || b.state !== 'sent') throw new ProblemException(409, 'invalid-state', 'Only a batch sent is taken back');
    const ids = json<string[]>(b.documents, []).map(toBin);
    const rows = await trx.selectFrom('edoc_documents').select(['id', 'state', 'batch_id']).where('id', 'in', ids).forUpdate().execute();
    if (rows.some((r) => r.state !== 'sent' || !r.batch_id || fromBin(r.batch_id) !== batchId)) throw new ProblemException(409, 'answered', 'Some records of this batch have their receipt already');
    await trx.updateTable('edoc_batches').set((eb) => ({ state: 'cancelled', updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', b.id).execute();
    await trx.updateTable('edoc_documents').set((eb) => ({ state: 'ready', batch_id: null, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', 'in', ids).execute();
    for (const id of ids) await this.event(trx, me, le, id, 'export-cancelled', { batch: batchId });
  }
  /* the receipts of the tax system, by tax number (or record): applied, the same again (nothing changes), a conflict
     (an accepted record answered otherwise), unknown, or a tax number of another legal entity (refused) */
  async receipts(trx: Kysely<any>, me: string, le: string, rows: readonly ReceiptRow[]): Promise<ReceiptResult[]> {
    const out: ReceiptResult[] = [];
    for (const [i, r] of rows.entries()) {
      const tn = r.taxNumber ? r.taxNumber.trim().toUpperCase() : null;
      const d = r.documentId ? await trx.selectFrom('edoc_documents').selectAll().where('id', '=', toBin(r.documentId)).forUpdate().executeTakeFirst() as Row | undefined
        : tn ? await trx.selectFrom('edoc_documents').selectAll().where('tax_number', '=', tn).forUpdate().executeTakeFirst() as Row | undefined : undefined;
      if (!d) { out.push({ row: i, documentId: null, result: 'unknown' }); continue; }
      if (fromBin(d.legal_entity_id) !== le) { out.push({ row: i, documentId: null, result: 'wrong-entity' }); continue; }
      const rec: Receipt = { status: r.status, reference: r.reference?.trim() || null, reason: r.reason?.trim() || null };
      const a = applyReceipt({ state: d.state, reference: d.reference ?? null }, rec);
      if (a.change === 'applied') {
        await trx.updateTable('edoc_documents').set((eb) => ({ state: a.next, reference: rec.reference, reject_reason: rec.status === 'rejected' ? (rec.reason ?? '').slice(0, 500) : null, answered_at: now(), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', d.id).execute();
      }
      await this.event(trx, me, le, d.id, `receipt-${a.change}`, { status: rec.status, reference: rec.reference, reason: rec.reason });
      out.push({ row: i, documentId: fromBin(d.id), result: a.change });
    }
    return out;
  }
}
