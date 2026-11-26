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
