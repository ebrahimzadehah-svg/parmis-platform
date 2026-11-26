/* Database connection. Lazy: the pool is created on first use, so the app boots (and health answers)
   even when the database is unreachable. Tenant scoping is added on top of this in package 3.1. */
import { Kysely, Migrator, MysqlDialect, type Migration } from 'kysely';
import { createPool } from 'mysql2';
import { need } from './env';

/* Strict SQL mode on every connection: the server default is empty (lax). */
const SQL_MODE = 'STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';

export function createDb(): Kysely<any> {
  const pool = createPool({
    host: need('DB_HOST'), database: need('DB_NAME'), user: need('DB_USER'), password: need('DB_PASSWORD'),
    charset: 'UTF8MB4_UNICODE_CI', timezone: 'Z', connectionLimit: 5, decimalNumbers: false, dateStrings: true,
  });
  pool.on('connection', (c) => { c.query(`SET SESSION sql_mode='${SQL_MODE}', time_zone='+00:00'`); });
  return new Kysely<any>({ dialect: new MysqlDialect({ pool }) });
}

export class Database {
  private instance?: Kysely<any>;
  constructor(private readonly factory: () => Kysely<any> = createDb) {}
  get db(): Kysely<any> { return (this.instance ??= this.factory()); }
  get connected(): boolean { return this.instance !== undefined; }
  async close(): Promise<void> { await this.instance?.destroy(); this.instance = undefined; }
}

export const migratorFor = (db: Kysely<any>, migrations: Readonly<Record<string, Migration>>) =>
  new Migrator({ db, provider: { getMigrations: async () => ({ ...migrations }) } });
