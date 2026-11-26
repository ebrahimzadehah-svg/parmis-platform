import { defineManifest } from '@pax/shared';

/* Queue, outbox and inbox, idempotency keys, counters (DATA_MODEL 5-6, 5-7) */
export const manifest = defineManifest({ id: 'jobs', version: '0.1.0', kind: 'shared-service', tablePrefix: 'job_', entitlement: null, permissions: [] });
