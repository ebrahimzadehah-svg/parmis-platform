/* Migrations that ran on staging during the feasibility spike (ADR-010). 0001 stays so the
   migrator's history stays consistent and so fresh databases get the utf8mb4 default; 0002 removes
   the spike tables. */
import { sql, type Migration } from 'kysely';
import { need } from '../../kernel/env';

export const spikeMigrations: Record<string, Migration> = {
  '0001_spike': {
    async up(db) {
      /* The server default character set is latin1 */
      await sql`ALTER DATABASE ${sql.id(need('DB_NAME'))} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`.execute(db);
      await sql`CREATE TABLE spike_tenants (id CHAR(36) NOT NULL PRIMARY KEY, name VARCHAR(200) NOT NULL)
        ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`.execute(db);
      await sql`CREATE TABLE spike_items (
          tenant_id CHAR(36) NOT NULL, id CHAR(36) NOT NULL, parent_id CHAR(36) NULL, title VARCHAR(200) NOT NULL,
          PRIMARY KEY (tenant_id, id),
          CONSTRAINT fk_items_tenant FOREIGN KEY (tenant_id) REFERENCES spike_tenants (id),
          CONSTRAINT fk_items_parent FOREIGN KEY (tenant_id, parent_id) REFERENCES spike_items (tenant_id, id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`.execute(db);
      await sql`CREATE TABLE spike_jobs (
          id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(50) NOT NULL, status VARCHAR(20) NOT NULL,
          payload LONGTEXT NULL, result LONGTEXT NULL,
          created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), done_at DATETIME(3) NULL,
          KEY ix_jobs_status (status, id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`.execute(db);
    },
    async down(db) {
      await sql`DROP TABLE IF EXISTS spike_jobs`.execute(db);
      await sql`DROP TABLE IF EXISTS spike_items`.execute(db);
      await sql`DROP TABLE IF EXISTS spike_tenants`.execute(db);
    },
  },
  '0002_platform_drop_spike': {
    async up(db) {
      await sql`DROP TABLE IF EXISTS spike_jobs`.execute(db);
      await sql`DROP TABLE IF EXISTS spike_items`.execute(db);
      await sql`DROP TABLE IF EXISTS spike_tenants`.execute(db);
    },
    /* Forward only (CONVENTIONS section 2) */
    async down() {},
  },
};
