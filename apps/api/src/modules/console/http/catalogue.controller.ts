/* Console: product catalogue, feature flags and each company's subscription (PHASE4_PLAN 4.3, ADR-029).
   Roles: viewer reads; operator manages a company's items and overrides; owner changes the catalogue and flags.
   Every change is written to plat_staff_events with its reason and the before/after. */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { idParam } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { ProblemException } from '../../../kernel/problem';
import { CurrentSession, type RequestSession } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { CatalogueError, CatalogueService, PlatformService, StaffService } from '../../platform/public-api';
import { ConsoleAccess } from '../application/access';

const id = new ZodPipe(idParam);
const code = new ZodPipe(z.string().regex(/^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$/));
const featureKey = new ZodPipe(z.string().regex(/^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/));
const flagKey = new ZodPipe(z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/));

const text = z.string().trim().min(1).max(200);
const i18n = z.strictObject({ en: text.optional(), fr: text.optional(), fa: text.optional() }).refine((v) => Object.values(v).some(Boolean), 'at least one language');
const longI18n = z.strictObject({ en: z.string().max(1000).optional(), fr: z.string().max(1000).optional(), fa: z.string().max(1000).optional() });
const limitValue = z.number().int().min(0).max(1e15).nullable();
const content = z.strictObject({
  modules: z.array(z.string().max(40)).max(60).optional(),
  features: z.array(z.string().max(80)).max(200).optional(),
  limits: z.record(z.string().max(60), limitValue).optional(),
  limitIncrements: z.record(z.string().max(60), z.number().int().min(0).max(1e15)).optional(),
  includesFutureModules: z.boolean().optional(),
  trialDays: z.number().int().optional(),
});
const reason = z.string().trim().min(3).max(500);
const kindSchema = z.enum(['plan', 'bundle', 'module', 'addon']);
const bundleType = z.enum(['suite', 'industry', 'custom']);
const availability = z.enum(['ga', 'beta', 'coming-soon', 'planned', 'retired']);
const familyKey = z.string().regex(/^[a-z][a-z0-9-]{1,38}$/);

const itemBody = z.strictObject({
  code: z.string().regex(/^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$/), kind: kindSchema, bundleType: bundleType.optional(), familyKey: familyKey.nullable().optional(),
  audience: z.enum(['public', 'internal']).default('public'), name: i18n, description: longI18n.nullable().optional(), sort: z.number().int().min(0).max(100000).optional(), content,
});
const itemPatch = z.strictObject({ name: i18n.optional(), description: longI18n.nullable().optional(), familyKey: familyKey.nullable().optional(), sort: z.number().int().min(0).max(100000).optional(), bundleType: bundleType.optional() });
const versionBody = z.strictObject({ content, note: z.string().trim().min(3).max(300) });
const itemStatus = z.strictObject({ status: z.enum(['draft', 'active', 'retired']), reason });
const modulePatch = z.strictObject({ availability: availability.optional(), familyKey: familyKey.nullable().optional(), name: i18n.optional(), sort: z.number().int().min(0).max(100000).optional(), reason });
const featurePatch = z.strictObject({ availability: availability.optional(), name: i18n.optional(), reason });
const familyBody = z.strictObject({ key: familyKey, name: i18n, description: longI18n.nullable().optional(), sort: z.number().int().min(0).max(100000).optional() });
const familyPatch = z.strictObject({ name: i18n.optional(), description: longI18n.nullable().optional(), status: z.enum(['active', 'archived']).optional(), sort: z.number().int().min(0).max(100000).optional() });

const newItems = z.array(z.strictObject({
  code: z.string().min(1).max(60), quantity: z.number().int().positive().max(100000).optional(), trial: z.boolean().optional(),
  trialDays: z.number().int().min(1).max(90).optional(), from: z.coerce.date().optional(),
})).min(1).max(30);
const addItemsBody = z.strictObject({ items: newItems, reason });
const overrideBody = z.strictObject({
  kind: z.enum(['grant', 'revoke', 'set_limit']), key: z.string().regex(/^[a-z][a-z0-9_-]*(:[a-z][a-z0-9-]*)?$/).max(80),
  value: limitValue.optional(), expiresAt: z.coerce.date().nullable().optional(), reason,
});
const previewBody = z.strictObject({
  addItems: newItems.optional(), endItemIds: z.array(z.string().uuid()).max(30).optional(),
  addOverrides: z.array(overrideBody.omit({ reason: true })).max(10).optional(), revokeOverrideIds: z.array(z.string().uuid()).max(30).optional(),
});
const flagBody = z.strictObject({ key: z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/).max(80), description: z.string().trim().min(3).max(300), default: z.boolean(), reason });
const flagRule = z.strictObject({
  scope: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('all') }),
    z.strictObject({ kind: z.literal('tenant-kind'), tenantKind: z.enum(['customer', 'internal', 'demo', 'sandbox']) }),
    z.strictObject({ kind: z.literal('tenant'), tenantId: z.string().uuid() }),
  ]),
  enabled: z.boolean().nullable(), reason,
});

