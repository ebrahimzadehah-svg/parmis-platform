/* Retention clean-up of infrastructure rows (DATA_MODEL 1-7: temporary data by TTL). Cross-tenant by age only. */
import type { Kysely } from 'kysely';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const daysAgo = (n: number) => instant(new Date(Date.now() - n * 86_400_000));

export async function cleanInfrastructure(unscoped: Kysely<any>): Promise<void> {
  await unscoped.deleteFrom('sys_idempotency_keys').where('expires_at', '<', instant(new Date())).limit(5000).execute();
  await unscoped.deleteFrom('job_tasks').where('status', 'in', ['succeeded', 'cancelled']).where('finished_at', '<', daysAgo(30)).limit(5000).execute();
  await unscoped.deleteFrom('sys_outbox').where('published_at', '<', daysAgo(30)).limit(5000).execute();
  await unscoped.deleteFrom('sys_inbox').where('processed_at', '<', daysAgo(30)).limit(5000).execute();
}
