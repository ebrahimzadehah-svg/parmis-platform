import { defineManifest } from '@pax/shared';

export const manifest = defineManifest({ id: 'notification', version: '0.1.0', kind: 'shared-service', tablePrefix: 'ntf_', entitlement: null, dependsOn: { required: ['company-core', 'jobs', 'identity'] }, permissions: [] });
