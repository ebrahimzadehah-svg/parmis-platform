/* plat_provisioning_runs.tenant_id -> created_tenant_id: the data layer refuses any update of a tenant_id column (a record
   never moves between companies), and a run learns its company only after the first step. */
import type { Migration } from 'kysely';

export const platformProvisioningColumn: Migration = {
  async up(db) {
    await db.schema.alterTable('plat_provisioning_runs').renameColumn('tenant_id', 'created_tenant_id').execute();
  },
  async down() {},
};
