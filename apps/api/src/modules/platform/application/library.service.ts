/* The global PAX library (ADR-054; docs/strategy/PAX_LIBRARY_ARCHITECTURE.md T-7): content PAX publishes for every
   company, kept in the control plane (plat_lib_*) and governed from the owner console, independent of software
   releases. Rules:
   - content is data only: a version's payload passes its strict contract (LIBRARY_PAYLOADS), a size ceiling, and the
     rules of the engine that will run it (LIBRARY_CONTENT_CHECKS), before it is submitted and again when published;
   - written by one person, reviewed by someone else, published by a third (an owner): checkLibraryStep;
   - a published version is never changed: there is no path that updates its payload, and its SHA-256 is checked
     whenever it is read for a company;
   - publishing is not a specialist's confirmation: validity is kept apart and changes only with a recorded review.
   Companies read only published versions, through readForCompanies (the library module). */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { canonicalJson, checkLibraryStep, LIBRARY_CONTENT_CHECKS, libraryTarget, refSearch, type RefTable, type GovernanceState, type LibraryStep, type SpecialistReview, type StaffRank, type Validity } from '@pax/domain';
import { LIBRARY_PAYLOAD_MAX_BYTES, LIBRARY_PAYLOADS, libraryCategory, libraryMeta, type LibraryDraftBody, type LibraryGlobalItemBody, type LibraryMeta, type LibrarySpecialistReviewBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { sha256 } from '../../../kernel/crypto';
import { ProblemException } from '../../../kernel/problem';

type Row = Record<string, any>;
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : (typeof v === 'string' ? JSON.parse(v) : v) as T);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const bad = (title: string, errors?: { path: string; message: string }[]) => new ProblemException(400, 'validation', title, {}, errors);
const conflict = (slug: string, title: string) => new ProblemException(409, slug, title);
const GOVERNANCE_TITLES: Record<string, [number, string]> = {
  'not-allowed': [403, 'Your console role does not allow this step'],
  'own-work': [403, 'Someone other than the author (and, to publish, other than the reviewer) takes this step'],
  state: [409, 'Not possible in the version\'s current state'],
  'invalid-content': [400, 'The content does not pass its contract or its engine\'s rules'],
};

export interface RecallNotice { key: string; versionNo: number; reason: string }
/* true when the company had adopted the recalled version and its notice is queued */
export type RecallListener = (tenantId: string, n: RecallNotice) => Promise<boolean>;

export interface SeedItem extends LibraryGlobalItemBody { payloadType: string; payload: unknown; meta: LibraryMeta; validity: Validity; changeNote: { fa: string; en: string; fr: string } }

@Injectable()
export class GlobalLibraryService {
  constructor(@Inject(Database) private readonly database: Database) {}
  private get db(): Kysely<any> { return this.database.platform(); }

  /* ---------------------------------------------------------------- content checks and hash */
  checkContent(category: string, payloadType: string, payload: unknown): { payload: unknown; issues: { path: string; message: string }[] } {
    const cat = libraryCategory(category);
    if (!cat || cat.status !== 'available' || cat.payload !== payloadType) return { payload, issues: [{ path: 'payloadType', message: 'category-not-available' }] };
    const schema = LIBRARY_PAYLOADS[payloadType as keyof typeof LIBRARY_PAYLOADS];
    if (!schema) return { payload, issues: [{ path: 'payloadType', message: 'unknown-contract' }] };
    if (Buffer.byteLength(JSON.stringify(payload ?? null), 'utf8') > LIBRARY_PAYLOAD_MAX_BYTES) return { payload, issues: [{ path: 'payload', message: 'too-large' }] };
    const parsed = schema.safeParse(payload);
    if (!parsed.success) return { payload, issues: parsed.error.issues.map((i) => ({ path: i.path.length ? `payload.${i.path.join('.')}` : 'payload', message: i.message })) };
    const engine = (LIBRARY_CONTENT_CHECKS[payloadType] ?? (() => []))(parsed.data);
    return { payload: parsed.data, issues: engine.map((i) => ({ path: `payload.${i.path}`, message: i.code })) };
  }
  hashOf(payload: unknown): string { return sha256(canonicalJson(payload)).toString('hex'); }

