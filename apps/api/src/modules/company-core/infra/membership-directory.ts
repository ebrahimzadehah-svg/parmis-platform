/* The cross-tenant reads of company-core (architecture test allow-list): the companies an identity belongs to (rows of
   that user only), and the ids of the companies that are set up (no other column; for the role-template Cron). */
import type { Kysely } from 'kysely';
import { fromBin, toBin } from '@pax/db';

export async function activeTenantsOf(unscoped: Kysely<any>, userId: string): Promise<string[]> {
  const rows = await unscoped.selectFrom('core_memberships').select('tenant_id').where('user_id', '=', toBin(userId)).where('status', '=', 'active').execute();
  return rows.map((r) => fromBin(r.tenant_id));
}

export async function companiesSetUp(unscoped: Kysely<any>): Promise<string[]> {
  const rows = await unscoped.selectFrom('core_company_profiles').select('tenant_id').execute();
  return rows.map((r) => fromBin(r.tenant_id));
}
