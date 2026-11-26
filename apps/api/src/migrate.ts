/* Runs all registered migrations (deploy step). Uses the migrate database user once 3.1 splits users. */
import { Database, migratorFor } from './kernel/db';
import { loadEnv } from './kernel/env';
import { buildRegistry } from './kernel/module-registry';
import { MODULES } from './modules';

loadEnv();
(async () => {
  const registry = buildRegistry(MODULES);
  const database = new Database();
  const { error, results } = await migratorFor(database.db, registry.migrations).migrateToLatest();
  for (const r of results || []) console.log(`${r.status}: ${r.migrationName}`);
  await database.close();
  if (error) { console.error('migration failed:', error); process.exit(1); }
})();
