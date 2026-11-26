/* Deploy step: runs the main and the audit database migrations with the MIGRATE user.
   ~/sites/<env>/.env.migrate (mode 600) holds DB_USER/DB_PASSWORD of the migrate user; it is loaded first,
   so it wins over the app credentials in .env. The running app never loads it (SECURITY_ARCHITECTURE 4-3). */
import { resolve } from 'node:path';
import { Database, migratorFor } from './kernel/db';
import { envHome, loadEnv } from './kernel/env';
import { buildRegistry } from './kernel/module-registry';
import { MODULES } from './modules';

loadEnv(resolve(envHome(), '.env.migrate'));
loadEnv();
(async () => {
  const registry = buildRegistry(MODULES);
  const database = new Database();
  let failed = false;
  const run = async (label: string, migrator: ReturnType<typeof migratorFor>) => {
    const { error, results } = await migrator.migrateToLatest();
    for (const r of results || []) console.log(`${label} ${r.status}: ${r.migrationName}`);
    if (error) { console.error(`${label} migration failed:`, error); failed = true; }
  };
  await run('main', migratorFor(database.db, registry.migrations));
  if (!failed && database.auditSchema) await run('audit', migratorFor(database.db, registry.auditMigrations(database.auditSchema), database.auditSchema));
  else if (!database.auditSchema) console.log('audit: AUDIT_DB_NAME not set, skipped');
  await database.close();
  if (failed) process.exit(1);
})();
