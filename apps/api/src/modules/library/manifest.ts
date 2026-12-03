import { defineManifest } from '@pax/shared';

/* The library (ADR-054; docs/strategy/PAX_LIBRARY_ARCHITECTURE.md): a shared service of the platform. A company sees the
   global PAX content of the modules it has, adopts a version, customises its own copy and decides on each newer PAX
   version; nothing changes by itself. The modules that run a category register a library target (LibraryTargets). */
export const manifest = defineManifest({
  id: 'library',
  version: '0.1.0',
  kind: 'shared-service',
  tablePrefix: 'lib_',
  entitlement: null,
  dependsOn: { required: ['platform', 'identity', 'company-core', 'audit', 'notification', 'jobs'] },
  permissions: [
    /* see the library: the global content of the company's modules and its adopted templates */
    'library.template.view',
    /* adopt a template, take or decline a newer PAX version (the Library Manager role) */
    'library.template.manage',
  ],
  events: { emits: [], consumes: [] },
});
