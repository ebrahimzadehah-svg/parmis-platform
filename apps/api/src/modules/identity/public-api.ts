/* Public API of the identity module (ARCHITECTURE_BLUEPRINT section 1). company-core (3.4) uses createInvitation and
   revokeInvitation, and implements MEMBERSHIP_SINK for acceptInvitation. */
export { IdentityError, IdentityService, normalizeEmail, type SecurityStats } from './application/identity.service';
export { appLink, ClientIp } from './http/client';
