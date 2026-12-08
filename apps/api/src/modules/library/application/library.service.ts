/* A company's library (ADR-054 T-4): what PAX offers for the company's modules, adopting a version, the company's
   templates and the newer PAX versions it decides on. Nothing changes by itself: a newer version is offered, and only
   the Library Manager takes it or declines it; a version taken becomes the engine's next version, so records already
   made keep the version they were made with. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { installPlan, libraryDiff, libraryRequiredRoles, shownValidity, updateState, validityIn, type SpecialistReview, type Validity } from '@pax/domain';
import { hasEntitlement, LIBRARY_CATEGORIES, libraryCategory, systemContext, type LibraryAdoptBody, type LibraryUpdateBody, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { ENTITLEMENT_SOURCE, type EntitlementSource } from '../../../kernel/tokens';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { GlobalLibraryService, type RecallNotice } from '../../platform/public-api';
import { QueueService } from '../../jobs/public-api';
import { NotificationService } from '../../notification/public-api';
import { LibraryTargets, type InFlightPage } from './targets';

type Row = Record<string, any>;
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : (typeof v === 'string' ? JSON.parse(v) : v) as T);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
/* AUD-001: a recalled PAX version a template's revision came from, and the records still in progress on it */
export interface RecallGroup { versionNo: number; reason: string | null; at: string | null; current: boolean; total: number; items: { label: string; link: string | null }[]; offset: number }
const RECALL_PREVIEW = 5;