  /* ---------------------------------------------------------------- console: reading */
  async list() {
    const items = await this.db.selectFrom('plat_lib_items').selectAll().orderBy('category').orderBy('item_key').execute();
    const versions = await this.db.selectFrom('plat_lib_versions').select(['item_id', 'version_no', 'state', 'validity']).execute();
    return items.map((i) => {
      const vs = versions.filter((v) => Buffer.from(v.item_id).equals(i.id)).sort((a, b) => b.version_no - a.version_no);
      return { ...this.itemView(i), latest: vs[0] ? { versionNo: vs[0].version_no, state: vs[0].state, validity: vs[0].validity } : null };
    });
  }
  async item(key: string) {
    const i = await this.db.selectFrom('plat_lib_items').selectAll().where('item_key', '=', key).executeTakeFirst();
    if (!i) throw notFound();
    const vs = await this.db.selectFrom('plat_lib_versions').selectAll().where('item_id', '=', i.id).orderBy('version_no', 'desc').execute();
    const rv = vs.length ? await this.db.selectFrom('plat_lib_reviews').selectAll().where('version_id', 'in', vs.map((v) => v.id)).orderBy('recorded_at').execute() : [];
    return { ...this.itemView(i), versions: vs.map((v) => ({ ...this.versionView(v), payload: json(v.payload, null), reviews: rv.filter((r) => Buffer.from(r.version_id).equals(v.id)).map((r) => this.reviewView(r)) })) };
  }

  /* ---------------------------------------------------------------- console: writing (PAX staff) */
  async createItem(b: LibraryGlobalItemBody, staffId: string) {
    const cat = libraryCategory(b.category);
    if (!cat) throw bad('Unknown category');
    if (await this.db.selectFrom('plat_lib_items').select('id').where('item_key', '=', b.key).executeTakeFirst()) throw conflict('duplicate-key', 'An item with this key exists');
    const id = uuidv7(); const t = now();
    await this.db.insertInto('plat_lib_items').values({
      id: toBin(id), item_key: b.key, category: b.category, target_module: cat.module, title: JSON.stringify(b.title), summary: b.summary ? JSON.stringify(b.summary) : null,
      tags: JSON.stringify(b.tags), industries: JSON.stringify(b.industries), countries: JSON.stringify(b.countries), status: 'active', current_version_no: null, created_by: toBin(staffId), created_at: t, updated_at: t,
    }).execute();
    return { key: b.key };
  }

  /* A draft is written by its author: the latest draft of that author is replaced, otherwise a new version is opened.
     Nothing that left the draft state is ever written again. */
  async saveDraft(key: string, b: LibraryDraftBody, staffId: string): Promise<{ versionNo: number; issues: { path: string; message: string }[] }> {
    const i = await this.db.selectFrom('plat_lib_items').selectAll().where('item_key', '=', key).executeTakeFirst();
    if (!i) throw notFound();
    if (i.status !== 'active') throw conflict('invalid-state', 'This item is retired');
    const cat = libraryCategory(i.category)!;
    if (!cat.payload) throw conflict('category-planned', 'This category is planned: its content cannot be written yet');
    /* E-2l: a reference dataset comes from its publisher's file through the import, never written by hand */
    if (i.category === 'reference-data') throw conflict('imported-only', 'Reference data is imported from its publisher\'s file');
    const meta = libraryMeta.parse(b.meta);
    const { payload, issues } = this.checkContent(i.category, cat.payload, b.payload);
    /* a draft may be incomplete, but never of another shape: the contract is checked again on submit and publish */
    const t = now();
    return this.db.transaction().execute(async (trx) => {
      const last = await trx.selectFrom('plat_lib_versions').selectAll().where('item_id', '=', i.id).orderBy('version_no', 'desc').forUpdate().executeTakeFirst();
      const values = { change_kind: b.changeKind, change_note: JSON.stringify(b.changeNote), payload_type: cat.payload!, payload: JSON.stringify(payload ?? null), payload_hash: this.hashOf(payload ?? null), meta: JSON.stringify(meta), updated_at: t, note: null };
      if (last && last.state === 'draft' && last.author_id && fromBin(last.author_id) === staffId) {
        await trx.updateTable('plat_lib_versions').set(values).where('id', '=', last.id).where('state', '=', 'draft').execute();
        return { versionNo: Number(last.version_no), issues };
      }
      if (last && ['draft', 'in-review', 'reviewed'].includes(last.state)) throw conflict('version-open', 'Another version of this item is being written or reviewed');
      const versionNo = (last ? Number(last.version_no) : 0) + 1;
      await trx.insertInto('plat_lib_versions').values({ id: toBin(uuidv7()), item_id: i.id, version_no: versionNo, ...values, validity: 'draft', state: 'draft', author_id: toBin(staffId), author_label: null, created_at: t }).execute();
      return { versionNo, issues };
    });
  }

