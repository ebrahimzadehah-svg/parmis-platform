/* Module Registry (PHASE3_PLAN 3.0): validates every manifest, checks dependencies and cycles,
   checks migration ownership, and returns modules in dependency order. Any problem stops the boot
   with every issue listed, so a broken module never runs half-configured (AC-04). */
import { moduleManifestSchema, type ModuleId, type ModuleManifest } from '@pax/shared';
import type { Migration } from 'kysely';
import { checkProcedure } from '@pax/domain';
import type { CronTask, EventHandler, JobHandler, PaxModule, ProcedureSpec, RequestTypeSpec } from './module';

export interface RegisteredModule extends Omit<PaxModule, 'manifest'> { readonly manifest: ModuleManifest }

export interface Registry {
  /* In dependency order: a module comes after everything it requires */
  readonly modules: readonly RegisteredModule[];
  readonly byId: ReadonlyMap<ModuleId, RegisteredModule>;
  readonly migrations: Readonly<Record<string, Migration>>;
  readonly auditMigrations: (schema: string) => Readonly<Record<string, Migration>>;
  readonly permissions: readonly string[];
  readonly sensitivePermissions: ReadonlySet<string>;
  readonly jobHandlers: ReadonlyMap<string, JobHandler>;
  /* event type -> [consumer, handler] */
  readonly eventConsumers: ReadonlyMap<string, readonly (readonly [string, EventHandler])[]>;
  readonly cronTasks: readonly CronTask[];
  readonly requestTypes: ReadonlyMap<string, RequestTypeSpec>;
  readonly procedures: ReadonlyMap<string, ProcedureSpec>;
}

export class RegistryError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(`module registry is invalid:\n  - ${issues.join('\n  - ')}`);
    this.name = 'RegistryError';
  }
}

const MIGRATION_NAME = /^(\d{4})_([a-z][a-z0-9-]*)_([a-z0-9_]+)$/;
/* Migrations that ran on staging before the registry existed (feasibility spike, ADR-010) */
const LEGACY_MIGRATIONS = new Set(['0001_spike']);

