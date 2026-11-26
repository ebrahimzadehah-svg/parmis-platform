/* Run by Cron every minute (no persistent worker on this host, ADR-007, INFRASTRUCTURE_STRATEGY).
   The jobs service (queue in the database, runDue with locking and a time budget) arrives in package 3.5;
   until then this validates the registry and exits, so the existing Cron line keeps working. */
import { loadEnv } from './kernel/env';
import { buildRegistry } from './kernel/module-registry';
import { MODULES } from './modules';

loadEnv();
const registry = buildRegistry(MODULES);
const jobs = registry.modules.flatMap((m) => m.jobs ?? []);
if (process.env.PAX_CRON_VERBOSE) console.log(`cron: ${registry.modules.length} modules, ${jobs.length} job kinds, nothing due`);
