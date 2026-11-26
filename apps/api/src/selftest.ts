/* Database-level isolation and privilege checks on STAGING (PHASE3_PLAN 3.1, TENANCY_MODEL section 6, ST-15).
   There is no database on the developer machine, so these run where MariaDB is: the deploy script calls
   `node dist/selftest.js` after a deploy. Synthetic data only; everything it creates is removed.
     1. composite foreign key: a row of tenant B cannot reference a row of tenant A (layer 3)
     2. tenant scope: B cannot read, update or delete A's rows through the scoped handle (layer 2)
     3. the app user has no DDL on the main database
     4. the app user may INSERT and SELECT the audit database but not UPDATE or DELETE it
   Exit code 0 only if every check passes. */
import { resolve } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { createTenantTable, tenantForeignKey, toBin, uuidv7, withStd } from '@pax/db';
import { anonymousContext } from '@pax/shared';
import { createDb, Database, type DbCredentials } from './kernel/db';
import { envHome, readEnvFile } from './kernel/env';

const home = envHome();
const appEnv = readEnvFile(resolve(home, '.env'));
const migEnv = { ...appEnv, ...readEnvFile(resolve(home, '.env.migrate')) };

if (appEnv.PAX_ENV !== 'staging') { console.error('selftest runs only where PAX_ENV=staging'); process.exit(2); }
if (!migEnv.DB_USER || migEnv.DB_USER === appEnv.DB_USER) { console.error('selftest needs a separate migrate user in .env.migrate'); process.exit(2); }

const creds = (e: Record<string, string>): DbCredentials => ({ host: e.DB_HOST!, database: e.DB_NAME!, user: e.DB_USER!, password: e.DB_PASSWORD! });
const AUDIT = appEnv.AUDIT_DB_NAME;
const P = 'sys_selftest_parents';
const C = 'sys_selftest_children';

type Result = { check: string; ok: boolean; detail?: string };
const results: Result[] = [];
const record = (check: string, ok: boolean, detail?: string) => results.push({ check, ok, detail });
const errCode = (e: unknown) => (e as { code?: string })?.code ?? (e as Error)?.message?.slice(0, 80);
async function expectFailure(check: string, fn: () => Promise<unknown>, codes: string[]) {
  try { await fn(); record(check, false, 'unexpectedly succeeded'); }
  catch (e) { const code = errCode(e); record(check, codes.includes(String(code)), String(code)); }
}

(async () => {
  const mig: Kysely<any> = createDb(creds(migEnv));
  const app = new Database(() => createDb(creds(appEnv)), AUDIT);
  const A = uuidv7(); const B = uuidv7();
  const ctxA = { ...anonymousContext('selftest'), tenantId: A };
  const ctxB = { ...anonymousContext('selftest'), tenantId: B };
  let auditRow: Buffer | undefined;
  try {
    await sql`DROP TABLE IF EXISTS ${sql.id(C)}`.execute(mig);
    await sql`DROP TABLE IF EXISTS ${sql.id(P)}`.execute(mig);
    await withStd(createTenantTable(mig, P).addColumn('name', 'varchar(100)', (c) => c.notNull())).execute();
    await tenantForeignKey(withStd(createTenantTable(mig, C).addColumn('parent_id', sql`binary(16)`, (c) => c.notNull())), 'parent_id', P).execute();

    const pA = uuidv7();
    await app.tenant(ctxA).insertInto(P).values({ id: toBin(pA), name: 'parent of A' }).execute();

    await expectFailure('composite FK rejects a child of B pointing at a parent of A',
      () => app.tenant(ctxB).insertInto(C).values({ id: toBin(uuidv7()), parent_id: toBin(pA) }).execute(), ['ER_NO_REFERENCED_ROW_2', 'ER_NO_REFERENCED_ROW']);
    await app.tenant(ctxA).insertInto(C).values({ id: toBin(uuidv7()), parent_id: toBin(pA) }).execute();
    record('composite FK accepts a child of A pointing at a parent of A', true);

    const seenByA = await app.tenant(ctxA).selectFrom(P).select('name').execute();
    const seenByB = await app.tenant(ctxB).selectFrom(P).select('name').execute();
    record('tenant scope: A reads its row', seenByA.length === 1);
    record('tenant scope: B reads nothing of A', seenByB.length === 0, `${seenByB.length} rows`);
    const upd = await app.tenant(ctxB).updateTable(P).set({ name: 'hijacked' }).executeTakeFirst();
    record('tenant scope: B updates nothing of A', Number(upd.numUpdatedRows) === 0);
    const del = await app.tenant(ctxB).deleteFrom(C).executeTakeFirst();
    record('tenant scope: B deletes nothing of A', Number(del.numDeletedRows) === 0);
    const joined = await app.tenant(ctxB).selectFrom(`${C} as c`).innerJoin(`${P} as p`, 'p.id', 'c.parent_id').select('p.name').execute();
    record('tenant scope: join from B finds nothing of A', joined.length === 0);

    await expectFailure('app user cannot CREATE TABLE', () => sql`CREATE TABLE sys_selftest_ddl (x int)`.execute(app.db), ['ER_TABLEACCESS_DENIED_ERROR']);
    await expectFailure('app user cannot DROP TABLE', () => sql`DROP TABLE ${sql.id(C)}`.execute(app.db), ['ER_TABLEACCESS_DENIED_ERROR']);
    await expectFailure('app user cannot ALTER TABLE', () => sql`ALTER TABLE ${sql.id(P)} ADD COLUMN x int`.execute(app.db), ['ER_TABLEACCESS_DENIED_ERROR']);

    if (!AUDIT) record('audit database configured (AUDIT_DB_NAME)', false);
    else {
      auditRow = toBin(uuidv7());
      await app.tenant(ctxA).withSchema(AUDIT).insertInto('aud_events').values({
        id: auditRow, seq: 1, occurred_at: new Date().toISOString().slice(0, 23).replace('T', ' '), actor_kind: 'system', channel: 'system',
        action: 'audit.selftest.ran', object_module: 'audit', object_type: 'selftest', outcome: 'success', request_id: 'selftest',
      }).execute();
      record('app user can INSERT into the audit database', true);
      const read = await app.tenant(ctxA).withSchema(AUDIT).selectFrom('aud_events').select('action').where('id', '=', auditRow).execute();
      record('app user can SELECT the audit database (scoped)', read.length === 1);
      await expectFailure('app user cannot UPDATE the audit database',
        () => sql`UPDATE ${sql.id(AUDIT, 'aud_events')} SET action = 'x' WHERE id = ${auditRow}`.execute(app.db), ['ER_TABLEACCESS_DENIED_ERROR']);
      await expectFailure('app user cannot DELETE from the audit database',
        () => sql`DELETE FROM ${sql.id(AUDIT, 'aud_events')} WHERE id = ${auditRow}`.execute(app.db), ['ER_TABLEACCESS_DENIED_ERROR']);
    }
  } catch (e) {
    record('selftest ran to completion', false, String(errCode(e)));
  } finally {
    try {
      await sql`DROP TABLE IF EXISTS ${sql.id(C)}`.execute(mig);
      await sql`DROP TABLE IF EXISTS ${sql.id(P)}`.execute(mig);
      if (AUDIT && auditRow) await sql`DELETE FROM ${sql.id(AUDIT, 'aud_events')} WHERE id = ${auditRow}`.execute(mig);
    } catch (e) { record('cleanup', false, String(errCode(e))); }
    await app.close(); await mig.destroy();
  }
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.check}${r.detail ? `  (${r.detail})` : ''}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed ? `selftest: ${failed} of ${results.length} FAILED` : `selftest: all ${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
