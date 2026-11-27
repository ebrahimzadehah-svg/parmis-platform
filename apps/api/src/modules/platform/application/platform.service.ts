/* Tenants, subscriptions, entitlement snapshots and quotas (SUBSCRIPTION_MODEL sections 2 to 4).
   Control-plane data only, through the platform database handle. No HTTP surface yet: the Owner Console
   (Phase 4) and onboarding (Phase 8) call this service; identity (3.3) reads snapshots for every request. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  diffSnapshots, limitOf, overlappingModules, resolveEntitlements, type CatalogContent, type EntitlementSnapshot, type ModuleInfo, type OverrideInput,
  type ResolverInput, type SubscriptionItemInput, type SubscriptionStatus, type TenantStatus,
} from '@pax/shared';
import { Database } from '../../../kernel/db';
import { MODULE_REQUIREMENTS, type ModuleRequirements } from '../../../kernel/tokens';

export interface StoredSnapshot extends EntitlementSnapshot { tenantId: string; version: number; computedAt: string }

export class TenantStateError extends Error {
  constructor(readonly from: TenantStatus, readonly to: string) { super(`a ${from} company cannot become ${to}`); this.name = 'TenantStateError'; }
}

export class QuotaExceededError extends Error {
  constructor(readonly limitKey: string, readonly limit: number, readonly used: number) {
    super(`quota ${limitKey} exceeded (${used}/${limit})`); this.name = 'QuotaExceededError';
  }
}

export class CatalogueError extends Error {
  constructor(readonly code: string, message: string, readonly detail?: unknown) { super(message); this.name = 'CatalogueError'; }
}

export interface NewItem { code: string; quantity?: number; trial?: boolean; trialDays?: number; from?: Date }

export interface NewTenant {
  slug: string; displayName: string; kind: 'customer' | 'internal' | 'demo' | 'sandbox';
  country: string; locale: string; timezone: string; currency: string; createdVia: 'console' | 'signup' | 'system' | 'test';
}

/* A proposed change for the console preview: items to add, items to end now, overrides to add or drop */
export interface EntitlementChange {
  addItems?: SubscriptionItemInput[];
  endItemIds?: string[];
  addOverrides?: OverrideInput[];
  revokeOverrideIds?: string[];
}
interface LoadedItem extends SubscriptionItemInput { id: string; trial: boolean }

const CACHE_MS = 30_000; // section 3-2: in-process cache of at most 30 seconds
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const parseInstant = (v: string | Date | null): Date | null => (v === null ? null : v instanceof Date ? v : new Date(`${v.replace(' ', 'T')}Z`));
const parseJson = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;

