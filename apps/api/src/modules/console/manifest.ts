import { defineManifest } from '@pax/shared';

/* Platform Owner Console (PHASE4_PLAN; ADR-028): HTTP routes for platform staff only. It exists only in the console build
   (console-modules.ts), never in the customer application, and reads no customer operational data. */
export const manifest = defineManifest({
  id: 'console',
  version: '0.1.0',
  kind: 'platform',
  tablePrefix: 'cns_',
  entitlement: null,
  dependsOn: { required: ['platform', 'identity', 'company-core', 'jobs', 'audit', 'library'] },
  permissions: [],
});
