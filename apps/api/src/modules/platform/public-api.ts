/* Public API of the platform module: the only file other modules may import (ARCHITECTURE_BLUEPRINT section 1). */
export { PlatformService, QuotaExceededError, type NewTenant, type StoredSnapshot } from './application/platform.service';
export { aiEnabled, checkAccess, hasEntitlement, type EntitlementSnapshot } from '@pax/shared';