export function buildRegistry(input: readonly PaxModule[]): Registry {
  const issues: string[] = [];
  const parsed: RegisteredModule[] = [];

  for (const [i, mod] of input.entries()) {
    const r = moduleManifestSchema.safeParse(mod.manifest);
    const label = typeof mod.manifest?.id === 'string' ? mod.manifest.id : `#${i}`;
    if (!r.success) {
      for (const issue of r.error.issues) issues.push(`${label}: ${issue.path.join('.') || '(manifest)'}: ${issue.message}`);
      continue;
    }
    parsed.push({ ...mod, manifest: r.data });
  }

  const byId = new Map<ModuleId, RegisteredModule>();
  for (const m of parsed) {
    if (byId.has(m.manifest.id as ModuleId)) issues.push(`${m.manifest.id}: registered twice`);
    byId.set(m.manifest.id as ModuleId, m);
  }

  for (const m of parsed) {
    for (const dep of m.manifest.dependsOn.required) {
      if (!byId.has(dep)) issues.push(`${m.manifest.id}: required dependency ${dep} is not registered`);
    }
  }

  /* Permissions: globally unique; each belongs to the module that declares it (checked by the schema) */
  const permissionOwner = new Map<string, string>();
  for (const m of parsed) {
    for (const p of m.manifest.permissions) {
      const owner = permissionOwner.get(p);
      if (owner) issues.push(`${m.manifest.id}: permission ${p} already declared by ${owner}`);
      permissionOwner.set(p, m.manifest.id);
    }
  }

  /* Migrations (main and audit database): unique names, owned by the declaring module, unique sequence numbers */
  const migrations: Record<string, Migration> = {};
  const seen = new Set<string>();
  const numbers = new Map<string, string>();
  for (const m of parsed) {
    if (m.auditMigrations && m.manifest.id !== 'audit') issues.push(`${m.manifest.id}: only the audit module may declare audit migrations`);
    const names = [...Object.keys(m.migrations ?? {}), ...Object.keys(m.auditMigrations?.('audit') ?? {})];
    for (const name of names) {
      if (seen.has(name)) { issues.push(`${m.manifest.id}: migration ${name} declared twice`); continue; }
      seen.add(name);
      if (LEGACY_MIGRATIONS.has(name)) continue;
      const match = MIGRATION_NAME.exec(name);
      if (!match) { issues.push(`${m.manifest.id}: migration ${name} must be NNNN_<module>_<description>`); continue; }
      if (match[2] !== m.manifest.id) issues.push(`${m.manifest.id}: migration ${name} is named for module ${match[2]}`);
      const other = numbers.get(match[1]!);
      if (other) issues.push(`${m.manifest.id}: migration number ${match[1]} already used by ${other}`);
      numbers.set(match[1]!, name);
    }
    Object.assign(migrations, m.migrations ?? {});
  }

  /* Jobs, event consumers, cron tasks: names belong to the declaring module; consumed events are declared */
  const jobHandlers = new Map<string, JobHandler>();
  const eventConsumers = new Map<string, [string, EventHandler][]>();
  const cronTasks: CronTask[] = [];
  for (const m of parsed) {
    const id = m.manifest.id;
    for (const [kind, h] of Object.entries(m.jobHandlers ?? {})) {
      if (!kind.startsWith(`${id}.`)) issues.push(`${id}: job ${kind} must start with ${id}.`);
      if (jobHandlers.has(kind)) issues.push(`${id}: job ${kind} declared twice`);
      jobHandlers.set(kind, h);
    }
    for (const [event, consumers] of Object.entries(m.eventHandlers ?? {})) {
      if (!m.manifest.events.consumes.includes(event)) issues.push(`${id}: handles ${event} without declaring it in events.consumes`);
      for (const [consumer, h] of Object.entries(consumers)) {
        const name = `${id}.${consumer}`;
        const list = eventConsumers.get(event) ?? [];
        if (list.some(([n]) => n === name)) issues.push(`${id}: consumer ${name} declared twice for ${event}`);
        list.push([name, h]); eventConsumers.set(event, list);
      }
    }
    for (const t of m.cronTasks ?? []) {
      if (!t.name.startsWith(`${id}.`)) issues.push(`${id}: cron task ${t.name} must start with ${id}.`);
      if (!(t.everyMinutes >= 1)) issues.push(`${id}: cron task ${t.name} needs everyMinutes >= 1`);
      cronTasks.push(t);
    }
    /* PR-07: whatever announces creation must also announce its end, so derived data (search, AI) can be removed */
    for (const e of m.manifest.events.emits.filter((x) => x.endsWith('.created'))) {
      const base = e.slice(0, -'.created'.length);
      if (!['deleted', 'voided', 'archived'].some((v) => m.manifest.events.emits.includes(`${base}.${v}`))) issues.push(`${id}: ${e} needs a matching .deleted, .voided or .archived event (PR-07)`);
    }
  }
  const requestTypes = new Map<string, RequestTypeSpec>();
  const allPermissions = new Set(parsed.flatMap((m) => m.manifest.permissions));
  for (const m of parsed) for (const rt of m.requestTypes ?? []) {
    if (!rt.key.startsWith(`${m.manifest.id}.`)) issues.push(`${m.manifest.id}: request type ${rt.key} must start with ${m.manifest.id}.`);
    if (requestTypes.has(rt.key)) issues.push(`${m.manifest.id}: request type ${rt.key} declared twice`);
    if (!allPermissions.has(rt.approvePermission)) issues.push(`${m.manifest.id}: request type ${rt.key} uses undeclared permission ${rt.approvePermission}`);
    requestTypes.set(rt.key, rt);
  }
  const procedures = new Map<string, ProcedureSpec>();
  for (const m of parsed) for (const pr of m.procedures ?? []) {
    if (!pr.key.startsWith(`${m.manifest.id}.`)) issues.push(`${m.manifest.id}: procedure ${pr.key} must start with ${m.manifest.id}.`);
    if (procedures.has(pr.key)) issues.push(`${m.manifest.id}: procedure ${pr.key} declared twice`);
    if (!allPermissions.has(pr.viewPermission)) issues.push(`${m.manifest.id}: procedure ${pr.key} uses undeclared permission ${pr.viewPermission}`);
    const graphIssues = checkProcedure(pr.graph, pr.mandatoryControls ?? []);
    if (graphIssues.length) issues.push(`${m.manifest.id}: procedure ${pr.key} is not valid: ${graphIssues.map((g) => `${g.path} ${g.code}`).join(', ')}`);
    procedures.set(pr.key, pr);
  }
  const emitted = new Set(parsed.flatMap((m) => m.manifest.events.emits));
  for (const event of eventConsumers.keys()) if (!emitted.has(event)) issues.push(`event ${event} is consumed but no module emits it`);

  const ordered = topologicalOrder(parsed, byId, issues);
  if (issues.length) throw new RegistryError(issues);

  const auditModule = byId.get('audit');
  const auditMigrations = (schema: string) => ({ ...(auditModule?.auditMigrations?.(schema) ?? {}) });
  const sensitivePermissions = new Set(parsed.flatMap((m) => m.manifest.sensitivePermissions));
  return { modules: ordered, byId, migrations, auditMigrations, permissions: [...permissionOwner.keys()].sort(), sensitivePermissions, jobHandlers, eventConsumers, cronTasks, requestTypes, procedures };
}

/* Required dependencies must form a DAG; optional ones may point either way and do not order */
function topologicalOrder(mods: RegisteredModule[], byId: Map<ModuleId, RegisteredModule>, issues: string[]): RegisteredModule[] {
  const state = new Map<string, 'visiting' | 'done'>();
  const out: RegisteredModule[] = [];
  const visit = (m: RegisteredModule, path: string[]) => {
    const id = m.manifest.id;
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'visiting') { issues.push(`dependency cycle: ${[...path, id].join(' -> ')}`); return; }
    state.set(id, 'visiting');
    for (const dep of m.manifest.dependsOn.required) {
      const d = byId.get(dep);
      if (d) visit(d, [...path, id]);
    }
    state.set(id, 'done');
    out.push(m);
  };
  /* Stable: input order among independent modules */
  for (const m of mods) visit(m, []);
  return out;
}