  async step(key: string, versionNo: number, step: LibraryStep, staffId: string, rank: StaffRank, note: string | null): Promise<{ state: GovernanceState }> {
    const i = await this.db.selectFrom('plat_lib_items').selectAll().where('item_key', '=', key).executeTakeFirst();
    if (!i) throw notFound();
    return this.db.transaction().execute(async (trx) => {
      const v = await trx.selectFrom('plat_lib_versions').selectAll().where('item_id', '=', i.id).where('version_no', '=', versionNo).forUpdate().executeTakeFirst();
      if (!v) throw notFound();
      const content = this.checkContent(i.category, v.payload_type, json(v.payload, null));
      const issue = checkLibraryStep(step, { state: v.state, actor: staffId, actorRank: rank, author: v.author_id ? fromBin(v.author_id) : (v.author_label ?? 'system'), reviewer: v.reviewer_id ? fromBin(v.reviewer_id) : null, contentOk: content.issues.length === 0 });
      if (issue) { const [status, title] = GOVERNANCE_TITLES[issue]!; throw new ProblemException(status, issue === 'state' ? 'invalid-state' : issue === 'invalid-content' ? 'validation' : issue === 'own-work' ? 'self-approval' : 'permission-denied', title, {}, issue === 'invalid-content' ? content.issues : undefined); }
      if (step === 'return' && !note?.trim()) throw bad('A return gives its reason');
      const t = now();
      const target = libraryTarget(step);
      const set: Row = { state: target, updated_at: t, note: note?.trim() || null };
      if (step === 'accept-review') { set.reviewer_id = toBin(staffId); set.reviewed_at = t; }
      if (step === 'return') { set.reviewer_id = null; set.reviewed_at = null; }
      if (step === 'publish') {
        set.publisher_id = toBin(staffId); set.published_at = t;
        /* the content published is the content that was reviewed: its hash is checked once more */
        if (this.hashOf(json(v.payload, null)) !== v.payload_hash) throw conflict('integrity', 'The content changed after it was written');
        await trx.updateTable('plat_lib_versions').set({ state: 'superseded', updated_at: t }).where('item_id', '=', i.id).where('state', '=', 'published').execute();
        await trx.updateTable('plat_lib_items').set({ current_version_no: versionNo, updated_at: t }).where('id', '=', i.id).execute();
      }
      if (step === 'retire') await trx.updateTable('plat_lib_items').set({ status: 'retired', updated_at: t }).where('id', '=', i.id).execute();
      /* only the state moves: payload, hash and metadata are never in this update */
      await trx.updateTable('plat_lib_versions').set(set).where('id', '=', v.id).execute();
      return { state: target };
    });
  }

  /* AUD-LIB-004: an urgent recall, by an owner, with its reason. Unlike retiring, it is meant for content found wrong
     or unsafe: the version is never offered or adopted again (companies read only published, superseded or retired
     versions), and when it was the current one, the item is offered no more until a new version is published. Its
     content, hash and history stay; the companies that adopted it are told by the library (LibraryService). */
  async recall(key: string, versionNo: number, staffId: string, rank: StaffRank, reason: string): Promise<{ state: 'recalled'; wasCurrent: boolean }> {
    if (rank !== 'owner') throw new ProblemException(403, 'permission-denied', 'Only an owner recalls a published version');
    if (!reason.trim()) throw bad('A recall gives its reason');
    const i = await this.db.selectFrom('plat_lib_items').selectAll().where('item_key', '=', key).executeTakeFirst();
    if (!i) throw notFound();
    return this.db.transaction().execute(async (trx) => {
      const v = await trx.selectFrom('plat_lib_versions').selectAll().where('item_id', '=', i.id).where('version_no', '=', versionNo).forUpdate().executeTakeFirst();
      if (!v) throw notFound();
      if (!['published', 'superseded', 'retired'].includes(v.state)) throw conflict('invalid-state', 'Only a version companies could adopt is recalled');
      const t = now();
      await trx.updateTable('plat_lib_versions').set({ state: 'recalled', recall_reason: reason.trim().slice(0, 1000), recalled_at: t, recalled_by: toBin(staffId), updated_at: t }).where('id', '=', v.id).execute();
      const wasCurrent = Number(i.current_version_no) === versionNo;
      if (wasCurrent) await trx.updateTable('plat_lib_items').set({ current_version_no: null, updated_at: t }).where('id', '=', i.id).execute();
      return { state: 'recalled' as const, wasCurrent };
    });
  }

