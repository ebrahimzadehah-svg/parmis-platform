/* Public API of the platform module: the only file other modules may import (ARCHITECTURE_BLUEPRINT section 1). */
export { CatalogueError, PlatformService, QuotaExceededError, TenantStateError, type EntitlementChange, type NewItem, type NewTenant, type StoredSnapshot } from './application/platform.service';
export { CatalogueService, type I18nText, type ItemInput } from './application/catalogue.service';
export { aiEnabled, checkAccess, hasEntitlement, type EntitlementSnapshot } from '@pax/shared';
export { StaffError, StaffService, STAFF_IDLE_MS, type StaffClient, type StaffRole } from './application/staff.service';
export { GlobalLibraryService, type RecallListener, type RecallNotice, type SeedItem } from './application/library.service';