const STATUS: Record<string, number> = {
  'not-found': 404, conflict: 409, 'invalid-state': 409, 'not-released': 409, 'no-code': 409, 'item-not-active': 409, 'internal-item': 409,
  invalid: 400, 'invalid-content': 400, 'reason-required': 400,
};

/* Catalogue errors become problems with a precise type; the detail lists what is wrong */
async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    if (e instanceof CatalogueError) {
      const errors = Array.isArray(e.detail) ? (e.detail as string[]).map((m) => ({ path: 'content', message: m })) : [{ path: '', message: e.message }];
      throw new ProblemException(STATUS[e.code] ?? 400, e.code, e.message, {}, errors);
    }
    if ((e as Error).message?.includes('no result')) throw new ProblemException(404, 'not-found', 'Not found');
    throw e;
  }
}

@Controller('v1/console')
export class CatalogueController {
  constructor(
    @Inject(CatalogueService) private readonly catalogue: CatalogueService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(StaffService) private readonly staff: StaffService,
    @Inject(ConsoleAccess) private readonly access: ConsoleAccess,
  ) {}

  /* ---------- catalogue ---------- */

  @Get('catalogue') @Authenticated({ self: true })
  async all(@CurrentSession() s: RequestSession) { await this.access.require(s.userId, 'viewer'); return this.catalogue.catalogue(); }

  @Get('catalogue/items/:code/versions') @Authenticated({ self: true })
  async versions(@CurrentSession() s: RequestSession, @Param('code', code) c: string) {
    await this.access.require(s.userId, 'viewer');
    return { items: await guarded(() => this.catalogue.versionsOf(c)) };
  }

  @Post('catalogue/items') @Authenticated({ self: true }) @HttpCode(201)
  async createItem(@CurrentSession() s: RequestSession, @Body(new ZodPipe(itemBody)) b: z.infer<typeof itemBody>) {
    await this.access.require(s.userId, 'owner');
    const item = await guarded(() => this.catalogue.createItem(b, s.userId));
    await this.staff.record(s.userId, 'catalogue-item-created', { code: b.code, kind: b.kind, content: b.content });
    return item;
  }

  @Put('catalogue/items/:code') @Authenticated({ self: true }) @HttpCode(200)
  async updateItem(@CurrentSession() s: RequestSession, @Param('code', code) c: string, @Body(new ZodPipe(itemPatch)) b: z.infer<typeof itemPatch>) {
    await this.access.require(s.userId, 'owner');
    const item = await guarded(() => this.catalogue.updateItem(c, b));
    await this.staff.record(s.userId, 'catalogue-item-updated', { code: c, patch: b });
    return item;
  }

  @Post('catalogue/items/:code/versions') @Authenticated({ self: true }) @HttpCode(201)
  async newVersion(@CurrentSession() s: RequestSession, @Param('code', code) c: string, @Body(new ZodPipe(versionBody)) b: z.infer<typeof versionBody>) {
    await this.access.require(s.userId, 'owner');
    const item = await guarded(() => this.catalogue.newVersion(c, b.content, b.note, s.userId));
    await this.staff.record(s.userId, 'catalogue-item-versioned', { code: c, version: item.version, note: b.note, content: b.content });
    return item;
  }

  @Put('catalogue/items/:code/status') @Authenticated({ self: true }) @HttpCode(200)
  async itemStatus(@CurrentSession() s: RequestSession, @Param('code', code) c: string, @Body(new ZodPipe(itemStatus)) b: z.infer<typeof itemStatus>) {
    await this.access.require(s.userId, 'owner');
    const item = await guarded(() => this.catalogue.setItemStatus(c, b.status));
    await this.staff.record(s.userId, 'catalogue-item-status', { code: c, status: b.status, reason: b.reason });
    return item;
  }