  /* AUD-LIB-004: the platform owns the list of companies, so it hands a recall to each of them; what a company does with
     it is the library module's work inside that company only (it registers here, never reads the platform database) */
  private readonly recallListeners: RecallListener[] = [];
  onRecall(l: RecallListener): void { this.recallListeners.push(l); }
  async announceRecall(n: RecallNotice): Promise<{ companies: number; failed: number }> {
    const tenants = await this.db.selectFrom('plat_tenants').select('id').where('status', '!=', 'deleted').execute();
    let companies = 0; let failed = 0;
    for (const t of tenants) for (const l of this.recallListeners) {
      try { if (await l(fromBin(t.id), n)) companies++; } catch { failed++; }
    }
    return { companies, failed };
  }

  /* the recalled versions, for the companies' view of what they adopted */
  async recalledVersions(): Promise<{ key: string; versionNo: number; reason: string | null; at: string | null }[]> {
    const rows = await this.db.selectFrom('plat_lib_versions as v').innerJoin('plat_lib_items as i', 'i.id', 'v.item_id').select(['i.item_key', 'v.version_no', 'v.recall_reason', 'v.recalled_at']).where('v.state', '=', 'recalled').execute();
    return rows.map((r) => ({ key: r.item_key as string, versionNo: Number(r.version_no), reason: (r.recall_reason as string | null) ?? null, at: r.recalled_at ? String(r.recalled_at) : null }));
  }

  /* A specialist's review is only ever added. It never overwrites the version's base validity: what it means for a
     company is computed for the company's own country (validityIn, AUD-LIB-009) */
  async recordReview(key: string, b: LibrarySpecialistReviewBody, staffId: string) {
    const i = await this.db.selectFrom('plat_lib_items').selectAll().where('item_key', '=', key).executeTakeFirst();
    if (!i) throw notFound();
    const v = await this.db.selectFrom('plat_lib_versions').selectAll().where('item_id', '=', i.id).where('version_no', '=', b.versionNo).executeTakeFirst();
    if (!v) throw notFound();
    if (!['published', 'superseded', 'reviewed'].includes(v.state)) throw conflict('invalid-state', 'A specialist reviews a reviewed or published version');
    await this.db.insertInto('plat_lib_reviews').values({
      id: toBin(uuidv7()), version_id: v.id, reviewer_name: b.reviewerName, qualification: b.qualification, organisation: b.organisation ?? null, jurisdiction: b.jurisdiction, verdict: b.verdict,
      remarks: b.remarks ?? null, reviewed_on: b.reviewedOn, next_review_on: b.nextReviewOn ?? null, recorded_by: toBin(staffId), recorded_at: now(),
    }).execute();
    return { recorded: true };
  }

  /* The specialist reviews of published versions, by item key and version, for the companies' view */
  async reviewsOf(keys?: string[]): Promise<Map<string, SpecialistReview[]>> {
    let q = this.db.selectFrom('plat_lib_reviews as r').innerJoin('plat_lib_versions as v', 'v.id', 'r.version_id').innerJoin('plat_lib_items as i', 'i.id', 'v.item_id')
      .select(['i.item_key', 'v.version_no', 'r.jurisdiction', 'r.verdict', 'r.reviewed_on', 'r.recorded_at', 'r.next_review_on']);
    if (keys?.length) q = q.where('i.item_key', 'in', keys);
    const out = new Map<string, SpecialistReview[]>();
    for (const r of await q.execute()) {
      const k = `${r.item_key}@${r.version_no}`;
      out.set(k, [...(out.get(k) ?? []), { jurisdiction: r.jurisdiction, verdict: r.verdict, reviewedOn: String(r.reviewed_on).slice(0, 10), recordedAt: String(r.recorded_at), nextReviewOn: r.next_review_on ? String(r.next_review_on).slice(0, 10) : null }]);
    }
    return out;
  }
  /* The country of a company (its jurisdiction for the library's validity) */
  async countryOf(tenantId: string): Promise<string | null> {
    const t = await this.db.selectFrom('plat_tenants').select('country').where('id', '=', toBin(tenantId)).executeTakeFirst();
    return t?.country ?? null;
  }

