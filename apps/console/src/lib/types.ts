/* Shapes of the console API answers (apps/api/src/modules/console, platform) */
export type Role = 'owner' | 'operator' | 'viewer';
export type I18nText = Partial<Record<'en' | 'fr' | 'fa', string>>;
export type Availability = 'ga' | 'beta' | 'coming-soon' | 'planned' | 'retired';
export type TenantStatus = 'provisioning' | 'active' | 'locked' | 'offboarding' | 'deleted';
export type TenantKind = 'customer' | 'internal' | 'demo' | 'sandbox';
export type ItemKind = 'plan' | 'bundle' | 'module' | 'addon';
export type ItemStatus = 'draft' | 'active' | 'retired';
export type ModuleState = 'enabled' | 'read_only' | 'hidden' | 'blocked_dependency';

export interface Staff { id: string; email: string; displayName: string; role: Role; mfaEnrolled: boolean }
export interface CurrentSession { staff: Staff; mfaPending: boolean; csrfToken: string }

export interface TenantRow {
  id: string; slug: string; name: string; status: TenantStatus; kind: TenantKind; country: string; locale: string;
  createdAt: string; activatedAt: string | null; subscriptionStatus: string | null; usage: Record<string, number>;
}
export interface ProvisioningRun { id: string; tenantId: string | null; step: string; status: 'running' | 'failed' | 'done'; attempts: number; lastError: string | null }
export interface TenantDetail {
  id: string; slug: string; name: string; legalName: string | null; status: TenantStatus; kind: TenantKind; country: string; locale: string; timezone: string; currency: string;
  createdAt: string; activatedAt: string | null; subscription: { status: string; since: string; trialEndsAt: string | null } | null;
  history: { from: string | null; to: string; reason: string; at: string }[]; provisioning: ProvisioningRun | null;
}

export interface CatalogContent {
  modules?: string[]; features?: string[]; limits?: Record<string, number | null>; limitIncrements?: Record<string, number>;
  includesFutureModules?: boolean; trialDays?: number;
}
export interface Family { key: string; name: I18nText; description: I18nText | null; status: 'active' | 'archived'; sort: number }
export interface ModuleRow { key: string; kind: 'platform' | 'shared-service' | 'business'; family: string | null; name: I18nText | null; availability: Availability; sold: boolean; hasCode: boolean; requires: string[]; sort: number }
export interface FeatureRow { key: string; module: string; name: I18nText | null; availability: Availability }
export interface LimitDef { key: string; unit: 'count' | 'bytes' | 'credits' | 'money'; enforcement: 'hard' | 'soft' }
export interface Item {
  code: string; kind: ItemKind; status: ItemStatus; audience: 'public' | 'internal'; bundleType: 'suite' | 'industry' | 'custom' | null; family: string | null;
  name: I18nText; description: I18nText | null; sort: number; version: number; versions: number; content: CatalogContent; note: string | null; companies: number;
}
export interface Catalogue { families: Family[]; modules: ModuleRow[]; features: FeatureRow[]; limits: LimitDef[]; items: Item[] }

export interface Snapshot { accessMode: string; modules: Record<string, { state: ModuleState; source: string }>; features: string[]; limits: Record<string, number | null>; flags: string[] }
export interface SubItem { id: string; code: string; kind: ItemKind; name: I18nText | null; version: number | null; content: CatalogContent; quantity: number; trial: boolean; from: string; to: string | null; active: boolean; endedReason: string | null }
export interface OverrideRow { id: string; kind: 'grant' | 'revoke' | 'set_limit'; key: string; value: number | null; reason: string; expiresAt: string | null; createdAt: string; revokedAt: string | null; active: boolean }
export interface FlagState { key: string; description: string; default: boolean; tenantRule: boolean | null; kindRule: boolean | null; enabled: boolean }
export interface Entitlements { effective: Snapshot & { current: (Snapshot & { version: number }) | null }; items: SubItem[]; overlaps: Record<string, string[]>; overrides: OverrideRow[]; flags: FlagState[] }
export interface Diff {
  accessMode: { from: string; to: string } | null; modules: { key: string; from: ModuleState | null; to: ModuleState | null }[];
  featuresAdded: string[]; featuresRemoved: string[]; limits: { key: string; from: number | null | undefined; to: number | null | undefined }[];
}
export interface Preview { before: Snapshot; after: Snapshot; diff: Diff; overlaps: Record<string, string[]>; notSellable: string[] }

export interface Flag { key: string; description: string; default: boolean; kinds: { kind: TenantKind; enabled: boolean }[]; companies: { tenantId: string; name: string; enabled: boolean }[] }
export interface StaffRow { id: string; email: string; displayName: string; role: Role; status: 'active' | 'disabled'; mfaEnrolled: boolean; createdAt: string; lastSignInAt: string | null }
export interface EventRow { id: string; staffId: string | null; staffName: string | null; email: string | null; kind: string; succeeded: boolean; detail: Record<string, unknown> | null; at: string }
export interface Overview {
  companies: { total: number; byStatus: Record<string, number>; byKind: Record<string, number> };
  modules: Record<string, number>; items: Record<string, number>; families: number; recent: EventRow[];
}
