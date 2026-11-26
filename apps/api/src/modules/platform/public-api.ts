/* Public API of the platform module: the only file other modules may import (ARCHITECTURE_BLUEPRINT section 1). */
export { PlatformService, QuotaExceededError, TenantStateError, type NewTenant, type StoredSnapshot } from './application/platform.service';
export { aiEnabled, checkAccess, hasEntitlement, type EntitlementSnapshot } from '@pax/shared';
export { StaffError, StaffService, STAFF_IDLE_MS, type StaffClient, type StaffRole } from './application/staff.service';
