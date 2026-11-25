import { Kysely, MysqlDialect, Migrator, sql, type Migration } from 'kysely';
import { createPool } from 'mysql2';
import { need } from './env';

/* Strict SQL mode on every connection: the server default is empty (lax). */
const SQL_MODE = 'STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';

export function createDb(): Kysely<any> {
  const pool = createPool({
    host: need('DB_HOST'), database: need('DB_NAME'), user: need('DB_USER'), password: need('DB_PASSWORD'),
    charset: 'UTF8MB4_UNICODE_CI', timezone: 'Z', connectionLimit: 5, decimalNumbers: false, dateStrings: true,
  });
  pool.on('connection', c => { c.query(`SET SESSION sql_mode='${SQL_MODE}', time_zone='+00:00'`); });
  return new Kysely<any>({ dialect: new MysqlDialect({ pool }) });
}

/* Spike schema. 0001 also fixes the database default (server default is latin1). */
const migrations: Record<string, Migration> = {
  '0001_spike': {
    async up(db) {
      await sql`ALTER DATABASE ${sql.id(need('DB_NAME'))} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`.execute(db);
      await sql`CREATE TABLE spike_tenants (id CHAR(36) NOT NULL PRIMARY KEY, name VARCHAR(200) NOT NULL)
        ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`.execute(db);
      /* ADR-011 layer 3: composite primary key and composite foreign key with tenant_id */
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
      await sql`DROP TABLE spike_jobs`.execute(db);
      await sql`DROP TABLE spike_items`.execute(db);
      await sql`DROP TABLE spike_tenants`.execute(db);
    },
  },
};
export const migrator = (db: Kysely<any>) => new Migrator({ db, provider: { getMigrations: async () => migrations } });