  @Put('catalogue/modules/:key') @Authenticated({ self: true }) @HttpCode(200)
  async module(@CurrentSession() s: RequestSession, @Param('key', code) key: string, @Body(new ZodPipe(modulePatch)) b: z.infer<typeof modulePatch>) {
    await this.access.require(s.userId, 'owner');
    const { reason: why, ...patch } = b;
    const r = await guarded(() => this.catalogue.updateModule(key, patch));
    await this.staff.record(s.userId, 'catalogue-module-updated', { key, patch, from: r.from, reason: why });
    return r;
  }

  @Put('catalogue/features/:key') @Authenticated({ self: true }) @HttpCode(200)
  async feature(@CurrentSession() s: RequestSession, @Param('key', featureKey) key: string, @Body(new ZodPipe(featurePatch)) b: z.infer<typeof featurePatch>) {
    await this.access.require(s.userId, 'owner');
    const { reason: why, ...patch } = b;
    const r = await guarded(() => this.catalogue.updateFeature(key, patch));
    await this.staff.record(s.userId, 'catalogue-feature-updated', { key, patch, from: r.from, reason: why });
    return r;
  }

  @Post('catalogue/families') @Authenticated({ self: true }) @HttpCode(201)
  async createFamily(@CurrentSession() s: RequestSession, @Body(new ZodPipe(familyBody)) b: z.infer<typeof familyBody>) {
    await this.access.require(s.userId, 'owner');
    const f = await guarded(() => this.catalogue.createFamily(b));
    await this.staff.record(s.userId, 'catalogue-family-created', { key: b.key });
    return f;
  }

  @Put('catalogue/families/:key') @Authenticated({ self: true }) @HttpCode(200)
  async updateFamily(@CurrentSession() s: RequestSession, @Param('key', code) key: string, @Body(new ZodPipe(familyPatch)) b: z.infer<typeof familyPatch>) {
    await this.access.require(s.userId, 'owner');
    const f = await guarded(() => this.catalogue.updateFamily(key, b));
    await this.staff.record(s.userId, 'catalogue-family-updated', { key, patch: b });
    return f;
  }

  /* ---------- feature flags ---------- */

  @Get('flags') @Authenticated({ self: true })
  async flags(@CurrentSession() s: RequestSession) { await this.access.require(s.userId, 'viewer'); return { items: await this.catalogue.flags() }; }

  @Post('flags') @Authenticated({ self: true }) @HttpCode(201)
  async createFlag(@CurrentSession() s: RequestSession, @Body(new ZodPipe(flagBody)) b: z.infer<typeof flagBody>) {
    await this.access.require(s.userId, 'owner');
    const f = await guarded(() => this.catalogue.createFlag(b.key, b.description, b.default));
    await this.staff.record(s.userId, 'flag-created', { key: b.key, default: b.default, reason: b.reason });
    return f;
  }

  @Put('flags/:key') @Authenticated({ self: true }) @HttpCode(200)
  async setFlag(@CurrentSession() s: RequestSession, @Param('key', flagKey) key: string, @Body(new ZodPipe(flagRule)) b: z.infer<typeof flagRule>) {
    await this.access.require(s.userId, 'owner');
    const r = await guarded(() => this.catalogue.setFlag(key, b.scope, b.enabled));
    await this.staff.record(s.userId, 'flag-set', { key, scope: b.scope, enabled: b.enabled, reason: b.reason });
    return r;
  }

  /* ---------- one company's subscription ---------- */

  @Get('tenants/:id/entitlements') @Authenticated({ self: true })
  async entitlements(@CurrentSession() s: RequestSession, @Param('id', id) tenantId: string) {
    await this.access.require(s.userId, 'viewer');
    await this.exists(tenantId);
    return this.platform.entitlementsOf(tenantId);
  }

  /* What adding or ending items, or an override, would change: nothing is stored */
  @Post('tenants/:id/entitlements/preview') @Authenticated({ self: true }) @HttpCode(200)
  async preview(@CurrentSession() s: RequestSession, @Param('id', id) tenantId: string, @Body(new ZodPipe(previewBody)) b: z.infer<typeof previewBody>) {
    await this.access.require(s.userId, 'viewer');
    await this.exists(tenantId);
    const cat = await this.catalogue.catalogue();
    const addItems = (b.addItems ?? []).map((it) => {
      const item = cat.items.find((i) => i.code === it.code);
      if (!item) throw new ProblemException(404, 'not-found', `no catalogue item ${it.code}`);
      const from = it.from ?? new Date();
      const days = it.trial ? it.trialDays ?? item.content.trialDays ?? 14 : null;
      return { code: it.code, kind: item.kind, content: item.content, quantity: it.quantity ?? 1, effectiveFrom: from, effectiveTo: days ? new Date(from.getTime() + days * 86_400_000) : null, trial: it.trial };
    });
    const r = await this.platform.preview(tenantId, {
      addItems, endItemIds: b.endItemIds, revokeOverrideIds: b.revokeOverrideIds,
      addOverrides: b.addOverrides?.map((o) => ({ kind: o.kind, key: o.key, value: o.value ?? null, expiresAt: o.expiresAt ?? null })),
    });
    const notSellable = addItems.filter((a) => cat.items.find((i) => i.code === a.code)?.status !== 'active').map((a) => a.code);
    return { ...r, notSellable };
  }

