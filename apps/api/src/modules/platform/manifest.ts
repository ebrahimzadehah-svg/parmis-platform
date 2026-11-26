import { defineManifest } from '@pax/shared';

/* Tenants, plans, subscriptions, entitlements and feature flags arrive in package 3.2 */
export const manifest = defineManifest({
  id: 'platform',
  version: '0.1.0',
  kind: 'platform',
  tablePrefix: 'plat_',
  entitlement: null,
  permissions: [],
});
