/* Tenants, subscriptions, entitlement snapshots and quotas (SUBSCRIPTION_MODEL sections 2 to 4).
   Control-plane data only, through the platform database handle. No HTTP surface yet: the Owner Console
   (Phase 4) and onboarding (Phase 8) call this service; identity (3.3) reads snapshots for every request. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  limitOf, resolveEntitlements, type CatalogContent, type EntitlementSnapshot, type ModuleInfo, type OverrideInput,
  type SubscriptionItemInput, type SubscriptionStatus, type TenantStatus,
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

export interface NewTenant {
  slug: string; displayName: string; kind: 'customer' | 'internal' | 'demo' | 'sandbox';
  country: string; locale: string; timezone: string; currency: string; createdVia: 'console' | 'signup' | 'system' | 'test';
}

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

  /* Creates the tenant's subscription (or adds items to it) from active catalogue items, then recomputes */
  async subscribe(tenantId: string, items: { code: string; quantity?: number }[], status: SubscriptionStatus, reason: string, actorId: string | null = null): Promise<StoredSnapshot> {
    const now = new Date();
    await this.pdb.transaction().execute(async (trx) => {
      let sub = await trx.selectFrom('plat_subscriptions').select(['id', 'status']).where('tenant_id', '=', toBin(tenantId)).forUpdate().executeTakeFirst();
      if (!sub) {
        const id = toBin(uuidv7());
        await trx.insertInto('plat_subscriptions').values({ id, tenant_id: toBin(tenantId), status, current_period_start: instant(now) }).execute();
        await trx.insertInto('plat_subscription_status_history').values({ id: toBin(uuidv7()), subscription_id: id, from_status: null, to_status: status, reason, actor_id: actorId && toBin(actorId) }).execute();
        sub = { id, status };
      }
      for (const it of items) {
        const v = await trx.selectFrom('plat_catalog_item_versions as v').innerJoin('plat_catalog_items as i', 'i.id', 'v.item_id')
          .select(['v.id']).where('i.code', '=', it.code).where('i.status', '=', 'active').orderBy('v.version', 'desc').executeTakeFirst();
        if (!v) throw new Error(`catalogue item ${it.code} is not active`);
        await trx.insertInto('plat_subscription_items').values({
          id: toBin(uuidv7()), subscription_id: sub.id, tenant_id: toBin(tenantId), catalog_item_version_id: v.id, quantity: it.quantity ?? 1, effective_from: instant(now),
        }).execute();
      }
    });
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

  /* Recomputes and stores a new snapshot version in one transaction (section 3-2) */
  async recompute(tenantId: string, now = new Date()): Promise<StoredSnapshot> {
    const tid = toBin(tenantId);
    const stored = await this.pdb.transaction().execute(async (trx) => {
      const tenant = await trx.selectFrom('plat_tenants').select('status').where('id', '=', tid).forUpdate().executeTakeFirstOrThrow();
      const sub = await trx.selectFrom('plat_subscriptions').select('status').where('tenant_id', '=', tid).executeTakeFirst();
      const items = await trx.selectFrom('plat_subscription_items as s')
        .innerJoin('plat_catalog_item_versions as v', 'v.id', 's.catalog_item_version_id')
        .innerJoin('plat_catalog_items as i', 'i.id', 'v.item_id')
        .select(['i.code', 'i.kind', 'v.content', 's.quantity', 's.effective_from', 's.effective_to'])
        .where('s.tenant_id', '=', tid).execute();
      const overrides = await trx.selectFrom('plat_entitlement_overrides').select(['kind', 'target_key', 'value', 'expires_at'])
        .where('tenant_id', '=', tid).where('revoked_at', 'is', null).execute();
      const mods = await trx.selectFrom('plat_modules').select(['key', 'kind', 'availability', 'sold']).execute();
      const feats = await trx.selectFrom('plat_features').select(['key', 'availability']).execute();
      const flags = await trx.selectFrom('plat_feature_flags as f')
        .leftJoin('plat_feature_flag_rules as r', (j) => j.onRef('r.flag_key', '=', 'f.key').on('r.tenant_id', '=', tid))
        .select(['f.key', 'f.default_enabled', 'r.enabled']).execute();

      const snapshot = resolveEntitlements({
        tenantStatus: tenant.status as TenantStatus,
        subscriptionStatus: (sub?.status ?? null) as SubscriptionStatus | null,
        items: items.map((i): SubscriptionItemInput => ({
          code: i.code, kind: i.kind, content: parseJson<CatalogContent>(i.content), quantity: Number(i.quantity),
          effectiveFrom: parseInstant(i.effective_from)!, effectiveTo: parseInstant(i.effective_to),
        })),
        overrides: overrides.map((o): OverrideInput => ({ kind: o.kind, key: o.target_key, value: o.value === null ? null : Number(o.value), expiresAt: parseInstant(o.expires_at) })),
        modules: mods.map((m): ModuleInfo => ({
          key: m.key, kind: m.kind, availability: m.availability, sold: Boolean(m.sold),
          requires: [...(this.requirements.get(m.key) ?? (m.kind === 'business' ? ['company-core'] : []))],
        })),
        features: feats.map((f) => ({ key: f.key, availability: f.availability })),
        enabledFlags: flags.filter((f) => (f.enabled ?? f.default_enabled) ? true : false).map((f) => f.key),
        now,
      });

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

  /* Plans and modules that can be sold now (wizard choices) */
  async catalogue() {
    const rows = await this.pdb.selectFrom('plat_catalog_items').select(['code', 'kind', 'audience', 'name_i18n']).where('status', '=', 'active').orderBy('kind').orderBy('code').execute();
    const modules = await this.pdb.selectFrom('plat_modules').select(['key', 'kind', 'availability', 'sold']).orderBy('key').execute();
    return {
      items: rows.map((r) => ({ code: r.code, kind: r.kind, audience: r.audience, name: parseJson<Record<string, string>>(r.name_i18n) })),
      modules: modules.map((m) => ({ key: m.key, kind: m.kind, availability: m.availability, sold: Boolean(m.sold) })),
    };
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
}