@Injectable()
export class PlatformService {
  private readonly cache = new Map<string, { at: number; snapshot: StoredSnapshot | null }>();

  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(MODULE_REQUIREMENTS) private readonly requirements: ModuleRequirements,
  ) {}

  private get pdb(): Kysely<any> { return this.database.platform(); }

  async createTenant(t: NewTenant, actorId: string | null = null): Promise<string> {
    const id = uuidv7();
    await this.pdb.transaction().execute(async (trx) => {
      const loc = await trx.selectFrom('plat_data_locations').select('id').where('code', '=', 'fr-o2switch').executeTakeFirstOrThrow();
      await trx.insertInto('plat_tenants').values({
        id: toBin(id), slug: t.slug, display_name: t.displayName, status: 'provisioning', kind: t.kind, data_location_id: loc.id,
        country: t.country, default_locale: t.locale, default_timezone: t.timezone, default_currency: t.currency, created_via: t.createdVia,
      }).execute();
      await this.tenantStatus(trx, id, null, 'provisioning', 'created', actorId);
    });
    return id;
  }

  async activateTenant(tenantId: string, reason: string, actorId: string | null = null): Promise<StoredSnapshot> {
    await this.pdb.transaction().execute(async (trx) => {
      const t = await trx.selectFrom('plat_tenants').select('status').where('id', '=', toBin(tenantId)).forUpdate().executeTakeFirstOrThrow();
      await trx.updateTable('plat_tenants').set({ status: 'active', activated_at: instant(new Date()), updated_at: instant(new Date()) })
        .where('id', '=', toBin(tenantId)).execute();
      await this.tenantStatus(trx, tenantId, t.status, 'active', reason, actorId);
    });
    return this.recompute(tenantId);
  }

  /* Creates the tenant's subscription (or adds items to it) from active catalogue items, then recomputes.
     An item can be a trial (ends after trialDays, or the item's own trialDays). Internal items never go to a customer. */
  async subscribe(tenantId: string, items: NewItem[], status: SubscriptionStatus, reason: string, actorId: string | null = null): Promise<StoredSnapshot> {
    const now = new Date();
    await this.pdb.transaction().execute(async (trx) => {
      const tenant = await trx.selectFrom('plat_tenants').select('kind').where('id', '=', toBin(tenantId)).forUpdate().executeTakeFirstOrThrow();
      let sub = await trx.selectFrom('plat_subscriptions').select(['id', 'status']).where('tenant_id', '=', toBin(tenantId)).forUpdate().executeTakeFirst();
      if (!sub) {
        const id = toBin(uuidv7());
        await trx.insertInto('plat_subscriptions').values({ id, tenant_id: toBin(tenantId), status, current_period_start: instant(now) }).execute();
        await trx.insertInto('plat_subscription_status_history').values({ id: toBin(uuidv7()), subscription_id: id, from_status: null, to_status: status, reason, actor_id: actorId && toBin(actorId) }).execute();
        sub = { id, status };
      }
      for (const it of items) {
        const v = await trx.selectFrom('plat_catalog_item_versions as v').innerJoin('plat_catalog_items as i', 'i.id', 'v.item_id')
          .select(['v.id', 'v.content', 'i.audience']).where('i.code', '=', it.code).where('i.status', '=', 'active').orderBy('v.version', 'desc').executeTakeFirst();
        if (!v) throw new CatalogueError('item-not-active', `catalogue item ${it.code} is not active`);
        if (v.audience === 'internal' && tenant.kind === 'customer') throw new CatalogueError('internal-item', `${it.code} is for PAX's own companies only`);
        const trialDays = it.trial ? (it.trialDays ?? parseJson<CatalogContent>(v.content).trialDays ?? 14) : null;
        const from = it.from && it.from > now ? it.from : now;
        await trx.insertInto('plat_subscription_items').values({
          id: toBin(uuidv7()), subscription_id: sub.id, tenant_id: toBin(tenantId), catalog_item_version_id: v.id, quantity: it.quantity ?? 1,
          effective_from: instant(from), effective_to: trialDays ? instant(new Date(from.getTime() + trialDays * 86_400_000)) : null,
          trial: Boolean(it.trial), added_by: actorId && toBin(actorId),
        }).execute();
      }
    });
    return this.recompute(tenantId);
  }

  /* Ends one item now (module deactivation, downgrade): its modules turn read-only, then hidden; nothing is deleted (S-5) */
  async endItem(tenantId: string, itemId: string, reason: string): Promise<StoredSnapshot> {
    if (!reason.trim()) throw new CatalogueError('reason-required', 'ending an item needs a reason');
    const r = await this.pdb.updateTable('plat_subscription_items').set({ effective_to: instant(new Date()), ended_reason: reason.slice(0, 300) })
      .where('id', '=', toBin(itemId)).where('tenant_id', '=', toBin(tenantId))
      .where((eb) => eb.or([eb('effective_to', 'is', null), eb('effective_to', '>', instant(new Date()))])).executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw new CatalogueError('not-found', 'no such active item');
    return this.recompute(tenantId);
  }

  async revokeOverride(tenantId: string, overrideId: string): Promise<StoredSnapshot> {
    const r = await this.pdb.updateTable('plat_entitlement_overrides').set({ revoked_at: instant(new Date()) })
      .where('id', '=', toBin(overrideId)).where('tenant_id', '=', toBin(tenantId)).where('revoked_at', 'is', null).executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw new CatalogueError('not-found', 'no such active override');
    return this.recompute(tenantId);
  }

  async addOverride(tenantId: string, o: OverrideInput & { reason: string }, actorId: string | null = null): Promise<StoredSnapshot> {
    if (!o.reason.trim()) throw new Error('an override needs a reason');
    await this.pdb.insertInto('plat_entitlement_overrides').values({
      id: toBin(uuidv7()), tenant_id: toBin(tenantId), kind: o.kind, target_key: o.key, value: o.value ?? null, reason: o.reason,
      expires_at: o.expiresAt && instant(o.expiresAt), created_by: actorId && toBin(actorId),
    }).execute();
    return this.recompute(tenantId);
  }

  /* Everything the resolver needs for one company, optionally with a proposed change applied (console preview) */
  private async inputsFor(db: Kysely<any>, tenantId: string, now: Date, change: EntitlementChange = {}): Promise<ResolverInput & { itemRows: LoadedItem[] }> {
    const tid = toBin(tenantId);
    const tenant = await db.selectFrom('plat_tenants').select(['status', 'kind']).where('id', '=', tid).executeTakeFirstOrThrow();
    const sub = await db.selectFrom('plat_subscriptions').select('status').where('tenant_id', '=', tid).executeTakeFirst();
    const items = await db.selectFrom('plat_subscription_items as s')
      .innerJoin('plat_catalog_item_versions as v', 'v.id', 's.catalog_item_version_id')
      .innerJoin('plat_catalog_items as i', 'i.id', 'v.item_id')
      .select(['s.id', 'i.code', 'i.kind', 'v.content', 's.quantity', 's.effective_from', 's.effective_to', 's.trial'])
      .where('s.tenant_id', '=', tid).execute();
    const overrides = await db.selectFrom('plat_entitlement_overrides').select(['id', 'kind', 'target_key', 'value', 'expires_at'])
      .where('tenant_id', '=', tid).where('revoked_at', 'is', null).execute();
    const mods = await db.selectFrom('plat_modules').select(['key', 'kind', 'availability', 'sold']).execute();
    const feats = await db.selectFrom('plat_features').select(['key', 'availability']).execute();
    const flags = await db.selectFrom('plat_feature_flags as f')
      .leftJoin('plat_feature_flag_rules as r', (j) => j.onRef('r.flag_key', '=', 'f.key').on('r.tenant_id', '=', tid))
      .leftJoin('plat_feature_flag_kind_rules as k', (j) => j.onRef('k.flag_key', '=', 'f.key').on('k.tenant_kind', '=', tenant.kind))
      .select(['f.key', 'f.default_enabled', 'r.enabled as tenant_rule', 'k.enabled as kind_rule']).execute();

    const ended = new Set(change.endItemIds ?? []);
    const itemRows: LoadedItem[] = items.map((i) => ({
      id: fromBin(i.id), code: i.code, kind: i.kind, content: parseJson<CatalogContent>(i.content), quantity: Number(i.quantity),
      effectiveFrom: parseInstant(i.effective_from)!, effectiveTo: ended.has(fromBin(i.id)) ? now : parseInstant(i.effective_to), trial: Boolean(i.trial),
    }));
    const dropped = new Set(change.revokeOverrideIds ?? []);
    return {
      tenantStatus: tenant.status as TenantStatus,
      subscriptionStatus: (sub?.status ?? (change.addItems?.length ? 'active' : null)) as SubscriptionStatus | null,
      items: [...itemRows, ...(change.addItems ?? [])],
      itemRows,
      overrides: [
        ...overrides.filter((o) => !dropped.has(fromBin(o.id))).map((o): OverrideInput => ({ kind: o.kind, key: o.target_key, value: o.value === null ? null : Number(o.value), expiresAt: parseInstant(o.expires_at) })),
        ...(change.addOverrides ?? []),
      ],
      modules: mods.map((m): ModuleInfo => ({
        key: m.key, kind: m.kind, availability: m.availability, sold: Boolean(m.sold),
        requires: [...(this.requirements.get(m.key) ?? (m.kind === 'business' ? ['company-core'] : []))],
      })),
      features: feats.map((f) => ({ key: f.key, availability: f.availability })),
      enabledFlags: flags.filter((f) => Boolean(f.tenant_rule ?? f.kind_rule ?? f.default_enabled)).map((f) => f.key),
      now,
    };
  }

  /* Recomputes and stores a new snapshot version in one transaction (section 3-2) */
  async recompute(tenantId: string, now = new Date()): Promise<StoredSnapshot> {
    const tid = toBin(tenantId);
    const stored = await this.pdb.transaction().execute(async (trx) => {
      await trx.selectFrom('plat_tenants').select('id').where('id', '=', tid).forUpdate().executeTakeFirstOrThrow();
      const snapshot = resolveEntitlements(await this.inputsFor(trx, tenantId, now));
      const last = await trx.selectFrom('plat_entitlement_snapshots').select((eb) => eb.fn.max('version').as('v')).where('tenant_id', '=', tid).executeTakeFirst();
      const version = Number(last?.v ?? 0) + 1;
      await trx.updateTable('plat_entitlement_snapshots').set({ is_current: null }).where('tenant_id', '=', tid).where('is_current', '=', 1).execute();
      await trx.insertInto('plat_entitlement_snapshots').values({
        id: toBin(uuidv7()), tenant_id: tid, version, is_current: 1, content: JSON.stringify(snapshot), computed_at: instant(now),
      }).execute();
      return { ...snapshot, tenantId, version, computedAt: now.toISOString() } satisfies StoredSnapshot;
    });
    this.cache.set(tenantId, { at: Date.now(), snapshot: stored });
    return stored;
  }

  /* Every company whose snapshot can change after a catalogue or flag change (the customer app sees it within 30 s) */
  async recomputeAll(f: { kind?: string } = {}): Promise<number> {
    let q = this.pdb.selectFrom('plat_tenants').select('id').where('status', '!=', 'deleted');
    if (f.kind) q = q.where('kind', '=', f.kind);
    const rows = await q.execute();
    for (const r of rows) await this.recompute(fromBin(r.id));
    return rows.length;
  }

  /* What a change would do, without storing anything (console preview, ADR-029) */
  async preview(tenantId: string, change: EntitlementChange) {
    const now = new Date();
    const base = await this.inputsFor(this.pdb, tenantId, now);
    const next = await this.inputsFor(this.pdb, tenantId, now, change);
    const before = resolveEntitlements(base);
    const after = resolveEntitlements(next);
    return { before, after, diff: diffSnapshots(before, after), overlaps: overlappingModules(next.items, now) };
  }

  /* Items, overrides and flags of one company, with the effective result and the source of every module */
  async entitlementsOf(tenantId: string) {
    const now = new Date();
    const input = await this.inputsFor(this.pdb, tenantId, now);
    const tid = toBin(tenantId);
    const meta = await this.pdb.selectFrom('plat_subscription_items as s')
      .innerJoin('plat_catalog_item_versions as v', 'v.id', 's.catalog_item_version_id').innerJoin('plat_catalog_items as i', 'i.id', 'v.item_id')
      .select(['s.id', 'i.name_i18n', 'v.version', 's.ended_reason']).where('s.tenant_id', '=', tid).execute();
    const metaOf = new Map(meta.map((m) => [fromBin(m.id), m]));
    const overrides = await this.pdb.selectFrom('plat_entitlement_overrides')
      .select(['id', 'kind', 'target_key', 'value', 'reason', 'expires_at', 'created_at', 'revoked_at']).where('tenant_id', '=', tid).orderBy('created_at', 'desc').limit(100).execute();
    const tenant = await this.pdb.selectFrom('plat_tenants').select('kind').where('id', '=', tid).executeTakeFirstOrThrow();
    const flags = await this.pdb.selectFrom('plat_feature_flags as f')
      .leftJoin('plat_feature_flag_rules as r', (j) => j.onRef('r.flag_key', '=', 'f.key').on('r.tenant_id', '=', tid))
      .leftJoin('plat_feature_flag_kind_rules as k', (j) => j.onRef('k.flag_key', '=', 'f.key').on('k.tenant_kind', '=', tenant.kind))
      .select(['f.key', 'f.description', 'f.default_enabled', 'r.enabled as tenant_rule', 'k.enabled as kind_rule']).orderBy('f.key').execute();
    const live = (from: Date, to: Date | null) => from <= now && (to === null || now < to);
    return {
      effective: { ...resolveEntitlements(input), current: await this.snapshot(tenantId) },
      items: input.itemRows.map((i) => {
        const m = metaOf.get(i.id);
        return {
          id: i.id, code: i.code, kind: i.kind, name: m ? parseJson<Record<string, string>>(m.name_i18n) : null, version: m ? Number(m.version) : null,
          content: i.content, quantity: i.quantity, trial: i.trial, from: i.effectiveFrom.toISOString(), to: i.effectiveTo?.toISOString() ?? null,
          active: live(i.effectiveFrom, i.effectiveTo), endedReason: m?.ended_reason ?? null,
        };
      }),
      overlaps: overlappingModules(input.itemRows, now),
      overrides: overrides.map((o) => ({
        id: fromBin(o.id), kind: o.kind, key: o.target_key, value: o.value === null ? null : Number(o.value), reason: o.reason,
        expiresAt: o.expires_at, createdAt: o.created_at, revokedAt: o.revoked_at,
        active: o.revoked_at === null && (o.expires_at === null || now < parseInstant(o.expires_at)!),
      })),
      flags: flags.map((f) => ({
        key: f.key, description: f.description, default: Boolean(f.default_enabled),
        tenantRule: f.tenant_rule === null ? null : Boolean(f.tenant_rule), kindRule: f.kind_rule === null ? null : Boolean(f.kind_rule),
        enabled: Boolean(f.tenant_rule ?? f.kind_rule ?? f.default_enabled),
      })),
    };
  }

  /* Current snapshot; null means no snapshot, which every caller treats as "deny" (fail closed, 13-6) */
  async snapshot(tenantId: string): Promise<StoredSnapshot | null> {
    const hit = this.cache.get(tenantId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.snapshot;
    const row = await this.pdb.selectFrom('plat_entitlement_snapshots').select(['version', 'content', 'computed_at'])
      .where('tenant_id', '=', toBin(tenantId)).where('is_current', '=', 1).executeTakeFirst();
    const snapshot = row ? { ...parseJson<EntitlementSnapshot>(row.content), tenantId, version: Number(row.version), computedAt: parseInstant(row.computed_at)!.toISOString() } : null;
    this.cache.set(tenantId, { at: Date.now(), snapshot });
    return snapshot;
  }

  /* Hard limits without races (section 4): lock the counter row, compare with the snapshot limit, add.
     A limit the snapshot does not define is 0; null is unlimited. Pass the caller's transaction when the
     reservation must commit or roll back with the record it counts. */
  async reserve(tenantId: string, limitKey: string, amount = 1, trx?: Transaction<any>): Promise<number> {
    const run = async (t: Kysely<any>) => {
      const snap = await this.snapshot(tenantId);
      if (!snap || snap.accessMode === 'none') throw new QuotaExceededError(limitKey, 0, 0);
      const limit = limitOf(snap, limitKey);
      const tid = toBin(tenantId);
      await t.insertInto('plat_usage_counters').values({ tenant_id: tid, limit_key: limitKey, used: 0 }).onDuplicateKeyUpdate({ limit_key: limitKey }).execute();
      const row = await t.selectFrom('plat_usage_counters').select('used').where('tenant_id', '=', tid).where('limit_key', '=', limitKey).forUpdate().executeTakeFirstOrThrow();
      const used = Number(row.used);
      if (limit !== null && used + amount > limit) throw new QuotaExceededError(limitKey, limit, used);
      await t.updateTable('plat_usage_counters').set({ used: used + amount, updated_at: instant(new Date()) })
        .where('tenant_id', '=', tid).where('limit_key', '=', limitKey).execute();
      return used + amount;
    };
    return trx ? run(trx) : this.pdb.transaction().execute(run);
  }

  async release(tenantId: string, limitKey: string, amount = 1): Promise<void> {
    await this.pdb.updateTable('plat_usage_counters').set((eb) => ({ used: eb('used', '-', amount) }))
      .where('tenant_id', '=', toBin(tenantId)).where('limit_key', '=', limitKey).where('used', '>=', amount).execute();
  }

  async tenantBySlug(slug: string): Promise<{ id: string; status: TenantStatus } | undefined> {
    const r = await this.pdb.selectFrom('plat_tenants').select(['id', 'status']).where('slug', '=', slug).executeTakeFirst();
    return r && { id: fromBin(r.id), status: r.status };
  }

  /* ---------- Owner Console (PHASE4_PLAN 4.2): companies, status, catalogue, onboarding runs ---------- */

  async listTenants(f: { q?: string; status?: TenantStatus } = {}) {
    let q = this.pdb.selectFrom('plat_tenants as t').leftJoin('plat_subscriptions as s', 's.tenant_id', 't.id')
      .select(['t.id', 't.slug', 't.display_name', 't.status', 't.kind', 't.country', 't.default_locale', 't.created_at', 't.activated_at', 's.status as subscription_status'])
      .orderBy('t.created_at', 'desc').limit(500);
    if (f.status) q = q.where('t.status', '=', f.status);
    if (f.q?.trim()) { const like = `%${f.q.trim().replace(/[%_\\]/g, (c) => `\\${c}`)}%`; q = q.where((eb) => eb.or([eb('t.display_name', 'like', like), eb('t.slug', 'like', like)])); }
    const rows = await q.execute();
    const usage = rows.length ? await this.pdb.selectFrom('plat_usage_counters').select(['tenant_id', 'limit_key', 'used'])
      .where('tenant_id', 'in', rows.map((r) => r.id)).execute() : [];
    return rows.map((r) => ({
      id: fromBin(r.id), slug: r.slug, name: r.display_name, status: r.status as TenantStatus, kind: r.kind, country: r.country, locale: r.default_locale,
      createdAt: r.created_at, activatedAt: r.activated_at, subscriptionStatus: r.subscription_status ?? null,
      usage: Object.fromEntries(usage.filter((u) => fromBin(u.tenant_id) === fromBin(r.id)).map((u) => [u.limit_key, Number(u.used)])),
    }));
  }

  async tenantDetail(tenantId: string) {
    const t = await this.pdb.selectFrom('plat_tenants').selectAll().where('id', '=', toBin(tenantId)).executeTakeFirst();
    if (!t) return null;
    const items = await this.pdb.selectFrom('plat_subscription_items as si').innerJoin('plat_catalog_item_versions as v', 'v.id', 'si.catalog_item_version_id')
      .innerJoin('plat_catalog_items as i', 'i.id', 'v.item_id').select(['i.code', 'i.kind', 'i.name_i18n', 'si.quantity', 'si.effective_from', 'si.effective_to'])
      .where('si.tenant_id', '=', toBin(tenantId)).execute();
    const history = await this.pdb.selectFrom('plat_tenant_status_history').select(['from_status', 'to_status', 'reason', 'at'])
      .where('tenant_id', '=', toBin(tenantId)).orderBy('at', 'desc').limit(20).execute();
    const sub = await this.pdb.selectFrom('plat_subscriptions').select(['status', 'current_period_start', 'trial_ends_at']).where('tenant_id', '=', toBin(tenantId)).executeTakeFirst();
    const snap = await this.snapshot(tenantId);
    return {
      id: tenantId, slug: t.slug, name: t.display_name, legalName: t.legal_name, status: t.status as TenantStatus, kind: t.kind, country: t.country,
      locale: t.default_locale, timezone: t.default_timezone, currency: t.default_currency, createdAt: t.created_at, activatedAt: t.activated_at,
      subscription: sub ? { status: sub.status, since: sub.current_period_start, trialEndsAt: sub.trial_ends_at } : null,
      items: items.map((i) => ({ code: i.code, kind: i.kind, name: parseJson<Record<string, string>>(i.name_i18n), quantity: Number(i.quantity), from: i.effective_from, to: i.effective_to })),
      entitlements: snap ? { accessMode: snap.accessMode, modules: snap.modules, limits: snap.limits, version: snap.version } : null,
      history: history.map((h) => ({ from: h.from_status, to: h.to_status, reason: h.reason, at: h.at })),
    };
  }

  /* Active, locked: the console's two switches (offboarding and deletion come with Phase 4-B) */
  async setTenantStatus(tenantId: string, to: 'active' | 'locked', reason: string, actorId: string): Promise<StoredSnapshot> {
    if (!reason.trim()) throw new Error('a status change needs a reason');
    await this.pdb.transaction().execute(async (trx) => {
      const t = await trx.selectFrom('plat_tenants').select('status').where('id', '=', toBin(tenantId)).forUpdate().executeTakeFirstOrThrow();
      const allowed = to === 'locked' ? t.status === 'active' : t.status === 'locked' || t.status === 'provisioning';
      if (!allowed) throw new TenantStateError(t.status as TenantStatus, to);
      await trx.updateTable('plat_tenants').set({ status: to, updated_at: instant(new Date()), ...(to === 'active' && t.status === 'provisioning' ? { activated_at: instant(new Date()) } : {}) })
        .where('id', '=', toBin(tenantId)).execute();
      await this.tenantStatus(trx, tenantId, t.status, to, reason, actorId);
    });
    this.invalidate(tenantId);
    return this.recompute(tenantId);
  }

  async startProvisioning(input: unknown, actorId: string | null): Promise<string> {
    const id = uuidv7();
    await this.pdb.insertInto('plat_provisioning_runs').values({ id: toBin(id), input: JSON.stringify(input), step: 'tenant', status: 'running', created_by: actorId && toBin(actorId) }).execute();
    return id;
  }

  async provisioningRun(runId: string) {
    const r = await this.pdb.selectFrom('plat_provisioning_runs').selectAll().where('id', '=', toBin(runId)).executeTakeFirst();
    return r ? { id: runId, tenantId: r.created_tenant_id ? fromBin(r.created_tenant_id) : null, input: parseJson<unknown>(r.input), step: r.step as string, status: r.status as 'running' | 'failed' | 'done', attempts: Number(r.attempts), lastError: r.last_error } : null;
  }

  async provisioningOfTenant(tenantId: string) {
    const r = await this.pdb.selectFrom('plat_provisioning_runs').select('id').where('created_tenant_id', '=', toBin(tenantId)).orderBy('created_at', 'desc').executeTakeFirst();
    return r ? this.provisioningRun(fromBin(r.id)) : null;
  }

  async provisioningProgress(runId: string, patch: { tenantId?: string; step?: string; status?: 'running' | 'failed' | 'done'; error?: string | null; retry?: boolean; input?: unknown }): Promise<void> {
    await this.pdb.updateTable('plat_provisioning_runs').set((eb) => ({
      ...(patch.tenantId ? { created_tenant_id: toBin(patch.tenantId) } : {}), ...(patch.step ? { step: patch.step } : {}), ...(patch.status ? { status: patch.status } : {}),
      ...(patch.error !== undefined ? { last_error: patch.error?.slice(0, 500) ?? null } : {}), ...(patch.retry ? { attempts: eb('attempts', '+', 1) } : {}),
      ...(patch.input !== undefined ? { input: JSON.stringify(patch.input) } : {}),
      updated_at: instant(new Date()),
    })).where('id', '=', toBin(runId)).execute();
  }

  invalidate(tenantId: string): void { this.cache.delete(tenantId); }

  private async tenantStatus(trx: Transaction<any>, tenantId: string, from: string | null, to: string, reason: string, actorId: string | null) {
    await trx.insertInto('plat_tenant_status_history').values({
      id: toBin(uuidv7()), tenant_id: toBin(tenantId), from_status: from, to_status: to, reason, actor_id: actorId && toBin(actorId),
    }).execute();
  }

  /* ---------- owner console: control-plane figures (no operational record of any company) ---------- */

  /* Called once by each HTTP process at start (main.ts); a failure never stops the process */
  async recordBoot(release: string, app: 'api' | 'console', node: string, modules: readonly string[], at = new Date()): Promise<void> {
    await this.pdb.insertInto('plat_releases').values({ release_id: release.slice(0, 80), app, node: node.slice(0, 20), modules: JSON.stringify(modules), first_boot_at: instant(at), last_boot_at: instant(at), boots: 1 })
      .onDuplicateKeyUpdate((eb) => ({ last_boot_at: instant(at), boots: eb('boots', '+', 1), node: node.slice(0, 20), modules: JSON.stringify(modules) })).execute();
  }

  async releases(limit = 40) {
    const rows = await this.pdb.selectFrom('plat_releases').selectAll().orderBy('first_boot_at', 'desc').limit(limit).execute();
    return rows.map((r) => ({
      release: r.release_id as string, app: r.app as 'api' | 'console', node: r.node as string, modules: parseJson<string[]>(r.modules),
      firstBootAt: parseInstant(r.first_boot_at)!.toISOString(), lastBootAt: parseInstant(r.last_boot_at)!.toISOString(), boots: Number(r.boots),
    }));
  }

  /* Usage against limits for every company, from the counters and the current snapshot (seats, storage, ...) */
  async usage() {
    const tenants = await this.pdb.selectFrom('plat_tenants').select(['id', 'display_name', 'slug', 'status', 'kind']).where('status', '!=', 'deleted').execute();
    const counters = await this.pdb.selectFrom('plat_usage_counters').select(['tenant_id', 'limit_key', 'used']).execute();
    const snaps = await this.pdb.selectFrom('plat_entitlement_snapshots').select(['tenant_id', 'content']).where('is_current', '=', true).execute();
    const snapOf = new Map(snaps.map((s) => [fromBin(s.tenant_id), parseJson<EntitlementSnapshot>(s.content)]));
    return tenants.map((t) => {
      const id = fromBin(t.id);
      const snap = snapOf.get(id);
      const used = counters.filter((c) => fromBin(c.tenant_id) === id);
      const keys = [...new Set([...used.map((c) => c.limit_key as string), ...Object.keys(snap?.limits ?? {})])].sort();
      return {
        tenantId: id, name: t.display_name as string, slug: t.slug as string, status: t.status as string, kind: t.kind as string,
        accessMode: snap?.accessMode ?? 'none',
        limits: keys.map((k) => ({ key: k, used: Number(used.find((c) => c.limit_key === k)?.used ?? 0), limit: snap ? limitOf(snap, k) : 0 })),
      };
    });
  }

  /* Which companies have each module, from the current snapshots: enabled, read-only, or blocked by a dependency */
  async moduleAdoption(): Promise<Record<string, { enabled: number; readOnly: number; blocked: number }>> {
    const snaps = await this.pdb.selectFrom('plat_entitlement_snapshots as s').innerJoin('plat_tenants as t', 't.id', 's.tenant_id')
      .select(['s.content']).where('s.is_current', '=', true).where('t.status', 'in', ['active', 'locked', 'offboarding']).execute();
    const out: Record<string, { enabled: number; readOnly: number; blocked: number }> = {};
    for (const s of snaps) {
      for (const [key, m] of Object.entries(parseJson<EntitlementSnapshot>(s.content).modules ?? {})) {
        const o = (out[key] ??= { enabled: 0, readOnly: 0, blocked: 0 });
        if (m.state === 'enabled') o.enabled++; else if (m.state === 'read_only') o.readOnly++; else if (m.state === 'blocked_dependency') o.blocked++;
      }
    }
    return out;
  }

  /* How many companies have a flag on in their current snapshot (e.g. the PAX Intelligence switch ai.enabled) */
  async flagOnCount(flag: string): Promise<number> {
    const snaps = await this.pdb.selectFrom('plat_entitlement_snapshots').select('content').where('is_current', '=', true).execute();
    return snaps.filter((s) => (parseJson<EntitlementSnapshot>(s.content).flags ?? []).includes(flag)).length;
  }

  /* Usage that a soft limit only measures (storage): added without a check; the caller warns when over the plan */
  async addUsage(tenantId: string, limitKey: string, amount: number): Promise<number> {
    const tid = toBin(tenantId);
    await this.pdb.insertInto('plat_usage_counters').values({ tenant_id: tid, limit_key: limitKey, used: amount }).onDuplicateKeyUpdate((eb) => ({ used: eb('used', '+', amount), updated_at: instant(new Date()) })).execute();
    const r = await this.pdb.selectFrom('plat_usage_counters').select('used').where('tenant_id', '=', tid).where('limit_key', '=', limitKey).executeTakeFirst();
    return Number(r?.used ?? amount);
  }
}
