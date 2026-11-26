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
export interface MailMessage { to: string; subject: string; text: string; kind: string }
export interface Mailer { send(m: MailMessage): Promise<void> }
export const MAILER = Symbol('MAILER');

/* Membership activation after an accepted invitation (company-core, package 3.4) */
export interface MembershipSink { activate(tenantId: string, userId: string, roleKeys: readonly string[]): Promise<void> }
export const MEMBERSHIP_SINK = Symbol('MEMBERSHIP_SINK');
