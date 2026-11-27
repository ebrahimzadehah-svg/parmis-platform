import { defineManifest } from '@pax/shared';

/* Documents (DATA_MODEL 6; API_STRATEGY 3-7; SECURITY_ARCHITECTURE 7-5): the files of every module. A shared service of
   the core, every company has it. It stores the bytes and who links them; whether someone may download a file is
   decided by the module that owns the record the file is attached to. */
export const manifest = defineManifest({
  id: 'documents',
  version: '0.1.0',
  kind: 'shared-service',
  tablePrefix: 'doc_',
  entitlement: null,
  dependsOn: { required: ['company-core', 'platform', 'audit'] },
  permissions: [],
  events: { emits: [], consumes: [] },
});