  /* ---------------------------------------------------------------- the first content (one-off, labelled) */
  /* Each seed item is created and published once, as "system-import", with its real validity (mostly draft). An item
     that exists is kept as it is: later changes go through the console and its three people. */
  async importSeed(seed: readonly SeedItem[]): Promise<{ created: string[]; kept: string[] }> {
    const created: string[] = []; const kept: string[] = [];
    for (const s of seed) {
      if (await this.db.selectFrom('plat_lib_items').select('id').where('item_key', '=', s.key).executeTakeFirst()) { kept.push(s.key); continue; }
      const cat = libraryCategory(s.category)!;
      const { payload, issues } = this.checkContent(s.category, s.payloadType, s.payload);
      if (issues.length) throw new Error(`seed ${s.key}: ${JSON.stringify(issues)}`);
      const meta = libraryMeta.parse(s.meta);
      const id = toBin(uuidv7()); const t = now();
      await this.db.transaction().execute(async (trx) => {
        await trx.insertInto('plat_lib_items').values({
          id, item_key: s.key, category: s.category, target_module: cat.module, title: JSON.stringify(s.title), summary: s.summary ? JSON.stringify(s.summary) : null,
          tags: JSON.stringify(s.tags), industries: JSON.stringify(s.industries), countries: JSON.stringify(s.countries), status: 'active', current_version_no: 1, created_by: null, created_at: t, updated_at: t,
        }).execute();
        await trx.insertInto('plat_lib_versions').values({
          id: toBin(uuidv7()), item_id: id, version_no: 1, change_kind: 'major', change_note: JSON.stringify(s.changeNote), payload_type: s.payloadType, payload: JSON.stringify(payload), payload_hash: this.hashOf(payload),
          meta: JSON.stringify(meta), validity: s.validity, state: 'published', author_id: null, author_label: 'system-import', published_at: t, created_at: t, updated_at: t,
        }).execute();
      });
      created.push(s.key);
    }
    return { created, kept };
  }