  @Post('tenants/:id/items') @Authenticated({ self: true }) @HttpCode(201)
  async addItems(@CurrentSession() s: RequestSession, @Param('id', id) tenantId: string, @Body(new ZodPipe(addItemsBody)) b: z.infer<typeof addItemsBody>) {
    await this.access.require(s.userId, 'operator');
    await this.exists(tenantId);
    const snap = await guarded(() => this.platform.subscribe(tenantId, b.items, 'active', b.reason, s.userId));
    await this.staff.record(s.userId, 'company-items-added', { tenantId, items: b.items, reason: b.reason });
    return { version: snap.version, accessMode: snap.accessMode, modules: snap.modules, limits: snap.limits };
  }

  @Post('tenants/:id/items/:itemId/end') @Authenticated({ self: true }) @HttpCode(200)
  async endItem(@CurrentSession() s: RequestSession, @Param('id', id) tenantId: string, @Param('itemId', id) itemId: string, @Body(new ZodPipe(z.strictObject({ reason }))) b: { reason: string }) {
    await this.access.require(s.userId, 'operator');
    const snap = await guarded(() => this.platform.endItem(tenantId, itemId, b.reason));
    await this.staff.record(s.userId, 'company-item-ended', { tenantId, itemId, reason: b.reason });
    return { version: snap.version, modules: snap.modules, limits: snap.limits };
  }

  @Post('tenants/:id/overrides') @Authenticated({ self: true }) @HttpCode(201)
  async override(@CurrentSession() s: RequestSession, @Param('id', id) tenantId: string, @Body(new ZodPipe(overrideBody)) b: z.infer<typeof overrideBody>) {
    await this.access.require(s.userId, 'operator');
    await this.exists(tenantId);
    if (b.kind === 'set_limit' && b.value === undefined) throw new ProblemException(400, 'validation', 'a limit override needs a value (null = unlimited)');
    if (b.expiresAt && b.expiresAt <= new Date()) throw new ProblemException(400, 'validation', 'the end date is in the past');
    const cat = await this.catalogue.catalogue();
    const known = b.kind === 'set_limit' ? cat.limits.some((l) => l.key === b.key) : b.key.includes(':') ? cat.features.some((f) => f.key === b.key) : cat.modules.some((m) => m.key === b.key && m.sold);
    if (!known) throw new ProblemException(400, 'validation', `unknown ${b.kind === 'set_limit' ? 'limit' : b.key.includes(':') ? 'feature' : 'sold module'} ${b.key}`);
    const snap = await this.platform.addOverride(tenantId, { kind: b.kind, key: b.key, value: b.value ?? null, expiresAt: b.expiresAt ?? null, reason: b.reason }, s.userId);
    await this.staff.record(s.userId, 'company-override-added', { tenantId, kind: b.kind, key: b.key, value: b.value ?? null, expiresAt: b.expiresAt ?? null, reason: b.reason });
    return { version: snap.version, modules: snap.modules, features: snap.features, limits: snap.limits };
  }

  @Post('tenants/:id/overrides/:overrideId/revoke') @Authenticated({ self: true }) @HttpCode(200)
  async revoke(@CurrentSession() s: RequestSession, @Param('id', id) tenantId: string, @Param('overrideId', id) overrideId: string, @Body(new ZodPipe(z.strictObject({ reason }))) b: { reason: string }) {
    await this.access.require(s.userId, 'operator');
    const snap = await guarded(() => this.platform.revokeOverride(tenantId, overrideId));
    await this.staff.record(s.userId, 'company-override-revoked', { tenantId, overrideId, reason: b.reason });
    return { version: snap.version, modules: snap.modules, features: snap.features, limits: snap.limits };
  }

  private async exists(tenantId: string) {
    if (!(await this.platform.tenantDetail(tenantId))) throw new ProblemException(404, 'not-found', 'Not found');
  }
}
