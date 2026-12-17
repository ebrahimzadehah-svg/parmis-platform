import { defineManifest } from '@pax/shared';

/* ADR-088 / ADR-098: the gateway of statutory e-documents. A shared service with no rights of its own: the owning module
   (finance for invoices) checks the person's rights and calls it inside its own transaction. */
export const manifest = defineManifest({ id: 'edoc', version: '0.1.0', kind: 'shared-service', tablePrefix: 'edoc_', entitlement: null, permissions: [] });