  /* ---------------------------------------------------------------- reference data (E-2l) */
  /* A publisher's dataset as a new published version of its library item, labelled "system-import" like the first
     content: the manifest says where it came from (the file's SHA-256), who allowed PAX to offer it, and each table's
     rows and fingerprint; the rows are kept with the version and never changed. The version before is superseded. The
     same file imported again creates nothing. */
  async importRefData(x: { key: string; title: { fa: string; en: string; fr: string }; summary: { fa: string; en: string; fr: string } | null; tags: string[]; industries: string[]; countries: string[];
    dataset: string; edition: string; publisher: string; sourceUrl: string; sourceFile: string; bytes: Buffer; permission: string; tables: readonly RefTable[]; meta: LibraryMeta }): Promise<{ versionNo: number; created: boolean; tables: { key: string; rows: number; skipped: number; duplicates: number }[] }> {
    const sourceSha256 = sha256(x.bytes).toString('hex');
    const item = await this.db.selectFrom('plat_lib_items').selectAll().where('item_key', '=', x.key).executeTakeFirst();
    if (item && item.category !== 'reference-data') throw new Error(`${x.key} is not reference data`);
    if (item?.current_version_no) {
      const cur = await this.db.selectFrom('plat_lib_versions').select(['payload']).where('item_id', '=', item.id).where('version_no', '=', item.current_version_no).executeTakeFirst();
      if (json<{ sourceSha256?: string }>(cur?.payload, {}).sourceSha256 === sourceSha256) return { versionNo: Number(item.current_version_no), created: false, tables: [] };
    }
    /* the tables as the dataset's reader gave them, each with its fingerprint */
    const tables = x.tables.map((tb) => ({ ...tb, sha: sha256(canonicalJson(tb.rows)).toString('hex') }));
    const payload = { dataset: x.dataset, edition: x.edition, publisher: x.publisher, sourceUrl: x.sourceUrl, sourceFile: x.sourceFile, sourceSha256, permission: x.permission, tables: tables.map((t) => ({ key: t.key, rows: t.rows.length, sha256: t.sha })) };
    const { issues } = this.checkContent('reference-data', 'refdata@1', payload);
    if (issues.length) throw new Error(`refdata: ${JSON.stringify(issues)}`);
    const meta = libraryMeta.parse(x.meta);
    const t = now();
    const versionNo = await this.db.transaction().execute(async (trx) => {
      let itemId = item?.id as Buffer | undefined;
      if (!itemId) {
        itemId = toBin(uuidv7());
        await trx.insertInto('plat_lib_items').values({ id: itemId, item_key: x.key, category: 'reference-data', target_module: libraryCategory('reference-data')!.module, title: JSON.stringify(x.title), summary: x.summary ? JSON.stringify(x.summary) : null,
          tags: JSON.stringify(x.tags), industries: JSON.stringify(x.industries), countries: JSON.stringify(x.countries), status: 'active', current_version_no: null, created_by: null, created_at: t, updated_at: t }).execute();
      }
      const last = await trx.selectFrom('plat_lib_versions').select((eb) => eb.fn.max('version_no').as('n')).where('item_id', '=', itemId).executeTakeFirst();
      const no = Number(last?.n ?? 0) + 1;
      const vid = toBin(uuidv7());
      await trx.insertInto('plat_lib_versions').values({ id: vid, item_id: itemId, version_no: no, change_kind: 'major', change_note: JSON.stringify({ fa: `${x.dataset} ${x.edition}`, en: `${x.dataset} ${x.edition}`, fr: `${x.dataset} ${x.edition}` }), payload_type: 'refdata@1', payload: JSON.stringify(payload), payload_hash: this.hashOf(payload),
        meta: JSON.stringify(meta), validity: 'source-read', state: 'published', author_id: null, author_label: 'system-import', published_at: t, created_at: t, updated_at: t }).execute();
      for (const tb of tables) for (let k = 0; k < tb.rows.length; k += 500) {
        await trx.insertInto('plat_ref_rows').values(tb.rows.slice(k, k + 500).map((r) => ({ id: toBin(uuidv7()), version_id: vid, tbl: tb.key, code: r.code, short: r.short, name: r.name, parent: r.parent, data: JSON.stringify(r.data) }))).execute();
      }
      await trx.updateTable('plat_lib_versions').set({ state: 'superseded', updated_at: t }).where('item_id', '=', itemId).where('version_no', '<', no).where('state', '=', 'published').execute();
      await trx.updateTable('plat_lib_items').set({ current_version_no: no, updated_at: t }).where('id', '=', itemId).execute();
      return no;
    });
    return { versionNo, created: true, tables: tables.map((tb) => ({ key: tb.key, rows: tb.rows.length, skipped: tb.skipped, duplicates: tb.duplicates })) };
  }
  /* the current published version of a reference dataset (its manifest), or null when there is none */
  private async refVersion(key: string): Promise<{ id: Buffer; versionNo: number; payload: Record<string, unknown> } | null> {
    const r = await this.db.selectFrom('plat_lib_items as i').innerJoin('plat_lib_versions as v', (j) => j.onRef('v.item_id', '=', 'i.id').onRef('v.version_no', '=', 'i.current_version_no'))
      .select(['v.id', 'v.version_no', 'v.payload', 'v.payload_hash']).where('i.item_key', '=', key).where('i.category', '=', 'reference-data').where('i.status', '=', 'active').where('v.state', '=', 'published').executeTakeFirst();
    if (!r) return null;
    const payload = json<Record<string, unknown>>(r.payload, {});
    if (this.hashOf(payload) !== r.payload_hash) throw new ProblemException(500, 'integrity', 'Library content failed its integrity check');
    return { id: r.id as Buffer, versionNo: Number(r.version_no), payload };
  }
  /* ADR-097: the current published version of a legal rules pack (its hash checked), for the module that runs it; the
     run keeps the version number and hash it used */
  async legalPack(key: string): Promise<{ versionNo: number; validity: Validity; hash: string; payload: unknown } | null> {
    const r = await this.db.selectFrom('plat_lib_items as i').innerJoin('plat_lib_versions as v', (j) => j.onRef('v.item_id', '=', 'i.id').onRef('v.version_no', '=', 'i.current_version_no'))
      .select(['v.version_no', 'v.payload', 'v.payload_hash', 'v.validity']).where('i.item_key', '=', key).where('i.category', '=', 'legal-rules').where('i.status', '=', 'active').where('v.state', '=', 'published').executeTakeFirst();
    if (!r) return null;
    const payload = json<unknown>(r.payload, null);
    if (this.hashOf(payload) !== r.payload_hash) throw new ProblemException(500, 'integrity', 'Library content failed its integrity check');
    return { versionNo: Number(r.version_no), validity: r.validity as Validity, hash: String(r.payload_hash), payload };
  }
  private refView = (r: Row) => ({ code: r.code as string, short: (r.short ?? null) as string | null, name: r.name as string, parent: (r.parent ?? null) as string | null, data: json<Record<string, string>>(r.data, {}) });
  async refInfo(key: string) { const v = await this.refVersion(key); return v ? { key, versionNo: v.versionNo, manifest: v.payload } : null; }
  /* a table searched: every word of the query in the name (or a code), the best first */
  async refFind(key: string, tbl: string, q: string, limit = 30) {
    const v = await this.refVersion(key);
    if (!v) return null;
    const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 6);
    let qb = this.db.selectFrom('plat_ref_rows').selectAll().where('version_id', '=', v.id).where('tbl', '=', tbl);
    for (const w of words) { const like = `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`; qb = qb.where((eb) => eb.or([eb('name', 'like', like), eb('code', 'like', like), eb('short', 'like', like)])); }
    const rows = (await qb.limit(500).execute()).map(this.refView);
    return { versionNo: v.versionNo, items: refSearch(rows, q, Math.min(Math.max(limit, 1), 100)) };
  }
  /* rows of a table by code, or under a parent */
  async refGet(key: string, tbl: string, by: { codes?: string[]; parent?: string }) {
    const v = await this.refVersion(key);
    if (!v) return null;
    let qb = this.db.selectFrom('plat_ref_rows').selectAll().where('version_id', '=', v.id).where('tbl', '=', tbl);
    if (by.codes) { if (!by.codes.length) return { versionNo: v.versionNo, items: [] }; qb = qb.where('code', 'in', by.codes.slice(0, 500)); }
    else if (by.parent !== undefined) qb = qb.where('parent', '=', by.parent);
    else return { versionNo: v.versionNo, items: [] };
    return { versionNo: v.versionNo, items: (await qb.orderBy('name').limit(1000).execute()).map(this.refView) };
  }

  /* ---------------------------------------------------------------- what companies read (published only) */
  async publishedItems(): Promise<ReturnType<GlobalLibraryService['itemView']>[]> {
    const items = await this.db.selectFrom('plat_lib_items').selectAll().where('current_version_no', 'is not', null).orderBy('category').orderBy('item_key').execute();
    return items.map((i) => this.itemView(i));
  }
  async publishedVersions(itemIds?: string[]) {
    let q = this.db.selectFrom('plat_lib_versions as v').innerJoin('plat_lib_items as i', 'i.id', 'v.item_id')
      .select(['i.item_key', 'v.version_no', 'v.state', 'v.validity', 'v.meta', 'v.change_kind', 'v.change_note', 'v.published_at']).where('v.state', 'in', ['published', 'superseded', 'retired']);
    if (itemIds) q = q.where('v.item_id', 'in', itemIds.map(toBin));
    return (await q.execute()).map((v) => ({ key: v.item_key as string, versionNo: Number(v.version_no), state: v.state as GovernanceState, validity: v.validity as Validity, meta: json<LibraryMeta>(v.meta, {} as LibraryMeta), changeKind: v.change_kind as 'major' | 'minor', changeNote: json(v.change_note, null), publishedAt: v.published_at }));
  }
  /* The current published content of every item of a category, in one read, each hash checked (C-2: what a company
     that has not used a form yet will adopt on first use) */
  async currentContents(category: string): Promise<Map<string, { versionNo: number; payload: unknown }>> {
    const rows = await this.db.selectFrom('plat_lib_items as i').innerJoin('plat_lib_versions as v', (j) => j.onRef('v.item_id', '=', 'i.id').onRef('v.version_no', '=', 'i.current_version_no'))
      .select(['i.item_key', 'v.version_no', 'v.payload', 'v.payload_hash']).where('i.category', '=', category).where('i.status', '=', 'active').where('v.state', '=', 'published').execute();
    const out = new Map<string, { versionNo: number; payload: unknown }>();
    for (const r of rows) {
      const payload = json(r.payload, null);
      if (this.hashOf(payload) !== r.payload_hash) throw new ProblemException(500, 'integrity', 'Library content failed its integrity check');
      out.set(r.item_key as string, { versionNo: Number(r.version_no), payload });
    }
    return out;
  }

  /* One published (or superseded) version with its content, its hash checked: content that does not match what was
     published is never handed to a company */
  async readForCompanies(key: string, versionNo?: number) {
    const i = await this.db.selectFrom('plat_lib_items').selectAll().where('item_key', '=', key).executeTakeFirst();
    if (!i || i.current_version_no === null) throw notFound();
    const v = await this.db.selectFrom('plat_lib_versions').selectAll().where('item_id', '=', i.id).where('version_no', '=', versionNo ?? Number(i.current_version_no)).where('state', 'in', ['published', 'superseded', 'retired']).executeTakeFirst();
    if (!v) throw notFound();
    const payload = json(v.payload, null);
    if (this.hashOf(payload) !== v.payload_hash) throw new ProblemException(500, 'integrity', 'Library content failed its integrity check');
    const reviews = await this.db.selectFrom('plat_lib_reviews').selectAll().where('version_id', '=', v.id).orderBy('reviewed_on').execute();
    return { item: this.itemView(i), version: { ...this.versionView(v), payload }, reviews: reviews.map((r) => this.reviewView(r)), reviewsForValidity: reviews.map((r): SpecialistReview => ({ jurisdiction: r.jurisdiction, verdict: r.verdict, reviewedOn: String(r.reviewed_on).slice(0, 10), recordedAt: String(r.recorded_at), nextReviewOn: r.next_review_on ? String(r.next_review_on).slice(0, 10) : null })) };
  }

  /* ---------------------------------------------------------------- views */
  private itemView(i: Row) {
    return {
      id: fromBin(i.id), key: i.item_key as string, category: i.category as string, module: i.target_module as string, title: json(i.title, { fa: '', en: '', fr: '' }), summary: json(i.summary, null),
      tags: json<string[]>(i.tags, []), industries: json<string[]>(i.industries, []), countries: json<string[]>(i.countries, []), status: i.status as 'active' | 'retired', currentVersionNo: i.current_version_no === null ? null : Number(i.current_version_no),
    };
  }
  private versionView(v: Row) {
    return {
      versionNo: Number(v.version_no), changeKind: v.change_kind as 'major' | 'minor', changeNote: json(v.change_note, null), payloadType: v.payload_type as string, hash: v.payload_hash as string,
      meta: json<LibraryMeta>(v.meta, {} as LibraryMeta), validity: v.validity as Validity, state: v.state as GovernanceState,
      author: v.author_id ? fromBin(v.author_id) : null, authorLabel: v.author_label ?? null, reviewer: v.reviewer_id ? fromBin(v.reviewer_id) : null, reviewedAt: v.reviewed_at ?? null,
      publisher: v.publisher_id ? fromBin(v.publisher_id) : null, publishedAt: v.published_at ?? null, note: v.note ?? null,
      recallReason: v.recall_reason ?? null, recalledAt: v.recalled_at ?? null,
    };
  }
  private reviewView(r: Row) {
    return { reviewerName: r.reviewer_name as string, qualification: r.qualification as string, organisation: r.organisation ?? null, jurisdiction: r.jurisdiction as string, verdict: r.verdict as string, remarks: r.remarks ?? null, reviewedOn: String(r.reviewed_on).slice(0, 10), nextReviewOn: r.next_review_on ? String(r.next_review_on).slice(0, 10) : null };
  }
}
