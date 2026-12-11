/* Documents (API_STRATEGY 3-7; SECURITY_ARCHITECTURE 7-5). Upload: the type is read from the content against an allowlist
   (never the name or the browser's type), the size is checked against the plan (max_file_bytes; 25 MB when the plan says
   nothing), the bytes go under tenants/<tenant_id>/files/ with a UUID name, and the file is pending. Link: the module that
   owns a record links files to it in its own transaction; only the person who uploaded a pending file (within a day) can
   link it, or a file already linked to a record the module names as its source (a revision). Read: the owner module has
   checked the permission on its record; here only that the file is linked to that record. Cron removes files never
   linked or no longer linked, frees the storage they counted. Usage is counted on upload (storage_bytes). */
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { cleanFileName, detectFileType } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { storageKey, type FileStorage } from '../../../kernel/storage';
import { FILE_STORAGE } from '../../../kernel/tokens';
import { AuditService } from '../../audit/public-api';
import { AuthzService } from '../../company-core/public-api';
import { PlatformService } from '../../platform/public-api';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const DEFAULT_MAX = 25 * 1024 * 1024;
const HARD_MAX = 50 * 1024 * 1024;
const PENDING_MS = 24 * 3600_000;

export type LinkRole = 'attachment' | 'photo' | 'signed_copy' | 'output' | 'logo';
export interface Owner { module: string; type: string; id: string }
export interface FileInfo { id: string; name: string; mime: string; kind: string; size: number; uploadedAt: string | null; uploadedBy: string | null }

