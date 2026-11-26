/* The only cross-tenant read in the code base (architecture test allow-list): the companies an identity belongs to,
   and which of them require a second factor for that identity's roles. Rows of that user only. */
import type { Kysely } from 'kysely';
import { fromBin, toBin } from '@pax/db';

export async function activeTenantsOf(unscoped: Kysely<any>, userId: string): Promise<string[]> {
  const rows = await unscoped.selectFrom('core_memberships').select('tenant_id').where('user_id', '=', toBin(userId)).where('status', '=', 'active').execute();
  return rows.map((r) => fromBin(r.tenant_id));
}
