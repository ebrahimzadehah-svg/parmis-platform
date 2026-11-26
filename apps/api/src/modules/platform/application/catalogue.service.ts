/* Dynamic product catalogue (ADR-029, PHASE4_PLAN 4.3): product families, software modules and their features,
   commercial items (plan, single module, suite, industry or custom bundle, add-on), item versions, feature flags.
   Rules that keep the catalogue honest:
   - a family or an item is data; creating one never creates software. Operational modules and features come from
     the code: only a module the running build registers can be released (beta or ga);
   - a public item becomes sellable (active) only when everything it names is released; drafts may name planned or
     coming-soon modules so the owner can prepare them;
   - changing an item's content makes a new version; companies keep the version they bought until moved explicitly. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import type { Availability, CatalogContent } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { MODULE_REQUIREMENTS, type ModuleRequirements } from '../../../kernel/tokens';
import { CatalogueError, PlatformService } from './platform.service';

export type I18nText = Partial<Record<'en' | 'fr' | 'fa', string>>;
export interface ItemInput {
  code: string; kind: 'plan' | 'bundle' | 'module' | 'addon'; bundleType?: 'suite' | 'industry' | 'custom' | null; familyKey?: string | null;
  audience: 'public' | 'internal'; name: I18nText; description?: I18nText | null; sort?: number; content: CatalogContent;
}

const LIVE: readonly Availability[] = ['ga', 'beta'];
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const parseJson = <T>(v: unknown): T => (v === null || v === undefined ? (null as T) : (typeof v === 'string' ? JSON.parse(v) : v) as T);

@Injectable()
export class CatalogueService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(MODULE_REQUIREMENTS) private readonly requirements: ModuleRequirements,
    @Inject(PlatformService) private readonly platform: PlatformService,
  ) {}

  private get pdb(): Kysely<any> { return this.database.platform(); }

  /* The whole catalogue for the console: families, modules (with whether code exists), features, limits, items */
  async catalogue() {
    const [families, modules, features, limits, items, versions, usage] = await Promise.all([
      this.pdb.selectFrom('plat_product_families').selectAll().orderBy('sort').execute(),
      this.pdb.selectFrom('plat_modules').selectAll().orderBy('sort').orderBy('key').execute(),
      this.pdb.selectFrom('plat_features').selectAll().orderBy('key').execute(),
      this.pdb.selectFrom('plat_limit_definitions').selectAll().orderBy('key').execute(),
      this.pdb.selectFrom('plat_catalog_items').selectAll().orderBy('kind').orderBy('sort').orderBy('code').execute(),
      this.pdb.selectFrom('plat_catalog_item_versions').select(['id', 'item_id', 'version', 'content', 'note', 'created_at']).orderBy('version', 'desc').execute(),
      this.pdb.selectFrom('plat_subscription_items as s').innerJoin('plat_catalog_item_versions as v', 'v.id', 's.catalog_item_version_id')
        .select(['v.item_id', 's.tenant_id']).where((eb) => eb.or([eb('s.effective_to', 'is', null), eb('s.effective_to', '>', instant(new Date()))])).execute(),
    ]);
    const latest = new Map<string, (typeof versions)[number]>();
    const count = new Map<string, number>();
    for (const v of versions) { const k = fromBin(v.item_id); if (!latest.has(k)) latest.set(k, v); count.set(k, (count.get(k) ?? 0) + 1); }
    const tenantsOf = new Map<string, Set<string>>();
    for (const u of usage) { const k = fromBin(u.item_id); (tenantsOf.get(k) ?? tenantsOf.set(k, new Set()).get(k)!).add(fromBin(u.tenant_id)); }
    return {
      families: families.map((f) => ({ key: f.key, name: parseJson<I18nText>(f.name_i18n), description: parseJson<I18nText | null>(f.description_i18n), status: f.status, sort: Number(f.sort) })),
      modules: modules.map((m) => ({
        key: m.key, kind: m.kind, family: m.family_key, name: parseJson<I18nText | null>(m.name_i18n), availability: m.availability as Availability, sold: Boolean(m.sold),
        hasCode: this.requirements.has(m.key), requires: [...(this.requirements.get(m.key) ?? [])], sort: Number(m.sort),
      })),
      features: features.map((f) => ({ key: f.key, module: f.module_key, name: parseJson<I18nText | null>(f.name_i18n), availability: f.availability as Availability })),
      limits: limits.map((l) => ({ key: l.key, unit: l.unit, enforcement: l.enforcement })),
      items: items.map((i) => {
        const k = fromBin(i.id); const v = latest.get(k);
        return {
          code: i.code, kind: i.kind, status: i.status, audience: i.audience, bundleType: i.bundle_type, family: i.family_key,
          name: parseJson<I18nText>(i.name_i18n), description: parseJson<I18nText | null>(i.description_i18n), sort: Number(i.sort),
          version: v ? Number(v.version) : 0, versions: count.get(k) ?? 0, content: v ? parseJson<CatalogContent>(v.content) : {}, note: v?.note ?? null,
          companies: tenantsOf.get(k)?.size ?? 0,
        };
      }),
    };
  }

  async versionsOf(code: string) {
    const item = await this.item(code);
    const rows = await this.pdb.selectFrom('plat_catalog_item_versions').select(['version', 'content', 'note', 'created_at']).where('item_id', '=', item.id).orderBy('version', 'desc').execute();
    return rows.map((r) => ({ version: Number(r.version), content: parseJson<CatalogContent>(r.content), note: r.note, createdAt: r.created_at }));
  }

  /* ---------- items ---------- */

  async createItem(input: ItemInput, actorId: string) {
    await this.checkContent(input.kind, input.content);
    await this.checkFamily(input.familyKey);
    if (await this.pdb.selectFrom('plat_catalog_items').select('id').where('code', '=', input.code).executeTakeFirst()) throw new CatalogueError('conflict', 'this code is already used');
    const id = toBin(uuidv7());
    await this.pdb.transaction().execute(async (trx) => {
      await trx.insertInto('plat_catalog_items').values({
        id, code: input.code, kind: input.kind, status: 'draft', audience: input.audience, name_i18n: JSON.stringify(input.name),
        description_i18n: input.description ? JSON.stringify(input.description) : null, bundle_type: input.kind === 'bundle' ? input.bundleType ?? 'custom' : null,
        family_key: input.familyKey ?? null, sort: input.sort ?? 0,
      }).execute();
      await trx.insertInto('plat_catalog_item_versions').values({ id: toBin(uuidv7()), item_id: id, version: 1, content: JSON.stringify(input.content), note: 'created', created_by: toBin(actorId) }).execute();
    });
    return this.itemView(input.code);
  }

  /* Names, description, family, order, bundle type: no new version (nothing a company bought changes) */
  async updateItem(code: string, patch: { name?: I18nText; description?: I18nText | null; familyKey?: string | null; sort?: number; bundleType?: 'suite' | 'industry' | 'custom' }) {
    const item = await this.item(code);
    if (patch.familyKey !== undefined) await this.checkFamily(patch.familyKey);
    if (patch.bundleType && item.kind !== 'bundle') throw new CatalogueError('invalid', 'only a bundle has a bundle type');
    await this.pdb.updateTable('plat_catalog_items').set({
      ...(patch.name ? { name_i18n: JSON.stringify(patch.name) } : {}),
      ...(patch.description !== undefined ? { description_i18n: patch.description ? JSON.stringify(patch.description) : null } : {}),
      ...(patch.familyKey !== undefined ? { family_key: patch.familyKey } : {}),
      ...(patch.sort !== undefined ? { sort: patch.sort } : {}),
      ...(patch.bundleType ? { bundle_type: patch.bundleType } : {}),
      updated_at: instant(new Date()),
    }).where('id', '=', item.id).execute();
    return this.itemView(code);
  }

  /* New content = new version. Companies keep the version they have (grandfathering, SUBSCRIPTION_MODEL 1-5). */
  async newVersion(code: string, content: CatalogContent, note: string, actorId: string) {
    const item = await this.item(code);
    if (item.status === 'retired') throw new CatalogueError('invalid-state', 'an archived item cannot change');
    await this.checkContent(item.kind, content);
    if (item.status === 'active' && item.audience === 'public') await this.checkLive(content);
    await this.pdb.transaction().execute(async (trx) => {
      const last = await trx.selectFrom('plat_catalog_item_versions').select((eb) => eb.fn.max('version').as('v')).where('item_id', '=', item.id).executeTakeFirst();
      await trx.insertInto('plat_catalog_item_versions').values({
        id: toBin(uuidv7()), item_id: item.id, version: Number(last?.v ?? 0) + 1, content: JSON.stringify(content), note: note.slice(0, 300), created_by: toBin(actorId),
      }).execute();
      await trx.updateTable('plat_catalog_items').set({ updated_at: instant(new Date()) }).where('id', '=', item.id).execute();
    });
    return this.itemView(code);
  }

  /* draft -> active (sellable) -> retired (archived: no new sales; companies that have it keep it) */
  async setItemStatus(code: string, status: 'draft' | 'active' | 'retired') {
    const item = await this.item(code);
    const allowed: Record<string, string[]> = { draft: ['active', 'retired'], active: ['retired', 'draft'], retired: ['draft'] };
    if (!allowed[item.status]!.includes(status)) throw new CatalogueError('invalid-state', `a ${item.status} item cannot become ${status}`);
    if (status === 'draft' && item.status === 'active' && (await this.companiesUsing(item.id)) > 0) throw new CatalogueError('invalid-state', 'companies have this item: archive it instead');
    if (status === 'active' && item.audience === 'public') await this.checkLive((await this.latest(item.id)).content);
    await this.pdb.updateTable('plat_catalog_items').set({ status, updated_at: instant(new Date()) }).where('id', '=', item.id).execute();
    return this.itemView(code);
  }

  /* ---------- modules, features, families ---------- */

  /* Release state and grouping of a software module. Released (beta, ga) only if this build has its code. */
  async updateModule(key: string, patch: { availability?: Availability; familyKey?: string | null; name?: I18nText; sort?: number }) {
    const m = await this.pdb.selectFrom('plat_modules').selectAll().where('key', '=', key).executeTakeFirst();
    if (!m) throw new CatalogueError('not-found', 'no such module');
    if (patch.availability) this.checkRelease(key, m.kind, patch.availability);
    if (patch.familyKey !== undefined) await this.checkFamily(patch.familyKey);
    await this.pdb.updateTable('plat_modules').set({
      ...(patch.availability ? { availability: patch.availability } : {}), ...(patch.familyKey !== undefined ? { family_key: patch.familyKey } : {}),
      ...(patch.name ? { name_i18n: JSON.stringify(patch.name) } : {}), ...(patch.sort !== undefined ? { sort: patch.sort } : {}),
    }).where('key', '=', key).execute();
    const recomputed = patch.availability && patch.availability !== m.availability ? await this.platform.recomputeAll() : 0;
    return { key, from: m.availability, availability: patch.availability ?? m.availability, recomputed };
  }

  async updateFeature(key: string, patch: { availability?: Availability; name?: I18nText }) {
    const f = await this.pdb.selectFrom('plat_features').selectAll().where('key', '=', key).executeTakeFirst();
    if (!f) throw new CatalogueError('not-found', 'no such feature');
    if (patch.availability) {
      const m = await this.pdb.selectFrom('plat_modules').select('kind').where('key', '=', f.module_key).executeTakeFirstOrThrow();
      this.checkRelease(f.module_key, m.kind, patch.availability);
    }
    await this.pdb.updateTable('plat_features').set({ ...(patch.availability ? { availability: patch.availability } : {}), ...(patch.name ? { name_i18n: JSON.stringify(patch.name) } : {}) })
      .where('key', '=', key).execute();
    const recomputed = patch.availability && patch.availability !== f.availability ? await this.platform.recomputeAll() : 0;
    return { key, from: f.availability, availability: patch.availability ?? f.availability, recomputed };
  }

  async createFamily(f: { key: string; name: I18nText; description?: I18nText | null; sort?: number }) {
    if (await this.pdb.selectFrom('plat_product_families').select('key').where('key', '=', f.key).executeTakeFirst()) throw new CatalogueError('conflict', 'this family exists');
    await this.pdb.insertInto('plat_product_families').values({ key: f.key, name_i18n: JSON.stringify(f.name), description_i18n: f.description ? JSON.stringify(f.description) : null, sort: f.sort ?? 0 }).execute();
    return f;
  }

  async updateFamily(key: string, patch: { name?: I18nText; description?: I18nText | null; status?: 'active' | 'archived'; sort?: number }) {
    const r = await this.pdb.updateTable('plat_product_families').set({
      ...(patch.name ? { name_i18n: JSON.stringify(patch.name) } : {}), ...(patch.description !== undefined ? { description_i18n: patch.description ? JSON.stringify(patch.description) : null } : {}),
      ...(patch.status ? { status: patch.status } : {}), ...(patch.sort !== undefined ? { sort: patch.sort } : {}),
    }).where('key', '=', key).executeTakeFirst();
    if (!Number(r.numUpdatedRows) && !(await this.pdb.selectFrom('plat_product_families').select('key').where('key', '=', key).executeTakeFirst())) throw new CatalogueError('not-found', 'no such family');
    return { key, ...patch };
  }

  /* ---------- feature flags: "is released" for everyone, a kind of company, or one company ---------- */

  async flags() {
    const flags = await this.pdb.selectFrom('plat_feature_flags').selectAll().orderBy('key').execute();
    const kinds = await this.pdb.selectFrom('plat_feature_flag_kind_rules').select(['flag_key', 'tenant_kind', 'enabled']).execute();
    const tenants = await this.pdb.selectFrom('plat_feature_flag_rules as r').innerJoin('plat_tenants as t', 't.id', 'r.tenant_id')
      .select(['r.flag_key', 'r.tenant_id', 't.display_name', 'r.enabled']).execute();
    return flags.map((f) => ({
      key: f.key, description: f.description, default: Boolean(f.default_enabled),
      kinds: kinds.filter((k) => k.flag_key === f.key).map((k) => ({ kind: k.tenant_kind, enabled: Boolean(k.enabled) })),
      companies: tenants.filter((t) => t.flag_key === f.key).map((t) => ({ tenantId: fromBin(t.tenant_id), name: t.display_name, enabled: Boolean(t.enabled) })),
    }));
  }

  async createFlag(key: string, description: string, defaultEnabled: boolean) {
    if (await this.pdb.selectFrom('plat_feature_flags').select('key').where('key', '=', key).executeTakeFirst()) throw new CatalogueError('conflict', 'this flag exists');
    await this.pdb.insertInto('plat_feature_flags').values({ key, description, default_enabled: defaultEnabled }).execute();
    if (defaultEnabled) await this.platform.recomputeAll();
    return { key, description, default: defaultEnabled };
  }

  /* scope: everyone (the default), a kind of company, or one company; enabled null removes the rule */
  async setFlag(key: string, scope: { kind: 'all' } | { kind: 'tenant-kind'; tenantKind: string } | { kind: 'tenant'; tenantId: string }, enabled: boolean | null) {
    if (!(await this.pdb.selectFrom('plat_feature_flags').select('key').where('key', '=', key).executeTakeFirst())) throw new CatalogueError('not-found', 'no such flag');
    if (scope.kind === 'all') {
      if (enabled === null) throw new CatalogueError('invalid', 'the default is on or off');
      await this.pdb.updateTable('plat_feature_flags').set({ default_enabled: enabled }).where('key', '=', key).execute();
      return { recomputed: await this.platform.recomputeAll() };
    }
    if (scope.kind === 'tenant-kind') {
      await this.pdb.deleteFrom('plat_feature_flag_kind_rules').where('flag_key', '=', key).where('tenant_kind', '=', scope.tenantKind).execute();
      if (enabled !== null) await this.pdb.insertInto('plat_feature_flag_kind_rules').values({ id: toBin(uuidv7()), flag_key: key, tenant_kind: scope.tenantKind, enabled }).execute();
      return { recomputed: await this.platform.recomputeAll({ kind: scope.tenantKind }) };
    }
    if (!(await this.platform.tenantDetail(scope.tenantId))) throw new CatalogueError('not-found', 'no such company');
    await this.pdb.deleteFrom('plat_feature_flag_rules').where('flag_key', '=', key).where('tenant_id', '=', toBin(scope.tenantId)).execute();
    if (enabled !== null) await this.pdb.insertInto('plat_feature_flag_rules').values({ id: toBin(uuidv7()), flag_key: key, tenant_id: toBin(scope.tenantId), enabled }).execute();
    await this.platform.recompute(scope.tenantId);
    return { recomputed: 1 };
  }

  /* ---------- checks ---------- */

  /* Everything named must exist; modules must be sellable; limit keys must be defined; an add-on has no modules of its own */
  async checkContent(kind: ItemInput['kind'], c: CatalogContent) {
    const problems: string[] = [];
    const modules = new Map((await this.pdb.selectFrom('plat_modules').select(['key', 'kind', 'sold']).execute()).map((m) => [m.key, m]));
    const features = new Set((await this.pdb.selectFrom('plat_features').select('key').execute()).map((f) => f.key));
    const limits = new Set((await this.pdb.selectFrom('plat_limit_definitions').select('key').execute()).map((l) => l.key));
    for (const m of c.modules ?? []) { const x = modules.get(m); if (!x) problems.push(`unknown module ${m}`); else if (!x.sold) problems.push(`${m} is part of every subscription and is not sold`); }
    for (const f of c.features ?? []) {
      const mod = f.split(':')[0]!;
      if (f.endsWith(':*')) { if (!modules.has(mod)) problems.push(`unknown module in ${f}`); }
      else if (!features.has(f)) problems.push(`unknown feature ${f}`);
    }
    for (const k of [...Object.keys(c.limits ?? {}), ...Object.keys(c.limitIncrements ?? {})]) if (!limits.has(k)) problems.push(`unknown limit ${k}`);
    if (c.includesFutureModules && kind !== 'bundle' && kind !== 'plan') problems.push('only a bundle or a plan can include future modules');
    if (kind === 'module' && (c.modules ?? []).length !== 1) problems.push('a single-module item names exactly one module');
    if (c.trialDays !== undefined && !(Number.isInteger(c.trialDays) && c.trialDays >= 1 && c.trialDays <= 90)) problems.push('trial days must be 1 to 90');
    const empty = !(c.modules?.length || c.features?.length || c.includesFutureModules || Object.keys(c.limits ?? {}).length || Object.keys(c.limitIncrements ?? {}).length);
    if (empty) problems.push('the item gives nothing');
    if (problems.length) throw new CatalogueError('invalid-content', problems.join('; '), problems);
  }

  /* A public item is sold only when every module and named feature in it is released (amendment section 15) */
  private async checkLive(c: CatalogContent) {
    const mods = new Map((await this.pdb.selectFrom('plat_modules').select(['key', 'availability']).execute()).map((m) => [m.key, m.availability as Availability]));
    const feats = new Map((await this.pdb.selectFrom('plat_features').select(['key', 'availability']).execute()).map((f) => [f.key, f.availability as Availability]));
    const notLive = [
      ...(c.modules ?? []).filter((m) => !LIVE.includes(mods.get(m)!)),
      ...(c.features ?? []).filter((f) => !f.endsWith(':*') && !LIVE.includes(feats.get(f)!)),
    ];
    if (notLive.length) throw new CatalogueError('not-released', `not released yet: ${notLive.join(', ')}`, notLive);
  }

  private checkRelease(key: string, kind: string, availability: Availability) {
    if (availability === 'retired') throw new CatalogueError('invalid', 'retiring a module is a separate decision (data, contracts): not from here');
    if (LIVE.includes(availability) && kind === 'business' && !this.requirements.has(key)) {
      throw new CatalogueError('no-code', `${key} has no code in this release: it can be planned or coming soon, not sold`);
    }
  }

  private async checkFamily(key: string | null | undefined) {
    if (!key) return;
    if (!(await this.pdb.selectFrom('plat_product_families').select('key').where('key', '=', key).where('status', '=', 'active').executeTakeFirst())) throw new CatalogueError('invalid', `unknown family ${key}`);
  }

  private async item(code: string) {
    const i = await this.pdb.selectFrom('plat_catalog_items').select(['id', 'kind', 'status', 'audience']).where('code', '=', code).executeTakeFirst();
    if (!i) throw new CatalogueError('not-found', 'no such item');
    return i as { id: Buffer; kind: ItemInput['kind']; status: 'draft' | 'active' | 'retired'; audience: 'public' | 'internal' };
  }

  private async latest(itemId: Buffer) {
    const v = await this.pdb.selectFrom('plat_catalog_item_versions').select(['version', 'content']).where('item_id', '=', itemId).orderBy('version', 'desc').executeTakeFirstOrThrow();
    return { version: Number(v.version), content: parseJson<CatalogContent>(v.content) };
  }

  private async companiesUsing(itemId: Buffer) {
    const r = await this.pdb.selectFrom('plat_subscription_items as s').innerJoin('plat_catalog_item_versions as v', 'v.id', 's.catalog_item_version_id')
      .select((eb) => eb.fn.count('s.id').as('n')).where('v.item_id', '=', itemId).executeTakeFirst();
    return Number(r?.n ?? 0);
  }

  private async itemView(code: string) {
    return (await this.catalogue()).items.find((i) => i.code === code)!;
  }
}