@Injectable()
export class DocumentsService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(AuthzService) private readonly authz: AuthzService,
  ) {}

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }

  async upload(ctx: RequestContext, rawName: string, bytes: Uint8Array): Promise<FileInfo & { warning: string | null }> {
    if (!ctx.tenantId || ctx.actor.kind !== 'user') throw new ProblemException(403, 'company-required', 'Choose a company first');
    const me = ctx.actor.userId;
    const snap = await this.platform.snapshot(ctx.tenantId);
    if (!snap || snap.accessMode === 'none' || snap.accessMode === 'read_only' || snap.accessMode === 'export_only') throw new ProblemException(403, 'subscription-inactive', 'Files cannot be added now');
    const planMax = Object.hasOwn(snap.limits, 'max_file_bytes') ? snap.limits.max_file_bytes : DEFAULT_MAX;
    const max = Math.min(planMax ?? HARD_MAX, HARD_MAX);
    if (!bytes.length) throw new ProblemException(400, 'validation', 'The file is empty', {}, [{ path: 'file', message: 'empty' }]);
    if (bytes.length > max) throw new ProblemException(413, 'file-too-large', `The file is larger than ${Math.round(max / 1048576)} MB`, {}, [{ path: 'file', message: String(max) }]);
    const type = detectFileType(bytes, rawName);
    if (!type) throw new ProblemException(415, 'file-type-not-allowed', 'This kind of file is not accepted (PDF, images, Office, drawings, ZIP, CSV or text)');
    const name = cleanFileName(rawName, type);
    const id = uuidv7();
    const now = new Date();
    const key = storageKey(ctx.tenantId, 'files', String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, '0'), id);
    const sha = createHash('sha256').update(bytes).digest('hex');
    await this.storage.put(key, bytes);
    try {
      await this.db(ctx).insertInto('doc_files').values({
        id: toBin(id), name, mime: type.mime, kind: type.kind, size_bytes: bytes.length, sha256: sha, storage_key: key, status: 'pending', uploaded_by: toBin(me), created_by: toBin(me), updated_by: toBin(me),
      }).execute();
    } catch (e) { await this.storage.delete(key).catch(() => undefined); throw e; }
    const used = await this.platform.addUsage(ctx.tenantId, 'storage_bytes', bytes.length);
    const quota = snap.limits.storage_bytes;
    /* storage is a soft limit: the upload goes through, the company is warned */
    const warning = typeof quota === 'number' && used > quota ? 'storage-over-plan' : null;
    return { id, name, mime: type.mime, kind: type.kind, size: bytes.length, uploadedAt: now.toISOString(), uploadedBy: me, warning };
  }

  /* Makes these files the ones linked to the record in this role: new ones are linked (pending files of the person, or
     files of the source record), the ones no longer named are unlinked. Runs in the owner module's transaction. */
  async sync(trx: Kysely<any>, ctx: RequestContext, owner: Owner, role: LinkRole, fileIds: string[], source?: Owner): Promise<void> {
    const me = ctx.actor.kind === 'user' ? ctx.actor.userId : null;
    const want = [...new Set(fileIds.map((x) => x.toLowerCase()))];
    const ownerWhere = <Q extends { where: (...a: any[]) => Q }>(q: Q, o: Owner): Q => q.where('owner_module', '=', o.module).where('owner_type', '=', o.type).where('owner_id', '=', toBin(o.id));
    const have = await ownerWhere(trx.selectFrom('doc_links').select(['file_id']).where('role', '=', role), owner).execute();
    const haveIds = new Set(have.map((h) => fromBin(h.file_id)));
    const add = want.filter((x) => !haveIds.has(x));
    if (add.length) {
      const files = await trx.selectFrom('doc_files').select(['id', 'status', 'uploaded_by', 'created_at']).where('id', 'in', add.map(toBin)).forUpdate().execute();
      const fromSource = source && add.length ? new Set((await ownerWhere(trx.selectFrom('doc_links').select('file_id').where('file_id', 'in', add.map(toBin)), source).execute()).map((x) => fromBin(x.file_id))) : new Set<string>();
      for (const id of add) {
        const f = files.find((x) => fromBin(x.id) === id);
        const fresh = f && f.status === 'pending' && me && f.uploaded_by && fromBin(f.uploaded_by) === me && Date.now() - Date.parse(`${String(f.created_at).replace(' ', 'T')}Z`) < PENDING_MS;
        if (!f || f.status === 'deleted' || (!fresh && !fromSource.has(id))) throw new ProblemException(400, 'validation', 'A file is not yours to attach or has expired; upload it again', {}, [{ path: 'files', message: id }]);
      }
      let sort = have.length;
      for (const id of add) {
        await trx.insertInto('doc_links').values({ id: toBin(uuidv7()), file_id: toBin(id), owner_module: owner.module, owner_type: owner.type, owner_id: toBin(owner.id), role, sort: sort++, created_by: me && toBin(me), updated_by: me && toBin(me) }).execute();
      }
      await trx.updateTable('doc_files').set({ status: 'active', updated_at: instant(new Date()) }).where('id', 'in', add.map(toBin)).where('status', '=', 'pending').execute();
    }
    const drop = [...haveIds].filter((x) => !want.includes(x));
    /* a file on legal hold stays linked until the hold is released */
    if (drop.length && (await trx.selectFrom('doc_files').select('id').where('id', 'in', drop.map(toBin)).where('legal_hold', '=', true).executeTakeFirst())) {
      throw new ProblemException(409, 'legal-hold', 'A file on legal hold cannot be removed; release the hold first');
    }
    if (drop.length) {
      await ownerWhere(trx.deleteFrom('doc_links').where('role', '=', role).where('file_id', 'in', drop.map(toBin)), owner).execute();
      /* a file linked nowhere any more is removed by Cron */
      for (const id of drop) {
        const still = await trx.selectFrom('doc_links').select('id').where('file_id', '=', toBin(id)).executeTakeFirst();
        if (!still) await trx.updateTable('doc_files').set({ status: 'deleted', removed_at: instant(new Date()) }).where('id', '=', toBin(id)).execute();
      }
    }
    if (add.length || drop.length) await this.audit.record(trx, ctx, { action: 'documents.links.changed', objectModule: owner.module, objectType: owner.type, objectId: owner.id, changes: { role, added: add, removed: drop } });
  }

  /* the bytes of a file the person has just uploaded and not yet linked (a module turns it into something else first,
     e.g. scanned pages into a PDF: COR-1); only the uploader, only while pending; checked against its SHA-256 */
  async readPending(ctx: RequestContext, fileId: string): Promise<{ name: string; mime: string; kind: string; bytes: Uint8Array }> {
    const me = ctx.actor.kind === 'user' ? ctx.actor.userId : null;
    const f = await this.db(ctx).selectFrom('doc_files').select(['name', 'mime', 'kind', 'storage_key', 'sha256', 'uploaded_by', 'created_at']).where('id', '=', toBin(fileId)).where('status', '=', 'pending').executeTakeFirst();
    const fresh = f && me && f.uploaded_by && fromBin(f.uploaded_by) === me && Date.now() - Date.parse(`${String(f.created_at).replace(' ', 'T')}Z`) < PENDING_MS;
    if (!f || !fresh) throw new ProblemException(400, 'validation', 'A file is not yours to use or has expired; upload it again', {}, [{ path: 'files', message: fileId }]);
    const bytes = await this.storage.get(f.storage_key);
    if (f.sha256 && createHash('sha256').update(bytes).digest('hex') !== f.sha256) throw new ProblemException(409, 'integrity-failed', 'This file no longer matches what was uploaded');
    return { name: f.name, mime: f.mime, kind: f.kind, bytes };
  }

  /* the files linked to a record, in their order (the owner module has checked it may be read) */
  async list(db: Kysely<any>, owner: Owner, role?: LinkRole): Promise<(FileInfo & { role: LinkRole })[]> {
    let q = db.selectFrom('doc_links as l').innerJoin('doc_files as f', 'f.id', 'l.file_id')
      .select(['f.id', 'f.name', 'f.mime', 'f.kind', 'f.size_bytes', 'f.created_at', 'f.uploaded_by', 'l.role', 'l.sort'])
      .where('l.owner_module', '=', owner.module).where('l.owner_type', '=', owner.type).where('l.owner_id', '=', toBin(owner.id)).where('f.status', '=', 'active');
    if (role) q = q.where('l.role', '=', role);
    const rows = await q.orderBy('l.sort').execute();
    return rows.map((r) => ({ id: fromBin(r.id), name: r.name, mime: r.mime, kind: r.kind, size: Number(r.size_bytes), uploadedAt: iso(r.created_at), uploadedBy: r.uploaded_by ? fromBin(r.uploaded_by) : null, role: r.role as LinkRole }));
  }

  /* the bytes of a file linked to the record (the owner module has checked the permission on its record) */
  /* the bytes are checked against the SHA-256 taken at upload: a file changed in storage is never served as if it were
     the original; evidence readings are logged (log), with the result of the check */
  async read(ctx: RequestContext, fileId: string, owner: Owner, o: { log?: boolean } = {}): Promise<{ name: string; mime: string; kind: string; bytes: Uint8Array }> {
    const db = this.db(ctx);
    const f = await db.selectFrom('doc_files as f').innerJoin('doc_links as l', 'l.file_id', 'f.id')
      .select(['f.name', 'f.mime', 'f.kind', 'f.storage_key', 'f.sha256']).where('f.id', '=', toBin(fileId)).where('f.status', '=', 'active')
      .where('l.owner_module', '=', owner.module).where('l.owner_type', '=', owner.type).where('l.owner_id', '=', toBin(owner.id)).executeTakeFirst();
    if (!f) throw new ProblemException(404, 'not-found', 'Not found');
    const bytes = await this.storage.get(f.storage_key);
    const ok = !f.sha256 || createHash('sha256').update(bytes).digest('hex') === f.sha256;
    if (o.log || !ok) {
      await db.insertInto('doc_access').values({ id: toBin(uuidv7()), file_id: toBin(fileId), owner_module: owner.module, owner_type: owner.type, owner_id: toBin(owner.id), user_id: ctx.actor.kind === 'user' ? toBin(ctx.actor.userId) : null, integrity: ok ? 'ok' : 'mismatch' }).execute();
    }
    if (!ok) {
      await this.audit.record(db, ctx, { action: 'documents.integrity.failed', objectModule: owner.module, objectType: owner.type, objectId: owner.id, changes: { fileId } });
      throw new ProblemException(409, 'integrity-failed', 'This file no longer matches what was uploaded; it is not served. Tell your administrator.');
    }
    return { name: f.name, mime: f.mime, kind: f.kind, bytes };
  }

  /* legal hold on files (the owner module has checked who may): kept even when no record links them any more */
  async setHold(trx: Kysely<any>, ctx: RequestContext, fileIds: string[], hold: boolean, reason: string): Promise<void> {
    if (!fileIds.length) return;
    const me = ctx.actor.kind === 'user' ? toBin(ctx.actor.userId) : null;
    await trx.updateTable('doc_files').set(hold ? { legal_hold: true, hold_reason: reason, hold_by: me, hold_at: instant(new Date()) } : { legal_hold: false, hold_reason: reason, hold_by: me, hold_at: instant(new Date()) }).where('id', 'in', fileIds.map(toBin)).execute();
    await this.audit.record(trx, ctx, { action: hold ? 'documents.hold.set' : 'documents.hold.released', objectModule: 'documents', objectType: 'file', changes: { files: fileIds, reason } });
  }
  /* the fingerprint and hold of files, for the evidence register */
  async integrityOf(db: Kysely<any>, fileIds: string[]): Promise<Record<string, { sha256: string | null; hold: boolean; holdReason: string | null; holdAt: string | null }>> {
    if (!fileIds.length) return {};
    const rows = await db.selectFrom('doc_files').select(['id', 'sha256', 'legal_hold', 'hold_reason', 'hold_at']).where('id', 'in', fileIds.map(toBin)).execute();
    return Object.fromEntries(rows.map((r) => [fromBin(r.id), { sha256: r.sha256 ?? null, hold: Boolean(r.legal_hold), holdReason: r.legal_hold ? r.hold_reason ?? null : null, holdAt: r.legal_hold ? iso(r.hold_at) : null }]));
  }
  /* who read which file, newest first */
  async accessOf(db: Kysely<any>, fileIds: string[]): Promise<{ fileId: string; userId: string; at: string | null; integrity: 'ok' | 'mismatch' }[]> {
    if (!fileIds.length) return [];
    const rows = await db.selectFrom('doc_access').select(['file_id', 'user_id', 'at', 'integrity']).where('file_id', 'in', fileIds.map(toBin)).orderBy('at', 'desc').limit(500).execute();
    return rows.map((r) => ({ fileId: fromBin(r.file_id), userId: r.user_id ? fromBin(r.user_id) : '', at: iso(r.at), integrity: r.integrity }));
  }

  /* the uploader sees his own pending file once (to show it in the form before it is saved) */
  async pendingOf(ctx: RequestContext, ids: string[]): Promise<FileInfo[]> {
    if (!ids.length || ctx.actor.kind !== 'user') return [];
    const rows = await this.db(ctx).selectFrom('doc_files').selectAll().where('id', 'in', ids.map(toBin)).where('status', '=', 'pending').where('uploaded_by', '=', toBin(ctx.actor.userId)).execute();
    return rows.map((r) => ({ id: fromBin(r.id), name: r.name, mime: r.mime, kind: r.kind, size: Number(r.size_bytes), uploadedAt: iso(r.created_at), uploadedBy: ctx.actor.kind === 'user' ? ctx.actor.userId : null }));
  }

  /* Cron: files never linked within a day, and files linked nowhere any more: bytes removed, usage freed.
     Cross-tenant read by status and time only (reviewed, architecture allow-list). */
  async clean(deadline: number): Promise<number> {
    const db = this.database.unscoped();
    const cutoff = instant(new Date(Date.now() - PENDING_MS));
    /* never a file on legal hold */
    const rows = await db.selectFrom('doc_files').select(['tenant_id', 'id', 'storage_key', 'size_bytes', 'status']).where('legal_hold', '=', false)
      .where((eb) => eb.or([eb.and([eb('status', '=', 'pending'), eb('created_at', '<', cutoff)]), eb('status', '=', 'deleted')])).limit(200).execute();
    let n = 0;
    for (const r of rows) {
      if (Date.now() >= deadline) break;
      const linked = await db.selectFrom('doc_links').select('id').where('tenant_id', '=', r.tenant_id).where('file_id', '=', r.id).executeTakeFirst();
      if (linked) { await db.updateTable('doc_files').set({ status: 'active', removed_at: null }).where('tenant_id', '=', r.tenant_id).where('id', '=', r.id).execute(); continue; }
      await this.storage.delete(r.storage_key).catch(() => undefined);
      await db.deleteFrom('doc_files').where('tenant_id', '=', r.tenant_id).where('id', '=', r.id).execute();
      await this.platform.release(fromBin(r.tenant_id), 'storage_bytes', Number(r.size_bytes));
      n++;
    }
    return n;
  }

  /* ---------- the company's logo (printed forms, letterheads): one picture per company ---------- */

  private logoOwner(ctx: RequestContext): Owner { if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first'); return { module: 'documents', type: 'company-logo', id: ctx.tenantId }; }

  /* who manages the company profile sets the logo: a PNG, JPEG or WEBP picture of at most 2 MB (no SVG: it can carry scripts) */
  async setLogo(ctx: RequestContext, fileId: string | null): Promise<void> {
    await this.authz.assert(ctx, 'company-core.profile.manage', { projectId: null, legalEntityId: null, orgUnitId: null });
    const owner = this.logoOwner(ctx);
    await this.db(ctx).transaction().execute(async (trx) => {
      if (fileId) {
        const f = await trx.selectFrom('doc_files').select(['mime', 'size_bytes']).where('id', '=', toBin(fileId)).executeTakeFirst();
        if (!f || !['image/png', 'image/jpeg', 'image/webp'].includes(f.mime) || Number(f.size_bytes) > 2 * 1048576) throw new ProblemException(400, 'validation', 'The logo is a PNG, JPEG or WEBP picture of at most 2 MB', {}, [{ path: 'fileId', message: 'logo' }]);
      }
      await this.sync(trx, ctx, owner, 'logo', fileId ? [fileId] : []);
    });
  }

  async logo(ctx: RequestContext): Promise<{ name: string; mime: string; bytes: Uint8Array } | null> {
    const owner = this.logoOwner(ctx);
    const [f] = await this.list(this.db(ctx), owner, 'logo');
    return f ? this.read(ctx, f.id, owner) : null;
  }
}
