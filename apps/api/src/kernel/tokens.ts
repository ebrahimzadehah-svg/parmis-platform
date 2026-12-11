/* Injection tokens the kernel defines and modules fill, so the kernel never imports a module. */
import type { EntitlementSnapshot } from '@pax/shared';

/* Module key -> required module keys, from the registry's manifests */
export type ModuleRequirements = ReadonlyMap<string, readonly string[]>;
export const MODULE_REQUIREMENTS = Symbol('MODULE_REQUIREMENTS');

/* Controller class -> key of the module entitlement its routes need (null: platform or shared service, not sold) */
export type ControllerEntitlements = ReadonlyMap<Function, string | null>;
export const CONTROLLER_ENTITLEMENTS = Symbol('CONTROLLER_ENTITLEMENTS');

/* Implemented by the platform module (PlatformService) */
export interface EntitlementSource { snapshot(tenantId: string): Promise<EntitlementSnapshot | null> }
export const ENTITLEMENT_SOURCE = Symbol('ENTITLEMENT_SOURCE');

/* Sessions (implemented by the identity module). The kernel turns a cookie into a RequestContext with it. */
export interface ResolvedSession {
  sessionId: string; userId: string; tenantId: string | null;
  aal: number; mfaPending: boolean; lastAuthAt: Date;
}
export interface SessionResolver { resolve(token: string): Promise<ResolvedSession | null> }
export const SESSION_RESOLVER = Symbol('SESSION_RESOLVER');

/* Outgoing mail (notification service later; a log-only mailer until the owner decides OA-1) */
export interface MailAttachment { filename: string; content: Uint8Array; contentType: string }
/* cc, replyTo, fromName and attachments: letters sent by the secretariat (COR-1, ADR-091) */
export interface MailMessage { to: string; subject: string; text: string; kind: string; cc?: string[]; replyTo?: string; fromName?: string; attachments?: MailAttachment[] }
/* delivered: handed to the mail server; false when only written to the mail log (no SMTP, or a recipient off the
   allowlist outside production) */
export interface MailResult { delivered: boolean; messageId: string | null }
export interface Mailer { send(m: MailMessage): Promise<MailResult | void> }
export const MAILER = Symbol('MAILER');

/* Membership activation after an accepted invitation (company-core, package 3.4) */
export interface MembershipSink { activate(tenantId: string, userId: string, roleKeys: readonly string[]): Promise<void> }
export const MEMBERSHIP_SINK = Symbol('MEMBERSHIP_SINK');

/* Permission catalogue from the registry (all permission keys, the sensitive ones, module of each) */
export interface PermissionCatalogue { all: readonly string[]; sensitive: ReadonlySet<string> }
export const PERMISSION_CATALOGUE = Symbol('PERMISSION_CATALOGUE');

/* Steps 5 and 6 of the access order (implemented by company-core): active membership, then the permission in any scope */
export type AuthorizeResult = 'allowed' | 'denied' | 'no-membership';
export interface PermissionEngine { authorize(ctx: import('@pax/shared').RequestContext, permission: string): Promise<AuthorizeResult> }
export const PERMISSION_ENGINE = Symbol('PERMISSION_ENGINE');

/* Tenant directory for one identity (implemented by company-core; used by identity for the tenant switch) */
export interface MembershipDirectory {
  tenantsOf(userId: string): Promise<{ tenantId: string }[]>;
  isActiveMember(tenantId: string, userId: string): Promise<boolean>;
  requiresMfa(tenantId: string, userId: string): Promise<boolean>;
}
export const MEMBERSHIP_DIRECTORY = Symbol('MEMBERSHIP_DIRECTORY');

/* The validated module registry (job handlers, event consumers, cron tasks) for the jobs module's runners */
export type RegistryRef = import('./module-registry').Registry;
export const REGISTRY = Symbol('REGISTRY');

/* File storage (kernel/storage.ts): local disk outside the web root today, an object store later (ADR-007) */
export const FILE_STORAGE = Symbol('FILE_STORAGE');
