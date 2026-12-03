/* Response shapes of the API used by the web app (the request bodies are the shared Zod contracts in @pax/shared). */
export interface User { id: string; email: string; displayName: string; locale: string | null; emailVerified: boolean; mfaEnabled: boolean }
export interface CurrentSession { user: User; aal: number; mfaPending: boolean; tenantId: string | null; lastAuthAt: string; csrfToken: string }
export interface Company { tenantId: string; name: string }
export interface Access { tenantId: string; membershipId: string; permissions: string[]; accessMode: string; modules: string[]; selfService?: boolean }
export interface Profile { name: string; legalName: string | null; country: string; currency: string; locale: string; timezone: string; settings: { rounding?: 'half-up' | 'half-even'; calendar?: 'persian' | 'gregorian' } | null; version: number }
export interface LegalEntity { id: string; name: string; nameLatin?: string | null; registrationNo?: string | null; country: string; currency: string; status: string }
export interface OrgUnit { id: string; legalEntityId: string; parentId: string | null; code: string; name: string; status: string }
export interface Project { id: string; code: string; name: string; legalEntityId: string; orgUnitId: string | null; operationalUnitId?: string | null; status: string; startDate?: string | null; endDate?: string | null; contractScope?: string[] }
export interface Member { id: string; userId: string; memberType: string; status: string; displayName: string | null; email: string | null; managerId?: string | null }
export interface Person { userId: string; displayName: string | null }
export interface Role { id: string; key: string; name: Record<string, string> | string; locked: boolean; maxScope: string; assignableToExternal: boolean; templateKey: string | null; permissions: string[] }
export interface Assignment { id: string; roleKey: string; scope: { type: string; id: string | null; includeDescendants: boolean }; binding: string; validTo: string | null; reason: string | null }
export interface InboxItem { requestId: string; stage: string; kind: string; due: string | null; title: string; requestType: string; round: number; onBehalfOf: string | null }
export interface RequestDetail {
  id: string; requestType: string; title: string; status: string; round: number; currentStage: string | null; due: string | null;
  requester: string; submittedAt: string; description: string | null; subject?: { module: string; type: string; id: string };
  route: { key: string; name: string; kind: string; skipped: boolean; groups: { label: string; members: string[]; fallback?: boolean }[] }[];
  history: { seq: number; round: number; stage: string | null; action: string; actor: string; onBehalfOf: string | null; comment: string | null; reason: string | null; at: string }[];
}
export interface Notification { id: string; kind: string; title: string; body: string | null; link: string | null; createdAt: string; read: boolean }
export interface SessionRow { id: string; createdAt: string; lastSeenAt: string; userAgent: string | null; aal: number; current: boolean }
export interface MyRequest { id: string; requestType: string; title: string; status: string; round: number; currentStage: string | null; due: string | null; submittedAt: string }
export interface ScopeRef { type: string; id: string | null; includeDescendants?: boolean }
export interface EffectiveAccess {
  membershipId: string; projectIds: string[]; validUntil: string | null;
  permissions: { key: string; allowed: boolean; grants: { scope: ScopeRef; conditions: string[]; source: string }[]; denies: ScopeRef[] }[];
  roles: Role[]; names: { legalEntities: Record<string, string>; orgUnits: Record<string, string>; projects: Record<string, string> };
}
export interface AccessOverride { id: string; permissionKey: string; effect: 'allow' | 'deny'; scope: ScopeRef; validFrom: string; validTo: string | null; reason: string; createdAt: string; revokedAt: string | null; active: boolean }
export interface PermissionInfo { key: string; module: string; sensitive: boolean }
