/* Database access. Lazy: the pool is created on first use, so the app boots (and health answers)
   even when the database is unreachable.
   - tenant(ctx): the only handle modules get for tenant data; every query is scoped by TenantScopePlugin
   - platform():  plat_ and idn_ tables only, for the platform and identity modules
   - db:          unscoped, for the kernel and migrations */
import { Kysely, Migrator, MysqlDialect, type Migration } from 'kysely';
import { createPool } from 'mysql2';
import { PlatformOnlyPlugin, TenantScopePlugin } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { need } from './env';

/* Strict SQL mode on every connection: the server default is empty (lax). */
const SQL_MODE = 'STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';

export interface DbCredentials { host: string; database: string; user: string; password: string }

export const credentialsFromEnv = (): DbCredentials => ({
  host: need('DB_HOST'), database: need('DB_NAME'), user: need('DB_USER'), password: need('DB_PASSWORD'),
});

export function createDb(creds: DbCredentials = credentialsFromEnv()): Kysely<any> {
  const pool = createPool({
    ...creds, charset: 'UTF8MB4_UNICODE_CI', timezone: 'Z', connectionLimit: 5, decimalNumbers: false, dateStrings: true,
  });
  pool.on('connection', (c) => { c.query(`SET SESSION sql_mode='${SQL_MODE}', time_zone='+00:00'`); });
  return new Kysely<any>({ dialect: new MysqlDialect({ pool }) });
}

export class Database {
  private instance?: Kysely<any>;
  constructor(
    private readonly factory: () => Kysely<any> = () => createDb(),
    /* Name of the audit database on the same server (AUDIT_DB_NAME); written in the same connection and transaction */
    readonly auditSchema: string | undefined = process.env.AUDIT_DB_NAME,
  ) {}
  get db(): Kysely<any> { return (this.instance ??= this.factory()); }
  get connected(): boolean { return this.instance !== undefined; }

  /* Tenant-scoped handle (TENANCY_MODEL section 3 layer 2). The tenant comes only from the authenticated context. */
  tenant(ctx: RequestContext): Kysely<any> {
    if (!ctx.tenantId) throw new Error('no tenant in request context');
    return this.db.withPlugin(new TenantScopePlugin(ctx.tenantId));
  }

  /* Control-plane handle (DATA_MODEL 1-3, PlatformDb): plat_ and idn_ tables only. For the platform and identity
     modules; the architecture test keeps every other module away from it. */
  platform(): Kysely<any> { return this.db.withPlugin(new PlatformOnlyPlugin()); }

  /* Unscoped, for the few reviewed cross-tenant paths (allow-list in test/architecture.test.ts):
     the membership directory, the job runner and outbox dispatcher, audit sealing, retention clean-up */
  unscoped(): Kysely<any> { return this.db; }

  async close(): Promise<void> { await this.instance?.destroy(); this.instance = undefined; }
}

export const migratorFor = (db: Kysely<any>, migrations: Readonly<Record<string, Migration>>, schema?: string) =>
  new Migrator({ db, migrationTableSchema: schema, provider: { getMigrations: async () => ({ ...migrations }) } });