@Injectable()
export class LibraryService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(GlobalLibraryService) private readonly global: GlobalLibraryService,
    @Inject(LibraryTargets) private readonly targets: LibraryTargets,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ENTITLEMENT_SOURCE) private readonly entitlements: EntitlementSource,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(QueueService) private readonly queue: QueueService,
  ) {
    this.global.onRecall((tenantId, n) => this.queueRecallNotice(tenantId, n));
  }

  private async entitled(ctx: RequestContext): Promise<Set<string>> {
    const snap = await this.entitlements.snapshot(ctx.tenantId!);
    return new Set(LIBRARY_CATEGORIES.map((c) => c.module).filter((m) => snap !== null && hasEntitlement(snap, m)));
  }
  private me(ctx: RequestContext): string { return ctx.actor.kind === 'user' ? ctx.actor.userId : 'system'; }
  private today(): string { return new Date().toISOString().slice(0, 10); }
  /* The validity shown to this company: its own country's specialist reviews first, an international one only where
     there is none, never another country's (AUD-LIB-009); then the review and validity dates */
  private shown(base: Validity, reviews: readonly SpecialistReview[], country: string | null, meta: { reviewDueOn?: string | null; validUntil?: string | null }) {
    const v = validityIn(base, reviews, country);
    return { validity: shownValidity(v.validity, v.review?.nextReviewOn ?? meta.reviewDueOn ?? null, meta.validUntil ?? null, this.today()), validityBy: v.by, validityJurisdiction: v.review?.jurisdiction ?? null };
  }

  /* ---------------------------------------------------------------- reference data (E-2l) */
  /* A published reference dataset, read by the modules of its category for a company that has them: nothing is
     adopted or copied, and the module checks its own access to the record it serves */
  private async refAllowed(ctx: RequestContext): Promise<boolean> { return (await this.entitled(ctx)).has(libraryCategory('reference-data')!.module); }
  async refInfo(ctx: RequestContext, key: string) { return (await this.refAllowed(ctx)) ? this.global.refInfo(key) : null; }
  async refFind(ctx: RequestContext, key: string, tbl: string, q: string, limit?: number) { return (await this.refAllowed(ctx)) ? this.global.refFind(key, tbl, q, limit) : null; }
  async refGet(ctx: RequestContext, key: string, tbl: string, by: { codes?: string[]; parent?: string }) { return (await this.refAllowed(ctx)) ? this.global.refGet(key, tbl, by) : null; }

  /* ---------------------------------------------------------------- what PAX offers this company */
  async catalog(ctx: RequestContext) {
    const db = this.database.tenant(ctx);
    const [entitled, items, versions, mine, canManage, reviews, country] = await Promise.all([
      this.entitled(ctx), this.global.publishedItems(), this.global.publishedVersions(), db.selectFrom('lib_items').selectAll().execute(),
      this.authz.check(ctx, 'library.template.manage', COMPANY).then((d) => d.allowed), this.global.reviewsOf(), this.global.countryOf(ctx.tenantId!),
    ]);
    const categories = LIBRARY_CATEGORIES.map((c) => ({ key: c.key, module: c.module, status: c.status, entitled: c.module === 'library' || entitled.has(c.module) }));
    const offered = items.filter((i) => i.status === 'active' && libraryCategory(i.category)?.status === 'available' && entitled.has(i.module)).map((i) => {
      const cur = versions.find((v) => v.key === i.key && v.versionNo === i.currentVersionNo)!;
      const adopted = mine.find((m) => m.origin === 'pax' && m.origin_key === i.key);
      return {
        key: i.key, category: i.category, module: i.module, title: i.title, summary: i.summary, tags: i.tags, industries: i.industries, countries: i.countries,
        versionNo: i.currentVersionNo!, changeNote: cur?.changeNote ?? null, ...(cur ? this.shown(cur.validity, reviews.get(`${i.key}@${i.currentVersionNo}`) ?? [], country, cur.meta) : { validity: 'draft' as const, validityBy: 'base' as const, validityJurisdiction: null }),
        references: cur?.meta.references ?? [], jurisdictions: cur?.meta.jurisdictions ?? [],
        adopted: adopted ? { versionNo: Number(adopted.origin_version_no), state: updateState(Math.max(Number(adopted.origin_version_no), Number(adopted.declined_version_no ?? 0)), i.currentVersionNo, Boolean(adopted.customized), false) } : null,
      };
    });
    return { categories, items: offered, can: { manage: canManage } };
  }

  /* One global version with its content, for the preview (the company's modules only) */
  async preview(ctx: RequestContext, key: string, versionNo?: number) {
    const r = await this.global.readForCompanies(key, versionNo);
    const entitled = await this.entitled(ctx);
    if (!entitled.has(r.item.module) || libraryCategory(r.item.category)?.status !== 'available') throw notFound();
    return { ...r, ...this.shown(r.version.validity, r.reviewsForValidity, await this.global.countryOf(ctx.tenantId!), r.version.meta) };
  }

  /* ---------------------------------------------------------------- adopting a PAX version */
  async adopt(ctx: RequestContext, key: string, b: LibraryAdoptBody): Promise<{ key: string; engineKey: string; created: boolean }> {
    await this.authz.assert(ctx, 'library.template.manage', COMPANY);
    const src = await this.global.readForCompanies(key, b.versionNo);
    if (src.version.state !== 'published') throw new ProblemException(409, 'not-current', 'Only the current published version is adopted');
    const cat = libraryCategory(src.item.category);
    const target = this.targets.get(src.item.category);
    if (!cat || cat.status !== 'available' || !target) throw new ProblemException(409, 'category-planned', 'This category cannot be adopted yet');
    const entitled = await this.entitled(ctx);
    if (!entitled.has(src.item.module)) throw notFound();
    const db = this.database.tenant(ctx);
    const existing = await db.selectFrom('lib_items').selectAll().where('origin', '=', 'pax').where('origin_key', '=', key).executeTakeFirst();
    /* adopting again what is already adopted creates nothing */
    if (existing) {
      if (Number(existing.origin_version_no) === b.versionNo) return { key: existing.item_key, engineKey: existing.engine_key, created: false };
      throw new ProblemException(409, 'adopted', 'This template is adopted already: take its newer version from the library');
    }
    /* dependencies: modules of the subscription and required templates in their range (T-9) */
    const mine = await db.selectFrom('lib_items').select(['origin_key', 'origin_version_no']).where('origin', '=', 'pax').execute();
    const plan = installPlan(src.version.meta.dependencies ?? { modules: [], items: [] }, {
      entitledModules: entitled, adopted: new Map(mine.map((m) => [m.origin_key as string, Number(m.origin_version_no)])), published: new Map(),
    });
    if (!plan.ok) throw new ProblemException(409, 'dependencies', 'Something this template needs is missing', {}, [
      ...plan.missingModules.map((m) => ({ path: 'modules', message: m })), ...plan.missingItems.map((m) => ({ path: 'items', message: `${m.key}@${m.minVersion}${m.maxVersion ? `-${m.maxVersion}` : '+'}` })),
    ]);
    const missingRoles = await this.missingRoles(ctx, src.version.payloadType, src.version.payload);
    if (missingRoles.length) throw new ProblemException(409, 'unbound-roles', 'This template needs roles your company does not have', {}, missingRoles.map((r) => ({ path: 'roles', message: r })));
    const me = this.me(ctx);
    return db.transaction().execute(async (trx) => {
      const made = await target.materialize(trx, ctx, me, { title: src.item.title, summary: src.item.summary, tags: src.item.tags, payload: src.version.payload, engineKey: null });
      const id = toBin(uuidv7()); const t = now();
      try {
        await trx.insertInto('lib_items').values({
          id, item_key: key, category: src.item.category, target_module: src.item.module, title: JSON.stringify(src.item.title), scope_type: 'company', scope_id: null, origin: 'pax', origin_key: key,
          origin_version_no: b.versionNo, declined_version_no: null, customized: false, engine_key: made.engineKey, status: 'active', current_version_no: 1, created_by: toBin(me), updated_by: toBin(me),
        }).execute();
      } catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'adopted', 'This template is adopted already'); throw e; }
      await trx.insertInto('lib_versions').values({ id: toBin(uuidv7()), item_id: id, version_no: 1, origin_version_no: b.versionNo, payload_type: src.version.payloadType, payload: JSON.stringify(src.version.payload), payload_hash: src.version.hash, engine_ref: JSON.stringify(made.ref), note: b.reason ?? null, created_by: toBin(me), created_at: t }).execute();
      await this.audit.record(trx, ctx, { action: 'library.adopted', objectModule: 'library', objectType: 'item', objectId: fromBin(id), changes: { key, version: b.versionNo, engine: made.ref } });
      return { key, engineKey: made.engineKey, created: true };
    });
  }

  /* the library's current form contents, for the forms catalogue (key form.<template> → payload) */
  async currentForms(): Promise<Map<string, unknown>> {
    return new Map([...(await this.global.currentContents('form'))].map(([k, v]) => [k, v.payload]));
  }

  /* ---------------------------------------------------------------- an engine's first use of a PAX template (C-2) */
  /* A member who fills in a ready-made form for the first time uses PAX's current published version: it is adopted as
     the Library Manager would adopt it (same records, same audit trail, "first use"), so the company's version is
     known from the start and a later PAX version is offered, never applied by itself. Nothing is adopted when the
     library has no such item (the engine then keeps its own built-in content). */
  async adoptOnFirstUse(trx: Kysely<any>, ctx: RequestContext, key: string): Promise<{ engineKey: string; versionNo: number } | null> {
    const existing = await trx.selectFrom('lib_items').select(['engine_key', 'origin_version_no']).where('origin', '=', 'pax').where('origin_key', '=', key).executeTakeFirst();
    if (existing) return { engineKey: existing.engine_key as string, versionNo: Number(existing.origin_version_no) };
    let src: Awaited<ReturnType<GlobalLibraryService['readForCompanies']>>;
    try { src = await this.global.readForCompanies(key); } catch (e) { if ((e as { slug?: string }).slug === 'not-found') return null; throw e; }
    const target = this.targets.get(src.item.category);
    if (!target || libraryCategory(src.item.category)?.status !== 'available') return null;
    const me = this.me(ctx);
    const made = await target.materialize(trx, ctx, me, { title: src.item.title, summary: src.item.summary, tags: src.item.tags, payload: src.version.payload, engineKey: null });
    await this.record(trx, ctx, key, src, made, me, 'first-use');
    return { engineKey: made.engineKey, versionNo: src.version.versionNo };
  }

  /* An engine record made before the library existed is linked to a PAX version only on evidence: the engine shows its
     content is that version's content, unchanged. Otherwise nothing is linked (its origin stays unknown). */
  async linkOnEvidence(trx: Kysely<any>, ctx: RequestContext, key: string, versionNo: number, engineKey: string, sameContent: (payload: unknown) => boolean): Promise<'linked' | 'different' | 'absent'> {
    if (await trx.selectFrom('lib_items').select('id').where('origin', '=', 'pax').where('origin_key', '=', key).executeTakeFirst()) return 'linked';
    let src: Awaited<ReturnType<GlobalLibraryService['readForCompanies']>>;
    try { src = await this.global.readForCompanies(key, versionNo); } catch (e) { if ((e as { slug?: string }).slug === 'not-found') return 'absent'; throw e; }
    if (!sameContent(src.version.payload)) return 'different';
    await this.record(trx, ctx, key, src, { engineKey, ref: { linkedOnEvidence: true } }, this.me(ctx), 'linked-on-evidence');
    return 'linked';
  }

  private async record(trx: Kysely<any>, ctx: RequestContext, key: string, src: Awaited<ReturnType<GlobalLibraryService['readForCompanies']>>, made: { engineKey: string; ref: Record<string, unknown> }, me: string, how: 'first-use' | 'linked-on-evidence') {
    const id = toBin(uuidv7()); const t = now();
    const who = me === 'system' ? null : toBin(me);
    try {
      await trx.insertInto('lib_items').values({
        id, item_key: key, category: src.item.category, target_module: src.item.module, title: JSON.stringify(src.item.title), scope_type: 'company', scope_id: null, origin: 'pax', origin_key: key,
        origin_version_no: src.version.versionNo, declined_version_no: null, customized: false, engine_key: made.engineKey, status: 'active', current_version_no: 1, created_by: who, updated_by: who,
      }).execute();
    } catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') return; throw e; }
    await trx.insertInto('lib_versions').values({ id: toBin(uuidv7()), item_id: id, version_no: 1, origin_version_no: src.version.versionNo, payload_type: src.version.payloadType, payload: JSON.stringify(src.version.payload), payload_hash: src.version.hash, engine_ref: JSON.stringify(made.ref), note: how, created_by: who, created_at: t }).execute();
    await this.audit.record(trx, ctx, { action: how === 'first-use' ? 'library.adopted-on-first-use' : 'library.linked-on-evidence', objectModule: 'library', objectType: 'item', objectId: fromBin(id), changes: { key, version: src.version.versionNo, engine: made.ref } });
  }

  /* ---------------------------------------------------------------- C-3b: before taking a newer version */
  /* The roles a version needs that the company does not have (an active role of that key), read through company-core */
  private async missingRoles(ctx: RequestContext, payloadType: string, payload: unknown): Promise<string[]> {
    const needed = libraryRequiredRoles(payloadType, payload);
    if (!needed.length) return [];
    const have = new Set((await this.company.listRoles(ctx)).map((r) => r.key as string));
    return needed.filter((r) => !have.has(r));
  }

  /* What taking a newer PAX version would change in the company's template (added, removed, changed parts) and the
     roles it needs that the company lacks: the Library Manager sees it before deciding. Writes nothing. */
  async updatePreview(ctx: RequestContext, key: string, versionNo: number) {
    const db = this.database.tenant(ctx);
    const item = await db.selectFrom('lib_items').selectAll().where('item_key', '=', key).executeTakeFirst();
    if (!item || item.origin !== 'pax') throw notFound();
    const mine = await db.selectFrom('lib_versions').select(['payload', 'payload_type', 'version_no']).where('item_id', '=', item.id).orderBy('version_no', 'desc').executeTakeFirstOrThrow();
    const src = await this.global.readForCompanies(item.origin_key, versionNo);
    const missing = await this.missingRoles(ctx, src.version.payloadType, src.version.payload);
    return {
      key, from: Number(item.origin_version_no), to: versionNo, customized: Boolean(item.customized),
      diff: libraryDiff(src.version.payloadType, json(mine.payload, null), src.version.payload),
      missingRoles: missing, can: { take: missing.length === 0 && versionNo > Number(item.origin_version_no) },
    };
  }

  /* ---------------------------------------------------------------- a newer PAX version: taken or declined */
  async decide(ctx: RequestContext, key: string, b: LibraryUpdateBody): Promise<{ versionNo: number }> {
    await this.authz.assert(ctx, 'library.template.manage', COMPANY);
    const db = this.database.tenant(ctx);
    const item = await db.selectFrom('lib_items').selectAll().where('item_key', '=', key).executeTakeFirst();
    if (!item || item.origin !== 'pax') throw notFound();
    const src = await this.global.readForCompanies(item.origin_key, b.versionNo);
    if (src.version.state !== 'published') throw new ProblemException(409, 'not-current', 'Only the current published version is taken');
    if (b.versionNo <= Number(item.origin_version_no)) throw new ProblemException(409, 'invalid-state', 'This version is not newer than the adopted one');
    const me = this.me(ctx);
    if (b.decision === 'keep-mine') {
      await db.updateTable('lib_items').set({ declined_version_no: b.versionNo, updated_by: toBin(me), updated_at: now() }).where('id', '=', item.id).execute();
      await this.audit.record(db, ctx, { action: 'library.update-declined', objectModule: 'library', objectType: 'item', objectId: fromBin(item.id), changes: { key, version: b.versionNo } });
      return { versionNo: Number(item.current_version_no) };
    }
    const target = this.targets.get(item.category);
    if (!target) throw new ProblemException(409, 'category-planned', 'This category cannot be adopted yet');
    /* C-3b: a version that needs a role the company does not have is not taken; nothing is written */
    const missing = await this.missingRoles(ctx, src.version.payloadType, src.version.payload);
    if (missing.length) throw new ProblemException(409, 'unbound-roles', 'This version needs roles your company does not have', {}, missing.map((r) => ({ path: 'roles', message: r })));
    return db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('lib_items').selectAll().where('id', '=', item.id).forUpdate().executeTakeFirstOrThrow();
      /* the engine makes its next version of the same record: what was filled before keeps its own version */
      const made = await target.materialize(trx, ctx, me, { title: src.item.title, summary: src.item.summary, tags: src.item.tags, payload: src.version.payload, engineKey: cur.engine_key ?? null });
      const versionNo = Number(cur.current_version_no) + 1;
      await trx.insertInto('lib_versions').values({ id: toBin(uuidv7()), item_id: cur.id, version_no: versionNo, origin_version_no: b.versionNo, payload_type: src.version.payloadType, payload: JSON.stringify(src.version.payload), payload_hash: src.version.hash, engine_ref: JSON.stringify(made.ref), note: null, created_by: toBin(me), created_at: now() }).execute();
      await trx.updateTable('lib_items').set({ current_version_no: versionNo, origin_version_no: b.versionNo, declined_version_no: null, customized: false, engine_key: made.engineKey, updated_by: toBin(me), updated_at: now() }).where('id', '=', cur.id).execute();
      await this.audit.record(trx, ctx, { action: 'library.update-taken', objectModule: 'library', objectType: 'item', objectId: fromBin(cur.id), changes: { key, from: Number(cur.origin_version_no), to: b.versionNo, customizedReplaced: Boolean(cur.customized) } });
      return { versionNo };
    });
  }

  /* ---------------------------------------------------------------- the company's templates */
  async mine(ctx: RequestContext) {
    const db = this.database.tenant(ctx);
    const [rows, items, recalled] = await Promise.all([db.selectFrom('lib_items').selectAll().orderBy('category').orderBy('item_key').execute(), this.global.publishedItems(), this.global.recalledVersions()]);
    /* AUD-LIB-004, AUD-001: for each template, every recalled PAX version the company took a revision from, with its
       reason and the engine's records still in progress on it (a run keeps its version, so a later update does not end
       them), counted and named by the engine's own read policy; the first few here, all of them through recallReview() */
    const reviews = new Map<string, RecallGroup[]>();
    for (const r of rows.filter((x: Row) => x.origin === 'pax' && recalled.some((y) => y.key === x.origin_key))) {
      const groups = await this.recallGroups(db, ctx, r, recalled, { offset: 0, limit: RECALL_PREVIEW });
      if (groups.length) reviews.set(r.item_key as string, groups);
    }
    return {
      items: rows.map((r: Row) => {
        const g = r.origin === 'pax' ? items.find((i) => i.key === r.origin_key) : undefined;
        const seen = Math.max(Number(r.origin_version_no ?? 0), Number(r.declined_version_no ?? 0));
        return {
          key: r.item_key as string, category: r.category as string, module: r.target_module as string, title: json(r.title, { fa: '', en: '', fr: '' }), origin: r.origin as 'pax' | 'company',
          originVersionNo: r.origin_version_no === null ? null : Number(r.origin_version_no), versionNo: Number(r.current_version_no), customized: Boolean(r.customized), engineKey: r.engine_key ?? null,
          update: r.origin === 'pax' ? { state: updateState(seen, g?.currentVersionNo ?? null, Boolean(r.customized), g?.status === 'retired'), latest: g?.currentVersionNo ?? null } : null,
          /* AUD-LIB-004: the PAX version this template came from was recalled: review what was made with it */
          recall: r.origin === 'pax' ? (recalled.find((x) => x.key === r.origin_key && x.versionNo === Number(r.origin_version_no)) ?? null) : null,
          recalls: reviews.get(r.item_key as string) ?? [],
        };
      }),
    };
  }

  /* AUD-001: one template's review after recalls, grouped by recalled PAX version; for a version, one page of its
     records in progress (all of them, page by page) */
  async recallReview(ctx: RequestContext, key: string, q: { version?: number; offset?: number; limit?: number }) {
    const db = this.database.tenant(ctx);
    const r = await db.selectFrom('lib_items').selectAll().where('item_key', '=', key).executeTakeFirst();
    if (!r) throw notFound();
    const recalled = (await this.global.recalledVersions()).filter((x) => q.version === undefined || x.versionNo === q.version);
    return { key, groups: await this.recallGroups(db, ctx, r, recalled, { offset: Math.max(0, q.offset ?? 0), limit: Math.min(100, Math.max(1, q.limit ?? 50)) }) };
  }

  private async recallGroups(db: Kysely<any>, ctx: RequestContext, r: Row, recalled: { key: string; versionNo: number; reason: string | null; at: string | null }[], page: InFlightPage): Promise<RecallGroup[]> {
    if (r.origin !== 'pax') return [];
    const target = this.targets.get(r.category as string);
    const own = await db.selectFrom('lib_versions').select(['version_no', 'origin_version_no', 'engine_ref']).where('item_id', '=', r.id).orderBy('version_no').execute();
    const groups: RecallGroup[] = [];
    for (const rc of recalled.filter((x) => x.key === r.origin_key).sort((a, b) => a.versionNo - b.versionNo)) {
      /* the company's revisions taken from this recalled version, each with its engine versions up to the next revision
         taken from PAX; their records are listed one range after the other, and a page may span ranges */
      const ranges = own.flatMap((v, k) => Number(v.origin_version_no) !== rc.versionNo ? [] : [{ ref: json<Record<string, unknown>>(v.engine_ref, {}), before: ((n) => (n && typeof n.version === 'number' ? n.version : null))(own[k + 1] ? json<Record<string, unknown>>(own[k + 1]!.engine_ref, {}) : null) }]);
      if (!ranges.length) continue;
      let total = 0; const items: { label: string; link: string | null }[] = [];
      let skip = page.offset;
      for (const g of ranges) {
        if (!target?.inFlight) break;
        const want = page.limit - items.length;
        const f = await target.inFlight(db, ctx, g.ref, g.before, { offset: skip, limit: Math.max(0, want) });
        total += f.total; items.push(...f.items);
        skip = Math.max(0, skip - f.total);
      }
      groups.push({ versionNo: rc.versionNo, reason: rc.reason, at: rc.at, current: Number(r.origin_version_no) === rc.versionNo, total, items, offset: page.offset });
    }
    return groups;
  }

  /* AUD-LIB-004: after PAX recalls a version, a company that adopted it gets a queued notice job (retried if it fails;
     one per company and version). Returns false for a company that never adopted that version. */
  async queueRecallNotice(tenantId: string, n: RecallNotice): Promise<boolean> {
    const ctx: RequestContext = systemContext('library-recall', 'library', tenantId);
    const db = this.database.tenant(ctx);
    const hit = await db.selectFrom('lib_items as i').innerJoin('lib_versions as v', 'v.item_id', 'i.id').select('i.id').where('i.origin', '=', 'pax').where('i.origin_key', '=', n.key).where('v.origin_version_no', '=', n.versionNo).executeTakeFirst();
    if (!hit) return false;
    await this.queue.enqueue(db, 'library.recall-notify', n, { dedupKey: `lib-recall:${n.key}:${n.versionNo}` });
    return true;
  }

  /* The queued job: the company's Library Managers and administrators get a notice with the reason, and the company's
     audit trail records it. Nothing the company made is changed: a person reviews it. */
  async notifyRecall(ctx: RequestContext, n: RecallNotice): Promise<{ people: number }> {
    const db = this.database.tenant(ctx);
    const hit = await db.selectFrom('lib_items as i').innerJoin('lib_versions as v', 'v.item_id', 'i.id').select(['i.id']).where('i.origin', '=', 'pax').where('i.origin_key', '=', n.key).where('v.origin_version_no', '=', n.versionNo).executeTakeFirst();
    if (!hit) return { people: 0 };
    const to = new Set([...(await this.company.holdersOf(db, 'library-manager', COMPANY)), ...(await this.company.holdersOf(db, 'company-admin', COMPANY))]);
    let people = 0;
    await db.transaction().execute(async (trx) => {
      for (const u of to) if (await this.notifications.notify(trx, { recipientUserId: u, kind: 'library.recalled', title: `PAX recalled ${n.key} v${n.versionNo}`, body: n.reason.slice(0, 500), link: '/library?view=mine' })) people++;
      await this.audit.record(trx, ctx, { action: 'library.recall-notified', objectModule: 'library', objectType: 'item', objectId: fromBin(hit.id), changes: { key: n.key, version: n.versionNo, reason: n.reason.slice(0, 500), told: to.size } });
    });
    return { people };
  }

  /* The engine tells the library its record of an adopted template was edited by the company: it is now customised,
     and a newer PAX version will say so (T-4) */
  async noteEngineEdit(trx: Kysely<any>, module: string, engineKey: string): Promise<void> {
    await trx.updateTable('lib_items').set({ customized: true, updated_at: now() }).where('target_module', '=', module).where('engine_key', '=', engineKey).where('origin', '=', 'pax').execute();
  }
}
