/* What a module hands to the kernel. Modules are plain objects, so the kernel can validate
   them all before Nest starts (ARCHITECTURE_BLUEPRINT section 1, ADR-009). */
import type { Provider, Type } from '@nestjs/common';
import type { Migration } from 'kysely';
import type { ModuleManifestInput, RequestContext } from '@pax/shared';

/* Resolves a provider of the running application (cron and job context) */
export type Get = <T>(token: unknown) => T;

export interface JobContext { ctx: RequestContext; payload: unknown; taskId: string; get: Get }
export type JobHandler = (c: JobContext) => Promise<void>;

export interface EventEnvelope {
  id: string; tenantId: string; type: string; schemaVersion: number; aggregateType: string; aggregateId: string | null;
  payload: unknown; actorId: string | null; channel: string; occurredAt: string;
}
export type EventHandler = (e: EventEnvelope, c: { ctx: RequestContext; get: Get }) => Promise<void>;

/* A process the module sends through the workflow engine (WORKFLOW_ENGINE 8: the catalogue of request types is code).
   template is the shipped definition copied into a company on first use (origin shipped). */
export interface RequestTypeSpec {
  key: string;                 // <module>.<name>
  money: boolean;
  /* the permission an approver must hold on the subject (PERMISSION_MODEL 5: permission, route, authority) */
  approvePermission: string;
  template: { name: string; version: import('@pax/domain').DefinitionVersion };
  /* a family: every <key>.<name> is a request type of its own with this spec (a company's own forms, F-2) */
  family?: boolean;
}

/* A procedure a module ships (ADR-047): the starter graph a company may change; key <module>.<name> */
export interface ProcedureSpec {
  key: string;
  subject: { module: string; type: string };
  /* the permission that lets a person see the subject, on the run's scope: what the procedure lists about its runs
     (the library's recall review, AUD-001) shows only runs the reader may see */
  viewPermission: string;
  name: import('@pax/domain').Text;
  graph: import('@pax/domain').ProcedureGraph;
  /* profile controls the procedure must keep */
  mandatoryControls?: readonly string[];
}

/* Runs from Cron every everyMinutes minutes (no persistent worker on this host, ADR-007) */
export interface CronTask { name: string; everyMinutes: number; run(get: Get): Promise<void> }

export interface PaxModule {
  readonly manifest: ModuleManifestInput;
  readonly controllers?: readonly Type<unknown>[];
  readonly providers?: readonly Provider[];
  /* Names: NNNN_<module-id>_<description> (ROADMAP section 7); numbers are global across modules */
  readonly migrations?: Readonly<Record<string, Migration>>;
  /* Migrations for the separate audit database (SECURITY_ARCHITECTURE 4-3), given its schema name; only the audit module */
  readonly auditMigrations?: (schema: string) => Readonly<Record<string, Migration>>;
  /* Queued work: kind -> handler; kinds are <module>.<name> */
  readonly jobHandlers?: Readonly<Record<string, JobHandler>>;
  /* Event consumers: event type -> consumer name -> handler; the event must be in manifest.events.consumes */
  readonly eventHandlers?: Readonly<Record<string, Readonly<Record<string, EventHandler>>>>;
  readonly cronTasks?: readonly CronTask[];
  readonly requestTypes?: readonly RequestTypeSpec[];
  readonly procedures?: readonly ProcedureSpec[];
}
