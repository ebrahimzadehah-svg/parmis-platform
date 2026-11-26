import { defineManifest } from '@pax/shared';

/* Audit trail in its own database: the app user may only INSERT and SELECT there (SECURITY_ARCHITECTURE 4-3, ST-15).
   Writing events (audit.record in the same transaction, hash chain) arrives in package 3.5. */
export const manifest = defineManifest({
  id: 'audit',
  version: '0.1.0',
  kind: 'shared-service',
  tablePrefix: 'aud_',
  entitlement: null,
  permissions: [],
});
