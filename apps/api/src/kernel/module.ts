/* What a module hands to the kernel. Modules are plain objects, so the kernel can validate
   them all before Nest starts (ARCHITECTURE_BLUEPRINT section 1, ADR-009). */
import type { Provider, Type } from '@nestjs/common';
import type { Migration } from 'kysely';
import type { ModuleManifestInput } from '@pax/shared';

export interface PaxModule {
  readonly manifest: ModuleManifestInput;
  readonly controllers?: readonly Type<unknown>[];
  readonly providers?: readonly Provider[];
  /* Names: NNNN_<module-id>_<description> (ROADMAP section 7); numbers are global across modules */
  readonly migrations?: Readonly<Record<string, Migration>>;
  /* Migrations for the separate audit database (SECURITY_ARCHITECTURE 4-3), given its schema name; only the audit module */
  readonly auditMigrations?: (schema: string) => Readonly<Record<string, Migration>>;
  /* Cron work items, run by jobs.runDue in later packages; declared here so the registry knows them */
  readonly jobs?: readonly string[];
}
