/* Run by Cron every minute (no persistent worker on this host, ADR-007):
   enqueue a heartbeat job, then process pending jobs and exit. */
import { compute, iso2dn } from '@parmis/domain';
import { loadEnv } from './env';
import { createDb } from './db';
import { demoProject } from './demo-project';
loadEnv();
(async () => {
  const db = createDb();
  try {
    await db.insertInto('spike_jobs').values({ kind: 'heartbeat', status: 'pending', payload: JSON.stringify({ at: new Date().toISOString() }) }).execute();
    const pending = await db.selectFrom('spike_jobs').select(['id', 'kind']).where('status', '=', 'pending').orderBy('id').limit(20).execute();
    for (const j of pending) {
      const t0 = performance.now(); const R = compute(demoProject() as any, iso2dn('2026-01-03'));
      const result = JSON.stringify({ node: process.version, cpmMs: Math.round((performance.now() - t0) * 100) / 100, projEnd: R.projEnd });
      await db.updateTable('spike_jobs').set({ status: 'done', result, done_at: new Date().toISOString().slice(0, 23).replace('T', ' ') }).where('id', '=', j.id).where('status', '=', 'pending').execute();
    }
    await db.deleteFrom('spike_jobs').where('created_at', '<', new Date(Date.now() - 86400000).toISOString().slice(0, 19).replace('T', ' ')).execute();
  } finally { await db.destroy(); }
})();
