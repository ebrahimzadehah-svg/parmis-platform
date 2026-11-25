import { loadEnv } from './env';
import { createDb, migrator } from './db';
loadEnv();
(async () => {
  const db = createDb();
  const { error, results } = await migrator(db).migrateToLatest();
  for (const r of results || []) console.log(`${r.status}: ${r.migrationName}`);
  await db.destroy();
  if (error) { console.error('migration failed:', error); process.exit(1); }
})();
