import { defineManifest } from '@pax/shared';

/* Platform-level identities, sessions, second factor, password reset, invitations (SECURITY_ARCHITECTURE 3) */
export const manifest = defineManifest({
  id: 'identity',
  version: '0.1.0',
  kind: 'platform',
  tablePrefix: 'idn_',
  entitlement: null,
  dependsOn: { required: ['platform'] },
  permissions: [],
});
